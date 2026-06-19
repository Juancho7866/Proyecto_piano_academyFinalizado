const db   = require('../../db');
const fs   = require('fs');
const path = require('path');

const VENTANA_EDICION_MS = 30 * 60 * 1000; // 30 minutos

function anuncioActivo(a) {
    if (a.estado !== 'activo') return false;
    if (a.fecha_expiracion && new Date(a.fecha_expiracion) < new Date()) return false;
    return true;
}

// ── Crear anuncio (AN-01, AN-02, AN-03) ───────────────────
exports.crearAnuncio = async (req, res) => {
    const { titulo, contenido, curso_id, fecha_expiracion, profesor_id } = req.body;
    const archivos = req.files || [];

    if (!titulo || titulo.trim().length === 0)
        return res.status(400).json({ error: 'El título es obligatorio.' });
    if (titulo.trim().length > 150)
        return res.status(400).json({ error: 'El título no puede superar 150 caracteres.' });
    if (archivos.length > 3)
        return res.status(400).json({ error: 'Máximo 3 archivos por anuncio.' });

    // Verificar que el curso pertenece al profesor
    if (curso_id) {
        const [filas] = await db.query(
            'SELECT id FROM cursos WHERE id = ? AND profesor_id = ?',
            [curso_id, profesor_id]
        );
        if (filas.length === 0)
            return res.status(403).json({ error: 'No puedes asociar un curso que no impartes.' });
    }

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        const [result] = await conn.query(
            `INSERT INTO anuncios (titulo, contenido, profesor_id, curso_id, fecha_expiracion, estado)
             VALUES (?, ?, ?, ?, ?, 'activo')`,
            [titulo.trim(), contenido || null, profesor_id,
             curso_id || null, fecha_expiracion || null]
        );
        const anuncioId = result.insertId;

        for (const f of archivos) {
            await conn.query(
                `INSERT INTO anuncios_adjuntos
                   (anuncio_id, nombre_original, nombre_servidor, ruta, mime_type, tamanio_bytes)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [anuncioId, f.originalname, f.filename,
                 'uploads/' + f.filename, f.mimetype, f.size]
            );
        }

        await conn.commit();
        res.status(201).json({ message: 'Anuncio creado.', id: anuncioId });
    } catch (err) {
        await conn.rollback();
        console.error('crearAnuncio:', err);
        res.status(500).json({ error: 'Error al crear el anuncio.' });
    } finally {
        conn.release();
    }
};

// ── Editar anuncio (AN-04) ────────────────────────────────
exports.editarAnuncio = async (req, res) => {
    const { id } = req.params;
    const { titulo, contenido, curso_id, fecha_expiracion, estado, usuario_id, rol } = req.body;
    const archivosNuevos = req.files || [];

    const [rows] = await db.query('SELECT * FROM anuncios WHERE id = ?', [id]);
    if (rows.length === 0)
        return res.status(404).json({ error: 'Anuncio no encontrado.' });

    const anuncio = rows[0];
    if (rol !== 'administrador' && anuncio.profesor_id !== parseInt(usuario_id))
        return res.status(403).json({ error: 'Sin permiso para editar este anuncio.' });

    // Verificar límite de adjuntos
    const [adjActuales] = await db.query(
        'SELECT id FROM anuncios_adjuntos WHERE anuncio_id = ?', [id]
    );
    if (adjActuales.length + archivosNuevos.length > 3)
        return res.status(400).json({ error: `Solo se permiten 3 adjuntos. Ya tienes ${adjActuales.length}.` });

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        await conn.query(
            `UPDATE anuncios SET
               titulo           = COALESCE(NULLIF(?, ''), titulo),
               contenido        = ?,
               curso_id         = ?,
               fecha_expiracion = ?,
               estado           = COALESCE(NULLIF(?, ''), estado),
               actualizado_en   = NOW()
             WHERE id = ?`,
            [titulo, contenido, curso_id || null,
             fecha_expiracion || null, estado, id]
        );

        for (const f of archivosNuevos) {
            await conn.query(
                `INSERT INTO anuncios_adjuntos
                   (anuncio_id, nombre_original, nombre_servidor, ruta, mime_type, tamanio_bytes)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [id, f.originalname, f.filename,
                 'uploads/' + f.filename, f.mimetype, f.size]
            );
        }

        await conn.commit();
        res.json({ message: 'Anuncio actualizado.' });
    } catch (err) {
        await conn.rollback();
        console.error('editarAnuncio:', err);
        res.status(500).json({ error: 'Error al editar.' });
    } finally {
        conn.release();
    }
};

// ── Eliminar anuncio (AN-05) ──────────────────────────────
exports.eliminarAnuncio = async (req, res) => {
    const { id } = req.params;
    const { usuario_id, rol } = req.body;

    const [rows] = await db.query('SELECT * FROM anuncios WHERE id = ?', [id]);
    if (rows.length === 0)
        return res.status(404).json({ error: 'Anuncio no encontrado.' });

    const anuncio = rows[0];
    if (rol !== 'administrador' && anuncio.profesor_id !== parseInt(usuario_id))
        return res.status(403).json({ error: 'Sin permiso.' });

    // Borrar archivos físicos
    const [adjuntos] = await db.query(
        'SELECT ruta FROM anuncios_adjuntos WHERE anuncio_id = ?', [id]
    );
    for (const adj of adjuntos) {
        const rutaFisica = path.join(__dirname, '../../public', adj.ruta);
        if (fs.existsSync(rutaFisica)) fs.unlinkSync(rutaFisica);
    }

    await db.query('DELETE FROM anuncios WHERE id = ?', [id]);
    res.json({ message: 'Anuncio eliminado.' });
};

// ── Toggle activo/inactivo (AN-07) ────────────────────────
exports.toggleEstado = async (req, res) => {
    const { id } = req.params;
    const { usuario_id, rol } = req.body;

    const [rows] = await db.query('SELECT * FROM anuncios WHERE id = ?', [id]);
    if (rows.length === 0)
        return res.status(404).json({ error: 'Anuncio no encontrado.' });

    const anuncio = rows[0];
    if (rol !== 'administrador' && anuncio.profesor_id !== parseInt(usuario_id))
        return res.status(403).json({ error: 'Sin permiso.' });

    const nuevo = anuncio.estado === 'activo' ? 'inactivo' : 'activo';
    await db.query('UPDATE anuncios SET estado = ? WHERE id = ?', [nuevo, id]);
    res.json({ message: `Anuncio ${nuevo}.`, estado: nuevo });
};

// ── Eliminar adjunto individual ───────────────────────────
exports.eliminarAdjunto = async (req, res) => {
    const { adjuntoId } = req.params;
    const { usuario_id, rol } = req.body;

    const [rows] = await db.query(
        `SELECT aa.*, a.profesor_id FROM anuncios_adjuntos aa
         JOIN anuncios a ON a.id = aa.anuncio_id
         WHERE aa.id = ?`, [adjuntoId]
    );
    if (rows.length === 0)
        return res.status(404).json({ error: 'Adjunto no encontrado.' });

    const adj = rows[0];
    if (rol !== 'administrador' && adj.profesor_id !== parseInt(usuario_id))
        return res.status(403).json({ error: 'Sin permiso.' });

    const rutaFisica = path.join(__dirname, '../../public', adj.ruta);
    if (fs.existsSync(rutaFisica)) fs.unlinkSync(rutaFisica);

    await db.query('DELETE FROM anuncios_adjuntos WHERE id = ?', [adjuntoId]);
    res.json({ message: 'Adjunto eliminado.' });
};

// ── Listar anuncios (AN-08 al AN-11) ─────────────────────
exports.listarAnuncios = async (req, res) => {
    const { rol, usuario_id, curso_id, fecha_desde, fecha_hasta, con_adjuntos } = req.query;

    let where = [];
    let params = [];

    if (rol === 'alumno') {
        // El alumno ve todos los anuncios activos y vigentes (globales y de cualquier curso).
        where.push("a.estado = 'activo'");
        where.push('(a.fecha_expiracion IS NULL OR a.fecha_expiracion > NOW())');


    } else if (rol === 'profesor') {
        where.push('a.profesor_id = ?');
        params.push(usuario_id);
    }
    // admin: sin filtro de visibilidad

    if (curso_id) { where.push('a.curso_id = ?'); params.push(curso_id); }
    if (fecha_desde) { where.push('a.fecha_publicacion >= ?'); params.push(fecha_desde); }
    if (fecha_hasta) { where.push('a.fecha_publicacion <= ?'); params.push(fecha_hasta); }
    if (con_adjuntos === 'true')
        where.push('EXISTS (SELECT 1 FROM anuncios_adjuntos aa WHERE aa.anuncio_id = a.id)');
    if (con_adjuntos === 'false')
        where.push('NOT EXISTS (SELECT 1 FROM anuncios_adjuntos aa WHERE aa.anuncio_id = a.id)');

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';

    const [anuncios] = await db.query(
        `SELECT a.id, a.titulo, a.contenido, a.estado,
                a.fecha_publicacion, a.fecha_expiracion, a.curso_id,
                u.nombre AS profesor_nombre,
                c.titulo  AS curso_titulo,
                (SELECT COUNT(*) FROM anuncios_respuestas r WHERE r.anuncio_id = a.id) AS total_respuestas
         FROM anuncios a
         JOIN usuarios u ON u.id = a.profesor_id
         LEFT JOIN cursos c ON c.id = a.curso_id
         ${whereClause}
         ORDER BY a.fecha_publicacion DESC`,
        params
    );

    for (const an of anuncios) {
        const [adj] = await db.query(
            'SELECT id, nombre_original, ruta, mime_type FROM anuncios_adjuntos WHERE anuncio_id = ?',
            [an.id]
        );
        an.adjuntos = adj;

        if (rol === 'alumno') {
            const [leido] = await db.query(
                'SELECT id FROM anuncios_lecturas WHERE anuncio_id = ? AND alumno_id = ?',
                [an.id, usuario_id]
            );
            an.leido = leido.length > 0;
        }
    }

    res.json(anuncios);
};

// ── Marcar como leído (AN-12) ─────────────────────────────
exports.marcarLeido = async (req, res) => {
    const { id } = req.params;
    const { alumno_id } = req.body;
    await db.query(
        'INSERT IGNORE INTO anuncios_lecturas (anuncio_id, alumno_id) VALUES (?, ?)',
        [id, alumno_id]
    );
    res.json({ message: 'Marcado como leído.' });
};

// ── Crear respuesta (AN-13, AN-18) ────────────────────────
exports.crearRespuesta = async (req, res) => {
    const { id: anuncioId } = req.params;
    const { alumno_id, contenido } = req.body;

    if (!contenido || contenido.trim().length === 0)
        return res.status(400).json({ error: 'La respuesta no puede estar vacía.' });
    if (contenido.trim().length > 500)
        return res.status(400).json({ error: 'Máximo 500 caracteres.' });

    const [rows] = await db.query('SELECT * FROM anuncios WHERE id = ?', [anuncioId]);
    if (rows.length === 0)
        return res.status(404).json({ error: 'Anuncio no encontrado.' });
    if (!anuncioActivo(rows[0]))
        return res.status(400).json({ error: 'No se puede responder a un anuncio cerrado.' });

    const [result] = await db.query(
        'INSERT INTO anuncios_respuestas (anuncio_id, alumno_id, contenido) VALUES (?, ?, ?)',
        [anuncioId, alumno_id, contenido.trim()]
    );
    res.status(201).json({ message: 'Respuesta publicada.', id: result.insertId });
};

// ── Editar respuesta (AN-16) ──────────────────────────────
exports.editarRespuesta = async (req, res) => {
    const { respuestaId } = req.params;
    const { alumno_id, contenido } = req.body;

    const [rows] = await db.query(
        'SELECT * FROM anuncios_respuestas WHERE id = ?', [respuestaId]
    );
    if (rows.length === 0)
        return res.status(404).json({ error: 'Respuesta no encontrada.' });

    const resp = rows[0];
    if (resp.alumno_id !== parseInt(alumno_id))
        return res.status(403).json({ error: 'Solo puedes editar tus propias respuestas.' });
    if (Date.now() - new Date(resp.creado_en).getTime() > VENTANA_EDICION_MS)
        return res.status(400).json({ error: 'El tiempo de edición (30 min) expiró.' });
    if (!contenido || contenido.trim().length > 500)
        return res.status(400).json({ error: 'Contenido inválido.' });

    await db.query(
        'UPDATE anuncios_respuestas SET contenido = ?, actualizado_en = NOW() WHERE id = ?',
        [contenido.trim(), respuestaId]
    );
    res.json({ message: 'Respuesta actualizada.' });
};

// ── Eliminar respuesta (AN-17) ────────────────────────────
exports.eliminarRespuesta = async (req, res) => {
    const { respuestaId } = req.params;
    const { usuario_id, rol } = req.body;

    const [rows] = await db.query(
        'SELECT * FROM anuncios_respuestas WHERE id = ?', [respuestaId]
    );
    if (rows.length === 0)
        return res.status(404).json({ error: 'Respuesta no encontrada.' });

    const resp = rows[0];
    let puedeEliminar = rol === 'administrador' || resp.alumno_id === parseInt(usuario_id);

    if (!puedeEliminar && rol === 'profesor') {
        const [an] = await db.query(
            'SELECT profesor_id FROM anuncios WHERE id = ?', [resp.anuncio_id]
        );
        puedeEliminar = an.length > 0 && an[0].profesor_id === parseInt(usuario_id);
    }

    if (!puedeEliminar)
        return res.status(403).json({ error: 'Sin permiso.' });

    await db.query('DELETE FROM anuncios_respuestas WHERE id = ?', [respuestaId]);
    res.json({ message: 'Respuesta eliminada.' });
};

// ── Listar respuestas (AN-15) ─────────────────────────────
exports.listarRespuestas = async (req, res) => {
    const { id: anuncioId } = req.params;
    const [respuestas] = await db.query(
        `SELECT r.id, r.contenido, r.creado_en, r.actualizado_en, r.alumno_id,
                u.nombre AS alumno_nombre
         FROM anuncios_respuestas r
         JOIN usuarios u ON u.id = r.alumno_id
         WHERE r.anuncio_id = ?
         ORDER BY r.creado_en ASC`,
        [anuncioId]
    );
    res.json(respuestas);
};
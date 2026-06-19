// modulos/metronomo/metronomo.routes.js
const express = require('express');
const router  = express.Router();
const db      = require('../../db');

// ─────────────────────────────────────────────────────────
// HELPER — extrae usuario_id desde query, body o params
// ─────────────────────────────────────────────────────────
function getUserId(req) {
    return req.body?.usuario_id || req.query?.usuario_id || null;
}

// ─────────────────────────────────────────────────────────
// 1. GUARDAR SESIÓN
// POST /metronomo/sesion
// Body: { usuario_id, bpm, compas_numerador, compas_denominador,
//         subdivision, modo_silencio, sonido, skin,
//         duracion_segundos, total_pulsos }
// ─────────────────────────────────────────────────────────
router.post('/sesion', async (req, res) => {
    const usuario_id = getUserId(req);
    if (!usuario_id) return res.status(401).json({ error: 'usuario_id requerido.' });

    const {
        bpm, compas_numerador, compas_denominador,
        subdivision, modo_silencio, sonido, skin,
        duracion_segundos, total_pulsos
    } = req.body;

    if (!bpm || !compas_numerador || !compas_denominador)
        return res.status(400).json({ error: 'bpm, compas_numerador y compas_denominador son obligatorios.' });

    try {
        const [resultado] = await db.query(
            `INSERT INTO metronomo_sesiones
             (usuario_id, bpm, compas_numerador, compas_denominador, subdivision,
              modo_silencio, sonido, skin, duracion_segundos, total_pulsos)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                usuario_id, bpm, compas_numerador, compas_denominador,
                subdivision   || 1,
                modo_silencio || 0,
                sonido        || 'clic',
                skin          || 'clasico',
                duracion_segundos || 0,
                total_pulsos      || 0
            ]
        );
        res.status(201).json({ mensaje: 'Sesión guardada correctamente.', id: resultado.insertId });
    } catch (error) {
        console.error('Error al guardar sesión:', error);
        res.status(500).json({ error: 'Error interno del servidor.', detalle: error.message });
    }
});

// ─────────────────────────────────────────────────────────
// 2. HISTORIAL DE SESIONES
// GET /metronomo/historial?usuario_id=X
// ─────────────────────────────────────────────────────────
router.get('/historial', async (req, res) => {
    const usuario_id = getUserId(req);
    if (!usuario_id) return res.status(401).json({ error: 'usuario_id requerido.' });

    try {
        const [rows] = await db.query(
            `SELECT id, bpm, compas_numerador, compas_denominador, subdivision,
                    modo_silencio, sonido, skin, duracion_segundos, total_pulsos, fecha_sesion
             FROM metronomo_sesiones
             WHERE usuario_id = ?
             ORDER BY fecha_sesion DESC
             LIMIT 50`,
            [usuario_id]
        );
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener historial:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// ─────────────────────────────────────────────────────────
// 3. GUARDAR PRESET
// POST /metronomo/preset
// Body: { usuario_id, nombre, bpm, compas_numerador,
//         compas_denominador, subdivision, sonido, skin }
// ─────────────────────────────────────────────────────────
router.post('/preset', async (req, res) => {
    const usuario_id = getUserId(req);
    if (!usuario_id) return res.status(401).json({ error: 'usuario_id requerido.' });

    const { nombre, bpm, compas_numerador, compas_denominador, subdivision, sonido, skin } = req.body;
    if (!nombre || !bpm)
        return res.status(400).json({ error: 'nombre y bpm son obligatorios.' });

    try {
        const [resultado] = await db.query(
            `INSERT INTO metronomo_presets
             (usuario_id, nombre, bpm, compas_numerador, compas_denominador, subdivision, sonido, skin)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                usuario_id, nombre, bpm,
                compas_numerador  || 4,
                compas_denominador|| 4,
                subdivision       || 1,
                sonido            || 'clic',
                skin              || 'clasico'
            ]
        );
        res.status(201).json({ mensaje: 'Preset guardado.', id: resultado.insertId });
    } catch (error) {
        console.error('Error al guardar preset:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// ─────────────────────────────────────────────────────────
// 4. LISTAR PRESETS
// GET /metronomo/presets?usuario_id=X
// ─────────────────────────────────────────────────────────
router.get('/presets', async (req, res) => {
    const usuario_id = getUserId(req);
    if (!usuario_id) return res.status(401).json({ error: 'usuario_id requerido.' });

    try {
        const [rows] = await db.query(
            `SELECT id, nombre, bpm, compas_numerador, compas_denominador,
                    subdivision, sonido, skin, creado_en
             FROM metronomo_presets
             WHERE usuario_id = ?
             ORDER BY creado_en DESC`,
            [usuario_id]
        );
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener presets:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// ─────────────────────────────────────────────────────────
// 5. ELIMINAR PRESET
// DELETE /metronomo/preset/:id
// Body: { usuario_id }
// ─────────────────────────────────────────────────────────
router.delete('/preset/:id', async (req, res) => {
    const usuario_id = getUserId(req);
    if (!usuario_id) return res.status(401).json({ error: 'usuario_id requerido.' });

    const { id } = req.params;
    try {
        const [resultado] = await db.query(
            'DELETE FROM metronomo_presets WHERE id = ? AND usuario_id = ?',
            [id, usuario_id]
        );
        if (resultado.affectedRows === 0)
            return res.status(404).json({ error: 'Preset no encontrado o no te pertenece.' });
        res.json({ mensaje: 'Preset eliminado correctamente.' });
    } catch (error) {
        console.error('Error al eliminar preset:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

// ─────────────────────────────────────────────────────────
// 6. ESTADÍSTICAS
// GET /metronomo/estadisticas?usuario_id=X
// ─────────────────────────────────────────────────────────
router.get('/estadisticas', async (req, res) => {
    const usuario_id = getUserId(req);
    if (!usuario_id) return res.status(401).json({ error: 'usuario_id requerido.' });

    try {
        const [[stats]] = await db.query(
            `SELECT
               COUNT(*)                             AS total_sesiones,
               COALESCE(SUM(duracion_segundos), 0) AS tiempo_total_segundos,
               COALESCE(SUM(total_pulsos), 0)      AS pulsos_totales,
               COALESCE(AVG(bpm), 0)               AS bpm_promedio,
               COALESCE(MAX(bpm), 0)               AS bpm_maximo,
               COALESCE(MIN(bpm), 0)               AS bpm_minimo
             FROM metronomo_sesiones
             WHERE usuario_id = ?`,
            [usuario_id]
        );
        res.json(stats);
    } catch (error) {
        console.error('Error al obtener estadísticas:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
});

module.exports = router;
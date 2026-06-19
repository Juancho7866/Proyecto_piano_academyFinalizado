// ── Estado global ──────────────────────────────────────────
const usuario = JSON.parse(localStorage.getItem('usuario') || 'null');
if (!usuario || (usuario.rol !== 'profesor' && usuario.rol !== 'administrador')) {
    alert('Acceso restringido a profesores.');
    location.href = '/login.html';
}
document.getElementById('nav-salir').onclick = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    location.replace('/login.html');
};

let modoEdicion   = false;
let anuncioEditId = null;
let archivosSeleccionados = [];

// ── Cargar cursos del profesor ─────────────────────────────
async function cargarCursos() {
    try {
        const res = await fetch('/cursos');
        const cursos = await res.json();
        const sel = document.getElementById('f-curso');
        // Filtrar solo los del profesor si no es admin
        const misCursos = usuario.rol === 'administrador'
            ? cursos
            : cursos.filter(c => c.profesor_id === usuario.id);
        misCursos.forEach(c => {
            const o = document.createElement('option');
            o.value = c.id;
            o.textContent = c.titulo;
            sel.appendChild(o);
        });
    } catch(e) { console.error('Error cursos:', e); }
}

// ── Gestión de archivos seleccionados ─────────────────────
document.getElementById('f-archivos').addEventListener('change', function() {
    const nuevos = Array.from(this.files);
    const actuales = modoEdicion
        ? document.querySelectorAll('.adj-existente').length
        : 0;
    const total = archivosSeleccionados.length + nuevos.length + actuales;

    if (total > 3) {
        mostrarMsg('Máximo 3 archivos por anuncio.', 'err');
        this.value = '';
        return;
    }
    archivosSeleccionados.push(...nuevos);
    renderArchivosPrev();
    this.value = '';
});

function renderArchivosPrev() {
    const prev = document.getElementById('archivos-preview');
    prev.innerHTML = '';
    archivosSeleccionados.forEach((f, i) => {
        const chip = document.createElement('div');
        chip.className = 'archivo-chip';
        chip.innerHTML = `${iconoMime(f.type)} ${f.name}
            <button class="remove-arch" onclick="quitarArchivo(${i})">✕</button>`;
        prev.appendChild(chip);
    });
}
function quitarArchivo(i) {
    archivosSeleccionados.splice(i, 1);
    renderArchivosPrev();
}
function iconoMime(mime) {
    if (mime === 'application/pdf') return '📄';
    if (mime.startsWith('image'))   return '🖼️';
    if (mime.startsWith('audio'))   return '🎵';
    if (mime.startsWith('video'))   return '🎬';
    return '📎';
}

// ── Publicar / Guardar anuncio ─────────────────────────────
async function publicarAnuncio() {
    const titulo     = document.getElementById('f-titulo').value.trim();
    const contenido  = document.getElementById('f-contenido').value.trim();
    const cursoId    = document.getElementById('f-curso').value;
    const expiracion = document.getElementById('f-expiracion').value;

    if (!titulo) return mostrarMsg('El título es obligatorio.', 'err');
    if (titulo.length > 150) return mostrarMsg('Título máx. 150 caracteres.', 'err');

    const form = new FormData();
    form.append('titulo',      titulo);
    form.append('contenido',   contenido);
    form.append('profesor_id', usuario.id);
    form.append('usuario_id',  usuario.id);
    form.append('rol',         usuario.rol);
    if (cursoId)    form.append('curso_id',         cursoId);
    if (expiracion) form.append('fecha_expiracion', expiracion);
    archivosSeleccionados.forEach(f => form.append('archivos', f));

    const btn = document.getElementById('btn-publicar');
    btn.disabled = true;
    btn.textContent = 'Guardando…';

    try {
        const url    = modoEdicion ? `/api/anuncios/${anuncioEditId}` : '/api/anuncios';
        const method = modoEdicion ? 'PUT' : 'POST';
        const res    = await fetch(url, { method, body: form });
        const data   = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al guardar.');

        mostrarMsg(modoEdicion ? 'Anuncio actualizado. ✦' : 'Anuncio publicado. ✦', 'ok');
        limpiarForm();
        await cargarAnuncios();
    } catch(e) {
        mostrarMsg(e.message, 'err');
    } finally {
        btn.disabled = false;
        btn.textContent = '✦ Publicar Anuncio';
    }
}

// ── Cargar y renderizar anuncios ───────────────────────────
async function cargarAnuncios() {
    try {
        const params = new URLSearchParams({ rol: usuario.rol, usuario_id: usuario.id });
        const res    = await fetch('/api/anuncios?' + params);
        const lista  = await res.json();

        document.getElementById('list-count').textContent =
            lista.length + (lista.length === 1 ? ' anuncio' : ' anuncios');

        const cont = document.getElementById('lista-anuncios');
        if (!lista.length) {
            cont.innerHTML = `<div class="empty-state">
                <div class="empty-icon">📢</div>
                <p class="empty-text">Aún no has publicado ningún anuncio.</p>
            </div>`;
            return;
        }

        cont.innerHTML = lista.map(a => {
            const activo = a.estado === 'activo';
            const adjHTML = (a.adjuntos || []).map(adj => `
                <a class="adj-link" href="/${adj.ruta}" target="_blank">
                    ${iconoMimeTxt(adj.mime_type)} ${adj.nombre_original}
                </a>
                <button class="adj-remove" onclick="eliminarAdjunto(${adj.id})" title="Quitar adjunto">✕</button>
            `).join('');

            return `
            <div class="anuncio-card ${activo ? '' : 'inactivo'}" id="card-${a.id}">
                <div class="card-head">
                    <div class="card-titulo">${escapeHtml(a.titulo)}</div>
                    <div class="card-acciones">
                        <button class="btn-icon" title="Editar" onclick="abrirEdicion(${a.id})">✏️</button>
                        <button class="btn-icon" title="${activo ? 'Desactivar' : 'Activar'}"
                            onclick="toggleEstado(${a.id})">${activo ? '⏸' : '▶'}</button>
                        <button class="btn-icon danger" title="Eliminar"
                            onclick="eliminarAnuncio(${a.id})">🗑</button>
                    </div>
                </div>
                <div class="card-meta">
                    <span class="badge ${activo ? 'badge-activo' : 'badge-inactivo'}">${a.estado}</span>
                    <span class="badge ${a.curso_titulo ? 'badge-curso' : 'badge-global'}">
                        ${a.curso_titulo ? '🎓 ' + a.curso_titulo : '🌐 Global'}
                    </span>
                    <span>📅 ${fmtFecha(a.fecha_publicacion)}</span>
                    ${a.fecha_expiracion ? `<span>⏳ Expira: ${fmtFecha(a.fecha_expiracion)}</span>` : ''}
                </div>
                ${a.contenido ? `<div class="card-contenido">${escapeHtml(a.contenido)}</div>` : ''}
                ${adjHTML ? `<div class="card-adjuntos">${adjHTML}</div>` : ''}
                <div class="card-respuestas" onclick="verRespuestas(${a.id}, '${escapeHtml(a.titulo)}')">
                    ✦ ${a.total_respuestas} respuesta(s) — ver todas
                </div>
            </div>`;
        }).join('');
    } catch(e) {
        document.getElementById('lista-anuncios').innerHTML =
            `<p style="color:#f87171;font-family:'DM Mono',monospace;font-size:.7rem">Error al cargar anuncios.</p>`;
    }
}

// ── Edición ────────────────────────────────────────────────
async function abrirEdicion(id) {
    const params = new URLSearchParams({ rol: usuario.rol, usuario_id: usuario.id });
    const lista  = await (await fetch('/api/anuncios?' + params)).json();
    const a = lista.find(x => x.id === id);
    if (!a) return;

    modoEdicion   = true;
    anuncioEditId = id;
    archivosSeleccionados = [];

    document.getElementById('f-titulo').value     = a.titulo;
    document.getElementById('f-contenido').value  = a.contenido || '';
    document.getElementById('f-curso').value      = a.curso_id  || '';
    document.getElementById('f-expiracion').value =
        a.fecha_expiracion ? a.fecha_expiracion.slice(0,16) : '';
    document.getElementById('chars-titulo').textContent = a.titulo.length + '/150';
    document.getElementById('form-modo-label').textContent = '✦ Editando Anuncio';
    document.getElementById('btn-publicar').textContent    = '✦ Guardar cambios';
    document.getElementById('btn-cancelar-edicion').style.display = 'block';

    // Mostrar adjuntos existentes en el preview
    const prev = document.getElementById('archivos-preview');
    prev.innerHTML = (a.adjuntos || []).map(adj => `
        <div class="archivo-chip adj-existente" id="adj-chip-${adj.id}">
            ${iconoMimeTxt(adj.mime_type)} ${adj.nombre_original}
            <button class="remove-arch" onclick="eliminarAdjunto(${adj.id}, true)">✕</button>
        </div>`).join('');

    // Scroll al formulario
    document.querySelector('.panel-form').scrollTop = 0;
    document.getElementById('form-msg').innerHTML = '';
}

function cancelarEdicion() {
    modoEdicion = false;
    anuncioEditId = null;
    limpiarForm();
}

function limpiarForm() {
    ['f-titulo','f-contenido','f-expiracion'].forEach(id => {
        document.getElementById(id).value = '';
    });
    document.getElementById('f-curso').value = '';
    document.getElementById('chars-titulo').textContent = '0/150';
    document.getElementById('archivos-preview').innerHTML = '';
    document.getElementById('form-modo-label').textContent = '✦ Nuevo Anuncio';
    document.getElementById('btn-publicar').textContent    = '✦ Publicar Anuncio';
    document.getElementById('btn-cancelar-edicion').style.display = 'none';
    document.getElementById('form-msg').innerHTML = '';
    archivosSeleccionados = [];
    modoEdicion = false;
    anuncioEditId = null;
}

// ── Toggle estado ──────────────────────────────────────────
async function toggleEstado(id) {
    const form = new FormData();
    form.append('usuario_id', usuario.id);
    form.append('rol',        usuario.rol);
    const res = await fetch(`/api/anuncios/${id}/estado`, { method: 'PATCH', body: form });
    if (res.ok) await cargarAnuncios();
}

// ── Eliminar anuncio ───────────────────────────────────────
async function eliminarAnuncio(id) {
    if (!confirm('¿Eliminar este anuncio y todas sus respuestas? Esta acción no se puede deshacer.')) return;
    const form = new FormData();
    form.append('usuario_id', usuario.id);
    form.append('rol',        usuario.rol);
    const res = await fetch(`/api/anuncios/${id}`, { method: 'DELETE', body: form });
    if (res.ok) await cargarAnuncios();
    else {
        const d = await res.json();
        mostrarMsg(d.error || 'Error al eliminar.', 'err');
    }
}

// ── Eliminar adjunto ───────────────────────────────────────
async function eliminarAdjunto(adjId, desdeEdicion = false) {
    if (!confirm('¿Quitar este archivo del anuncio?')) return;
    const form = new FormData();
    form.append('usuario_id', usuario.id);
    form.append('rol',        usuario.rol);
    const res = await fetch(`/api/anuncios/adjuntos/${adjId}`, { method: 'DELETE', body: form });
    if (res.ok) {
        if (desdeEdicion) {
            const chip = document.getElementById(`adj-chip-${adjId}`);
            if (chip) chip.remove();
        }
        await cargarAnuncios();
    }
}

// ── Modal respuestas ───────────────────────────────────────
async function verRespuestas(anuncioId, titulo) {
    const res  = await fetch(`/api/anuncios/${anuncioId}/respuestas`);
    const list = await res.json();
    const body = document.getElementById('modal-resp-body');

    if (!list.length) {
        body.innerHTML = '<p style="color:var(--muted);font-family:\'DM Mono\',monospace;font-size:.65rem">Sin respuestas todavía.</p>';
    } else {
        body.innerHTML = list.map(r => `
            <div style="border-bottom:1px solid var(--border);padding:14px 0;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                    <span style="font-family:'DM Mono',monospace;font-size:.6rem;color:var(--gold)">${escapeHtml(r.alumno_nombre)}</span>
                    <div style="display:flex;gap:8px;align-items:center">
                        <span style="font-family:'DM Mono',monospace;font-size:.55rem;color:var(--muted)">${fmtFecha(r.creado_en)}</span>
                        <button class="btn-icon danger" style="padding:3px 7px;font-size:.6rem"
                            onclick="eliminarRespuesta(${r.id}, ${anuncioId})">🗑</button>
                    </div>
                </div>
                <p style="font-size:.95rem;color:rgba(242,237,224,.8);line-height:1.5">${escapeHtml(r.contenido)}</p>
            </div>`).join('');
    }
    document.getElementById('modal-resp').classList.add('open');
}
function cerrarModalResp() {
    document.getElementById('modal-resp').classList.remove('open');
}
async function eliminarRespuesta(respId, anuncioId) {
    if (!confirm('¿Eliminar esta respuesta?')) return;
    const form = new FormData();
    form.append('usuario_id', usuario.id);
    form.append('rol',        usuario.rol);
    await fetch(`/api/anuncios/respuestas/${respId}`, { method: 'DELETE', body: form });
    verRespuestas(anuncioId, '');
    cargarAnuncios();
}

// ── Helpers ────────────────────────────────────────────────
function mostrarMsg(txt, tipo) {
    const el = document.getElementById('form-msg');
    el.className = tipo === 'ok' ? 'msg-ok' : 'msg-err';
    el.textContent = txt;
    setTimeout(() => { el.textContent = ''; }, 4000);
}
function fmtFecha(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('es-CO', { day:'2-digit', month:'short', year:'numeric' });
}
function escapeHtml(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function iconoMimeTxt(mime) {
    if (mime === 'application/pdf') return '📄';
    if (mime?.startsWith('image'))  return '🖼️';
    if (mime?.startsWith('audio'))  return '🎵';
    if (mime?.startsWith('video'))  return '🎬';
    return '📎';
}

// ── Init ───────────────────────────────────────────────────
cargarCursos();
cargarAnuncios();
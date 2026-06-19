// ── Auth ───────────────────────────────────────────────────
const usuario = JSON.parse(localStorage.getItem('usuario') || 'null');
if (!usuario || usuario.rol !== 'alumno') {
    alert('Esta página es solo para alumnos.');
    location.href = '/login.html';
}
document.getElementById('nav-salir').onclick = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    location.replace('/login.html');
}; 

// ── Cargar cursos del alumno para el filtro ────────────────
async function cargarFiltros() {
    try {
        const cursos = await (await fetch('/cursos')).json();
        const sel = document.getElementById('filtro-curso');
        cursos.forEach(c => {
            const o = document.createElement('option');
            o.value = c.id;
            o.textContent = c.titulo;
            sel.appendChild(o);
        });
    } catch(e) { console.error('Error al cargar cursos en el filtro:', e); }
}

// ── Cargar anuncios ────────────────────────────────────────
async function cargarAnuncios() {
    const params = new URLSearchParams({
        rol:        'alumno',
        usuario_id: usuario.id,
    });
    const curso   = document.getElementById('filtro-curso').value;
    const desde   = document.getElementById('filtro-desde').value;
    const hasta   = document.getElementById('filtro-hasta').value;
    const adjuntos= document.getElementById('filtro-adjuntos').value;
    if (curso)    params.set('curso_id',     curso);
    if (desde)    params.set('fecha_desde',  desde);
    if (hasta)    params.set('fecha_hasta',  hasta);
    if (adjuntos) params.set('con_adjuntos', adjuntos);

    try {
        const res  = await fetch('/api/anuncios?' + params);
        const lista= await res.json();

        document.getElementById('list-count').textContent =
            lista.length + (lista.length === 1 ? ' anuncio' : ' anuncios');

        const cont = document.getElementById('lista-anuncios');
        if (!lista.length) {
            cont.innerHTML = `<div class="empty-state">
                <div class="empty-icon">📢</div>
                <p class="empty-text">No hay anuncios disponibles en este momento.</p>
            </div>`;
            return;
        }

        cont.innerHTML = lista.map(a => {
            const activo = a.estado === 'activo' &&
                (!a.fecha_expiracion || new Date(a.fecha_expiracion) > new Date());

            const adjHTML = (a.adjuntos || []).map(adj => `
                <a class="adj-link" href="/${adj.ruta}" target="_blank" download>
                    ${iconoMime(adj.mime_type)} ${escapeHtml(adj.nombre_original)}
                </a>`).join('');

            return `
            <div class="anuncio-card ${a.leido ? 'leido' : ''}" id="card-${a.id}">
                <div class="card-head">
                    <div class="card-titulo">${escapeHtml(a.titulo)}</div>
                    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0">
                        <span class="badge ${a.leido ? 'badge-leido' : 'badge-nuevo'}">
                            ${a.leido ? '✓ Leído' : '● Nuevo'}
                        </span>
                        <span class="badge ${a.curso_titulo ? 'badge-curso' : 'badge-global'}">
                            ${a.curso_titulo ? '🎓 ' + escapeHtml(a.curso_titulo) : '🌐 Global'}
                        </span>
                    </div>
                </div>

                <div class="card-meta">
                    <span>👤 ${escapeHtml(a.profesor_nombre)}</span>
                    <span>📅 ${fmtFecha(a.fecha_publicacion)}</span>
                    ${a.fecha_expiracion
                        ? `<span style="color:${activo ? 'var(--muted)' : '#f87171'}">
                             ⏳ ${activo ? 'Expira' : 'Expiró'}: ${fmtFecha(a.fecha_expiracion)}
                           </span>`
                        : ''}
                </div>

                ${a.contenido
                    ? `<div class="card-contenido">${escapeHtml(a.contenido)}</div>`
                    : ''}

                ${adjHTML ? `<div class="card-adjuntos">${adjHTML}</div>` : ''}

                ${!a.leido
                    ? `<button class="btn-leer" onclick="marcarLeido(${a.id})">
                           ✦ Marcar como leído
                       </button>`
                    : ''}

                <!-- Toggle respuestas -->
                <div class="respuestas-toggle" onclick="toggleRespuestas(${a.id}, ${activo})">
                    <span class="toggle-arrow" id="arrow-${a.id}">▶</span>
                    ✦ ${a.total_respuestas} respuesta(s)
                </div>
                <div class="respuestas-body" id="resp-body-${a.id}">
                    <div id="resp-lista-${a.id}">
                        <p style="font-family:'DM Mono',monospace;font-size:.6rem;color:var(--muted)">
                            Cargando…
                        </p>
                    </div>
                    ${activo ? `
                    <div class="form-respuesta">
                        <textarea id="txt-resp-${a.id}" maxlength="500"
                            placeholder="Escribe tu respuesta… (máx. 500 caracteres)"
                            oninput="document.getElementById('char-resp-${a.id}').textContent =
                                this.value.length + '/500'"></textarea>
                        <div class="form-respuesta-footer">
                            <span class="char-resp" id="char-resp-${a.id}">0/500</span>
                            <button class="btn-enviar" onclick="enviarRespuesta(${a.id})">
                                ✦ Responder
                            </button>
                        </div>
                        <div id="msg-resp-${a.id}"></div>
                    </div>` : `
                    <p style="font-family:'DM Mono',monospace;font-size:.58rem;color:var(--muted);
                        margin-top:12px">Este anuncio está cerrado para respuestas.</p>`}
                </div>
            </div>`;
        }).join('');

    } catch(e) {
        document.getElementById('lista-anuncios').innerHTML =
            `<p style="color:#f87171;font-family:'DM Mono',monospace;font-size:.7rem">
                Error al cargar anuncios.
             </p>`;
    }
}

// ── Toggle sección respuestas ──────────────────────────────
async function toggleRespuestas(anuncioId, activo) {
    const body  = document.getElementById(`resp-body-${anuncioId}`);
    const arrow = document.getElementById(`arrow-${anuncioId}`);
    const abierto = body.classList.contains('open');

    body.classList.toggle('open');
    arrow.classList.toggle('open');

    if (!abierto) await cargarRespuestas(anuncioId);
}

async function cargarRespuestas(anuncioId) {
    const lista  = document.getElementById(`resp-lista-${anuncioId}`);
    try {
        const res  = await fetch(`/api/anuncios/${anuncioId}/respuestas`);
        const resp = await res.json();

        if (!resp.length) {
            lista.innerHTML = `<p style="font-family:'DM Mono',monospace;font-size:.6rem;
                color:var(--muted);padding:8px 0">Sin respuestas aún. ¡Sé el primero!</p>`;
            return;
        }

        const ahora = Date.now();
        lista.innerHTML = resp.map(r => {
            const esMio   = r.alumno_id === usuario.id;
            const enVentana = ahora - new Date(r.creado_en).getTime() <= 30 * 60 * 1000;
            return `
            <div class="resp-item" id="resp-${r.id}">
                <div class="resp-meta">
                    <span class="resp-autor">${escapeHtml(r.alumno_nombre)}</span>
                    <span class="resp-fecha">${fmtFechaHora(r.creado_en)}</span>
                </div>
                <div class="resp-texto" id="resp-txt-${r.id}">${escapeHtml(r.contenido)}</div>
                ${esMio ? `
                <div class="resp-acciones">
                    ${enVentana ? `<button class="btn-resp-accion" onclick="iniciarEdicionResp(${r.id}, ${anuncioId})">Editar</button>` : ''}
                    <button class="btn-resp-accion danger" onclick="eliminarRespuesta(${r.id}, ${anuncioId})">Eliminar</button>
                </div>` : ''}
            </div>`;
        }).join('');
    } catch(e) {
        lista.innerHTML = `<p style="color:#f87171;font-family:'DM Mono',monospace;font-size:.6rem">Error.</p>`;
    }
}

// ── Enviar respuesta ───────────────────────────────────────
async function enviarRespuesta(anuncioId) {
    const txt = document.getElementById(`txt-resp-${anuncioId}`).value.trim();
    const msg = document.getElementById(`msg-resp-${anuncioId}`);
    if (!txt) { mostrarMsgResp(msg, 'Escribe algo antes de responder.', 'err'); return; }

    const form = new FormData();
    form.append('alumno_id', usuario.id);
    form.append('contenido', txt);

    try {
        const res  = await fetch(`/api/anuncios/${anuncioId}/respuestas`, { method: 'POST', body: form });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        document.getElementById(`txt-resp-${anuncioId}`).value = '';
        document.getElementById(`char-resp-${anuncioId}`).textContent = '0/500';
        mostrarMsgResp(msg, 'Respuesta publicada. ✦', 'ok');
        await cargarRespuestas(anuncioId);
        await cargarAnuncios(); // actualizar contador
    } catch(e) {
        mostrarMsgResp(msg, e.message, 'err');
    }
}

// ── Editar respuesta inline ────────────────────────────────
function iniciarEdicionResp(respId, anuncioId) {
    const textoEl = document.getElementById(`resp-txt-${respId}`);
    const textoActual = textoEl.textContent;
    textoEl.style.display = 'none';

    const edit = document.createElement('div');
    edit.id = `edit-area-${respId}`;
    edit.innerHTML = `
        <textarea class="edit-resp-area" id="edit-txt-${respId}"
            maxlength="500">${textoActual}</textarea>
        <div class="edit-resp-btns">
            <button class="btn-edit-ok" onclick="guardarEdicionResp(${respId}, ${anuncioId})">Guardar</button>
            <button class="btn-edit-cancel" onclick="cancelarEdicionResp(${respId})">Cancelar</button>
        </div>
        <div id="edit-msg-${respId}"></div>`;
    textoEl.parentNode.insertBefore(edit, textoEl.nextSibling);
}

function cancelarEdicionResp(respId) {
    document.getElementById(`resp-txt-${respId}`).style.display = '';
    const el = document.getElementById(`edit-area-${respId}`);
    if (el) el.remove();
}

async function guardarEdicionResp(respId, anuncioId) {
    const txt = document.getElementById(`edit-txt-${respId}`).value.trim();
    const msg = document.getElementById(`edit-msg-${respId}`);
    if (!txt || txt.length > 500) { mostrarMsgResp(msg, 'Contenido inválido.', 'err'); return; }

    const form = new FormData();
    form.append('alumno_id', usuario.id);
    form.append('contenido', txt);

    const res  = await fetch(`/api/anuncios/respuestas/${respId}`, { method: 'PUT', body: form });
    const data = await res.json();
    if (!res.ok) { mostrarMsgResp(msg, data.error, 'err'); return; }

    cancelarEdicionResp(respId);
    await cargarRespuestas(anuncioId);
}

// ── Eliminar respuesta propia ──────────────────────────────
async function eliminarRespuesta(respId, anuncioId) {
    if (!confirm('¿Eliminar tu respuesta?')) return;
    const form = new FormData();
    form.append('usuario_id', usuario.id);
    form.append('rol', usuario.rol);
    await fetch(`/api/anuncios/respuestas/${respId}`, { method: 'DELETE', body: form });
    await cargarRespuestas(anuncioId);
    await cargarAnuncios();
}

// ── Marcar como leído ──────────────────────────────────────
async function marcarLeido(anuncioId) {
    const form = new FormData();
    form.append('alumno_id', usuario.id);
    await fetch(`/api/anuncios/${anuncioId}/leer`, { method: 'POST', body: form });

    // Actualizar visualmente sin recargar todo
    const card = document.getElementById(`card-${anuncioId}`);
    if (card) card.classList.add('leido');
    await cargarAnuncios();
}

// ── Filtros ────────────────────────────────────────────────
function limpiarFiltros() {
    document.getElementById('filtro-curso').value    = '';
    document.getElementById('filtro-desde').value   = '';
    document.getElementById('filtro-hasta').value   = '';
    document.getElementById('filtro-adjuntos').value = '';
    cargarAnuncios();
}

// ── Helpers ────────────────────────────────────────────────
function fmtFecha(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('es-CO', { day:'2-digit', month:'short', year:'numeric' });
}
function fmtFechaHora(str) {
    if (!str) return '—';
    return new Date(str).toLocaleString('es-CO', {
        day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit'
    });
}
function escapeHtml(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function iconoMime(mime) {
    if (mime === 'application/pdf') return '📄';
    if (mime?.startsWith('image'))  return '🖼️';
    if (mime?.startsWith('audio'))  return '🎵';
    if (mime?.startsWith('video'))  return '🎬';
    return '📎';
}
function mostrarMsgResp(el, txt, tipo) {
    el.className = tipo === 'ok' ? 'resp-msg-ok' : 'resp-msg-err';
    el.textContent = txt;
    setTimeout(() => { el.textContent = ''; }, 4000);
}

// ── Init ───────────────────────────────────────────────────
cargarFiltros();
cargarAnuncios();
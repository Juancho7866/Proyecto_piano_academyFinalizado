// ══════════════════════════════════════════════════════════
//  MOTOR DE AUDIO (Web Audio API) - VOLUMEN ALTO Y CLARO
// ══════════════════════════════════════════════════════════
let audioCtx = null;

function getAudioCtx() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioCtx;
}

// Función principal con ganancia multiplicada por 1.8 (sin límite bajo)
function playClick(isAccent, isSubdivision) {
    const ctx = getAudioCtx();
    if (ctx.state === 'suspended') ctx.resume();

    const soundType = document.getElementById('sonido').value;
    let vol = parseFloat(document.getElementById('volume').value);
    // Aumento drástico: factor 1.8 para que suene fuerte (máximo 1.8 real)
    // Si el slider está a 1.0, la ganancia será 1.8; si está a 0.5, será 0.9, etc.
    const gainFactor = 2.0;
    vol = Math.min(2.0, vol * gainFactor); // tope 2.0 para evitar distorsión excesiva

    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    switch (soundType) {
        case 'voz':
            playToneClick(ctx, gain, isAccent ? 880 : 660, 0.2, vol * (isSubdivision ? 0.8 : 1.0));
            break;
        case 'campana':
            playBell(ctx, gain, isAccent, vol);
            break;
        case 'madera':
            playWood(ctx, gain, isAccent, isSubdivision, vol);
            break;
        case 'percusion':
            playPerc(ctx, gain, isAccent, isSubdivision, vol);
            break;
        default: // 'clic' seco
            let freq = isAccent ? 1200 : (isSubdivision ? 700 : 900);
            let dur = isSubdivision ? 0.035 : 0.06;
            let gainFactor = (isAccent ? 1.4 : (isSubdivision ? 1.1 : 1.3));  // <-- AUMENTADO
            playToneClick(ctx, gain, freq, dur, vol * (isAccent ? 1.0 : (isSubdivision ? 0.8 : 0.9)));
            break;
    }
}

function playToneClick(ctx, gain, freq, dur, vol) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + dur);
}

function playBell(ctx, gain, isAccent, vol) {
    // Campana más brillante y fuerte
    const freqs = isAccent ? [1046, 2093, 3136] : [784, 1174, 1568];
    freqs.forEach((f, i) => {
        const o = ctx.createOscillator();
        const g2 = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        // Mayor ganancia y caída más lenta
        g2.gain.setValueAtTime(vol * (0.8 - i * 0.2), ctx.currentTime);
        g2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
        o.connect(g2);
        g2.connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + 0.5);
    });
}

function playWood(ctx, gain, isAccent, isSub, vol) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.025));
    }
    const src = ctx.createBufferSource();
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = isAccent ? 1100 : (isSub ? 550 : 800);
    bpf.Q.value = 5;
    src.buffer = buf;
    // Ganancia elevada
    gain.gain.setValueAtTime(vol * (isAccent ? 1.7 : isSub ? 1.0 : 1.3), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    src.connect(bpf);
    bpf.connect(gain);
    src.start();
    src.stop(ctx.currentTime + 0.15);
}

function playPerc(ctx, gain, isAccent, isSub, vol) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const f = isAccent ? 200 : (isSub ? 120 : 160);
    osc.frequency.setValueAtTime(f * 2.5, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(f, ctx.currentTime + 0.06);
    // Envolvente más fuerte
    gain.gain.setValueAtTime(vol * (isAccent ? 1.1 : isSub ? 0.6 : 0.85), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
}

// ══════════════════════════════════════════════════════════
//  ESTADO DEL METRÓNOMO (sin cambios en lógica)
// ══════════════════════════════════════════════════════════
let bpm = 120;
let isRunning = false;
let beatIndex = 0;
let beatsPerMeasure = 4;
let beatDenominator = 4;
let subdivision = 1;
let silenceOn = 2;
let silenceOff = 0;
let sincopaMode = false;
let measureCount = 0;
let isSilentMeasure = false;

let intervalId = null;
let sessionStartTime = null;
let totalPulses = 0;

let activePattern = null;
const PATTERNS = [
    { name: 'Tango', pattern: [1, 0, 0.5, 0, 1, 0, 0.5, 0] },
    { name: 'Bossa Nova', pattern: [1, 0, 0.5, 1, 0, 0.5, 0, 1] },
    { name: 'Negra + Corcheas', pattern: [1, 0, 0.7, 0.7, 1, 0, 0.7, 0.7] },
    { name: 'Puntillo (♩.♪)', pattern: [1, 0, 0, 0.8, 1, 0, 0, 0.8] },
    { name: 'Síncopa básica', pattern: [0.5, 1, 0, 0.8, 0.5, 1, 0, 0.8] },
    { name: 'Vals (3/4)', pattern: [1, 0.5, 0.5] },
];

// ══════════════════════════════════════════════════════════
//  CONTROL DE TEMPO
// ══════════════════════════════════════════════════════════
function setBpm(val) {
    bpm = Math.max(40, Math.min(240, val));
    document.getElementById('bpm-display').innerHTML = `${bpm}<span class="bpm-unit">BPM</span>`;
    document.getElementById('bpm-slider').value = bpm;
    document.getElementById('slider-label').textContent = bpm;
    document.getElementById('pendulum').style.setProperty('--swing-duration', (60 / bpm) + 's');
    if (isRunning) restartMetronome();
}

function changeBpm(delta) { setBpm(bpm + delta); }

function updateCompas() {
    const val = document.getElementById('compas').value;
    const [n, d] = val.split('/').map(Number);
    beatsPerMeasure = n;
    beatDenominator = d;
    buildBeatDots();
    if (isRunning) restartMetronome();
}

function updateSubdivision() {
    subdivision = parseInt(document.getElementById('subdivision').value);
    if (isRunning) restartMetronome();
}

function buildBeatDots() {
    const cont = document.getElementById('beat-indicators');
    cont.innerHTML = '';
    for (let i = 0; i < beatsPerMeasure; i++) {
        const d = document.createElement('div');
        d.className = 'beat-dot';
        d.id = `dot-${i}`;
        cont.appendChild(d);
    }
}

// ══════════════════════════════════════════════════════════
//  MOTOR DEL METRÓNOMO (subdivisión corregida)
// ══════════════════════════════════════════════════════════
function tick() {
    const isAccentBeat = beatIndex === 0;
    const isEffectiveAccent = sincopaMode ? !isAccentBeat : isAccentBeat;

    if (silenceOff > 0) {
        if (beatIndex === 0) {
            if (isSilentMeasure) {
                measureCount++;
                if (measureCount >= silenceOff) { isSilentMeasure = false; measureCount = 0; }
            } else {
                measureCount++;
                if (measureCount >= silenceOn) { isSilentMeasure = true; measureCount = 0; }
            }
        }
        updateSilenceStatus();
    }

    if (!isSilentMeasure) {
        let vol = 1;
        if (activePattern) {
            const patIdx = (beatIndex * subdivision) % activePattern.pattern.length;
            vol = activePattern.pattern[patIdx];
        }
        if (vol > 0) {
            playClick(isEffectiveAccent, false);
        }

        // Subdivisiones con setTimeout (más preciso)
        if (subdivision > 1) {
            const subIntervalMs = (60000 / bpm) / subdivision;
            for (let s = 1; s < subdivision; s++) {
                setTimeout(() => {
                    if (isRunning && !isSilentMeasure) {
                        playClick(false, true);
                    }
                }, s * subIntervalMs);
            }
        }

        totalPulses++;
    }

    flashBeat(isEffectiveAccent, isSilentMeasure);
    highlightDot(beatIndex, isEffectiveAccent);

    beatIndex = (beatIndex + 1) % beatsPerMeasure;
}

function flashBeat(isAccent, silent) {
    const light = document.getElementById('beat-light');
    const pendulum = document.getElementById('pendulum');
    const dancer = document.getElementById('ninos-dancer');

    if (!silent) {
        light.className = 'beat-light ' + (isAccent ? 'flash-accent' : 'flash');
        setTimeout(() => light.className = 'beat-light', 80);

        if (document.body.classList.contains('skin-ninos') && dancer) {
            dancer.classList.add('bounce');
            setTimeout(() => dancer.classList.remove('bounce'), 150);
        }
    }

    pendulum.classList.toggle('animate', isRunning);
}

function highlightDot(idx, isAccent) {
    document.querySelectorAll('.beat-dot').forEach(d => d.className = 'beat-dot');
    const dot = document.getElementById(`dot-${idx}`);
    if (dot) dot.className = 'beat-dot ' + (isAccent ? 'accent' : 'active');
}

function startMetronome() {
    if (intervalId) clearInterval(intervalId);
    beatIndex = 0;
    measureCount = 0;
    isSilentMeasure = false;
    totalPulses = 0;
    sessionStartTime = Date.now();

    const intervalMs = 60000 / bpm;
    tick();
    intervalId = setInterval(tick, intervalMs);

    document.getElementById('pendulum').classList.add('animate');
    if (silenceOff > 0) {
        document.getElementById('silence-status').style.display = 'block';
    }
}

function stopMetronome() {
    if (intervalId) { clearInterval(intervalId); intervalId = null; }
    document.getElementById('pendulum').classList.remove('animate');
    document.querySelectorAll('.beat-dot').forEach(d => d.className = 'beat-dot');
    document.getElementById('beat-light').className = 'beat-light';
    document.getElementById('silence-status').style.display = 'none';

    const duracion = sessionStartTime ? Math.round((Date.now() - sessionStartTime) / 1000) : 0;
    if (duracion > 3) saveSession(duracion);
}

function restartMetronome() {
    stopMetronome();
    startMetronome();
}

function toggleMetronome() {
    isRunning = !isRunning;
    const btn = document.getElementById('btn-start');
    if (isRunning) {
        btn.textContent = '⏹ DETENER';
        btn.classList.add('running');
        startMetronome();
    } else {
        btn.textContent = '▶ INICIAR';
        btn.classList.remove('running');
        stopMetronome();
    }
}

// ══════════════════════════════════════════════════════════
//  MODOS PEDAGÓGICOS
// ══════════════════════════════════════════════════════════
function updateSilenceStatus() {
    silenceOn = parseInt(document.getElementById('silence-on').value);
    silenceOff = parseInt(document.getElementById('silence-off').value);
    const badge = document.getElementById('silence-badge');
    if (isSilentMeasure) {
        badge.textContent = `🔇 SILENCIO — mantén el pulso (${measureCount}/${silenceOff})`;
        badge.style.background = 'rgba(200,60,60,0.15)';
        badge.style.borderColor = '#cc3333';
        badge.style.color = '#ff6666';
    } else {
        badge.textContent = `🔊 Sonando — compás ${measureCount}/${silenceOn}`;
        badge.style.background = '';
        badge.style.borderColor = '';
        badge.style.color = '';
    }
}

function toggleSincopa() {
    sincopaMode = !sincopaMode;
    const btn = document.getElementById('btn-sincopa');
    const lbl = document.getElementById('sincopa-label');
    btn.textContent = sincopaMode ? 'Desactivar Síncopa' : 'Activar Síncopa';
    btn.style.borderColor = sincopaMode ? 'var(--gold)' : '';
    btn.style.color = sincopaMode ? 'var(--gold)' : '';
    lbl.textContent = sincopaMode ? 'Acento en tiempos DÉBILES (síncopa activa)' : 'Acento en tiempo fuerte (normal)';
}

function buildPatternGrid() {
    const grid = document.getElementById('patron-grid');
    if (!grid) return;
    grid.innerHTML = '';
    PATTERNS.forEach((p, i) => {
        const card = document.createElement('div');
        card.className = 'preset-card';
        card.onclick = () => setPattern(i, card);
        card.innerHTML = `<div class="preset-name">${p.name}</div>
            <div class="preset-meta">${p.pattern.map(v => v === 0 ? '·' : v === 1 ? '●' : '○').join(' ')}</div>`;
        grid.appendChild(card);
    });
}

function setPattern(idx, el) {
    document.querySelectorAll('#patron-grid .preset-card').forEach(c => c.style.borderColor = '');
    if (activePattern === PATTERNS[idx]) {
        activePattern = null;
    } else {
        activePattern = PATTERNS[idx];
        el.style.borderColor = 'var(--gold)';
    }
}

// ══════════════════════════════════════════════════════════
//  SKINS, TABS, API (sin cambios funcionales)
// ══════════════════════════════════════════════════════════
function changeSkin(skin) {
    document.body.className = 'skin-' + skin;
}

function showTab(id, btn) {
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    btn.classList.add('active');
}

function getToken() {
    const u = localStorage.getItem('usuario');
    if (!u) return null;
    const parsed = JSON.parse(u);
    return parsed.token || parsed.id || null;
}

function getUsuario() {
    const u = localStorage.getItem('usuario');
    return u ? JSON.parse(u) : null;
}
//__________________

async function saveSession(duracion) {
    const usuario = getUsuario();
    if (!usuario) return;
    try {
        await fetch('/metronomo/sesion', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                usuario_id: usuario.id,
                bpm,
                compas_numerador: beatsPerMeasure,
                compas_denominador: beatDenominator,
                subdivision,
                modo_silencio: silenceOff,
                sonido: document.getElementById('sonido').value,
                skin: document.getElementById('skin').value,
                duracion_segundos: duracion,
                total_pulsos: totalPulses
            })
        });
        loadHistorial();
    } catch (e) { console.warn('No se pudo guardar sesión:', e); }
}

async function savePreset() {
    const usuario = getUsuario();
    const nombre = document.getElementById('preset-nombre').value.trim();
    if (!nombre || !usuario) return;
    try {
        await fetch('/metronomo/preset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                usuario_id: usuario.id,
                nombre,
                bpm,
                compas_numerador: beatsPerMeasure,
                compas_denominador: beatDenominator,
                subdivision,
                sonido: document.getElementById('sonido').value,
                skin: document.getElementById('skin').value
            })
        });
        document.getElementById('preset-nombre').value = '';
        loadPresets();
    } catch (e) { console.warn('Error al guardar preset:', e); }
}

async function deletePreset(id, e) {
    e.stopPropagation();
    const usuario = getUsuario();
    if (!usuario) return;
    try {
        await fetch(`/metronomo/preset/${id}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ usuario_id: usuario.id })
        });
        loadPresets();
    } catch (e) { console.warn('Error al eliminar preset:', e); }
}

async function loadPresets() {
    const usuario = getUsuario();
    if (!usuario) return;
    try {
        const data = await (await fetch(`/metronomo/presets?usuario_id=${usuario.id}`)).json();
        const grid = document.getElementById('presets-grid');
        if (!grid) return;
        if (!data.length) {
            grid.innerHTML = '<p style="color:var(--text-dim); font-size:0.85rem;">No tienes presets guardados aún.</p>';
            return;
        }
        grid.innerHTML = '';
        data.forEach(p => {
            const card = document.createElement('div');
            card.className = 'preset-card';
            card.onclick = () => loadPreset(p);
            card.innerHTML = `
                <button class="preset-delete" onclick="deletePreset(${p.id}, event)">✕</button>
                <div class="preset-name">${p.nombre}</div>
                <div class="preset-meta">${p.bpm} BPM · ${p.compas_numerador}/${p.compas_denominador}</div>`;
            grid.appendChild(card);
        });
    } catch (e) { console.warn('Error al cargar presets:', e); }
}

async function loadHistorial() {
    const usuario = getUsuario();
    if (!usuario) return;
    try {
        const [histData, statsData] = await Promise.all([
            fetch(`/metronomo/historial?usuario_id=${usuario.id}`).then(r => r.json()),
            fetch(`/metronomo/estadisticas?usuario_id=${usuario.id}`).then(r => r.json())
        ]);

        const statSesiones = document.getElementById('stat-sesiones');
        if (statSesiones) statSesiones.textContent = statsData.total_sesiones ?? '—';
        const statTiempo = document.getElementById('stat-tiempo');
        if (statTiempo) statTiempo.textContent = statsData.tiempo_total_segundos
            ? Math.round(statsData.tiempo_total_segundos / 60) : '0';
        const statBpmAvg = document.getElementById('stat-bpm-avg');
        if (statBpmAvg) statBpmAvg.textContent = statsData.bpm_promedio
            ? Math.round(statsData.bpm_promedio) : '—';
        const statPulsos = document.getElementById('stat-pulsos');
        if (statPulsos) statPulsos.textContent = statsData.pulsos_totales ?? '0';
        const statBpmMax = document.getElementById('stat-bpm-max');
        if (statBpmMax) statBpmMax.textContent = statsData.bpm_maximo ?? '—';
        const statBpmMin = document.getElementById('stat-bpm-min');
        if (statBpmMin) statBpmMin.textContent = statsData.bpm_minimo || '—';

        const list = document.getElementById('history-list');
        if (!list) return;
        if (!histData.length) {
            list.innerHTML = '<p style="color:var(--text-dim); font-size:0.85rem;">Sin historial aún.</p>';
            return;
        }
        list.innerHTML = '';
        histData.slice(0, 20).forEach(s => {
            const fecha = new Date(s.fecha_sesion).toLocaleDateString('es-CO', {
                day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
            });
            list.innerHTML += `
                <div class="history-item">
                    <div>
                        <div class="hi-main">${s.bpm} BPM</div>
                        <div class="hi-sub">${s.compas_numerador}/${s.compas_denominador} · ${s.sonido}</div>
                    </div>
                    <div class="hi-right">
                        <div class="hi-sub">${Math.round((s.duracion_segundos || 0) / 60)} min</div>
                        <div class="hi-sub">${fecha}</div>
                    </div>
                </div>`;
        });
    } catch (e) { console.warn('Error al cargar historial:', e); }
}
//__________

// ══════════════════════════════════════════════════════════
//  ATAJOS DE TECLADO
// ══════════════════════════════════════════════════════════
document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    switch (e.code) {
        case 'Space': e.preventDefault(); toggleMetronome(); break;
        case 'ArrowUp': changeBpm(1); break;
        case 'ArrowDown': changeBpm(-1); break;
        case 'ArrowRight': changeBpm(5); break;
        case 'ArrowLeft': changeBpm(-5); break;
    }
});

// ══════════════════════════════════════════════════════════
//  INICIALIZACIÓN
// ══════════════════════════════════════════════════════════
(function init() {
    buildBeatDots();
    buildPatternGrid();
    document.getElementById('pendulum').style.setProperty('--swing-duration', (60 / bpm) + 's');

    const token = getUsuario();
    if (token) {
        const warnPresets = document.getElementById('login-warn-presets');
        const presetsContent = document.getElementById('presets-content');
        const warnHist = document.getElementById('login-warn-hist');
        const historialContent = document.getElementById('historial-content');
        if (warnPresets) warnPresets.style.display = 'none';
        if (presetsContent) presetsContent.style.display = 'block';
        if (warnHist) warnHist.style.display = 'none';
        if (historialContent) historialContent.style.display = 'block';
        loadPresets();
        loadHistorial();
    }

    const silenceOnSelect = document.getElementById('silence-on');
    const silenceOffSelect = document.getElementById('silence-off');
    if (silenceOnSelect) {
        silenceOnSelect.addEventListener('change', () => {
            silenceOn = parseInt(silenceOnSelect.value);
        });
    }
    if (silenceOffSelect) {
        silenceOffSelect.addEventListener('change', () => {
            silenceOff = parseInt(silenceOffSelect.value);
            const statusDiv = document.getElementById('silence-status');
            if (statusDiv) statusDiv.style.display = (silenceOff > 0 && isRunning) ? 'block' : 'none';
        });
    }
})();
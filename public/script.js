function mostrarTab(tab) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('activo'));
    document.querySelectorAll('.formulario').forEach(f => f.classList.remove('activo'));

    if (tab === 'login') {
        document.querySelectorAll('.tab')[0].classList.add('activo');
        document.getElementById('form-login').classList.add('activo');
    } else {
        document.querySelectorAll('.tab')[1].classList.add('activo');
        document.getElementById('form-registro').classList.add('activo');
    }
}

// A dónde se redirige a cada rol tras iniciar sesión.
// index.html es el panel adaptativo (muestra herramientas de profesor,
// enlaces de anuncios por rol, etc.). Cambia aquí los destinos cuando
// tengas páginas dedicadas (p. ej. un panel de administración).
const PANEL_POR_ROL = {
    alumno: '/index.html',
    profesor: '/index.html',
    administrador: '/index.html'
};

async function iniciarSesion() {
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const rol = document.getElementById('login-rol').value;
    const msg = document.getElementById('msg-login');

    // Validación en cliente
    if (!email || !password || !rol) {
        msg.className = 'mensaje error';
        msg.textContent = '✦ Completa email, contraseña y selecciona tu rol.';
        return;
    }

    try {
        const res = await fetch('/usuarios/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, rol })
        });
        const data = await res.json();

        if (res.ok) {
            localStorage.setItem('token', data.token);
            localStorage.setItem('usuario', JSON.stringify(data.usuario));
            msg.className = 'mensaje exito';
            msg.textContent = `✦ Bienvenido ${data.usuario.nombre}. Redirigiendo...`;

            const destino = PANEL_POR_ROL[data.usuario.rol] || '/index.html';
            setTimeout(() => window.location.href = destino, 1200);
        } else {
            // data.error incluye el mensaje específico de rol cuando aplica:
            // "No puedes iniciar sesión como X. Tu rol registrado es Y."
            msg.className = 'mensaje error';
            msg.textContent = '✦ ' + data.error;
        }
    } catch {
        msg.className = 'mensaje error';
        msg.textContent = '✦ Error de conexión.';
    }
}

async function registrarse() {
    const nombre = document.getElementById('reg-nombre').value;
    const email = document.getElementById('reg-email').value;
    const password = document.getElementById('reg-password').value;
    const rol = document.getElementById('reg-rol').value;
    const msg = document.getElementById('msg-registro');

    try {
        const res = await fetch('/usuarios/registro', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nombre, email, password, rol })
        });
        const data = await res.json();

        if (res.ok) {
            msg.className = 'mensaje exito';
            msg.textContent = '✦ Cuenta creada. ¡Iniciá sesión!';
            setTimeout(() => mostrarTab('login'), 2000);
        } else {
            msg.className = 'mensaje error';
            msg.textContent = '✦ ' + data.error;
        }
    } catch {
        msg.className = 'mensaje error';
        msg.textContent = '✦ Error de conexión.';
    }
}
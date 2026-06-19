// public/auth.js
// Maneja la sesión en el frontend:
//   1) Pinta dinámicamente el botón INICIAR/CERRAR SESIÓN en la navbar.
//   2) Cierra sesión (destruye token + usuario) y redirige al login.
//   3) Protege la página según los roles indicados en <body data-roles="...">.
//
// Para usarlo en una página basta con incluir:  <script src="auth.js"></script>
// y (si la página es protegida) añadir al <body>:  data-roles="alumno,profesor,administrador"
(function () {
    'use strict';

    const LOGIN_URL = '/login.html';
    const INICIO_URL = '/index.html';

    function getUsuario() {
        try { return JSON.parse(localStorage.getItem('usuario') || 'null'); }
        catch { return null; }
    }
    function getToken() { return localStorage.getItem('token'); }
    function estaAutenticado() { return !!getToken() && !!getUsuario(); }

    function cerrarSesion(e) {
        if (e) e.preventDefault();
        // Destruir la sesión completa
        localStorage.removeItem('token');
        localStorage.removeItem('usuario');
        // replace() evita que el botón "atrás" del navegador devuelva a la zona privada
        window.location.replace(LOGIN_URL);
    }

    // Convierte el enlace de sesión del nav en INICIAR o CERRAR según el estado.
    function pintarBotonSesion() {
        // 1) Si la página declara un elemento explícito con id="nav-sesion", se usa ese.
        let destino = document.getElementById('nav-sesion');

        // 2) Si no, se busca automáticamente el enlace que apunta a login.html.
        if (!destino) {
            destino = Array.from(document.querySelectorAll('nav a'))
                .find(a => (a.getAttribute('href') || '').includes('login.html'));
        }
        if (!destino) return;

        if (estaAutenticado()) {
            const usuario = getUsuario();
            destino.textContent = 'CERRAR SESIÓN';
            destino.setAttribute('href', '#');
            destino.onclick = cerrarSesion;
            destino.title = `Sesión de ${usuario.nombre} (${usuario.rol})`;
        } else {
            destino.textContent = 'INICIAR SESIÓN';
            destino.setAttribute('href', LOGIN_URL);
            destino.onclick = null;
        }
    }

    // Protege la página según <body data-roles="rol1,rol2,...">.
    // Sin data-roles → la página es pública (solo cambia el botón).
    function protegerPagina() {
        const attr = document.body.getAttribute('data-roles');
        if (!attr) return; // página pública

        const rolesPermitidos = attr.split(',').map(r => r.trim()).filter(Boolean);

        if (!estaAutenticado()) {
            window.location.replace(LOGIN_URL);
            return;
        }

        const usuario = getUsuario();
        if (rolesPermitidos.length && !rolesPermitidos.includes(usuario.rol)) {
            alert('No tienes permiso para acceder a esta sección con tu rol.');
            window.location.replace(INICIO_URL);
        }
    }

    function init() {
        protegerPagina();   // primero bloquea si no corresponde
        pintarBotonSesion();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // Por si necesitas usarlo manualmente desde otros scripts
    window.Auth = { getUsuario, getToken, estaAutenticado, cerrarSesion };
})();
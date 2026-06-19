// middlewares/auth.js
// Middleware reutilizable para proteger rutas en el backend.
const jwt = require('jsonwebtoken');
require('dotenv').config();

// Verifica que la petición traiga un token JWT válido.
// Acepta tanto "Authorization: Bearer <token>" como el token directo.
function verificarToken(req, res, next) {
    const header = req.headers['authorization'] || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : header;

    if (!token) {
        return res.status(401).json({ error: "Token requerido. Inicia sesión." });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.usuario = decoded; // { id, rol, iat, exp }
        next();
    } catch (error) {
        // Cubre token mal formado y token expirado (sesión > 8h)
        return res.status(401).json({ error: "Sesión inválida o expirada." });
    }
}

// Restringe el acceso a uno o varios roles. Úsalo SIEMPRE después de verificarToken.
// Ejemplo: router.post('/', verificarToken, verificarRol('profesor', 'administrador'), ctrl.crear);
function verificarRol(...rolesPermitidos) {
    return (req, res, next) => {
        if (!req.usuario) {
            return res.status(401).json({ error: "No autenticado." });
        }
        if (!rolesPermitidos.includes(req.usuario.rol)) {
            return res.status(403).json({ error: "No tienes permiso para esta acción." });
        }
        next();
    };
}

module.exports = { verificarToken, verificarRol };
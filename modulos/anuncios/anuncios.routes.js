const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const ctrl = require('./anuncios.controller');

// Multer — igual que en cursos
const storage = multer.diskStorage({
    destination: 'public/uploads/',
    filename: (req, file, cb) => {
        cb(null, Date.now() + path.extname(file.originalname));
    }
});
const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
    fileFilter: (req, file, cb) => {
        const permitidos = ['.pdf', '.jpg', '.jpeg', '.png', '.mp3', '.mp4'];
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, permitidos.includes(ext));
    }
});

// ── Listar anuncios (alumno, profesor, admin) ──────────────
router.get('/', ctrl.listarAnuncios);

// ── Respuestas de un anuncio ───────────────────────────────
router.get('/:id/respuestas', ctrl.listarRespuestas);

// ── Profesor / Admin: CRUD anuncios ───────────────────────
// POST y PUT pueden traer archivos → upload.array(...)
router.post('/', upload.array('archivos', 3), ctrl.crearAnuncio);
router.put('/:id', upload.array('archivos', 3), ctrl.editarAnuncio);
// Estas rutas reciben un FormData SOLO con campos de texto (usuario_id, rol),
// por eso necesitan upload.none() para que req.body se llene correctamente.
router.delete('/:id', upload.none(), ctrl.eliminarAnuncio);
router.patch('/:id/estado', upload.none(), ctrl.toggleEstado);
router.delete('/adjuntos/:adjuntoId', upload.none(), ctrl.eliminarAdjunto);

// ── Alumno: respuestas y lecturas ──────────────────────────
router.post('/:id/respuestas', upload.none(), ctrl.crearRespuesta);
router.put('/respuestas/:respuestaId', upload.none(), ctrl.editarRespuesta);
router.delete('/respuestas/:respuestaId', upload.none(), ctrl.eliminarRespuesta);
router.post('/:id/leer', upload.none(), ctrl.marcarLeido);

module.exports = router;

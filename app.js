const express = require('express');
const path = require('path');
const db = require('./db');
const push = require('./push');
const { generarReporte } = require('./reporte');

const app = express();
app.use(express.json());
// En Express 5 req.body queda undefined si la petición no trae cuerpo
app.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, ruta) {
    // El Service Worker siempre se revisa contra el servidor para detectar versiones nuevas
    if (ruta.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
  },
}));

const ESTADOS = ['pendiente', 'en proceso', 'terminada'];
const PRIORIDADES = ['alta', 'media', 'baja'];

const buscar = (id) => db.prepare('SELECT * FROM tareas WHERE id = ?').get(id);

// Valida latitud y longitud: ambas ausentes/null o ambas números en rango
function validarUbicacion(latitud, longitud) {
  const vacia = (v) => v === undefined || v === null;
  if (vacia(latitud) && vacia(longitud)) return null;
  if (typeof latitud !== 'number' || typeof longitud !== 'number'
      || !Number.isFinite(latitud) || !Number.isFinite(longitud)
      || latitud < -90 || latitud > 90 || longitud < -180 || longitud > 180) {
    return 'Ubicación no válida';
  }
  return null;
}

// RF02: consultar tareas
app.get('/api/tareas', (req, res) => {
  res.json(db.prepare('SELECT * FROM tareas ORDER BY id').all());
});

// RF01 y RF06: registrar tarea (con prioridad y ubicación opcional)
app.post('/api/tareas', (req, res) => {
  const {
    nombre, descripcion = '', prioridad = 'media', latitud = null, longitud = null, id_cliente: idCliente = null,
  } = req.body;
  if (!nombre || typeof nombre !== 'string' || !nombre.trim()) {
    return res.status(400).json({ error: 'El nombre es obligatorio' });
  }
  if (typeof descripcion !== 'string') {
    return res.status(400).json({ error: 'La descripción debe ser texto' });
  }
  if (!PRIORIDADES.includes(prioridad)) {
    return res.status(400).json({ error: 'Prioridad no válida' });
  }
  const errorUbicacion = validarUbicacion(latitud, longitud);
  if (errorUbicacion) return res.status(400).json({ error: errorUbicacion });
  if (idCliente !== null && (typeof idCliente !== 'string' || idCliente.length > 64)) {
    return res.status(400).json({ error: 'Identificador de cliente no válido' });
  }

  // Si la tarea ya llegó antes (reintento de una sincronización), no se duplica
  if (idCliente) {
    const existente = db.prepare('SELECT * FROM tareas WHERE id_cliente = ?').get(idCliente);
    if (existente) return res.status(200).json(existente);
  }

  const info = db
    .prepare('INSERT INTO tareas (nombre, descripcion, prioridad, latitud, longitud, id_cliente) VALUES (?, ?, ?, ?, ?, ?)')
    .run(nombre.trim(), descripcion, prioridad, latitud, longitud, idCliente);
  const tarea = buscar(info.lastInsertRowid);

  // Push a los demás miembros del equipo (no a quien la registró)
  push.notificarATodos({
    titulo: tarea.prioridad === 'alta' ? 'Nueva tarea de prioridad alta' : 'Nueva tarea en el equipo',
    cuerpo: `${tarea.nombre} · prioridad ${tarea.prioridad}`,
    url: '/#/tareas',
    etiqueta: `tarea-${tarea.id}`,
  }, req.get('X-Suscripcion'));

  res.status(201).json(tarea);
});

// RF03 y RF06: editar tarea
app.put('/api/tareas/:id', (req, res) => {
  const actual = buscar(req.params.id);
  if (!actual) return res.status(404).json({ error: 'Tarea no encontrada' });

  const nombre = req.body.nombre !== undefined ? req.body.nombre : actual.nombre;
  const descripcion = req.body.descripcion !== undefined ? req.body.descripcion : actual.descripcion;
  const prioridad = req.body.prioridad !== undefined ? req.body.prioridad : actual.prioridad;

  if (!nombre || typeof nombre !== 'string' || !nombre.trim()) {
    return res.status(400).json({ error: 'El nombre es obligatorio' });
  }
  if (typeof descripcion !== 'string') {
    return res.status(400).json({ error: 'La descripción debe ser texto' });
  }
  if (!PRIORIDADES.includes(prioridad)) {
    return res.status(400).json({ error: 'Prioridad no válida' });
  }
  db.prepare('UPDATE tareas SET nombre = ?, descripcion = ?, prioridad = ? WHERE id = ?')
    .run(nombre.trim(), descripcion, prioridad, req.params.id);
  res.json(buscar(req.params.id));
});

// RF05: cambiar estado
app.patch('/api/tareas/:id/estado', (req, res) => {
  if (!buscar(req.params.id)) return res.status(404).json({ error: 'Tarea no encontrada' });
  if (!ESTADOS.includes(req.body.estado)) {
    return res.status(400).json({ error: 'Estado no válido' });
  }
  db.prepare('UPDATE tareas SET estado = ? WHERE id = ?').run(req.body.estado, req.params.id);
  res.json(buscar(req.params.id));
});

// RF04: eliminar tarea
app.delete('/api/tareas/:id', (req, res) => {
  if (!buscar(req.params.id)) return res.status(404).json({ error: 'Tarea no encontrada' });
  db.prepare('DELETE FROM tareas WHERE id = ?').run(req.params.id);
  res.json({ mensaje: 'Tarea eliminada' });
});

// Notificaciones push: clave pública VAPID y registro de suscripciones
app.get('/api/push/clave-publica', (req, res) => {
  res.json({ clave: push.clavePublica() });
});

app.post('/api/push/suscribir', (req, res) => {
  if (!push.esSuscripcionValida(req.body)) {
    return res.status(400).json({ error: 'Suscripción no válida' });
  }
  push.guardarSuscripcion(req.body);
  res.status(201).json({ mensaje: 'Suscripción registrada' });
});

app.delete('/api/push/suscribir', (req, res) => {
  if (!req.body || typeof req.body.endpoint !== 'string') {
    return res.status(400).json({ error: 'Suscripción no válida' });
  }
  push.eliminarSuscripcion(req.body.endpoint);
  res.json({ mensaje: 'Suscripción eliminada' });
});

// Vista generada en el servidor
app.get('/reporte', (req, res) => {
  const tareas = db.prepare('SELECT * FROM tareas ORDER BY id').all();
  res.type('html').send(generarReporte(tareas));
});

module.exports = app;

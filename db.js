const Database = require('better-sqlite3');

// En pruebas usa una BD en memoria; en uso normal, el archivo tasks.db
const db = new Database(process.env.NODE_ENV === 'test' ? ':memory:' : 'tasks.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS tareas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    descripcion TEXT DEFAULT '',
    estado TEXT NOT NULL DEFAULT 'pendiente',
    prioridad TEXT NOT NULL DEFAULT 'media'
  )
`);

// Migración: agrega las columnas nuevas a una BD existente sin perder datos.
// - latitud / longitud: ubicación donde se registró la tarea (geolocalización)
// - id_cliente: identificador generado en el navegador para que una tarea
//   creada sin conexión no se duplique si se reenvía al sincronizar
const columnas = db.prepare('PRAGMA table_info(tareas)').all().map((c) => c.name);
if (!columnas.includes('latitud')) db.exec('ALTER TABLE tareas ADD COLUMN latitud REAL');
if (!columnas.includes('longitud')) db.exec('ALTER TABLE tareas ADD COLUMN longitud REAL');
if (!columnas.includes('id_cliente')) db.exec('ALTER TABLE tareas ADD COLUMN id_cliente TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tareas_id_cliente ON tareas(id_cliente)');

// Suscripciones a notificaciones push (una por navegador)
db.exec(`
  CREATE TABLE IF NOT EXISTS suscripciones (
    endpoint TEXT PRIMARY KEY,
    datos TEXT NOT NULL
  )
`);

module.exports = db;

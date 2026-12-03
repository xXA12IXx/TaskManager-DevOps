// Notificaciones push (Push API + protocolo Web Push con claves VAPID)
const fs = require('fs');
const path = require('path');
const webpush = require('web-push');
const db = require('./db');

const ARCHIVO_CLAVES = path.join(__dirname, 'vapid.json');
const enPruebas = process.env.NODE_ENV === 'test';

// Las claves VAPID identifican a este servidor ante el servicio de push del
// navegador. Se toman de variables de entorno; si no existen se generan una
// sola vez y se guardan en vapid.json (ignorado por git).
function obtenerClaves() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  }
  if (enPruebas) return webpush.generateVAPIDKeys();
  if (fs.existsSync(ARCHIVO_CLAVES)) {
    return JSON.parse(fs.readFileSync(ARCHIVO_CLAVES, 'utf8'));
  }
  const claves = webpush.generateVAPIDKeys();
  fs.writeFileSync(ARCHIVO_CLAVES, JSON.stringify(claves, null, 2));
  return claves;
}

const claves = obtenerClaves();
webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:admin@taskmanager.local',
  claves.publicKey,
  claves.privateKey
);

const clavePublica = () => claves.publicKey;

function esSuscripcionValida(s) {
  return Boolean(
    s && typeof s.endpoint === 'string' && /^https:\/\//.test(s.endpoint)
      && s.keys && typeof s.keys.p256dh === 'string' && typeof s.keys.auth === 'string'
  );
}

function guardarSuscripcion(s) {
  const datos = JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } });
  db.prepare(`INSERT INTO suscripciones (endpoint, datos) VALUES (?, ?)
              ON CONFLICT(endpoint) DO UPDATE SET datos = excluded.datos`).run(s.endpoint, datos);
}

function eliminarSuscripcion(endpoint) {
  return db.prepare('DELETE FROM suscripciones WHERE endpoint = ?').run(endpoint).changes;
}

// Envía la notificación a todas las suscripciones excepto a la del autor.
// No bloquea la respuesta de la API; las suscripciones caducadas se borran.
function notificarATodos(mensaje, excluirEndpoint) {
  if (enPruebas) return;
  const filas = db.prepare('SELECT endpoint, datos FROM suscripciones').all();
  const carga = JSON.stringify(mensaje);
  filas
    .filter((f) => f.endpoint !== excluirEndpoint)
    .forEach((f) => {
      webpush.sendNotification(JSON.parse(f.datos), carga, { TTL: 60 * 60 * 24 }).catch((error) => {
        if (error.statusCode === 404 || error.statusCode === 410) {
          eliminarSuscripcion(f.endpoint);
        } else {
          console.error('Error al enviar push:', error.statusCode || error.message);
        }
      });
    });
}

module.exports = { clavePublica, esSuscripcionValida, guardarSuscripcion, eliminarSuscripcion, notificarATodos };

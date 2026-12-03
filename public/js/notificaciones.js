// Notificaciones: API Notification (locales) y Push API (enviadas por el servidor)
const { leerAjuste, guardarAjuste, llamarApi } = self.TMDatos;

export const soportaNotificaciones = () => 'Notification' in window;
export const soportaPush = () => 'serviceWorker' in navigator && 'PushManager' in window;

// 'granted', 'denied', 'default' o 'no-soportado'
export const permiso = () => (soportaNotificaciones() ? Notification.permission : 'no-soportado');

export async function activas() {
  return permiso() === 'granted' && (await leerAjuste('notificaciones', true));
}

// Debe llamarse desde una acción del usuario (clic), como piden los navegadores
export async function solicitarPermiso() {
  if (!soportaNotificaciones()) return 'no-soportado';
  const resultado = await Notification.requestPermission();
  if (resultado === 'granted') await guardarAjuste('notificaciones', true);
  return resultado;
}

const registroListo = () => Promise.race([
  navigator.serviceWorker ? navigator.serviceWorker.ready : Promise.reject(),
  new Promise((_, rechazar) => setTimeout(rechazar, 3000)),
]);

// Muestra una notificación local. Se usa el Service Worker para que funcione
// también en Android, donde `new Notification()` no está permitido.
export async function notificar(titulo, { cuerpo = '', url = '/#/home', etiqueta } = {}) {
  if (!(await activas())) return false;
  const opciones = {
    body: cuerpo,
    icon: '/icons/icono-192.png',
    badge: '/icons/favicon-32.png',
    tag: etiqueta,
    data: { url },
  };
  try {
    const registro = await registroListo();
    await registro.showNotification(titulo, opciones);
  } catch (e) {
    try { new Notification(titulo, opciones); } catch (_) { return false; }
  }
  return true;
}

// ---------- Push ----------
function base64UrlABytes(base64) {
  const relleno = '='.repeat((4 - (base64.length % 4)) % 4);
  const crudo = atob((base64 + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...crudo].map((c) => c.charCodeAt(0)));
}

export async function suscripcionActual() {
  if (!soportaPush()) return null;
  try {
    const registro = await registroListo();
    return await registro.pushManager.getSubscription();
  } catch (e) {
    return null;
  }
}

// Suscribe este navegador al servicio de push y registra la suscripción en el servidor.
// Requiere conexión (el servicio de push del navegador está en Internet).
export async function suscribirPush() {
  if (!soportaPush() || permiso() !== 'granted') return null;
  const registro = await registroListo();
  let suscripcion = await registro.pushManager.getSubscription();
  if (!suscripcion) {
    const { clave } = await llamarApi('GET', '/api/push/clave-publica');
    suscripcion = await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlABytes(clave),
    });
  }
  await llamarApi('POST', '/api/push/suscribir', suscripcion.toJSON());
  await guardarAjuste('pushEndpoint', suscripcion.endpoint);
  return suscripcion;
}

export async function cancelarPush() {
  const suscripcion = await suscripcionActual();
  if (suscripcion) {
    await llamarApi('DELETE', '/api/push/suscribir', { endpoint: suscripcion.endpoint }).catch(() => {});
    await suscripcion.unsubscribe();
  }
  await guardarAjuste('pushEndpoint', null);
}

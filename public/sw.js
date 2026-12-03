/*
 * Service Worker de TaskManager
 * - Caché estática: recursos esenciales (app shell) que se guardan al instalar.
 * - Caché dinámica: recursos que se consultan durante el uso (reporte, fuentes, API).
 * - Background Sync: envía los cambios hechos sin conexión cuando vuelve la red.
 * - Push: muestra las notificaciones que envía el servidor.
 */
importScripts('/js/datos.js');

const VERSION = 'v2';
const CACHE_ESTATICA = `taskmanager-estatica-${VERSION}`;
const CACHE_DINAMICA = `taskmanager-dinamica-${VERSION}`;
const LIMITE_DINAMICA = 60;
const ETIQUETA_SYNC = 'sincronizar-tareas';

const RECURSOS_ESTATICOS = [
  '/',
  '/index.html',
  '/css/style.css',
  '/js/datos.js',
  '/js/app.js',
  '/js/vistas.js',
  '/js/notificaciones.js',
  '/js/dispositivo.js',
  '/manifest.webmanifest',
  '/icons/logo.svg',
  '/icons/icono-192.png',
  '/icons/icono-512.png',
  '/icons/icono-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-32.png',
];

// ---------- Ciclo de vida ----------
self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE_ESTATICA);
    await cache.addAll(RECURSOS_ESTATICOS.map((url) => new Request(url, { cache: 'reload' })));
    // La primera instalación se activa de inmediato; las actualizaciones esperan
    // a que el usuario acepte "Actualizar" para no cambiar la app a media tarea.
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres
      .filter((n) => n.startsWith('taskmanager-') && n !== CACHE_ESTATICA && n !== CACHE_DINAMICA)
      .map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (evento) => {
  if (evento.data && evento.data.tipo === 'ACTUALIZAR') self.skipWaiting();
});

// ---------- Estrategias de caché ----------
async function limitarCache(nombre, maximo) {
  const cache = await caches.open(nombre);
  const claves = await cache.keys();
  for (let i = 0; i < claves.length - maximo; i++) await cache.delete(claves[i]);
}

async function guardarEnDinamica(solicitud, respuesta) {
  if (!respuesta || (!respuesta.ok && respuesta.type !== 'opaque')) return;
  const cache = await caches.open(CACHE_DINAMICA);
  await cache.put(solicitud, respuesta);
  limitarCache(CACHE_DINAMICA, LIMITE_DINAMICA);
}

// Primero la caché; si no está, la red (y se guarda en la caché dinámica)
async function primeroCache(solicitud) {
  const enCache = await caches.match(solicitud);
  if (enCache) return enCache;
  const respuesta = await fetch(solicitud);
  guardarEnDinamica(solicitud, respuesta.clone());
  return respuesta;
}

// Guarda la respuesta en la caché estática si es parte del app shell; si no, en la dinámica
async function guardarRespuesta(solicitud, respuesta, clave) {
  if (!respuesta || !respuesta.ok) return;
  if (RECURSOS_ESTATICOS.includes(clave)) {
    const estatica = await caches.open(CACHE_ESTATICA);
    await estatica.put(clave, respuesta);
  } else {
    await guardarEnDinamica(solicitud, respuesta);
  }
}

// Código de la app (HTML, CSS y JS): primero la red para ver siempre la versión
// más reciente. Si no hay conexión o el servidor tarda más de 3 s, se usa la
// copia guardada (y la respuesta de la red, si llega después, actualiza la caché).
const ESPERA_RED_MS = 3000;

async function primeroRedConLimite(solicitud, evento, clave) {
  const enCache = () => caches.match(clave, { ignoreSearch: true });
  const desdeRed = fetch(solicitud).then((respuesta) => {
    evento.waitUntil(guardarRespuesta(solicitud, respuesta.clone(), clave));
    return respuesta;
  });
  evento.waitUntil(desdeRed.catch(() => null));

  let temporizador;
  const tiempoAgotado = new Promise((resolver) => {
    temporizador = setTimeout(() => resolver('agotado'), ESPERA_RED_MS);
  });
  try {
    const resultado = await Promise.race([desdeRed, tiempoAgotado]);
    if (resultado !== 'agotado') return resultado;
    // La red está lenta: si hay copia guardada se usa; si no, se sigue esperando
    return (await enCache()) || (await desdeRed);
  } catch (e) {
    // Sin conexión
    return (await enCache()) || new Response('Recurso no disponible sin conexión', { status: 504 });
  } finally {
    clearTimeout(temporizador);
  }
}

// Íconos, manifest y otros recursos que casi no cambian: caché y actualización en segundo plano
async function cacheYActualizar(solicitud, evento) {
  const clave = new URL(solicitud.url).pathname;
  const enCache = await caches.match(solicitud, { ignoreSearch: true });
  const desdeRed = fetch(solicitud).then(async (respuesta) => {
    await guardarRespuesta(solicitud, respuesta.clone(), clave);
    return respuesta;
  }).catch(() => null);
  if (enCache) {
    evento.waitUntil(desdeRed);
    return enCache;
  }
  const respuesta = await desdeRed;
  return respuesta || new Response('Recurso no disponible sin conexión', { status: 504 });
}

// Primero la red; si falla, la última copia guardada
async function primeroRed(solicitud, respaldo) {
  try {
    const respuesta = await fetch(solicitud);
    guardarEnDinamica(solicitud, respuesta.clone());
    return respuesta;
  } catch (e) {
    const enCache = await caches.match(solicitud);
    return enCache || respaldo();
  }
}

const paginaSinReporte = () => new Response(`<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reporte sin conexión · TaskManager</title><link rel="stylesheet" href="/css/style.css"></head>
<body class="pagina-reporte"><header class="barra-superior"><a class="marca" href="/#/home"><img src="/icons/logo.svg" alt="" width="32" height="32"> TaskManager</a></header>
<main class="reporte"><section class="panel sin-conexion"><h1>Reporte no disponible sin conexión</h1>
<p>El reporte se genera en el servidor y todavía no se ha guardado una copia en este dispositivo. Ábrelo una vez con conexión para poder consultarlo después sin Internet.</p>
<a class="boton boton-principal" href="/#/home">Volver a la app</a></section></main></body></html>`,
{ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

// Reporte: red primero; sin conexión se entrega la última copia con un aviso visible
async function reporte(solicitud) {
  try {
    const respuesta = await fetch(solicitud);
    guardarEnDinamica(solicitud, respuesta.clone());
    return respuesta;
  } catch (e) {
    const enCache = await caches.match(solicitud);
    if (!enCache) return paginaSinReporte();
    const html = (await enCache.text()).replace('id="aviso-cache" hidden', 'id="aviso-cache"');
    return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

const apiSinConexion = () => new Response(JSON.stringify({ error: 'Sin conexión con el servidor' }), {
  status: 503, headers: { 'Content-Type': 'application/json', 'X-Sin-Conexion': '1' },
});

self.addEventListener('fetch', (evento) => {
  const { request: solicitud } = evento;
  const url = new URL(solicitud.url);

  // Fuentes de Google: se guardan la primera vez que se descargan
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    evento.respondWith(primeroCache(solicitud).catch(() => new Response('', { status: 504 })));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Los cambios (POST, PUT, PATCH, DELETE) van directo a la red; la app los encola si fallan
  if (solicitud.method !== 'GET') return;

  if (url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/tareas') {
      // La sincronización necesita el dato real del servidor: sólo red
      if (solicitud.headers.get('X-Solo-Red')) {
        evento.respondWith(fetch(solicitud).catch(apiSinConexion));
        return;
      }
      // Otras consultas: red primero, copia guardada como respaldo
      evento.respondWith(primeroRed(solicitud, apiSinConexion));
    }
    return;
  }

  if (url.pathname === '/reporte') {
    evento.respondWith(reporte(solicitud));
    return;
  }

  if (solicitud.mode === 'navigate') {
    // Cualquier navegación dentro de la app abre el app shell (red primero)
    evento.respondWith(primeroRedConLimite(solicitud, evento, '/index.html'));
    return;
  }

  if (/\.(js|css|html)$/.test(url.pathname)) {
    evento.respondWith(primeroRedConLimite(solicitud, evento, url.pathname));
    return;
  }

  evento.respondWith(cacheYActualizar(solicitud, evento));
});

// ---------- Sincronización en segundo plano ----------
async function avisarClientes(mensaje) {
  const clientes = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  clientes.forEach((c) => c.postMessage(mensaje));
}

async function notificacionesActivas() {
  if (self.Notification && Notification.permission !== 'granted') return false;
  return TMDatos.leerAjuste('notificaciones', true);
}

self.addEventListener('sync', (evento) => {
  if (evento.tag !== ETIQUETA_SYNC) return;
  evento.waitUntil((async () => {
    const resumen = await TMDatos.sincronizar();
    await avisarClientes({ tipo: 'sincronizado', resumen });
    if (resumen.enviadas > 0 && await notificacionesActivas()) {
      await self.registration.showNotification('Cambios sincronizados', {
        body: `${resumen.enviadas} cambio(s) hechos sin conexión ya están en el servidor.`,
        icon: '/icons/icono-192.png',
        badge: '/icons/favicon-32.png',
        tag: 'sincronizacion',
        data: { url: '/#/tareas' },
      });
    }
    // Si sigue sin conexión, se lanza un error para que el navegador reintente
    if (resumen.sinConexion) throw new Error('Sin conexión; se reintentará');
  })());
});

// ---------- Notificaciones push ----------
self.addEventListener('push', (evento) => {
  let datos = {};
  try { datos = evento.data ? evento.data.json() : {}; } catch (e) { datos = { cuerpo: evento.data && evento.data.text() }; }
  evento.waitUntil((async () => {
    await self.registration.showNotification(datos.titulo || 'TaskManager', {
      body: datos.cuerpo || 'Hay novedades en las tareas del equipo.',
      icon: '/icons/icono-192.png',
      badge: '/icons/favicon-32.png',
      tag: datos.etiqueta || 'push',
      data: { url: datos.url || '/#/home' },
      vibrate: [120, 60, 120],
    });
    // Las páginas abiertas actualizan la lista con la tarea nueva
    await avisarClientes({ tipo: 'push' });
  })());
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const destino = new URL((evento.notification.data && evento.notification.data.url) || '/#/home', self.location.origin).href;
  evento.waitUntil((async () => {
    const clientes = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const abierto = clientes.find((c) => new URL(c.url).origin === self.location.origin);
    if (abierto) {
      await abierto.focus();
      return abierto.postMessage({ tipo: 'navegar', url: destino });
    }
    return self.clients.openWindow(destino);
  })());
});

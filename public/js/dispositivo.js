// Recursos físicos del dispositivo: geolocalización y vibración.
// Ambos se usan sólo si el navegador los soporta y el usuario los autoriza.

export const soportaUbicacion = () => 'geolocation' in navigator;
export const soportaVibracion = () => typeof navigator.vibrate === 'function';

// Estado del permiso de ubicación: 'granted', 'denied', 'prompt' o 'desconocido'
export async function permisoUbicacion() {
  if (!soportaUbicacion()) return 'no-soportado';
  try {
    const estado = await navigator.permissions.query({ name: 'geolocation' });
    return estado.state;
  } catch (e) {
    return 'desconocido';
  }
}

const MENSAJES_UBICACION = {
  1: 'No diste permiso para usar tu ubicación. Puedes activarlo en la configuración del sitio del navegador.',
  2: 'No se pudo determinar tu ubicación.',
  3: 'La ubicación tardó demasiado en obtenerse.',
};

// Pide la ubicación actual (el navegador muestra el aviso de permiso la primera vez).
// No requiere Internet: el GPS o la red local del dispositivo la proporcionan.
export function obtenerUbicacion() {
  return new Promise((resolver, rechazar) => {
    if (!soportaUbicacion()) {
      rechazar(new Error('Este dispositivo no permite obtener la ubicación.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolver({
        latitud: Number(pos.coords.latitude.toFixed(6)),
        longitud: Number(pos.coords.longitude.toFixed(6)),
        precision: Math.round(pos.coords.accuracy),
      }),
      (error) => rechazar(new Error(MENSAJES_UBICACION[error.code] || 'No se pudo obtener la ubicación.')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

export const urlMapa = (lat, lon) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;

// Patrones de vibración (milisegundos de vibración/pausa)
export const PATRONES = {
  guardar: 60,
  terminar: [80, 60, 160],
  sincronizar: [40, 50, 40, 50, 40],
  error: [200, 100, 200],
};

let vibracionActiva = true;
export const configurarVibracion = (activa) => { vibracionActiva = activa; };

export function vibrar(patron) {
  if (!vibracionActiva || !soportaVibracion()) return false;
  try {
    return navigator.vibrate(typeof patron === 'string' ? PATRONES[patron] : patron);
  } catch (e) {
    return false;
  }
}

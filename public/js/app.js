// TaskManager PWA: arranque, navegación, tareas, sincronización y ajustes.
// Los datos se leen y escriben en IndexedDB (TMDatos) y se sincronizan con la API.
import {
  renderHome, crearTarjeta, contar, tiempoRelativo,
} from './vistas.js';
import * as notificaciones from './notificaciones.js';
import * as dispositivo from './dispositivo.js';

const TMDatos = self.TMDatos;
const ETIQUETA_SYNC = 'sincronizar-tareas';
const DURACION_MINIMA_SPLASH = 900;

const estado = {
  tareas: [],
  pendientes: 0,
  ultimaSincronizacion: null,
  filtro: 'todas',
  editando: null, // clave de la tarea en edición
  vista: 'home',
  sincronizando: false,
  servidorCaido: false,
  eventoInstalacion: null,
  registroSW: null,
};

const $ = (id) => document.getElementById(id);

// Elementos del DOM
const form = $('form-tarea');
const panelForm = document.querySelector('.panel-formulario');
const tituloForm = $('titulo-formulario');
const inputNombre = $('nombre');
const inputDescripcion = $('descripcion');
const selectPrioridad = $('prioridad');
const casillaUbicacion = $('con-ubicacion');
const errorNombre = $('error-nombre');
const btnGuardar = $('btn-guardar');
const btnCancelar = $('btn-cancelar');
const lista = $('lista-tareas');
const vacio = $('vacio');
const mensaje = $('mensaje');

// ---------- Utilidades ----------
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let temporizadorMensaje = null;

function mostrarMensaje(texto, tipo = 'normal') {
  mensaje.textContent = texto;
  mensaje.classList.toggle('error', tipo === 'error');
  mensaje.classList.toggle('aviso', tipo === 'aviso');
  mensaje.hidden = false;
  clearTimeout(temporizadorMensaje);
  temporizadorMensaje = setTimeout(() => { mensaje.hidden = true; }, tipo === 'normal' ? 3000 : 5000);
}

function mostrarErrorNombre(texto) {
  errorNombre.textContent = texto;
  errorNombre.hidden = !texto;
  inputNombre.classList.toggle('invalido', Boolean(texto));
}

const enLinea = () => navigator.onLine && !estado.servidorCaido;

// ---------- Indicador de conexión ----------
function actualizarIndicador() {
  const boton = $('estado-conexion');
  const texto = $('texto-conexion');
  let clase = 'en-linea';
  let contenido = 'En línea';
  if (!navigator.onLine) {
    clase = 'sin-conexion';
    contenido = 'Sin conexión';
  } else if (estado.sincronizando) {
    clase = 'sincronizando';
    contenido = 'Sincronizando…';
  } else if (estado.servidorCaido) {
    clase = 'sin-conexion';
    contenido = 'Servidor no disponible';
  }
  if (estado.pendientes > 0 && !estado.sincronizando) contenido += ` · ${estado.pendientes} por sincronizar`;
  boton.className = `estado-conexion ${clase}`;
  texto.textContent = contenido;
}

// ---------- Carga de datos y render ----------
async function refrescar() {
  estado.tareas = await TMDatos.obtenerTareas();
  estado.pendientes = await TMDatos.contarPendientes();
  estado.ultimaSincronizacion = await TMDatos.leerAjuste('ultimaSincronizacion', null);
  actualizarIndicador();
  renderizarVista();
}

function renderizarVista() {
  if (estado.vista === 'home') {
    renderHome($('vista-home'), {
      tareas: estado.tareas,
      enLinea: enLinea(),
      pendientes: estado.pendientes,
      ultimaSincronizacion: estado.ultimaSincronizacion,
      puedeInstalar: Boolean(estado.eventoInstalacion),
      onInstalar: instalar,
    });
  } else if (estado.vista === 'tareas') {
    renderizarTareas();
  } else if (estado.vista === 'ajustes') {
    actualizarAjustes();
  }
}

function actualizarContadores() {
  const n = contar(estado.tareas);
  $('cont-todas').textContent = n.total;
  $('cont-pendiente').textContent = n.pendiente;
  $('cont-en-proceso').textContent = n.enProceso;
  $('cont-terminada').textContent = n.terminada;
}

function marcarFiltro() {
  document.querySelectorAll('.filtro').forEach((b) => {
    const activo = b.dataset.filtro === estado.filtro;
    b.classList.toggle('activo', activo);
    b.setAttribute('aria-pressed', String(activo));
  });
}

function renderizarTareas() {
  actualizarContadores();
  marcarFiltro();
  const visibles = estado.filtro === 'todas' ? estado.tareas : estado.tareas.filter((t) => t.estado === estado.filtro);
  lista.replaceChildren(...visibles.map((t) => crearTarjeta(t, {
    onEstado: cambiarEstado,
    onEditar: iniciarEdicion,
    onEliminar: eliminarTarea,
  })));
  if (visibles.length === 0) {
    vacio.textContent = estado.tareas.length === 0
      ? 'Aún no hay tareas. Registra la primera con el formulario.'
      : 'No hay tareas con este estado.';
    vacio.hidden = false;
  } else {
    vacio.hidden = true;
  }
}

// ---------- Navegación (rutas con hash, sin recargar la página) ----------
const VISTAS = ['home', 'tareas', 'ajustes'];

function navegar() {
  const [, vista = 'home', parametro] = (location.hash || '#/home').split('/');
  estado.vista = VISTAS.includes(vista) ? vista : 'home';

  document.querySelectorAll('.vista').forEach((s) => { s.hidden = s.dataset.vista !== estado.vista; });
  document.querySelectorAll('.navegacion a').forEach((a) => {
    if (a.dataset.ruta === estado.vista) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  if (estado.vista === 'tareas' && parametro) {
    if (parametro === 'nueva') {
      limpiarFormulario();
      setTimeout(() => inputNombre.focus(), 50);
    } else {
      const filtro = parametro.replace('-', ' ');
      estado.filtro = ['todas', 'pendiente', 'en proceso', 'terminada'].includes(filtro) ? filtro : 'todas';
    }
  }
  const titulos = { home: 'TaskManager', tareas: 'Tareas · TaskManager', ajustes: 'Ajustes · TaskManager' };
  document.title = titulos[estado.vista];
  renderizarVista();
  window.scrollTo(0, 0);
}

// ---------- Acciones sobre tareas ----------
function limpiarFormulario() {
  form.reset();
  selectPrioridad.value = 'media';
  mostrarErrorNombre('');
  estado.editando = null;
  tituloForm.textContent = 'Nueva tarea';
  btnGuardar.textContent = 'Guardar tarea';
  btnCancelar.hidden = true;
  panelForm.classList.remove('editando');
  $('campo-ubicacion').hidden = !dispositivo.soportaUbicacion();
  TMDatos.leerAjuste('ubicacionPorDefecto', false).then((v) => { casillaUbicacion.checked = v; });
}

function iniciarEdicion(tarea) {
  estado.editando = tarea.clave;
  inputNombre.value = tarea.nombre;
  inputDescripcion.value = tarea.descripcion || '';
  selectPrioridad.value = tarea.prioridad;
  mostrarErrorNombre('');
  $('campo-ubicacion').hidden = true; // la ubicación se registra sólo al crear
  tituloForm.textContent = 'Editar tarea';
  btnGuardar.textContent = 'Guardar cambios';
  btnCancelar.hidden = false;
  panelForm.classList.add('editando');
  panelForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  inputNombre.focus({ preventScroll: true });
}

const avisoGuardado = (accion) => (enLinea()
  ? `Tarea ${accion} correctamente`
  : `Tarea ${accion} en el dispositivo. Se sincronizará al recuperar la conexión.`);

async function guardarTarea(evento) {
  evento.preventDefault();
  const datos = {
    nombre: inputNombre.value.trim(),
    descripcion: inputDescripcion.value.trim(),
    prioridad: selectPrioridad.value,
  };
  if (!datos.nombre) {
    mostrarErrorNombre('El nombre de la tarea es obligatorio');
    inputNombre.focus();
    dispositivo.vibrar('error');
    return;
  }
  mostrarErrorNombre('');
  btnGuardar.disabled = true;

  try {
    if (estado.editando === null) {
      if (casillaUbicacion.checked && !$('campo-ubicacion').hidden) {
        btnGuardar.textContent = 'Obteniendo ubicación…';
        try {
          const ubicacion = await dispositivo.obtenerUbicacion();
          datos.latitud = ubicacion.latitud;
          datos.longitud = ubicacion.longitud;
        } catch (e) {
          mostrarMensaje(`${e.message} La tarea se guardará sin ubicación.`, 'aviso');
          await esperar(400);
        }
      }
      const tarea = await TMDatos.crearLocal(datos);
      mostrarMensaje(avisoGuardado('guardada'));
      dispositivo.vibrar('guardar');
      if (tarea.prioridad === 'alta') {
        notificaciones.notificar('Tarea de prioridad alta registrada', {
          cuerpo: tarea.nombre, url: '/#/tareas', etiqueta: `alta-${tarea.clave}`,
        });
      }
    } else {
      await TMDatos.editarLocal(estado.editando, datos);
      mostrarMensaje(avisoGuardado('actualizada'));
      dispositivo.vibrar('guardar');
    }
    limpiarFormulario();
    await refrescar();
    sincronizar('accion');
  } catch (e) {
    mostrarMensaje(e.message, 'error');
  } finally {
    btnGuardar.disabled = false;
    btnGuardar.textContent = estado.editando === null ? 'Guardar tarea' : 'Guardar cambios';
  }
}

async function cambiarEstado(tarea, nuevoEstado) {
  try {
    await TMDatos.cambiarEstadoLocal(tarea.clave, nuevoEstado);
    if (nuevoEstado === 'terminada') {
      dispositivo.vibrar('terminar');
      notificaciones.notificar('Tarea terminada', { cuerpo: tarea.nombre, url: '/#/tareas/terminada', etiqueta: `fin-${tarea.clave}` });
    }
    mostrarMensaje(enLinea() ? 'Estado actualizado' : 'Estado actualizado en el dispositivo');
  } catch (e) {
    mostrarMensaje(e.message, 'error');
  }
  await refrescar();
  sincronizar('accion');
}

async function eliminarTarea(tarea) {
  if (!confirm(`¿Eliminar la tarea "${tarea.nombre}"?`)) return;
  try {
    await TMDatos.eliminarLocal(tarea.clave);
    if (estado.editando === tarea.clave) limpiarFormulario();
    mostrarMensaje('Tarea eliminada');
  } catch (e) {
    mostrarMensaje(e.message, 'error');
  }
  await refrescar();
  sincronizar('accion');
}

// ---------- Sincronización ----------
async function programarSyncEnSegundoPlano() {
  // Background Sync: el navegador despierta al Service Worker cuando vuelve la red,
  // aunque la app esté cerrada (Chrome/Edge). En otros navegadores se usa el evento online.
  try {
    const registro = estado.registroSW || (await navigator.serviceWorker?.ready);
    if (registro && 'sync' in registro) await registro.sync.register(ETIQUETA_SYNC);
  } catch (e) { /* no soportado */ }
}

async function procesarResumen(resumen, motivo) {
  estado.servidorCaido = navigator.onLine && resumen.sinConexion;
  if (resumen.sinConexion && estado.pendientes > 0) programarSyncEnSegundoPlano();

  // Sólo se avisa cuando se envían cambios que estaban esperando (no en cada acción)
  if (resumen.enviadas > 0 && motivo !== 'accion') {
    dispositivo.vibrar('sincronizar');
    mostrarMensaje(`${resumen.enviadas} cambio(s) sincronizados con el servidor`);
    notificaciones.notificar('Cambios sincronizados', {
      cuerpo: `${resumen.enviadas} cambio(s) hechos sin conexión ya están en el servidor.`,
      url: '/#/tareas',
      etiqueta: 'sincronizacion',
    });
  } else if (motivo === 'manual') {
    if (resumen.sinConexion) mostrarMensaje('No se pudo conectar con el servidor. Se reintentará automáticamente.', 'aviso');
    else mostrarMensaje('Todo está sincronizado');
  }
  if (resumen.rechazadas.length > 0) {
    mostrarMensaje(`El servidor rechazó ${resumen.rechazadas.length} cambio(s): ${resumen.rechazadas[0]}`, 'error');
    notificaciones.notificar('Cambios rechazados por el servidor', { cuerpo: resumen.rechazadas.join(' · '), url: '/#/tareas' });
  }
}

async function sincronizar(motivo = 'accion') {
  if (!navigator.onLine) {
    if (estado.pendientes > 0) programarSyncEnSegundoPlano();
    actualizarIndicador();
    if (motivo === 'manual') mostrarMensaje('Sin conexión. Los cambios se enviarán al recuperarla.', 'aviso');
    return null;
  }
  estado.sincronizando = true;
  actualizarIndicador();
  let resumen = null;
  try {
    resumen = await TMDatos.sincronizar();
    estado.pendientes = await TMDatos.contarPendientes();
    await procesarResumen(resumen, motivo);
  } catch (e) {
    console.error('Error al sincronizar', e);
  } finally {
    estado.sincronizando = false;
    await refrescar();
  }
  return resumen;
}

// ---------- Conexión ----------
window.addEventListener('online', () => {
  estado.servidorCaido = false;
  mostrarMensaje('Conexión recuperada. Sincronizando…');
  notificaciones.notificar('Conexión recuperada', {
    cuerpo: estado.pendientes ? `Enviando ${estado.pendientes} cambio(s) pendientes al servidor.` : 'TaskManager vuelve a estar en línea.',
    etiqueta: 'conexion',
  });
  sincronizar('reconexion');
  asegurarSuscripcionPush();
});

window.addEventListener('offline', () => {
  actualizarIndicador();
  renderizarVista();
  mostrarMensaje('Sin conexión. Puedes seguir trabajando; los cambios se guardan en el dispositivo.', 'aviso');
  notificaciones.notificar('Sin conexión', {
    cuerpo: 'Puedes seguir usando TaskManager. Los cambios se sincronizarán al volver la conexión.',
    etiqueta: 'conexion',
  });
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && navigator.onLine) sincronizar('inicio');
});

// Reintento periódico mientras haya cambios pendientes (por ejemplo, si el servidor estaba caído)
setInterval(() => {
  if (navigator.onLine && estado.pendientes > 0 && !estado.sincronizando) sincronizar('reintento');
}, 30000);

// ---------- Service Worker ----------
async function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registro = await navigator.serviceWorker.register('/sw.js');
    estado.registroSW = registro;

    const avisarSiHayEspera = () => {
      if (registro.waiting && navigator.serviceWorker.controller) $('aviso-version').hidden = false;
    };
    avisarSiHayEspera();
    registro.addEventListener('updatefound', () => {
      const nuevo = registro.installing;
      nuevo?.addEventListener('statechange', () => { if (nuevo.state === 'installed') avisarSiHayEspera(); });
    });

    let recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (recargando || !$('aviso-version').dataset.aceptado) return;
      recargando = true;
      location.reload();
    });

    navigator.serviceWorker.addEventListener('message', async (evento) => {
      const datos = evento.data || {};
      if (datos.tipo === 'sincronizado') {
        await refrescar();
        if (datos.resumen?.enviadas) mostrarMensaje(`${datos.resumen.enviadas} cambio(s) sincronizados con el servidor`);
      } else if (datos.tipo === 'push') {
        sincronizar('push');
      } else if (datos.tipo === 'navegar' && datos.url) {
        const destino = new URL(datos.url);
        if (destino.pathname === '/' || destino.pathname === '/index.html') location.hash = destino.hash || '#/home';
        else location.href = datos.url;
      }
    });
  } catch (e) {
    console.error('No se pudo registrar el Service Worker', e);
  }
}

$('btn-actualizar').addEventListener('click', () => {
  const aviso = $('aviso-version');
  aviso.dataset.aceptado = '1';
  estado.registroSW?.waiting?.postMessage({ tipo: 'ACTUALIZAR' });
});

// ---------- Instalación ----------
window.addEventListener('beforeinstallprompt', (evento) => {
  evento.preventDefault();
  estado.eventoInstalacion = evento;
  renderizarVista();
  actualizarInstalacion();
});

window.addEventListener('appinstalled', () => {
  estado.eventoInstalacion = null;
  mostrarMensaje('TaskManager se instaló en tu dispositivo');
  renderizarVista();
  actualizarInstalacion();
});

async function instalar() {
  if (!estado.eventoInstalacion) return;
  estado.eventoInstalacion.prompt();
  await estado.eventoInstalacion.userChoice;
  estado.eventoInstalacion = null;
  renderizarVista();
  actualizarInstalacion();
}

function actualizarInstalacion() {
  const instalada = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('btn-instalar').hidden = !estado.eventoInstalacion;
  $('estado-instalacion').textContent = instalada
    ? 'TaskManager está instalada y abierta como aplicación.'
    : estado.eventoInstalacion
      ? 'Instala TaskManager para abrirla como una aplicación, sin barra del navegador.'
      : 'Para instalarla usa el menú del navegador ("Instalar aplicación" o "Agregar a pantalla de inicio").';
}

// ---------- Ajustes ----------
const TEXTO_PERMISO = {
  granted: 'Concedido', denied: 'Denegado (actívalo en la configuración del sitio)', default: 'Sin decidir',
  prompt: 'Sin decidir', 'no-soportado': 'No soportado en este navegador', desconocido: 'Se pedirá al usarla',
};

async function actualizarAjustes() {
  const permiso = notificaciones.permiso();
  $('estado-permiso').textContent = TEXTO_PERMISO[permiso] || permiso;
  const suscripcion = await notificaciones.suscripcionActual();
  $('estado-push').textContent = !notificaciones.soportaPush()
    ? 'No soportadas en este navegador'
    : suscripcion ? 'Activas: recibirás avisos de tareas nuevas del equipo' : 'Inactivas';
  $('btn-notificaciones').hidden = permiso === 'granted' && Boolean(suscripcion);
  $('btn-notificaciones').textContent = permiso === 'granted' ? 'Activar notificaciones push' : 'Activar notificaciones';
  $('btn-desactivar-push').hidden = !suscripcion;
  $('btn-probar-notificacion').disabled = permiso !== 'granted';

  $('estado-ubicacion').textContent = TEXTO_PERMISO[await dispositivo.permisoUbicacion()] || '—';
  $('ajuste-ubicacion').checked = await TMDatos.leerAjuste('ubicacionPorDefecto', false);
  $('ajuste-ubicacion').disabled = !dispositivo.soportaUbicacion();
  $('btn-probar-ubicacion').disabled = !dispositivo.soportaUbicacion();

  $('ajuste-vibracion').checked = await TMDatos.leerAjuste('vibracion', true);
  $('estado-vibracion').textContent = dispositivo.soportaVibracion()
    ? 'Disponible'
    : 'No disponible en este dispositivo (común en escritorio y iPhone)';
  $('btn-probar-vibracion').disabled = !dispositivo.soportaVibracion();

  $('estado-locales').textContent = String(estado.tareas.length);
  $('estado-pendientes').textContent = String(estado.pendientes);
  $('estado-ultima').textContent = tiempoRelativo(estado.ultimaSincronizacion);
  actualizarInstalacion();
}

async function asegurarSuscripcionPush() {
  if (!navigator.onLine || notificaciones.permiso() !== 'granted') return;
  if (!(await TMDatos.leerAjuste('notificaciones', true))) return;
  try { await notificaciones.suscribirPush(); } catch (e) { /* se reintenta en la siguiente conexión */ }
}

$('btn-notificaciones').addEventListener('click', async () => {
  const resultado = await notificaciones.solicitarPermiso();
  if (resultado === 'granted') {
    try {
      if (navigator.onLine) {
        await notificaciones.suscribirPush();
        mostrarMensaje('Notificaciones activadas');
      } else {
        mostrarMensaje('Notificaciones locales activadas. Las push se activarán al tener conexión.', 'aviso');
      }
    } catch (e) {
      mostrarMensaje(`Notificaciones locales activadas. No se pudieron activar las push: ${e.message}`, 'aviso');
    }
    notificaciones.notificar('Notificaciones activadas', { cuerpo: 'Te avisaremos de los eventos importantes de TaskManager.', etiqueta: 'prueba' });
  } else if (resultado === 'denied') {
    mostrarMensaje('Bloqueaste las notificaciones. Puedes permitirlas en la configuración del sitio.', 'error');
  }
  actualizarAjustes();
});

$('btn-probar-notificacion').addEventListener('click', async () => {
  const enviada = await notificaciones.notificar('Notificación de prueba', {
    cuerpo: `Tienes ${contar(estado.tareas).pendiente} tarea(s) pendiente(s).`, url: '/#/tareas/pendiente', etiqueta: 'prueba',
  });
  if (!enviada) mostrarMensaje('No se pudo mostrar la notificación. Revisa el permiso.', 'error');
});

$('btn-desactivar-push').addEventListener('click', async () => {
  await notificaciones.cancelarPush();
  mostrarMensaje('Notificaciones push desactivadas');
  actualizarAjustes();
});

$('ajuste-ubicacion').addEventListener('change', async (e) => {
  await TMDatos.guardarAjuste('ubicacionPorDefecto', e.target.checked);
  casillaUbicacion.checked = e.target.checked;
});

$('btn-probar-ubicacion').addEventListener('click', async () => {
  const boton = $('btn-probar-ubicacion');
  boton.disabled = true;
  boton.textContent = 'Obteniendo…';
  try {
    const u = await dispositivo.obtenerUbicacion();
    const enlace = document.createElement('a');
    enlace.href = dispositivo.urlMapa(u.latitud, u.longitud);
    enlace.target = '_blank';
    enlace.rel = 'noopener';
    enlace.textContent = `${u.latitud}, ${u.longitud} (±${u.precision} m)`;
    $('lectura-ubicacion').replaceChildren(enlace);
  } catch (e) {
    $('lectura-ubicacion').textContent = e.message;
  } finally {
    boton.disabled = false;
    boton.textContent = 'Obtener ubicación';
    $('estado-ubicacion').textContent = TEXTO_PERMISO[await dispositivo.permisoUbicacion()] || '—';
  }
});

$('ajuste-vibracion').addEventListener('change', async (e) => {
  await TMDatos.guardarAjuste('vibracion', e.target.checked);
  dispositivo.configurarVibracion(e.target.checked);
});

$('btn-probar-vibracion').addEventListener('click', () => {
  if (!dispositivo.vibrar('terminar')) mostrarMensaje('La vibración está desactivada o no es compatible.', 'aviso');
});

$('btn-sincronizar').addEventListener('click', () => sincronizar('manual'));
$('estado-conexion').addEventListener('click', () => sincronizar('manual'));
$('btn-instalar').addEventListener('click', instalar);

// ---------- Eventos del formulario ----------
form.addEventListener('submit', guardarTarea);
btnCancelar.addEventListener('click', limpiarFormulario);
inputNombre.addEventListener('input', () => mostrarErrorNombre(''));

$('filtros').addEventListener('click', (evento) => {
  const boton = evento.target.closest('.filtro');
  if (!boton) return;
  estado.filtro = boton.dataset.filtro;
  renderizarTareas();
});

window.addEventListener('hashchange', navegar);

// ---------- Arranque (con pantalla splash) ----------
function estadoSplash(texto) { $('splash-estado').textContent = texto; }

async function ocultarSplash() {
  const splash = $('splash');
  splash.classList.add('oculto');
  await esperar(400);
  splash.hidden = true;
}

async function iniciar() {
  const inicio = performance.now();
  try {
    estadoSplash('Abriendo datos del dispositivo…');
    await TMDatos.abrirBD();
    dispositivo.configurarVibracion(await TMDatos.leerAjuste('vibracion', true));
    limpiarFormulario();
    await refrescar();

    estadoSplash('Preparando el modo sin conexión…');
    registrarServiceWorker();

    // Primera vez en este dispositivo: se descargan las tareas antes de entrar
    if (estado.tareas.length === 0 && navigator.onLine) {
      estadoSplash('Descargando tareas del servidor…');
      await Promise.race([sincronizar('inicio'), esperar(4000)]);
    }
  } catch (e) {
    console.error(e);
    estadoSplash('No se pudieron abrir los datos locales.');
  }
  navegar();
  await esperar(Math.max(0, DURACION_MINIMA_SPLASH - (performance.now() - inicio)));
  await ocultarSplash();

  if (navigator.onLine) {
    sincronizar('inicio');
    asegurarSuscripcionPush();
  }
}

iniciar();

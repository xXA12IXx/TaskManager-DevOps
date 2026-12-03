// Generación de vistas del lado del cliente (DOM creado con JavaScript).
// Se usa textContent para los datos del usuario y así evitar inyección de HTML.
import { urlMapa } from './dispositivo.js';

export const ESTADOS = [
  { valor: 'pendiente', texto: 'Pendiente' },
  { valor: 'en proceso', texto: 'En proceso' },
  { valor: 'terminada', texto: 'Terminada' },
];
export const PRIORIDADES = { alta: 'Prioridad alta', media: 'Prioridad media', baja: 'Prioridad baja' };

// Pequeño ayudante para crear elementos
export function el(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  Object.entries(atributos).forEach(([clave, valor]) => {
    if (valor === undefined || valor === null || valor === false) return;
    if (clave === 'clase') nodo.className = valor;
    else if (clave === 'texto') nodo.textContent = valor;
    else if (clave.startsWith('on')) nodo.addEventListener(clave.slice(2), valor);
    else if (clave === 'dataset') Object.assign(nodo.dataset, valor);
    else nodo.setAttribute(clave, valor === true ? '' : valor);
  });
  hijos.flat().forEach((h) => { if (h !== null && h !== undefined && h !== false) nodo.append(h); });
  return nodo;
}

export function contar(tareas) {
  return {
    total: tareas.length,
    pendiente: tareas.filter((t) => t.estado === 'pendiente').length,
    enProceso: tareas.filter((t) => t.estado === 'en proceso').length,
    terminada: tareas.filter((t) => t.estado === 'terminada').length,
    altas: tareas.filter((t) => t.prioridad === 'alta' && t.estado !== 'terminada').length,
    sinSincronizar: tareas.filter((t) => !t.sincronizada).length,
  };
}

export function tiempoRelativo(fecha) {
  if (!fecha) return 'nunca';
  const segundos = Math.round((Date.now() - fecha) / 1000);
  if (segundos < 45) return 'hace unos segundos';
  const minutos = Math.round(segundos / 60);
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.round(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  return new Date(fecha).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
}

function saludo() {
  const hora = new Date().getHours();
  if (hora < 12) return 'Buenos días';
  if (hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

// ---------- Home ----------
export function renderHome(contenedor, { tareas, enLinea, pendientes, ultimaSincronizacion, puedeInstalar, onInstalar }) {
  const n = contar(tareas);
  const avance = n.total ? Math.round((n.terminada / n.total) * 100) : 0;
  const fecha = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

  const tarjeta = (numero, texto, filtro, clase = '') => el('a', { clase: `tarjeta-dato ${clase}`, href: `#/tareas/${filtro}` },
    el('span', { clase: 'dato-numero', texto: String(numero) }),
    el('span', { clase: 'dato-texto', texto }));

  const modulo = (href, titulo, descripcion, icono) => el('a', { clase: 'modulo', href },
    el('span', { clase: 'modulo-icono', 'aria-hidden': 'true', texto: icono }),
    el('span', { clase: 'modulo-texto' },
      el('strong', { texto: titulo }),
      el('span', { texto: descripcion })));

  const recientes = [...tareas]
    .sort((a, b) => (b.creada || 0) - (a.creada || 0) || (b.id || 0) - (a.id || 0))
    .slice(0, 5);

  const bloques = [
    el('div', { clase: 'titulo-vista home-titulo' },
      el('div', {},
        el('h1', { id: 'titulo-home', texto: saludo() }),
        el('p', { clase: 'fecha-hoy', texto: fecha.charAt(0).toUpperCase() + fecha.slice(1) })),
      el('a', { clase: 'boton boton-principal', href: '#/tareas/nueva', texto: '+ Nueva tarea' })),

    !enLinea ? el('p', { clase: 'aviso-offline', role: 'status' },
      el('strong', { texto: 'Estás sin conexión. ' }),
      'Puedes seguir trabajando: los cambios se guardan en este dispositivo y se enviarán al servidor al recuperar la conexión.') : null,

    puedeInstalar ? el('div', { clase: 'aviso-instalar' },
      el('span', { texto: 'Instala TaskManager para abrirla como una app, incluso sin Internet.' }),
      el('button', { type: 'button', clase: 'boton boton-secundario', texto: 'Instalar', onclick: onInstalar })) : null,

    el('section', { clase: 'tarjetas-resumen', 'aria-label': 'Resumen de tareas' },
      tarjeta(n.pendiente, 'Pendientes', 'pendiente'),
      tarjeta(n.enProceso, 'En proceso', 'en-proceso'),
      tarjeta(n.terminada, 'Terminadas', 'terminada'),
      tarjeta(n.altas, 'Prioridad alta sin terminar', 'todas', 'alerta')),

    el('section', { clase: 'panel avance', 'aria-label': 'Avance' },
      el('div', { clase: 'barra-etiqueta' },
        el('span', { texto: 'Avance del equipo' }),
        el('strong', { texto: `${avance}%` })),
      el('div', { clase: 'barra-pista', role: 'progressbar', 'aria-valuenow': String(avance), 'aria-valuemin': '0', 'aria-valuemax': '100' },
        el('div', { clase: 'barra-relleno estado-terminada', style: `width:${avance}%` })),
      el('p', { clase: 'ayuda', texto: `${n.terminada} de ${n.total} tareas terminadas · ${pendientes ? `${pendientes} cambio(s) por sincronizar` : 'todo sincronizado'} · última sincronización ${tiempoRelativo(ultimaSincronizacion)}` })),

    el('div', { clase: 'home-columnas' },
      el('section', { 'aria-labelledby': 'titulo-modulos' },
        el('h2', { id: 'titulo-modulos', clase: 'subtitulo', texto: 'Módulos' }),
        el('nav', { clase: 'modulos', 'aria-label': 'Módulos' },
          modulo('#/tareas', 'Tareas', 'Registrar, editar, cambiar estado y eliminar', '✓'),
          modulo('/reporte', 'Reporte', 'Indicadores generados en el servidor', '▤'),
          modulo('#/ajustes', 'Ajustes', 'Notificaciones, ubicación, vibración e instalación', '⚙'))),

      el('section', { clase: 'panel', 'aria-labelledby': 'titulo-recientes' },
        el('h2', { id: 'titulo-recientes', texto: 'Tareas recientes' }),
        recientes.length === 0
          ? el('p', { clase: 'vacio', texto: 'Aún no hay tareas. Registra la primera.' })
          : el('ul', { clase: 'lista-recientes' }, recientes.map((t) => el('li', { clase: `prioridad-${t.prioridad}` },
            el('span', { clase: `reciente-nombre${t.estado === 'terminada' ? ' terminada' : ''}`, texto: t.nombre }),
            el('span', { clase: 'reciente-estado', texto: ESTADOS.find((e) => e.valor === t.estado)?.texto || t.estado })))))),
  ];
  // replaceChildren convertiría null en texto, por eso se filtran los bloques vacíos
  contenedor.replaceChildren(...bloques.filter(Boolean));
}

// ---------- Tarjeta de tarea ----------
export function crearTarjeta(tarea, { onEstado, onEditar, onEliminar }) {
  const etiquetas = el('div', { clase: `tarea-meta prioridad-${tarea.prioridad}` },
    el('span', { texto: PRIORIDADES[tarea.prioridad] || tarea.prioridad }),
    tarea.latitud != null && tarea.longitud != null
      ? el('a', { clase: 'enlace-ubicacion', href: urlMapa(tarea.latitud, tarea.longitud), target: '_blank', rel: 'noopener', texto: 'Ver ubicación' })
      : null,
    !tarea.sincronizada ? el('span', { clase: 'insignia-pendiente', title: 'Guardada en el dispositivo; se enviará al servidor al sincronizar', texto: 'Sin sincronizar' }) : null);

  const selectEstado = el('select', { 'aria-label': `Estado de la tarea ${tarea.nombre}`, onchange: (e) => onEstado(tarea, e.target.value) },
    ESTADOS.map((e) => {
      const opcion = el('option', { value: e.valor, texto: e.texto });
      opcion.selected = e.valor === tarea.estado;
      return opcion;
    }));

  return el('li', {
    clase: `tarea prioridad-${tarea.prioridad}${tarea.estado === 'terminada' ? ' terminada' : ''}`,
    dataset: { clave: tarea.clave },
  },
  el('div', {},
    el('h3', { clase: 'tarea-nombre', texto: tarea.nombre }),
    tarea.descripcion ? el('p', { clase: 'tarea-descripcion', texto: tarea.descripcion }) : null,
    etiquetas),
  el('div', { clase: 'tarea-controles' },
    selectEstado,
    el('div', { clase: 'botones-tarea' },
      el('button', { type: 'button', clase: 'btn-mini', texto: 'Editar', onclick: () => onEditar(tarea) }),
      el('button', { type: 'button', clase: 'btn-mini eliminar', texto: 'Eliminar', onclick: () => onEliminar(tarea) }))));
}

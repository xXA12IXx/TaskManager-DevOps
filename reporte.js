// Vista generada en el servidor: el backend consulta la BD, calcula los
// indicadores y envía al navegador un documento HTML ya armado.

const ETIQUETA_ESTADO = { pendiente: 'Pendiente', 'en proceso': 'En proceso', terminada: 'Terminada' };
const ETIQUETA_PRIORIDAD = { alta: 'Alta', media: 'Media', baja: 'Baja' };

// Evita inyección de HTML con los datos que escribió el usuario
function escaparHtml(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function calcularIndicadores(tareas) {
  const contar = (campo, valor) => tareas.filter((t) => t[campo] === valor).length;
  const total = tareas.length;
  const terminadas = contar('estado', 'terminada');
  return {
    total,
    porEstado: {
      pendiente: contar('estado', 'pendiente'),
      'en proceso': contar('estado', 'en proceso'),
      terminada: terminadas,
    },
    porPrioridad: {
      alta: contar('prioridad', 'alta'),
      media: contar('prioridad', 'media'),
      baja: contar('prioridad', 'baja'),
    },
    altasAbiertas: tareas.filter((t) => t.prioridad === 'alta' && t.estado !== 'terminada').length,
    conUbicacion: tareas.filter((t) => t.latitud != null && t.longitud != null).length,
    avance: total === 0 ? 0 : Math.round((terminadas / total) * 100),
  };
}

function filaTarea(t) {
  const ubicacion = t.latitud != null && t.longitud != null
    ? `<a href="https://www.openstreetmap.org/?mlat=${t.latitud}&amp;mlon=${t.longitud}#map=17/${t.latitud}/${t.longitud}" target="_blank" rel="noopener">${Number(t.latitud).toFixed(4)}, ${Number(t.longitud).toFixed(4)}</a>`
    : '<span class="tenue">—</span>';
  return `
        <tr>
          <td>${t.id}</td>
          <td><strong>${escaparHtml(t.nombre)}</strong>${t.descripcion ? `<br><span class="tenue">${escaparHtml(t.descripcion)}</span>` : ''}</td>
          <td><span class="etiqueta prioridad-${escaparHtml(t.prioridad)}">${ETIQUETA_PRIORIDAD[t.prioridad] || escaparHtml(t.prioridad)}</span></td>
          <td>${ETIQUETA_ESTADO[t.estado] || escaparHtml(t.estado)}</td>
          <td>${ubicacion}</td>
        </tr>`;
}

function generarReporte(tareas, fecha = new Date()) {
  const ind = calcularIndicadores(tareas);
  const generado = fecha.toLocaleString('es-MX', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Mexico_City',
  });
  const barra = (valor) => (ind.total === 0 ? 0 : Math.round((valor / ind.total) * 100));

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0d6b73">
  <title>Reporte · TaskManager</title>
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" href="/icons/logo.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/css/style.css">
</head>
<body class="pagina-reporte">
  <header class="barra-superior">
    <a class="marca" href="/#/home"><img src="/icons/logo.svg" alt="" width="32" height="32"> TaskManager</a>
    <a class="boton boton-secundario" href="/#/home">Volver a la app</a>
  </header>

  <main class="reporte">
    <div class="titulo-vista">
      <h1>Reporte de tareas</h1>
      <p>Generado en el servidor el <time datetime="${fecha.toISOString()}" data-generado="${fecha.toISOString()}">${escaparHtml(generado)}</time></p>
    </div>
    <p class="aviso-cache" id="aviso-cache" hidden>Estás sin conexión: este reporte es la última versión guardada y puede no estar actualizado.</p>

    <section class="tarjetas-resumen" aria-label="Indicadores">
      <div class="tarjeta-dato"><span class="dato-numero" data-indicador="total">${ind.total}</span><span class="dato-texto">Tareas registradas</span></div>
      <div class="tarjeta-dato"><span class="dato-numero" data-indicador="avance">${ind.avance}%</span><span class="dato-texto">Avance (terminadas)</span></div>
      <div class="tarjeta-dato alerta"><span class="dato-numero" data-indicador="altas">${ind.altasAbiertas}</span><span class="dato-texto">Prioridad alta sin terminar</span></div>
      <div class="tarjeta-dato"><span class="dato-numero" data-indicador="ubicacion">${ind.conUbicacion}</span><span class="dato-texto">Con ubicación registrada</span></div>
    </section>

    <div class="reporte-columnas">
      <section class="panel">
        <h2>Por estado</h2>
        ${Object.entries(ind.porEstado).map(([estado, n]) => `
        <div class="barra-dato">
          <div class="barra-etiqueta"><span>${ETIQUETA_ESTADO[estado]}</span><strong data-estado="${estado}">${n}</strong></div>
          <div class="barra-pista"><div class="barra-relleno estado-${estado.replace(' ', '-')}" style="width:${barra(n)}%"></div></div>
        </div>`).join('')}
      </section>
      <section class="panel">
        <h2>Por prioridad</h2>
        ${Object.entries(ind.porPrioridad).map(([prioridad, n]) => `
        <div class="barra-dato">
          <div class="barra-etiqueta"><span>${ETIQUETA_PRIORIDAD[prioridad]}</span><strong data-prioridad="${prioridad}">${n}</strong></div>
          <div class="barra-pista"><div class="barra-relleno prioridad-${prioridad}" style="width:${barra(n)}%"></div></div>
        </div>`).join('')}
      </section>
    </div>

    <section class="panel">
      <h2>Detalle</h2>
      ${tareas.length === 0
    ? '<p class="vacio">Aún no hay tareas registradas en el servidor.</p>'
    : `<div class="tabla-contenedor">
      <table class="tabla">
        <thead><tr><th>#</th><th>Tarea</th><th>Prioridad</th><th>Estado</th><th>Ubicación</th></tr></thead>
        <tbody>${tareas.map(filaTarea).join('')}
        </tbody>
      </table>
      </div>`}
    </section>
  </main>
  <script>
    // Si el Service Worker entregó esta página desde la caché, se avisa
    if (!navigator.onLine) document.getElementById('aviso-cache').hidden = false;
  </script>
</body>
</html>`;
}

module.exports = { generarReporte, calcularIndicadores, escaparHtml };

/*
 * Capa de datos de TaskManager (script clásico compartido).
 * Se carga en la página y también dentro del Service Worker con importScripts,
 * por eso expone todo en el objeto global `TMDatos` en lugar de usar módulos.
 *
 * - IndexedDB guarda las tareas en el dispositivo (persisten al cerrar la app).
 * - Cada cambio se aplica primero en local y se agrega a una cola de pendientes.
 * - sincronizar() envía la cola a la API REST y luego descarga la lista del servidor.
 */
(function (global) {
  'use strict';

  const NOMBRE_BD = 'taskmanager';
  const VERSION_BD = 1;
  const API = '/api/tareas';
  const TIEMPO_LIMITE_MS = 8000;

  let promesaBD = null;

  // ---------- IndexedDB ----------
  function abrirBD() {
    if (promesaBD) return promesaBD;
    promesaBD = new Promise((resolver, rechazar) => {
      const solicitud = indexedDB.open(NOMBRE_BD, VERSION_BD);
      solicitud.onupgradeneeded = () => {
        const bd = solicitud.result;
        // clave: id_cliente (uuid) o "srv-<id>" para tareas creadas fuera de esta app
        if (!bd.objectStoreNames.contains('tareas')) bd.createObjectStore('tareas', { keyPath: 'clave' });
        if (!bd.objectStoreNames.contains('pendientes')) bd.createObjectStore('pendientes', { keyPath: 'seq', autoIncrement: true });
        if (!bd.objectStoreNames.contains('ajustes')) bd.createObjectStore('ajustes', { keyPath: 'clave' });
      };
      solicitud.onsuccess = () => {
        const bd = solicitud.result;
        bd.onversionchange = () => { bd.close(); promesaBD = null; };
        resolver(bd);
      };
      solicitud.onerror = () => { promesaBD = null; rechazar(solicitud.error); };
    });
    return promesaBD;
  }

  const req = (r) => new Promise((resolver, rechazar) => {
    r.onsuccess = () => resolver(r.result);
    r.onerror = () => rechazar(r.error);
  });

  // Ejecuta fn dentro de una transacción y resuelve cuando ésta termina.
  // Dentro de fn sólo se debe esperar (await) a solicitudes de IndexedDB.
  async function transaccion(almacenes, modo, fn) {
    const bd = await abrirBD();
    return new Promise((resolver, rechazar) => {
      const tx = bd.transaction(almacenes, modo);
      const tiendas = {};
      [].concat(almacenes).forEach((n) => { tiendas[n] = tx.objectStore(n); });
      let resultado;
      tx.oncomplete = () => resolver(resultado);
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error || new Error('Transacción cancelada'));
      Promise.resolve(fn(tiendas)).then((r) => { resultado = r; }, (e) => { try { tx.abort(); } catch (_) { /* ya terminó */ } rechazar(e); });
    });
  }

  // ---------- Ajustes ----------
  async function leerAjuste(clave, porDefecto) {
    const fila = await transaccion('ajustes', 'readonly', (t) => req(t.ajustes.get(clave)));
    return fila === undefined ? porDefecto : fila.valor;
  }

  function guardarAjuste(clave, valor) {
    return transaccion('ajustes', 'readwrite', (t) => req(t.ajustes.put({ clave, valor })));
  }

  // ---------- Consultas locales ----------
  function ordenar(a, b) {
    // Primero las del servidor por id; las creadas sin conexión al final, por fecha
    const ia = a.id == null ? Infinity : a.id;
    const ib = b.id == null ? Infinity : b.id;
    if (ia !== ib) return ia - ib;
    return (a.creada || 0) - (b.creada || 0);
  }

  async function obtenerTareas() {
    const lista = await transaccion('tareas', 'readonly', (t) => req(t.tareas.getAll()));
    return lista.sort(ordenar);
  }

  function contarPendientes() {
    return transaccion('pendientes', 'readonly', (t) => req(t.pendientes.count()));
  }

  // ---------- Operaciones locales (se encolan para sincronizar) ----------
  function nuevaClave() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') return global.crypto.randomUUID();
    return 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  async function crearLocal(datos) {
    const clave = nuevaClave();
    const tarea = {
      clave,
      id: null,
      id_cliente: clave,
      nombre: datos.nombre,
      descripcion: datos.descripcion || '',
      prioridad: datos.prioridad || 'media',
      estado: 'pendiente',
      latitud: datos.latitud ?? null,
      longitud: datos.longitud ?? null,
      creada: Date.now(),
      sincronizada: false,
    };
    await transaccion(['tareas', 'pendientes'], 'readwrite', async (t) => {
      await req(t.tareas.put(tarea));
      await req(t.pendientes.add({
        tipo: 'crear',
        clave,
        datos: {
          nombre: tarea.nombre,
          descripcion: tarea.descripcion,
          prioridad: tarea.prioridad,
          latitud: tarea.latitud,
          longitud: tarea.longitud,
          id_cliente: clave,
        },
        fecha: Date.now(),
      }));
    });
    return tarea;
  }

  async function editarLocal(clave, cambios) {
    return transaccion(['tareas', 'pendientes'], 'readwrite', async (t) => {
      const tarea = await req(t.tareas.get(clave));
      if (!tarea) throw new Error('La tarea ya no existe');
      Object.assign(tarea, cambios, { sincronizada: false });
      await req(t.tareas.put(tarea));

      if (tarea.id == null) {
        // Aún no llega al servidor: se actualizan los datos de su alta pendiente
        const pendientes = await req(t.pendientes.getAll());
        const alta = pendientes.find((p) => p.tipo === 'crear' && p.clave === clave);
        if (alta) {
          Object.assign(alta.datos, cambios);
          await req(t.pendientes.put(alta));
          return tarea;
        }
      }
      await req(t.pendientes.add({ tipo: 'editar', clave, id: tarea.id, datos: cambios, fecha: Date.now() }));
      return tarea;
    });
  }

  async function cambiarEstadoLocal(clave, estado) {
    return transaccion(['tareas', 'pendientes'], 'readwrite', async (t) => {
      const tarea = await req(t.tareas.get(clave));
      if (!tarea) throw new Error('La tarea ya no existe');
      tarea.estado = estado;
      tarea.sincronizada = false;
      await req(t.tareas.put(tarea));
      // El id puede ser null si se creó sin conexión; se resuelve al sincronizar
      await req(t.pendientes.add({ tipo: 'estado', clave, id: tarea.id, datos: { estado }, fecha: Date.now() }));
      return tarea;
    });
  }

  async function eliminarLocal(clave) {
    return transaccion(['tareas', 'pendientes'], 'readwrite', async (t) => {
      const tarea = await req(t.tareas.get(clave));
      if (!tarea) return null;
      await req(t.tareas.delete(clave));

      // Los cambios pendientes de esa tarea ya no hacen falta
      const pendientes = await req(t.pendientes.getAll());
      for (const p of pendientes.filter((x) => x.clave === clave)) {
        await req(t.pendientes.delete(p.seq));
      }
      // Si nunca llegó al servidor, no hay nada que borrar allá
      if (tarea.id != null) {
        await req(t.pendientes.add({ tipo: 'eliminar', clave, id: tarea.id, fecha: Date.now() }));
      }
      return tarea;
    });
  }

  // ---------- Comunicación con la API ----------
  class ErrorRed extends Error {}
  class ErrorServidor extends Error {
    constructor(mensaje, estado) { super(mensaje); this.estado = estado; }
  }

  async function llamarApi(metodo, url, cuerpo, encabezados = {}) {
    const controlador = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const temporizador = controlador ? setTimeout(() => controlador.abort(), TIEMPO_LIMITE_MS) : null;
    const opciones = { method: metodo, headers: { ...encabezados }, cache: 'no-store' };
    if (controlador) opciones.signal = controlador.signal;
    if (cuerpo !== undefined) {
      opciones.headers['Content-Type'] = 'application/json';
      opciones.body = JSON.stringify(cuerpo);
    }
    const endpoint = await leerAjuste('pushEndpoint', null).catch(() => null);
    if (endpoint) opciones.headers['X-Suscripcion'] = endpoint;

    let respuesta;
    try {
      respuesta = await fetch(url, opciones);
    } catch (e) {
      throw new ErrorRed('Sin conexión con el servidor');
    } finally {
      if (temporizador) clearTimeout(temporizador);
    }
    // Respuesta de respaldo del Service Worker cuando no hay red
    if (respuesta.status === 503 && respuesta.headers.get('X-Sin-Conexion')) {
      throw new ErrorRed('Sin conexión con el servidor');
    }
    const datos = await respuesta.json().catch(() => ({}));
    if (respuesta.status >= 500) throw new ErrorRed(datos.error || 'El servidor no está disponible');
    if (!respuesta.ok) throw new ErrorServidor(datos.error || 'Ocurrió un error inesperado', respuesta.status);
    return datos;
  }

  // ---------- Sincronización ----------
  const aLocal = (t) => ({
    ...t,
    clave: t.id_cliente || 'srv-' + t.id,
    sincronizada: true,
  });

  // Reemplaza la copia local con la del servidor, respetando las tareas que
  // tengan cambios todavía sin enviar (por si el usuario editó mientras tanto).
  async function guardarListaServidor(lista) {
    await transaccion(['tareas', 'pendientes'], 'readwrite', async (t) => {
      const pendientes = await req(t.pendientes.getAll());
      const conCambios = new Set(pendientes.map((p) => p.clave));
      const locales = await req(t.tareas.getAll());
      const delServidor = new Set();
      for (const remota of lista.map(aLocal)) {
        delServidor.add(remota.clave);
        const local = locales.find((l) => l.clave === remota.clave);
        if (conCambios.has(remota.clave)) continue;
        if (local && local.creada) remota.creada = local.creada;
        await req(t.tareas.put(remota));
      }
      for (const local of locales) {
        if (!delServidor.has(local.clave) && !conCambios.has(local.clave)) {
          await req(t.tareas.delete(local.clave));
        }
      }
    });
  }

  async function descargar() {
    const lista = await llamarApi('GET', API, undefined, { 'X-Solo-Red': '1' });
    await guardarListaServidor(lista);
    await guardarAjuste('ultimaSincronizacion', Date.now());
    return lista.length;
  }

  async function procesarOperacion(op) {
    let id = op.id;
    if (id == null && op.tipo !== 'crear') {
      const tarea = await transaccion('tareas', 'readonly', (t) => req(t.tareas.get(op.clave)));
      id = tarea ? tarea.id : null;
      if (id == null) return; // su alta fue rechazada; no hay a qué aplicar el cambio
    }
    switch (op.tipo) {
      case 'crear': {
        const creada = await llamarApi('POST', API, op.datos);
        // Se guarda el id real que asignó el servidor
        await transaccion(['tareas', 'pendientes'], 'readwrite', async (t) => {
          const tarea = await req(t.tareas.get(op.clave));
          if (!tarea) return;
          tarea.id = creada.id;
          const otros = (await req(t.pendientes.getAll())).filter((p) => p.clave === op.clave && p.seq !== op.seq);
          tarea.sincronizada = otros.length === 0;
          await req(t.tareas.put(tarea));
        });
        break;
      }
      case 'editar':
        await llamarApi('PUT', `${API}/${id}`, op.datos);
        break;
      case 'estado':
        await llamarApi('PATCH', `${API}/${id}/estado`, op.datos);
        break;
      case 'eliminar':
        try {
          await llamarApi('DELETE', `${API}/${id}`);
        } catch (e) {
          if (!(e instanceof ErrorServidor && e.estado === 404)) throw e; // ya estaba eliminada
        }
        break;
      default:
        break;
    }
  }

  let sincronizando = null;

  async function ejecutarSincronizacion() {
    const resumen = { enviadas: 0, rechazadas: [], sinConexion: false, descargadas: false, total: 0 };
    const pendientes = await transaccion('pendientes', 'readonly', (t) => req(t.pendientes.getAll()));
    pendientes.sort((a, b) => a.seq - b.seq);

    for (const op of pendientes) {
      try {
        await procesarOperacion(op);
        resumen.enviadas++;
      } catch (e) {
        if (e instanceof ErrorRed) { resumen.sinConexion = true; break; }
        // El servidor rechazó el cambio (validación o tarea inexistente): se descarta
        resumen.rechazadas.push(e.message);
      }
      await transaccion('pendientes', 'readwrite', (t) => req(t.pendientes.delete(op.seq)));
    }

    if (!resumen.sinConexion) {
      try {
        resumen.total = await descargar();
        resumen.descargadas = true;
      } catch (e) {
        if (e instanceof ErrorRed) resumen.sinConexion = true;
        else throw e;
      }
    }
    return resumen;
  }

  // Evita dos sincronizaciones a la vez (página y Service Worker)
  function sincronizar() {
    if (sincronizando) return sincronizando;
    const ejecutar = () => ejecutarSincronizacion();
    const bloqueos = global.navigator && global.navigator.locks;
    sincronizando = (bloqueos ? bloqueos.request('tm-sincronizacion', ejecutar) : ejecutar())
      .finally(() => { sincronizando = null; });
    return sincronizando;
  }

  global.TMDatos = {
    abrirBD,
    leerAjuste,
    guardarAjuste,
    obtenerTareas,
    contarPendientes,
    crearLocal,
    editarLocal,
    cambiarEstadoLocal,
    eliminarLocal,
    sincronizar,
    llamarApi,
    ErrorRed,
    ErrorServidor,
  };
})(self);

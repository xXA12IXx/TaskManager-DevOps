const request = require('supertest');
const app = require('../app');
const db = require('../db');

// Limpia la tabla antes de cada prueba
beforeEach(() => {
  db.prepare('DELETE FROM tareas').run();
});

// Registra una tarea y devuelve la respuesta
const crearTarea = (datos) => request(app).post('/api/tareas').send(datos);

// Prueba de ejemplo del documento
test('registro de tarea (ejemplo del documento)', () => {
  const tarea = { nombre: 'Realizar actividad DevOps', estado: 'Pendiente' };
  expect(tarea.nombre).toBe('Realizar actividad DevOps');
  expect(tarea.estado).toBe('Pendiente');
});

test('la página principal responde', async () => {
  const res = await request(app).get('/');
  expect(res.status).toBe(200);
});

// CP01
test('CP01: registrar una tarea', async () => {
  const res = await crearTarea({
    nombre: 'Elaborar documentación',
    descripcion: 'Documento del proyecto',
    prioridad: 'alta',
  });
  expect(res.status).toBe(201);
  expect(res.body.nombre).toBe('Elaborar documentación');
  expect(res.body.estado).toBe('pendiente');
  expect(res.body.id).toBeDefined();
});

// CP02
test('CP02: registrar una tarea sin nombre muestra validación', async () => {
  const res = await crearTarea({ nombre: '', descripcion: 'Sin nombre' });
  expect(res.status).toBe(400);
  expect(res.body.error).toBeDefined();
});

// CP03
test('CP03: consultar tareas', async () => {
  await crearTarea({ nombre: 'Tarea 1' });
  await crearTarea({ nombre: 'Tarea 2' });
  const res = await request(app).get('/api/tareas');
  expect(res.status).toBe(200);
  expect(res.body).toHaveLength(2);
});

// CP04
test('CP04: editar una tarea', async () => {
  const creada = await crearTarea({ nombre: 'Nombre original' });
  const res = await request(app)
    .put(`/api/tareas/${creada.body.id}`)
    .send({ nombre: 'Nombre editado', descripcion: 'Nueva descripción' });
  expect(res.status).toBe(200);
  expect(res.body.nombre).toBe('Nombre editado');
  expect(res.body.descripcion).toBe('Nueva descripción');
});

test('editar una tarea que no existe devuelve 404', async () => {
  const res = await request(app).put('/api/tareas/9999').send({ nombre: 'X' });
  expect(res.status).toBe(404);
});

// CP05
test('CP05: eliminar una tarea', async () => {
  const creada = await crearTarea({ nombre: 'Tarea a eliminar' });
  const res = await request(app).delete(`/api/tareas/${creada.body.id}`);
  expect(res.status).toBe(200);

  const lista = await request(app).get('/api/tareas');
  expect(lista.body).toHaveLength(0);
});

// CP06
test('CP06: cambiar el estado de una tarea', async () => {
  const creada = await crearTarea({ nombre: 'Tarea con estado' });
  const res = await request(app)
    .patch(`/api/tareas/${creada.body.id}/estado`)
    .send({ estado: 'en proceso' });
  expect(res.status).toBe(200);
  expect(res.body.estado).toBe('en proceso');
});

test('un estado no válido es rechazado', async () => {
  const creada = await crearTarea({ nombre: 'Tarea' });
  const res = await request(app)
    .patch(`/api/tareas/${creada.body.id}/estado`)
    .send({ estado: 'inventado' });
  expect(res.status).toBe(400);
});

// CP07
test('CP07: se guarda la prioridad elegida', async () => {
  const res = await crearTarea({ nombre: 'Tarea urgente', prioridad: 'alta' });
  expect(res.body.prioridad).toBe('alta');
});

test('una prioridad no válida es rechazada', async () => {
  const res = await crearTarea({ nombre: 'Tarea', prioridad: 'urgentisima' });
  expect(res.status).toBe(400);
});

test('CP12: una descripción que no es texto es rechazada', async () => {
  const res = await crearTarea({ nombre: 'Tarea', descripcion: { a: 1 } });
  expect(res.status).toBe(400);
  expect(res.body.error).toBeDefined();
});
// ---------- PWA ----------
describe('PWA', () => {
  test('CP13: el manifest se sirve con el tipo correcto y los datos de la app', async () => {
    const res = await request(app).get('/manifest.webmanifest');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/manifest\+json/);
    const manifest = JSON.parse(res.text);
    expect(manifest.short_name).toBe('TaskManager');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.some((i) => i.sizes === '512x512')).toBe(true);
  });

  test('CP14: el Service Worker se sirve sin caché HTTP', async () => {
    const res = await request(app).get('/sw.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  test('la página principal enlaza el manifest y tiene pantalla splash', async () => {
    const res = await request(app).get('/');
    expect(res.text).toContain('rel="manifest"');
    expect(res.text).toContain('id="splash"');
  });
});

// ---------- Vista generada en el servidor ----------
describe('Reporte (vista del servidor)', () => {
  test('CP15: el reporte devuelve HTML con los indicadores calculados', async () => {
    const a = await crearTarea({ nombre: 'Alta abierta', prioridad: 'alta' });
    const b = await crearTarea({ nombre: 'Terminada', prioridad: 'baja' });
    await crearTarea({ nombre: 'Media', prioridad: 'media' });
    await request(app).patch(`/api/tareas/${b.body.id}/estado`).send({ estado: 'terminada' });
    await request(app).patch(`/api/tareas/${a.body.id}/estado`).send({ estado: 'en proceso' });

    const res = await request(app).get('/reporte');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('<span class="dato-numero" data-indicador="total">3</span>');
    expect(res.text).toContain('data-indicador="avance">33%');
    expect(res.text).toContain('data-indicador="altas">1');
    expect(res.text).toContain('<strong data-estado="terminada">1</strong>');
    expect(res.text).toContain('Alta abierta');
  });

  test('CP16: el reporte escapa el HTML escrito por el usuario', async () => {
    await crearTarea({ nombre: '<script>alert(1)</script>' });
    const res = await request(app).get('/reporte');
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

// ---------- Geolocalización ----------
describe('Ubicación de la tarea', () => {
  test('CP17: se guarda la ubicación enviada', async () => {
    const res = await crearTarea({ nombre: 'Visita a cliente', latitud: 19.432608, longitud: -99.133209 });
    expect(res.status).toBe(201);
    expect(res.body.latitud).toBeCloseTo(19.432608);
    expect(res.body.longitud).toBeCloseTo(-99.133209);
  });

  test('una tarea sin ubicación la guarda como null', async () => {
    const res = await crearTarea({ nombre: 'Sin ubicación' });
    expect(res.body.latitud).toBeNull();
    expect(res.body.longitud).toBeNull();
  });

  test('CP18: una ubicación fuera de rango o incompleta es rechazada', async () => {
    expect((await crearTarea({ nombre: 'X', latitud: 120, longitud: 0 })).status).toBe(400);
    expect((await crearTarea({ nombre: 'X', latitud: 19.4 })).status).toBe(400);
    expect((await crearTarea({ nombre: 'X', latitud: '19', longitud: '-99' })).status).toBe(400);
  });
});

// ---------- Sincronización sin conexión ----------
describe('Sincronización', () => {
  test('CP19: reenviar una tarea con el mismo id_cliente no la duplica', async () => {
    const datos = { nombre: 'Creada sin conexión', id_cliente: 'b7d0c8e2-1111-4c1a-9a55-000000000001' };
    const primera = await crearTarea(datos);
    const segunda = await crearTarea(datos);
    expect(primera.status).toBe(201);
    expect(segunda.status).toBe(200);
    expect(segunda.body.id).toBe(primera.body.id);
    const lista = await request(app).get('/api/tareas');
    expect(lista.body).toHaveLength(1);
  });

  test('editar con una descripción que no es texto es rechazado', async () => {
    const creada = await crearTarea({ nombre: 'Tarea' });
    const res = await request(app).put(`/api/tareas/${creada.body.id}`).send({ descripcion: 123 });
    expect(res.status).toBe(400);
  });
});

// ---------- Notificaciones push ----------
describe('Notificaciones push', () => {
  const suscripcion = {
    endpoint: 'https://push.ejemplo.com/envio/abc123',
    keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' },
  };

  beforeEach(() => db.prepare('DELETE FROM suscripciones').run());

  test('CP20: se entrega la clave pública VAPID', async () => {
    const res = await request(app).get('/api/push/clave-publica');
    expect(res.status).toBe(200);
    expect(typeof res.body.clave).toBe('string');
    expect(res.body.clave.length).toBeGreaterThan(40);
  });

  test('CP21: se registra y elimina una suscripción', async () => {
    const alta = await request(app).post('/api/push/suscribir').send(suscripcion);
    expect(alta.status).toBe(201);
    expect(db.prepare('SELECT COUNT(*) AS n FROM suscripciones').get().n).toBe(1);

    // Registrar dos veces la misma no la duplica
    await request(app).post('/api/push/suscribir').send(suscripcion);
    expect(db.prepare('SELECT COUNT(*) AS n FROM suscripciones').get().n).toBe(1);

    const baja = await request(app).delete('/api/push/suscribir').send({ endpoint: suscripcion.endpoint });
    expect(baja.status).toBe(200);
    expect(db.prepare('SELECT COUNT(*) AS n FROM suscripciones').get().n).toBe(0);
  });

  test('una suscripción sin claves es rechazada', async () => {
    const res = await request(app).post('/api/push/suscribir').send({ endpoint: 'https://push.ejemplo.com/x' });
    expect(res.status).toBe(400);
  });
});

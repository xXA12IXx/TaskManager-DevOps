# TaskManager-DevOps
Sistema web para la gestión de tareas, convertido en **aplicación web progresiva (PWA)**: se puede instalar y funciona sin conexión a Internet.

## Ejecutar

```bash
npm install
npm start          # http://localhost:3000
npm test           # pruebas con Jest
```

> El Service Worker, las notificaciones y la geolocalización sólo funcionan en `localhost` o con HTTPS.

## Funcionalidades de la PWA

| Requerimiento | Dónde está |
|---|---|
| Pantalla splash | `#splash` en `public/index.html`: logotipo animado mientras se abren los datos locales y se registra el Service Worker. |
| Pantalla home y navegación | Rutas con hash (`#/home`, `#/tareas`, `#/ajustes`) en `public/js/app.js`; resumen, avance, módulos y tareas recientes en `public/js/vistas.js`. |
| Diseño responsivo | `public/css/style.css`: en pantallas de menos de 800 px la navegación pasa a una barra inferior. |
| Vistas del lado del cliente | `public/js/vistas.js` genera el home y las tarjetas de tareas con JavaScript, sin recargar la página. |
| Vista del lado del servidor | `GET /reporte` (`reporte.js`): el backend consulta SQLite, calcula los indicadores y envía el HTML ya armado. |
| Datos locales | IndexedDB (`public/js/datos.js`), base `taskmanager` con los almacenes `tareas`, `pendientes` y `ajustes`. |
| Datos remotos | API REST `/api/tareas` (consultar, registrar, editar, cambiar estado y eliminar). |
| Funcionamiento offline | `public/sw.js`: caché estática (app shell), caché dinámica (reporte, fuentes y consultas), cola de cambios y Background Sync. |
| Notificaciones | API Notification (conexión perdida o recuperada, cambios sincronizados, tarea de prioridad alta, tarea terminada) y Push API con `web-push` (aviso a los demás cuando alguien registra una tarea). |
| Recursos del dispositivo | Geolocalización (ubicación donde se registró la tarea) y vibración (`public/js/dispositivo.js`). |

## Cómo funciona sin conexión

1. **App shell en caché.** Al instalarse, el Service Worker guarda HTML, CSS, JS, manifest e íconos en la caché estática, así que la app abre sin Internet.
   - HTML, CSS y JS usan **red primero**: con conexión siempre se carga la versión más reciente del servidor y se actualiza la copia guardada. Sin conexión, o si el servidor tarda más de 3 segundos, se usa la copia de la caché.
   - Íconos y manifest salen de la caché y se actualizan en segundo plano.
2. **Datos en el dispositivo.** La interfaz siempre lee y escribe en IndexedDB, por lo que registrar, editar, cambiar estado, eliminar y filtrar funcionan igual con o sin conexión. Los datos se conservan al cerrar y volver a abrir la app.
3. **Cola de cambios.** Cada cambio se guarda en el almacén `pendientes` y la tarea muestra la etiqueta "Sin sincronizar".
4. **Sincronización.** Al volver la conexión (Background Sync en Chrome y Edge, o el evento `online`, al abrir la app o con el botón "Sincronizar"), la cola se envía en orden a la API y luego se descarga la lista del servidor.
   - Las tareas creadas sin conexión llevan un `id_cliente`, así que reenviarlas no las duplica.
   - Si el servidor rechaza un cambio, se descarta y se avisa al usuario.
5. **Reporte.** `/reporte` se pide primero a la red y se guarda en la caché dinámica. Sin conexión se muestra la última copia guardada, con un aviso.

Los cambios en HTML, CSS y JS se ven con una recarga normal. Solo cuando modifiques `public/sw.js` o la lista `RECURSOS_ESTATICOS`, incrementa `VERSION` en ese archivo: los usuarios verán el aviso "Hay una nueva versión" y se borrarán las cachés anteriores.

## Notificaciones push

El servidor necesita claves VAPID. Puedes definirlas con variables de entorno:

```bash
VAPID_PUBLIC_KEY=...  VAPID_PRIVATE_KEY=...  VAPID_SUBJECT=mailto:tu-correo@ejemplo.com  npm start
```

Si no existen, se generan la primera vez y se guardan en `vapid.json`, que está excluido del repositorio. Para recibir notificaciones push, cada usuario las activa en **Ajustes → Activar notificaciones**.

## API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/tareas` | Lista de tareas |
| POST | `/api/tareas` | Registra una tarea (`nombre`, `descripcion`, `prioridad`, `latitud`, `longitud`, `id_cliente`) |
| PUT | `/api/tareas/:id` | Edita nombre, descripción o prioridad |
| PATCH | `/api/tareas/:id/estado` | Cambia el estado |
| DELETE | `/api/tareas/:id` | Elimina la tarea |
| GET | `/api/push/clave-publica` | Clave pública VAPID |
| POST / DELETE | `/api/push/suscribir` | Registra o elimina una suscripción push |
| GET | `/reporte` | Reporte HTML generado en el servidor |

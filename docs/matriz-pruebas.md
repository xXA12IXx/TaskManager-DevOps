# Matriz de casos de prueba - TaskManager

Fecha de ejecución: ____/____/2026

| ID | Prueba | Resultado esperado | Resultado obtenido | Estado (Pasó/Falló) | Responsable | Evidencia |
|---|---|---|---|---|---|---|
| CP01 | Registrar una tarea | La tarea se guarda correctamente y aparece en el listado. | | | | docs/evidencias/CP01.png |
| CP02 | Registrar una tarea sin nombre | El sistema muestra una validación y no guarda la tarea. | | | | docs/evidencias/CP02.png |
| CP03 | Consultar tareas | Se muestra el listado de todas las tareas registradas. | | | | docs/evidencias/CP03.png |
| CP04 | Editar una tarea | Se actualiza la información de la tarea. | | | | docs/evidencias/CP04.png |
| CP05 | Eliminar una tarea | La tarea desaparece del listado. | | | | docs/evidencias/CP05.png |
| CP06 | Cambiar estado | Se actualiza el estado (pendiente, en proceso, terminada). | | | | docs/evidencias/CP06.png |
| CP07 | Seleccionar prioridad | Se guarda la prioridad elegida (alta, media, baja). | | | | docs/evidencias/CP07.png |
| CP08 | Editar una tarea dejando el nombre vacío | El sistema muestra una validación y conserva el nombre anterior. | | | | docs/evidencias/CP08.png |
| CP09 | Eliminar una tarea que no existe | La API responde 404 "Tarea no encontrada" sin fallar. | | | | docs/evidencias/CP09.png |
| CP10 | Registrar una tarea con prioridad inválida | La API responde 400 "Prioridad no válida" y no guarda la tarea. | | | | docs/evidencias/CP10.png |
| CP11 | Registrar una tarea con el nombre solo con espacios | El sistema muestra una validación y no guarda la tarea. | | | | docs/evidencias/CP11.png |
| CP12 | Registrar una tarea con descripción que no es texto | La API responde 400 y no guarda la tarea. | | | | docs/evidencias/CP12.png |
| CP13 | Instalar la PWA | El navegador ofrece instalarla y abre en una ventana propia con el ícono de TaskManager. | | | | docs/evidencias/CP13.png |
| CP14 | Pantalla splash y home | Al abrir se ve el splash con el logotipo y después el home con el resumen y los módulos. | | | | docs/evidencias/CP14.png |
| CP15 | Reporte generado en el servidor | `/reporte` muestra los totales por estado y prioridad calculados en el servidor. | | | | docs/evidencias/CP15.png |
| CP16 | Abrir la app sin conexión | La app carga desde la caché y muestra las tareas guardadas en el dispositivo. | | | | docs/evidencias/CP16.png |
| CP17 | Registrar, editar y eliminar sin conexión | Los cambios se ven al instante con la etiqueta "Sin sincronizar" y se conservan al recargar. | | | | docs/evidencias/CP17.png |
| CP18 | Sincronizar al recuperar la conexión | Los cambios pendientes llegan al servidor, se notifica "Cambios sincronizados" y desaparece la etiqueta. | | | | docs/evidencias/CP18.png |
| CP19 | Activar notificaciones | El navegador pide permiso; al aceptarlo llega la notificación "Notificaciones activadas". | | | | docs/evidencias/CP19.png |
| CP20 | Notificación push entre usuarios | Al registrar una tarea en un navegador, el otro navegador suscrito recibe la notificación push. | | | | docs/evidencias/CP20.png |
| CP21 | Registrar una tarea con ubicación | El navegador pide permiso de ubicación y la tarea muestra "Ver ubicación". | | | | docs/evidencias/CP21.png |
| CP22 | Vibración | En un celular Android el dispositivo vibra al guardar o terminar una tarea. | | | | docs/evidencias/CP22.png |

## Pasos de ejecución

**CP01.** Abrir el sistema, escribir el nombre "Elaborar documentación", agregar una descripción, elegir prioridad Alta y pulsar Guardar tarea. Verificar que aparece en el listado con el mensaje de confirmación.

**CP02.** Dejar el nombre vacío y pulsar Guardar tarea. Verificar que se muestra el error junto al campo.

**CP03.** Registrar al menos dos tareas y verificar que ambas aparecen en el listado y que los contadores coinciden.

**CP04.** Pulsar Editar en una tarea, cambiar nombre y descripción, y pulsar Guardar cambios. Verificar que el listado muestra los datos nuevos.

**CP05.** Pulsar Eliminar en una tarea y aceptar la confirmación. Verificar que desaparece del listado.

**CP06.** Cambiar el selector de estado de una tarea a "En proceso" y luego a "Terminada". Verificar que el cambio se mantiene al recargar la página.

**CP07.** Registrar una tarea por cada prioridad (alta, media y baja). Verificar que cada una muestra la prioridad elegida.

**CP08.** Pulsar Editar, borrar el nombre y pulsar Guardar cambios. Verificar que aparece la validación y que la tarea no cambió.

**CP09.** Desde la terminal (la interfaz no permite este caso):

```bash
curl -i -X DELETE http://localhost:3000/api/tareas/9999
```

Esperado: estado 404 y `{"error":"Tarea no encontrada"}`.

**CP10.** Desde la terminal (el selector de la interfaz no permite valores inválidos):

```bash
curl -i -X POST http://localhost:3000/api/tareas \
  -H "Content-Type: application/json" \
  -d '{"nombre":"Prueba","prioridad":"urgentisima"}'
```

Esperado: estado 400 y `{"error":"Prioridad no válida"}`.

**CP11.** Escribir solo espacios en el nombre y pulsar Guardar tarea. Verificar que se muestra la validación.

**CP12.** Desde la terminal:

```bash
curl -i -X POST http://localhost:3000/api/tareas \
  -H "Content-Type: application/json" \
  -d '{"nombre":"Prueba","descripcion":{"a":1}}'
```

Esperado: estado 400 y `{"error":"La descripción debe ser texto"}`.

**CP13.** En Chrome o Edge, abrir `http://localhost:3000` e ir a Ajustes → Instalar app (o usar el ícono de instalar de la barra de direcciones). Verificar que la app se abre en su propia ventana.

**CP14.** Abrir la app. Verificar que aparece el splash con el logotipo y que después se muestra el home con las tarjetas de resumen, el avance y los accesos a Tareas, Reporte y Ajustes.

**CP15.** Registrar tareas con distintos estados y prioridades y abrir Reporte. Verificar que los totales coinciden.

**CP16.** Con la app ya abierta una vez, abrir DevTools → Network → Offline (o detener el servidor) y recargar. Verificar que la app abre y muestra "Sin conexión" o "Servidor no disponible".

**CP17.** Sin conexión, registrar una tarea, editarla, cambiar su estado y eliminar otra. Recargar la página y verificar que los cambios siguen ahí y que el indicador muestra "N por sincronizar".

**CP18.** Recuperar la conexión. Verificar que el indicador vuelve a "En línea", que aparece la notificación "Cambios sincronizados" y que `GET /api/tareas` contiene los cambios.

**CP19.** Ir a Ajustes → Activar notificaciones y aceptar el permiso. Pulsar "Enviar prueba" y verificar que llega la notificación.

**CP20.** Activar las notificaciones en dos navegadores (por ejemplo, Chrome y Edge). Registrar una tarea en uno y verificar que el otro recibe "Nueva tarea en el equipo".

**CP21.** Marcar "Guardar mi ubicación actual" y registrar una tarea. Aceptar el permiso de ubicación y verificar que la tarea muestra "Ver ubicación" y aparece en la columna Ubicación del reporte.

**CP22.** En un celular Android con la app abierta, guardar una tarea y cambiar otra a "Terminada". Verificar que el teléfono vibra. En Ajustes, "Probar vibración" también debe hacerlo vibrar.

## Resumen

- Casos ejecutados: ____
- Casos que pasaron: ____
- Casos que fallaron: ____ (Issues: #__, #__)

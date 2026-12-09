# Punto de partida de la estrategia

**Encargo.** El proyecto final de Semana 8 evalúa cómo se verifica Reserva360, no el desarrollo de nuevas funciones. Este inventario describe la **base anterior a la automatización**. La estrategia cubre §5.1 y los apartados §5.2–5.6 definen las suites y el pipeline. Para el estado actual y sus evidencias, consultar la [matriz de trazabilidad](traceability-matrix.md).

**Base inspeccionada.** [README](../../README.md), [paquete](../../package.json), lockfile v3, [arranque](../../src/dev.js), [Gateway](../../src/gateway.js), [Booking](../../src/booking.js), [Inventory](../../src/inventory.js), [formulario](../../public/index.html) y [cliente web](../../public/app.js). La base requiere Node.js ≥20 y usa Express; en esta revisión se observó Node.js v24.18.0 y npm 11.16.0. No se encontraron suites propias, contratos, scripts k6, pipeline, configuración de despliegue ni OpenAPI. La carpeta de trabajo no está inicializada como repositorio Git.

**Comandos de la base original.** `npm ci` instala las dependencias del lockfile; `npm start` arranca los tres servicios en sus puertos locales. Para instancias individuales: `npm run start:inventory`, `npm run start:booking` y `npm run start:gateway`. No había scripts `test` ni `build` declarados. Los comandos añadidos para QA están en el [README](../../README.md).

## Interfaces que usarán las pruebas

| Consumidor → proveedor | Operación | Respuesta y efecto observable |
|---|---|---|
| Navegador → Gateway `:3000` | `GET /`, `GET /api/health`; prefijos `/api/inventory` y `/api/bookings` | Sirve la UI y reenvía solicitudes. Su health local no comprueba las API. Si no alcanza el destino, devuelve `503 UPSTREAM_UNAVAILABLE`. |
| Gateway → Inventory `:4001` | `GET /rooms`, `GET /rooms/:id` | `200` con `{data: …}` (lista o habitación); el detalle inexistente devuelve `404 ROOM_NOT_FOUND`. |
| Booking → Inventory | `GET /rooms/:id/availability` sin cuerpo | `200 {roomId, available, checkedAt}`, incluso si está ocupada. Si no existe: `404 ROOM_NOT_FOUND`. No cambia datos. |
| Booking → Inventory | `POST /rooms/:id/reserve` sin cuerpo | `200 {roomId, reserved: true, status: "HELD"}` y `available` pasa a `false`; `409 ROOM_UNAVAILABLE` si ya está ocupada; `404 ROOM_NOT_FOUND` si no existe. Repetir la solicitud no repite el éxito. |
| Gateway → Booking `:4002` | `POST /bookings` con `{customerName, roomId, nights}` | `201 {data: …}` con `id`, `customerName`, `roomId`, `nights`, `status: "CONFIRMED"` y `createdAt`. Puede devolver `400 VALIDATION_ERROR`, `404 ROOM_NOT_FOUND`, `409 ROOM_UNAVAILABLE` o `503 INVENTORY_SERVICE_UNAVAILABLE`. No hay clave de idempotencia; no se reintentará automáticamente una reserva de resultado incierto. |
| Gateway → Booking | `GET /bookings` | `200 {data: [...]}`; permite comprobar que un rechazo no añadió una reserva. |
| Ejecutor → cada API | `GET /health` | `200` con `service` y `status: "UP"`; indica que responde el proceso, no que la colaboración funcione. |

Las rutas no exigen autenticación en la base. Los errores funcionales tienen la forma `{error: {code, message}}`. No hay endpoint para sembrar, liberar habitaciones ni restablecer datos: Booking e Inventory guardan estado independiente en memoria.

**Supuestos y cuestiones abiertas.** Los VU y umbrales son objetivos académicos, no demanda observada. La capacidad del ejecutor de CI se registrará junto a los resultados. La base original no ofrecía una semilla configurable; la suite usa una instancia aislada con una [semilla de rendimiento](../../performance/soporte/inventory.cjs). Ni el enunciado ni Inventory definen un `500` con un cuerpo estable; C5 comprueba el error de escritura `404` que el proveedor realmente ofrece.

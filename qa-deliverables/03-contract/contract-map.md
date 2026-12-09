# Contrato Booking → Inventory (§5.3, riesgo R3)

Las cinco interacciones describen las llamadas HTTP que [Booking](../../src/booking.js) hace a [Inventory](../../src/inventory.js) al tramitar `POST /bookings`. Se usa Pact porque interesa comprobar la misma expectativa en ambos lados; el proyecto no mantiene una descripción OpenAPI. El [pacto compartido](../../reports/contract/pacts/Booking-Inventory.json) se genera desde la [suite del consumidor](../../tests/contract/booking-inventory.test.cjs) y se verifica contra el proveedor. No hay un segundo contrato escrito a mano.

| ID | Solicitud de Booking (sin cuerpo) | Estado inicial de Inventory | Respuesta de Inventory; campos obligatorios | Qué observa Booking |
|---|---|---|---|---|
| C1 | `GET /rooms/R101/availability` | R101 libre | `200`: `roomId: "R101"`, `available: true`, `checkedAt`: fecha-hora ISO con milisegundos y zona | Continúa al POST; la reserva termina en `201` |
| C2 | `GET /rooms/R999/availability` | R999 no existe | `404`: `error.code: "ROOM_NOT_FOUND"` y `error.message` | Propaga el `404` y su mensaje, sin POST |
| C3 | `POST /rooms/R103/reserve` | R103 ocupada | `409`: `error.code: "ROOM_UNAVAILABLE"` y `error.message` | Propaga el `409` **del POST**, no un rechazo local tras el GET |
| C4 | `POST /rooms/R101/reserve` | R101 libre | `200`: `roomId: "R101"`, `reserved: true`, `status: "HELD"` | Crea una reserva `CONFIRMED`, `201` |
| C5 | `POST /rooms/R999/reserve` | R999 no existe | `404`: `error.code: "ROOM_NOT_FOUND"` y `error.message` | Propaga el `404` **del POST**, distinto de C2 |

Todas las respuestas exigen `Content-Type: application/json`, con parámetros opcionales como `charset`. `error.message` debe ser un string no vacío; sus palabras pueden cambiar. El pacto aplica tipo **y** expresión regular: Pact puede convertir un número a texto al evaluar solo una regex. Los booleanos, identificadores, códigos y estados de la tabla son valores exactos. El mensaje, la hora, las cabeceras de transporte y los campos de respuesta adicionales no se fijan a un ejemplo. No hay cabecera de autenticación ni parámetros de consulta requeridos.

## Qué se verifica y qué se prepara

- **Consumidor.** Se inicia Booking real para cada caso y solo se le envía una reserva válida. Un [relé](../../tests/contract/consumer.cjs) registra las llamadas y los bytes recibidos; conserva método, URL y cuerpo al reenviar la interacción objetivo al servidor Pact. En C1 completa únicamente el POST posterior. En C3–C5 prepara solo el GET previo con `available: true` para alcanzar el POST; ese GET auxiliar no se atribuye al proveedor. En C2 no se prepara ningún intercambio. También se exige el orden y el número exacto de llamadas. Así, `{}` no puede pasar por un cuerpo ausente.
- **Proveedor.** Pact reproduce las cinco interacciones generadas contra Inventory sin sustituir sus respuestas. El [verificador](../../tests/contract/provider.cjs) comienza cada intercambio con un proceso nuevo, confirma la semilla por `GET /rooms` y exige un `OK` por cada descripción en el resultado nativo. No añade un endpoint de reset. C5 no presupone que una habitación real desaparezca entre dos peticiones.
- **Límite.** Booking decide según `available` y los códigos HTTP, parsea JSON y reenvía los errores. El formato de `checkedAt` y los campos de la retención son compromisos del proveedor exigidos por la estrategia; Booking no consulta hoy todos esos campos. El `503` propio de Booking y las transiciones extremo a extremo corresponden a integración.

## Ejecución y compatibilidad

Desde la raíz, con Node ≥20 y `npm ci`; no se necesita `npm start`, un broker ni servicios externos.

```bash
node --test tests/contract/booking-inventory.test.cjs
npm run test:contract
```

El primer comando regenera el pacto, las trazas y la verificación. El segundo ejecuta la misma suite y añade JUnit y el dictamen del gate. No ejecutarlos simultáneamente en el mismo árbol: escriben la misma salida. Antes de generar se limpia `reports/contract/pacts/`, ya que Pact combina interacciones si encuentra un archivo previo. El gate requiere exactamente C1–C5 en consumidor y proveedor. Los seis subtests de Node son cinco casos de consumidor más una verificación de proveedor con cinco interacciones.

```bash
node tests/contract/demo-incompatible.cjs
node tests/contract/demo-incompatible.cjs --expect-rejection
```

Ejecutar cada línea después de generar el pacto normal. La primera **debe salir con código 1**: verifica las cinco interacciones cambiando únicamente `HELD` por `ALLOCATED` en una copia. La segunda es la comprobación semántica automatizable: devuelve `0` únicamente si Pact identifica un solo `BodyMismatch` en C4, en `$.status`, con esos valores, y los otros cuatro casos pasan. Ambas devuelven `2` si la demostración no es válida (error de arranque, aprobación inesperada, otro fallo, etc.). Ninguna modifica las API, el pacto normal ni su resultado.

**Versionado.** Formato Pact Specification v3; Pact JS fijado en el lockfile. La definición de los casos vive con el código del consumidor. Cada revisión regenera el pacto y debe conservarlo con su resultado de verificación. Los cambios aditivos de respuesta son compatibles si preservan los campos requeridos; eliminar, renombrar o cambiar un tipo, valor contractual, ruta o código requiere migrar a los consumidores y volver a verificar, no editar el artefacto generado.

Véanse los [resultados locales](verification.md), el [inventario](../00-intake/assignment-analysis.md) y la [estrategia](../../ESTRATEGIA_DE_PRUEBAS.md).

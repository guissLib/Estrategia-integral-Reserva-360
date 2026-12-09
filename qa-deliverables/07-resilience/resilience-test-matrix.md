# Resiliencia de Booking ante una caída de Inventory

**I5 / R2 — PASS local.** Al detener Inventory antes de consultar disponibilidad, Booking respondió `503 INVENTORY_SERVICE_UNAVAILABLE` sin crear una reserva. Después de restaurar Inventory en el mismo puerto, el mismo proceso Booking confirmó una solicitud nueva y el inventario la reflejó. No se repitió la reserva fallida. Este caso forma parte de [I1–I6 / §5.2](../02-integration/integration-test-plan.md), no es una séptima prueba.

## Experimento ejecutable

1. **Hipótesis:** si no se puede contactar con Inventory antes de retener `R101`, Booking debe seguir sirviendo su listado y no debe confirmar la operación.
2. **Control:** iniciar ambos procesos en loopback con puertos efímeros y datos sintéticos. Comprobar salud, `R101` disponible y listado vacío.
3. **Fallo acotado:** detener exclusivamente el proceso Inventory devuelto por el helper; esperar su salida y comprobar que la consulta a su puerto falla. Enviar una sola reserva válida a Booking.
4. **Señales durante el fallo:** Booking devuelve `503`, no un `503` originado en el Gateway. El JSON contiene solo `error.code` y `error.message`, sin URL local, traza ni error de conexión en el mensaje. `GET /bookings` sigue devolviendo `200` con el listado sin cambios.
5. **Recuperación:** volver a arrancar Inventory en la misma URL, comprobar disponibilidad y que Booking sigue sin reservas. Enviar un nuevo huésped a `R101`; cotejar su respuesta `201 CONFIRMED` con el único registro y comprobar que Inventory ahora informa `available: false`.
6. **Límite y limpieza:** solo una caída y una restauración; 5 s como máximo por solicitud del cliente de pruebas y 45 s por caso. El cierre registrado detiene los procesos del caso también si falla. No se cambian puertos, datos ni procesos de otras instancias.

Con dependencias instaladas, desde la raíz:

```sh
node --test --test-name-pattern='^I5\b' tests/integration/booking.test.cjs
npm run test:integration
```

La segunda orden emite el informe que exige los seis casos. Evidencia: caso **I5** del [JUnit](../../reports/integration/results.xml) y [gate](../../reports/integration/gate.json). En la ejecución local de Node v24.18.0 se observaron listado 0 → 0 durante la caída y 0 → 1 tras la nueva solicitud; el ID devuelto fue `B0001`. El puerto y el ID no son constantes del experimento.

## Matriz de fallos: resultados y límites

Solo la primera fila está automatizada en esta entrega. Las demás describen experimentos acotados de seguimiento; no son resultados ni condiciones del gate.

| Fallo / estado | Inyección y límite propuesto | Hipótesis y señal observable | Restauración / comprobación |
|---|---|---|---|
| Conexión rechazada **antes del GET** — I5 PASS | Una caída local de Inventory; una solicitud válida durante la caída. | Booking accesible; `503` saneado; ninguna confirmación. | Levantar en el mismo puerto; solicitud nueva → `201`, listado y disponibilidad coherentes. |
| Lectura lenta — NOT RUN | Proxy local: retardar solo un GET de disponibilidad 250 ms, sin tocar las escrituras. | Si la respuesta llega, Booking no debe confirmar antes de ella. Registrar latencia y orden GET → retención → `201`. | Quitar retardo y medir un GET de control; cerrar el entorno aislado. |
| Lectura que no responde — NOT RUN | Retener un GET en el proxy local; cancelar el cliente de prueba a los 5 s y cerrar la conexión del proxy. | Distinguir cancelación del cliente de un deadline de Booking. Contar si se intentó retención y verificar el listado; no asumir que cancelar `fetch` del cliente cancela Booking. | Retirar el bloqueo y comprobar una nueva reserva en una instancia limpia. |
| `5xx` transitorio en lectura — NOT RUN | Proxy: responder a un único GET con `503` JSON conocido, sin enviarlo a Inventory; luego volver a reenviar. | Por el flujo del código, se espera que Booking propague ese estado/cuerpo, no haga retención y no registre nada. Contar intentos, comprobar el listado. | Desactivar la regla y confirmar una nueva solicitud independiente. |
| Pérdida de respuesta **después de la retención** — NOT RUN | Proxy: reenviar un solo `POST /reserve` real, comprobar éxito en Inventory y cerrar antes de entregar la respuesta a Booking. | Puede quedar la habitación ocupada sin registro confirmado. Comparar ambos servicios para detectar resultado ambiguo, no esperar compensación automática. | No repetir el POST; documentar discrepancia, retirar el proxy y descartar ambos procesos de laboratorio. |

**Mecanismos no demostrados.** `src/booking.js` realiza las llamadas con `fetch` sin deadline configurado por la aplicación. El timeout del cliente de pruebas no es una garantía de latencia de Booking. No se observan políticas propias de retry, backoff con jitter, circuit breaker ni aislamiento por cupo de concurrencia (bulkhead). I5 comprueba degradación y recuperación sin ellas; un `/health` exitoso por sí solo no sería evidencia.

Si se añaden reintentos, distinguir lecturas idempotentes, que admiten un número acotado de intentos y esperas crecientes con jitter, de escrituras: tras perder la respuesta de una retención o reserva, el efecto puede haberse aplicado. Antes de reintentar una escritura se necesita idempotencia verificable o reconciliar ambos estados. Reiniciar Inventory aquí repone su semilla en memoria: no prueba persistencia, compensación ni tolerancia a fallos en producción.

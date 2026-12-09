# Integración de Booking con Inventory — §5.2

**Resultado local:** 6/6 PASS, 0 fallos, 0 omisiones. Se ejecutó `npm run test:integration` con Node v24.18.0 el 8 de diciembre de 2026 (9 de diciembre, UTC). La ejecución local no acredita que el workflow remoto haya corrido.

La [suite I1–I6](../../tests/integration/booking.test.cjs) implementa los cinco casos del enunciado y el adicional de concurrencia de la [estrategia](../../ESTRATEGIA_DE_PRUEBAS.md). Ver [rutas y datos](../00-intake/assignment-analysis.md) y [trazabilidad](../00-intake/traceability-matrix.md). El límite bajo prueba es la comunicación HTTP de Booking hacia Inventory; no intervienen ni el Gateway ni el navegador.

## Reproducir

Desde la raíz, con Node ≥20 y las dependencias del lockfile:

```sh
npm ci
npm run test:integration
```

Para aislar un caso (no sustituye el gate de seis casos):

```sh
node --test --test-name-pattern='^I5\b' tests/integration/booking.test.cjs
```

No ejecutar `npm start` ni preparar datos a mano. Cada caso usa Booking nuevo en loopback y su propio Inventory con la semilla inicial, salvo I4, que usa un espía HTTP. El helper comprueba salud antes de devolver cada proceso. Las pruebas leen el listado vacío y verifican el estado de la habitación usada. Los nombres de huéspedes son sintéticos. Los procesos y servidores auxiliares tienen cierre registrado aun si falla una aserción; ningún caso depende del anterior.

## Casos: preparación, operación y oráculo

| ID / riesgo | Preparación y operación | Resultado esperado | Observación local |
|---|---|---|---|
| I1 / R1 | Verificar `R101` libre; reservar dos noches. | `201`, ID no vacío, cliente, habitación y noches solicitados, `CONFIRMED`; el listado contiene exactamente ese registro e Inventory pasa a ocupada. | PASS: `201 B0001`; listado 0 → 1; `available` pasó de `true` a `false`. |
| I2 / R1 | Verificar `R103` ocupada. Configurar Booking contra un proxy contador que reenvía a Inventory real. Las consultas de control van directas a Inventory. Solicitar `R103`. | Una única llamada del consumidor: `GET /rooms/R103/availability` → `200`; ningún `POST /reserve`. Booking devuelve `409 ROOM_UNAVAILABLE`; ni el listado ni la disponibilidad cambian. | PASS: 1 GET, 0 retenciones, `409`; listado vacío y `R103` ocupada. |
| I3 / R1 | Consultar `R999` en Inventory; usar el error devuelto como referencia. Solicitar esa habitación a Booking. | Inventory devuelve `404 ROOM_NOT_FOUND` con mensaje no vacío; Booking conserva el estado y el cuerpo de error completos; el listado no cambia. | PASS: mismo `404` y cuerpo en ambas API; 0 reservas. |
| I4 / R4 | Configurar `INVENTORY_URL` para un espía que cuenta cualquier método/ruta. Enviar huésped y habitación válidos con `nights: 0`. | `400 VALIDATION_ERROR`; 0 llamadas y mismo listado. El espía no implementa respuestas funcionales de Inventory. | PASS: `400`; 0 llamadas; 0 reservas. |
| I5 / R2 | Verificar `R101` libre, detener solo el Inventory del caso y comprobar que su puerto no responde. Enviar una solicitud válida; restaurar Inventory en el mismo puerto sin reiniciar Booking; enviar una solicitud **nueva**, de otro huésped. | `503 INVENTORY_SERVICE_UNAVAILABLE` público sin campos técnicos adicionales; listado accesible y vacío durante y tras la caída. Después: único registro correspondiente al `201` nuevo y `R101` ocupada. | PASS: `503`, 0 reservas; mismo origen restaurado, `201 B0001`, 1 reserva. [Alcance del fallo y recuperación](../07-resilience/resilience-test-matrix.md). |
| I6 / R6 | Verificar `R101` libre; lanzar dos `POST` con `Promise.all`, nombres y noches diferentes. Conservar cada respuesta junto a la solicitud que la originó. | En cualquier orden: un `201`, un `409 ROOM_UNAVAILABLE`. El único registro coincide con el ID, huésped y noches del ganador; `R101` ocupada. | PASS: Alfa recibió `201 B0001`, Beta recibió `409`; 1 confirmación. Alfa no es un resultado exigido. |

## Evidencia y criterio de salida

`npm run test:integration` conserva el [JUnit por caso](../../reports/integration/results.xml) y el [resultado del gate](../../reports/integration/gate.json) en `reports/integration/`. El XML identifica cada escenario por su ID; sus diagnósticos describen el efecto observado. El gate coteja I1–I6 y no acepta fallos, duplicados ni omisiones. La consola permite seguir los resultados mientras se ejecutan. Los reportes se regeneran en cada ejecución; la revisión de Git figura en el gate cuando CI suministra `GITHUB_SHA`.

Si no se consigue la semilla o no arranca un proceso, no interpretar esa corrida como aprobada. Corregir la preparación y repetir el comando completo. Un solo par de solicitudes en I6 verifica la invariante en esta ejecución; no demuestra corrección para cualquier intercalado posible ni capacidad bajo carga.

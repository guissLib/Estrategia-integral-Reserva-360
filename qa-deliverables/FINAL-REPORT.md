# Reserva360 · Informe de implementación

Se implementaron los 6 casos de integración, 5 de contrato, 5 de interfaz y los 4 perfiles de rendimiento definidos en la [estrategia](../ESTRATEGIA_DE_PRUEBAS.md). La [matriz de trazabilidad](00-intake/traceability-matrix.md) relaciona cada requisito con sus riesgos y evidencia. Los resultados locales no representan una ejecución remota de GitHub Actions.

## Evidencia funcional

| Comando | Resultado local | Qué demuestra |
|---|---|---|
| `npm run validate` | PASS | Arranque de los tres servicios, lecturas de inventario y reservas por el Gateway y pruebas de las reglas que rechazan reportes incompletos. |
| `npm run test:integration` | PASS, I1–I6 | En I5 Booking rechazó sin confirmar mientras Inventory estaba caído y se recuperó al restaurarlo. En I6 exactamente un huésped recibió `201` y la única reserva correspondió al ganador. |
| `npm run test:contract` | PASS, C1–C5 en consumidor y proveedor | Booking emitió las solicitudes definidas y Pact verificó las cinco respuestas de Inventory real con estado nuevo por interacción. |
| `npm run test:ui` | PASS, U1–U5 | Chromium validó el formulario, el identificador de confirmación y la actualización de disponibilidad y listado; sin omisiones ni reintentos. |
| `node tests/contract/demo-incompatible.cjs` | FAIL esperado, salida `1` | En una copia del pacto se exigió `ALLOCATED` en lugar de `HELD`. Únicamente C4 falló en `$.status`; no se modificó el servicio ni el pacto aceptado. |

El [registro portable](evidence/local-gates.json) conserva IDs, versiones, fechas, resultados y hashes de los reportes. También se conserva el [contrato generado por Booking](evidence/Booking-Inventory.json). Los planes de [integración](02-integration/integration-test-plan.md), [contrato](03-contract/contract-map.md) e [interfaz](04-ui-e2e/recorridos.md) explican los pasos y cómo consultar los reportes detallados. [I5 es la prueba de resiliencia](07-resilience/resilience-test-matrix.md), no un caso adicional.

Se reprodujeron los 16 casos funcionales en copias temporales sin reportes previos, con Node `24.18.0` y `20.20.2`; en la serie 20 se comprobó también `npm ci --engine-strict`. El lockfile fija una versión de `strip-json-comments` compatible con Node 20 dentro del formateador de logs de Pact; no es una dependencia de la aplicación.

## Rendimiento

Los cuatro comandos son `npm run perf -- smoke`, `load`, `stress` y `spike` (uno por ejecución). El [método de medición](05-performance/README.md) explica el modelo de carga y los límites de la prueba. Cada perfil usa sus propios Gateway, Booking e Inventory en loopback con 10 000 habitaciones sintéticas; los datos funcionales de la aplicación no se reutilizan ni se agotan.

Smoke y Load cumplieron sus umbrales locales. En Load (5 minutos, hasta 20 VU) hubo **2 708 consultas y 2 708 reservas**, sin errores HTTP ni checks fallidos. Los p95 fueron **4,01 ms** en disponibilidad y **8,31 ms** en reservas, frente a objetivos de 800 y 1500 ms respectivamente. El generador y las API compartieron máquina con otras comprobaciones de QA; no fue un ensayo sobre hardware dedicado.

**P1–P4: 4/4 completados, 0 errores HTTP.** Stress registró 6 000 reservas y no cruzó los límites de referencia en los escalones de 10 a 40 VU. Spike registró 1 260; el p95 de reserva pasó de 12,80 ms antes del pico a 20,37 ms durante el pico y a 8,43 ms después. Los originales se recalcularon desde los puntos k6 y se cotejaron con el resumen nativo y el estado de ambos servicios. Ver el [desglose por fase y sus limitaciones](05-performance/resultados.md) y el [paquete de evidencias restaurable](evidence/README.md).

La [revisión independiente](FINAL-REVIEW.md) motivó dos correcciones de diagnóstico: un rechazo sin efecto no se contabiliza como reserva perdida y un `FAIL` funcional no oculta el análisis de las fases medibles. Se probaron ambos caminos con datos sintéticos, sin presentar esos ejemplos como resultados de carga. Pasaron 12 autopruebas de los controles; no se suman a los 20 casos de la estrategia.

## Automatización y límites

- [Workflow](../.github/workflows/qa.yml): PR a `main` → validación, integración, contrato, UI y Smoke; push a `main` → los mismos y Load. Stress, Spike y el ejemplo negativo de contrato se ejecutan a demanda. Cada VM publica evidencias aunque falle su suite.
- Para ejecutar la aplicación normalmente se conserva `npm start` con la semilla original de tres habitaciones. Para las pruebas, los módulos exportan las aplicaciones Express sin abrir puertos al importarlas; el soporte arranca cada servicio en un proceso separado. Solo el laboratorio inyecta la semilla ampliada. No se añadieron endpoints ni reglas de negocio.
- **GitHub Actions: NOT RUN.** No hay remoto en esta carpeta. No se publicó código ni se desplegó la aplicación. La [guía de CI](06-cicd/README.md) explica cómo reproducir un run verde y uno rojo real, consultar los artefactos y exigir el check **Gate de regresión** para proteger `main`.
- La suite no demuestra persistencia, tolerancia a una desconexión después de retener una habitación ni capacidad en producción. No se tomaron métricas por tramo que permitan atribuir latencia a un servicio concreto.

**Reproducción:** seguir el [README](../README.md) para instalar dependencias y herramientas. Comprobar los IDs en los gates, consultar las muestras antes de interpretar p95 y conservar los enlaces a los runs cuando el proyecto se publique en GitHub.

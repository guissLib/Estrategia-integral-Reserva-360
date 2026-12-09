# Resultados locales · P1–P4 · §5.5 / R5

**4/4 PASS.** Ventana UTC: 2026-12-09T02:04:56.439Z → 2026-12-09T02:22:01.466Z. Cada perfil usó su propio Gateway, Booking e Inventory local y terminó antes del siguiente. [Método, umbrales y reproducción](README.md).

Ejecutor de P1: Darwin 25.5.0 arm64, Node v24.18.0, k6 v2.4.0 (commit/devel, go1.27.4, darwin/arm64), 16 GiB RAM. CPU: modelo no expuesto; número de CPU lógicas no expuesto por os.cpus(). La ficha individual de cada ejecución incluye su entorno y los hashes SHA‑256 de las fuentes, helper, carga y lockfile. No se asigna un SHA de Git inexistente.

Comparabilidad: los hashes registrados al arrancar no fueron idénticos para `performance/aggregate.cjs`, `performance/run.cjs`, `package-lock.json`. Los perfiles no representan cuatro copias idénticas del checkout; no atribuir pequeñas diferencias entre perfiles únicamente a los VU. Cada comparación por fases corresponde a una sola ejecución. Los resultados aprobados se verificaron de nuevo a partir de sus puntos originales.

| Caso | Resultado | VU máximo observado | GET 200 / GET | POST 201 / POST | Checks válidos / total | p95 GET / POST (ms) |
|---|---|---:|---:|---:|---:|---:|
| P1 smoke | PASS | 1 | 30/30 | 30/30 | 60/60 | 5.47 / 10.81 |
| P2 load | PASS | 20 | 2708/2708 | 2708/2708 | 5416/5416 | 4.01 / 8.31 |
| P3 stress | PASS | 40 | 6000/6000 | 6000/6000 | 12000/12000 | 9.95 / 12.49 |
| P4 spike | PASS | 40 | 1260/1260 | 1260/1260 | 2520/2520 | 20.51 / 20.24 |

## Mediciones por fase

`n` es el número de muestras de duración HTTP de esa operación. Errores es `http_req_failed`; los checks evalúan además el cuerpo. Los ritmos son operaciones/segundo sobre el tiempo nominal; el percentil se calcula sobre los puntos individuales, en milisegundos.

| Caso/fase | VU objetivo | s | Operación | n | p95 ms | op/s | Error HTTP | Checks fallidos / total | HTTP × frecuencia | Código API × frecuencia |
|---|---:|---:|---|---:|---:|---:|---:|---:|---|---|
| P1/base | 1 | 60 | consulta | 30 | 5.47 | 0.50 | 0.00 % | 0/30 | 200×30 | OK×30 |
| P1/base | 1 | 60 | reserva | 30 | 10.81 | 0.50 | 0.00 % | 0/30 | 201×30 | OK×30 |
| P2/rampa | 1→20 | 60 | consulta | 309 | 4.45 | 5.15 | 0.00 % | 0/309 | 200×309 | OK×309 |
| P2/rampa | 1→20 | 60 | reserva | 309 | 9.08 | 5.15 | 0.00 % | 0/309 | 201×309 | OK×309 |
| P2/meseta | 20 | 240 | consulta | 2399 | 3.88 | 10.00 | 0.00 % | 0/2399 | 200×2399 | OK×2399 |
| P2/meseta | 20 | 240 | reserva | 2399 | 8.08 | 10.00 | 0.00 % | 0/2399 | 201×2399 | OK×2399 |
| P3/vu10 | 10 | 120 | consulta | 600 | 7.84 | 5.00 | 0.00 % | 0/600 | 200×600 | OK×600 |
| P3/vu10 | 10 | 120 | reserva | 600 | 12.31 | 5.00 | 0.00 % | 0/600 | 201×600 | OK×600 |
| P3/vu20 | 20 | 120 | consulta | 1200 | 6.98 | 10.00 | 0.00 % | 0/1200 | 200×1200 | OK×1200 |
| P3/vu20 | 20 | 120 | reserva | 1200 | 11.13 | 10.00 | 0.00 % | 0/1200 | 201×1200 | OK×1200 |
| P3/vu30 | 30 | 120 | consulta | 1800 | 9.37 | 15.00 | 0.00 % | 0/1800 | 200×1800 | OK×1800 |
| P3/vu30 | 30 | 120 | reserva | 1800 | 12.49 | 15.00 | 0.00 % | 0/1800 | 201×1800 | OK×1800 |
| P3/vu40 | 40 | 120 | consulta | 2400 | 10.81 | 20.00 | 0.00 % | 0/2400 | 200×2400 | OK×2400 |
| P3/vu40 | 40 | 120 | reserva | 2400 | 13.12 | 20.00 | 0.00 % | 0/2400 | 201×2400 | OK×2400 |
| P4/antes | 1 | 60 | consulta | 30 | 5.68 | 0.50 | 0.00 % | 0/30 | 200×30 | OK×30 |
| P4/antes | 1 | 60 | reserva | 30 | 12.80 | 0.50 | 0.00 % | 0/30 | 201×30 | OK×30 |
| P4/pico | 40 | 60 | consulta | 1200 | 20.59 | 20.00 | 0.00 % | 0/1200 | 200×1200 | OK×1200 |
| P4/pico | 40 | 60 | reserva | 1200 | 20.37 | 20.00 | 0.00 % | 0/1200 | 201×1200 | OK×1200 |
| P4/despues | 1 | 60 | consulta | 30 | 4.37 | 0.50 | 0.00 % | 0/30 | 200×30 | OK×30 |
| P4/despues | 1 | 60 | reserva | 30 | 8.43 | 0.50 | 0.00 % | 0/30 | 201×30 | OK×30 |

## Interpretación y decisiones

- **P1:** 30 reservas constituyen un control funcional y de latencia, no una estimación estable de la cola de la distribución. Usar Smoke como gate rápido, no para dimensionamiento.
- **P2:** al pasar de rampa a meseta, las reservas pasaron de 5.15 a 10.00 op/s; su p95 pasó de 9.08 a 8.08 ms. El gate de Load se cumple para el perfil completo. Conservar este perfil en CI y comparar regresiones en el mismo tipo de ejecutor; no mezclar con las muestras de Smoke.
- **P3:** ningún escalón medido incumplió la referencia de Load. En el escalón objetivo de 40 VU se midieron 40.00 operaciones/s y p95 GET/POST 10.81/13.12 ms. El límite no se alcanzó: no deducir una capacidad superior de este ensayo cerrado.
- **P4:** p95 POST antes/durante/después: 12.80 / 20.37 / 8.43 ms. Después del pico hubo 30 respuestas 201 y 0.00 % de error en reservas. Los objetivos se mantuvieron durante el pico y se cumplieron de nuevo después; no hubo un incumplimiento del que medir tiempo de recuperación. No comparar estos percentiles como si las tres fases tuvieran igual tamaño de muestra.
- **Límite del diagnóstico:** las duraciones agrupan los saltos internos; procesos y generador comparten una máquina. No se muestrearon CPU, colas ni trazas por servicio. Para investigar una regresión, repetir la fase afectada y correlacionar el intervalo con métricas de proceso/event loop de cada servicio y del generador antes de proponer un cambio de código. La semilla de 10 000 filas y las búsquedas lineales son parte del ensayo, no una medición de costo aislada.

## Estado y fuentes primarias

- P1 (smoke): inició con 10000 libres y 0 reservas; finalizó con 30 ocupadas, 30 reservas, 30 habitaciones distintas reservadas y 0 reservas inválidas. [ficha y hashes](../../reports/performance/smoke/2026-12-09T02-04-56.439Z/result.json) · [log/thresholds](../../reports/performance/smoke/2026-12-09T02-04-56.439Z/k6.log) · [resumen nativo](../../reports/performance/smoke/2026-12-09T02-04-56.439Z/k6-summary.json) · [muestras k6](../../reports/performance/smoke/2026-12-09T02-04-56.439Z/points.ndjson.gz).
- P2 (load): inició con 10000 libres y 0 reservas; finalizó con 2708 ocupadas, 2708 reservas, 2708 habitaciones distintas reservadas y 0 reservas inválidas. [ficha y hashes](../../reports/performance/load/2026-12-09T02-05-57.140Z/result.json) · [log/thresholds](../../reports/performance/load/2026-12-09T02-05-57.140Z/k6.log) · [resumen nativo](../../reports/performance/load/2026-12-09T02-05-57.140Z/k6-summary.json) · [muestras k6](../../reports/performance/load/2026-12-09T02-05-57.140Z/points.ndjson.gz).
- P3 (stress): inició con 10000 libres y 0 reservas; finalizó con 6000 ocupadas, 6000 reservas, 6000 habitaciones distintas reservadas y 0 reservas inválidas. [ficha y hashes](../../reports/performance/stress/2026-12-09T02-10-59.829Z/result.json) · [log/thresholds](../../reports/performance/stress/2026-12-09T02-10-59.829Z/k6.log) · [resumen nativo](../../reports/performance/stress/2026-12-09T02-10-59.829Z/k6-summary.json) · [muestras k6](../../reports/performance/stress/2026-12-09T02-10-59.829Z/points.ndjson.gz).
- P4 (spike): inició con 10000 libres y 0 reservas; finalizó con 1260 ocupadas, 1260 reservas, 1260 habitaciones distintas reservadas y 0 reservas inválidas. [ficha y hashes](../../reports/performance/spike/2026-12-09T02-19-00.896Z/result.json) · [log/thresholds](../../reports/performance/spike/2026-12-09T02-19-00.896Z/k6.log) · [resumen nativo](../../reports/performance/spike/2026-12-09T02-19-00.896Z/k6-summary.json) · [muestras k6](../../reports/performance/spike/2026-12-09T02-19-00.896Z/points.ndjson.gz).

Regenerar y verificar este informe desde la raíz:

```sh
node performance/report.cjs --write \
  'reports/performance/smoke/2026-12-09T02-04-56.439Z/result.json' \
  'reports/performance/load/2026-12-09T02-05-57.140Z/result.json' \
  'reports/performance/stress/2026-12-09T02-10-59.829Z/result.json' \
  'reports/performance/spike/2026-12-09T02-19-00.896Z/result.json'
```

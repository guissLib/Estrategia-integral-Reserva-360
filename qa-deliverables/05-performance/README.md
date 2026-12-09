# Rendimiento de Reserva360 · §5.5 · R5

El [informe de ejecución](resultados.md) enlaza las muestras originales y las decisiones P1–P4. La [estrategia](../../ESTRATEGIA_DE_PRUEBAS.md) fija las metas del laboratorio; el [inventario de servicios](../00-intake/assignment-analysis.md) identifica las rutas reales. No se mide la interfaz gráfica.

## Por dónde empezar

Ejecuta `npm run perf -- smoke` desde la raíz. Durante un minuto, k6 simula un huésped que consulta una habitación libre, la reserva por dos noches y comprueba la confirmación. En cada vuelta usa una habitación distinta. La terminal indica dónde se guardó `result.json` y termina con `P1 PASS`, `P1 FAIL` o `P1 BLOCKED`.

- **`performance/casos/`** contiene una prueba k6 por archivo: [Smoke](../../performance/casos/smoke.js), [Load](../../performance/casos/load.js), [Endurance](../../performance/casos/endurance.js), [Stress](../../performance/casos/stress.js) y [Spike](../../performance/casos/spike.js). En cada archivo, `options.scenarios` indica usuarios y duración, `options.thresholds` fija la aprobación y `handleSummary` escribe el resumen en `k6.log`.
- **[common.js](../../performance/casos/common.js)** contiene el recorrido `executeUserFlow()` (consulta → reserva → espera) y `STANDARD_THRESHOLDS`, los límites comunes. `p(95)<800` significa que el percentil 95 debe quedar por debajo de 800 ms; `rate==1` en `checks` exige que todas las comprobaciones pasen.
- **`performance/soporte/`** contiene la semilla y los verificadores de evidencia. No hace falta editarlos para leer un caso. Para interpretar el resultado, usa la [plantilla de evidencia](plantilla-evidencia.md).

## Reproducir

Desde la raíz, con las dependencias del proyecto (`npm ci`), Node ≥20 y **Grafana k6 v2.4.0** (misma versión para CI). El runner usa `/opt/homebrew/bin/k6` si existe y, en los demás entornos, `k6` en `PATH`. No ejecutar `npm start`: se crean tres servicios privados en `127.0.0.1` con puertos asignados por el SO. No se admite URL de destino ni se usa la configuración personal o el reporte remoto de k6.

```sh
npm run perf -- smoke
npm run perf -- load
npm run perf -- stress
npm run perf -- spike
npm run perf -- endurance
```

Ejecutar en secuencia: P1–P4 suman 17 minutos de carga; P5 añade 15 minutos. `0` significa PASS; si la preparación bloquea la prueba o falla una condición, el código de salida no es cero. Cada intento usa un directorio UTC nuevo. En CI, Smoke corre en PR/main y Load también bloquea en main; Stress, Spike y Endurance están disponibles bajo demanda. Se publican los reportes incluso si falla la prueba.

## Qué se genera

| Perfil | Forma de carga cerrada | Pregunta |
|---|---|---|
| P1 Smoke | 1 VU × 60 s | ¿Funciona el recorrido y pasa el gate inicial? |
| P2 Load | 1→20 en 60 s; 20 × 240 s | ¿Se cumplen los objetivos a la carga de referencia? |
| P3 Stress | 10, 20, 30, 40 VU × 120 s cada uno | ¿Qué primer escalón cruza la referencia de Load? |
| P4 Spike | 1, 40, 1 VU × 60 s cada uno | ¿Se observan confirmaciones y latencia/error dentro de referencia después del pico? |
| P5 Endurance | 4 VU × 15 min, en tres tramos iguales para el informe | ¿Se cumplen los límites globales y también los de latencia en los últimos 5 minutos? |

Smoke y Endurance usan `constant-vus`; Load, Stress y Spike usan `ramping-vus`. Solo Load sube linealmente; Stress y Spike saltan entre niveles. Cada VU inicia como máximo un recorrido cada 2 s. A 40 VU son como máximo 20 recorridos/s, no una tasa garantizada. El timeout por petición es 5 s. Al terminar, Smoke permite 10 s de gracia; los demás, 12 s. El supervisor interrumpe k6 a duración nominal +45 s y cierra sus servicios.

1. El helper [levanta los tres servicios](../../tests/support/services.cjs) y comprueba su salud. [Solo Inventory](../../performance/soporte/inventory.cjs) recibe una semilla privada; usa los mismos manejadores, sin rutas de preparación. Antes del reloj, el runner lee ambas listas por Gateway y exige las 10 000 `PERF-0`…`PERF-9999` distintas y libres, y cero reservas.
2. Cada iteración selecciona `PERF-${exec.scenario.iterationInTest}`, sin reuso ni reinicios. Lee `GET /api/inventory/rooms/:id/availability` y reserva `POST /api/bookings/bookings` con huésped determinista y dos noches. El GET debe ser `200` con el ID, `available: true` y hora válida; el POST, `201` con ID, habitación, huésped, noches, `CONFIRMED` y hora válida. JSON inválido, conflicto, redirects o fallo de transporte no cuentan como éxito; no se reintenta un POST. 10 000 IDs cubren incluso la cota conservadora de 9 640 iteraciones a 40 VU durante 8 min.
3. Las peticiones se etiquetan por operación y por **fase de inicio de la iteración**, de modo que un GET y su POST nunca acaban en denominadores de fases diferentes. `http_req_duration` es la duración HTTP vista desde k6 (`sending + waiting + receiving`); la reserva incluye las llamadas de Booking a Inventory. No incluye `sleep`. Las operaciones/s por fase son solicitudes de esa fase divididas por sus segundos nominales. Las listas y health checks de preparación y reconciliación no pasan por k6 ni contaminan percentiles.
4. Después del reloj se contrastan las reservas **confirmadas**, los IDs y las habitaciones ocupadas. `postflight.confirmations` conserva la primera y la última reserva listada por Booking (`bookingId`, `roomId`, `createdAt`), o `null` si no hubo reservas. Sus horas UTC permiten contrastar las escrituras con `measurementStart` y `measurementEnd` sin añadir tráfico durante la prueba ni etiquetas únicas por petición. Estos ID no son trazas distribuidas. Un `409` falla el check funcional, pero que no produzca una reserva no es corrupción. Si una escritura termina sin respuesta concluyente, se señala como ambigua y no se reintenta. La semilla y la lista se descartan con los procesos.

## Decisión y evidencia

- P1/P2/P5: umbrales k6 `http_req_failed < 1 %`, `checks == 100 %`, p95 GET `< 800 ms`, p95 POST `< 1500 ms`, volumen positivo por operación y fase. Endurance exige además ambos límites de p95 en el tramo final, para que un buen inicio no oculte una degradación tardía. Sus 15 minutos caracterizan este laboratorio: no prueban estabilidad durante horas. Un HTTP incorrecto también falla el check funcional. El percentil global usa todas sus muestras, no el promedio de percentiles por fase.
- Estos límites son objetivos del laboratorio, no SLA de producción. El POST tiene más margen porque Booking consulta y retiene la habitación antes de confirmar. Se evalúa el p95 por separado para que una consulta rápida no oculte una reserva lenta. El runner y el generador del informe contrastan el resumen nativo con los puntos originales: un percentil obligatorio ausente o un umbral incumplido no acredita `PASS`.
- P3/P4: errores, datos inválidos, perfil incompleto o sin muestras no pasan; la latencia se compara con los mismos valores **como referencia diagnóstica**, no como gate adicional de capacidad. Aunque el perfil falle, se interpretan las fases con muestras suficientes sin convertir el fallo funcional en una conclusión de saturación. Para P4 se distingue *volver a estar dentro del objetivo* de *volver al mismo tiempo exacto que antes*.
- Cada intento en `reports/performance/<perfil>/<fecha-UTC>/`: `result.json` (estado, motivos, salud de los datos, entorno, hashes SHA‑256 y desglose), `k6.log` (salida del proceso), `k6-summary.json` (resumen y thresholds originales), `points.ndjson.gz` (puntos originales de k6 etiquetados con operación/fase, `status`, checks y contadores de código API). Los últimos archivos solo existen si el generador alcanzó esa etapa. `resultados_api` complementa, no sustituye, `http_reqs`, `http_req_failed`, `http_req_duration` ni `checks`. El estado provisional antes de completar la corrida no acredita PASS.
- Para regenerar el informe en orden y sin mezclar ejecuciones concurrentes: `node performance/report.cjs RUTA_P1/result.json RUTA_P2/result.json RUTA_P3/result.json RUTA_P4/result.json`. Se puede añadir `RUTA_P5/result.json` al final para incluir Endurance. Se contrastan las muestras y el resumen nativo. `--write` antes de las rutas escribe `resultados.md`; sin esa opción se imprime el informe.
- `node --test performance/soporte/gates.test.cjs` prueba el verificador sin generar carga. No sustituye a los escenarios k6.
- Límite de observabilidad: el proyecto ofrece health checks y APIs para consultar el estado; no exporta trazas ni métricas por tramo. Los registros de estado sirven para diferenciar datos agotados/incorrectos de latencia. Un p95 alto no identifica por sí solo si la causa fue el Gateway, Booking, Inventory, el generador o la máquina compartida.

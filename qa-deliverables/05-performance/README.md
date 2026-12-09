# Rendimiento de Reserva360 · §5.5 · R5

El [informe de ejecución](resultados.md) enlaza las muestras originales y las decisiones P1–P4. La [estrategia](../../ESTRATEGIA_DE_PRUEBAS.md) fija las metas del laboratorio; el [inventario de servicios](../00-intake/assignment-analysis.md) identifica las rutas reales. No se mide la interfaz gráfica.

## Reproducir

Desde la raíz, con las dependencias del proyecto (`npm ci`), Node ≥20 y **Grafana k6 v2.4.0** (misma versión para CI). El runner usa `/opt/homebrew/bin/k6` si existe y, en los demás entornos, `k6` en `PATH`. No ejecutar `npm start`: se crean tres servicios privados en `127.0.0.1` con puertos asignados por el SO. No se admite URL de destino ni se usa la configuración personal o el reporte remoto de k6.

```sh
node performance/run.cjs smoke
node performance/run.cjs load
node performance/run.cjs stress
node performance/run.cjs spike
```

Ejecutar en secuencia, sin `&` entre perfiles. Son 17 minutos de carga nominal más arranque, drenaje y verificación. `0` significa PASS; un estado inicial incorrecto bloquea, y un fallo de k6, de checks, de muestras o del estado final devuelve un código distinto de cero. Cada intento usa un directorio con fecha UTC nueva, incluso al fallar. En CI publicar **`reports/performance/**` incluso si falla**. Smoke corresponde a PR/main, Load también bloquea en main; Stress y Spike son diagnósticos bajo demanda. No se requiere modificar la aplicación ni la semilla del usuario para repetir.

## Qué se genera

| Perfil | Forma de carga cerrada | Pregunta |
|---|---|---|
| P1 Smoke | 1 VU × 60 s | ¿Funciona el recorrido y pasa el gate inicial? |
| P2 Load | 1→20 en 60 s; 20 × 240 s | ¿Se cumplen los objetivos a la carga de referencia? |
| P3 Stress | 10, 20, 30, 40 VU × 120 s cada uno | ¿Qué primer escalón cruza la referencia de Load? |
| P4 Spike | 1, 40, 1 VU × 60 s cada uno | ¿Se observan confirmaciones y latencia/error dentro de referencia después del pico? |

Cada perfil ejecuta un escenario `ramping-vus`. P3/P4 hacen saltos de duración cero; solo P2 sube linealmente. Un VU inicia como máximo un recorrido cada 2 s (duerme únicamente el tiempo restante). El máximo nominal a 40 VU es 20 recorridos/s, 40 solicitudes de cliente/s; no es una tasa de llegada garantizada. Una respuesta lenta retrasa la siguiente iteración. El tiempo máximo por petición es 5 s; se permiten 12 s para que terminen las iteraciones en curso al bajar VU o finalizar. El supervisor interrumpe k6 a duración nominal +45 s, escala a terminación forzada tras 6 s y cierra su propio stack al fallar o recibir señal.

1. El helper [levanta los tres servicios](../../tests/support/services.cjs) y comprueba su salud. [Solo Inventory](../../performance/inventory.cjs) recibe una semilla privada; usa los mismos manejadores, sin rutas de preparación. Antes del reloj, el runner lee ambas listas por Gateway y exige las 10 000 `PERF-0`…`PERF-9999` distintas y libres, y cero reservas.
2. Cada iteración selecciona `PERF-${exec.scenario.iterationInTest}`, sin reuso ni reinicios. Lee `GET /api/inventory/rooms/:id/availability` y reserva `POST /api/bookings/bookings` con huésped determinista y dos noches. El GET debe ser `200` con el ID, `available: true` y hora válida; el POST, `201` con ID, habitación, huésped, noches, `CONFIRMED` y hora válida. JSON inválido, conflicto, redirects o fallo de transporte no cuentan como éxito; no se reintenta un POST. 10 000 IDs cubren incluso la cota conservadora de 9 640 iteraciones a 40 VU durante 8 min.
3. Las peticiones se etiquetan por operación y por **fase de inicio de la iteración**, de modo que un GET y su POST nunca acaban en denominadores de fases diferentes. `http_req_duration` es la duración HTTP vista desde k6 (`sending + waiting + receiving`); la reserva incluye las llamadas de Booking a Inventory. No incluye `sleep`. Las operaciones/s por fase son solicitudes de esa fase divididas por sus segundos nominales. Las listas y health checks de preparación y reconciliación no pasan por k6 ni contaminan percentiles.
4. Después del reloj se contrastan las reservas **confirmadas**, los IDs y las habitaciones ocupadas. Un `409` falla el check funcional, pero que no produzca una reserva no es corrupción. Si una escritura termina sin respuesta concluyente, se señala como ambigua y no se reintenta. La semilla y la lista se descartan con los procesos.

## Decisión y evidencia

- P1/P2: umbrales k6 `http_req_failed < 1 %`, `checks == 100 %`, p95 GET `< 800 ms`, p95 POST `< 1500 ms`, volumen positivo por operación y fase. Un HTTP incorrecto también hace fallar el check funcional: el 1 % no autoriza falsas reservas. Un percentil global usa **todas** sus muestras, no el promedio de percentiles por fase.
- P3/P4: errores, datos inválidos, perfil incompleto o sin muestras no pasan; la latencia se compara con los mismos valores **como referencia diagnóstica**, no como gate adicional de capacidad. Aunque el perfil falle, se interpretan las fases con muestras suficientes sin convertir el fallo funcional en una conclusión de saturación. Para P4 se distingue *volver a estar dentro del objetivo* de *volver al mismo tiempo exacto que antes*.
- Cada intento en `reports/performance/<perfil>/<fecha-UTC>/`: `result.json` (estado, motivos, salud de los datos, entorno, hashes SHA‑256 y desglose), `k6.log` (salida del proceso), `k6-summary.json` (resumen y thresholds originales), `points.ndjson.gz` (puntos originales de k6 etiquetados con operación/fase, `status`, checks y contadores de código API). Los últimos archivos solo existen si el generador alcanzó esa etapa. `resultados_api` complementa, no sustituye, `http_reqs`, `http_req_failed`, `http_req_duration` ni `checks`. El estado provisional antes de completar la corrida no acredita PASS.
- Para regenerar el informe con cuatro intentos **explícitos**, en orden y sin mezclar ejecuciones concurrentes: `node performance/report.cjs RUTA_P1/result.json RUTA_P2/result.json RUTA_P3/result.json RUTA_P4/result.json`. Para cada PASS se recalculan los resultados a partir del NDJSON comprimido y se cotejan con la ficha y el resumen nativo. `--write` antes de las cuatro rutas escribe `resultados.md`; sin la opción se imprime Markdown. Un error de preparación se investiga con `result.json`; un fallo durante k6, con su log, códigos y puntos.
- `node --test performance/gates.test.cjs` comprueba el rechazo de evidencia inválida sin generar carga. No sustituye a los cuatro perfiles.
- Límite de observabilidad: el proyecto ofrece health checks y APIs para consultar el estado; no exporta trazas ni métricas por tramo. Los registros de estado sirven para diferenciar datos agotados/incorrectos de latencia. Un p95 alto no identifica por sí solo si la causa fue el Gateway, Booking, Inventory, el generador o la máquina compartida.

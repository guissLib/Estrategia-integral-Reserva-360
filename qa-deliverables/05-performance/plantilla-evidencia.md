# Ficha de evidencia de rendimiento · §5.5 / R5

Copiar esta ficha por intento. Anotar `NOT RUN` si no se ejecutó el perfil y `BLOCKED` si el runner no pudo iniciar la medición. En ambos casos dejar las métricas como «no medidas», no como cero. Para una medición terminada, copiar `PASS` o `FAIL` y los motivos de `result.json`.

- Caso y perfil: `<P1 smoke | P2 load | P3 stress | P4 spike | P5 endurance>`.
- Entorno: `<local o CI>`, `<versión de k6 y Node, SO y recursos>`, `<revisión o hashes de result.json>`.
- Configuración: `<VU iniciales, rampas, VU y duración por fase>`, `<ritmo y semilla>`.
- Intervalo UTC: `<measurementStart → measurementEnd>`; resultado: `<estado y motivo>`.
- Artefactos del **mismo intento**: `<result.json>`, `<k6-summary.json>`, `<points.ndjson.gz>`, `<k6.log>`.

Por cada operación (`consulta`, `reserva`), anotar el total y repetir por fase:

`<fase / operación>: <n> muestras; p95 <ms>; <op/s>; HTTP esperados <n/total>; error HTTP <%>; checks válidos <n/total>; códigos de error <código × frecuencia o ninguno>.`

Decisión:

- **P1/P2:** contrastar el p95 total de GET y POST por separado con `< 800 ms` y `< 1500 ms`, errores HTTP `< 1 %` y checks `100 %`. No promediar percentiles de fases.
- **P3:** indicar el primer escalón que incumple la referencia o el máximo observado sin incumplimiento.
- **P4:** comparar antes, pico y después. Indicar si hubo reservas `201` en el último minuto y si los objetivos se mantuvieron, se recuperaron o no se recuperaron.
- **P5:** aplicar los objetivos globales de P1/P2 y contrastar el p95 de ambas operaciones en los últimos cinco minutos con sus límites. Distinguir degradación tardía de un fallo de datos.
- **Correlación:** `<POST con check válido>`, `<reservas registradas>`, `<habitaciones ocupadas>`, `<IDs de habitación distintos>`. Relacionar el intervalo de k6 con `postflight.confirmations` si está disponible; los ID son de negocio, no de traza. Registrar posibles escrituras ambiguas sin reintentarlas.
- **Conclusión:** `<observación respaldada por la evidencia>`. Si no se puede atribuir una degradación a un servicio concreto, indicarlo y separar la hipótesis del resultado.

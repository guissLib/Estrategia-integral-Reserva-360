# Revisión independiente final de Reserva360

**Dictamen: READY WITH GAPS.** La implementación está lista para la demostración local: **16/16 casos funcionales y 4/4 perfiles de rendimiento** tienen evidencia verificada. El [informe final](FINAL-REPORT.md) y la [matriz](00-intake/traceability-matrix.md) reflejan esos resultados. **La entrega Git y las ejecuciones reales de GitHub Actions siguen pendientes**; no se les asigna un PASS.

Revisión posterior al cierre de Spike (9 de diciembre de 2026, 02:22 UTC), según el enunciado §§5–7 y la [estrategia](../ESTRATEGIA_DE_PRUEBAS.md). Se verificaron los originales y su copia portable; no se lanzó k6 ni se sobrescribió ningún reporte de ejecución.

## Cobertura y evidencia

| Requisito | Veredicto | Qué se comprobó |
|---|---|---|
| §5.1 Estrategia | Cubierto | Seis riesgos priorizados, arquitectura, alcance, niveles, herramientas, ambientes, datos y criterios de entrada, salida y bloqueo. |
| §5.2 Integración | PASS local, I1–I6 | JUnit sin omisiones: éxito y efectos en ambas API; habitación ocupada e inexistente; datos inválidos sin llamadas al espía; caída real de Inventory con `503` y recuperación; dos clientes concurrentes con una sola confirmación. |
| §5.3 Contrato | PASS local, C1–C5 en consumidor y proveedor | Booking emitió las llamadas objetivo; las respuestas auxiliares del lado consumidor son simuladas. Pact reprodujo el [pacto generado](evidence/Booking-Inventory.json) contra Inventory real. En la copia incompatible, **solo C4 falló** en `$.status`: esperado `ALLOCATED`, real `HELD`. Fue un bloqueo local deliberado, no una ejecución remota fallida. |
| §5.4 Interfaz | PASS local, U1–U5 | Chromium y servicios aislados por caso: disponibilidad, exclusión de ocupadas, confirmación con el ID real, validación nativa sin POST y actualización del listado. JSON: cinco aprobados, sin omisiones ni reintentos. |
| §5.5 Rendimiento | PASS local, P1–P4 | Los [resultados por fase](05-performance/resultados.md) coinciden con el recálculo de las muestras k6. Smoke y Load cumplieron sus gates; Stress y Spike aportaron diagnóstico. En los cuatro perfiles hubo cero errores HTTP, todos los checks pasaron y el número de reservas únicas coincidió con las habitaciones ocupadas. |
| §§5.6–7 Pipeline y entrega | Workflow implementado y comprobado localmente; **GitHub Actions: NOT RUN** | PR a `main`: validación, integración, contrato, UI y Smoke; push a `main`: además Load. El gate agregado aceptó solo `success`, no `failure`, `cancelled` ni `skipped`. Hay instrucciones de demostración; no se da por realizada la exposición académica. |

**Lectura de las mediciones.** Smoke, Load, Stress y Spike completaron 30, 2 708, 6 000 y 1 260 reservas, respectivamente. En Load el p95 GET/POST fue 4,01/8,31 ms. Ningún escalón de Stress incumplió la referencia hasta 40 VU. En Spike el p95 de reserva pasó de 12,80 a 20,37 y luego a 8,43 ms; hubo 30 confirmaciones en el último minuto. No hubo un incumplimiento del cual medir un tiempo de recuperación.

## Hallazgos anteriores

- **Cerrado — portabilidad (media).** Los 61 archivos del [paquete restaurable](evidence/README.md) coinciden byte a byte con los originales locales; su SHA-256 coincide con el [registro de evidencia](evidence/local-gates.json). Se verificaron también los tres hashes funcionales, el pacto, las fechas, los gates y los cuatro juegos de muestras. No fue necesario extraer el archivo sobre `reports/`.
- **Cerrado — trazabilidad (media).** Matriz e informe final indican 4/4 en rendimiento. La [ficha UI](04-ui-e2e/recorridos.md), el registro portable y el JSON corresponden al mismo intento: `02:07:05.046Z`, duración `7,54 s`.
- **Cerrado — diagnóstico de fallos (media).** `reconcileWrites` distingue confirmación, rechazo sin efecto y escritura incierta. Las autopruebas cubren el `409` y la pérdida de respuesta. En un control **sintético en memoria** con métricas completas, marcar P3 y P4 como `FAIL` conservó tanto el fallo como el análisis de sus fases; no se presentó como carga real.
- **Cerrado — mínimo de Node (baja).** El lector de estado del runner usa `AbortSignal.timeout` y ya no depende de `AbortSignal.any`. Se cierra la incompatibilidad identificada, sin atribuir nuevas mediciones k6 a Node 20.
- **Abierto — evidencia Git/GitHub (§6, alta para la entrega formal).** En esta carpeta `git rev-parse --is-inside-work-tree` devuelve 128: no hay repositorio Git local ni remoto configurado. El [workflow](../.github/workflows/qa.yml) se ejecutará en GitHub solo después de publicar el proyecto con Actions habilitado y disparar el evento. Para cerrar la brecha, el propietario puede seguir la [guía del run verde y rojo](06-cicd/README.md) y adjuntar sus enlaces, SHA y artefactos. El YAML por sí solo no demuestra protección de rama, ejecución en Ubuntu ni descarga de artefactos.

**Límites de interpretación.** Las API y el generador compartieron equipo con otras comprobaciones. Entre perfiles cambiaron las huellas del runner, el agregador y el lockfile, no las de las API ni las del recorrido k6. Comparar las fases de un mismo perfil es válido; atribuir diferencias entre perfiles exclusivamente a la carga, identificar un cuello de botella concreto o estimar capacidad productiva no lo es.

## Comprobaciones reproducibles sin carga

Desde la raíz, sobre los originales o su copia restaurada (Bash o Zsh):

```sh
node --test tests/gates.test.cjs performance/soporte/gates.test.cjs
set -o pipefail
node performance/report.cjs reports/performance/smoke/2026-12-09T02-04-56.439Z/result.json reports/performance/load/2026-12-09T02-05-57.140Z/result.json reports/performance/stress/2026-12-09T02-10-59.829Z/result.json reports/performance/spike/2026-12-09T02-19-00.896Z/result.json | cmp - qa-deliverables/05-performance/resultados.md
shasum -a 256 qa-deliverables/evidence/local-reports.tar.gz
git rev-parse --is-inside-work-tree
```

Resultados: **12/12** autopruebas (`PASS`; no se suman a los 20 casos), comparación exacta del informe (`PASS`), SHA-256 `4adbd4045bf44640ae8864ea2d6a917319c434c1d2aa0512c94e70ef7496e15f` (`PASS`) y Git sin metadatos (salida `128`). Se releyeron los tres reportes funcionales con el gate del proyecto y se contrastó el negativo C4; se validaron el YAML y los ocho bloques Bash. **No ejecutado en esta reconciliación:** suites que regeneran reportes, nuevas cargas o CI remoto.

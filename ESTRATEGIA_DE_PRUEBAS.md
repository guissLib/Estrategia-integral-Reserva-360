# Estrategia de pruebas de Reserva360

## 1. Sistema y alcance

**Objetivo (§5.1 del enunciado):** detectar reservas inconsistentes, cambios incompatibles entre servicios y degradación del flujo antes de aceptar una entrega. Este documento define los criterios; la [matriz](qa-deliverables/00-intake/traceability-matrix.md) y el [informe de ejecución](qa-deliverables/FINAL-REPORT.md) distinguen lo implementado de lo que se ha comprobado localmente o en CI.

Reserva360 permite consultar habitaciones, reservar una disponible y ver las reservas registradas. El navegador accede al frontend y al Gateway (`localhost:3000`). El Gateway dirige las consultas de habitaciones a Inventory API (`4001`) y las solicitudes de reserva a Booking API (`4002`). Booking valida los datos, consulta la disponibilidad y pide a Inventory que reserve la habitación. Solo después de que Inventory confirme, Booking registra la reserva como `CONFIRMED`.

**En alcance:** consulta de disponibilidad, creación y listado de reservas, manejo de errores entre servicios, flujo desde el navegador y rendimiento de consultas y reservas en laboratorio. **Fuera de alcance:** desarrollo de nuevas funciones, persistencia tras reinicios, despliegue y certificación de capacidad en producción.

El [inventario de servicios](qa-deliverables/00-intake/assignment-analysis.md) identifica las rutas, respuestas y efectos reales. La [matriz de trazabilidad](qa-deliverables/00-intake/traceability-matrix.md) relaciona cada requisito con sus riesgos, casos, evidencia esperada y criterio de aceptación.

## 2. Riesgos priorizados

La probabilidad es una estimación cualitativa de laboratorio; no hay historial de incidentes para calcular frecuencias. Se probarán primero los riesgos de prioridad **alta**: pueden comprometer una reserva, romper la comunicación o impedir operar con la carga de referencia. La prioridad **media** corresponde aquí a errores de presentación o validación que Booking aún puede contener.

| Riesgo | Probabilidad | Impacto | Prioridad | Mitigación y verificación |
|---|---|---|---|---|
| R1. Booking confirma una habitación no disponible o inexistente. | Media | Alto | Alta | Comparar el estado final de ambos servicios y comprobar que un rechazo no crea una reserva (I1–I3). |
| R2. Booking confirma una reserva sin poder consultar Inventory. | Media | Alto | Alta | Detener solo Inventory antes de la consulta; verificar rechazo, ausencia de reserva y recuperación (I5). |
| R3. Un cambio de ruta, campo o código HTTP rompe la comunicación entre servicios. | Media | Alto | Alta | Verificar contra Inventory real las cinco interacciones que espera Booking (C1–C5). |
| R4. La interfaz permite enviar datos inválidos o muestra disponibilidad desactualizada. | Media | Medio | Media | Comprobar la validación del formulario, el selector y el listado tras reservar (U1–U5); verificar también el rechazo en la API (I4). |
| R5. La carga eleva la latencia o provoca fallos en consultas y reservas. | Media | Alto | Alta | Medir errores y latencia por operación con k6 y contrastarlos con los umbrales de la sección 6 (P1–P4). |
| R6. Dos clientes intentan reservar la misma habitación al mismo tiempo y ambos reciben confirmación. | Media | Alto | Alta | Inventory debe comprobar y cambiar la disponibilidad en una sola operación. Verificar con dos solicitudes simultáneas que solo una genera una reserva (I6). |

## 3. Niveles de prueba y herramientas

Se priorizan las API para localizar el fallo: **integración** verifica colaboración y efectos; **contrato**, compatibilidad de cada intercambio; **UI**, lo observable por el huésped. k6 mide el flujo por HTTP, no el renderizado del navegador. La resiliencia se comprueba en I5. Las pruebas unitarias y una auditoría de seguridad independiente no son entregables obligatorios del enunciado; no se añaden suites ni gates para ellas.

**Integración — `node:test` y `fetch`.** Se probará Booking por HTTP junto con Inventory para detectar errores de coordinación que no aparecen al probar cada servicio por separado. Ambas herramientas están incluidas en Node.js 20. Se comprobará en `GET /bookings` que ninguna solicitud rechazada genere una reserva.

1. **I1 — Reserva exitosa de habitación disponible:** reservar `R101`.
   - **Resultado esperado:** `POST /bookings` responde `201` con `data.id` y `data.status: "CONFIRMED"`; `GET /bookings` contiene exactamente una reserva nueva con ese ID, huésped, habitación y noches. Inventory pasa de `available: true` a `false`.
   - **Técnicas:** prueba positiva, aserciones de API, verificación de transición de estado y consistencia entre servicios.
2. **I2 — Rechazo de habitación no disponible:** solicitar `R103`.
   - **Resultado esperado:** Inventory informa `200` con `available: false`; Booking rechaza con `409 ROOM_UNAVAILABLE` sin solicitar la retención. `R103` sigue no disponible y el listado de reservas no cambia.
   - **Técnicas:** partición de equivalencia (habitación existente pero ocupada) y comprobación de la decisión de Booking. Para observar las llamadas, se puede registrar el tráfico hacia Inventory real sin sustituir sus respuestas.
3. **I3 — Manejo de habitación inexistente:** solicitar `R999`.
   - **Resultado esperado:** Inventory devuelve `404 ROOM_NOT_FOUND` al consultar la disponibilidad. Booking conserva el código HTTP y el cuerpo de error (`error.code` y `error.message`); no crea una reserva.
   - **Técnicas:** prueba negativa, partición de equivalencia (identificador inexistente), aserciones de contrato de error y validación de integridad de datos.
4. **I4 — Rechazo de datos inválidos sin consultar Inventory:** enviar `nights: 0`.
   - **Resultado esperado:** `400 VALIDATION_ERROR`, listado sin cambios y cero solicitudes al servidor contador configurado como `INVENTORY_URL`.
   - **Técnicas:** valor límite inválido (`0`, inmediatamente inferior a `1`; el intervalo válido es de 1 a 30 noches enteras) y observación de interacciones. Solo este caso sustituye Inventory por un contador para demostrar la ausencia de llamadas.
5. **I5 — Manejo de indisponibilidad de Inventory API:** detener Inventory antes de enviar una solicitud válida.
   - **Resultado esperado:** Booking sigue accesible y devuelve su propio `503 INVENTORY_SERVICE_UNAVAILABLE`; su listado permanece sin cambios. Al restablecer Inventory, una **nueva** solicitud válida puede confirmarse. Esto no demuestra recuperación de una caída posterior a la retención.
   - **Técnicas:** inyección de un fallo de conexión antes de consultar disponibilidad; comparación del listado antes y después y comprobación funcional de recuperación.
6. **I6 — Prevención de doble reserva simultánea:** con `R101` disponible, enviar dos `POST /bookings` válidos para esa habitación, con clientes distintos y sin esperar una respuesta antes de enviar la otra solicitud.
   - **Resultado esperado:** en cualquier orden, una solicitud responde `201` y la otra `409 ROOM_UNAVAILABLE`; en `GET /bookings` hay una sola `R101` confirmada, con el ID y el huésped del `201`. Inventory informa `available: false`.
   - **Técnicas:** concurrencia con dos clientes y verificación de una invariante: como máximo una confirmación por habitación. Este caso adicional solicitado cubre R6; el mínimo académico sigue siendo cinco.

**Contrato — Pact.** Booking es el consumidor e Inventory el proveedor. Pact permitirá registrar las solicitudes que emite Booking y verificar esas mismas interacciones contra Inventory. Cada contrato fijará método, ruta, `:id`, ausencia de cuerpo en la solicitud, código HTTP y campos obligatorios con sus tipos.

El consumidor usará Booking real con `INVENTORY_URL` apuntando a un servidor de pruebas. Para los contratos de escritura (C3–C5), ese servidor responderá `available: true` al GET previo y reenviará a Pact el POST que se quiere verificar. Así se comprueba la solicitud que realmente emite Booking sin inventar una transición de «existente» a «inexistente» para `R999`. Después, Pact reproducirá cada intercambio contra Inventory real con la semilla inicial: `R101` libre, `R103` ocupada y `R999` inexistente. C5 verifica el error del **proveedor al escribir**, distinto del error de lectura de C2; el `503` de I5 lo genera Booking y no pertenece a este contrato.

1. **C1 — Consulta exitosa de disponibilidad.** `GET /rooms/R101/availability` → `200`.
   - **Resultado esperado:** la respuesta contiene `roomId: "R101"`, `available: true` y `checkedAt` con formato de fecha y hora ISO.
   - **Técnicas:** prueba de contrato positiva, validación de esquema, comprobación de tipos y aserciones de método, ruta y código HTTP.
2. **C2 — Consulta de habitación inexistente.** `GET /rooms/R999/availability` → `404`.
   - **Resultado esperado:** la respuesta conserva `error.code: "ROOM_NOT_FOUND"` y `error.message` como texto no vacío.
   - **Técnicas:** contrato negativo con estado de proveedor «habitación inexistente»; verificar código, estructura y tipos sin fijar el texto exacto del mensaje.
3. **C3 — Conflicto al reservar habitación no disponible.** `POST /rooms/R103/reserve` → `409`.
   - **Resultado esperado:** la respuesta contiene `error.code: "ROOM_UNAVAILABLE"` y `error.message` como texto no vacío, sin cambiar el contrato definido.
   - **Técnicas:** prueba de contrato negativa, prueba basada en estados (habitación no disponible), validación de código HTTP y esquema de error.
4. **C4 — Reserva exitosa de habitación en Inventory.** `POST /rooms/R101/reserve` → `200`.
   - **Resultado esperado:** la respuesta contiene `roomId: "R101"`, `reserved: true` y `status: "HELD"`.
   - **Técnicas:** prueba de contrato positiva, validación de esquema y tipos, aserciones de campos obligatorios y verificación del proveedor con Pact.
5. **C5 — Estructura estable de error al reservar habitación inexistente.** `POST /rooms/R999/reserve` → `404`.
   - **Resultado esperado:** la operación conserva `error.code: "ROOM_NOT_FOUND"` y `error.message` como texto no vacío.
   - **Técnicas:** prueba de contrato negativa, partición de equivalencia, validación de esquema de error y comprobación de compatibilidad consumidor-proveedor.

**Interfaz de usuario — Playwright con Chromium.** Se usará un navegador real porque una respuesta correcta de la API no garantiza que el formulario o el listado se actualicen. Se localizarán controles por etiqueta o rol y se esperarán estados visibles, sin pausas fijas.

1. **U1 — Carga de habitaciones disponibles.** Abrir la página de Reserva360.
   - **Resultado esperado:** la pantalla carga correctamente y muestra `R101` y `R102` como disponibles.
   - **Técnicas:** prueba funcional positiva, prueba de humo UI, aserciones de contenido visible y localizadores por rol o texto estable.
2. **U2 — Restricción de habitación no disponible.** Consultar el listado y el selector de habitaciones.
   - **Resultado esperado:** `R103` aparece como no disponible y no figura entre las opciones seleccionables.
   - **Técnicas:** partición de equivalencia (disponible/no disponible), prueba de reglas de negocio, aserciones de estado visible y selección negativa.
3. **U3 — Confirmación de reserva válida.** Completar el formulario con un nombre válido, `R101` y dos noches y pulsar «Confirmar reserva».
   - **Resultado esperado:** el mensaje de estado muestra «Reserva … confirmada correctamente», con el ID devuelto para esta solicitud. No se presupone que el ID sea siempre `B0001`.
   - **Técnicas:** prueba end-to-end positiva, prueba de flujo crítico, aserciones de resultado y prueba de integración UI-API.
4. **U4 — Validación de formulario incompleto.** Seleccionar `R101`, conservar dos noches, dejar vacío únicamente «Nombre del huésped» e intentar confirmar.
   - **Resultado esperado:** el nombre queda inválido (`validity.valueMissing`), con `validationMessage` no vacío; no sale ningún `POST /api/bookings/bookings` ni aparece una confirmación. El texto exacto depende del idioma de Chromium.
   - **Técnicas:** prueba negativa, partición de equivalencia (campo vacío), validación de restricciones HTML y verificación de ausencia de solicitud.
5. **U5 — Actualización de disponibilidad y listado tras reservar.** Confirmar una reserva válida.
   - **Resultado esperado:** la tarjeta de `R101` permanece visible con «No disponible», su opción desaparece del selector y el listado muestra el **mismo ID** de la confirmación, `R101` y `CONFIRMED`.
   - **Técnicas:** prueba end-to-end, prueba de transición de estado, aserciones de consistencia UI-API y regresión funcional.

**Rendimiento — k6.** Cada iteración consultará una habitación por `GET /api/inventory/rooms/:id/availability` y reservará esa habitación mediante `POST /api/bookings/bookings`, con un ID libre distinto por iteración. El GET individual evita medir la descarga de todo el inventario sintético. Se etiquetarán las peticiones como `consulta` y `reserva`; la duración del POST incluye las dos llamadas internas de Booking. Ritmo previsto: como máximo una iteración por VU cada dos segundos. Sin datos de tráfico real, 20 VU representan la referencia del enunciado y 40 VU el doble, no una estimación de capacidad productiva.

- **P1. Smoke:** 1 VU durante 1 minuto para comprobar que consultas y reservas funcionan.
  - **Resultado esperado:** los endpoints responden correctamente, los `checks` pasan al 100 %, `http_req_failed < 1 %`, p95 de GET menor a `800 ms` y p95 de reserva menor a `1500 ms`.
  - **Técnicas:** prueba de humo, prueba de rendimiento base, checks funcionales y validación de thresholds.
- **P2. Load:** subir gradualmente hasta 20 VU y mantenerlos, con 5 minutos en total, para evaluar la carga de referencia.
  - **Resultado esperado:** `http_req_failed < 1 %`, p95 de GET menor a `800 ms`, p95 de reserva menor a `1500 ms` y `checks` al 100 %. Se informará cuántas consultas y reservas sustentan cada percentil.
  - **Técnicas:** prueba de carga, incremento gradual de usuarios virtuales, medición de percentiles y análisis de estabilidad.
- **P3. Stress:** aumentar por escalones hasta 40 VU en 8 minutos para identificar cuándo se degradan los tiempos o aparecen errores.
  - **Resultado esperado:** informar por escalón los VU, el p95, la tasa de error y las operaciones por segundo. Señalar el primer escalón que incumple la referencia de Load o indicar «no se observó degradación hasta 40 VU». No extrapolar un límite no medido.
  - **Técnicas:** prueba de estrés, escalamiento progresivo de carga, análisis de punto de quiebre y monitoreo de métricas.
- **P4. Spike:** pasar de 1 a 40 VU y volver a 1 en 3 minutos para observar la recuperación tras el pico.
  - **Resultado esperado:** comparar volumen, errores y p95 por operación en tres fases de un minuto (antes, durante y después del pico). Informar si en el último minuto vuelven las reservas `201` y se recuperan los objetivos de latencia y error; si no ocurre, registrar recuperación no observada.
  - **Técnicas:** prueba de picos, variación abrupta de VU, análisis de recuperación y comparación de métricas antes y después del pico.
- **P5. [Endurance de laboratorio](performance/casos/endurance.js), adicional a P1–P4:** mantener 4 VU durante 15 minutos. Comparar tres tramos de 5 minutos con la misma carga para detectar degradación tardía.
  - **Resultado esperado:** checks al 100 %, error HTTP < 1 %, p95 de consulta < 800 ms y p95 de reserva < 1500 ms en el perfil completo **y ambos límites de latencia en el último tramo**. Las confirmaciones coinciden con el estado final de Booking e Inventory.
  - **Técnicas:** carga sostenida, comparación temporal por operación y reconciliación de datos. Se ejecuta bajo demanda; no sustituye Stress ni Spike ni añade un bloqueo a los PR.

## 4. Ambientes, configuración y datos

- **Local y CI:** Node.js ≥20 y `npm ci`; CI usa Node 24. `npm start` mantiene los puertos 3000/4001/4002. Para las suites, el [soporte de pruebas](tests/support/services.cjs) crea procesos de los mismos servicios en puertos efímeros de loopback y conecta `INVENTORY_URL` y `BOOKING_URL`. `package-lock.json` fija Pact y Playwright; consultar el [README](README.md) para instalar Chromium y k6.
- **Datos funcionales:** `R101` y `R102` disponibles, `R103` no disponible, `R999` inexistente y listado de reservas vacío. Solicitud válida de referencia: `customerName: "Ana Pérez"`, `roomId: "R101"`, `nights: 2`.
- **Aislamiento:** cada caso funcional parte de Inventory y Booking nuevos; un contexto de navegador nuevo por sí solo no limpia las API. Cada interacción Pact parte de su estado declarado. No se compartirán procesos mutables entre casos paralelos. Solo las dos solicitudes de I6 comparten intencionadamente la habitación. En I5 se mantendrá Booking vivo para observar su listado antes y después de restaurar Inventory.
- **Datos de rendimiento:** la aplicación normal mantiene sus tres habitaciones y solo dos libres. La [instancia de laboratorio](performance/soporte/inventory.cjs) usa los mismos manejadores con 10 000 habitaciones sintéticas libres, sin endpoint de reinicio. Con el ritmo propuesto, incluso 40 VU durante 8 minutos inician como máximo 9 640 iteraciones contando una inicial por VU; Endurance necesita como máximo 1 804. Cada perfil arranca con la misma semilla y Booking vacío; el índice global de iteración determina un ID sin reutilizarlo. No se reinician procesos dentro de la medición. La semilla ampliada influye en el coste de búsqueda; su tamaño acompaña las métricas.
- **Si falta la semilla:** la base permite verificar dos reservas, no medir un p95 representativo de reservas bajo carga sostenida. Si se agotan los datos o llega un `409` por reutilización, invalidar la medición, corregir la preparación y repetir; no contabilizar el conflicto como éxito ni diagnosticar saturación a partir de él.

## 5. Criterios de ejecución

| Criterio | Condición verificable |
|---|---|
| Entrada | Herramientas y servicios del nivel listos; comprobar `/health` de las API utilizadas y `/api/health` cuando interviene el Gateway. Leer inventario y reservas para validar el estado inicial: un health `200` por sí solo no demuestra que los servicios colaboren. Para k6, comprobar la semilla antes de iniciar el reloj. |
| Suspensión | Detener la ejecución afectada si un servicio requerido no arranca, falla el generador de carga o no se puede garantizar el estado inicial. La caída inducida en I5 es parte de la prueba, no una causa de suspensión. |
| Reanudación | Corregir la causa, reiniciar los servicios afectados, verificar salud y semilla, y repetir desde el inicio la ejecución invalidada. |
| Salida del ciclo de pruebas | Pasan los 16 casos de integración, contrato y UI; se ejecutan los cuatro escenarios k6 y se conservan resultados. Smoke y Load cumplen los umbrales; Stress y Spike documentan qué ocurrió. No se cerrará como aprobado un requisito obligatorio con resultado fallido, no ejecutado o bloqueado. |

## 6. Quality Gates y métricas

- **Regresión en CI (§5.6):** se exige que la aplicación arranque y que pasen **6/6 casos de integración, 5/5 interacciones de contrato verificadas en ambas partes, 5/5 casos de UI y todos los perfiles de rendimiento obligatorios para el evento** (ver sección 7). Un caso omitido no cuenta como aprobado. Tras corregir un defecto, repetir su caso y la regresión del PR.
- **Umbrales de Smoke y Load:** `http_req_failed < 1 %`, p95 de `http_req_duration` para `consulta` **< 800 ms** y para `reserva` **< 1500 ms**. Además, `checks` al **100 %** sobre GET `200` con `available: true` y POST `201` con `data.id`, la habitación solicitada y `CONFIRMED`. Configurar el umbral sobre `checks`: registrar un check fallido no hace fallar k6 por sí solo. Ambas operaciones deben tener muestras. Estos límites proceden del laboratorio; el percentil de Smoke sirve como control inicial, no como estimación de capacidad.
- **Evidencia y métricas:** publicar reportes también al fallar, identificando revisión de código, requisito, caso y resultado (`PASS`, `FAIL`, `NOT RUN` o `BLOCKED`). Medir cobertura de diseño por riesgos/requisitos con caso asignado, cobertura ejecutada por riesgos/requisitos con evidencia y tasa de aprobación por suite. Registrar defectos detectados después de un gate aprobado si los hubiera; sin historial no se informará una tasa de defectos escapados.
- **Severidad:** una doble confirmación, una reserva confirmada sin respaldo o la indisponibilidad del flujo principal es crítica; una incompatibilidad de contrato o una inconsistencia funcional que impide completar un caso es alta; un defecto de presentación sin efecto en el resultado es menor. La severidad sirve para priorizar la corrección, no para dispensar un gate fallido.
- **Informe k6:** conservar `http_reqs`, `http_req_failed`, `http_req_duration` y `checks`, con tamaño de muestra por operación, perfil de VU, tamaño de semilla y características del ejecutor. Distinguir rechazo funcional, agotamiento de datos, limitación del generador y posible saturación del servicio. Relacionar cada recomendación con una medición; si los datos no aíslan el cuello de botella, indicarlo como hipótesis.

## 7. Pipeline de integración continua

El pipeline [Reserva360 QA](.github/workflows/qa.yml) usa GitHub Actions para comprobar si un cambio rompe el flujo de reservas o incumple los objetivos de rendimiento. Verifica la aplicación y publica evidencia; **no la despliega**.

**Cuándo se ejecuta y qué comprueba:**
- **Pull request hacia `main`:** valida que Inventory, Booking y Gateway arranquen y que los datos se puedan leer a través del Gateway. También ejecuta las pruebas de integración, contrato con Pact, interfaz con Playwright y rendimiento Smoke con k6.
- **Push a `main` (incluida una fusión):** repite los controles anteriores y añade Load para comprobar si las consultas y reservas cumplen los umbrales de la sección 6 con la carga de referencia.
- **Ejecución manual:** permite elegir un solo diagnóstico: Endurance, Stress, Spike o `contract-incompatible`. Este último introduce una expectativa incompatible en una copia del contrato para demostrar que Pact la rechaza; en esa demostración se espera un fallo.

**Cómo se obtiene el resultado:** cada suite corre en una máquina Ubuntu independiente. Descarga el código, configura Node.js 24 e instala las dependencias con `npm ci`; solo las suites que lo necesitan instalan Chromium o k6. Las suites pueden correr en paralelo y un fallo no cancela las demás. En los eventos automáticos, el control **Gate de regresión** solo aprueba si todas las suites obligatorias terminan con éxito. Para impedir una fusión cuando falla, ese control debe estar marcado como obligatorio en la protección de `main`.

### 7.1 Artefactos del pipeline y para qué sirven

En **Actions → Reserva360 QA → ejecución → Artifacts**, el workflow está configurado para subir un ZIP por suite: `qa-<suite>-<run_id>-<intento>`. El nombre identifica la prueba, la ejecución y el reintento. El ZIP contiene los archivos de `reports/` generados en ese intento y se conserva **14 días**. Si la suite falla, se sube la evidencia disponible; si no llegó a ejecutarse, puede haber registros de instalación, pero no resultados de pruebas.

- **Contexto de cualquier suite (`ci/`):** `contexto.txt` identifica el commit, el evento y el entorno; `pasos.txt` indica qué pasos pasaron, fallaron o se omitieron. `npm-ci.log` y `suite.log` permiten distinguir un fallo de instalación de un fallo de prueba.
- **Validación (`validation/startup.json`):** indica si los servicios arrancaron y si el Gateway pudo leer las habitaciones y el listado inicial de reservas. Si falla, incluye el error.
- **Integración (`integration/`):** `results.xml` contiene el resultado JUnit de cada caso I1–I6; `gate.json` indica si la suite cumplió el criterio de aprobación. Sirven para localizar el caso fallido o detectar uno omitido.
- **Contrato (`contract/`):** `pacts/Booking-Inventory.json` define lo que Booking espera de Inventory. `consumer.json` y `provider.json` permiten contrastar las interacciones del consumidor con la respuesta del proveedor; `results.xml` y `gate.json` resumen el resultado. En la prueba manual `contract-incompatible`, `incompatible/` guarda la copia modificada y el motivo del rechazo: C4 esperaba `ALLOCATED` y recibió `HELD`.
- **Interfaz (`ui/`):** `html/index.html` permite revisar visualmente los casos U1–U5; `results.json` y `gate.json` registran los resultados y la decisión automática. En `artifacts/` quedan las trazas de Playwright para reconstruir los pasos en Chromium y las capturas de pantalla cuando falla una prueba.
- **Rendimiento (`performance/<perfil>/<fecha>/`):** abrir primero `result.json` para ver el estado y los motivos. `k6.log` y `k6-summary.json` muestran qué umbrales se cumplieron; `points.ndjson.gz` conserva las muestras originales para recalcular el p95, la tasa de error y las operaciones por segundo de cada fase.

**Artefacto adicional en caso de fallo:** `qa-logs-nativos-<run_id>-<intento>` reúne los registros que GitHub Actions permite recuperar de los trabajos fallidos. Sirve para diagnosticar errores del entorno, como no poder configurar Node o instalar k6, incluso cuando la suite no alcanzó a generar su propio reporte. La [guía del pipeline](qa-deliverables/06-cicd/README.md) detalla cómo consultar estos registros.

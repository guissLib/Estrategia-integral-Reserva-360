# CI de Reserva360 · §5.6

El [workflow](../../.github/workflows/qa.yml) convierte los criterios de la [estrategia, §6](../../ESTRATEGIA_DE_PRUEBAS.md) en un check estable: **Gate de regresión**. No requiere secretos de repositorio, variables configurables, entornos externos ni despliegue.

## Cuándo se ejecuta y qué bloquea

- **PR con destino `main`:** deben pasar validación, integración, contrato, UI y Smoke.
- **Push a `main` (incluye merge):** deben pasar los cinco anteriores **y Load**. El resultado señala un cambio no apto; no revierte un push ya realizado.
- **Run workflow (manual):** elige `endurance`, `stress`, `spike` o `contract-incompatible`. Endurance verifica los umbrales durante 15 minutos. Los diagnósticos no sustituyen los checks del PR ni bloquean otros eventos.

```mermaid
flowchart TD
  PR[PR a main] --> R[Validación · Integración · Contrato · UI · Smoke]
  PUSH[Push a main] --> R
  PUSH --> L[Load]
  R --> G[Gate de regresión: todos los jobs exigidos en verde]
  L --> G
  M[Manual] --> D[Endurance, Stress, Spike o contrato incompatible]
  R & L & D --> A[Artefacto independiente por VM, también ante fallo]
```

Cada elemento de la matriz corre en su propia VM Ubuntu 24.04. Un fallo de validación **no omite** las demás suites; `fail-fast: false` evita cancelarlas. Dentro de cada VM, los pasos sí son secuenciales: checkout → Node 24 → `npm ci` → herramientas del nivel → suite → artefacto. Los servicios arrancan en loopback con datos nuevos; no hay un servidor previamente desplegado. Se cachean las descargas de npm, no `node_modules`, servicios ni resultados previos.

## Criterios de aprobación

- **Validación:** `npm run validate` arranca Inventory, Booking y Gateway, comprueba los datos iniciales leyendo inventario y reservas por el Gateway y ejecuta las pruebas del verificador de casos. No se inventa una compilación: esta aplicación Node/Express no tiene un `build`.
- **Integración:** `npm run test:integration` exige I1–I6, una vez cada uno, sin omitir ninguno (**6/6**).
- **Contrato:** `npm run test:contract` exige C1–C5 en Booking y las mismas cinco interacciones verificadas por Pact contra Inventory (**5/5 en ambas partes**). Generar el pacto no basta.
- **UI:** Chromium y sus dependencias se instalan con el CLI del lockfile. `npm run test:ui` exige U1–U5 realmente ejecutados (**5/5**).
- **Rendimiento:** `npm run perf -- <perfil>` prepara una instancia exclusiva para el perfil. Smoke y Load requieren muestras de ambas operaciones, `checks` al **100 %**, `http_req_failed < 1 %`, p95 de consulta **< 800 ms** y de reserva **< 1500 ms**. Stress y Spike describen degradación y recuperación; un fallo del ejecutor no se disimula. La [acción oficial de Grafana](https://github.com/grafana/setup-k6-action/blob/c47136d33d365efbeb9ae7266908b5dcf98cdece/action.yaml) recibe `k6-version: 2.4.0`; el job comprueba la versión instalada antes de medir.

Los scripts del [paquete](../../package.json) devuelven un código distinto de cero ante fallo. La captura con `tee` usa `pipefail`; un log escrito no equivale a una suite aprobada. Para impedir efectivamente un *merge*, el repositorio de destino debe exigir **Gate de regresión** en las reglas de protección de `main`. El YAML por sí solo no configura esas reglas.

## Cómo consultar la evidencia

En **Actions → Reserva360 QA → ejecución → Artifacts**, descargar `qa-<suite>-<run_id>-<intento>`. Se conserva **14 días**. En cada VM se aparta la carpeta `reports/` recibida del checkout para no atribuir resultados anteriores al intento actual. La raíz del ZIP corresponde a `reports/`:

- `ci/contexto.txt`: revisión probada, evento, run, intento y recursos del runner. `ci/pasos.txt`: resultados de preparación y ejecución. `skipped` por una instalación fallida significa **no ejecutado**, no aprobado.
- `ci/npm-ci.log`, `ci/chromium.log`, `ci/k6-version.log` y `ci/suite.log`: salida de los pasos que llegaron a ejecutarse, aunque terminasen con error.
- `validation/startup.json`, `integration/{results.xml,gate.json}`, `contract/{consumer.json,provider.json,pacts/,results.xml,gate.json}` y `ui/{results.json,gate.json,html/,artifacts/}`: salida del nivel correspondiente. `performance/<perfil>/<fecha>/` contiene el informe, las muestras y el log de k6. Un fallo temprano puede producir solo el diagnóstico de preparación.
- Tras un fallo, un job separado, sin checkout y con solo `actions: read`, solicita los logs de las VM fallidas. El artefacto `qa-logs-nativos-<run_id>-<intento>` complementa los anteriores con la salida de acciones como `setup-node` y `setup-k6`, que no se puede redirigir con `tee`. Si la API no entrega un log, se indica el error; se puede consultar el job directamente en Actions. Una caída de GitHub o la pérdida de la VM puede impedir la subida.

**Configuración requerida:** secretos: ninguno; variables de repositorio: ninguna. El token temporal que GitHub emite para el run solo necesita `contents: read` para checkout y `actions: read` en el job de diagnóstico. El gate agregado no pide permisos. No hay publicación a un registro, Pact Broker o Grafana Cloud.

## Demostración al disponer de un repositorio remoto

1. Abrir un PR a `main` y conservar el enlace real del run, el SHA y los artefactos; comprobar los 16 casos funcionales y Smoke. En el push a `main`, comprobar además Load.
2. Desde **Run workflow**, elegir **`contract-incompatible`**. La VM verifica el contrato base, copia el pacto y cambia solo la expectativa de C4 (`ALLOCATED` en lugar de `HELD`). El verificador ejecuta Inventory real. Aceptar como demostración de rechazo **solo** `contract/incompatible/gate.json` con `FAIL` por C4, `$.status`, esperado `ALLOCATED`, real `HELD`, con las otras cuatro interacciones correctas. Un fallo de instalación no demuestra incompatibilidad. El job devuelve error deliberadamente ante el rechazo verificado; no hay que modificar `main`.
3. Guardar los enlaces y descargar la evidencia antes de que expire. La ejecución manual de demostración **no es** un CI remoto ya observado.

## Verificación realizada

- El 9 de diciembre de 2026 (UTC), en macOS arm64 con Node `v24.18.0`, npm `11.16.0` y k6 `v2.4.0`: `actionlint .github/workflows/qa.yml` sin diagnósticos con actionlint 1.7.12 (checksum verificado). YAML leído y los ocho bloques `run` analizados con `bash -n`.
- Se evaluó la expresión de la matriz del YAML con `@actions/expressions` 0.3.15 para PR, push y las tres opciones manuales: **5/5 combinaciones** dieron exactamente las suites previstas. Se ejecutó el script del gate agregado con cuatro estados: aceptó `success` y rechazó `failure`, `cancelled` y `skipped`.
- Se contrastaron comandos, puntos de entrada, perfiles y lockfile v3, incluido el paquete nativo de Pact para Linux x64/glibc. El [binario Linux de k6 v2.4.0](https://github.com/grafana/k6/releases/tag/v2.4.0) respondió HTTP 200 al solicitar sus cabeceras.
- En una copia temporal limpia: `npm ci --no-fund --no-audit`, `npm run validate` e `npm run test:integration` terminaron con código 0. Se verificaron las lecturas iniciales, **3/3** pruebas del gate e **I1–I6, 6/6** sin omisiones.
- **GitHub Actions: NOT RUN.** No hay remoto; no se publicó el proyecto ni se dispararon eventos. No se observó una VM Ubuntu, un gate remoto verde/rojo, una descarga de artefactos ni protección de rama en vigor. Los resultados locales de las suites se documentan en sus respectivos entregables: no se presentan como ejecuciones de Actions. En esta validación de CI no se repitieron Pact, Chromium ni las cargas k6.

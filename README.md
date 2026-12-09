# Reserva360 – Proyecto final de QA

Aplicación académica de reservas con dos servicios REST. La [estrategia](ESTRATEGIA_DE_PRUEBAS.md) define los 20 casos de la entrega inicial y la prueba adicional de Endurance; la [matriz de trazabilidad](qa-deliverables/00-intake/traceability-matrix.md) los vincula con pruebas y evidencias.

## Arquitectura
- Frontend + Gateway: `http://localhost:3000`
- Inventory API: `http://localhost:4001`
- Booking API: `http://localhost:4002`
- Booking API consume Inventory API para comprobar y reservar la habitación.
- Gateway enruta las llamadas del navegador a los dos servicios.

## Requisitos
- Node.js 20 o superior y npm (CI usa Node 24).
- Para UI: el Chromium de la versión de Playwright fijada en el lockfile. Para rendimiento: el ejecutable `k6` en el `PATH` (versión del laboratorio: 2.4.0).

## Ejecución
```bash
npm ci
npm start
```
Abrir http://localhost:3000

El comando inicia los tres procesos. Detener con Ctrl+C.

## Endpoints

### Inventory API (puerto 4001)
| Método | Endpoint | Comportamiento |
|---|---|---|
| GET | `/health` | Estado del servicio |
| GET | `/rooms` | Lista habitaciones |
| GET | `/rooms/:id` | Detalle; 404 si no existe |
| GET | `/rooms/:id/availability` | Disponibilidad |
| POST | `/rooms/:id/reserve` | Marca habitación como no disponible; 409 si ya no está disponible |

### Booking API (puerto 4002)
| Método | Endpoint | Comportamiento |
|---|---|---|
| GET | `/health` | Estado del servicio |
| GET | `/bookings` | Lista reservas |
| POST | `/bookings` | Valida datos, consulta Inventory y solicita reservar |

Ejemplo de creación:
```json
{
  "customerName": "Ana Pérez",
  "roomId": "R101",
  "nights": 2
}
```
Respuesta exitosa: HTTP 201 con `data` y una reserva `CONFIRMED`.
Errores esperados: HTTP 400 `VALIDATION_ERROR`; HTTP 404 `ROOM_NOT_FOUND`; HTTP 409 `ROOM_UNAVAILABLE`; HTTP 503 `INVENTORY_SERVICE_UNAVAILABLE`.

### Gateway (puerto 3000)
- `GET /api/inventory/rooms`
- `GET /api/inventory/rooms/:id`
- `GET /api/inventory/rooms/:id/availability`
- `POST /api/inventory/rooms/:id/reserve`
- `GET /api/bookings/bookings`
- `POST /api/bookings/bookings`
- `GET /api/health`

## Datos iniciales
- R101 – Suite Andina – disponible
- R102 – Habitación Ejecutiva – disponible
- R103 – Habitación Familiar – no disponible

Los datos son en memoria y se reinician al reiniciar los procesos. La aplicación es una base de laboratorio, no un sistema productivo.

## Reproducir la verificación

Desde la raíz, después de `npm ci`:

```bash
npx playwright install chromium
npm run validate
npm test
```

En Linux, `npx playwright install --with-deps chromium` instala también las bibliotecas del navegador. `npm test` ejecuta, en orden, `npm run test:integration`, `npm run test:contract` y `npm run test:ui`. Cada comando se puede ejecutar por separado. **No hace falta ejecutar `npm start`** para probar: las suites levantan sus propios procesos en puertos locales asignados por el sistema. I5 interrumpe únicamente su Inventory de prueba.

Para rendimiento, instalar [Grafana k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) y ejecutar los perfiles **uno tras otro**:

```bash
npm run perf -- smoke
npm run perf -- load
npm run perf -- stress
npm run perf -- spike
npm run perf -- endurance
```

Los archivos de [Smoke](performance/casos/smoke.js), [Load](performance/casos/load.js) y [Endurance](performance/casos/endurance.js) muestran la carga y los umbrales de cada prueba. Todos usan una instancia propia con 10 000 habitaciones sintéticas. Endurance mantiene 4 usuarios durante 15 minutos y comprueba también el p95 de los últimos 5. Stress y Spike siguen disponibles como diagnósticos.

## Evidencias y pipeline

- `reports/validation/`, `reports/integration/`, `reports/contract/`, `reports/ui/` y `reports/performance/`: resultados locales regenerables. Los comandos de pruebas devuelven un código distinto de cero ante un fallo o la omisión de un caso obligatorio.
- [Evidencia portable de esta entrega](qa-deliverables/evidence/README.md): resultados originales para consultar sin volver a ejecutar las pruebas.
- [Workflow de GitHub Actions](.github/workflows/qa.yml): revisión en PR a `main` y en cada integración en `main`. Smoke es obligatorio en ambos; Load también lo es en `main`. Endurance, Stress y Spike se solicitan manualmente. El workflow no despliega la aplicación.
- [Informe de la implementación](qa-deliverables/FINAL-REPORT.md): resultados observados, evidencia local y limitaciones. Para obtener una ejecución remota es necesario que el proyecto esté en GitHub con Actions habilitado.

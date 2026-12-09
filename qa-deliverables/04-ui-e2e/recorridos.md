# §5.4 · Pruebas de interfaz de Reserva360

**Resultado local con Page Object Model: U1–U5 PASS, 5/5 en 2,7 s**, sin omisiones ni reintentos, con dos workers de Chromium. `npm run test:ui` generó el [gate de esta ejecución](../../reports/ui/gate.json). El [registro original de la entrega](../evidence/local-gates.json) conserva el intento anterior a la refactorización; ambos son resultados locales, no de GitHub Actions.

Los cinco casos reciben una instancia de [ReservasPage](../../tests/ui/pages/ReservasPage.cjs) por prueba. El objeto concentra los selectores y las acciones de abrir la página, seleccionar una habitación y reservar. La [especificación](../../tests/ui/reservas.spec.cjs) conserva los datos, las aserciones y la evidencia; por ejemplo, U4 observa las solicitudes de red para demostrar que no se envió ningún POST.

## Qué comprueba cada recorrido

Cada caso corresponde al §5.4 del enunciado y al riesgo R4 de la [estrategia](../../ESTRATEGIA_DE_PRUEBAS.md); U5 también observa desde la interfaz la consistencia de la reserva (R1).

- **U1 · Carga inicial — PASS.** Se vio el encabezado «Habitaciones disponibles»; las tarjetas de R101 y R102 mostraron «Disponible» y sus opciones estaban habilitadas.
- **U2 · Exclusión de ocupadas — PASS.** La tarjeta de R103 mostró «No disponible». El selector contenía una opción válida (R101), pero ninguna con nombre o valor R103.
- **U3 · Confirmación — PASS.** Se preparó una reserva anterior de R102 a través del Gateway real para que un ID fijo no pudiera pasar por el recién emitido. Para Ana Pérez, R101 y dos noches, el `POST` de Chromium devolvió `201` con `B0002`; ese ID apareció en el mensaje y en el listado.
- **U4 · Validación nativa — PASS.** Con R101 seleccionada y dos noches, el único control inválido tras pulsar «Confirmar reserva» fue `customerName`. Chromium le dio foco, marcó `valueMissing` y `:user-invalid` y presentó `validationMessage` no vacío. No hubo confirmación ni ningún `POST` observado desde la página, y tras volver a leer el listado seguía vacío. No se exige un idioma concreto al navegador.
- **U5 · Estado después de reservar — PASS.** La respuesta `201` y la confirmación mostraron `B0001`; sin recargar la página, R101 pasó de «Disponible» a «No disponible», desapareció del selector y R102 siguió habilitada. El listado mostró `B0001 · Ana Pérez · R101 · 2 noches · CONFIRMED`. Los ID de U3 y U5 son observaciones, no constantes de prueba.

## Reproducir

Desde la raíz, con Node.js ≥20 y las dependencias del lockfile:

```bash
npm ci
npx playwright install chromium
npm run test:ui
npx playwright show-report reports/ui/html
```

En Linux CI puede utilizarse `npx playwright install --with-deps chromium`. Para diagnosticar solo U4 en un navegador visible, ejecutar `npx playwright test --grep 'U4 —' --headed`. Las ejecuciones filtradas reemplazan el reporte: repetir luego `npm run test:ui` para evaluar los cinco casos.

La [suite](../../tests/ui/reservas.spec.cjs) crea un Gateway, Booking e Inventory nuevos por caso con [startStack](../../tests/support/services.cjs); el fixture entrega la URL del Gateway tanto al contexto del navegador como al cliente de preparación. Los puertos son dinámicos y se cierran los procesos en `finally`. No iniciar `npm start`, no compartir instancias y no sustituir respuestas con mocks.

## Evidencia y gate

- [Reporte JSON](../../reports/ui/results.json): exigir exactamente U1–U5, una ejecución `passed` por ID en el proyecto `chromium`, sin errores, `skipped`, fallos inesperados ni resultados inestables. La ejecución local registró `expected: 5, skipped: 0, unexpected: 0, flaky: 0`.
- [Reporte HTML](../../reports/ui/html/index.html): contiene las acciones y aserciones de cada caso. U3 y U5 adjuntan `reserva-confirmada.json` (estado HTTP y datos devueltos); U4 adjunta `validacion-nativa.json` con los datos del navegador y `posts: []`.
- [Trazas](../../reports/ui/artifacts/): una `trace.zip` por caso, incluso si pasa; se puede abrir desde el HTML o con `npx playwright show-trace <ruta-al-zip>`. En caso de fallo también se conserva una captura. Los reportes se regeneran en cada ejecución.

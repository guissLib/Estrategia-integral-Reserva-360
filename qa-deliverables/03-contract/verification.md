# Evidencia local de verificación (§5.3)

**Gate normal: PASS.** El 9 de diciembre de 2026 a las 02:08 UTC, `npm run test:contract` terminó con código `0` en Node v24.18.0 / Pact JS 16.5.0. El [gate](../../reports/contract/gate.json) identificó C1, C2, C3, C4 y C5 tanto en el consumidor como en el proveedor. En [JUnit](../../reports/contract/results.xml) son 6 subtests aprobados y ninguno omitido: 5 de consumidor + 1 que ejecutó y validó los 5 intercambios del proveedor. No es una ejecución de GitHub Actions.

- [Traza del consumidor](../../reports/contract/consumer.json): la llamada dirigida a Pact llevó **0 bytes** de cuerpo en los cinco casos. C3 registró `GET fixture 200 → POST Pact 409`; C5, `GET fixture 200 → POST Pact 404`. C2 registró solo `GET Pact 404`.
- [Resultado nativo del proveedor y estados](../../reports/contract/provider.json): `5 OK`, `0 Error`; se comprobaron cinco semillas frescas. El [pacto generado](../../reports/contract/pacts/Booking-Inventory.json) tiene SHA-256 `8c54b24f01a91427b66a2123bc1dbc82d9e2ea6a7e58e1df4b26fcea84618f77`.
- Revisión local sin SHA Git disponible en la ejecución. SHA-256 de las implementaciones ejercitadas: `src/booking.js` = `23990e50480984fea7e54fa5376d56bb4e23df78aa4127ef43192ec33cf57bab`; `src/inventory.js` = `836a8bbfa183c5144fe6588bd1ad2c6b43018ede95aef7bf3c1513c05997305a`.

**Gate incompatible: FAIL esperado.** `node tests/contract/demo-incompatible.cjs` terminó con código `1`. Pact reprodujo la [copia incompatible](../../reports/contract/incompatible/Booking-Inventory.json) frente al mismo código de Inventory: C1/C2/C3/C5 `OK`; C4 `Error`. El [resultado nativo](../../reports/contract/incompatible/provider.json) identifica la única diferencia:

> `$.status` → Expected 'HELD' (String) to be equal to 'ALLOCATED' (String).

El HTTP `200` y el tipo de contenido de C4 siguieron siendo correctos. La copia exigía `ALLOCATED`; el valor real seguía siendo `HELD`. La demostración pasa ambos informes por el [mismo gate de proveedor del proyecto](../../scripts/quality-gate.cjs): acepta el original y rechaza el incompatible. El [dictamen bloqueante](../../reports/contract/incompatible/gate.json) es independiente del positivo. La variante `--expect-rejection` terminó con código `0` tras comprobar el campo, los valores y los otros cuatro resultados; no equivale a aprobar el contrato incompatible.

Los archivos de `reports/contract/` son salidas locales regenerables siguiendo el [mapa de contratos](contract-map.md).

# Evidencia local de la entrega

- [Dictamen funcional](local-gates.json): resultados de los comandos normales y del ejemplo negativo C4. Los hashes identifican los reportes exactos usados; una nueva ejecución no tendrá necesariamente los mismos tiempos, puertos o identificadores.
- [Pacto original aceptado](Booking-Inventory.json): generado a partir de las cinco interacciones del consumidor y verificado frente al proveedor real.
- [Reportes originales comprimidos](local-reports.tar.gz): JUnit, JSON nativo de Pact (incluida la incompatibilidad), HTML/trazas de Chromium y resultados, logs y muestras comprimidas por perfil k6. Son datos sintéticos medidos **localmente**, no artefactos descargados de Actions.

La carpeta `reports/` se excluye de Git para no sobrescribir la evidencia entregada al repetir pruebas. Para consultar las mediciones de esta entrega **sin ejecutar las suites**, extraer el archivo en una carpeta vacía. En un clon nuevo sin `reports/`, se puede restaurar desde la raíz con `tar -xzf qa-deliverables/evidence/local-reports.tar.gz`; así funcionan también los enlaces de los documentos a los reportes originales. Para una ejecución nueva, seguir el [README del proyecto](../../README.md).

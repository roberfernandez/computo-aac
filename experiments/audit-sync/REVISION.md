# Revisión manual en la copia experimental

Ruta de la compilación local: `/computo-aac/revisio/`. También se ofrece junto al estado de error de sincronización. No se publica desde esta rama.

1. Abrir la página y seleccionar «Provar amb dades fictícies». Comparar FEST frente a DCOM y elegir una alternativa.
2. Cambiar la elección antes de descargar. Cada exportación se calcula de nuevo a partir de las tres copias originales.
3. Para datos propios, usar exclusivamente un JSON privado de un año y una cuenta. El ejemplo desplegable muestra la estructura. `base` es la última copia compartida, `local` la edición local y `remote` la otra versión. Cada una contiene `plan` y `periods`. La interfaz no verifica la titularidad. No inventar la base a partir de la fecha o de una copia vacía.
4. Si hay un conflicto de día, mes o período, escoger explícitamente una alternativa. La eliminación aparece identificada. Corregir períodos huérfanos o incompatibles antes de exportar. Los cambios independientes se conservan automáticamente.
5. La propuesta incluye año, calendario y períodos. No incluye credenciales ni necesita el perfil. Puede contener notas privadas. No subirla a GitHub ni compartirla por chat. Revisarla antes de cualquier importación. No se escribe en la aplicación, la cuenta ni la nube.

La prueba local `python3 experiments/audit-sync/review_ui.py` requiere la exportación de Next, Playwright para Python y Chromium. Intercepta las solicitudes, sirve únicamente archivos de out y prueba una política CSP para la ruta en memoria. No modifica cabeceras reales.

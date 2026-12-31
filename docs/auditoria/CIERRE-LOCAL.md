# Cierre de la ronda local

Rama `auditoria/integridad-datos`. Estado experimental, pendiente de decisión del titular. No se ha desplegado, modificado main ni conectado el laboratorio a Supabase. Los documentos anteriores describen etapas históricas.

## Cambios que sí incorpora la aplicación de esta rama

- 0c68310 corrige los 15 diagnósticos iniciales y vuelve a comprobar TypeScript dentro de la compilación. Se fijó la versión del paquete de declaraciones del worker sin exponer sus tipos globales al navegador.
- 12e4769 agrupa la descarga de filas de año y períodos recibidas. Conserva respaldos distintos ante sustituciones y borrados. Si cambia un miembro durante la descarga, bloquea el conjunto. Si falta espacio durante la aplicación, revierte las escrituras locales del grupo. Es una compensación síncrona sobre localStorage, sin garantía frente al cierre abrupto, la escritura simultánea desde otra pestaña o una segunda excepción durante la reversión.
- aa2e2ce vincula los envíos en cola a la sesión que los inició. Una respuesta tras un cambio de sesión no retira el pendiente. También se detiene el reintento de un lote cuando cambia la sesión. La rotación del token puede provocar una pausa conservadora. Esto no resuelve por sí solo la titularidad de los datos antiguos guardados sin identificador de cuenta.
- 30a8b1e incorpora la [pantalla local de revisión](../../experiments/audit-sync/REVISION.md). Permite comparar una base común y dos copias, elegir por día, mes o período y descargar una propuesta. No solicita credenciales. No lee automáticamente las cuentas, no restaura el JSON y no publica el resultado. Los tres archivos lógicos deben corresponder al mismo titular y año. Si se desconoce la base, detener la fusión.
- Se mantiene la exportación de huelga parcial de bcdd08b. Un intervalo ausente no se convierte en cero. No se modificaron las fórmulas salariales.

## Trabajo aislado

La [candidata de Nòmina](../../experiments/nomina/README.md) es un parche para la revisión 61abe85. Se probó sobre una copia separada, incluyendo la lectura entre repositorios con el almacenamiento y las peticiones simuladas. El consumidor conserva minutos de huelga parcial, deja unidades e importes pendientes y muestra el motivo en catalán. El mes mixto y sus pagas extra tampoco se liquidan como si solo existieran huelgas de jornada completa. El repositorio de Nòmina permanece intacto y su versión actual sigue sin este cambio.

El laboratorio de PostgreSQL desechable ensayó la función conjunta, control de revisiones, historial, denegación tras retirar aprobación y bloqueo de escrituras directas antiguas. En 7558af7 se separa el propietario de la función en un rol sin inicio de sesión. El cliente ordinario conserva acceso al perfil y la operación conjunta autorizada. En b870773 se rechazan además seis pares inválidos sin cambio de revisión. La prueba simula identidad y roles, se ejecuta en una transacción con reversión y apaga el servidor. No trasladar el SQL de ensayo a producción.

La escritura real sigue usando el protocolo anterior. Activar el bloqueo de clientes antiguos antes de migrar la aplicación impediría guardar. Antes de conectar el módulo conjunto se necesita una transición coordinada que incluya identificación del propietario de los pendientes, base compartida verificable, versiones de borrado, restauración SAP, concurrencia entre pestañas, regeneración de los hechos y actualización de los clientes anteriores. No se ha ensayado ese despliegue. El laboratorio no acredita consistencia entre los dos productos en producción.

## Evidencias reproducibles

Desde la raíz, tras instalar las dependencias del archivo de bloqueo:

    npm run build
    node_modules/.bin/tsc --noEmit
    node tests/payroll-sync.test.mjs
    node experiments/audit-sync/merge.test.mjs
    node experiments/audit-sync/bundle.test.mjs
    node experiments/audit-sync/baseline.mjs
    python3 experiments/audit-sync/review_ui.py

La comparación de 04ca685 abarca 1.096 fechas de 2024–2026 por 13 perfiles. Las 14.248 salidas diarias de trabajo ordinario coinciden con 3171600. Requiere el historial Git. No demuestra por sí sola la corrección del convenio ni cubre los expedientes SAP privados. Los cambios de pruebas modernizan textos en catalán, los conceptos mensuales de 67adbc3, la identificación de MINI de adfc4c0, la corrección FEINER documentada y el reloj de octubre de 9a0eb93. Se conserva marzo por separado. La prueba de Nochebuena distingue minutos nocturnos abonados y presencia. Non Stop extraordinario sigue comprobando el estado pendiente.

En Chromium a 390 píxeles se probaron ambas elecciones, descarga, JSON incorrecto, ancho de pantalla y bloqueo de solicitudes ajenas al laboratorio. Se ensayó una CSP en memoria con hashes del HTML exportado. No se modificaron las cabeceras públicas. No se han comprobado Ull Safari ni el ciclo de autenticación en un iPhone real.

## Pruebas que requieren evidencia adicional

- Las referencias fotográficas privadas del calendario deben permanecer en un directorio local fuera de Git. La suite usa AAC_ANNUAL_REFERENCE_DIR. No subir imágenes a la rama ni publicarlas en chats externos.
- Para 2021 y 2022 comparar en privado los resultados SAP corregidos con la fuente autorizada. Para la huelga parcial confirmar el tratamiento económico con justificantes reales antes de fijar fórmula o importe. El caso sintético de 315 minutos prueba el transporte de la duración.
- El [protocolo E0–E3](../../experiments/auditoria-v3/v3/ios-lab/PROTOCOLO-E0-E3.md) queda pendiente en Safari real. Las copias del archivo emplean dominios inertes. No instalarlas ni conceder permisos. Preparar dos orígenes de prueba solo tras autorización. Registrar versión de iOS, inyección en segundo origen, ida y vuelta, tiempos a 0,25/1/3/6 MB, caducidad, persistencia tras reinicio, cambio de aplicación, interrupciones y limpieza. No incluir capturas ni sesiones.

## Reversión

Conservar las ediciones pendientes y los respaldos antes de cualquier reversión. Para volver al comportamiento anterior de la rama revisar, en orden inverso, aa2e2ce, 30a8b1e, 12e4769 y 0c68310. Los experimentos SQL se revierten automáticamente. La copia de Nòmina se puede descartar o deshacer con el parche inverso. No hay migración remota que revertir.

## Resultado final de esta ronda

- Compilación Next con TypeScript activa y exportación de las dos rutas completadas. También se completó el build alternativo de vinext.
- Suite general de Còmput con Node 24, 363 casos superados, 5 fallidos y 1 omitido sobre 369. Las 26 pruebas específicas de sincronización pasaron y ya están incluidas en esa cifra.
- Fuera de la suite general, 9 pruebas de fusión, 21 de escritura conjunta y 11 del núcleo iOS simulado superadas.
- Copia parcheada de Nòmina con COMPUTO_REPO apuntando a la rama local, 137 de 137, sin omisiones.

| Prueba pendiente | Evidencia |
|---|---|
| annual-photo-geometry y una referencia omitida | Faltan las imágenes privadas. |
| month-presentation | Compara el texto literal de isFullTime con una versión anterior a los contratos Estiu, añadidos en 832ddec. |
| night-variable | La referencia antigua espera 364 minutos el 01/01/2024 para T8 al 78,91 %. La corrección 184f3f8 cambió el inicio ordinario de 18:46 a 19:20 y la duración a 330 minutos antes de esta auditoría. |
| rendered-html | El worker de vinext devuelve 404 en la prueba de metadatos de desarrollo de la ruta raíz. |
| ui-components | El CSS alternativo generado no contiene la utilidad scrollbar-width thin esperada por el catálogo. |

Se han mantenido visibles estas discrepancias. La coincidencia con la línea de base de la auditoría no sustituye la confirmación del titular.

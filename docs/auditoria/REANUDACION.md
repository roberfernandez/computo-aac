# Reanudación sobre 3171600

Trabajo experimental. Ninguna versión validada. Sin despliegue. Al reanudar inicialmente faltaban los tres ZIP. Ver actualización de v3 al final. Faltan huellas, inspección privada, reproducción de 80/7/12 y comparación de las candidatas con la rama. No publicar archivos comprimidos, capturas, nóminas, sesiones ni datos originales. Revisar también los históricos anidados antes de extraer material técnico publicable.

## Sincronización

09d3a87 conserva el pendiente antes de autenticar, ordena escrituras por clave en la pestaña y compara el valor al recibir la respuesta. Una descarga que encuentra un pendiente o un cambio desde el inicio de la lectura omite esa fila, incluidos los borrados, e indica error. No hay bloqueo entre pestañas ni entre dispositivos.

Inventario de llamadas en la base, por línea de origen.

| Archivo | Líneas | Operación |
|---|---|---|
| app/page.tsx | 5658, 5680, 5692 | respaldo, metadatos y año |
| app/page.tsx | 5833, 5838 | hechos locales y envío directo por cuota, único pushPayrollSnapshot |
| app/page.tsx | 5877, 5888, 5899, 5962 | año, periodos, saldo anterior, perfiles v1 y v2 |
| app/private-corrections.ts | 13 | migración anual |
| app/computo-sync.ts | 177, 212, 215, 287 | restauraciones tras borrado, reintentos y altas locales |

deleteStorageKeys espera la cola local y vuelve a publicar si se restaura durante el envío. El envío directo por cuota carece de copia duradera garantizada. Una descarga todavía puede reemplazar un valor divergente anterior a la lectura. El respaldo por clave puede sobrescribirse. Siguen abiertos los cambios de cuenta, las confirmaciones parciales entre claves y las escrituras antiguas que llegan desde otro dispositivo. No usar el estado de una sola clave como confirmación del año completo.

## Laboratorio independiente 96660fd

- Ejecutar node experiments/audit-sync/merge.test.mjs. Nueve casos sintéticos superados para 2020–2022. La entrada representa días por fecha ISO y periodos por id. Conflictos simultáneos, borrado frente a edición y referencias rotas bloquean el resultado. Conservar ambas entradas para que el usuario resuelva cada conflicto y regenerar los hechos después. Faltan el adaptador de YearPlan, reglas de solapamiento, metadatos, interfaz y contraste privado de correcciones SAP. Los resultados reales de 2021/2022 siguen sin confirmar.
- Ejecutar check.cjs con Node, módulo pg y la ruta absoluta del socket privado bajo /tmp de un clúster nuevo desechable sin TCP. Usa la base postgres y crea esquema y rol de laboratorio. PostgreSQL 19.0 (paquete beta) superó alta duplicada, dos sesiones con la misma revisión, fallo atómico por valor nulo y rechazo de escritura del rol sin permisos. Instancia detenida. El propietario se simula con session_user. El rol antiguo carece de acceso al esquema completo. No se ensayaron RLS, identidades reales ni SQL de las candidatas.
- Antes de activar el protocolo, exigir una revisión común por propietario y año, con borrado versionado. Bloquear escrituras directas de clientes antiguos sobre el almacén autoritativo y ofrecer actualización conservando pendientes. Si la operación conjunta no existe o hay conflicto, detener el envío, conservar base y edición, obtener la revisión nueva y fusionar. Nunca reintentar por la ruta anterior. Este diseño sigue desconectado de la aplicación.

## Huelga parcial

Ejecutar node experiments/audit-sync/strike.mjs RUTA_REPO_NOMINA con la copia de Nòmina 61abe85. Caso sintético de 29 minutos trabajados, 315 de huelga y 20 sin clasificar. lib/sap-calendar-import.js conserva los intervalos pero asigna cero por defecto a dos pluses ausentes. payrollFactsFor exporta el incidente y marca el plus convenio como cero conocido. parseComputoFacts conserva el estado y descarta el incidente. calculateStrike solo selecciona huelga completa y devuelve complete, invisible y cero para este caso. Es un resultado del programa, sin evidencia sobre el importe debido.

Pendiente acordar un contrato que conserve intervalos y distinga ausencia, cero observado y valor pendiente. Mantener el descuento parcial pendiente hasta disponer de evidencia salarial privada. Sin cambios de fórmulas.

## Origen e iOS

Revisión estática parcial. Còmput comprueba expiración local y consulta la identidad remota. Nòmina incluye CSP en su HTML. No se observó una política equivalente en el layout principal de Còmput. No se verificaron cabeceras servidas ni el código de Ull Safari. Las rutas de un origen comparten almacenamiento. Ensayar una política restrictiva con hashes generados en compilación en una copia local y comprobar inicio único, renovación y cierre entre aplicaciones con sesiones ficticias. Sin explotación demostrada.

Laboratorio iOS 0.2.1 y protocolo E0–E3 pendientes del ZIP. Preservar el protocolo original y registrar solo resultados anónimos en iPhone real. Quedan por comprobar suspensión, vuelta a primer plano, reconexión, presión de almacenamiento y restauración.

## Comprobaciones y reversión

Node 24.22.3. npm run build terminó con comprobación de tipos omitida por la configuración. tsc --noEmit --incremental false produjo 15 diagnósticos en page.tsx, sap-review-panel.tsx, db y worker. Ninguno en computo-sync.ts. node tests/payroll-sync.test.mjs superó 19 casos.

Còmput, node --test --test-concurrency=3 tests/*.test.mjs, 33 de 42 archivos pasaron inicialmente. Al repetir de forma individual pasaron autumn-clock y hora-nona. Siguen pendientes annual-photo-geometry (referencias privadas), official-calendar y night-variable (aserciones), month-presentation (process ausente), rendered-html y ui-components (dist ausente), sap-import-intent (aserciones). Nòmina superó 16 de 17 archivos inicialmente y build-version pasó al repetir con creación de procesos habilitada. Ninguna de estas cifras reproduce las suites de los ZIP.

Para revertir la modificación de aplicación en la rama, usar git revert 09d3a87 tras comprobar cambios posteriores. El laboratorio y la documentación pueden retirarse por separado. Sin migración remota que revertir.

## Recuperación de v3

En c18c5ca se conservan los tres históricos técnicos saneados. Se comprobaron los CRC de los ZIP internos y se calcularon huellas locales. Los resultados acumulados fueron 35, 56 y 80 casos superados. El analizador de llamadas también se ejecutó sobre page.tsx y private-corrections.ts. Su heurística no demuestra que se conserve cada operación pendiente.

En PostgreSQL aislado, la función de v3 inserta dos filas provisionales y compara sus sellos recién creados con revisiones nulas. La excepción P0001 deshace ambas altas. Dos reintentos desde vacío dejaron cero filas. Con la pareja existente funcionaron la actualización y el historial, y se rechazó una revisión antigua.

La variante first-write.lab.sql distingue las filas creadas en la propia llamada mediante RETURNING y exige las dos revisiones explícitas. postgres.cjs comprueba en una transacción desechable alta, rechazo de duplicado, actualización y alta con una sola fila ausente, incluido el rechazo sin residuos. No se ha integrado esta variante. Falta distinguir ausencia de datos vacíos en el histórico de restauración y verificar concurrencia entre clientes antiguos y nuevos. Esta función solo agrupa año y periodos, sin hechos de nómina.

Las pruebas de Nòmina de v3 incluyen reglas simuladas. El candidato conserva el estado pendiente para huelga parcial, pero la exportación actual no proporciona los minutos en el campo que espera. No se han cambiado fórmulas. Siguen pendientes las fases independientes 1 y 2, evidencias privadas y ejecución E0–E3.

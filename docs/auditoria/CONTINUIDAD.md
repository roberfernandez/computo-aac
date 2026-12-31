# Continuidad de auditoría — 2026-12-31

Estado: desarrollo experimental, ninguna candidata validada. No desplegar ni modificar main o Supabase sin autorización expresa.

## Continuación tras 91c4602

Consultar [recuperación privada y exclusión entre pestañas](CORRECCIONES.md). Solo se puede editar desde una pestaña compatible con Web Locks. No hay migración automática de registros antiguos ni cambios de servidor.

## Correcciones posteriores a fba58ed

Leer primero [la candidata y sus límites](CORRECCIONES.md). El cliente ya requiere la RPC conjunta para año y períodos. Su SQL y la adaptación de SAP solo se ensayaron en laboratorio. Antes de probar con datos propios hay que resolver la recuperación del almacenamiento antiguo sin titular. No mezclar esta candidata con el servicio desplegado. La revisión de terceros de fba58ed precede a estos cambios.

## Ronda local anterior a las correcciones

Consultar [resultados anteriores, límites y reversión](CIERRE-LOCAL.md). La compilación comprueba los tipos. La revisión manual funciona con archivos locales. El protocolo conjunto y las restricciones para clientes antiguos siguen aislados. Nòmina dispone de un parche probado en una copia separada. No aplicar cambios externos sin permiso.

## Actualización tras recibir las reconstrucciones

Se recibieron y cotejaron las dos reconstrucciones de Perplexity. No seguir esperando originales para investigar. Se conservan 09d3a87 y el archivo saneado ef2f5ce. El laboratorio 9c6d49b prueba la escritura conjunta, todavía sin activar en la aplicación. bcdd08b mejora la exportación de huelga parcial. La Nòmina actual sigue omitiendo esta deducción. Leer el [estado posterior](REANUDACION.md#reconstrucciones-y-pruebas-integradas) antes de usar las notas iniciales.

## Material de referencia inicial
Los archivos originales están adjuntos a la conversación de ChatGPT: computo-ios-lab-y-auditoria-v3.zip (incluye v1/v2), computo-fase1-candidata.zip y computo-fase2-candidata.zip. Estado inicial antes del seguimiento. Se previó incorporar los archivos técnicos tras revisión de secretos y datos personales; este repositorio es público. No considerar este documento sustituto del código candidato.

## Avances reportados
Auditoría v3: 80 pruebas reportadas como superadas (56 previas + 24). Fase 1: 7 pruebas reportadas; protección de pendientes ante errores de autenticación/red y edición durante envío. Fase 2: 12 pruebas reportadas; sincronización conjunta experimental, sin fallback inseguro, referencias de periodos. Reproducir resultados antes de integrar. No se ha probado SQL candidato en PostgreSQL real.

## Evidencia directa
app/computo-sync.ts blob 566442ee44f510bc297d61f6c302a19e9c44f643: pushStorageKeyNow no marca pendiente si authenticatedUserId devuelve vacío o fetch lanza excepción; upsert sin revisión condicional. Serialización de hechos de nómina solo local. RLS de computo_sync consultada: SELECT/INSERT/UPDATE/DELETE restringidos a propietario aprobado; no impide conflictos entre dispositivos propios. page.tsx accesible por rangos mediante conector GitHub.

## Siguiente trabajo
1. Recuperar ZIP y comprobar hashes, reproducir pruebas, conservar históricos. Enumerar todos los llamantes de pushStorageKey y pushPayrollSnapshot, revisar restauración y borrados. Integrar fase 1 y 2 con pruebas reales y compilación.
2. Diseñar protección de clientes antiguos, escritura condicional atómica, fusión por día y periodos, conflictos manuales explícitos, sin fallback inseguro. Probar PostgreSQL aislado, no producción. Proteger correcciones SAP 2020/2021/2022; confirmar resultados 2021/2022.
3. Trazar HUELGA_PARCIAL desde SAP hasta hechos y Nòmina. Distinguir cero de desconocido. No cambiar fórmulas sin nóminas reales.
4. Revisar origen compartido Còmput/Nòmina/Ull Safari, CSP y autenticación sin costes ni pérdida de comodidad. No hay explotación demostrada.
5. Mantener laboratorio iOS 0.2.1 y protocolo E0–E3; prueba iPhone real pendiente. Sin Windows, cuotas ni servidores adicionales.
6. Documentar avances, pruebas, riesgos, reversión y tareas en esta rama. No publicar datos personales, credenciales ni detalles sensibles. No declarar validación sin confirmación expresa del usuario.

Continuar sin solicitar confirmación entre pasos de investigación y preparación local. Detenerse ante cambios en producción o impedimento real.

## Seguimiento

Ver [reanudación experimental](REANUDACION.md) para resultados independientes, riesgos y bloqueos. Se recuperó v3 con v1 y v2. Las fases reconstruidas se documentan por separado de las cifras históricas.

## Recuperación de v3

Consultar [archivo técnico y huellas](../../experiments/auditoria-v3/README.md) y [resultado de PostgreSQL](REANUDACION.md#recuperación-de-v3). Las 80 pruebas de v3 se reprodujeron en copias saneadas. La SQL original falla en la primera escritura. Mantener el experimento fuera del despliegue. E0–E3 sigue pendiente en dispositivo real.

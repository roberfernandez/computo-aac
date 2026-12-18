# Còmput AAC — importación de calendario desde SAP (piloto)

**Estado:** parser, protocolo anual v2, extractores Android/Windows y vista previa/aceptación integrados en la rama feat/sap-calendar-import-pilot. Pendientes las pruebas en dispositivos reales y la validación del usuario. No fusionado ni desplegado.

## Objetivo reducido

Construir primero una importación SAP-only para un año sin calendario en Còmput. El resultado será una **propuesta revisable**, nunca una escritura automática sobre el calendario activo.

La importación y el contraste son operaciones diferentes, pero comparten el mismo documento SAP y las mismas reglas de interpretación:

- **Importar calendario desde SAP:** reconstruye un YearPlan nuevo a partir del calendario teórico y de las actividades SAP.
- **Contrastar calendario con SAP:** conserva la operación existente, comparando las valoraciones con los cálculos de Còmput.

No se crea todavía un motor universal de movimientos de horas. La primera versión reutilizará DayData, PeriodRecord, extraHours, paidExtensionMinutes y los estados de cómputo existentes. Si un caso real no cabe en ellos, se dejará en REVISAR y se estudiará con evidencia antes de ampliar el modelo.

## Entrada necesaria

El JSON anual de Consultes Bàsiques debe incluir:

- anuales.calendario: fecha, Phtd y Teorico completos.
- anuales.actividades: todos los tramos Campo1–Campo4.
- anuales.contingentes: derechos, asignaciones, pendientes y unidad.
- anuales.leyenda: catálogo de códigos y descripciones SAP.
- valoraciones: registros mensuales de conceptos retributivos.

No se guardarán en GitHub archivos SAP originales, números de empleado, datos médicos, credenciales, cookies ni tokens corporativos.

## Limitación del puente actual

El extractor Android y su copia Windows todavía no entregan la entrada completa: actualmente consultan CalendarioSet y ValorActividadSet, y reducen el calendario a Date. Para importar calendarios hay que ampliar ambos extractores para obtener ActividadCalSet, ContingentesSet y LeyendaCalSet, y conservar Phtd y Teorico de CalendarioSet.

El parser de este piloto ya acepta el formato anual completo obtenido manualmente. La ampliación del puente es el siguiente trabajo de integración, no una razón para duplicar el motor.

## Modelo de salida

El parser generará una propuesta con:

- yearPlan: misma estructura mensual que usa Còmput (original, days, confirmed).
- periods: periodos deducibles de las actividades, como vacaciones actuales y anteriores.
- provenance: evidencia por fecha (calendario teórico, tramos, conceptos valorados, cobertura y avisos).
- contingents: saldos normalizados, conservando por separado derecho, asignados, ordenados y pendientes.
- metrics y reviewBeforeAcceptance: resumen y cuestiones que el usuario debe revisar.
- confirmed: false; la propuesta no se considera aceptada.

original conserva la base teórica de SAP. days aplica únicamente las actividades interpretables. Los días sin actividad conservan la planificación teórica, pero quedan identificados como no confirmados; la falta de actividad o valoración nunca se interpreta como cero.

## Reglas conservadoras del piloto

- Solo se asignan equivalencias que ya se han contrastado con el caso real.
- Una actividad o código no reconocido se conserva en la procedencia y deja el día en REVISAR.
- Vacaciones se representan sobre días de trabajo; los descansos DCOM/FEST dentro del periodo se mantienen como descansos.
- Los contingentes SAP no se confunden con los días identificados en el calendario. Se muestran con las etiquetas administrativas originales.
- Una prolongación que cruza medianoche solo se imputa al servicio anterior cuando el tramo SAP y el horario teórico permiten demostrar el solape.
- Los conceptos P.Festivo Trabajado E y P.Festivo Oficial E permanecen como valoraciones independientes; no se convierten por intuición en un estado diario.
- No se infiere que una valoración ausente equivale a cero.

## Ensayo local 2026

Se procesó localmente la extracción autorizada del usuario. El archivo original y la propuesta resultante permanecen fuera del repositorio.

| Comprobación | Resultado |
|---|---:|
| Días de calendario | 365 |
| Tramos de actividad | 1.194 |
| Fechas con actividad | 305 (01/01–01/11) |
| Fechas solo con calendario teórico | 60 |
| Valoraciones | 1.111 |
| Diferencias en campos funcionales del YearPlan frente a la propuesta experimental previa | 0 en 365 días |
| Pruebas sintéticas del parser | 9/9 superadas |

Se reprodujeron los estados conocidos del ensayo: revisión médica parcial, permiso familiar, vacaciones actuales y anteriores, cómputo anterior, formación, laudo, R.J., prolongación de 60 minutos y jornada personalizada AGCE.

El contingente de vacaciones se conserva por separado: SAP muestra 23 días de derecho, 22 asignados y 1 pendiente; las actividades identifican 21 días laborables de vacaciones. No se inventa una fecha para explicar la diferencia.

Este resultado valida el parser contra un caso de ensayo, no su universalidad ni la integración con SAP desde Android/Windows.

## Flujo de usuario previsto

1. El usuario elige el año y tiene el calendario vacío.
2. Pulsa Importar calendario desde SAP.
3. El puente obtiene la extracción anual con la sesión corporativa del propio usuario.
4. Còmput genera la propuesta localmente y presenta cobertura, equivalencias y avisos.
5. El usuario revisa y acepta explícitamente. Solo entonces se crea el YearPlan de ese año.
6. Si ya existe un calendario, no se sustituye: se ofrece el contraste actual y la importación no lo pisa.

El botón actual Contrastar dades amb TMB no cambia de comportamiento.

## Estado de implementación y siguientes pasos

1. **Hecho:** parser puro en `lib/sap-calendar-import.js`, separado de la UI y sin escritura de almacenamiento.
2. **Hecho:** 13 pruebas sintéticas para vacaciones, descansos, R.J., AGCE, prolongación cruzando medianoche, códigos desconocidos, contingentes y cobertura incompleta.
3. **Hecho:** protocolo anual v2 con validación de estructura, fechas, número de días, identidad, secciones y campos permitidos.
4. **Hecho:** extractores Android y Windows idénticos; las consultas anuales se ejecutan en el mismo orden y usan filtros SAP contrastados.
5. **Hecho:** almacenamiento del documento anual completo en IndexedDB local. La sincronización privada de Supabase conserva únicamente las valoraciones permitidas; `anuales` no se envía a la nube.
6. **Hecho:** la importación compara el número de empleado con el perfil local antes de guardar. El número de empleado y los campos `Pernr`/`__metadata` no se conservan en el documento local.
7. **Hecho:** vista previa y aceptación explícita en Còmput. No sobrescribe un calendario existente; los doce meses importados quedan pendientes de confirmación individual.
8. **Pendiente:** confirmar la ejecución completa del workflow y resolver cualquier incidencia de compilación o pruebas.
9. **Pendiente:** generar APK Android y paquete/instalador Windows nuevos; no actualizar los enlaces de distribución hasta probarlos.
10. **Pendiente:** pruebas reales Android y Windows con sesión SAP, comprobar persistencia local, rechazo de identidad ajena y ausencia de sincronización de `anuales`.
11. **Pendiente:** validar con otros perfiles y situaciones reales antes de abrirlo a otros trabajadores.

## Criterio de aceptación

No se considera terminado hasta que una importación de prueba cree un calendario nuevo sin alterar el calendario existente, preserve ediciones y datos originales, marque claramente la cobertura incompleta y deje todos los códigos desconocidos pendientes de revisión. La versión solo será validada cuando el usuario confirme expresamente su funcionamiento.


## Consultas OData verificadas en la extracción anterior

El exportador manual de noviembre de 2026 ya utilizó estas consultas sobre el servicio ZHR_CBE_ODATA_SRV:

- ActividadCalSet: Aaaamm eq 'AÑO' and Pernr eq 'EMPLEADO'.
- CalendarioSet: Aaaamm eq 'AÑO' and Pernr eq 'EMPLEADO' and Screen eq 'PAN1'.
- ContingentesSet: Pernr eq 'EMPLEADO' and Screen eq 'PAN1'.
- LeyendaCalSet: Screen eq 'PAN1'.
- ValorActividadSet: Aaaamm eq 'AAAAMM' and Pernr eq 'EMPLEADO' and Screen eq 'PAN1', una consulta por mes.

Hay una particularidad importante para la validación de identidad: aunque las consultas anuales se filtran con el número de empleado autenticado, las filas devueltas por ActividadCalSet, CalendarioSet y ContingentesSet pueden llevar Pernr = 00000000. LeyendaCalSet no necesita Pernr. Por tanto, el puente no debe aplicar a todas las entidades la misma regla de identidad que utiliza para ValorActividadSet. Debe validar cada entidad según su respuesta observada, eliminar Pernr y __metadata del documento transferido y no exponer el número de empleado en el payload.

La extracción manual anterior eliminó esos campos y conservó los datos funcionales. El puente debe reproducir ese comportamiento sin almacenar cookies, tokens ni credenciales SAP.


## Ejecución adicional del parser sobre la extracción manual del 12/11/2026

Se ha ejecutado el parser integrado sobre el archivo multipart original de Consultes Bàsiques que ya estaba disponible en la conversación. El archivo se procesó localmente; no se ha subido a GitHub y se eliminaron `__metadata`, `Pernr`, `Aaaamm` y `Screen` antes de construir el documento de prueba.

| Sección SAP | Filas |
|---|---:|
| ActividadCalSet | 1.194 |
| CalendarioSet | 365 |
| ContingentesSet | 1 |
| LeyendaCalSet | 55 |
| ValorActividadSet | 2 |

Esta extracción concreta solo llevaba 2 valoraciones (de noviembre); por tanto, sirve para probar la reconstrucción anual del calendario y no para validar la cobertura económica anual. Es una fuente distinta de la extracción de valoraciones de 1.111 filas referida en el ensayo anterior.

Resultado funcional del parser:
- 365 días generados, con 305 fechas con actividad SAP y 60 fechas conservando solo el calendario teórico, marcadas como no confirmadas.
- 21 días laborables de vacaciones, conservando los descansos dentro del periodo y el contingente SAP por separado (23 de derecho, 22 asignados y 1 pendiente).
- La prolongación del 19/07 queda representada como 60 minutos abonados en el servicio anterior, enlazada con la anotación del 20/07; no se crea un segundo turno.
- La jornada AGCE del 24/10 conserva el horario teórico como modificación personalizada.
- Se preservan las 55 entradas de la leyenda y los códigos desconocidos siguen generando revisión.

La prueba real no valida todos los perfiles ni todos los años. La aceptación de la propuesta continúa siendo manual y la propuesta sale con `confirmed: false`.


## Protocolo anual v2 y privacidad de los datos

La extracción anual transporta cuatro secciones además de las valoraciones mensuales:

- `CalendarioSet`: fecha, Phtd, Teorico, DayType y Type.
- `ActividadCalSet`: Campo1–Campo7 y Extra1.
- `ContingentesSet`: derechos, asignaciones, pendientes y fechas de vigencia.
- `LeyendaCalSet`: códigos y descripciones.

Los filtros usados son los recuperados de la extracción manual de noviembre. La validación de identidad es específica por entidad: `ValorActividadSet` debe devolver el número autenticado; en las tres entidades anuales personales se permite el centinela observado `00000000`; `LeyendaCalSet` es compartida y no necesita Pernr. Cualquier otro número de empleado se rechaza.

El documento v2 solo transfiere los campos funcionales permitidos. El número de empleado viaja temporalmente para comprobarlo contra el perfil de Còmput, pero no se guarda. Tampoco se transfieren ni conservan `Pernr` o `__metadata`.

Las cuatro secciones anuales se guardan únicamente en IndexedDB local. La función `minimalSapRecord` continúa reduciendo la sincronización de Supabase a las valoraciones económicas; `anuales` no se incluye en el payload de nube. Si se recupera una copia de valoraciones desde otro dispositivo, el calendario anual local solo se conserva cuando coincide la fecha de extracción.

La vista previa se construye a partir del documento local. La aceptación llama a las funciones de persistencia normales de Còmput, pero solo si no existe un calendario previo para ese año. El contraste SAP sigue siendo una operación independiente.

## Estado de revisión

La PR borrador [#83](https://github.com/roberfernandez/computo-aac/pull/83) contiene el piloto completo. No se ha fusionado, desplegado ni publicado un APK o instalador nuevo.

En la ejecución end-to-end local del protocolo v2 y parser sobre el archivo del 12/11/2026 se validaron 365 días, 1.194 tramos, 1 contingente, 55 entradas de leyenda y 2 valoraciones. Se reconstruyeron cuatro periodos: vacaciones anteriores, dos tramos de R.J. y vacaciones actuales. La prolongación del 19/07 sigue representada como 60 minutos.

El archivo SAP original no se ha subido al repositorio. La extracción concreta contiene solo dos valoraciones de noviembre, por lo que la prueba acredita el calendario anual y la transferencia estructural, no la cobertura de nóminas de los doce meses.


## Paquetes candidatos

- Android: candidato `0.3.3`, `versionCode=8` (el APK instalado `0.3.2` usa `versionCode=7`). El script genera `computo-pont-tmb-v0.3.3.apk` y reutiliza por defecto `_build/probe-debug.p12` (contraseña histórica `android`); también admite `TMB_SAP_KEYSTORE`, `TMB_SAP_STORE_PASSWORD` y `TMB_SAP_KEY_ALIAS`. Ahora se niega a crear una clave nueva salvo que se solicite explícitamente `TMB_SAP_CREATE_DEBUG_KEYSTORE=1`, para evitar una actualización imposible por firma distinta. Debe usarse exactamente el keystore que firmó el APK 0.3.2. No se ha compilado ni publicado el APK desde este entorno porque no tiene acceso al keystore local.
- Windows: extensión e instalador candidato `0.2.0`. El workflow de PR prepara ZIP de Chrome Web Store e instalador EXE como artefactos de revisión. La publicación del release directo solo se ejecuta en `main`; no se ha publicado ni fusionado.
- Los enlaces de descarga del código de la PR apuntan a esos releases candidatos, que deben existir antes de fusionar/desplegar. No se debe fusionar mientras el APK 0.3.3 y el instalador 0.2.0 no estén generados y probados.


La propuesta conserva los detalles y descripciones SAP en la vista previa/procedencia local, pero no copia los textos de actividad en las notas de los días que se sincronizan. Las notas del calendario importado son genéricas (actividad importada o revisión pendiente). Al aceptar, el usuario ve que el YearPlan y los periodos se guardan mediante la sincronización habitual de Còmput; el documento anual SAP completo y la procedencia detallada permanecen en IndexedDB local.


El workflow de validación también comprueba la sintaxis de `build-return.mjs`, y las pruebas de onboarding verifican que el empaquetado Android conserve la continuidad de firma y no genere silenciosamente una clave distinta.


## Última validación del piloto · 18/12/2026

- Rama: `feat/sap-calendar-import-pilot`; último commit validado: `ed59c18fa764e3082aa66673ec6f20f649b508ec`.
- Workflow de validación completado correctamente: lint, todas las baterías de pruebas, comprobaciones sintácticas y `npm run build`.
- Workflow de empaquetado completado correctamente. Artefactos de revisión disponibles en [la ejecución de empaquetado](https://github.com/roberfernandez/computo-aac/actions/runs/50331876980): `pont-sap-windows-installer-v0.2.0` y `sap-chrome-webstore-upload`.
- PR #83 sigue abierta, en borrador, sin fusionar ni desplegar.
- El APK Android 0.3.3 todavía requiere compilarse en el equipo que conserve el keystore exacto del APK 0.3.2. El script ahora falla de forma segura si no encuentra esa clave y no genera otra automáticamente.
- Pendiente: pruebas manuales de Windows y Android, comprobar actualización sin desinstalar en Android, persistencia local y aislamiento de datos SAP.

## 18/12/2026 · Integración en desarrollo #82 / #83

La prueba móvil del contraste 0.3.3 con identificador completo fue confirmada. La nueva compilación de desarrollo es 0.3.4 (9). Conservar el enlace estable de Android hasta tener una descarga firmada y verificada. El flujo controlado de 0.3.3 queda fijado a su revisión original.

Se combinan los diagnósticos del perfil de main y el protocolo anual del piloto. Android y Windows contrastan la identidad completa. En el piloto de Metro se prueba la hipótesis de prefijo 02 más seis posiciones con ceros para números cortos. Falta confirmar la convención para otros empleados antes de generalizar. No se modifica el perfil. Se conserva la comparación exacta previa para identificadores existentes.

50 pruebas locales en las cinco suites SAP de retorno, onboarding, Windows, parser y sonda Android. Pendientes CI completa, firma original, instalación sobre 0.3.3 y prueba de vista previa en sesiones reales Android y Windows. Sin autorización de despliegue. Mantener el calendario existente y los datos anuales solo en local hasta aceptación de la propuesta.

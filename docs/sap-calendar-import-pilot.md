# Còmput AAC — importación de calendario desde SAP (piloto)

**Estado:** parser y pruebas integrados en la rama feat/sap-calendar-import-pilot. Puente SAP e interfaz de importación pendientes. No desplegado y no validado para producción.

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
2. **Hecho:** pruebas sintéticas en `tests/sap-calendar-import.test.mjs`, incluidas vacaciones, descansos dentro de periodos, AGCE, prolongación cruzando medianoche, códigos desconocidos, contingentes y cobertura incompleta.
3. **Hecho:** el workflow de validación de PR ejecuta la nueva batería de pruebas.
4. **Pendiente:** ampliar el protocolo común para transportar el documento anual completo, con validación de integridad, año, identidad y número de días.
5. **Pendiente:** adaptar el extractor Android y el extractor Windows al mismo esquema, manteniendo un único parser.
6. **Pendiente:** guardar el documento anual localmente, sin sincronizar datos personales SAP completos a la nube.
7. **Pendiente:** añadir la vista previa y aceptación del importador en Còmput, manteniendo el contraste como operación separada.
8. **Pendiente:** probar primero Android y después Windows. El piloto continúa restringido al administrador hasta completar las pruebas de aislamiento y privacidad.
9. **Pendiente:** validar con otros perfiles y situaciones reales antes de abrirlo a otros trabajadores.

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

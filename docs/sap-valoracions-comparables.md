## Criterio candidato para la PR 109

Se sustituye la inferencia histórica de cero por ausencia. Si falta un concepto esperado en un día con otras valoraciones, se muestra pendiente fuera del contador y de las sumas comparables. Los ceros explícitos sí se comparan. Las revisiones antiguas de ceros pueden reabrirse porque antes no distinguían su origen. Sin plazos ni excepciones personales.

El comparador admite una fecha oficial opcional `evaluatedThrough` (ISO, inclusiva). Las filas posteriores quedan aparte. Los puentes instalados anteriores a este cambio carecen de ese campo. El código candidato lo recoge del aviso de evaluación en castellano de la pantalla inicial de Consultes bàsiques del empleat. Al terminar la consulta requiere una fecha inequívoca, con día de la semana coherente y empleado coincidente en el mismo documento. Solo añade la fecha ISO a la extracción. Si el aviso se ha cerrado, aún no aparece o cambia el idioma o formato, la fecha puede quedar ausente. La fecha de descarga y la última fila no acreditan el cierre. Sin fecha oficial, una fila explícita aún podría ser provisional.

Pruebas sintéticas de ausencia, cero, revisión y avance del límite. Reversión mediante git revert del cambio, sin migración. El historial siguiente describe el criterio anterior.

# Contraste de días ya calificados por SAP

**Actualització 15/12/2026:** la fitxa I-53 i la resposta d’Administració de
Personal confirmen la condició de divendres, dissabte, diumenge o festiu
oficial. Les quatre dates consultades no hi donen dret i deixen de generar
una diferència en corregir el càlcul de Còmput. La regla general de comparació
per dia ja valorat no canvia. Vegeu [hora-nona-i53.md](hora-nona-i53.md).
Els apartats següents conserven el registre històric de les decisions anteriors.

## Norma general confirmada — 12/12/2026

Róber solicita excluir los días que SAP aún no ha calificado y mantener las
diferencias en los que sí lo ha hecho. La regla se aplica a todos los usuarios,
letras, contratos y conceptos comparables. No se codifican excepciones para
sus cuatro fechas de Hora Nona ni se cambia la regla laboral de ese concepto.
Base: `7117d5638a8706ab47e883dd70382d71d8115b6f` (PR #76).

La interpretación de #76 era demasiado restrictiva: exigía una anotación del
mismo concepto para compararlo. Ocultaba la ausencia de Hora Nona en días
que ya tenían otras valoraciones SAP. Róber ha rechazado ese comportamiento.
Esta revisión sustituye el criterio anterior de fecha + concepto obligatorio.

## Evidencia y comparación

- Un día está calificado cuando la extracción contiene al menos una fila de
  valoración SAP fechada en ese día, con independencia del concepto. Un cero
  explícito también es una valoración. El calendario anual, la fecha de
  extracción, que el día haya pasado o que se haya valorado otro día del mes
  no bastan para calificarlo.
- Si no hay ninguna valoración en esa fecha, sus previsiones quedan fuera de
  los totales comparados, las diferencias y los contadores de pendientes.
- En un día calificado, se compara cada concepto con las unidades conocidas
  de Còmput. Si falta la anotación y Còmput calcula una cantidad distinta de
  cero, se muestran 0 unidades registradas en SAP y la diferencia. Se indica
  «sense anotació del concepte» para distinguirlo de un cero explícito.
- La ausencia de una fila no crea ni modifica registros SAP. Se conserva la
  evidencia original; las unidades ausentes sólo se usan en la comparación.
- No se inventan importes de Còmput desconocidos. Un dato no comparable se
  conserva internamente y no se presenta como diferencia ni coincidencia.
- Las horas ordinarias incluyen ambas partes conocidas de Còmput. La parte
  omitida por SAP en un día calificado ya no se oculta comparando sólo la otra.
  La conciliación por retrasos requiere que las dos partes del horario previsto
  coincidan con SAP, incluidas las partes previstas a cero y sin anotación.
- Los derechos económicos con equivalencia y condiciones resueltas se revisan
  aunque SAP no haya utilizado ese concepto en otro mes, siempre que su
  imputación sea comparable. Los datos insuficientes siguen sin generar
  diferencias ficticias.
- Se conservan las diferencias de imputación entre fechas y las revisiones
  aceptadas. Una previsión en un día sin calificar no reabre una revisión;
  una nueva valoración que revela una diferencia sí la reabre.

El apartado «Pendents de contrastar» sigue eliminado. La explicación del panel
describe la calificación del día y la ausencia de conceptos en días calificados.
No se modifican importadores, puentes, permisos, reglas laborales ni calendarios
personales. No hace falta reimportar SAP: se recalcula con la copia existente.
La incidencia intermitente de visibilidad del panel (#75) es independiente.

## Comprobaciones y estado

Las regresiones cubren la calificación por fecha en los seis conceptos directos,
ausencia total de valoraciones, meses parcialmente valorados, fechas pasadas
sin calificar, ceros explícitos, importes desconocidos, conceptos económicos
omitidos, partes de horas ordinarias, retrasos y revisiones aceptadas.

Las fechas 05/01, 02/04, 30/04 y 23/09 de 2026 son casos de regresión de la norma
general, con datos sintéticos y varios perfiles T8/T4 y letras K/L/M/N. No se
usan como excepciones de producción ni como prueba de la regla de Hora Nona.
Se verifica también que las previsiones de noviembre y diciembre sin valoración
diaria no reaparezcan. Verificación local: 52 pruebas superadas y ESLint sin
diagnósticos en los dos módulos modificados. CI y publicación pendientes;
la validación funcional del usuario requiere su confirmación expresa.

## Corrección de contadores y de la alerta de Día Especial — 12/12/2026

La PR #77 conservó un contador de filas mensuales: cuatro omisiones de Hora Nona
en tres meses se presentaban como tres diferencias. Los contadores, el resumen
por concepto y el botón de detalle pasan a contar fechas por concepto. El detalle
y las revisiones guardadas siguen agrupados por mes; las claves y huellas de las
revisiones no cambian. Una misma fecha en conceptos distintos son dos diferencias.

La ampliación a conceptos económicos de #77 también convirtió una previsión de
Día Especial en una diferencia por ausencia de anotación. El cálculo de ese
concepto declara pendiente de conciliación su imputación en SAP. Se conserva la
previsión laboral, pero la ausencia de esa anotación no puede interpretarse como
cero hasta confirmar la equivalencia temporal. El comparador marca este concepto
con `compareMissing: false`: las valoraciones expresas siguen siendo comparables.

Es una salvaguarda general del concepto, no una excepción personal por fecha,
descanso o cobro de otro plus. No se afirma que Festivo Trabajado E sustituya a
Día Especial ni se cambian derechos, compatibilidades, importes o registros SAP.
Los cuatro días de Hora Nona y la exclusión de días sin calificar se conservan.
Verificación local de esta revisión: 54 pruebas superadas y ESLint sin
diagnósticos en los tres módulos modificados. CI y publicación pendientes;
la confirmación funcional del usuario se registra por separado.

## Prueba pendiente del aviso de evaluación

La candidata Android 0.3.6 comprueba acceptsEvaluationDate en el saludo del receptor. Si falta, omite la fecha antes de transmitir y recalcula longitud y huella. La aplicación Android muestra el resultado al recibir confirmación. Solo el receptor nuevo conserva la fecha para el contraste. Probar primero el retorno corto en ambos casos. El protocolo anterior sigue en producción.

Con los candidatos compatibles, usar la prueba corta de Android dejando visible el aviso. Comparar la fecha de evaluación mostrada en el resultado con el aviso del portal. Verificar que se conserva la copia anual. En Windows, comprobar los detalles de la extracción cuando se pruebe la extensión candidata. Ninguna de estas comprobaciones se ha realizado en SAP real con este cambio.

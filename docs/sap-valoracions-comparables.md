# Contraste de días ya calificados por SAP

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
  aunque SAP no haya utilizado ese concepto en otro mes. Los datos insuficientes
  siguen sin generar diferencias ficticias.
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

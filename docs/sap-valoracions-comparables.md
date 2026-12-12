# Contraste limitado a valoraciones registradas en SAP

## Criterio autorizado — 12/12/2026

Róber solicita que el contraste muestre diferencias únicamente cuando SAP ya
ha registrado la valoración correspondiente. Los días todavía sin valoración
quedan fuera; no deben aparecer como «Pendents de contrastar» ni como incidencias.
Base del cambio: `6709e75a74f2ce1b90de9b1abaf34a36be5e6005`.

La unidad de comparación es **fecha + concepto**. Que SAP haya valorado otro
concepto del mismo día, que exista el calendario anual, que se haya descargado
el mes o que la fecha ya haya pasado no demuestra que la valoración ausente
sea un cero confirmado. Los ceros explícitos de SAP sí se comparan.

## Comportamiento

- Un concepto/mes sin valoraciones SAP no genera una fila de comparación.
- Un día de Còmput sin la valoración SAP correspondiente queda excluido de
  totales, diferencias y contadores de pendientes del contraste.
- Sólo se comparan las partes diurna/nocturna que SAP haya suministrado en
  horas ordinarias; la parte ausente no se presume cero ni genera un pendiente.
- Una valoración SAP explícita distinta de la cifra comparable de Còmput
  sigue generando una diferencia, incluidos los ceros expresos.
- Si SAP tiene una valoración pero Còmput aún no dispone de la cifra, se
  conserva el estado interno de dato no comparable; no se inventa una
  diferencia ni se presenta como una incidencia pendiente de SAP.
- Desaparece el apartado «Pendents de contrastar». El resumen indica que el
  alcance son las fechas y conceptos con valoraciones comparables. Los estados
  internos de datos desconocidos no se convierten en coincidencias ficticias.
- Se conservan las diferencias de imputación entre fechas, la conciliación de
  retrasos cuando SAP confirma el horario previsto y las revisiones aceptadas.
  Una previsión sin valoración SAP no reabre una revisión; nuevas valoraciones
  diferentes sí pueden invalidar su huella y requerir revisión otra vez.

No se modifican las valoraciones originales, el importador, los puentes,
permisos, reglas laborales ni calendarios personales. No hace falta reimportar:
el contraste se recalcula al abrir el panel con las copias existentes.
La incidencia intermitente de visibilidad del panel (#75) es independiente.

## Verificación y continuidad

`tests/sap-comparison.test.mjs` cubre ausencia total de valoraciones, meses
parciales y futuros, conceptos ausentes en días con otras valoraciones, ceros
explícitos, cifras de Còmput desconocidas, partes de horas ordinarias y
conservación/invalidez de revisiones aceptadas. Las expectativas anteriores
que contaban fechas sin valoración como pendientes se sustituyen por el
criterio solicitado. Se mantienen los casos de retrasos, nocturnidad temporal,
festivos E y diferencias reales ya existentes.

Verificación local: 46 pruebas superadas en comparación SAP, revisiones,
plus de convenio en huelga, festivos entre meses, conceptos mensuales, hechos
laborales y sincronización SAP. ESLint de los dos módulos modificados sin
diagnósticos. La validación y compilación del repositorio se ejecutan en la PR
sobre la base actual de main, conservando el aviso de cambio de hora del sábado.
Publicación pendiente de esas comprobaciones. La confirmación de funcionamiento
del usuario se registra por separado, sin darla por hecha.

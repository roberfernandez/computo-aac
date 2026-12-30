# Revisión de la extracción SAP 2021

## Fuente y cobertura comprobadas

Archivo local aportado por el administrador: `tmb-consultes-2021.json`.

- Calendario anual: 365 días.
- Actividades: 1.601 segmentos.
- Valoraciones: 1.351 registros.
- Leyenda SAP: 55 códigos.
- Días del calendario: 245 `AGCG`, 65 `DCOM`, 54 `FEST` y 1 `AGCE`.
- Los 246 días de trabajo tienen horario `Teorico`: 185 veces `18:46 a 24:50`, 51 veces `18:46 a 26:50`, 9 veces `20:30 a 29:00` y una vez `21:10 a 30:00`.

La leyenda de códigos y las actividades son estructuras distintas. No se asignará un `Awart` a una actividad si el registro de actividad no contiene ese código.

## Ya resuelto en producción — PR #114

- Recuperación del JSON local SAP 2021 mediante el botón de exportación.
- Festivos oficiales de Catalunya y locales de Barcelona en rojo para 2020–2027.
- Cómputo del 30/10/2021: `+2,12 h`.

## Candidata actual — PR #115

### Nocturnidad variable del 30/10/2021

SAP registra `AGCE`, horario `21:10 a 30:00`, 8,83 h de nocturnidad variable y 2,12 h de cómputo. La importación conserva el horario como intervalo personalizado. La regla de otoño ya aplicada en 2026 dejaba pendiente ese intervalo personalizado.

La candidata permite usar la regla conocida solo cuando inicio y duración coinciden exactamente con el turno largo (21:10 y 530 min). Resultado esperado: 8,83 h. Si no coincide, se conserva pendiente.

CI de PR #115: ESLint, suites de regresión, pruebas nuevas, build Next.js y empaquetado del puente Chrome superados. No fusionada ni desplegada.

## Pendientes de interpretación antes de modificar reglas

### 1. Actividad «A disposició»

Hay 20 fechas con esta actividad. En la mayoría aparece después del horario ordinario, de 24:50 a 26:50; hay intervalos distintos, por ejemplo el 05/05 (23:34–24:50), el 07/06 (23:00–24:50) y el 10/06 (23:20–24:50).

La descripción todavía no tiene equivalencia en el importador y puede generar `REVISAR`. No se sumará como trabajo ni se descartará sin confirmar su significado y efecto en el cómputo/nocturnidad.

### 2. «Comp. Neg. Periodo Act»

Aparece en 10 segmentos repartidos en 9 fechas:
- Ocho anotaciones de 10 minutos, 18:36–18:46, entre el 21/04 y el 04/05.
- El 25/06 hay dos anotaciones contiguas, 26:50–26:56 y 26:56–27:01, con un segmento de trabajo que también llega a 27:01.

La explicación aportada por el usuario es que las entradas anticipadas recuperaban tiempo negativo adeudado del año anterior. La etiqueta literal del JSON, sin embargo, es `Comp. Neg. Periodo Act`. No se convertirá automáticamente en `Periodo Anterior`: primero se conciliará la semántica con SAP y se evitará contar dos veces los minutos que también aparecen como `Trabajo`.

El enlace actual de prolongaciones exige una anotación que coincida exactamente con todo el intervalo; no interpreta todavía las anotaciones de inicio ni la prolongación dividida del 25/06.

### 3. Huelga parcial del 28/10

SAP registra trabajo continuo de 18:46 a 19:35 y huelga legal de 19:35 a 24:50. El importador actual solo acepta una huelga de jornada completa inequívoca; por eso esta combinación puede quedar en `REVISAR`.

Se debe representar el tramo trabajado y el tramo de huelga por separado. El JSON valora 0,82 h de horas ordinarias diurnas y un cómputo de -0,64 h. No se marcará como huelga de día completo.

Los días 08/03 y 30/11 son registros de huelga completa separados y deben seguir conservando su tratamiento actual.

### 4. Formación Profesional parcial

Hay cinco fechas con esta actividad. El 28/01 contiene trabajo antes y después de Formación Profesional (20:15–22:15); del 15 al 18/02 la actividad es de jornada completa.

El importador actual puede clasificar el 28/01 como formación de día completo por detectar la descripción, aunque existan tramos de trabajo. Debe representarse la jornada mixta sin perder los intervalos trabajados. Los cuatro días completos deben conservar su tratamiento.

### 5. Laudo y bloque R.J.

Hay un laudo el 24/03 y diez fechas con `R.J.` entre el 25/03 y el 08/04. Verificar que la reconstrucción del periodo MINI/RJ respeta el laudo, los descansos intermedios y la cobertura real de actividad. No inferir un MINI solo por proximidad de fechas.

### 6. Revisión médica parcial

El 22/09 figura trabajo antes y después de `Revisión Médica Empres` (19:45–22:15). El importador dispone de un tratamiento de intervalo médico; comprobar que las horas ordinarias y nocturnidad se excluyen/recalculan una sola vez.

## Contraste de valoraciones SAP

La extracción incluye, entre otros:
- 308 `Plus Convenio`.
- 210 `Nocturnidad Variable`.
- 211 `Horas Ordinarias Diurnas`.
- 210 `Horas Ordinarias Nocturna`.
- 211 `Cómputo periodo actual`.
- 48 `Prima Hora Nona`.
- 65 `DCOMs` y 54 `Festivos`.
- Valoraciones adicionales de pluses festivos.

Cuando la reconstrucción de actividades esté validada, ejecutar el contraste completo por fecha y concepto para 2021. Distinguir diferencias reales, días no calificados por SAP y datos de Còmput no comparables. La ausencia de una valoración no se convertirá en cero salvo la regla ya aprobada para fechas que SAP sí ha calificado.

## Orden de trabajo propuesto

1. Cerrar y probar PR #115 (nocturnidad 30/10).
2. Resolver «A disposició» y «Comp. Neg. Periodo Act» con evidencia SAP y sin doble cómputo.
3. Implementar huelga parcial y formación parcial con pruebas específicas.
4. Verificar bloque Laudo/R.J. y revisión médica parcial.
5. Reconciliar los 246 horarios `Teorico` y ejecutar el contraste de las 1.351 valoraciones.
6. Agrupar las correcciones validadas en una sola publicación. No desplegar ni considerar validada hasta la confirmación funcional del administrador.

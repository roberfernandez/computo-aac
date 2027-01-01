# Catálogo técnico SAP · Còmput AAC

Versión 0.1 (01/01/2027) — inventario de investigación; no es un catálogo oficial exhaustivo de TMB ni una versión del importador validada.

## Objetivo y alcance

Prioridad: reconocer automáticamente las circunstancias laborales nuevas y representarlas en el calendario, evitando revisiones repetidas y sin introducir errores de cómputo, nocturnidad, pluses o nómina. La seguridad de sincronización queda como línea independiente, no como prioridad de esta investigación.

Inventario inicial contrastado con siete ejercicios (2020–2026): 9.944 filas de actividad, 20 etiquetas distintas de actividad, 4 valores Phtd, 7 Wagetype y 24 ternas Wagetype/Tmtype/LongText. Los 55 registros de leyenda coinciden en Awart/Atext/Type. La muestra de 2026 es anterior a su cierre: actualizar el inventario con una extracción definitiva. No se publican JSON originales, fechas de jornadas, identificadores, anotaciones, valores individuales ni relaciones entre una actividad y una persona. Los listados son un vocabulario técnico, no un historial laboral.

## 1. Actividades (Campo4)

Las filas de ActividadCalSet contienen una descripción y, cuando corresponde, intervalos. No contienen Awart en las muestras examinadas. Conservar el texto literal; no asignar un identificador que no se haya recibido. Los siguientes conceptos son vocabulario para el contraste y la cobertura de pruebas, no una afirmación de que cada regla esté validada.

| Etiqueta SAP | Tratamiento o investigación |
|---|---|
| A disposició | Servicio normal; respetar intervalos. |
| Accidente | Identificar circunstancia diferenciada; no equiparar automáticamente a enfermedad. Verificar efectos. |
| Acompanyament mèdic fa | Acompañamiento médico familiar; verificar jornada completa/parcial y reglas aplicables. |
| Citación Empresa | Servicio normal; respetar intervalos. |
| Comp. Neg. Per. Anteri | Recuperación del período anterior; contabilizar duración real y ejercicio indicado. |
| Comp. Neg. Periodo Act | Recuperación del período actual; contabilizar duración real y ejercicio indicado. |
| Descanso Semanal | Descanso; contrastar base y actividad simultánea. |
| Especial COVID19 | Identificar etiqueta; comprobar régimen temporal y valoración; no generalizar. |
| Formación Profesional | Tramo propio computable; no confundir con comisión de formación. |
| Huelga Legal | Huelga completa o parcial según intervalos; aplicar reglas existentes y comprobar pluses. |
| Intervención | Permiso retribuido por intervención quirúrgica de familiar, según criterio acordado; comprobar variantes. |
| Laudo | Aplicar reglas existentes de laudo/MINI y comprobar límites de bloque. |
| No Presentado | Regla candidata confirmada por el propietario: jornada completa no trabajada, sin saldo ni primas, sin atribuir causa o sanción; revisar si hay valoraciones contradictorias. |
| R.J. | RJ; distinguir MINI, período, trabajo simultáneo y saldo. |
| Rebajado de Servicio | Identificar etiqueta; contrastar tratamiento según condiciones. |
| Revisión Médica Empres | Revisión médica de empresa; comprobar intervalo y reglas existentes; FM30 es candidato semántico, no vínculo demostrado. |
| Trabajo | Servicio efectivo; respetar base y tramos. |
| Vacaciones | Vacaciones; conservar descansos del período. |
| Vacación Period. ante. | Vacaciones período anterior; no deducir año exacto sin dato. |
| Vis.Médic Extern (SOE) | Identificar etiqueta; contrastar tratamiento y no fusionar automáticamente con otras visitas. |

La tabla recoge criterios acordados o hipótesis de investigación, no certifica que estén implementados todos ni cubiertas todas sus variantes. Auditar el código y sus pruebas individualmente.

## 2. Calendario teórico (Phtd)

- AGCG, AGCE: conservar código y horario teórico recibido; no inferir circunstancias reales.
- DCOM: descanso compensado como base.
- FEST: festivo del ciclo; no equivale necesariamente a festivo oficial.

## 3. Valoraciones (Wagetype / Tmtype / LongText)

Wagetype no es una clave suficiente por sí sola: hay reutilización de códigos. Conservar la terna y las unidades/signo. Ausencia de valoración no equivale a cero; solo una contradicción explícita permite declarar una diferencia.

| Wagetype | Tmtype (— = vacío) | LongText |
|---|---|---|
| 8710 | — | Plus Festivo Trabajado |
| 8711 | — | Prima Hora Nona |
| 8716 | — | Plus Convenio |
| 8716 | DCOM | DCOMs |
| 8716 | FEST | Festivos |
| 8719 | — | Plus Festivo Oficial |
| 8754 | — | Nocturnidad Variable |
| 8754 | DCOM | DCOMs |
| 8754 | DIUR | Horas Ordinarias Diurnas |
| 8754 | FEST | Festivos |
| 8754 | NOCT | Horas Ordinarias Nocturna |
| 8754 | ZAC | Cómputo periodo actual |
| 8798 | — | P.Festivo Trabajado E |
| 8798 | DCOM | DCOMs |
| 8798 | DIUR | Horas Ordinarias Diurnas |
| 8798 | FEST | Festivos |
| 8798 | NOCT | Horas Ordinarias Nocturna |
| 8798 | ZAC | Cómputo periodo actual |
| 8799 | — | P.Festivo Oficial E |
| 8799 | DCOM | DCOMs |
| 8799 | DIUR | Horas Ordinarias Diurnas |
| 8799 | FEST | Festivos |
| 8799 | NOCT | Horas Ordinarias Nocturna |
| 8799 | ZAC | Cómputo periodo actual |

## 4. Leyenda (Awart / Atext / Type)

La presencia en LeyendaCalSet no prueba una actividad efectivamente registrada ni su impacto. Las equivalencias de texto no demuestran que SAP envíe Awart en ActividadCalSet. Type agrupa conceptos distintos y no sirve como clasificador único.

| Awart | Atext | Type |
|---|---|---|
| #### | TRABAJO | Type10 |
| DCOM | DESC.COMPENSADO | Type02 |
| FEST | FESTIVO | Type12 |
| FM01 | ENFERMEDAD | Type03 |
| FM02 | H. EXTRAS DIURNAS | Type01 |
| FM04 | H. EXTRAS NOCTURNAS | Type01 |
| FM05 | FM DCOM C | Type18 |
| FM07 | FEST FM FIESTA PROPIA | Type18 |
| FM0K | LAUDO | Type16 |
| FM14 | VACACIONES | Type04 |
| FM17 | ACTIVIDAD SINDICAL | Type01 |
| FM18 | COMITÉ DE EMPRESA | Type01 |
| FM19 | COMITÉ SEG. E HIGIENE | Type01 |
| FM20 | COMITÉ FAS | Type01 |
| FM21 | COMISSIÓ CONVENI | Type01 |
| FM22 | OTRAS COMISIONES | Type01 |
| FM27 | COMISIÓN DE SERVICIO | Type01 |
| FM30 | REVISIÓN MEDICA EMP. | Type05 |
| FM31 | FORMACIÓN PROFESIONAL | Type17 |
| FM32 | COMISIÓN EXPLOTACIÓN | Type01 |
| FM33 | COMISIÓN MM Y TALLERES | Type01 |
| FM34 | COMISIÓN ADMINISTRACIÓN | Type01 |
| FM35 | HORAS SINDIC.CARG. EMPRES | Type01 |
| FM38 | DELEGADOS LOLS | Type01 |
| FM39 | REUNIÓN EJEC. SECC. SINDI | Type01 |
| FM44 | PERMISO MATERNAL | Type01 |
| FM53 | COMISIÓN VIVIENDA | Type01 |
| FM54 | VACACIÓN PERIOD. ANTE. | Type04 |
| FM55 | LACTANCIA | Type01 |
| FM56 | COMISIÓN PLAN PENSIONES | Type01 |
| FM57 | COMISIÓN DELEGADA | Type01 |
| FM58 | COMISIÓN DE HUELGA | Type01 |
| FM62 | HORAS TRIBUNALES | Type01 |
| FM65 | LIBER. COMITÉ DE EMPRESA | Type01 |
| FM66 | LIBER.SECCIÓN SINDIC. | Type01 |
| FM67 | LIBERADO FEDERACIÓN | Type01 |
| FM68 | SEG. Y SALUD (EMPRESA) | Type01 |
| FM77 | R.J. | Type01 |
| FM79 | R.J. ANY ANTERIOR | Type01 |
| FM82 | PERMISO PARENTAL | Type16 |
| FM90 | CITACIÓN JUDICIAL | Type05 |
| FM91 | VISITA MÉDICO EMPRESA | Type10 |
| FMAA | COMISIÓN DE FORMACIÓN | Type01 |
| FMAB | COMISIÓN INFRAESTRUCTURA | Type01 |
| FMAC | COMISIÓN ESTACIONES | Type01 |
| FMAD | COMISIÓN HORARIOS | Type01 |
| FMAE | COMITÉ VPT | Type01 |
| FMAF | COMISIÓN DE VACACIONES | Type01 |
| FMBB | COMISIONES VARIAS | Type01 |
| FMCA | &lt;sin descripción&gt; | None |
| FMCC | ASSESSORS CC | Type01 |
| FMCN | COMPUTO NEGATIVO P. | Type01 |
| FMCP | COMP. POS. PERIODO ACTUAL | Type11 |
| FMFI | &lt;sin descripción&gt; | None |
| FMJC | R.J TRABAJADO | Type01 |

## 5. Propuesta para investigar: reconocimiento adaptativo en el calendario

1. Normalización conservadora: variantes ortográficas, acentos, puntuación y alias explícitos; mantener texto y códigos originales. No eliminar palabras que distinguen el período o modalidad.
2. Diccionario versionado de conceptos canónicos y alias, con categoría, tratamiento por intervalo, reglas laborales por vigencia, evidencia y estado (observado, candidato, probado, validado por el propietario).
3. Para una circunstancia desconocida, analizar en conjunto base, descripción, intervalos, otras actividades, valoraciones explícitas y normativa aplicable. Comparar hipótesis con el motor real de Còmput. No forzar una coincidencia por suma.
4. Si existe una única equivalencia respaldada por una regla validada, resolver automáticamente el día. Si la circunstancia es identificable pero sus efectos no, mostrar su etiqueta en el calendario, conservar datos anteriores y distinguir "identificado, cálculo no confirmado" de "desconocido". Un candidato nuevo no debe cambiar saldos o nómina por sí solo.
5. Si varios tratamientos son posibles, agrupar la revisión por patrón o concepto, no por fecha. Una vez validada una regla general, reprocesar todas las ocurrencias compatibles, con vista previa, posibilidad de deshacer y protección de correcciones manuales.
6. Revisar el código real y las pruebas existentes; crear casos sintéticos de variantes nuevas, jornada completa/parcial, intervalos mixtos, recuperación de períodos distintos, festivo oficial/de ciclo y ausencia de valoración. Probar regresión de reglas históricas. No publicar cambios de comportamiento hasta validación expresa.

Pregunta para investigación externa (Perplexity): ¿qué arquitectura determinista o híbrida de reconocimiento semántico y validación por restricciones permite maximizar resolución automática de códigos/etiquetas desconocidos en un calendario laboral SAP sin confundir reconocimiento de una circunstancia con determinación de su impacto económico? Proponer algoritmo, esquema versionado, manejo de ambigüedad, reglas de abstención, pruebas y referencias técnicas públicas. No enviar extracciones individuales ni credenciales. No asumir que los códigos internos de TMB sean universales de SAP.

## Continuidad

- Referencias existentes: [candidata de interpretación](sap-interpretation-candidate.md), [importación](sap-calendar-import-pilot.md), [valoraciones comparables](sap-valoracions-comparables.md); investigación original #82.
- Pendiente: incorporar extracción de cierre 2026, auditar cobertura de cada concepto en el importador y contrastar conclusiones con usuario; integrar resultados externos como hipótesis, nunca como reglas validadas automáticamente.
- Este cambio es documental. No cambia código, permisos, calendarios, Supabase ni nómina. No incluye pruebas de ejecución de la aplicación.
## Candidata: comprobación de consumidor Nòmina y exclusión de etiquetas

CI 53190658938 del commit `99eacb2`: success. Se inspeccionó el consumidor real `roberfernandez/nomina`: `src/economics-v2.js` acepta métricas conocidas con unidad compatible aunque el estado laboral sea desconocido; `aggregateFacts` conserva los recuentos de días conocidos, pendientes y ausentes. `src/month-model-v3.js` usa las horas de nocturnidad redondeadas diariamente y no oculta un cero parcial. El consumidor actual descarta el campo adicional `source`; Còmput conserva esa procedencia en su exportación y comparador. No se modifica Nòmina ni se afirma una prueba funcional de ambos dispositivos.

Se admite el medio día de Plus Convenio explícito (0, 0,5 o 1). Para actividades no interpretadas se exige una única fila inequívoca por concepto: no se agregan filas potencialmente duplicadas, correctoras o contradictorias. Esto afecta exclusivamente a la nueva recuperación parcial, no a las reglas ya existentes. Pruebas sintéticas enmascaran ocho etiquetas conocidas sustituyéndolas por el código de leyenda observado o un código nuevo con la misma definición; sin esa definición deben permanecer pendientes. Se comprueba también el medio plus y la abstención ante varias valoraciones. Pendiente CI, pruebas reales y resolución de circunstancias que no tienen equivalencia establecida. No se publica producción.

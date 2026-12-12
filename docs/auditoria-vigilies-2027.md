# Auditoría de vísperas y previsión operativa de 2027

Fecha: 12 de diciembre de 2026. Código examinado: `dfc7bd69aadaca08b0812cdd3129bab631f9a894`.
Solicitud de Róber: investigar la causa y el alcance del 28/03/2027 antes de corregir nada.
Estado: investigación reproducida; sin cambios en cálculos, calendarios personales, SAP ni despliegue.

## Diagnóstico del caso indicado

El 29/03/2027 sí consta como festivo en `BARCELONA_HOLIDAYS[2027]`. Las catorce
fechas rojas de las cuatro páginas KLMN del PDF `Calendari_lletres_2027.pdf`
coinciden con esa lista. El reconocimiento del festivo del día siguiente está disponible.

La categoría del 28/03, sin embargo, es `DIUMENGE_CANVI_HORA`, de origen
`estimated`. En `estimatedCategory`, la condición de cambio de hora del domingo
devuelve su resultado antes de llegar a `holidays.has(tomorrowKey)`. Esa categoría
está asociada a `NORMAL`, mientras que una víspera de domingo usa `FESTIU_ESPECIAL`
y el horario de viernes/víspera. La marca informativa de cambio de hora excluye
indebidamente la condición de víspera en esta previsión.

| Perfil T8 de Róber, 85,81 % | Resultado actual | Referencia de víspera del propio motor |
| --- | --- | --- |
| Horario | 18:46–00:50 | 18:46–02:50 |
| Jornada | 6:04 / 364 min | 8:04 / 484 min |
| Cómputo horario | −0,64 h | +1,36 h |
| Horas ordinarias | 6,07 h | 8,07 h |
| Nocturnidad variable calculada | 2,83 h | 8,07 h |

La referencia se obtiene forzando únicamente la categoría en un entorno aislado,
con las tablas y funciones reales; no se ha aplicado al calendario de producción.
La diferencia de cómputo es 2 h. La nocturnidad arrastra una diferencia mayor por
la regla que ya utiliza la app cuando hay más de cuatro horas nocturnas. No se
ha cambiado ni confirmado ninguna regla nueva de Hora Nona: sigue pendiente
la respuesta de nóminas del asunto anterior.

Este módulo es idéntico al de `05a7d4f`, anterior a las fiestas de acompañamiento.
La actualización de descansos no introdujo esta clasificación.

## Alcance confirmado en 2027

Se han revisado las trece vísperas dentro de 2027 que preceden a las catorce
fechas rojas publicadas. El 31/12/2026 queda fuera de este año de análisis.

| Fecha con la colisión | Festivo siguiente | Letras con trabajo según las cuatro páginas base |
| --- | --- | --- |
| 28/03/2027 | 29/03/2027 | K y M |
| 31/10/2027 | 01/11/2027 | L y N |

En ambas fechas se reproduce la clasificación de domingo normal. La diferencia
entre ese horario y la referencia de víspera es de 120 minutos en los cuatro
contratos T8 fijos y en los cinco subturnos del 75 % estándar. El 75 % inverso
queda excluido. En estos domingos T8.4/T8.5 ya usan la jornada dominical normal
de 19:20–00:50, por lo que también resultan 120 minutos, no 152.

Las letras determinan quién trabaja ese día; la clasificación del tipo de jornada
se comparte entre perfiles. Una persona de otra letra con trabajo cambiado a
esas fechas también puede quedar expuesta. Descansos, ausencias o cambios
manuales explícitos pueden impedir que el error llegue a sus totales.
T1/T2/T4/T5 no presentan esta misma reducción de duración al cambiar entre las
dos categorías, según los horarios fijos actualmente modelados. No se ha
extrapolado el resultado a toda modalidad de jornada completa o contrato de verano.

## Problema más amplio de la previsión

La consulta pública de la fuente operativa devolvió 366 filas para 2024, 365
para 2025, 365 para 2026 y **cero para 2027**. Las 1.096 filas de 2024–2026
coinciden exactamente con el fixture auditado del repositorio.

Para un año futuro sin esas categorías la app utiliza `estimatedCategory`.
El PDF de descansos y festivos no sustituye al calendario operativo: no expresa
todas las clasificaciones de servicio, vísperas Non Stop extraordinarias o
tratamientos específicos de un festivo que cae en viernes o sábado.

Como comprobación de la fórmula —no de los resultados históricos guardados—,
se ha vuelto a calcular qué habría previsto para las 1.096 fechas conocidas.
En **22 fechas** produce horarios o resultados dependientes distintos de los
que genera la categoría operativa real, en los nueve perfiles T8 examinados.
Ejemplos representativos:

| Fecha | Categoría operativa real | Categoría que estimaría la fórmula |
| --- | --- | --- |
| 31/03/2024, víspera de Pascua | FESTIU_ESPECIAL | DIUMENGE_CANVI_HORA |
| 29/03/2024, viernes festivo | FESTIU_ESPECIAL | FESTIU |
| 12/10/2024, sábado festivo | DISSABTE | FESTIU |
| 16/08/2024 | VIGILIA_NON_STOP | DIVENDRES |
| 15/08/2025, viernes festivo | DISSABTE | FESTIU |
| 31/10/2026 | DISSABTE | DISSABTE_CANVI_HORA |

El primer ejemplo confirma que la fuente real ya resuelve correctamente una
colisión equivalente a la de marzo de 2027. Los años 2024–2026 con su fuente
operativa cargada utilizan esa fuente: estas 22 diferencias de simulación no
constituyen 22 errores demostrados en los calendarios personales de esos años.

En 2027 quedan señaladas para contraste operativo las siguientes seis fechas.
Son riesgos de extrapolación; no se declara un horario correcto sin su fuente.

| Fecha | Día civil | Letras base con trabajo | Categoría estimada actual |
| --- | --- | --- | --- |
| 01/01/2027 | Viernes | K y M | FESTIU |
| 26/03/2027 | Viernes | K y M | FESTIU |
| 01/05/2027 | Sábado | L y N | FESTIU |
| 11/09/2027 | Sábado | K y M | FESTIU |
| 24/09/2027 | Viernes | K y M | FESTIU |
| 25/12/2027 | Sábado | L y N | FESTIU |

También hay un defecto independiente en `isLastSunday`: acepta que el número
de día desborde al mes siguiente. En la exploración 2027–2030 marca el
31/03/2029 como sábado de cambio de hora usando el domingo 01/04/2029.
El calendario operativo de 2026 demuestra el mismo problema de la fórmula
para el 31/10/2026, que se evita al usar la categoría real de esa fecha.
No se declara aquí un error de abono por cambio de hora de 2027: haría falta
contrastar sus instrucciones de servicio, además de las fechas.

## Qué debe cubrir una futura corrección

1. Resolver la coexistencia de víspera y marca de cambio de hora, manteniendo
   la información de ambas. Corregir el orden de la previsión sin transformar
   todos los domingos de cambio de hora en vísperas.
2. Separar la condición de trabajo/descanso por letra, el festivo público y el
   tipo de servicio. Comprobar las categorías operativas de todo 2027 cuando
   estén disponibles en la fuente de la app; no inferirlas de los colores KLMN.
3. Revisar la regla de límite de mes y los viernes/sábados festivos, además de
   Non Stop especiales que no pueden deducirse de una lista fija.
4. Añadir comprobaciones de interacción de reglas en la previsión: Pascua +
   cambio de hora, víspera de Todos los Santos + cambio de hora, festivos en
   viernes/sábado, Non Stop, Nochebuena, fin de mes y cada perfil compatible.
5. Antes de publicar una corrección, medir sus cambios diarios, mensuales y
   anuales por letra y contrato, conservando las modificaciones personales.

## Reproducción y continuidad

`node scripts/audit-calendar-eves.mjs --live --output RUTA_AL_INFORME.json`

El script fija la fecha de análisis al 12/12/2026 para reproducir la previsión
futura observada, evalúa las funciones reales en un entorno aislado y usa el
fixture KLMN revisado para los días de trabajo. `--live` sólo hace consultas
GET públicas para contar y comparar las categorías operativas. La salida
completa incluye las 22 fechas, nueve perfiles por fecha y referencias de víspera.
No accede a perfiles personales, almacenamiento de usuarios ni datos de SAP.

Sólo se añaden este informe y el script de auditoría a una rama de investigación.
`main` y la aplicación publicada conservan sus cálculos. La fuente original del
PDF permanece en el adjunto del proyecto; su SHA-256 está en
`docs/calendaris-lletres-anuals.md`.

## Corrección autorizada — 12/12/2026

Róber ha autorizado implantar los cambios después de leer el diagnóstico.
El candidato da prioridad a la víspera festiva cuando coincide con el domingo
de cambio de hora. Conserva una marca informativa independiente en el calendario,
el detalle diario y la ficha del día. La exclusión de cambio de hora del análisis
de arrodoniment se mantiene, aunque la categoría de jornada pase a ser de víspera.

`isLastSunday` comprueba además que el domingo pertenece al mes solicitado;
el 31/03/2029 deja de clasificarse como cambio de hora. Los calendarios operativos
oficiales cargados conservan su prioridad sobre las estimaciones.

Las seis fechas de viernes/sábado señaladas en la auditoría y los servicios
Non Stop extraordinarios permanecen pendientes de su fuente operativa. No se
ha deducido un horario nuevo para esas fechas ni se presenta 2027 como un
calendario operativo completo. Las reglas de Hora Nona, descansos por letra,
contratos y abonos por cambio de hora no se modifican.

Pruebas nuevas: las dos vísperas y sus marcadores, el límite de mes de 2029,
los nueve perfiles T8 y cuatro letras, las 1.096 categorías históricas oficiales,
la prioridad de una futura fuente oficial, Non Stop, Nochebuena, otros domingos,
festivos todavía sin contraste, horarios personalizados, ausencias, exclusión
del arrodoniment y los horarios fijos a tiempo completo. El candidato queda
pendiente de la comprobación expresa de Róber después de publicarlo.

La comparación completa de los 365 días antes/después cambia únicamente las
categorías del 28/03 y del 31/10 de 2027. En las 36 combinaciones de nueve perfiles
T8 por cuatro letras, sin modificaciones personales, cambia una jornada de
trabajo por combinación: marzo para K/M y octubre para L/N. El aumento anual
es de 120 minutos de jornada y +2,00 h de cómputo en cada combinación. Para el
85,81 %, la nocturnidad calculada de esa jornada pasa de 2,83 a 8,07 h según
las reglas ya existentes. No es una nueva regla de abono.

Validación local del candidato: 76 pruebas superadas y una prueba opcional de
imagen privada omitida; las siete pruebas nuevas de previsión están incluidas
en la validación de PR. La comprobación de la fuente operativa histórica cubre
las 1.096 fechas sin modificar sus categorías. Las correcciones de víspera y
límite de mes eliminan dos discrepancias de la simulación histórica; las otras
20 no se han convertido en reglas nuevas sin datos de servicio de 2027.

## Marca vinculada al servicio del sábado — 12/12/2026

Róber ha confirmado que el aviso debe identificarse con el servicio continuado
del sábado que atraviesa la madrugada, aunque el cambio civil se produzca el
domingo. En 2027 se muestra en 27/03 y 30/10, sin aviso en 28/03 ni 31/10.

Se separa la presentación con `calendarServiceClockChange` y
`calendarServiceLabel`. Las tarjetas, el detalle diario y la ficha marcan
sólo el sábado. Las etiquetas generadas de domingo se presentan como domingo;
los códigos operativos originales y sus metadatos permanecen intactos.
Se conserva `calendarClockChange` para cálculos y exclusiones ya existentes:
no se modifica la jornada de víspera de 8:04, el +1,36 del 28/03 de Róber,
las reglas de abono, los horarios, los períodos ni los datos de SAP.

La regresión cubre los sábados y domingos de primavera/otoño de 2024–2027,
el límite de mes de 2029 y la conservación de la categoría, duración y saldo
de la víspera. Es una corrección de presentación, candidata hasta que Róber
confirme su funcionamiento. La comprobación local quedó interrumpida por
una reconexión del entorno; se usa la validación del repositorio para el candidato.

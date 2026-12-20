# Editor de ajustes de jornada · 20-12-2026

Estado: candidata publicada mediante PR #107 (merge `5b48bb6`, despliegue Pages
50622728341 en verde); pendiente de validación expresa de Róber.
Seguimiento: PR #107, `fix/simple-hour-adjustments`.
Referencia de partida: `07ac560` (main, importación de modalidades de festivo).

El editor conserva minutos como entrada inicial y añade horas/minutos con signo
u hora real de cada extremo. La hora real admite reloj civil y horas de servicio
24–47. Se ubica el reloj civil en la fecha más próxima al extremo previsto;
las horas extendidas fijan explícitamente el día siguiente. Se muestra el día
siguiente/anterior junto al resultado. El cálculo sigue usando los campos de
minutos existentes, incluidos saldos actual/anterior y ajustes de ambos extremos.
En selección múltiple se mantienen minutos y horas/minutos, aplicados al horario
propio de cada día; la hora real se introduce al editar una fecha individual.

Casos de referencia: salida prevista 00:50/24:50; 00:55 y 24:55 = +5 min;
03:00 y 27:00 = +130 min. Entrada antes aporta minutos positivos. Horas inválidas
bloquean el guardado; los límites de duración ya existentes siguen vigentes.

Se elimina Combinació aplicada y la explicación redundante. La categoría oficial,
la modalidad del plus festivo y el origen SAP quedan en Detalls avançats plegado.
La nota personal aparece vacía cuando solo existe procedencia SAP; al escribirla
se conserva la procedencia en el mismo registro, separada del comentario.
No se cambia la importación SAP ni la política de cálculo de nómina/pluses.

Validación local:
- 15 pruebas de relojes, ajustes y manejadores reales de componentes superadas.
- 244 pruebas obligatorias del flujo de PR superadas; una omitida por su condición.
- Compilación Next y ESLint sin errores (el repositorio conserva advertencias).
- La suite histórica completa arroja los mismos 11 fallos que main 07ac560,
  reproducidos en un worktree limpio: dos extractores antiguos de componentes,
  cuatro casos de nocturnidad, tres de calendario oficial, metadatos de preview
  y CSS que busca dist en un proyecto con exportación Next a out. Sin fallos nuevos.
- El chequeo TypeScript completo conserva errores previos fuera del editor;
  el build mantiene la política existente de ignorarlos. No se afirma que la
  compilación valide todos los tipos del repositorio.
- No se ha completado una prueba visual de navegador: Chromium instalado apunta
  a un ejecutable ausente. Se han probado los manejadores reales de entrada,
  conversión, cambio de modo y ambos extremos, además del cálculo y guardado.

La categoría, los pluses, los importes y la procedencia SAP siguen conservados.
La validación de uso en el dispositivo corresponde a Róber; no se marca validada
esta candidata hasta que la confirme. Comprobar 5 min, 24:55/00:55 y 27:00/03:00
al partir de una salida prevista 00:50, y reapertura de la fecha guardada.

## Texto de la opción · 20-12-2026

La opción pasa a mostrarse como «Ajustar la jornada (retard) / còmput per hores».
Es un cambio de presentación compartido por los selectores individual y múltiple.
No modifica los ajustes ni los datos existentes.

Consulta sobre «Festiu especial operatiu»: el código FESTIVO_ESPECIAL aplica
FRIDAY_EVE igual que VISPERA_MANUAL. Para T8 85,81 % es 18:46–02:50. Por indicación de Róber se retira de ambos selectores de Situació actual.
Se mantiene el código histórico y su cálculo. Al abrir una fecha que ya lo tenga,
el selector muestra la opción equivalente Vigília de festiu, sin reescribir los
datos guardados ni recalcular con una regla diferente.

Verificación del cambio de presentación: pruebas de idioma, ajustes por horas y
Hora Nona superadas. Pendiente de confirmación de Róber en el dispositivo.

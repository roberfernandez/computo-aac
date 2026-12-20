# Editor de ajustes de jornada · 20-12-2026

Estado: candidata en desarrollo; pendiente de validación expresa de Róber.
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

Pruebas iniciales: 12 pruebas de relojes/ajustes superadas; compilación Next OK.
Verificación completa y pruebas de interacción en curso. No se considera validada
por el usuario ni publicada mientras no se registre aquí el resultado.

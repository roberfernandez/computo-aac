# Modalidad diaria de festivo oficial en la importación SAP

La importación conserva officialHolidayMode a partir de las unidades diarias explícitas de Plus Festivo Oficial y P.Festivo Oficial E. La modalidad proporcional y la modalidad E se mantienen diferenciadas. P.Festivo Trabajado E es otro concepto y no sirve para deducir esta modalidad.

Solo se asigna una modalidad cuando el saldo de unidades es exactamente uno en un concepto y cero en el otro, existe actividad compatible y no hay incidencias de interpretación de la jornada. No se deduce E de la duración, del porcentaje contractual ni de una valoración ausente.

Una contradicción en unidades o actividad deja pendiente ese detalle sin reclasificar una jornada conocida. La comparación del calendario muestra las modalidades explícitamente. Las reglas generales de cálculo de pluses no se alteran.

91 pruebas locales superadas, incluida la reproducción de la pérdida de modalidad al exportar los hechos laborales y su contraste posterior. Las coincidencias de modalidad se basan en la evidencia SAP usada para importar, por lo que no constituyen una validación independiente de esa evidencia. Pendiente de validación del piloto en dispositivo.

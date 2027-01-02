# Candidata: detalle retributivo y saldos de vacaciones (02/01/2027)

Base: d2f190f. Cambios autorizados por Róber el 02/01/2027.

- Resumen mensual: Diumenges treballats (Plus Festiu), contador existente, sólo visible si distinto de cero.
- Detall diari: siete nuevas columnas (total 14); no duplica Jornada. Ceros visibles, Pendent si faltan evidencias. Los conceptos de Nòmina reutilizan fechas de calculateEntitlement, sin fórmulas nuevas de remuneración. En períodos incompletos, las columnas dependientes del resultado mensual pueden quedar pendientes.
- Previsió del còmput anual: sustituye cuatro casillas antiguas por vacaciones del ejercicio y pendientes del ejercicio anterior (vacaciones y cómputo positivo por separado). Vacaciones anteriores hasta 31/03 inclusive, cómputo positivo anterior hasta 30/04 inclusive. No FIFO ni arrastres de otros años. Muestra caducado sin modificar los calendarios históricos.
- SAP: contingente con origen identificable, derecho/asignación/restante de SAP separados de días identificados en el calendario; evita descontar dos veces fechas que SAP ya incluye. Si no consta cuota inequívoca, previsión de 22 días sólo con calendario completo; si el saldo o la cobertura no se puede determinar, Pendent. No se inventan cuotas ni se suben datos privados a GitHub.
- Datos: lectura de extracciones privadas existentes y calendarios adyacentes, sin modificar claves, datos, motor retributivo o reglas históricas de compensación. La opción de contrato de verano conserva sus casillas propias. Los saldos de cómputo son previsiones con las reglas y perfil existentes; no hay historial contractual por ejercicio confirmado.
- Pruebas nuevas en tests/monthly-pay-concepts.test.mjs. Verificar CI, compilación y publicación antes de prueba visual del usuario. Estado: candidata sin validar. En particular comprobar el caso real de vacaciones pendientes 2026 y 2027, así como una asignación manual y otra importada de SAP.

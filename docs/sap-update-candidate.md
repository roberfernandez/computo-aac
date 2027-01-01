# Candidata: actualización SAP multianual y mejoras de interpretación

Base: 087b562, prueba real 8/8 completada en primer plano. La versión actual conserva dos REVISAR y la auditoría laboral aún no ha terminado. No implica validación de la candidata.

## Primer cambio
- Botón habitual SAP abre el selector compartido de ejercicios (2020–actual) en Android/Windows con puente; inicialmente solo el ejercicio visible. Recuperación privada sin puente conserva el flujo previo.
- Bienvenida y reapertura manual usan el mismo selector; al abrirlo reinician la selección. No se inicia otra cola mientras una está pendiente. Importaciones existentes conservan el flujo selectivo, copias y comprobación de concurrencia.
- Incluir pruebas de cola en CI y comprobar la conexión del botón al selector.

## Pendiente en esta candidata
- Recuperación explícita de cómputo parcialmente solapada con el tramo Trabajo: corroborar la duración completa con valoraciones, sin duplicar horas ordinarias.
- No Presentado: situación diferenciada, efectos cero confirmados por el propietario; no aplicar ceros por ausencia de filas a otras actividades.
- Interpretación parcial de conceptos desconocidos: aprovechar valoraciones inequívocas sin inventar ni ocultar campos pendientes.
- Investigar reanudación tras suspensiones, sin relanzar SAP en segundo plano ni duplicar escrituras.
- Auditar resultados y validar manualmente. Historial contractual queda aparte (#132).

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

## Segundo cambio: No Presentado y leyenda
- No Presentado se modela como situación propia (NO_PRESENTADO), no trabajada, sin saldo ni primas de servicio. Regla limitada a actividad exclusiva de jornada completa con base AGCG y sin valoraciones no nulas contradictorias. Mantiene la base teórica. Nòmina recibe la actividad y métricas de horas/primas cero; no se introduce una deducción salarial mensual sin regla de liquidación validada.
- Leyenda inequívoca de código no clasificado conserva la descripción y código literal; las revisiones surgidas en la clasificación también guardan las valoraciones independientes. Nunca equiparar una etiqueta desconocida a una conocida solo por color o tipo.
- Pruebas sintéticas en importador, motor y exportación laboral, no contienen datos de usuarios. Pendiente CI, contrastes reales y auditoría de la deducción salarial en Nòmina. No se toca Supabase ni la APK.

## Tercer cambio: recuperación de inicio corroborada
- Solo período actual, anotación única hasta inicio teórico, trabajo continuo hasta fin teórico, y valoraciones ordinarias y saldo con terna explícita comparable con servicios normales dentro de 14 días. Referencias discrepantes o ausentes, gaps, o cuenta anterior conservan REVISAR. No duplicar horas ordinarias; reutiliza la representación existente de recuperación.
- La ventana de 14 días y tolerancia de un centésimo (diferencia entre valores redondeados) son decisiones conservadoras de la candidata, no reglas laborales universales. Si no basta la evidencia, no se fuerza la clasificación.
- Pruebas sintéticas de aceptación y cinco contraejemplos. Pendiente CI y comprobación con el JSON real local de 2024.

## Cuarto cambio: reanudación en primer plano
- La cola no consume el marcador ni lanza el puente mientras el documento está oculto o ya hay una operación en curso. Al recibir focus, pageshow o visibilitychange visible, vuelve a comprobar hidratación, cuenta, año, estado de sincronización e intención. Si el ticket se recibe mientras la pestaña está oculta, se conserva el marcador y se detiene el lanzamiento.
- Protege contra doble lanzamiento dentro de la misma pestaña. La vuelta de SAP también vuelve a comprobar la intención en esos eventos.
- Si Android elimina el proceso, se pierde el marcador de sesión o vence la intención, sigue disponible Reprendre desde el checkpoint por cuenta; no se garantiza que Android termine una extracción suspendida. No se toca el APK y no se cambia la semántica de escritura CAS ni se inventa una confirmación tras un commit interrumpido.
- Pruebas VM de pestaña oculta/visible, doble llamada, año incorrecto, y bloqueo durante otro lanzamiento. Pendiente prueba real de alternancia y CI.

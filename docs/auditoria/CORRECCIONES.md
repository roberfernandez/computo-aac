# Candidata posterior a fba58ed

Sin validar. Solo rama de auditoría. Sin migraciones aplicadas.

## 1. Titular

Cada documento fija una identidad verificada y separa claves, colas, copias y marcadores por cuenta. Al cambiar o expirar el token se exige recarga. Una sesión ausente usa un espacio de invitado independiente, compartido por los invitados del navegador. La apertura con sesión requiere conexión. Las claves antiguas quedan intactas y sin importar. Antes de desplegar hace falta recuperación explícita con identificación del titular y copia externa, además de revisar consumidores locales de Nòmina. No usar la separación lógica como defensa frente a scripts del mismo origen.

Prueba con node tests/account-scope.test.mjs. Para revertir, conservar las claves nuevas, aislar primero el navegador de la sincronización y revertir el commit en una copia. Volver a la versión antigua reactiva los riesgos de colas compartidas.

## 2. Borrados y espacio

Se reserva la cola antes de borrar, incluso antes de vaciar la interfaz. Una confirmación de nómina directa sustituye un borrado anterior de la misma pestaña y conserva uno más reciente. Un borrado remoto incompleto con contraparte local bloquea el par. Los 29 casos de payroll-sync pasan localmente. localStorage no ofrece transacciones entre pestañas ni garantiza supervivencia ante cierre forzado. Conservar copias divergentes hasta disponer de recuperación y retención acordadas. Revertir el commit aislado solo con las colas preservadas.

## 3. Concurrencia

El cliente candidato necesita computo_calendar_commit con revisiones para ambos registros y borrado conjunto. Sin RPC o ante conflicto mantiene pendientes y falla sin upsert individual. La comparación del GET incluye revisiones aunque los bytes no cambien. Los dobles de prueba ahora responden con dos sellos y la baja anual prueba las dos claves. Repetir node tests/payroll-sync.test.mjs. No desplegar antes de coordinar servicio, migración y retirada de clientes antiguos. Los conflictos aún necesitan resolución asistida, sin sustituir el contenido local a ciegas. El control de revisiones cubre el par, no perfiles ni hechos derivados. Reversión solo en copia offline mediante git revert del commit, conservando los pendientes.

## 4. Laboratorio SQL y SAP

En PostgreSQL 19 local vacío con pg, ejecutar node experiments/auditoria-v3/swap.cjs /tmp/directorio-socket y postgres.cjs en las mismas condiciones. Ambos revierten la transacción. La prueba de control reproducía 42501. La variante usa una función de propietario sin inicio de sesión, restringe las copias SAP, conserva aprobación y titular, devuelve dos revisiones e impide llamadas directas al auxiliar. La interfaz exige sellos tras el intercambio. Sin ellos avisa de recarga tras un posible cambio ya guardado. Quedan por revisar la RLS efectiva, límites del histórico y que SAP aplique todas las comprobaciones semánticas de la RPC conjunta. El rol y las políticas de ensayo no son una migración. Descartar el clúster de pruebas y revertir este commit para deshacer la variante.

## 5. Contrato económico

El productor conserva versión 1 y añade kind partial. Ejecutar node experiments/nomina/contrato.cjs /ruta/original /ruta/parcheada sobre 61abe85 y la misma revisión con parcial.patch. Ambos módulos son reales. El antiguo sigue mostrando cero, el candidato conserva 315 minutos e importe desconocido. Pasan 14 pruebas del productor y 137 del consumidor parcheado. No liberar con consumidor antiguo. Revertir el commit del productor y descartar la copia temporal de Nòmina. No se modificó su repositorio.

## 6. Históricos y pruebas

node experiments/audit-sync/baseline.mjs compara 33.241 jornadas AGCG sin especial con 3171600 en 13 perfiles de 2020 a 2026. Coinciden. Para 2020–2023 se recorren fechas sin inventar categorías oficiales. El 30/10/2021 T8 al 85,81 % tiene respaldo documental de 530 minutos y 2,12. El sábado ordinario de 1,79 solo se compara con categoría sintética explícita. El 23 carece de categoría diaria histórica. La prueba complementa autumn-clock con un cálculo sin intervalo SAP inyectado. No extrapolar a todos los perfiles ni aceptar los 170 minutos de Nochebuena sin justificante. No se alteran las fórmulas ni las comparaciones históricas que fallaban.

El arnés SAP anterior carecía de sesión actual y de sellos de respuesta. Fallaban tres casos de éxito al exigirlos. Se añadieron ambos al doble y pruebas negativas de sesión cambiada y respuesta antigua. Pasan los nueve casos. Para revertir estas ampliaciones basta revertir el commit de pruebas.

## 7. Origen y navegador

La compilación estática de Next y la de vinext finalizaron. Con Playwright y WebKit 26.5, ejecutar python experiments/audit-sync/webkit.py tras npm run build. Todas las rutas se interceptan. El perfil móvil iPhone 13 mostró los controles de invitado sin desbordamiento horizontal y retiró los campos al cambiar el token desde otra pestaña. Es emulación en Linux. Faltan iOS físico, suspensión, cuota real y caducidad en segundo plano. La prueba adicional de sesión y sincronización importa ambos módulos reales con transporte simulado. No hubo envíos ajenos al pasar de A a B.

El análisis de out/index.html y out/revisio/index.html detectó seis bloques inline por página, ningún manejador HTML y ninguna CSP meta. No se consultaron cabeceras reales. El mismo origen permite a otros scripts leer las claves pese al prefijo. Hace falta revisar todas las aplicaciones del origen, evaluar aislamiento y preparar hashes CSP para cada compilación antes de cualquier despliegue. No se cambió la política del servidor.

Los arneses de ajustes por horas, calendario de letras y períodos ahora extraen las mismas funciones desde AccountHome. Home es el control previo de sesión. Se mantienen las aserciones. Las tres suites pasan por separado. Reversión de las pruebas mediante git revert de este commit, sin efectos sobre datos.

## 8. Segunda revisión de la candidata

Se reprodujeron dos casos adicionales tras los cambios. Una cola dañada se interpretaba como vacía. Un rechazo de la RPC del calendario interrumpía incluso la recepción del perfil independiente. Ahora se detiene la reconciliación ante una cola ilegible y se aísla el par rechazado durante la pasada. Un 403 deja error visible y conserva los dos pendientes sin repetir la petición por cada miembro. Pasan 34 pruebas en tests/payroll-sync.test.mjs. Para revertir, guardar una copia privada antes de retirar este cambio. Una cola ilegible necesita recuperación manual.

La revisión la realiza el mismo asistente con casos separados y contraste con la auditoría externa de fba58ed. Falta un revisor independiente de esta nueva candidata.

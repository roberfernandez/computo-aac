# Archivo técnico experimental

Copias de trabajo saneadas. Sin despliegue. Los dominios .invalid, los identificadores de sesión y las claves de prueba impiden usar la configuración original. Las fichas de iOS se conservan como referencia histórica. No instalar ni conceder permisos usando estas copias. Las fechas identificativas del ejemplo de huelga se sustituyeron por fechas sintéticas. Se guardan los originales TypeScript como .ts.txt para excluirlos de la compilación.

SHA-256 calculado al recibir los archivos, sin firma ni huella previa independiente.

| ZIP | SHA-256 | Pruebas acumuladas superadas |
|---|---|---|
| v1 interno | 7d35006c005274a0358d9edcd8d88a83459e8c30ffe454d0042be8af58f112dc | 35/35 |
| v2 interno | 4ecad57df89bf007f605e4a36623b2d82a166bd35ca4a2869b9141465f19afaf | 56/56 |
| v3 recibido | d9a824a1802f7ce38c02d422bf3c52c544e824f14099a39c5570bbaa45bc6f0e | 80/80 |

Ejecutar npm test desde cada directorio de versión. Las suites se ejecutaron por archivo con Node 24. Varias pruebas reproducen defectos. El blob de computo-sync.ts de v3 coincide con 566442ee44f510bc297d61f6c302a19e9c44f643. Los ZIP, informes originales y registros quedan fuera del repositorio público. Las candidatas internas de v3 no acreditan las dos fases posteriores.

postgres.cjs requiere el módulo pg y un clúster PostgreSQL desechable vacío con socket privado bajo /tmp. Ejecutar node postgres.cjs RUTA_SOCKET. Simula identidad y aprobación en una transacción que revierte al terminar. No ensaya políticas de acceso reales.

## Cotejo de los adjuntos independientes

Los adjuntos zip.zip (12 entradas) y zip-v2.zip (24 entradas) coinciden byte a byte con los históricos v1 y v2 del ZIP v3. Coinciden también las huellas SHA-256 anteriores y todas las entradas superaron la lectura con comprobación CRC. Ambos archivos aportan el mismo material ya archivado. Siguen pendientes los paquetes de las fases candidatas 1 y 2.

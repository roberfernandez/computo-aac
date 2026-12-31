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

## Reconstrucciones de Perplexity

Se comprobaron los CRC y las huellas SHA-256 comunicadas para los adjuntos. Las dos suites pasaron tanto en el emulador recibido como con las dependencias saneadas. Estos resultados no permiten atribuirles las pruebas históricas de las fases originales.

| Paquete reconstruido | SHA-256 | Resultado |
|---|---|---|
| computo-fase1-candidata.zip | ece8bf9a2ed94bc39e12f21cd6da1d8f11ef5ff3b02c646286e369bdda6923a5 | 7/7, dos reproducciones del fallo y cinco pruebas de la candidata |
| computo-fase2-candidata.zip | 6137d8a390b144a4fbdec97606a17fc11a2d4acb4a76c39dd230da61dca65b57 | 10/10 en el emulador |

Desde este directorio ejecutar por separado:

    node v3/real/computo-sync.fase1.test.mjs
    node v3/real/candidate-sync.test.mjs

Fase 1 aporta el módulo y el diff de candidate/computo-sync.fase1 y su prueba. Se reutiliza el arnés de v3. La aplicación conserva 09d3a87 porque además protege ediciones durante el envío. El código de la reconstrucción puede volver a marcar una escritura tras un borrado concurrente.

El código, diff, pruebas, arnés y SQL de fase 2 coinciden byte a byte con los del ZIP v3 antes de sanearlos. Sus diez pruebas ya forman parte de las ochenta. No duplicar el código ni aplicar el SQL. La ruta pushBundle llama a la RPC incluso sin base guardada. writeBase silencia el error de cuota, lo que permite una fusión posterior sin base fiable. La respuesta puede sobrescribir ediciones posteriores al envío. El emulador devuelve 409 para conflictos mientras el SQL arroja P0001. No se debe presuponer la equivalencia del transporte.

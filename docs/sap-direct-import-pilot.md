# Importación directa SAP · candidata del piloto

Al pulsar Importar calendari de SAP TMB sobre un año vacío se reconstruye, guarda en la cuenta privada y abre el calendario sin una segunda confirmación. Si ya hay una extracción anual disponible se utiliza. Si no, el puente obtiene los datos y la importación continúa al regresar.

La petición explícita se conserva durante veinte minutos en almacenamiento del navegador. Está vinculada al usuario y al año y no contiene datos SAP ni credenciales. Permite continuar cuando Android devuelve el resultado a otra pestaña. Se consume una sola vez. Se puede cancelar mientras espera. No se importa al consultar datos sin esa petición.

El guardado espera la sincronización del vaciado previo y mantiene las comprobaciones de concurrencia del navegador y del servidor. Una actualización de datos de un año existente no autoriza sustituirlo. La sustitución y la restauración siguen requiriendo confirmación y copia privada. El acceso sigue restringido al piloto.

La oferta opcional de transferir la extracción completa queda dentro de las opciones avanzadas, diferenciada de guardar el calendario importado. No se solicita otro guardado después de importar.

87 pruebas locales superadas. Se cubren importación sin diálogo, retorno de Android, extracción anterior, cuenta/año distintos, caducidad, cancelación, fallos de guardado y cambios concurrentes. Pendiente de validación del piloto en dispositivo. No se ejecutan importaciones sobre cuentas reales durante estas pruebas.

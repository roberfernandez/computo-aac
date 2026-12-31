# Candidata posterior a fba58ed

Sin validar. Solo rama de auditoría. Sin migraciones aplicadas.

## 1. Titular

Cada documento fija una identidad verificada y separa claves, colas, copias y marcadores por cuenta. Al cambiar o expirar el token se exige recarga. Una sesión ausente usa un espacio de invitado independiente, compartido por los invitados del navegador. La apertura con sesión requiere conexión. Las claves antiguas quedan intactas y sin importar. Antes de desplegar hace falta recuperación explícita con identificación del titular y copia externa, además de revisar consumidores locales de Nòmina. No usar la separación lógica como defensa frente a scripts del mismo origen.

Prueba con node tests/account-scope.test.mjs. Para revertir, conservar las claves nuevas, aislar primero el navegador de la sincronización y revertir el commit en una copia. Volver a la versión antigua reactiva los riesgos de colas compartidas.

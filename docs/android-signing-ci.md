# Pont TMB Android · continuidad de firma

Actualización del 18 de diciembre de 2026 para #82 y #83.

La identidad original de 0.3.2 se ha recuperado en una copia privada y verificado mediante firma de prueba y comparación con el certificado de la APK de 5cd483f. No publicar el material de recuperación, ni siquiera en archivos de código o registros.

El flujo operativo de referencia es [Pont TMB Android · controlled build](https://github.com/roberfernandez/computo-aac/actions/workflows/pont-tmb-controlled.yml) en main. El cambio edf3607 fija como fuente la revisión 42d70f8 del piloto, sin fusionarlo. [Ejecución sin firma](https://github.com/roberfernandez/computo-aac/actions/runs/50345730275) correcta. Pasaron 19 pruebas y se verificó la identidad de paquete y versión de la candidata 0.3.3, código 8. Sigue pendiente la validación del propietario.

## Operación

1. Configurar el entorno de Actions pont-tmb-signing restringido a main, con revisión del propietario. Cargar allí el almacén original protegido de nuevo y su contraseña mediante el procedimiento privado. Mantener una copia de recuperación privada independiente.
2. En Actions elegir el flujo controlado en main. La opción de firma está desactivada por defecto. El trabajo de firma se ejecuta por separado, sin checkout de código del piloto. Solo una firma coincidente permite generar el artefacto firmado.
3. No ejecutar el flujo alternativo build-sap-android.yml de esta rama. Antes de integrar #83 retirar ese flujo duplicado y revisar la referencia de fuente en el flujo controlado. Para cada nueva candidata fijar explícitamente el commit y actualizar las comprobaciones de versión. Nunca generar una identidad alternativa.
4. Pendiente la carga de secretos y el ensayo firmado. Mantener la instalación existente y el canal de retorno hasta que el propietario confirme el funcionamiento.

## Nombres de secretos del entorno

| Secreto | Contenido |
|---|---|
| `TMB_SAP_KEYSTORE_BASE64` | Almacén PKCS12 original codificado en Base64, sin saltos de línea |
| `TMB_SAP_STORE_PASSWORD` | Contraseña del almacén |
| `TMB_SAP_KEY_ALIAS` | Alias de la clave; si se omite, el script usa `androiddebugkey` |
| `TMB_SAP_KEY_PASSWORD` | Contraseña de la clave, solo si es distinta de la del almacén |

No guardar el almacén, las contraseñas ni sus valores Base64 en Git, Issues, artefactos, logs o documentación.

## Identidad de firma obligatoria

La APK 0.3.2 instalada utiliza el certificado SHA-256:

`078c97340b7358c2272d74db0187a3aa38631eeb752d616f8a162e5c756b3c3f`

El workflow compara la firma de la nueva APK con esta huella y falla si no coincide. Así se impide publicar por error una actualización que Android no aceptaría sobre la instalación existente.


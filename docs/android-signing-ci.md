# Pont TMB Android · continuidad de firma

Actualización del 18 de diciembre de 2026 para #82 y #83.

La identidad original de 0.3.2 se ha recuperado en una copia privada y verificado mediante firma de prueba y comparación con el certificado de la APK de 5cd483f. No publicar el material de recuperación, ni siquiera en archivos de código o registros.

El flujo operativo de referencia es [Pont TMB Android · controlled build](https://github.com/roberfernandez/computo-aac/actions/workflows/pont-tmb-controlled.yml) en main. El cambio edf3607 fija como fuente la revisión 42d70f8 del piloto, sin fusionarlo. [Ejecución sin firma](https://github.com/roberfernandez/computo-aac/actions/runs/50345730275) correcta. Pasaron 19 pruebas y se verificó la identidad de paquete y versión de la candidata 0.3.3, código 8. Sigue pendiente la validación del propietario.

## Operación

1. Configurar el entorno de Actions pont-tmb-signing restringido a main, con revisión del propietario. Cargar allí el almacén original protegido de nuevo y su contraseña mediante el procedimiento privado. Mantener una copia de recuperación privada independiente.
2. En Actions elegir el flujo controlado en main. La opción de firma está desactivada por defecto. El trabajo de firma se ejecuta por separado, sin checkout de código del piloto. Solo una firma coincidente permite generar el artefacto firmado.
3. No ejecutar el flujo alternativo build-sap-android.yml de esta rama. Antes de integrar #83 retirar ese flujo duplicado y revisar la referencia de fuente en el flujo controlado. Para cada nueva candidata fijar explícitamente el commit y actualizar las comprobaciones de versión. Nunca generar una identidad alternativa.
4. Pendiente la carga de secretos y el ensayo firmado en Actions. Mantener la instalación existente y el canal de retorno hasta que el propietario confirme el funcionamiento.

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


## Recuperación y comprobación del 18 de diciembre

La copia de recuperación privada se conserva fuera de GitHub, en los archivos privados del propietario. El procedimiento privado configurar_firma.py lee el archivo de respaldo original sin ejecutar su código, verifica que la clave firma un reto y compara el certificado con la huella de referencia. Vuelve a proteger la misma clave con una contraseña aleatoria y comprueba el resultado en memoria. Nunca adjuntar el archivo fuente de recuperación, ni la contraseña, ni el almacén a incidencias, artefactos, chats o commits.

Para recuperar el servicio tras perder los secretos, obtener la copia privada y el procedimiento del propietario en un entorno de confianza. Verificar el propietario del repositorio y las restricciones del entorno pont-tmb-signing a main. Usar GitHub CLI autenticado con autorización temporal. Configurar únicamente los dos secretos obligatorios del entorno por entrada estándar. Si ya hay secretos, revisar la situación antes de sustituirlos. No se puede descargar una copia del almacén a partir de los secretos de Actions. Conservar la copia original privada independiente. Ejecutar el flujo controlado desde main con la opción de firma y verificar el certificado y el paquete antes de distribuir.

La candidata 0.3.3 se compiló y firmó por separado en Work con las fuentes Android de 42d70f8, 19 pruebas correctas. APK SHA-256 6400865f699aa533f7e53ceeaff5077b222ea95802413aa1adea6825b87d2b01. apksigner verificó las firmas v2 y v3 tanto de la APK original 0.3.2 como de la candidata, con el mismo certificado y paquete. Código de versión 7 → 8. La compilación firmada en Actions queda pendiente. No está validada en dispositivo.

Bloqueo de instalación para uso habitual: el receptor web en producción solo admite el protocolo anual v1. El puente candidato utiliza v2 para el año. Antes de instalar sobre la versión habitual se debe validar un receptor compatible con ambos formatos y preservar la sincronización existente. No fusionar el piloto automáticamente.

## Candidata 0.3.6 en la PR 109

El flujo alternativo se ejecutó por error. La primera ejecución se detuvo al preparar el SDK y la segunda por falta del secreto del almacén. Ninguna llegó a firmar. Se retiró ese flujo de la candidata. El flujo controlado permite en la rama de la PR únicamente compilación sin firma. La firma permanece restringida a main con el entorno pont-tmb-signing.

[Compilación controlada sin firma](https://github.com/roberfernandez/computo-aac/actions/runs/53004151001) desde c662eb5b61716ca8801b146ce3e91bef45131531. Paquete cat.tmbagent.sapwebviewprobe, versión 0.3.6, código 11. El ejecutor verificó la alineación, el manifiesto y la igualdad del lector incluido con el del commit. SHA-256 sin firma e59b8a742fabd9d2fa0dccc6ca93d76f8c6b2c8060c1176b0f409f17e686385b. El artefacto temporal no es instalable.

Para continuar se necesita autorización para llevar solo la actualización del flujo controlado a main y verificar el entorno de firma del propietario. Revisar antes el despliegue de Pages asociado a main. No incorporar toda la PR para firmar. Confirmar huella del certificado, firmas v2 y v3 y contenido del binario antes de ofrecer la actualización. Mantener el enlace público de 0.3.5. Si Android rechaza la actualización, detener la prueba sin desinstalar. No se presupone que una instalación posterior permita volver a una versión inferior.

La prueba corta se inicia desde Còmput. Mantener visible el aviso del portal y, tras el retorno, volver a la actividad del puente desde recientes para comprobar la fecha. Con el receptor nuevo comprobar también la fecha en la tarjeta de octubre. No es necesario importar el año. Prueba real pendiente.

## Resultado del flujo controlado en main

El cambio e12d40f actualiza solo el procedimiento de compilación y firma. Sustituye la variante de prueba anterior y restringe los dos trabajos a main. La [ejecución manual 53004706989](https://github.com/roberfernandez/computo-aac/actions/runs/53004706989) reprodujo la misma huella sin firma. El trabajo aislado se detuvo por ausencia de STORE antes de leer el certificado. El flujo no distribuye la APK firmada. Pages permaneció en 776ae5d.

Antes de restaurar los secretos del entorno pont-tmb-signing, limitarlo a la rama main y configurar revisión del propietario. En esta revisión GitHub informó de que no había reglas de protección. Restaurar los secretos desde la copia privada siguiendo la guía anterior y repetir el trabajo fallido. Para entregar el binario se deberá acordar un canal privado.

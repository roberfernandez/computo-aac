# Android SAP bridge: firma y compilación en GitHub Actions

La compilación Android debe ejecutarse en GitHub Actions. El PC del usuario no forma parte del proceso habitual de compilación ni de publicación.

## Flujo

Workflow: `.github/workflows/build-sap-android.yml`

- Se inicia manualmente desde **Actions → Build signed SAP Android bridge → Run workflow**.
- Descarga las dependencias Android fijadas por SHA-256.
- Ejecuta las pruebas del puente.
- Compila la APK desde el código del repositorio.
- Verifica versión, código y certificado antes de publicar el artefacto.
- Publica únicamente la APK; nunca publica el almacén de firma.

## Secretos necesarios

Configurar una sola vez en **Settings → Secrets and variables → Actions → New repository secret**:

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

## Estado de recuperación

El código y la APK 0.3.2 están en el repositorio, pero el certificado público incluido en la APK no permite reconstruir la clave privada. El almacén original debe recuperarse de una copia privada preexistente antes de configurar los secretos. No sustituirlo por una clave nueva ni desinstalar la aplicación instalada para sortear esta comprobación.

Hasta recuperar la clave, el workflow queda preparado pero no se puede ejecutar con éxito. La APK 0.3.2 instalada no se modifica.

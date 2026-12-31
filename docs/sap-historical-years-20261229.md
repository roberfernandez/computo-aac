# SAP · ejercicios históricos · 29/12/2026

Róber comprobó que tras actualizar los ejercicios 2025 y 2024 se habilitó el contraste del calendario. La consulta 2023 devolvió `invalid-period`, originado en `sap-admin-ticket` antes de contactar con SAP. Autorizó ampliar el intervalo.

Cambio mínimo: límite inferior 2024 → 2020, coherente con `lib/sap-comparison.js` y `lib/sap-cloud-sync.js`. Se mantiene el límite superior del año UTC actual, la comprobación de cuenta aprobada, identidad, firma, expiración y alcance. No se toca la APK, Windows, calendarios, tablas ni Nòmina.

Commit de producción: dcde49c4d1f9f2194717c473a33b65b65d512751. Supabase Edge Function `sap-admin-ticket` v5 ACTIVE, publicada y verificada por lectura comparando todos sus archivos con GitHub; misma configuración JWT que v4 (autenticación interna al emitir). Cuatro pruebas locales sintéticas superadas sobre el blob exacto de producción: años 2020–2026, firma y titular, rechazos de años/alcances inválidos, autorización y cambio a 2027. Se añade regresión al fichero existente de tests. No se ejecutó toda la suite ni una extracción autenticada real.

Estado: desplegado, candidato pendiente de validación por Róber. Probar 2023 desde Còmput > Actualitzar dades de SAP TMB, conservar calendario existente; comprobar año de retorno y contraste. Si SAP no contiene todo el año, registrar el error sin asumir ausencia de datos parciales. 2027: comprobar disponibilidad real del calendario y valoraciones en enero. Reversión: restaurar el blob anterior d7ab6da7aab390ac0348f4cc73fe4b6ebfb7cf23 y desplegar con las otras dependencias y configuración intactas.

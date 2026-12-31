# Còmput–SAP · Acceso de compañeros · 24/12/2026

## Alcance autorizado
Róber confirma que el flujo Android/SAP que usa como administrador funciona. Solicita abrir el mismo flujo a todos sus compañeros y mostrar NOU en la tarjeta de Còmput AAC cuando esté disponible. No se rehace el extractor, la APK, la conversión del calendario ni las confirmaciones de sustitución.

## Cambio
La interfaz y el receptor verifican la identidad en Auth y aceptan las cuentas con solicitud aprobada en solicitudes_acceso. Se conserva el acceso del piloto administrador. La emisión del ticket hace la misma comprobación con el bearer del usuario y devuelve un grant vinculado exclusivamente a su uid. La RPC computo_calendar_swap acepta cuentas aprobadas; mantiene SECURITY INVOKER, RLS, copia privada, comprobación de concurrencia y filtros del propietario. No se conceden permisos de administrador a compañeros.

Migración aplicada: 20261224190104_calendar_swap_approved_accounts. Edge Function sap-admin-ticket desplegada como versión 4, conservando verify_jwt=false porque autentica la emisión internamente y también recibe la verificación de tickets del puente.

## Verificación
- 110/110 pruebas SAP superadas, incluidas autorización de compañeros, pendientes denegados, rechazo de identidad ajena, retorno, conversión y guardado.
- Build de producción y ESLint del panel correctos.
- Prueba SQL con dos identidades aprobadas sin permiso administrador y un calendario sintético de 2098: importación propia correcta; lectura, escritura y restauración ajenas bloqueadas. ROLLBACK final de todas las escrituras de prueba. No se modificaron calendarios personales.
- La suite global adicional presenta fallos ajenos a este cambio (nocturnidad/calendarios y pruebas que requieren dist de otro empaquetador). Las pruebas SAP específicas pasan; no se declara la suite completa en verde.
- Revisión de asesores sin avisos sobre la RPC modificada; otros avisos existentes ajenos a SAP quedan fuera del alcance.

## Publicación
Primero publicar y verificar Còmput Pages con el acceso abierto; después publicar NOU en TMBAgent. El acceso sigue exigiendo una cuenta autorizada de TMBAgent. No abre la aplicación a visitantes anónimos.

## Validación
El flujo original está confirmado por Róber. Esta ampliación dispone de comprobación automatizada y de aislamiento en SQL; no equivale a una nueva confirmación de Róber o de un compañero en su teléfono.

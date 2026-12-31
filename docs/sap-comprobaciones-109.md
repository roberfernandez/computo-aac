# SAP → Còmput · Revisión de la PR 109

Base de esta revisión cae7592, con main 3e2d81e. Sin validación en dispositivo ni autorización para publicar.

## Android 0.3.5

Se descargó la APK de Pages sin instalar. SHA-256 idéntico al binario de public/downloads introducido en b080b0a, 8de87e55bcb4f0c6ef1fd356449fba56b99958e774ea79f2fa18fa77231d72fd. Comparación con releases/sap-bridge-0.3.2 en 5cd483f. Se leyeron los manifiestos binarios de ambos paquetes. cat.tmbagent.sapwebviewprobe, API mínima 26, versiones 0.3.2 (7) y 0.3.5 (10). El manifiesto de esta rama coincide con 0.3.5. La etiqueta interna v0.3.1 sigue desactualizada.

Con apksigner de Debian 35.0.2, verify --verbose --print-certs reconoce en ambas un firmante y firmas v2 y v3. Certificado SHA-256 078c97340b7358c2272d74db0187a3aa38631eeb752d616f8a162e5c756b3c3f. La coincidencia de contenido de la compilación anterior está documentada en el informe de plataformas. No se recompiló Android en esta revisión.

Actualización técnicamente compatible desde esa 0.3.2. No se comprobó el certificado de 0.3.3, 0.3.4 ni el instalado en el teléfono. Comprobar la versión en Ajustes. Si ya hay 0.3.5 no reinstalar. Si es posterior no degradar. Si es anterior, continuar únicamente si Android ofrece actualizar conservando datos. Parar ante bloqueos, conflictos o solicitud de desinstalación. Abrir desde el icono y revisar los tres botones sin entrar en SAP. Más adelante, solo el piloto de la candidata permite consultar ValorActividadSet de octubre de 2026 sin ejecutar las cuatro lecturas anuales. No usar la importación anual para esta prueba.

## Windows y sesión

El EXE 0.2.1 descargado del Release público coincide con el SHA-256 documentado (8955451e537f6b5f7606e1af739b65292fef8a6acfd9722e50d0950a7124db11). Tabla de certificado PE vacía. Se inspeccionó el ZIP incrustado sin ejecutar el programa. Los cinco scripts coinciden byte a byte con la rama y el manifiesto coincide al quitar icons. El aviso ready incluye una versión constante 0.1.1. La guía ahora pide revisar 0.2.1 en chrome://extensions/ antes de usarlo, especialmente para 2020–2023. No se modificaron el instalador ni la extensión. La distribución actual exige carga manual en Chrome y equipo autorizado. Detenerse ante bloqueos. No consta una ficha de tienda verificada. La revisión de distribución está en la documentación de la PR. No se recomienda publicar sin comprobar permisos y política corporativa.

Se reprodujo con transporte simulado un cambio de sesión durante el intercambio del calendario. La respuesta antigua podía aplicarse localmente. La candidata vuelve a comprobar el token antes de enviar y al recibir, también al solicitar el puente. Si el servidor ya confirmó la operación hay que recargar y comprobar la cuenta inicial. Esto no sustituye el aislamiento integral de claves locales ni una prueba real entre usuarios. La rama de auditoría permanece separada de esta PR.

## Verificación de importación

Ejecutar desde la raíz con Node 24, dependencias instaladas y sin datos privados.

    node --test --test-concurrency=2 tests/sap-*.test.mjs experiments/sap-admin/android/tests/probe.test.mjs
    npm run build
    python experiments/sap-admin/platform-smoke.py

La última prueba usa Playwright y Chromium local en Linux. Intercepta las solicitudes, simula usuarios y detiene la solicitud de ticket con un error sintético. No prueba SSO, WebView, comunicación nativa, RLS real ni instalación.

La suite específica pasó 163 de 163 casos, incluida la sonda. No se repitió la suite general de 372 de la revisión anterior.

- Un año sin datos mantiene el flujo directo de #105. Se cancela si entretanto aparece contenido local o una operación pendiente. En año existente, actualizar los datos para contrastar no reemplaza el calendario.
- La sustitución completa y la restauración siguen siendo destructivas. Al confirmar se indican fechas con notas o ediciones manuales, sin enseñar el texto. Las notas automáticas antiguas pueden aparecer en el aviso. La lista es orientativa y no identifica toda diferencia posible. Cancelar para conservar cambios. Antes de aplicar se prevé copia privada.
- Repetición con dos extracciones sintéticas iguales conserva una instantánea anual, una fila y cero cambios. Mantiene dos entradas de historial. Diciembre vacío permanece vacío. Datos sin publicar se distinguen de incidencias desconocidas.
- Un retraso de salida se compara con el horario previsto cuando SAP acredita los componentes. Una parte prevista no nula ausente continúa siendo una discrepancia.
- Dos usuarios simulados conservan instantáneas diferentes. Se rechazan respuestas antiguas, datos de otra cuenta y cambios de sesión durante el intercambio. Pendiente el ensayo real con dos cuentas autorizadas.

No fusionar para ensayar. La fusión en main activaría Pages y puede reemplazar el EXE público. Revertir los commits de esta continuación en orden inverso dentro de la rama de trabajo si fuera necesario. No se aplicaron migraciones ni se sustituyeron binarios.

## Resultado de interfaz y compilación

La exportación de Next terminó. La configuración omite errores de tipos durante el build. El chequeo separado con tsc --noEmit pasó de 15 a 9 errores, seis en app/page.tsx y tres en db y worker. Ninguno en el panel SAP. ESLint limpio en los archivos JS y TS modificados.

Cuatro escenarios automáticos en Chromium con la exportación local. El piloto Android emitió solo una petición de octubre de 2026 y el usuario aprobado sin rol piloto no vio el botón. Windows mostró el enlace antes de la detección y la advertencia de versión al recibir ready. En el perfil iPad de escritorio con cinco puntos táctiles simulados no se ofreció puente ni ante una señal ready. Son simulaciones de interfaz, sin dispositivos ni cuentas reales. iPhone/iPad quedan como investigación pendiente. Ninguna plataforma validada.

## Observación en teléfono Android

Las capturas del usuario muestran 0.3.5 en Ajustes y la pantalla inicial sin ticket. Los tres botones tienen la misma altura y se leen sus etiquetas. Iniciar y reintentar aparecen deshabilitados, como prevé ProbeActivity al abrir sin autorización de Còmput. El pie sigue indicando v0.3.1. El usuario confirma que el recorte izquierdo se debe a la captura y que en el teléfono se ve completo. Se registra únicamente esta descripción.

El usuario confirma que actualizó directamente a 0.3.5 sin desinstalar la versión anterior. Se desconoce el número de la versión de origen. Esta prueba solo cubre la instalación y la apertura inicial. Sigue pendiente la consulta limitada de octubre de 2026 y el retorno a Còmput. Sin validación de la plataforma.

## Prueba real posterior al despliegue limitado 776ae5d

Android 0.3.5, consulta de octubre de 2026. El usuario confirmó apertura del puente, consulta SAP y retorno automático a Còmput. Las capturas del 31/12/2026 muestran 127 registros a las 17:17 y 127 a las 17:20. Sin acumulación visible. El receptor sustituye la instantánea de tests por titular y período, con historial separado del contenido anual. No se compararon filas individuales ni se inspeccionaron los datos del teléfono. Pendiente comprobar la conservación de anotaciones y el flujo anual. Sin validación global. No se adjuntan capturas.

## Actualización anual de 2026 en Android

Tras la actualización, la interfaz muestra una nueva extracción anual activa y diferencias pendientes. El contador suma fechas distintas por concepto y puede incluir diferencias temporales. No acredita errores de nómina. La recuperación del calendario aparece indicada en pantalla. La comprobación visual de los totales anuales antes y después pasó. El usuario confirmó en el móvil que una anotación manual previa seguía visible tras la actualización anual. La comprobación se limita a ese caso. Queda pendiente la sincronización entre dispositivos. Sin sustitución solicitada ni validación global. No se incluyen imágenes ni detalles laborales.

## Contraste DCOM

Prueba sintética en tests/sap-comparison.test.mjs, 27 de 27 pruebas del archivo superadas. El comparador prioriza calendarBaseStatus sobre status. Una valoración de otro concepto permite comparar un DCOM ausente con cero y conservar sapMissing. Un cero explícito carece de esa marca. Sin valoraciones en la fecha se excluye del total comparable. Esto documenta el algoritmo actual. Queda por determinar si SAP ha cerrado la valoración y qué descanso corresponde en cada caso. Sin cambios de cálculo.

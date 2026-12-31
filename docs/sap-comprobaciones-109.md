# SAP → Còmput · Revisión de la PR 109

Base de esta revisión cae7592, con main 3e2d81e. Sin validación en dispositivo ni autorización para publicar.

## Android 0.3.5

Se descargó la APK de Pages sin instalar. SHA-256 idéntico al binario de public/downloads introducido en b080b0a, 8de87e55bcb4f0c6ef1fd356449fba56b99958e774ea79f2fa18fa77231d72fd. Comparación con releases/sap-bridge-0.3.2 en 5cd483f. Se leyeron los manifiestos binarios de ambos paquetes. cat.tmbagent.sapwebviewprobe, API mínima 26, versiones 0.3.2 (7) y 0.3.5 (10). El manifiesto de esta rama coincide con 0.3.5. La etiqueta interna v0.3.1 sigue desactualizada.

Con apksigner de Debian 35.0.2, verify --verbose --print-certs reconoce en ambas un firmante y firmas v2 y v3. Certificado SHA-256 078c97340b7358c2272d74db0187a3aa38631eeb752d616f8a162e5c756b3c3f. La coincidencia de contenido de la compilación anterior está documentada en el informe de plataformas. No se recompiló Android en esta revisión.

Actualización técnicamente compatible desde esa 0.3.2. No se comprobó el certificado de 0.3.3, 0.3.4 ni el instalado en el teléfono. Comprobar la versión en Ajustes. Si ya hay 0.3.5 no reinstalar. Si es posterior no degradar. Si es anterior, continuar únicamente si Android ofrece actualizar conservando datos. Parar ante bloqueos, conflictos o solicitud de desinstalación. Abrir desde el icono y revisar los tres botones sin entrar en SAP. Más adelante, solo el piloto de la candidata permite consultar ValorActividadSet de octubre de 2026 sin ejecutar las cuatro lecturas anuales. No usar la importación anual para esta prueba.

## Windows y sesión

El EXE 0.2.1 descargado del Release público coincide con el SHA-256 documentado (8955451e537f6b5f7606e1af739b65292fef8a6acfd9722e50d0950a7124db11). Tabla de certificado PE vacía. Se inspeccionó el ZIP incrustado sin ejecutar el programa. Los cinco scripts coinciden byte a byte con la rama y el manifiesto coincide al quitar icons. El aviso ready incluye una versión constante 0.1.1. La guía ahora pide revisar 0.2.1 en chrome://extensions/ antes de usarlo, especialmente para 2020–2023. No se modificaron el instalador ni la extensión. La distribución actual exige carga manual en Chrome y equipo autorizado. Detenerse ante bloqueos. No consta una ficha de tienda verificada. La revisión de distribución está en la documentación de la PR. No se recomienda publicar sin comprobar permisos y política corporativa.

Se reprodujo con transporte simulado un cambio de sesión durante el intercambio del calendario. La respuesta antigua podía aplicarse localmente. La candidata vuelve a comprobar el token antes de enviar y al recibir, también al solicitar el puente. Si el servidor ya confirmó la operación hay que recargar y comprobar la cuenta inicial. Esto no sustituye el aislamiento integral de claves locales ni una prueba real entre usuarios. La rama de auditoría permanece separada de esta PR.

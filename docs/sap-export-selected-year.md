# Exportación local de extracciones SAP por ejercicio

## Objetivo

El botón administrativo de exportación ya no debe quedar fijado a 2021. Debe utilizar el ejercicio seleccionado en Còmput y recuperar la extracción anual completa que el puente SAP haya guardado en el IndexedDB local del navegador.

## Funcionamiento

1. Seleccionar en Còmput el ejercicio que se quiere auditar (2020, 2021 o 2022).
2. Si el puente todavía no ha extraído ese ejercicio, pulsar «Obtenir dades de SAP TMB» con ese mismo año seleccionado y completar la consulta SAP.
3. Al volver a Còmput, el puente guarda localmente el documento anual completo: calendario, actividades, contingentes, leyenda y valoraciones.
4. El panel administrativo detecta la extracción local del año seleccionado.
5. Pulsar «Exportar extracción SAP {año}» para descargar `tmb-consultes-{año}.json`.

El botón no consulta SAP, no modifica el calendario y no envía el JSON a ningún servidor: descarga la copia completa que ya está en IndexedDB. La sincronización privada de valoraciones de Còmput sigue siendo independiente.

## Salvaguardas

- Solo se habilita si el documento local corresponde exactamente al año seleccionado.
- Solo se habilita si el calendario tiene 365 o 366 días según el año y existen las cuatro secciones anuales.
- El nombre del archivo deriva del año del documento, no de una constante fija.
- No se incluyen claves IndexedDB, historial local, hash privado, credenciales ni tiquets.
- Cambiar el ejercicio vuelve a comprobar la extracción de ese año.
- Si solo hay valoraciones sin extracción anual completa, se indica que falta el calendario y se debe ejecutar el puente SAP para ese ejercicio.

## Alcance

Esta modificación solo generaliza la recuperación/exportación local. No cambia la interpretación de actividades SAP, el cálculo de Còmput, el contraste económico, la sincronización ni la importación del calendario.

## Validación

Pruebas unitarias cubren 2020 (366 días), 2021 (365 días) y 2022 (365 días), además de documentos ausentes, año incorrecto y extracción anual incompleta.

La candidata requiere CI y prueba real en el navegador Windows de Róber. No fusionar, publicar ni marcar validada hasta que Róber confirme la descarga correcta de los tres ejercicios.

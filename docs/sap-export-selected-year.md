# Exportación local de extracciones SAP por ejercicio

## Objetivo

Mantener un botón fijo de descarga para cada ejercicio SAP desde 2020 hasta el año actual. Los botones son independientes del año seleccionado en Còmput y permiten recuperar cada JSON completo cuando existe en el almacenamiento local del navegador.

## Funcionamiento

1. El panel administrativo muestra un botón permanente por ejercicio (2020 hasta el año actual).
2. Cada botón consulta su propia extracción en IndexedDB y muestra su estado: disponible, sin extracción local, incompleta o error de lectura.
3. Para obtener un ejercicio que aún no está disponible, seleccionar ese año en Còmput y pulsar «Obtenir dades de SAP TMB» para completar la extracción.
4. Cuando el puente guarda el documento anual completo, el panel vuelve a comprobar las extracciones y habilita automáticamente el botón correspondiente.
5. Pulsar «Descargar JSON» en el año deseado para obtener `tmb-consultes-{año}.json`, sin necesidad de cambiar después el año seleccionado.

El botón de descarga no consulta SAP, no modifica el calendario y no envía el JSON a ningún servidor: descarga la copia completa que ya está en IndexedDB. La sincronización privada de valoraciones de Còmput sigue siendo independiente.

## Salvaguardas

- Cada botón solo descarga el documento cuyo año coincide exactamente con el ejercicio del botón.
- Solo se habilita si el calendario tiene 365 o 366 días según el año y existen las cuatro secciones anuales.
- El nombre del archivo deriva del año del documento, no de una constante fija.
- No se incluyen claves IndexedDB, historial local, hash privado, credenciales ni tiquets.
- La lista incluye los ejercicios desde 2020 hasta el año actual; el ejercicio siguiente aparece automáticamente al cambiar el año del sistema.
- Si solo hay valoraciones sin extracción anual completa, se indica que falta el calendario y se debe ejecutar el puente SAP para ese ejercicio.
- Los botones son independientes del año que esté seleccionado en el calendario.

## Alcance

Esta modificación solo generaliza la recuperación/exportación local y su presentación por ejercicios. No cambia la interpretación de actividades SAP, el cálculo de Còmput, el contraste económico, la sincronización ni la importación del calendario.

## Validación

Pruebas unitarias cubren 2020–2026, incluidos años bisiestos, además de documentos ausentes, año incorrecto y extracción anual incompleta.

La candidata requiere CI y prueba real en el navegador Windows de Róber. No fusionar, publicar ni marcar validada hasta que Róber confirme la descarga correcta de los ejercicios necesarios.

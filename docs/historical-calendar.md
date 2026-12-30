# Calendario histórico de festivos y cambio de hora

## Cobertura de festivos de Barcelona

Còmput identifica en rojo los festivos laborales oficiales de Catalunya y las dos
festes locals de Barcelona. La lista local está verificada para 2020–2027 y se
mantiene en `lib/official-calendar.ts`.

| Año | Festivos locales de Barcelona |
|---|---|
| 2020 | 1 de junio y 24 de septiembre |
| 2021 | 24 de mayo y 24 de septiembre |
| 2022 | 24 y 26 de septiembre |
| 2023 | 5 de junio y 25 de septiembre |
| 2024 | 20 de mayo y 24 de septiembre |
| 2025 | 9 de junio y 24 de septiembre |
| 2026 | 25 de mayo y 24 de septiembre |
| 2027 | 17 de mayo y 24 de septiembre |

La función visual también reconoce la categoría oficial `FESTIU` cuando el
calendario diario de TMB está cargado. No se estiman festivos locales para
2028 y años posteriores, ni se colorean años históricos anteriores a 2020 sin
una lista local verificada. Las reglas estimadas de turnos futuros siguen siendo
independientes de esta marca visual.

Fuentes de contraste:

- 2020: Ordre TSF/116/2019 y decreto local de Barcelona de 12/06/2019.
  https://www.fmc.cat/noticia_fitxa_sf.aspx?id=28844
  https://ajuntament.barcelona.cat/sites/default/files/acta_cp_300919_es.pdf#page=3
- 2021: Ordre TSF/81/2020 y Ordre local TSF/204/2020.
  https://www.fmc.cat/noticia_fitxa_sf.aspx?id=32030
  https://ajuntament.barcelona.cat/sites/default/files/acta_cp_240720_ca.pdf#page=4
- 2022: Ordre EMT/138/2021 y Decret local S1/D/2021-562.
  https://www.fmc.cat/noticia_fitxa_sf.aspx?id=35168
  https://w123.bcn.cat/APPS/egaseta/cercaAvancada.do?publicacionsId=21809&reqCode=downloadFile
- 2023: Ordre EMT/81/2022 y Decret local S1/D/2022-276.
  https://web.gencat.cat/ca/seu-electronica/informacio/Calendari-hora-oficials
  https://w123.bcn.cat/APPS/egaseta/cercaAvancada.do?publicacionsId=23408&reqCode=downloadFile
  https://ajuntamentbarcelona.ccoo.cat/wp-content/uploads/sites/10/2023/01/CALENDARI-DE-FESTIUS-2023-CCOOAJTBCN-1.pdf
- 2024–2027: calendarios oficiales y órdenes locales ya contrastados; índice
  municipal de calendarios:
  https://seuelectronica.ajuntament.barcelona.cat/es/calendario-y-hora-oficiales

## Sábado largo del cambio de hora — 30/10/2021

Cuando no hay categoría diaria histórica cargada, Còmput deriva únicamente la
categoría especial `DISSABTE_CANVI_HORA` para el último sábado de octubre
anterior al último domingo del mes. No se infieren categorías ordinarias ni
festivos a partir de esa regla.

La categoría derivada activa el tratamiento `autumnServiceShift` ya existente:
el reloj de servicio mantiene la convención del cambio de hora y el cálculo usa
los 530 minutos reales del turno largo. Para la prueba de regresión del perfil
85,81 % T8, el resultado es 8 h 50 min (8,83 h) y un cómputo diario de 2,12,
frente a 1,79 del sábado ordinario (+0,33 h). El intervalo SAP 21:10–06:00 se
contrasta por duración real; la etiqueta del reloj de servicio puede mostrarse
como 21:10–05:00.

## Nocturnidad variable — 30/10/2021

SAP identifica la jornada como `AGCE`, con `Teorico` `21:10 a 30:00`, y
registra 8,83 h de `Nocturnidad Variable`. La importación conserva ese
horario como intervalo personalizado. Para este día, la regla de otoño solo
debe aplicarse si el inicio y los 530 minutos coinciden exactamente con el
turno largo confirmado. En ese caso se calcula sobre el reloj continuo de
servicio y se abonan 530 min (8,83 h), como en 2026.

Un intervalo personalizado que no coincida en inicio y duración sigue
pendiente; no se generaliza la excepción a otros horarios.

## Recuperación local de la extracción SAP 2021

El control administrativo `Exportar extracción SAP 2021` lee únicamente el
registro `<uid>:2021` de IndexedDB (`computo-sap-private-v1`) en el navegador
actual y descarga `tmb-consultes-2021.json`. Exporta el documento de extracción,
no la clave, el histórico local ni el hash del registro. No vuelve a consultar
SAP, no escribe en Supabase y no modifica el calendario.

Si la copia local no contiene las cuatro secciones anuales
(`calendario`, `actividades`, `contingentes`, `leyenda`) o el calendario no
incluye los 365/366 días, la interfaz avisa de que la extracción anual no está
completa. El control solo se muestra al administrador verificado.

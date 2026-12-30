# Hora Nona · criteri I-53 confirmat

## Font i decisió — 15/12/2026

L’administrador ha aportat la resposta d’Administració de Personal i ha
localitzat la mateixa fitxa a **Intranet TMB → Conceptes salarials (Metro) →
Prima Hora Nona** (I-53). La captura i el correu es conserven fora del repositori.
Enllaç I-53 ja documentat pel catàleg de Nòmina:
https://tmbbcn.sharepoint.com/sites/Cont_Econ_Comp_Inf_Corp/SitePages/tmbnet/admifin_nomines/Catal%C3%A0/CONCEPTES/METRO/53.aspx

La prima retribueix el tram entre la vuitena i la novena hora de jornada
diària del personal en actiu d’explotació adscrit a còmput horari, quan es
desenvolupa en divendres, dissabte, diumenge o festiu. La fitxa estableix
fraccions d’un quart d’hora i abonament al mateix mes, en les 12 mensualitats
ordinàries. No concreta com arrodonir un quart incomplet.

Aquesta evidència substitueix la reserva de les PR #77–78 sobre la condició
del dia. Les dates 05/01, 02/04, 30/04 i 23/09 de 2026 no generen Hora Nona:
són jornades entre setmana no festives. No s’incorpora cap excepció per data,
persona o lletra. La resposta confirma el criteri, no un impagament de SAP.

## Implementació

- `horaNonaForMinutes` és compartit per les dues vies de `calcDay`: categoria
  disponible i horari personalitzat amb categoria absent. Utilitza el dia
  civil de la jornada en UTC i el festiu oficial; no el `weekday` operatiu
  de `CATEGORY_RULES`, que també marca com a divendres les vigílies.
- Una vigília, un Non Stop manual o un indicador personal de festa no
  converteixen un dia laborable en festiu oficial. El torn que travessa
  mitjanit conserva la seva data de servei per aquesta regla, d’acord amb
  l’explicació rebuda per als quatre dies consultats.
- Es limita el tram retribuït a una hora per jornada i es manté el criteri
  existent de quarts iniciats. No es presenta el sentit d’aquest arrodoniment
  com una conclusió nova de la fitxa I-53.
- El detall diari, el total mensual i els exports a Nòmina i al contrast SAP
  comparteixen el mateix resultat. L’efecte existent de regeneració d’exports
  en obrir Còmput i sincronitzar recalcula les dades guardades.
- El contrast SAP conserva la regla general de dies ja valorats i la
  detecció de conceptes absents. Se’n substitueix només la nota antiga
  d’Hora Nona. No s’alteren importacions, valoracions originals ni revisions.
- No canvien horaris, nocturnitat, còmput, crèdits, calendaris ni dades
  personals. Es mantenen les reserves de temps complet i horaris pendents.

## Cobertura històrica de Barcelona — 2021

S'afegeix la llista oficial de festius de Barcelona per a 2021, combinant
l'Ordre TSF/81/2020 (festes generals de Catalunya) i l'Ordre TSF/204/2020
(festes locals de Barcelona: 24/05 i 24/09). Per tant, el 07/12/2021 és
laborable i el 08/12/2021 és festiu. Amb un horari SAP importat de més de
vuit hores, Hora Nona queda a 0 el dia 7 i es calcula normalment el dia 8.

La via SAP només manté «Pendiente» per a dies laborables de més de vuit hores
quan no hi ha una llista de festius verificada per a aquell any. Això evita
convertir en zero una possible festa oficial d'un any encara no documentat.

Fonts oficials:
- https://seuelectronica.diba.cat/documents/d/seu-electronica/calendari_festius_2021-pdf
- https://seuelectronica.diba.cat/documents/d/seu-electronica/festes_locals_2021_barcelona_ciutat-pdf

Nòmina (`roberfernandez/nomina`) actualitza el Diccionari, la descripció
mensual i el període d’aquesta prima al mateix mes. Continua consumint les
unitats de Còmput, sense recalcular la jornada, duplicar el percentatge ni
canviar la tarifa de 2026.

## Proves i estat

`tests/hora-nona.test.mjs` cobreix les quatre dates consultades en tots els
nou perfils T8 i les quatre lletres, festius oficials, els set dies de la
setmana, vigílies, Non Stop, pas de mitjanit, quarts i límit d’una hora,
absències, horaris personalitzats i exports/contrast. Verifica amb la base
`4e889f5` que tots els altres camps de càlcul es conserven en les 1.096 dates
oficials de 2024–2026 per als nou perfils T8.

Les proves genèriques del comparador i dels comptadors utilitzen ara dates
elegibles: segueixen comprovant que una diferència real en un dia valorat
apareix, sense perpetuar la hipòtesi anterior dels quatre dies entre setmana.
Les proves històriques de nocturnitat deixen la nova regla d’Hora Nona a la
suite específica i continuen protegint la resta de resultats.

Estat inicial: candidata en verificació. El resultat tècnic i el desplegament
es registren a la PR. La validació funcional requereix confirmació expressa
de l’administrador; no es dedueix de les proves automàtiques.

### Verificació local de la candidata

- 180 proves superades del conjunt de validació de PR i la suite de totals;
  una prova opcional d’imatge privada omesa. Inclou les sis noves proves
  d’I-53 i la comparació exhaustiva de la resta de camps amb la base.
- ESLint: zero errors, les 25 advertències existents. Build Next complet.
- Les suites històriques addicionals `official-calendar` i `night-variable`
  conserven sis expectatives obsoletes també reproduïdes a `4e889f5` (any
  futur sense calendari, antigues regles nocturnes/horaris). La comparació
  nova amb la base actual no detecta regressions fora d’Hora Nona. No s’han
  canviat aquestes regles per fer passar proves històriques alienes.
- Nòmina: 103 proves autònomes superades i una integració opcional omesa;
  la integració real productor → núvol simulat → consumidor també passa
  amb els dos repositoris presents. La comprovació de paritat textual dels
  motors de festius falla igual a la base de Nòmina `a988637`; aquests dos
  fitxers no es modifiquen en aquesta correcció d’Hora Nona.

La prova exhaustiva necessita el commit de referència `4e889f5`: el workflow
de validació descarrega l’historial Git complet (`fetch-depth: 0`). La primera
execució amb còpia superficial no podia llegir aquesta base; es corregeix
la preparació de CI sense saltar la prova ni modificar el càlcul.

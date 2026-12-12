# Còmput en català — 2026-12-12

## Abast i estat

Interfície pròpia de Còmput en català: perfil i contractes, calendari i mesos, dies de la setmana, edició diària i per períodes, previsions, avisos, ajuda, etiquetes accessibles, metadades i instal·lació de la PWA.

Petició explícita: no modificar SAP. Es mantenen els fitxers del panell, el comparador, els ponts, els conceptes originals i el transport de dades. Els noms oficials de conceptes que provenen de SAP es conserven quan s'utilitzen com a referència.

Estat: candidata; no es considera validada fins que Róber confirmi el funcionament. Base: `1fa3174c6fb9e00229dacea13c684f80f670d537`.

## Disseny i dades

Les traduccions estàtiques afecten textos de presentació. `lib/computo-language.js` presenta en català les descripcions generades pel motor sense canviar-ne el resultat. No s'aplica a les notes personals ni als registres de SAP.

Es mantenen els codis de situacions, claus de desament, preferències, prefixos antics de notes automàtiques, formularis i reconeixement d'imatges. No hi ha migració ni reescriptura dels calendaris desats. No canvien hores, percentatges, torns, arrodoniments ni regles retributives.

La consulta pendent a Nòmines sobre Hora Nona continua pendent; aquesta localització no introdueix cap criteri nou.

## Comprovacions

- 109 funcions anteriors a Home (càlcul, reconeixement i dades): codi idèntic a la base.
- Sortida completa de `payrollFactsFor` idèntica en 31 perfils (T8, subtorns, temps complet i estiu), 12 mesos per perfil: 372 mesos.
- 73 proves locals correctes: llengua, nòmina, perfils, ajustos horaris, vaga i Plus Convenio, compensacions, períodes, arrodoniment i comparació SAP.
- Les assercions de presentació afectades es passen al català, conservant les comprovacions numèriques.
- CI i compilació de publicació: consultar el PR d'aquesta candidata.

Una execució exploratòria de proves històriques va trobar dependències de commits antics no materialitzats a la còpia temporal i un context antic sense `process`. No es modifica el producte per aquestes limitacions del banc històric; s'utilitzen la comparació directa amb la base publicada i les proves específiques anteriors.

## Recuperació i continuïtat

El canvi es pot revertir amb Git sense cap migració. No s'afegeixen dades personals, credencials ni calendaris al repositori. La validació visual i qualsevol errata detectada després de publicar es registraran separadament.

## Revisió visual de publicació

S’han revisat al navegador la portada, el perfil, el calendari mensual i les regles. La revisió ha detectat textos curts dels valors de resum (vacances, dies naturals, pendents i diumenges); es completen en català. L’ajuda del Plus Conveni descriu les exclusions de vaga legal i acompanyament mèdic familiar que el comptador ja aplicava, sense modificar-ne la regla.

Després d’aquests ajustos: 16 proves afectades correctes, nova compilació correcta i novament 109 funcions i 372 mesos d’exportació idèntics. Continua pendent la confirmació de Róber.

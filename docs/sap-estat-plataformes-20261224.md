# Còmput · Importació SAP — estat per plataforma (24/12/2026)

Revisió feta sobre `main` de `computo-aac` (`7f5db17`) i `tmb-agent` (`36e197f`). Cap versió es considera validada sense confirmació expressa de Rober.

## Com funciona avui
- Còmput (PWA, GitHub Pages) demana un tiquet HMAC a `supabase/functions/sap-admin-ticket` (compte, any, operació, 15 min; només comptes amb `computo_sap_admin`).
- El pont (Android WebView o extensió Chrome) obre el portal TMB amb la sessió del propi usuari i crida OData `ZHR_CBE_ODATA_SRV` des del mateix origen (`experiments/sap-admin/android/assets/probe.js`):
  CalendarioSet, ActividadCalSet, ContingentesSet, LeyendaCalSet (anuals) i ValorActividadSet **un cop per mes `AAAAMM`**.
- Selecció de mesos: no es navega per la UI de SAP; es consulten els 12 períodes per filtre. Això elimina el problema de la recàrrega que tornava a novembre. Els mesos sense valoracions arriben com a llista buida (no zero).
- Retorn a Còmput: Android via Custom Tabs + Digital Asset Links, nonce, SHA-256 i fragments; Windows via missatge `computo-sap-chrome-v1`. Es desa a IndexedDB `computo-sap-private-v1`.
- Supabase: clau `metro-sap-valoracions-v1-<any>`, `{version:1, doc:{ano, extraido, valoraciones[AAAA-MM][]{Date,LongText,Number,Wagetype?}}, history[{extraido,cambios,records?,sha256?}]}` (`lib/sap-cloud-sync.js`). Finalitat: veure i contrastar les valoracions des d'altres dispositius. Sense Pernr, calendari anual, activitats ni credencials. L'exportació 2026 del 18/12 segueix aquest format (no s'han obert les dades).

## Camps
- Directes: valoracions (data, concepte, unitats), calendari teòric (Phtd/Teorico), leyenda.
- Amb transformació (`lib/sap-calendar-import.js`): vacances, R.J., MINI (laude+RJ), compensacions, prolongacions creuant mitjanit, AGCE, modalitat festiu oficial (només amb unitats explícites), hores ordinàries diürnes+nocturnes arrodonides.
- No ofereix / no s'infereix: valoració absent ≠ 0; dies sense activitat queden «no confirmats»; codis desconeguts → REVISAR; `COMPUTO NEGATIVO P.` sense exercici d'origen; compensacions interiors.
- Retards: SAP manté les hores ordinàries del torn previst; `lib/sap-comparison.js` ho explica com a nota específica sense amagar altres diferències.

## Plataformes
| Plataforma | Estat | Evidència | Límits |
|---|---|---|---|
| Android | Pont 0.3.5 publicat a `public/downloads` i enllaçat des del panell (prototip pilot). Contrast amb 0.3.3 confirmat per Rober (18/12). | `b080b0a`, 126/126 proves SAP+sonda (24/12) | 0.3.5 no confirmat en dispositiu; manifest del codi diu 0.3.4; continuïtat de signatura amb 0.3.2/0.3.3 a verificar. |
| Windows | Extensió Chrome 0.2.0 + instal·lador EXE candidat (artefactes CI). Chrome Web Store no publicada. | README extensió, `sap-windows-bridge.test.mjs` | Mai provat amb sessió SAP real a Windows. A `main` el panell **no ofereix** descàrrega Windows quan no hi ha pont (només Android). Instal·lació sense botiga exigeix mode desenvolupador. |
| iPhone/iPad | Sense pont SAP. | `experiments/sap-admin/RESULTAT.md`; informe «Resultados de iPad y versión 0.3.0» tracta l'Ull/Miralín (PiP, Userscripts), no SAP | Via possible: el mateix `probe.js` com a userscript a Safari (Userscripts), igual que el motor de l'Ull. No provat. Mentrestant: consultar valoracions sincronitzades o importar JSON. |

## Seguretat
- Correcte: sense credencials/cookies/tokens desats; Pernr només per validar i s'elimina; anuals només locals; RLS per usuari; tiquet curt.
- Pendent: accés limitat a admin (cal obrir als companys amb emissió per usuari); política interna TMB sobre aquest accés; EXE sense signar; APK de fonts desconegudes.

## Recomanació
1. Android primer (més avançat i ja amb descàrrega in-app): validar 0.3.5 amb Rober.
2. Windows: publicar l'extensió a Chrome Web Store en «Private», i restaurar al panell l'oferta de descàrrega/instruccions per a Windows (requisit pendent).
3. iOS: prototip userscript reutilitzant `probe.js`, després de les dues anteriors.
4. Habilitar el tiquet per a comptes no admin només després de la prova d'aïllament amb un company.

## Proves pendents
Amb Rober (Android 0.3.5): actualització sense desinstal·lar; importar any buit; repetir importació (0 duplicats, 0 canvis); mesos futurs sense incidències; contrast idèntic = res a revisar; retard conegut explicat; anotació manual protegida (vista prèvia abans de modificar); regressió de la resta de Còmput.
Amb Rober (Windows): instal·lació, SSO/MFA, 12 mesos, retorn, caducitat de tiquet.
Amb un company: compte propi, dispositiu propi, rebuig d'identitat aliena, aïllament Supabase, sense accés a dades de Rober.


## Continuació tècnica (24/12, candidata sense desplegar)

Branca de treball: `candidate/sap-platforms-audit-20261224`, basada en main `7f5db176`.
La recomanació anterior de publicar a la botiga no és una acció autoritzada ni una instal·lació disponible. La retirada de Windows va ser deliberada a la PR #92; es revisa ara per petició expressa de Róber.

- APK existent: SHA-256 `8de87e55bcb4f0c6ef1fd356449fba56b99958e774ea79f2fa18fa77231d72fd`.
- `apksigner` build-tools 35: signatures v2/v3 correctes. Certificat SHA-256 `078c97340b7358c2272d74db0187a3aa38631eeb752d616f8a162e5c756b3c3f`, igual al de 0.3.2 recuperada del commit `5cd483f`.
- Paquet `cat.tmbagent.sapwebviewprobe`, versionCode 10 / versionName 0.3.5; anterior comprovada: 7 / 0.3.2. Actualització tècnicament compatible amb aquesta identitat. No s'ha inspeccionat la instal·lació real de Róber ni s'ha verificat una APK 0.3.3 en aquesta sessió.
- Codi 0.3.5 a PR #86 (`63bce080`), pendent de fusió. Recuperats exactament manifest, build i botons de la PR a aquesta candidata; actualitzats workflow signat i verificació PR. Workflow `pont-tmb-controlled.yml` manté expressament el checkout fixat de 0.3.3: no és un build de HEAD.
- 126/126 comprovacions SAP i extractor passen localment. No és validació real ni confirmació de Róber.
- Primera prova mòbil: actualitzar sense desinstal·lar i comprovar els tres botons amb text complet. No consultar SAP ni importar cap calendari en aquesta primera fase.

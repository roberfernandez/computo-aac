# Còmput · Importació SAP: continuïtat del 24/12/2026

Font de referència per reprendre el treball des de qualsevol conversa.
Branca candidata: `candidate/sap-platforms-audit-20261224`, PR #109 en esborrany.
Base revisada: main `7f5db17674490f64a319582debf4e9a04f3ff115`.
**Cap plataforma validada per Róber. No fusionar, desplegar ni publicar extensions sense autorització.**

## Estat i decisions

| Plataforma | Evidència automàtica/tècnica | Prova real / confirmació | Pendent |
|---|---|---|---|
| Android | APK 0.3.5: paquet, versió i signatura comprovats; codi alineat amb PR #86 a aquesta candidata | Contrast amb 0.3.3 confirmat el 18/12; 0.3.5 no provada al mòbil | Actualització in situ, aspecte dels botons i després prova SAP acotada |
| Windows | Extensió 0.2.0 i EXE existent verificats; guia afegida a la candidata | Sense prova real amb SAP | Instal·lació manual, detecció, SSO/MFA, retorn, compte correcte |
| iPhone/iPad | Sense pont SAP. Detecció iPad en mode escriptori corregida a la candidata | Cap prova SAP | Userscripts és només una hipòtesi a investigar, sense promesa de compatibilitat |

La PR #92 va retirar deliberadament la instal·lació de Windows. La petició actual de Róber autoritza preparar-ne de nou descàrrega i instruccions, conservant la consulta sincronitzada i sense desplegar.
L'informe d'iPad/Ull/Miralín no acredita cap funcionalitat SAP.

## Android 0.3.5: procedència i actualització

- APK existent a `public/downloads/computo-pont-tmb-v0.3.5.apk`, incorporada a `b080b0a`.
- SHA-256 APK: `8de87e55bcb4f0c6ef1fd356449fba56b99958e774ea79f2fa18fa77231d72fd`.
- `apksigner` oficial build-tools 35.0.0: verifica signatures v2/v3, un signant.
- Certificat SHA-256: `078c97340b7358c2272d74db0187a3aa38631eeb752d616f8a162e5c756b3c3f`.
- Paquet `cat.tmbagent.sapwebviewprobe`, versionName 0.3.5, versionCode 10, mínim Android 26.
- APK 0.3.2 recuperada de `5cd483f:releases/sap-bridge-0.3.2/`: mateix paquet i certificat; versionCode 7. És tècnicament actualitzable sense desinstal·lar. No s'ha llegit el certificat de la instal·lació real ni una APK 0.3.3 en aquesta sessió.
- A main el manifest/build deien 0.3.4. Codi 0.3.5 a PR #86 (`63bce080`), encara oberta: manifest, build i botons recuperats exactament a aquesta candidata. Workflows HEAD i proves alineats a 0.3.5.
- `pont-tmb-controlled.yml` compila expressament un commit fix de 0.3.3: no s'ha actualitzat perquè és una ruta històrica fixada, no un build de HEAD.
- Primera compilació CI candidata #109 completada correctament: run `51617495805`, job `159544788563`. Afegida comprovació CI de coincidència de totes les entrades de la nova compilació amb l'APK distribuïda, excloent només metadades de signatura; comprovació completada correctament al run `51618197240`, job `159547148647`: «All APK payload entries match the rebuilt candidate source». La còpia baixada de la web publicada també coincideix byte a byte amb la del repositori.
- No s'ha generat, signat ni substituït cap APK distribuïda.

## Prova guiada Android: començar petit

1. Al mòbil, obrir informació de «Còmput · Pont TMB» i anotar la versió instal·lada. No esborrar dades ni desinstal·lar.
2. Descarregar l'APK 0.3.5 existent de Còmput i obrir-la. Android ha d'oferir actualitzar. Si rebutja la instal·lació, aturar i comunicar el text exacte; no desinstal·lar per forçar-la.
3. Confirmar que ara mostra 0.3.5. Obrir des de la icona i comprovar els tres botons, també amb la mida de lletra habitual: textos complets, mateixa altura i sense superposicions. Fora de Còmput pot indicar que cal obrir-la amb una operació autoritzada: és l'esperat.
4. Aquesta fase **no consulta SAP ni importa cap any**. Róber ha de confirmar-ne el resultat.
5. Després preparar una prova de consulta/retorn d'un sol mes: ja existeix `scope: october-test` per octubre 2026 al backend, extractor i receptor (magatzem `tests`, separat de `exports`). La interfície publicada només emet `scope: year`: no presentar-hi un selector mensual inexistent ni demanar a Róber manipular tiquets. Cal preparar una entrada pilot acotada abans de guiar aquesta segona fase. No es considera completada ara.
6. Només després comprovar el flux anual, repetició, mesos buits, retards i restauració/anotacions. L'actualització de dades sobre un calendari existent no l'ha de substituir.

## Windows: distribució comprovada

Release ja existent: `sap-windows-installer-v0.2.0`, asset `908281524`.
EXE baixat i SHA-256 contrastat amb el digest GitHub:
`bc6c0db8a6cbd25286c6409bc174c734dff79709870ed67f8c801db8f56a7511`.
ZIP incrustat inspeccionat sense executar l'EXE: manifest 0.2.0; els cinc scripts coincideixen byte a byte amb main. No s'ha executat Windows ni s'ha acreditat una instal·lació real. L'EXE és sense signatura digital.

La guia candidata `app/sap-windows-guide.tsx`:
- reconeix el missatge ready existent i evita reinstal·lar quan es detecta el pont;
- ofereix l'EXE fix de prova, Windows x64, i explica ruta/activació manual;
- exigeix Chrome, mode desenvolupador i «Carrega sense empaquetar»; si Windows o les polítiques ho bloquegen, s'atura sense desactivar proteccions;
- manté la recuperació de dades privades com a alternativa;
- no ofereix ni inventa cap fitxa de botiga ni promet aprovació Google/TMB.

Fonts oficials consultades el 24/12:
- https://developer.chrome.com/docs/extensions/how-to/distribute/install-extensions
- https://developer.chrome.com/docs/webstore/cws-dashboard-distribution

Una instal·lació externa ordinària a Windows requereix Web Store i consentiment; el pilot sense empaquetar requereix passos manuals. Private limita els instal·ladors a comptes Google de prova autoritzats, però passa la mateixa revisió que altres visibilitats. Unlisted permet instal·lació amb l'enllaç; no és control d'accés. No s'ha registrat ni publicat cap extensió en aquesta feina. La botiga queda com a decisió futura després de validació i autorització.

## Protecció de dades: què s'ha comprovat

- Tiquets per usuari/any/operació, 15 minuts, emesos només a `computo_sap_admin`; extensió pot verificar però no emetre. No s'han ampliat permisos als companys.
- Receptor valida el perfil d'empleat, nonce, any, integritat, ordre i compte abans de desar. IndexedDB separa `uid:year`; consum del nonce i substitució són transaccionals.
- Reimportació: substitueix una còpia anual, no concatena les valoracions. Nova prova executa la funció real `replaceSaved`: dues extraccions iguals mantenen un registre, zero canvis i una sola clau; historial d'extraccions sí que creix (fins a 12). Dues identitats mantenen còpies separades; extracció antiga rebutjada.
- Anotacions manuals: actualitzar/contrastar no les modifica. La importació automàtica es limita a calendari i períodes buits i rebutja contingut manual encara que `calendarExists` estigui desactualitzat (nova prova). «Començar de zero» sí substitueix tot el calendari després d'una confirmació explícita; no fusiona notes. RPC crea una còpia privada recuperable abans de substituir i compara l'estat esperat. No afirmar que les notes es mantenen dins del calendari nou després d'aquest reemplaçament.
- Mesos absents/buits/futurs: absència no es converteix en zero. Extracció anual requereix 12 llistes de valoracions; llistes buides són admeses. Contrast existent no genera discrepàncies per dades encara no disponibles; no s'han canviat aquestes regles.
- Retards: SAP conserva hores ordinàries del torn previst; nota específica al contrast, sense ocultar altres diferències. Proves existents passen.
- Supabase: valoracions mínimes sincronitzades, sense credencials ni identificadors d'empleat. Calendari anual complet només local per defecte; hi ha transferència **opcional explícita** de calendari/activitats a l'espai privat per consultar-lo en altres dispositius. Pot contenir informació sensible d'activitats. L'informe anterior que deia «mai calendari al núvol» era incomplet.
- RPC `computo_calendar_swap` és security invoker, usa `auth.uid()` i filtra còpies per propietari. No s'ha fet prova real de RLS amb dos comptes ni inspecció de la configuració efectiva de Supabase en aquesta sessió; aïllament real continua pendent. Importació JSON manual demana confirmació de propietat, no pot acreditar criptogràficament qui és l'empleat.

## Comprovacions i següents passos

- 133/133 proves SAP + extractor locals, incloses 7 noves (guia Windows/iPad, repetició/aïllament de còpies, anotació manual).
- `npm run build` passa; ESLint dels dos components modificats passa. El build manté la política existent d'ignorar errors globals TypeScript: no equival a tsc complet net. `tsc --noEmit` s’ha executat: 15 errors a candidata i els mateixos 15 a main, comparats ignorant només números de línia. Cap error nou.
- Bateria global: candidata 319 proves (307 passen, 11 fallen, 1 omesa); main original 312 (300 passen, les mateixes 11 fallen, 1 omesa). Les 7 afegides passen. Les fallades inclouen geometria/fonaments de nòmina i proves antigues que esperen dist/server de Vinext; no són introduïdes per aquesta candidata, però la bateria global no és verda. No s’han corregit dins d’aquesta tasca SAP.
- Totes són comprovacions automàtiques o inspecció tècnica. Cap equival a prova al mòbil, Windows o confirmació de Róber.
- Continuar amb resposta de Róber a la fase Android 1–4; preparar després una entrada pilot mensual segura, validar Windows real i aïllament real amb dos comptes. iOS pendent d'investigació.

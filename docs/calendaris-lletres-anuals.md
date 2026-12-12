# Calendari anual de festes d’acompanyament KLMN

## Estat i abast — 12 de desembre de 2026

Base de desenvolupament: `05a7d4fc8b5587bc0b4600d434ca35913cc7d25e`.
Actualització de Còmput candidata, pendent de confirmació expressa de Róber.
Róber ha confirmat que les imatges de la miniapp Calendaris ja són correctes i
no s’han de substituir. No s’incorporen els contractes del 75 % inversos.

La rotació perpètua de 28 dies i les seves fases no canvien. El calendari
oficial afegeix descansos FEST per any i lletra. La mateixa base s’aplica a
tots els perfils que utilitzen la previsió KLMN de Còmput, independentment del
percentatge o torn. Els calendaris personals pujats com a imatge prevalen;
els contractes d’estiu continuen amb el seu circuit d’importació i assignacions.

El calendari operatiu de categories de servei (`official-calendar.ts`) és
una altra font. Aquest canvi no modifica les seves dades, les regles de
retribució, SAP, les jornades anuals ni les imatges de TMBAgent.

## Font 2027 i resultat revisat

`Calendari_lletres_2027.pdf`, 28 pàgines, 1.165.523 bytes.
SHA-256: `291e0a51729f96570c205c4154baf2f1d8fb3e54c4d6d18ab5914b7ef7465d53`.
Original permanent adjunt al projecte: Library `libfile_e3d721cb41fc8191981a103865e00070`.
Només pàgines 1–4, rotació KLMN, lletres K/L/M/N. S’exclouen la resta de
pàgines i les variants inverses. El PDF corporatiu complet no es publica al repositori.

| Lletra | Pàgina | Festes FEST afegides respecte al cicle de 28 dies |
| --- | --- | --- |
| K | 1 | Cap |
| L | 2 | 6 de gener, 17 de maig, 24 de juny, 24 de setembre, 1 de novembre, 8 de desembre |
| M | 3 | 29 de març, 12 d’octubre, 6 de desembre |
| N | 4 | 1 de gener, 26 de març |

Comprovació exhaustiva de les 1.460 dates: només hi ha aquestes onze
diferències, totes AGCG → FEST. Cap DCOM es mou. El cas M coincideix amb
les tres dates indicades per Róber. No deduir dates per a un altre any ni
donar per fet que totes les festes de la lletra companya s’afegeixen.

## Actualització i recuperació de dades

`lib/letter-calendar.ts` conté el registre anual versionat, dates, pàgines
i empremta de la font. `letterCalendarStatus` aplica les addicions exclusivament
a la fase canònica de la lletra d’aquell any. Els anys sense publicació
continuen amb el cicle i indiquen que les festes d’acompanyament estan pendents.

En obrir l’any, es reconcilien els mesos identificats com a previsió automàtica
amb el calendari oficial. No s’omplen mesos absents ni es reinterpreten imatges.
Es conserven les confirmacions, anotacions, horaris i canvis manuals; es
corregeix la base subjacent i, si existeix, `calendarOriginalStatus`.
El perfil desat es llegeix abans de generar o actualitzar, també a la primera
càrrega, per evitar aplicar la lletra M per defecte a una altra persona.

Els registres de períodes i els seus intervals es mantenen. Una assignació
automàtica de vacances, mini, RJ o paternitat sobre una festa afegida passa a
FEST i deixa de consumir un dia del període. Un LAUDO desplaçat es trasllada
al primer MINI restant del mateix període. Una modificació manual explícita
es conserva. Els períodes nous també exclouen aquests descansos.

Abans de canviar un any desat es guarda una única còpia original per revisió
i lletra a `metro-calendar-backup-ANY-REVISIÓ-LLETRA`, sincronitzada dins
del compte amb el mateix mecanisme que el calendari. No se sobreescriu en
recarregar. Per recuperar-la, comprovar primer la revisió i el compte, restaurar
el seu JSON a `metro-year-ANY` i sincronitzar amb una versió que no torni a
aplicar la revisió descartada. No publicar dades personals a GitHub.

Si no hi ha espai local per a la còpia, s’envia directament al compte autenticat
abans de canviar el calendari; no se substitueix una còpia remota de la mateixa
revisió. Si tampoc es pot guardar en remot, s’atura la migració i es conserva
el calendari anterior. Un error de lectura, normalització o còpia mai ha de
continuar per la branca de generació d’un any nou. La càrrega asíncrona
descarta resultats si s’ha canviat d’any o s’han desat canvis mentre s’esperava.

## Incidència detectada en la verificació real

La primera publicació `b1928e3` va activar una branca de recuperació incorrecta
quan no hi havia espai per a la còpia: el `catch` existent continuava generant
una previsió nova. Això podia deixar períodes guardats sense dies assignats.
Es corregeix amb còpia remota directa en cas de quota i una sortida segura
en qualsevol error. S’afegeixen regressions per a quota plena, còpia remota
fallida i preservació d’assignacions. Les dates dels períodes es conserven;
cal comprovar les assignacions del compte afectat en acabar la publicació.

La correcció de quota s’ha publicat a `cbfb629` (PR #71), amb CI
`48957274093` i desplegament `48957437904` correctes. S’han recuperat els
períodes del compte afectat amb les funcions reals d’aplicació de períodes,
conservant intervals, originals i festes, i s’ha regenerat l’exportació
derivada amb `payrollFactsFor`. Les còpies de recuperació són privades dins
del compte. S’ha verificat la persistència en remot i després de recarregar.

El diagnòstic d’espai ha identificat també un error en la neteja existent de
còpies derivades: el patró de claus contenia una barra invertida sobrera i
la comparació JSON depenia de l’ordre de les propietats. Es corregeixen
amb un patró de quatre dígits i una comparació estructural. Només s’eliminen
còpies de `metro-payroll-facts-v1-ANY` demostrades equivalents a la resposta
del compte autenticat. Es preserven les còpies diferents, les de calendaris
personals i les dades actives. Una regressió reprodueix la fallada anterior
i comprova els tres casos amb JSON que ordena les claus de manera diferent.

## Procediment per als anys següents

1. Róber aporta el PDF oficial d’aquell any. Consultar abans aquest document,
   el registre actual, les proves i l’estat de la branca principal a GitHub.
2. Identificar visualment les quatre pàgines de la rotació KLMN estàndard.
   Comprovar any, lletres, font i empremta. No utilitzar les variants inverses.
3. Amb PyMuPDF instal·lat, executar:
   `python scripts/extract-letter-calendar.py FONT.pdf --year ANY --output tests/fixtures/letter-calendar-ANY.json`.
   El lector exigeix la plantilla vectorial verificada i valida cada data,
   columna de dia de setmana i marca D/F. Si canvien la plantilla, l’ordre
   de pàgines o el PDF és escanejat, adaptar i revisar el lector; no forçar-ne
   el resultat ni reutilitzar dates anteriors.
4. Executar `node scripts/review-letter-calendar.mjs tests/fixtures/letter-calendar-ANY.json`.
   Comparar cada diferència amb la pàgina corresponent, inclosos tots els
   mesos. Si hi ha canvis diferents d’AGCG → FEST, revisar el model abans
   d’ampliar el registre: actualment només representa addicions FEST.
5. Afegir ANY al registre de `lib/letter-calendar.ts`, amb una revisió pròpia,
   dates revisades, pàgines i SHA-256. No tocar el patró de 28 dies per
   absorbir excepcions anuals. Les proves exigeixen el fixture de cada any publicat.
6. Executar les proves de lletres, períodes, importacions, sincronització i
   retribucions, lint i build. Revisar la migració amb una còpia sintètica:
   modificacions manuals, períodes, mesos importats, primera càrrega i recàrrega.
7. Desar canvis i resultats progressivament a una branca/PR de GitHub;
   comprovar CI, publicar i revisar l’app. Registrar per separat les proves
   tècniques i la confirmació expressa de Róber. Conservar les fonts originals
   i la versió anterior per reprendre el treball des de qualsevol conversa.

## Proves

`tests/letter-calendar.test.mjs`: comparació completa de tots els anys
registrats amb la lectura independent del PDF, onze canvis 2027, fases
invariables, absència d’extrapolació, càrrega inicial de les quatre lletres,
reconciliació idempotent, canvis manuals i imatges preservats, reassignació
de períodes/LAUDO i descansos sense hores ordinàries/nocturnitat/Plus Convenio
en els perfils compatibles. `tests/payroll-sync.test.mjs` comprova també
la còpia de recuperació dins el compte.

Verificació del candidat: extracció validada de les 1.460 dates i comprovació
visual de les pàgines; suite local de 69 proves superades i una
prova opcional d’imatge privada omesa, inclosa la càrrega d’una ampliació pagada
sense marca manual i una anotació personal. ESLint sense errors i build de producció correcte.
CI del primer commit `f2f1da6` completat correctament (execució `48956126082`).
La comprovació TypeScript completa mostra els mateixos vuit diagnòstics que
la base `05a7d4f`, sense diagnòstics nous: no es declara aquesta comprovació
com a superada. El build manté la configuració existent que no la bloqueja.
S’ha actualitzat una asserció antiga del resum retributiu perquè verifiqui
la presentació ja publicada dels valors resolts diferents de zero.

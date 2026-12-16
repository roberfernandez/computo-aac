# Vaga: servei previst per a Nòmina · 17/12/2026

## Canvi i límits

El productor de fets retributius afegeix `activity.strike` només a les dates marcades individualment `HUELGA_LEGAL`. Conté `version: 1`, `minutes` i l'horari previst. Reutilitza `calcDay` amb situació de treball sobre la mateixa data, perfil i modificacions: no duplica les taules horàries a Nòmina.

El calendari base ha d'acreditar una jornada AGCG. FEST/DCOM exporten zero; una base o un horari desconeguts exporten `minutes: null`. Es conserven a zero les hores treballades, la nocturnitat, l'Hora Nona i el Plus Convenio del dia de vaga. La resta de dies i les valoracions SAP no canvien. No hi ha cap data general de vaga marcada per a altres usuaris.

És un afegit compatible a l'export existent. Nòmina nova conserva pendent la durada d'una vaga procedent d'un export antic; obrir Còmput regenera i sincronitza els fets amb el mecanisme existent. No s'escriuen ni es migren calendaris personals.

## Estat i continuïtat

Base publicada: `bc9d37ea350fd846d2be76108386314cedf5a617`. Coordinat amb `roberfernandez/nomina`, mòdul `src/strike-deductions.js`. Desplegar el productor abans del consumidor. Els tests cobreixen torns T8/T4/T5, percentatges parcials, tipus de jornada diferents, descans i base desconeguda; la integració de Nòmina comprova el productor real i el seu parser.

Candidata pendent de comprovació funcional expressa. No es publiquen dades personals ni rebuts. Les PR conserven els commits i l'estat dels desplegaments.

Verificació local: build Next estàtic complet; ESLint sense errors (25 advertiments preexistents); 56 proves específiques superades. La suite àmplia té 232 superades i els mateixos 11 errors que la base sense aquest canvi (alguns encara esperen artefactes Vinext a `dist`); comparació executada sobre el mateix entorn, sense errors nous. La integració real del consumidor també supera el recorregut complet de vaga.

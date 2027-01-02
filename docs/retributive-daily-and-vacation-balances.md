# Còmput AAC: detall retributiu i saldos de vacances

## Abast del canvi

Aquest canvi agrupa tres millores de presentació i seguiment:

1. El resum mensual mostra **Diumenges treballats (Plus Festiu)** quan el recompte és superior a zero.
2. El detall diari amplia la taula de set a catorze columnes. No s'afegeix una columna separada d'hores ordinàries perquè ja es mostra la jornada.
3. La previsió anual substitueix els quatre camps antics per dos blocs de saldos: vacances de l'exercici i saldos de l'exercici anterior.

## Detall diari

Les set columnes afegides són:

- Plus Conveni
- Diumenges treballats (Plus Festiu)
- Plus Festivo Oficial
- P. Festivo Oficial E
- P. Festivo Trabajado E
- Plus día Especial
- Primas en Vacaciones

Els càlculs es deriven de les dades laborals de Còmput i del motor compartit `calculateEntitlement`; no es creen fórmules retributives paral·leles. Les prestacions atribuïdes a un torn nocturn es mostren en la data d'origen que determina el motor, inclosos els encavalcaments amb festius i els límits de mes/any.

En una columna diària:
- `0` significa que el concepte no correspon aquell dia.
- Un valor positiu indica la unitat o el dia computable.
- `—` indica que no hi ha dades suficients per determinar-lo.

La taula manté totes les columnes visibles i es pot desplaçar horitzontalment en pantalles estretes.

## Saldos de vacances i còmput anterior

### Vacances de l'exercici actual

El saldo prioritza el contingent de SAP quan està disponible: dret, dies assignats, saldo pendent i dies laborables identificats. També resta els dies de vacances de l'exercici anterior que s'hagin gaudit durant el següent exercici dins del termini.

La informació de contingent es llegeix de la proposta SAP local o del resum privat anual sincronitzat. Si no hi ha dades suficients, es mostra com a pendent de dades; no es converteix en zero.

### Saldos de l'exercici anterior

Es mostren per separat:

- Vacances de l'any anterior: gaudi fins al **31 de març** de l'any actual.
- Còmput positiu de l'any anterior: aplicació fins al **30 d'abril** de l'any actual.

No s'acumulen saldos de diversos exercicis: en cada exercici només es tracta el saldo immediatament anterior. El gaudi de vacances anteriors i l'ús de còmput anterior es resten de la seva bossa corresponent.

A partir del venciment, les noves assignacions manuals o períodes que intentin consumir aquests saldos es rebutgen. Si SAP importa un concepte de l'exercici anterior fora de termini, el dia queda en revisió en lloc de consumir un saldo caducat.

Els dies de vacances anteriors i el còmput positiu anterior són conceptes diferents i no es barregen.

### Controls retirats

S'eliminen el comptador «Mesos confirmats», els controls «Confirmat/Previst» dels mesos i l'entrada manual «Pendents en començar». Els calendaris continuen sent editables; no cal confirmar cada mes.

La clau local antiga `metro-prior-${year}` deixa de participar en el càlcul. Es conserva només com a dada llegada inerta fins que una neteja futura la pugui retirar sense afectar compatibilitat.

## Validació

Les proves cobreixen:
- atribució diària dels plusos al dia d'origen del torn;
- festius que travessen el límit de mes i d'any;
- valors zero i dades pendents a les columnes diàries;
- recompte de diumenges del resum mensual;
- caducitat de vacances anteriors el 31/03;
- caducitat de còmput anterior el 30/04;
- importació SAP fora de termini marcada per revisar;
- absència dels controls de confirmació mensual i del saldo manual inicial.

La versió només es considera validada després de la comprovació funcional de Róber en la miniapp publicada.

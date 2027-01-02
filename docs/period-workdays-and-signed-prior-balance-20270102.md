# Candidata: cómput de períodes i saldo anterior signat

Data: 02/01/2027. Correcció posterior a la candidata publicada 6277ca8.

## Períodes afegits
- Vacances: comptar només dates de treball (AGCG) dins de l'interval; DCOM i FEST no consumeixen vacances.
- MINI: mateix criteri; el total es presenta com a RJ assignats. Es manté la marca LAUDO del primer dia del període.
- La regla d'aplicació ja consulta el cicle laboral; el comptador anterior, però, sumava qualsevol dia amb periodId. Ara el recompte consulta la fase del cicle oficial o, si no n'hi ha, el calendari original preservat.
- Migració segura dels calendaris desats: si una assignació antiga de període cau en DCOM/FEST segons la font de calendari verificable, es restaura el dia original i s'elimina periodId. Abans es conserva el JSON original en metro-calendar-backup-<year>-period-workdays-v1. La migració s'executa per tots els exercicis desats a l'inici; els dies sense font verificable no es canvien i es mostren com pendents de verificar.
- No es modifica el calendari original ni es converteixen dates desconegudes en dies laborables.

## Saldos de l'exercici anterior
- Vacances: fins al 31/03 inclusiu. «Saldo caducat» és la quota que quedava sense gaudir en acabar el termini. Les anotacions de VAC_ANTERIOR posteriors al 31/03 són avisos d'assignació fora de termini i no redueixen el saldo; no són una segona quota.
- Còmput: nom neutral «Saldo de còmput anterior», fins al 30/04 inclusiu. Es conserva el signe del saldo; no es limita a zero quan és negatiu. Després del termini es mostra com a vençut amb el seu valor signat.
- Les anotacions de còmput posteriors al 30/04 es mostren com a avisos i no s'incorporen al saldo anterior.

## Seguretat i proves
- Còpia prèvia per any abans de qualsevol reparació; no se sobreescriu una còpia de seguretat existent.
- Si no es pot conservar una còpia local o remota, no es modifica aquell exercici.
- Proves: tests/period-assignments.test.mjs, tests/monthly-pay-concepts.test.mjs, tests/periods.test.mjs.
- Candidata no validada fins a CI i prova visual de l'usuari.

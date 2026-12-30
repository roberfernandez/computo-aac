# Pont SAP Windows 0.2.1 · exercicis històrics · 30/12/2026

Incidència: el servidor `sap-admin-ticket` ja admetia anys des de 2020, però `background.mjs` rebutjava qualsevol tiquet Windows anterior a 2024 (`grantValid`). Això impedia iniciar l'extracció històrica des de Windows encara que el servidor hagués emès el tiquet.

Canvi: límit inferior Windows 2024 → 2020. El màxim continua governat pel servidor (any actual). Es manté la verificació de signatura, uid, expiració, nonce, callback, identitat SAP i perfil Còmput. No es modifica l'extractor ni el protocol de dades.

Distribució: versió de l'extensió i de l'instal·lador 0.2.1. El workflow prepara el ZIP Chrome i publica el nou EXE com a release `sap-windows-installer-v0.2.1`. L'usuari ha de desactivar el pont antic i carregar la carpeta nova que prepara l'instal·lador.

Validació automàtica: el workflow executa `tests/sap-windows-bridge.test.mjs` i `tests/sap-bridge-onboarding.test.mjs`. Inclou regressió del rang 2020 i coherència de versions. Estat real: pendent de prova de Róber amb SAP Windows per a 2021; no marcar com a validat fins a la seva confirmació.

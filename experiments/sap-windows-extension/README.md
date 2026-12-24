# Còmput AAC · Pont SAP per a Chrome (Windows) — candidata 0.2.0

Extensió Manifest V3 que executa el **mateix extractor SAP de l'auxiliar Android**, directament al portal TMB que l'usuari ha obert i autenticat. No és una app de Windows ni un sistema que comparteixi sessions SAP entre treballadors.

## Objectiu i estat

- **Pilot per a Windows/Chrome. No verificat encara amb una sessió SAP real de Windows.**
- De moment, el botó Còmput i la funció de tiquets continuen restringits al perfil administrador. **No està habilitat encara per als companys**: és una decisió expressa de seguretat fins a completar la prova d'aïllament per compte.
- El codi no conté identificadors d'empleat, dades mèdiques, nòmines individuals ni credencials.
- Un únic paquet d'extensió podrà servir a tots els usuaris quan el backend emeti tiquets individualment i s'hagi comprovat l'aïllament.

## Instal·lació a Windows

Extensió candidata **0.2.0**, sense prova real amb SAP de Windows.
La [guia de distribució actual](../../docs/sap-chrome-webstore.md) distingeix l'EXE de prova existent, que només prepara fitxers, de l'activació manual a Chrome (mode desenvolupador i càrrega sense empaquetar). Si l'equip ho bloqueja, aturar-se sense canviar proteccions o polítiques. La nova guia in-app està en una candidata sense desplegar; la consulta sincronitzada es conserva.
No hi ha cap fitxa Web Store verificada i no s'ha autoritzat publicar-la. Les opcions Private/Unlisted són decisions futures que requereixen revisió i autorització.

## Seguretat i privacitat

- Permisos **Chrome**: únicament scripting/tabs/storage i orígens de Còmput, portal TMB i Supabase del projecte.
- No utilitza API `cookies`, `webRequest`, `<all_urls>` ni executables externs.
- El portal TMB gestiona la seva autenticació; el pont **no demana, llegeix ni guarda contrasenyes ni cookies corporatives**.
- El servidor d'autorització comprova el tiquet signat HMAC. Les extensions poden **verificar** tiquets, però **no emetre'ls**. La concessió és d'un compte, any i operació, i caduca als 15 minuts.
- Abans d'obrir TMB i abans de desar, el navegador verifica el compte privat de Còmput i l'operació pendent amb el mateix nonce. L'emmagatzematge IndexedDB de Còmput es modifica **atòmicament**: substitució anual + historial + consum del nonce.
- Només es conserven localment dates, conceptes, unitats i codi de concepte de les valoracions. **El pont no envia directament valoracions ni credencials SAP a Supabase.** Després de la importació, Còmput sincronitza una còpia reduïda de valoracions al compte privat de l'usuari a Supabase, amb RLS; no envia credencials. Existeix una transferència anual opcional i explícita de calendari/activitats a l’espai privat, separada de les valoracions mínimes. Les valoracions no passen per la missatgeria `window.postMessage`; el missatge de la web a l'extensió conté exclusivament el tiquet temporal.
- Un resultat SAP incomplet, de més antiguitat o d'un altre any **no substitueix** la còpia activa.
- La separació entre usuaris es basa en autenticació Supabase i claus `uid:year`, no en un UUID embegut al repositori.
- Cal confirmar les polítiques internes de TMB sobre aquesta forma d'accés abans de distribuir a altres treballadors.

## Prova de robustesa pendent

La validació en GitHub pot comprovar sintaxi, congruència del protocol, autorització i compilació, però no pot executar un login real de TMB. A Windows cal comprovar específicament:
- què passa amb SSO/MFA i quan Chrome bloqueja finestres o scripts,
- que la detecció del propi número d'empleat de SAP no barregi registres,
- integritat dels 12 mesos i del calendari anual,
- reentrada després de cancel·lacions, tokens caducats o tancament del portal,
- un segon compte de prova amb dades separades i permisos correctes.

## Funcionalitats no incloses

- Publicació i revisió a Chrome Web Store (paquet de pujada preparat, encara no publicat).
- Autorització general per a companys, encara desactivada al servidor.
- La sincronització privada de valoracions SAP entre dispositius està implementada a la web Còmput AAC. Les **diferències acceptades** també es desen en l'espai privat de cada usuari. L'extracció directa encara depèn d'un pont compatible (Android o Windows Chrome).

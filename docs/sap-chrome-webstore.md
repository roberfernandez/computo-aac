# Pont SAP Windows · distribució candidata

Estat actual i evidències: [continuïtat SAP](sap-estat-plataformes-20261224.md).
No hi ha cap fitxa Chrome Web Store verificada per oferir als usuaris. No s'ha autoritzat publicar una extensió ni desplegar la guia candidata de Còmput.

## Pilot Windows 0.2.0

L'EXE existent a [GitHub Releases](https://github.com/roberfernandez/computo-aac/releases/tag/sap-windows-installer-v0.2.0) és Windows x64 i sense signatura digital. Prepara la carpeta `%LOCALAPPDATA%\ComputoAAC\PontSAPChrome\v0.2.0`, intenta copiar la ruta al porta-retalls i obrir Chrome. No activa l'extensió.

L'usuari autoritzat ha d'obrir `chrome://extensions/`, desactivar una còpia anterior si existeix, activar mode desenvolupador, prémer «Carrega sense empaquetar» i seleccionar la carpeta. Després ha de recarregar Còmput i veure el pont detectat. Si les polítiques o proteccions ho impedeixen, s'atura; no es modifiquen polítiques ni es desactiva seguretat. La consulta sincronitzada continua disponible. No s'ha provat amb SAP real de Windows.

## Possible distribució futura

Fonts oficials comprovades el 24/12/2026:
- https://developer.chrome.com/docs/extensions/how-to/distribute/install-extensions
- https://developer.chrome.com/docs/webstore/cws-dashboard-distribution

La instal·lació externa ordinària a Windows requereix un paquet de Web Store i consentiment. El pilot local sense empaquetar té els passos manuals anteriors. Un EXE propi no pot substituir aquests requisits.

Abans de recomanar la botiga cal autorització de publicació, compte de desenvolupador, declaracions de permisos/dades, política de privacitat i revisió Google. Private limita la instal·lació als comptes Google de prova o grups designats, però té els mateixos requisits de política/revisió. Unlisted permet instal·lar amb l'enllaç i no és un control d'accés. La distribució per domini requereix configuració de Google Workspace.

Els workflows preparen un ZIP amb manifest a l'arrel per a revisió, no una extensió publicada. El workflow de release només publica a main; les PR candidates no publiquen. La variable antiga `SAP_BRIDGE_CHROME_WEBSTORE_ID` no acredita que existeixi una fitxa ni actua com a via d'instal·lació en la nova guia. No publicar ni desplegar sense autorització expressa.

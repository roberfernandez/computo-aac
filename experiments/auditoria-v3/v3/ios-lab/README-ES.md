# Laboratorio iOS · viabilidad del transporte GM (E1–E3 ampliadas)

Versión 0.2.1. Estado: **experimental, sin publicar, sin validar en iPhone**. No se ha subido nada a GitHub ni a Supabase.
Los 11 tests de Node cubren la lógica de transporte con un GM simulado. La navegación entre orígenes, la cuota real de `storage.local` de Safari y el comportamiento de Userscripts solo se pueden comprobar en un iPhone.

## Archivos
| Archivo | Función |
|---|---|
| `ios-lab/computo-ios-lab.user.js` | Userscript (v0.1.0). Núcleo de transporte + orquestación + panel. |
| `ios-lab/computo-ios-lab.meta.js` | Metadatos para `@updateURL`. |
| `ios-lab/index.html` | Página de instalación y diagnóstico (destino previsto: `/computo-aac/ios-lab/`). |
| `tests/ios-lab.core.test.mjs` | `node --test`: integridad, interrupciones, caducidad, limpieza. |

## Orígenes (ambos nuestros, sin servicios nuevos)
- A: `https://lab.invalid/computo-aac/ios-lab/*` (GitHub Pages ya existente).
- B: `https://backend.invalid/rest/v1/*`: tu proyecto Supabase actual. Sin cabecera `apikey`, la pasarela REST responde 401 con un JSON; esa respuesta es el «documento» donde se inyecta el script. No se envía ni se lee ningún dato y no se invoca ninguna función.
- Es un origen de sitio distinto (`supabase.co` frente a `github.io`), como lo serían `tmb.cat` y `github.io`.
- **Hipótesis a comprobar primero (E0):** que Userscripts inyecte en un documento JSON/texto de Safari. Si no lo hiciera, alternativas sin coste: (1) `raw.githubusercontent.com` si el repositorio es público (Ull ya pide ese permiso); (2) una organización gratuita de GitHub con su propio `*.github.io`.
- No se incluye `launcher.tmb.cat`. Añadirlo es un cambio posterior, con nueva versión y nuevo permiso de Safari.

## Qué mide cada prueba
- **Almacenamiento compartido**: A escribe una marca; B la lee y responde; A comprueba la respuesta.
- **Transferencias**: 0,25 / 1 / 3 / 6 MB, en fragmentos de 24.000 caracteres (igual que `Receiver`) y en clave única; en ambos sentidos. Tiempos de escritura (E), lectura (L), SHA-256 (H) y extremo a extremo con redirección (∑).
- **Redirección automática** A→B y B→A.
- **Interrupciones** (3 variantes): sin commit, fragmento ausente, fragmento alterado. Debe rechazarse todo.
- **Huérfanos**: escritura interrumpida → el barrido la elimina.
- **Limpieza**: tras la tanda no quedan claves `lab:c:`, `lab:s:`, `lab:m:` (comprobado con `listValues`).
- **Caducidad**: dato ya caducado y dato con TTL de 8 s: no se lee y se elimina.
- **Persistencia**: arma el dato; cierra Safari por completo (selector de apps, desliza); reabre la página: debe aparecer ✅.
- **Cambio de app**: durante la espera en B, sal a otra app ≥10 s y vuelve; los datos deben estar intactos y la vuelta a A completarse.
- **Instalación/actualización**: compara la versión instalada con `<meta name="lab-latest">`.

## Cómo probar (sin ordenador)
1. Abre la página `index.html` publicada en Safari (iPhone).
2. Pasos 1–3 de la página. Permite `github.io` y `supabase.co` cuando Safari lo pida.
3. Botón «1 · Ejecutar tanda completa». No toques nada hasta que el banner indique el resultado.
4. Botones 2, 3 y 4 por separado. El 3 y el 4 requieren una acción física (cerrar Safari / cambiar de app).
5. «Copiar informe» y pégalo en una nota; no contiene datos personales (solo versión, user-agent y resultados).

## Prueba de actualización
Requiere publicar una v0.1.1 (cambio de `@version` en `.user.js` y `.meta.js`, y `lab-latest` en `index.html`). Mientras no exista, la fila «Instalación» solo demuestra que la versión instalada coincide con la publicada. Userscripts documenta `@version` + `@updateURL` (`.meta.js`) + `@downloadURL` y reconoce que su proceso de actualización no está completo (issue #248): hay que comprobarlo en el iPhone.

## Criterios de lectura
- Si «GM compartido» falla: el puente basado en `GM.setValue` no es viable; pasar al respaldo.
- Si 6 MB falla en una clave pero pasa en fragmentos: usar fragmentos. Si falla en ambos: medir hasta dónde llega y decidir si el documento real cabe (un año real suele estar muy por debajo; confirmar con tamaño sintético equivalente).
- Si `listValues` tarda mucho con datos presentes: confirma que el barrido debe seguir sin usarlo (el diseño ya usa un índice propio).
- Ningún ✅ de esta tanda valida el puente SAP: solo el transporte.

## Limpieza
«Borrar todo el laboratorio» elimina todas las claves `lab:*`. Desinstalar el script elimina su espacio GM.

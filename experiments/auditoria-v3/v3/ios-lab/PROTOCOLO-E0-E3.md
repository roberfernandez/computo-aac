# Protocolo E0–E3 · laboratorio iOS 0.2.1 (para ejecutar en un iPhone real)
Datos sintéticos. No usa SAP, credenciales ni datos personales. **Ningún resultado de este protocolo valida el puente SAP**: solo decide si el transporte por Userscripts es viable.
Tiempo: ≈ 15 min. Necesitas: iPhone con Safari, la app Userscripts instalada y la página del laboratorio publicada (`/computo-aac/ios-lab/`). Publicarla requiere tu autorización (cambio en GitHub).

## Antes de empezar
1. Ajustes → Apps → Safari → Extensiones → Userscripts: activada; permite `lab.invalid` y `backend.invalid` («Permitir siempre»).
2. Abre la página del laboratorio en Safari (no en modo privado). Instala el script con el botón y recarga.
3. Debe verse el texto «Script detectado: v0.2.1» y el panel con todo en ⏳.

## E0 · ¿Se inyecta en el segundo origen?
- Pulsa «Ejecutar tanda» y espera. Si Safari pide permiso para `supabase.co`, concédelo y vuelve a la pestaña.
- **Resultado visible:** la barra inferior de la segunda página muestra «Laboratorio iOS v0.2.1 · origen B». 
- ✅ Aparece el panel en B y la tanda vuelve sola a la página A. ❌ La pantalla de B es solo texto JSON sin panel → anota «E0 ❌» y no sigas con E1–E3 en ese origen.

## E1 · ¿Se comparte el almacenamiento entre los dos orígenes?
- Fila «GM compartido entre github.io y supabase.co» y filas «Redirección A→B / B→A».
- ✅ las tres en verde. ❌ cualquiera en rojo.

## E2 · ¿Cabe y es rápido?
- Tabla de transferencias (0,25 / 1 / 3 / 6 MB, fragmentos y clave única, ida y vuelta). Cada celda muestra E (escritura), L (lectura), H (hash) y ∑ (total).
- ✅ todas las celdas de «Fragmentos» en verde. Anota el mayor ∑ y el menor tamaño que falle en «Clave única». Si 6 MB falla, apunta hasta dónde llegó (el documento SAP real suele ser mucho menor; hay que medirlo en el siguiente paso).

## E3 · Robustez
1. «2 · Prueba de caducidad» (≈12 s): dos filas «Caducidad» en verde.
2. «3 · Armar persistencia»: cierra Safari por completo (selector de apps, desliza hacia arriba), vuelve a abrir la página del laboratorio. ✅ aparece «Persistencia … dato intacto tras …».
3. «4 · Prueba de cambio de app»: cuando se abra la segunda página, sal a otra app ≥ 10 s y vuelve. ✅ «Recuperación tras cambiar de app» en verde.
4. En la tanda: filas «Interrupción …» (3) y «Sin datos residuales» en verde.

## Cómo anotar
Pulsa «Copiar informe» y pégalo en Notas. Escribe además: modelo de iPhone, versión de iOS, versión de Userscripts, si saltaron avisos de permisos. El informe no contiene datos personales.

## Lectura de resultados
| Resultado | Qué significa |
|---|---|
| E0 ❌ | El puente basado en Userscripts no puede usar ese origen; se decide con evidencia (no antes) qué hacer con el origen B |
| E1 ❌ | `GM.setValue` no sirve para pasar datos entre dominios |
| E2 parcial | Se pueden usar fragmentos; hay que medir un documento del tamaño real |
| E3 ❌ | El diseño necesita más tolerancia a interrupciones antes de pensar en SAP |
| Todo ✅ | Solo autoriza el siguiente paso: prueba con `launcher.tmb.cat` y datos propios, sin consultas SAP reales hasta que lo decidas |
Un banner verde no sustituye tu confirmación.

"use client";

const VERSION="0.2.1";
const INSTALLER=`https://github.com/roberfernandez/computo-aac/releases/download/sap-windows-installer-v${VERSION}/PontSAP-Windows-Instalador-Prueba-v${VERSION}.exe`;
export default function SapWindowsGuide({detected,chrome}:{detected:boolean;chrome:boolean}){
  if(detected)return <p role="status" className="text-xs text-emerald-200">Pont de Chrome detectat. La detecció no confirma la versió. Comprova a <code>chrome://extensions/</code> que hi consta la versió {VERSION} abans de consultar SAP. La 0.2.0 no admet anys anteriors a 2024. Pendent de prova real a Windows.</p>;
  return <div className="space-y-2 rounded border border-white/20 p-3 text-xs">
    <p role="status">No s’ha detectat el pont SAP en aquest navegador. Pots continuar consultant la còpia privada sincronitzada.</p>
    {!chrome&&<p className="text-amber-200">Per provar l’extracció a Windows, obre Còmput amb Google Chrome. Aquest instal·lador està preparat per a Chrome; altres navegadors no estan comprovats.</p>}
    <details>
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-[#f7ca6e]">Instal·lar el pont de prova · Windows</summary>
      <div className="space-y-3">
        <p>Extensió candidata {VERSION}, pendent de prova amb SAP real. L’EXE per a Windows x64 prepara els fitxers; l’activació a Chrome és manual. No hi ha una fitxa de Chrome Web Store verificada per instal·lar-la.</p>
        <a href={INSTALLER} className="block rounded-lg bg-[#f7ca6e] p-3 text-center font-semibold text-[#10212a]">Descarregar pont SAP · Windows {VERSION} (EXE de prova)</a>
        <p className="text-amber-200">Executable sense signatura digital. Si Windows o les polítiques de l’equip bloquegen la instal·lació, atura’t i conserva la consulta sincronitzada; no desactivis proteccions ni canviïs polítiques.</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Obre l’EXE només al teu equip autoritzat. Prepararà els fitxers a <code>%LOCALAPPDATA%\ComputoAAC\PontSAPChrome\v{VERSION}</code> i mostrarà la ruta. Si pot, la copiarà al porta-retalls i obrirà Chrome.</li>
          <li>Al teu perfil de Google Chrome, obre <code>chrome://extensions/</code>. Si hi ha un Pont SAP anterior, desactiva’l per evitar dues còpies actives.</li>
          <li>Activa <b>Mode de desenvolupador</b>, prem <b>Carrega sense empaquetar</b> i selecciona la carpeta indicada. Si aquesta opció està bloquejada, no continuïs.</li>
          <li>Torna a Còmput i recarrega la pàgina. Ha d’aparèixer «Pont de Chrome detectat» abans de provar SAP. Conserva la carpeta mentre utilitzis l’extensió.</li>
        </ol>
        <button type="button" className="min-h-11 w-full rounded border border-white/30 p-2" onClick={()=>window.location.reload()}>Comprovar instal·lació · Recarregar Còmput</button>
        <p>Només per a comptes amb l’accés aprovat. Cada persona entra amb la seva sessió de TMB; el pont no demana ni guarda la contrasenya.</p>
      </div>
    </details>
  </div>;
}

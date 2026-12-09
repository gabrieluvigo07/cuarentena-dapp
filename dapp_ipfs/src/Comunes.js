import React, { useState } from "react";
import { CRITICIDADES, IPFS_GATEWAY, SITUACIONES, descargarDeIpfs, sha256 } from "./utils";

// Etiqueta de color con la situación del equipo
export function Situacion({ sit }) {
  const info = SITUACIONES[sit];
  return <span className={`etiqueta ${info.clase}`}>{info.texto}</span>;
}

// Etiqueta con la criticidad del equipo
export function Criticidad({ valor }) {
  const clases = ["crit-baja", "crit-media", "crit-alta"];
  return <span className={`etiqueta ${clases[valor]}`}>Criticidad {CRITICIDADES[valor].toLowerCase()}</span>;
}

// Enlace a un fichero de IPFS a través del gateway local
export function EnlaceIpfs({ cid, texto }) {
  return (
    <a href={IPFS_GATEWAY + cid} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
      {texto || cid}
    </a>
  );
}

// Descarga la evidencia de IPFS, recalcula su SHA-256 y lo compara con el
// hash que quedó registrado en el contrato al hacer la solicitud.
export function VerificarIntegridad({ cid, hash }) {
  const [estado, setEstado] = useState("inicial");
  const [calculado, setCalculado] = useState("");

  async function verificar(e) {
    e.stopPropagation();
    setEstado("comprobando");
    try {
      const bytes = await descargarDeIpfs(cid);
      const h = await sha256(bytes);
      setCalculado(h);
      setEstado(h.toLowerCase() === hash.toLowerCase() ? "ok" : "fallo");
    } catch (err) {
      console.log(err);
      setEstado("error");
    }
  }

  return (
    <div className="integridad">
      <button className="secundario pequeno" onClick={verificar} disabled={estado === "comprobando"}>
        {estado === "comprobando" ? "Comprobando…" : "Verificar integridad"}
      </button>
      {estado === "ok" && (
        <span className="resultado ok">✔ Íntegra: el SHA-256 coincide con el registrado en la blockchain</span>
      )}
      {estado === "fallo" && (
        <span className="resultado fallo">
          ✘ Alterada: el SHA-256 calculado ({calculado.slice(0, 12)}…) no coincide con el registrado
        </span>
      )}
      {estado === "error" && (
        <span className="resultado fallo">No se pudo descargar de IPFS (¿está arrancado el nodo?)</span>
      )}
    </div>
  );
}

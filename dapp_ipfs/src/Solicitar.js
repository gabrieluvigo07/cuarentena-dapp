import React, { useEffect, useState } from "react";
import { cuentaAtras, eth, leerFichero, sha256, situacionEquipo, subirAIpfs } from "./utils";
import { Criticidad, Situacion } from "./Comunes";

// Formulario del analista: elige un equipo del inventario, adjunta la evidencia
// y solicita la cuarentena pagando la fianza que corresponde a su criticidad.
function Solicitar({ contrato, contratoFirma, equipos, ahora, preseleccion, roles, pausado, ocupado, ejecutar, enviar, avisar, onHecho }) {
  const [idActivo, setIdActivo] = useState(preseleccion ? String(preseleccion) : "");
  const [fianza, setFianza] = useState(null);
  const [fichero, setFichero] = useState(null);

  useEffect(() => {
    if (preseleccion) setIdActivo(String(preseleccion));
  }, [preseleccion]);

  // Fianza que exige el equipo elegido (el doble si su criticidad es alta)
  useEffect(() => {
    setFianza(null);
    if (!idActivo) return;
    contrato.fianzaPorActivo(idActivo).then(setFianza).catch(() => setFianza(null));
  }, [contrato, idActivo]);

  const disponibles = equipos.filter((e) => e.activo);
  const elegido = equipos.find((e) => String(e.id) === idActivo);
  const sit = elegido ? situacionEquipo(elegido, ahora) : null;

  const solicitar = (e) => {
    e.preventDefault();
    ejecutar(async () => {
      if (!fichero) throw new Error("Selecciona el fichero de evidencia.");
      if (!fianza) throw new Error("No se ha podido leer la fianza del equipo.");

      // 1) Huella SHA-256 del fichero, calculada en el navegador
      avisar("Calculando el SHA-256 de la evidencia…");
      const bytes = await leerFichero(fichero);
      const hash = await sha256(bytes);

      // 2) Simulación con un CID provisional: si el contrato la rechazaría,
      //    se muestra el motivo y la evidencia no llega a subirse a IPFS
      avisar("Comprobando que el contrato aceptaría la solicitud…");
      await contratoFirma.callStatic.solicitarCuarentena(idActivo, "cid-provisional", hash, { value: fianza });

      // 3) Subida a IPFS
      avisar("Subiendo la evidencia a IPFS…");
      const cid = await subirAIpfs(bytes);

      // 4) Transacción con el CID, el hash y la fianza
      avisar(`Evidencia en IPFS (${cid}). Confirma la transacción en MetaMask…`);
      await enviar("solicitarCuarentena", [idActivo, cid, hash], { value: fianza });

      avisar(`Solicitud registrada para «${elegido.nombre}». CID ${cid} · SHA-256 ${hash.slice(0, 14)}…`);
      setFichero(null);
      onHecho(Number(idActivo));
    });
  };

  const esResponsable = roles && (roles.esSOC || roles.esServicio);

  return (
    <section className="tarjeta">
      <h2>Solicitar cuarentena</h2>
      <p className="ayuda">
        La evidencia se sube a IPFS y en la blockchain quedan su CID y su hash SHA-256, calculado en tu
        navegador. Si alguien la modificase después, la huella dejaría de coincidir.
      </p>

      {pausado && <p className="aviso error">El contrato está en pausa: no se pueden hacer solicitudes.</p>}
      {roles && !roles.esAnalista && (
        <p className="aviso error">Tu cuenta no es analista autorizada; el contrato rechazará la solicitud.</p>
      )}
      {esResponsable && (
        <p className="aviso error">
          Eres responsable: no puedes solicitar cuarentenas que luego tendrías que votar.
        </p>
      )}

      <form onSubmit={solicitar}>
        <label>
          Equipo
          <select required value={idActivo} onChange={(e) => setIdActivo(e.target.value)}>
            <option value="">— Elige un equipo —</option>
            {disponibles.map((e) => (
              <option key={e.id} value={e.id}>
                #{e.id} · {e.nombre} ({e.servicio})
              </option>
            ))}
          </select>
        </label>

        {elegido && (
          <div className="ficha">
            <Criticidad valor={elegido.criticidad} /> <Situacion sit={sit} />
            <p className="linea">
              Fianza: <strong>{eth(fianza)}</strong>
              {elegido.criticidad === 2 && " (doble por ser un equipo crítico)"}
            </p>
            {(sit === "votacion" || sit === "cuarentena") && (
              <p className="linea aviso-texto">
                Este equipo ya tiene{" "}
                {sit === "votacion"
                  ? `una votación en curso (cierra en ${cuentaAtras(elegido.solicitud.venceVotacion - ahora)})`
                  : "una cuarentena en curso"}
                : el contrato no admitirá otra solicitud.
              </p>
            )}
          </div>
        )}

        <label>
          Fichero de evidencia (log del EDR, captura, volcado…)
          <input type="file" required onChange={(e) => setFichero(e.target.files[0] || null)} />
        </label>

        <button type="submit" disabled={ocupado || pausado}>
          Subir evidencia y solicitar
        </button>
      </form>
    </section>
  );
}

export default Solicitar;

import React, { useEffect, useState } from "react";
import {
  ESTADOS,
  corta,
  cuentaAtras,
  eth,
  fecha,
  igual,
  leerFichero,
  leerSolicitud,
  num,
  rolEnSolicitud,
  situacionEquipo,
  subirAIpfs,
  textoVoto,
} from "./utils";
import { Criticidad, EnlaceIpfs, Situacion, VerificarIntegridad } from "./Comunes";

// Ficha de un equipo: solicitud actual con sus acciones, levantamiento
// anticipado e historial completo de solicitudes (cadena de custodia).
function DetalleEquipo({ contrato, contratoFirma, equipo, cuenta, roles, ahora, refresco, pausado, ocupado, ejecutar, enviar, avisar, onVolver, onSolicitar }) {
  const [historial, setHistorial] = useState([]);
  const [informe, setInforme] = useState(null);

  // Historial de solicitudes del equipo (de la más reciente a la más antigua)
  useEffect(() => {
    let vigente = true;
    async function cargar() {
      const ids = await contrato.obtenerHistorialActivo(equipo.id);
      const lista = await Promise.all(ids.map((id) => leerSolicitud(contrato, id)));
      if (vigente) setHistorial(lista.reverse());
    }
    cargar().catch(console.log);
    return () => {
      vigente = false;
    };
  }, [contrato, equipo.id, refresco]);

  const sit = situacionEquipo(equipo, ahora);
  const s = equipo.solicitud;
  const rol = s ? rolEnSolicitud(cuenta, s) : null;
  const pendiente = s && s.estado === 0 && ahora <= s.venceVotacion;
  const vencida = s && s.estado === 0 && ahora > s.venceVotacion;
  const enCuarentena = s && s.estado === 1 && ahora < s.finCuarentena;

  const accion = (funcion, args, texto) =>
    ejecutar(async () => {
      await enviar(funcion, args);
      avisar(texto);
    });

  const votar = (aprueba) =>
    accion(
      rol === "soc" ? "votarSOC" : "votarResponsableServicio",
      [s.id, aprueba],
      `Voto registrado: ${aprueba ? "a favor" : "en contra"}.`
    );

  const pedirLevantamiento = (e) => {
    e.preventDefault();
    ejecutar(async () => {
      if (!informe) throw new Error("Selecciona el informe de remediación.");
      avisar("Comprobando que el contrato aceptaría la petición…");
      await contratoFirma.callStatic.solicitarLevantamiento(equipo.id, "cid-provisional");
      avisar("Subiendo el informe de remediación a IPFS…");
      const cid = await subirAIpfs(await leerFichero(informe));
      avisar(`Informe en IPFS (${cid}). Confirma la transacción en MetaMask…`);
      await enviar("solicitarLevantamiento", [equipo.id, cid]);
      avisar("Levantamiento solicitado: falta que lo aprueben el SOC y el responsable del servicio.");
      setInforme(null);
    });
  };

  const yaAprobeLevantamiento = rol === "soc" ? s?.levVotoSOC : s?.levVotoServicio;

  return (
    <section className="tarjeta">
      <button className="secundario pequeno" onClick={onVolver}>
        ← Volver al panel
      </button>

      <div className="detalle-cabecera">
        <div>
          <h2>{equipo.nombre}</h2>
          <p className="linea">
            Equipo #{equipo.id} · Servicio: {equipo.servicio}
          </p>
        </div>
        <div className="etiquetas">
          <Criticidad valor={equipo.criticidad} />
          <Situacion sit={sit} />
        </div>
      </div>

      {enCuarentena && <p className="tiempo">Cuarentena hasta {fecha(s.finCuarentena)} (quedan {cuentaAtras(s.finCuarentena - ahora)})</p>}
      {pendiente && <p className="tiempo">La votación cierra en {cuentaAtras(s.venceVotacion - ahora)}</p>}

      {!s && <p className="ayuda">Este equipo no ha tenido ninguna solicitud de cuarentena.</p>}

      {s && (
        <div className="detalle">
          <h3>Solicitud actual (n.º {s.id})</h3>
          <dl>
            <dt>Estado</dt>
            <dd>
              {ESTADOS[s.estado]}
              {vencida && " (plazo vencido sin resolver)"}
            </dd>
            <dt>Solicitante</dt>
            <dd>{corta(s.solicitante)}</dd>
            <dt>Voto SOC</dt>
            <dd>
              {textoVoto(s.votoSOC, s.apruebaSOC)} ({corta(s.aprobadorSOC)})
            </dd>
            <dt>Voto servicio</dt>
            <dd>
              {textoVoto(s.votoServicio, s.apruebaServicio)} ({corta(s.responsableServicio)})
            </dd>
            <dt>Fin de la votación</dt>
            <dd>{fecha(s.venceVotacion)}</dd>
            <dt>Fianza</dt>
            <dd>{eth(s.fianza)}</dd>
            <dt>Evidencia</dt>
            <dd>
              <EnlaceIpfs cid={s.cid} />
              <br />
              <span className="mono">SHA-256 {s.hash}</span>
              <VerificarIntegridad cid={s.cid} hash={s.hash} />
            </dd>
            {s.remediacion && (
              <>
                <dt>Informe de limpieza</dt>
                <dd>
                  <EnlaceIpfs cid={s.remediacion} />
                  <br />
                  SOC: {s.levVotoSOC ? "aprobado" : "pendiente"} · Servicio:{" "}
                  {s.levVotoServicio ? "aprobado" : "pendiente"}
                </dd>
              </>
            )}
          </dl>

          <div className="acciones">
            {pendiente && rol && !(rol === "soc" ? s.votoSOC : s.votoServicio) && (
              <>
                <button disabled={ocupado || pausado} onClick={() => votar(true)}>
                  Aprobar cuarentena ({rol === "soc" ? "SOC" : "servicio"})
                </button>
                <button className="peligro" disabled={ocupado || pausado} onClick={() => votar(false)}>
                  Rechazar
                </button>
              </>
            )}
            {vencida && (
              <button
                className="secundario"
                disabled={ocupado}
                onClick={() => accion("caducarSolicitud", [s.id], "Solicitud marcada como caducada; la fianza vuelve al analista.")}
              >
                Marcar como caducada
              </button>
            )}
            {enCuarentena && s.remediacion && rol && !yaAprobeLevantamiento && (
              <button
                disabled={ocupado || pausado}
                onClick={() =>
                  accion("aprobarLevantamiento", [s.id], "Aprobación del levantamiento registrada.")
                }
              >
                Aprobar levantamiento
              </button>
            )}
            {!pendiente && !enCuarentena && equipo.activo && (
              <button className="secundario" onClick={() => onSolicitar(equipo.id)}>
                Solicitar nueva cuarentena
              </button>
            )}
          </div>
        </div>
      )}

      {!s && equipo.activo && (
        <button className="secundario" onClick={() => onSolicitar(equipo.id)}>
          Solicitar cuarentena
        </button>
      )}

      {enCuarentena && roles?.esAnalista && !rol && (
        <div className="detalle">
          <h3>Levantamiento anticipado</h3>
          <p className="ayuda">
            Si el equipo ya está limpio, sube el informe de remediación. Cuando lo aprueben el SOC y el
            responsable del servicio, la cuarentena termina al instante.
            {s.remediacion && " Ya hay un informe: si subes otro, se reinician las aprobaciones."}
          </p>
          <form onSubmit={pedirLevantamiento}>
            <label>
              Informe de remediación
              <input type="file" required onChange={(e) => setInforme(e.target.files[0] || null)} />
            </label>
            <button type="submit" disabled={ocupado || pausado}>
              Subir informe y pedir levantamiento
            </button>
          </form>
        </div>
      )}

      <div className="detalle">
        <h3>Historial de solicitudes</h3>
        {historial.length === 0 ? (
          <p className="ayuda">Sin solicitudes.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>N.º</th>
                <th>Estado</th>
                <th>Solicitante</th>
                <th>SOC</th>
                <th>Servicio</th>
                <th>Fin votación</th>
                <th>Evidencia</th>
                <th>Informe</th>
              </tr>
            </thead>
            <tbody>
              {historial.map((h) => (
                <tr key={h.id} className={igual(h.solicitante, cuenta) ? "mia" : ""}>
                  <td>{h.id}</td>
                  <td>
                    {ESTADOS[h.estado]}
                    {h.estado === 0 && ahora > h.venceVotacion && " (vencida)"}
                  </td>
                  <td>{corta(h.solicitante)}</td>
                  <td>{textoVoto(h.votoSOC, h.apruebaSOC)}</td>
                  <td>{textoVoto(h.votoServicio, h.apruebaServicio)}</td>
                  <td>{fecha(num(h.venceVotacion))}</td>
                  <td>
                    <EnlaceIpfs cid={h.cid} texto="Ver" />
                  </td>
                  <td>{h.remediacion ? <EnlaceIpfs cid={h.remediacion} texto="Ver" /> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

export default DetalleEquipo;

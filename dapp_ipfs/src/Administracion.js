import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { CRITICIDADES, DIRECCION_CERO, corta, situacionEquipo } from "./utils";

// Pantalla del propietario: inventario, analistas, responsables y pausa.
function Administracion({ contrato, equipos, roles, ahora, pausado, ocupado, ejecutar, enviar, avisar }) {
  const [nombre, setNombre] = useState("");
  const [servicio, setServicio] = useState("");
  const [criticidad, setCriticidad] = useState("1");
  const [idBaja, setIdBaja] = useState("");

  const [direccion, setDireccion] = useState("");
  const [esAnalista, setEsAnalista] = useState(null);

  const [nuevoSOC, setNuevoSOC] = useState("");
  const [nuevoServicio, setNuevoServicio] = useState("");

  const direccionValida = ethers.utils.isAddress(direccion.trim());

  // Al escribir una dirección se consulta si ya es analista
  useEffect(() => {
    setEsAnalista(null);
    if (!direccionValida) return;
    contrato.analistasAutorizados(direccion.trim()).then(setEsAnalista).catch(() => setEsAnalista(null));
  }, [contrato, direccion, direccionValida, ocupado]);

  const registrar = (e) => {
    e.preventDefault();
    ejecutar(async () => {
      await enviar("registrarActivo", [nombre.trim(), servicio.trim(), Number(criticidad)]);
      avisar(`Equipo «${nombre.trim()}» dado de alta en el inventario.`);
      setNombre("");
      setServicio("");
    });
  };

  const darDeBaja = (e) => {
    e.preventDefault();
    ejecutar(async () => {
      await enviar("desactivarActivo", [idBaja]);
      avisar(`Equipo #${idBaja} dado de baja.`);
      setIdBaja("");
    });
  };

  const cambiarAnalista = (autorizar) =>
    ejecutar(async () => {
      const dir = direccion.trim();
      await enviar(autorizar ? "autorizarAnalista" : "revocarAnalista", [dir]);
      avisar(`${corta(dir)} ${autorizar ? "autorizada como analista" : "ya no es analista"}.`);
    });

  const configurar = (e) => {
    e.preventDefault();
    ejecutar(async () => {
      await enviar("configurarResponsables", [nuevoSOC.trim(), nuevoServicio.trim()]);
      avisar("Responsables actualizados. Las solicitudes nuevas los usarán como aprobadores.");
      setNuevoSOC("");
      setNuevoServicio("");
    });
  };

  const cambiarPausa = () =>
    ejecutar(async () => {
      await enviar(pausado ? "reanudar" : "pausar");
      avisar(pausado ? "Contrato reanudado." : "Contrato en pausa.");
    });

  // Solo se pueden dar de baja equipos sin votación ni cuarentena en curso
  const deBajaPosible = equipos.filter((e) => {
    const sit = situacionEquipo(e, ahora);
    return e.activo && sit !== "votacion" && sit !== "cuarentena";
  });

  return (
    <>
      <section className="tarjeta">
        <h2>Inventario de equipos</h2>
        <div className="columnas">
          <form onSubmit={registrar}>
            <h3>Dar de alta</h3>
            <label>
              Nombre (hostname)
              <input required maxLength={64} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="WKS-0002" />
            </label>
            <label>
              Servicio
              <input required maxLength={64} value={servicio} onChange={(e) => setServicio(e.target.value)} placeholder="Contabilidad" />
            </label>
            <label>
              Criticidad
              <select value={criticidad} onChange={(e) => setCriticidad(e.target.value)}>
                {CRITICIDADES.map((c, i) => (
                  <option key={c} value={i}>
                    {c}
                    {i === 2 ? " (fianza doble)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" disabled={ocupado || pausado}>
              Registrar equipo
            </button>
          </form>

          <form onSubmit={darDeBaja}>
            <h3>Dar de baja</h3>
            <label>
              Equipo
              <select required value={idBaja} onChange={(e) => setIdBaja(e.target.value)}>
                <option value="">— Elige un equipo —</option>
                {deBajaPosible.map((e) => (
                  <option key={e.id} value={e.id}>
                    #{e.id} · {e.nombre}
                  </option>
                ))}
              </select>
            </label>
            <p className="ayuda">Solo aparecen los que no tienen votación ni cuarentena en curso.</p>
            <button type="submit" className="peligro" disabled={ocupado || pausado}>
              Dar de baja
            </button>
          </form>
        </div>
      </section>

      <section className="tarjeta">
        <h2>Analistas y responsables</h2>
        <div className="columnas">
          <div className="formulario">
            <h3>Analistas</h3>
            <label>
              Dirección de la cuenta
              <input className="direccion" value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder="0x…" />
            </label>
            {direccion && !direccionValida && <p className="linea aviso-texto">No es una dirección válida.</p>}
            {esAnalista !== null && (
              <p className="linea">{esAnalista ? "✔ Es analista autorizada" : "✘ No es analista"}</p>
            )}
            <div className="acciones">
              <button disabled={ocupado || pausado || !direccionValida || esAnalista} onClick={() => cambiarAnalista(true)}>
                Autorizar
              </button>
              <button className="peligro" disabled={ocupado || !direccionValida || !esAnalista} onClick={() => cambiarAnalista(false)}>
                Revocar
              </button>
            </div>
          </div>

          <form onSubmit={configurar}>
            <h3>Responsables</h3>
            <p className="linea">
              SOC actual: {roles.soc === DIRECCION_CERO ? "sin designar" : corta(roles.soc)}
              <br />
              Servicio actual: {roles.servicio === DIRECCION_CERO ? "sin designar" : corta(roles.servicio)}
            </p>
            <label>
              Nuevo responsable del SOC
              <input className="direccion" required value={nuevoSOC} onChange={(e) => setNuevoSOC(e.target.value)} placeholder="0x…" />
            </label>
            <label>
              Nuevo responsable del servicio
              <input className="direccion" required value={nuevoServicio} onChange={(e) => setNuevoServicio(e.target.value)} placeholder="0x…" />
            </label>
            <p className="ayuda">Deben ser analistas autorizados y cuentas distintas.</p>
            <button type="submit" disabled={ocupado || pausado}>
              Designar responsables
            </button>
          </form>
        </div>
      </section>

      <section className="tarjeta">
        <h2>Pausa de emergencia</h2>
        <p className="ayuda">
          En pausa se bloquean las solicitudes, votaciones y cambios de configuración, pero se pueden seguir
          retirando fianzas y caducando solicitudes vencidas, para que nadie pierda su dinero.
        </p>
        <button className={pausado ? "" : "peligro"} disabled={ocupado} onClick={cambiarPausa}>
          {pausado ? "Reanudar el contrato" : "Pausar el contrato"}
        </button>
      </section>
    </>
  );
}

export default Administracion;

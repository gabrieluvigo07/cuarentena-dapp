import React from "react";
import { corta, cuentaAtras, eth, tareasPendientes } from "./utils";
import { Criticidad, EnlaceIpfs, VerificarIntegridad } from "./Comunes";

// Bandeja del aprobador: solo lo que le toca decidir a la cuenta conectada
// (votaciones abiertas y levantamientos pendientes de su aprobación).
function Bandeja({ equipos, cuenta, roles, ahora, pausado, ocupado, ejecutar, enviar, avisar, onSeleccionar }) {
  const tareas = tareasPendientes(equipos, cuenta, ahora);

  const votar = (t, aprueba) =>
    ejecutar(async () => {
      await enviar(t.rol === "soc" ? "votarSOC" : "votarResponsableServicio", [t.solicitud.id, aprueba]);
      avisar(`Voto registrado sobre «${t.equipo.nombre}»: ${aprueba ? "a favor" : "en contra"}.`);
    });

  const aprobarLevantamiento = (t) =>
    ejecutar(async () => {
      await enviar("aprobarLevantamiento", [t.solicitud.id]);
      avisar(`Levantamiento de «${t.equipo.nombre}» aprobado por tu parte.`);
    });

  const esResponsable = roles && (roles.esSOC || roles.esServicio);

  return (
    <section className="tarjeta">
      <h2>Pendiente de mi decisión</h2>
      {!esResponsable && tareas.length === 0 && (
        <p className="ayuda">
          Tu cuenta no es responsable del SOC ni del servicio, así que no tienes votaciones.
        </p>
      )}
      {esResponsable && tareas.length === 0 && <p className="ayuda">No tienes nada pendiente.</p>}
      {pausado && tareas.length > 0 && (
        <p className="aviso error">El contrato está en pausa: no se puede votar hasta que se reanude.</p>
      )}

      {tareas.map((t) => {
        const s = t.solicitud;
        const clave = `${t.tipo}-${s.id}`;
        return (
          <div key={clave} className={`tarea ${t.tipo === "votacion" ? "ambar" : "rojo"}`}>
            <div className="equipo-titulo">
              <strong className="enlace" onClick={() => onSeleccionar(t.equipo.id)}>
                {t.equipo.nombre} <span className="linea">(#{t.equipo.id} · {t.equipo.servicio})</span>
              </strong>
              <Criticidad valor={t.equipo.criticidad} />
            </div>

            {t.tipo === "votacion" ? (
              <>
                <p className="linea">
                  {corta(s.solicitante)} pide aislar este equipo · fianza {eth(s.fianza)} · votas como{" "}
                  {t.rol === "soc" ? "responsable del SOC" : "responsable del servicio"}
                </p>
                <p className="tiempo">Quedan {cuentaAtras(s.venceVotacion - ahora)} para votar</p>
                <p className="linea">
                  Evidencia: <EnlaceIpfs cid={s.cid} />
                </p>
                <VerificarIntegridad cid={s.cid} hash={s.hash} />
                <div className="acciones">
                  <button disabled={ocupado || pausado} onClick={() => votar(t, true)}>
                    Aprobar cuarentena
                  </button>
                  <button className="peligro" disabled={ocupado || pausado} onClick={() => votar(t, false)}>
                    Rechazar
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="linea">
                  Se pide levantar la cuarentena antes de tiempo (quedan {cuentaAtras(s.finCuarentena - ahora)}).
                </p>
                <p className="linea">
                  Informe de limpieza: <EnlaceIpfs cid={s.remediacion} />
                </p>
                <div className="acciones">
                  <button disabled={ocupado || pausado} onClick={() => aprobarLevantamiento(t)}>
                    Aprobar levantamiento
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}

export default Bandeja;

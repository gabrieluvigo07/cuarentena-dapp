import React, { useState } from "react";
import { SITUACIONES, corta, cuentaAtras, situacionEquipo, textoVoto } from "./utils";
import { Criticidad, Situacion } from "./Comunes";

// Panel con el estado de todos los equipos del inventario.
// Los datos los lee App del contrato; aquí solo se muestran y se filtran.

const FILTROS = [
  { id: "todos", texto: "Todos" },
  { id: "cuarentena", texto: "En cuarentena" },
  { id: "votacion", texto: "En votación" },
  { id: "operativo", texto: "Operativos" },
  { id: "baja", texto: "Dados de baja" },
];

function PanelEquipos({ equipos, cargando, ahora, onSeleccionar }) {
  const [filtro, setFiltro] = useState("todos");
  const [busqueda, setBusqueda] = useState("");

  const conSituacion = equipos.map((e) => ({ ...e, sit: situacionEquipo(e, ahora) }));
  const cuantos = (grupo) => conSituacion.filter((e) => SITUACIONES[e.sit].grupo === grupo).length;

  const texto = busqueda.trim().toLowerCase();
  const visibles = conSituacion.filter(
    (e) =>
      (filtro === "todos" || SITUACIONES[e.sit].grupo === filtro) &&
      (!texto || e.nombre.toLowerCase().includes(texto) || e.servicio.toLowerCase().includes(texto))
  );

  return (
    <section className="tarjeta">
      <h2>Panel de equipos</h2>

      <div className="resumen">
        <div className="cifra rojo">
          <span>{cuantos("cuarentena")}</span>En cuarentena
        </div>
        <div className="cifra ambar">
          <span>{cuantos("votacion")}</span>En votación
        </div>
        <div className="cifra verde">
          <span>{cuantos("operativo")}</span>Operativos
        </div>
        <div className="cifra gris">
          <span>{equipos.length}</span>En inventario
        </div>
      </div>

      <div className="filtros">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            className={filtro === f.id ? "pequeno" : "secundario pequeno"}
            onClick={() => setFiltro(f.id)}
          >
            {f.texto}
          </button>
        ))}
        <input
          className="buscador"
          placeholder="Buscar por nombre o servicio"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </div>

      {cargando && equipos.length === 0 && <p className="ayuda">Leyendo el inventario del contrato…</p>}
      {!cargando && equipos.length === 0 && (
        <p className="ayuda">
          No hay equipos en el inventario. El propietario puede darlos de alta en Administración.
        </p>
      )}
      {equipos.length > 0 && visibles.length === 0 && (
        <p className="ayuda">No hay equipos que cumplan el filtro.</p>
      )}

      <div className="rejilla">
        {visibles.map((e) => {
          const s = e.solicitud;
          return (
            <div
              key={e.id}
              className={`equipo ${SITUACIONES[e.sit].clase}`}
              onClick={() => onSeleccionar(e.id)}
              title="Ver el detalle y el historial de este equipo"
            >
              <div className="equipo-titulo">
                <strong>{e.nombre}</strong>
                <Situacion sit={e.sit} />
              </div>
              <p className="linea">
                #{e.id} · {e.servicio}
              </p>
              <p className="linea">
                <Criticidad valor={e.criticidad} />
              </p>

              {e.sit === "cuarentena" && (
                <p className="tiempo">
                  Se libera en {cuentaAtras(s.finCuarentena - ahora)}
                  {s.remediacion && " · levantamiento solicitado"}
                </p>
              )}
              {e.sit === "votacion" && (
                <p className="tiempo">La votación cierra en {cuentaAtras(s.venceVotacion - ahora)}</p>
              )}
              {e.sit === "vencida" && <p className="tiempo">Nadie votó a tiempo: se puede caducar</p>}

              {s && (
                <p className="linea">
                  Solicitud n.º {s.id} de {corta(s.solicitante)} · SOC: {textoVoto(s.votoSOC, s.apruebaSOC)} ·
                  Servicio: {textoVoto(s.votoServicio, s.apruebaServicio)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default PanelEquipos;

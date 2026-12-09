import React, { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";
import { ethers } from "ethers";

import logo from "./ethereumLogo.png";
import { addresses, abis } from "./contracts";
import {
  ETHERSCAN,
  SEPOLIA_CHAIN_ID,
  corta,
  duracion,
  eth,
  igual,
  leerEquipos,
  mensajeError,
  num,
  tareasPendientes,
} from "./utils";
import PanelEquipos from "./PanelEquipos";
import DetalleEquipo from "./DetalleEquipo";
import Solicitar from "./Solicitar";
import Bandeja from "./Bandeja";
import Administracion from "./Administracion";

// --- Conexión ----------------------------------------------------------------

const DIRECCION_CONTRATO = addresses.cuarentenaV2;
const REFRESCO_MS = 20000; // lectura periódica del contrato

// MetaMask inyecta window.ethereum; con él se crea la conexión a la red
const provider = window.ethereum ? new ethers.providers.Web3Provider(window.ethereum, "any") : null;

// Objeto contrato de solo lectura (para escribir se conecta con el firmante)
const contrato = provider ? new ethers.Contract(DIRECCION_CONTRATO, abis.cuarentenaV2, provider) : null;

// --- Componente principal ----------------------------------------------------

function App() {
  const [cuenta, setCuenta] = useState("");
  const [chainId, setChainId] = useState(null);
  const [roles, setRoles] = useState(null);
  const [pausado, setPausado] = useState(false);
  const [parametros, setParametros] = useState(null);
  const [saldo, setSaldo] = useState(null);

  const [equipos, setEquipos] = useState([]);
  const [cargando, setCargando] = useState(true);

  const [vista, setVista] = useState("panel");
  const [seleccionado, setSeleccionado] = useState(null);
  const [preseleccion, setPreseleccion] = useState(null);

  const [mensaje, setMensaje] = useState("");
  const [ultimaTx, setUltimaTx] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [refresco, setRefresco] = useState(0);
  const [ahora, setAhora] = useState(Math.floor(Date.now() / 1000));

  const contratoFirma = useMemo(
    () => (provider && cuenta ? contrato.connect(provider.getSigner()) : null),
    [cuenta]
  );

  // Datos que dependen de la cuenta conectada
  const cargarDatos = useCallback(async (direccion) => {
    const [propietario, soc, servicio, esAnalista, saldoCuenta, enPausa, plazo, dur, fianzaBase] =
      await Promise.all([
        contrato.propietario(),
        contrato.responsableSOC(),
        contrato.responsableServicio(),
        contrato.analistasAutorizados(direccion),
        contrato.saldoRetirable(direccion),
        contrato.pausado(),
        contrato.PLAZO_VOTACION(),
        contrato.DURACION_CUARENTENA(),
        contrato.FIANZA_BASE(),
      ]);
    setRoles({
      propietario,
      soc,
      servicio,
      esAnalista,
      esPropietario: igual(direccion, propietario),
      esSOC: igual(direccion, soc),
      esServicio: igual(direccion, servicio),
    });
    setSaldo(saldoCuenta);
    setPausado(enPausa);
    setParametros({ plazo: num(plazo), duracion: num(dur), fianzaBase });
  }, []);

  // Inventario completo con la solicitud actual de cada equipo
  const cargarEquipos = useCallback(async () => {
    try {
      setEquipos(await leerEquipos(contrato));
    } catch (e) {
      console.log(e);
    } finally {
      setCargando(false);
    }
  }, []);

  // Conexión inicial con MetaMask y reacción a cambios de cuenta o de red
  useEffect(() => {
    if (!provider) return;

    async function conectar() {
      try {
        const cuentas = await provider.send("eth_requestAccounts", []);
        const red = await provider.getNetwork();
        setChainId(red.chainId);
        setCuenta(cuentas[0]);
      } catch (e) {
        setError(mensajeError(e));
      }
    }
    conectar();

    const recargar = () => window.location.reload();
    window.ethereum.on("accountsChanged", recargar);
    window.ethereum.on("chainChanged", recargar);
    return () => {
      window.ethereum.removeListener("accountsChanged", recargar);
      window.ethereum.removeListener("chainChanged", recargar);
    };
  }, []);

  const redCorrecta = chainId === SEPOLIA_CHAIN_ID;

  // Lectura del contrato: al conectar, tras cada transacción, de forma
  // periódica y cuando el contrato emite cualquier evento (p. ej. un voto
  // hecho desde otra cuenta u otro navegador).
  useEffect(() => {
    if (!redCorrecta || !cuenta) return;
    const leer = () => {
      cargarDatos(cuenta).catch((e) => setError(mensajeError(e)));
      cargarEquipos();
    };
    leer();
    const t = setInterval(leer, REFRESCO_MS);
    const filtro = { address: DIRECCION_CONTRATO };
    provider.on(filtro, leer);
    return () => {
      clearInterval(t);
      provider.off(filtro, leer);
    };
  }, [redCorrecta, cuenta, refresco, cargarDatos, cargarEquipos]);

  // Reloj de 1 s para las cuentas atrás
  useEffect(() => {
    const t = setInterval(() => setAhora(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  // Envía una transacción. Antes la simula (callStatic) para que, si el
  // contrato la va a rechazar, se vea el motivo sin gastar gas.
  async function enviar(funcion, args = [], opciones = {}) {
    await contratoFirma.callStatic[funcion](...args, opciones);
    const tx = await contratoFirma[funcion](...args, opciones);
    setUltimaTx(tx.hash);
    setMensaje("Transacción enviada. Esperando a que se confirme en un bloque…");
    await tx.wait();
    return tx;
  }

  // Envuelve cada acción: bloquea botones, limpia avisos, muestra errores y
  // al terminar vuelve a leer el contrato
  async function ejecutar(accion) {
    setOcupado(true);
    setError("");
    setMensaje("");
    setUltimaTx("");
    try {
      await accion();
    } catch (e) {
      console.log(e);
      setMensaje("");
      setError(mensajeError(e));
    } finally {
      setOcupado(false);
      setRefresco((n) => n + 1);
    }
  }

  const verEquipo = (id) => {
    setSeleccionado(id);
    setVista("equipo");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const irASolicitar = (id) => {
    setPreseleccion(id);
    setVista("solicitar");
  };

  const retirar = () =>
    ejecutar(async () => {
      await enviar("retirar");
      setMensaje("Fianza retirada a tu cuenta.");
    });

  // --- Vista -----------------------------------------------------------------

  if (!provider) {
    return (
      <div className="App">
        <p className="aviso error">No se ha detectado MetaMask en este navegador.</p>
      </div>
    );
  }

  const misRoles = [];
  if (roles) {
    if (roles.esPropietario) misRoles.push("Propietario");
    if (roles.esSOC) misRoles.push("Responsable SOC");
    if (roles.esServicio) misRoles.push("Responsable del servicio");
    if (roles.esAnalista && !roles.esSOC && !roles.esServicio) misRoles.push("Analista");
  }

  const tareas = roles ? tareasPendientes(equipos, cuenta, ahora) : [];
  const equipoSeleccionado = equipos.find((e) => e.id === seleccionado);

  const pestanas = [
    { id: "panel", texto: "Panel" },
    { id: "solicitar", texto: "Solicitar cuarentena" },
    { id: "bandeja", texto: `Por decidir${tareas.length ? ` (${tareas.length})` : ""}` },
    { id: "fianzas", texto: "Fianzas" },
  ];
  if (roles?.esPropietario) pestanas.push({ id: "admin", texto: "Administración" });

  const comunes = { contrato, contratoFirma, cuenta, roles, ahora, pausado, ocupado, ejecutar, enviar, avisar: setMensaje };

  return (
    <div className="App">
      <header className="cabecera">
        <img src={logo} className="logo" alt="logo" />
        <div>
          <h1>Cuarentena colectiva de equipos</h1>
          <p className="sub">
            {cuenta ? `Cuenta ${corta(cuenta)}` : "Conectando con MetaMask…"}
            {misRoles.length > 0 && ` · ${misRoles.join(", ")}`}
            {roles && misRoles.length === 0 && " · Sin rol (solo consulta)"}
          </p>
          {parametros && (
            <p className="sub">
              Votación {duracion(parametros.plazo)} · Cuarentena {duracion(parametros.duracion)} · Fianza base{" "}
              {eth(parametros.fianzaBase)} ·{" "}
              <a href={`${ETHERSCAN}/address/${DIRECCION_CONTRATO}`} target="_blank" rel="noreferrer">
                Contrato {corta(DIRECCION_CONTRATO)}
              </a>
            </p>
          )}
        </div>
      </header>

      {chainId !== null && !redCorrecta && (
        <p className="aviso error">MetaMask no está en Sepolia para este sitio. Cambia de red y la página se recargará.</p>
      )}
      {pausado && (
        <p className="aviso error">
          ⏸ Contrato en pausa de emergencia: solo se pueden consultar datos, retirar fianzas y caducar solicitudes vencidas.
        </p>
      )}
      {mensaje && (
        <p className="aviso">
          {mensaje}
          {ultimaTx && (
            <>
              {" "}
              <a href={`${ETHERSCAN}/tx/${ultimaTx}`} target="_blank" rel="noreferrer">
                Ver transacción
              </a>
            </>
          )}
        </p>
      )}
      {error && <p className="aviso error">Error: {error}</p>}

      {redCorrecta && (
        <>
          <nav className="pestanas">
            {pestanas.map((p) => (
              <button
                key={p.id}
                className={vista === p.id || (vista === "equipo" && p.id === "panel") ? "activa" : ""}
                onClick={() => setVista(p.id)}
              >
                {p.texto}
              </button>
            ))}
          </nav>

          <main>
            {vista === "panel" && (
              <PanelEquipos equipos={equipos} cargando={cargando} ahora={ahora} onSeleccionar={verEquipo} />
            )}

            {vista === "equipo" && equipoSeleccionado && (
              <DetalleEquipo
                {...comunes}
                equipo={equipoSeleccionado}
                refresco={refresco}
                onVolver={() => setVista("panel")}
                onSolicitar={irASolicitar}
              />
            )}

            {vista === "solicitar" && (
              <Solicitar {...comunes} equipos={equipos} preseleccion={preseleccion} onHecho={verEquipo} />
            )}

            {vista === "bandeja" && <Bandeja {...comunes} equipos={equipos} onSeleccionar={verEquipo} />}

            {vista === "fianzas" && (
              <section className="tarjeta">
                <h2>Fianzas</h2>
                <p className="ayuda">
                  El contrato no envía el dinero automáticamente: apunta el saldo de cada cuenta y cada una lo
                  retira cuando quiere (patrón pull-payment). Se puede retirar incluso con el contrato en pausa.
                </p>
                <p>
                  Saldo que puedes retirar: <strong>{eth(saldo)}</strong>
                </p>
                <button disabled={ocupado || !saldo || saldo.isZero()} onClick={retirar}>
                  Retirar
                </button>
              </section>
            )}

            {vista === "admin" && roles?.esPropietario && (
              <Administracion {...comunes} equipos={equipos} />
            )}
          </main>
        </>
      )}
    </div>
  );
}

export default App;

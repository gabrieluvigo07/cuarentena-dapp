// Utilidades comunes de la DApp: formato, IPFS, SHA-256, errores del contrato
// y lectura de datos del contrato CuarentenaEvidenciasV2.
import { create } from "kubo-rpc-client";
import { ethers } from "ethers";

// --- Configuración -----------------------------------------------------------

export const SEPOLIA_CHAIN_ID = 11155111;
// API del nodo IPFS local (contenedor Docker ipfs_host)
export const IPFS_API = "/ip4/127.0.0.1/tcp/5001";
// Gateway del mismo nodo, para abrir los ficheros en el navegador
export const IPFS_GATEWAY = "http://127.0.0.1:8080/ipfs/";
export const ETHERSCAN = "https://sepolia.etherscan.io";

// Mismo orden que los enum del contrato
export const ESTADOS = ["Pendiente", "Aprobada", "Rechazada", "Caducada", "Levantada"];
export const CRITICIDADES = ["Baja", "Media", "Alta"];

// --- Formato -----------------------------------------------------------------

export const num = (x) => ethers.BigNumber.from(x).toNumber();
export const igual = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const corta = (dir) => (dir ? `${dir.slice(0, 6)}…${dir.slice(-4)}` : "");
export const fecha = (segundos) => new Date(segundos * 1000).toLocaleString();
export const eth = (wei) => (wei ? `${ethers.utils.formatEther(wei)} ETH` : "…");
export const DIRECCION_CERO = ethers.constants.AddressZero;

export function cuentaAtras(segundos) {
  if (segundos <= 0) return "0 s";
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = segundos % 60;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${s} s`;
  return `${s} s`;
}

export function textoVoto(haVotado, aprueba) {
  if (!haVotado) return "Sin votar";
  return aprueba ? "A favor" : "En contra";
}

export function duracion(segundos) {
  if (segundos % 3600 === 0) return `${segundos / 3600} h`;
  if (segundos % 60 === 0) return `${segundos / 60} min`;
  return `${segundos} s`;
}

// --- Errores -----------------------------------------------------------------

// Traducción de los errores personalizados del contrato a mensajes legibles
const ERRORES = {
  NoEresPropietario: "Solo el propietario puede hacer esto.",
  ContratoEnPausa: "El contrato está en pausa: no se admiten nuevas operaciones.",
  ReentranciaDetectada: "Llamada reentrante bloqueada.",
  DireccionCero: "La dirección no puede ser 0x000…0.",
  AnalistaYaAutorizado: "Esa cuenta ya es analista autorizada.",
  AnalistaNoAutorizado: "Esa cuenta no es analista autorizada.",
  ResponsableNoRevocable: "No se puede revocar a un responsable en activo; sustitúyelo antes.",
  ResponsablesIguales: "El responsable del SOC y el del servicio deben ser cuentas distintas.",
  ResponsableNoAutorizado: "Los responsables deben ser analistas autorizados y distintos del propietario.",
  NoEresAnalista: "Tu cuenta no es analista autorizada.",
  TextoInvalido: "El nombre y el servicio deben tener entre 1 y 64 caracteres.",
  ActivoNoExiste: "Ese equipo no existe en el inventario.",
  ActivoDesactivado: "Ese equipo está dado de baja.",
  CidInvalido: "El CID de IPFS no es válido.",
  HashEvidenciaVacio: "Falta el hash SHA-256 de la evidencia.",
  FaltanResponsables: "El propietario todavía no ha designado a los dos responsables.",
  ResponsableNoSolicita: "Un responsable no puede hacer solicitudes que luego tendría que aprobar.",
  FianzaIncorrecta: "La fianza enviada no coincide con la que exige el equipo.",
  SolicitudActiva: "Ese equipo ya tiene una votación o una cuarentena en curso.",
  SolicitudNoExiste: "La solicitud no existe.",
  SolicitudNoPendiente: "La solicitud ya está resuelta.",
  CuarentenaNoVigente: "El equipo no está en cuarentena ahora mismo.",
  LevantamientoYaSolicitado: "Ya existe un informe de levantamiento pendiente para esta cuarentena.",
  RemediacionNoSolicitada: "Nadie ha pedido todavía el levantamiento de esta cuarentena.",
  PlazoVencido: "El plazo de votación ya ha vencido.",
  PlazoNoVencido: "El plazo de votación todavía no ha vencido.",
  NoEresSOC: "Solo el responsable del SOC de esta solicitud puede votar aquí.",
  NoEresResponsableServicio: "Solo el responsable del servicio de esta solicitud puede votar aquí.",
  NoEresAprobador: "Solo los dos responsables de la solicitud pueden aprobar el levantamiento.",
  VotoYaEmitido: "Ya has votado.",
  SinSaldoRetirable: "No tienes saldo para retirar.",
  FalloRetirada: "La transferencia de la retirada ha fallado.",
};

export function mensajeError(e) {
  if (e?.code === 4001 || e?.code === "ACTION_REJECTED") {
    return "Has cancelado la operación en MetaMask.";
  }
  const nombre = e?.errorName || e?.error?.errorName;
  if (nombre) return ERRORES[nombre] ? `${ERRORES[nombre]} (${nombre})` : nombre;
  return e?.reason || e?.error?.message || e?.data?.message || e?.message || String(e);
}

// --- IPFS y SHA-256 ----------------------------------------------------------

// SHA-256 del contenido, en el formato bytes32 que espera el contrato (0x + 64 hex)
export async function sha256(bytes) {
  const resumen = await window.crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(resumen)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return "0x" + hex;
}

export async function leerFichero(fichero) {
  return new Uint8Array(await fichero.arrayBuffer());
}

// Sube los bytes al nodo IPFS y devuelve el CID
export async function subirAIpfs(bytes) {
  const ipfs = create(IPFS_API);
  const subida = await ipfs.add(bytes);
  const cid = subida.cid.toString();
  // Copia al sistema de ficheros del nodo para verla en el panel Files.
  // Si ese mismo fichero ya se había subido, la entrada existe y se ignora.
  try {
    await ipfs.files.cp(`/ipfs/${cid}`, `/${cid}`);
  } catch (yaExiste) {
    console.log(yaExiste.message);
  }
  return cid;
}

// Descarga de IPFS el contenido de un CID
export async function descargarDeIpfs(cid) {
  const ipfs = create(IPFS_API);
  const trozos = [];
  let total = 0;
  for await (const trozo of ipfs.cat(cid)) {
    trozos.push(trozo);
    total += trozo.length;
  }
  const bytes = new Uint8Array(total);
  let pos = 0;
  for (const trozo of trozos) {
    bytes.set(trozo, pos);
    pos += trozo.length;
  }
  return bytes;
}

// --- Lectura del contrato ----------------------------------------------------

// Una solicitud con todos sus datos (los variables están en mappings aparte)
export async function leerSolicitud(contrato, id) {
  const [s, cid, hash, fianza, remediacion, levSOC, levServicio] = await Promise.all([
    contrato.solicitudes(id),
    contrato.evidenciaPorSolicitud(id),
    contrato.hashEvidenciaPorSolicitud(id),
    contrato.fianzaPorSolicitud(id),
    contrato.remediacionPorSolicitud(id),
    contrato.levVotoSOC(id),
    contrato.levVotoServicio(id),
  ]);
  return {
    id: num(id),
    idActivo: num(s.idActivo),
    solicitante: s.solicitante,
    aprobadorSOC: s.aprobadorSOC,
    responsableServicio: s.responsableServicio,
    venceVotacion: num(s.venceVotacion),
    finCuarentena: num(s.finCuarentena),
    votoSOC: s.votoSOC,
    apruebaSOC: s.apruebaSOC,
    votoServicio: s.votoServicio,
    apruebaServicio: s.apruebaServicio,
    estado: s.estado,
    cid,
    hash,
    fianza,
    remediacion,
    levVotoSOC: levSOC,
    levVotoServicio: levServicio,
  };
}

// Todos los equipos del inventario con su solicitud actual (si la tienen)
export async function leerEquipos(contrato) {
  const total = num(await contrato.totalActivos());
  const ids = Array.from({ length: total }, (_, i) => i + 1);
  return Promise.all(
    ids.map(async (id) => {
      const [a, idSolicitud] = await Promise.all([
        contrato.activos(id),
        contrato.solicitudActualPorActivo(id),
      ]);
      // Ojo: estadoEquipo() del contrato devuelve "Pendiente" también cuando
      // no hay solicitud, por eso se mira si idSolicitud es 0.
      const solicitud = idSolicitud.isZero() ? null : await leerSolicitud(contrato, idSolicitud);
      return {
        id,
        nombre: a.nombre,
        servicio: a.servicio,
        criticidad: a.criticidad,
        activo: a.activo,
        solicitud,
      };
    })
  );
}

// --- Estado "visible" de un equipo -------------------------------------------

export const SITUACIONES = {
  cuarentena: { texto: "En cuarentena", clase: "rojo", grupo: "cuarentena" },
  votacion: { texto: "Votación en curso", clase: "ambar", grupo: "votacion" },
  vencida: { texto: "Votación vencida", clase: "ambar", grupo: "votacion" },
  limpio: { texto: "Sin incidentes", clase: "verde", grupo: "operativo" },
  cumplida: { texto: "Cuarentena cumplida", clase: "verde", grupo: "operativo" },
  rechazada: { texto: "Operativo (rechazada)", clase: "verde", grupo: "operativo" },
  caducada: { texto: "Operativo (caducada)", clase: "verde", grupo: "operativo" },
  levantada: { texto: "Liberado tras limpieza", clase: "verde", grupo: "operativo" },
  baja: { texto: "Dado de baja", clase: "gris", grupo: "baja" },
};

export function situacionEquipo(equipo, ahora) {
  if (!equipo.activo) return "baja";
  const s = equipo.solicitud;
  if (!s) return "limpio";
  if (s.estado === 0) return ahora <= s.venceVotacion ? "votacion" : "vencida";
  if (s.estado === 1) return ahora < s.finCuarentena ? "cuarentena" : "cumplida";
  if (s.estado === 2) return "rechazada";
  if (s.estado === 3) return "caducada";
  return "levantada";
}

// ¿La cuenta es uno de los dos responsables de esta solicitud?
export function rolEnSolicitud(cuenta, s) {
  if (igual(cuenta, s.aprobadorSOC)) return "soc";
  if (igual(cuenta, s.responsableServicio)) return "servicio";
  return null;
}

// Tareas que tiene pendientes la cuenta conectada (para la bandeja)
export function tareasPendientes(equipos, cuenta, ahora) {
  const tareas = [];
  for (const eq of equipos) {
    const s = eq.solicitud;
    if (!s) continue;
    const rol = rolEnSolicitud(cuenta, s);
    if (!rol) continue;
    if (s.estado === 0 && ahora <= s.venceVotacion) {
      const yaVotado = rol === "soc" ? s.votoSOC : s.votoServicio;
      if (!yaVotado) tareas.push({ tipo: "votacion", equipo: eq, solicitud: s, rol });
    }
    if (s.estado === 1 && ahora < s.finCuarentena && s.remediacion) {
      const yaAprobado = rol === "soc" ? s.levVotoSOC : s.levVotoServicio;
      if (!yaAprobado) tareas.push({ tipo: "levantamiento", equipo: eq, solicitud: s, rol });
    }
  }
  return tareas;
}

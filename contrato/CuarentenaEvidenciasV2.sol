// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.30;

// Ampliación de CuarentenaEvidencias (Práctica 2) para el trabajo tutelado:
// añade inventario de equipos, levantamiento anticipado con informe en IPFS,
// hash SHA-256 de integridad, pausa de emergencia, revocación de analistas
// y protección frente a reentrancy, manteniendo el código compacto y compatible con Remix.
contract CuarentenaEvidenciasV2 {
    enum Criticidad {
        Baja,
        Media,
        Alta
    }

    enum EstadoSolicitud {
        Pendiente,
        Aprobada,
        Rechazada,
        Caducada,
        Levantada
    }

    struct Activo {
        string nombre;
        string servicio;
        Criticidad criticidad;
        bool activo;
    }

    struct Solicitud {
        uint256 idActivo;
        address solicitante;
        address aprobadorSOC;
        address responsableServicio;
        uint64 venceVotacion;
        uint64 finCuarentena;
        bool votoSOC;
        bool apruebaSOC;
        bool votoServicio;
        bool apruebaServicio;
        EstadoSolicitud estado;
    }

    uint64 public constant MIN_PLAZO = 1 minutes;
    uint64 public constant MAX_PLAZO = 7 days;
    uint256 public constant MIN_FIANZA = 0.0001 ether;
    uint256 public constant MAX_FIANZA = 1 ether;
    uint256 public constant MAX_LEN_TEXTO = 64;
    uint256 public constant MAX_LEN_CID = 128;

    uint64 public immutable PLAZO_VOTACION;
    uint64 public immutable DURACION_CUARENTENA;
    uint256 public immutable FIANZA_BASE;

    address public propietario;
    address public responsableSOC;
    address public responsableServicio;
    bool public pausado;
    uint256 private _estadoReentrancia = 1;

    uint256 public totalActivos;
    uint256 public totalSolicitudes;

    mapping(address => bool) public analistasAutorizados;
    mapping(address => uint256) public saldoRetirable;

    mapping(uint256 => Activo) public activos;
    mapping(uint256 => Solicitud) public solicitudes;
    mapping(uint256 => uint256) public solicitudActualPorActivo;
    mapping(uint256 => uint256[]) private _historialPorActivo;

    mapping(uint256 => string) public evidenciaPorSolicitud;
    mapping(uint256 => bytes32) public hashEvidenciaPorSolicitud;
    mapping(uint256 => uint256) public fianzaPorSolicitud;

    mapping(uint256 => string) public remediacionPorSolicitud;
    mapping(uint256 => bool) public levVotoSOC;
    mapping(uint256 => bool) public levVotoServicio;

    error ParametrosInvalidos();
    error NoEresPropietario();
    error ContratoEnPausa();
    error ReentranciaDetectada();
    error DireccionCero();
    error AnalistaYaAutorizado();
    error AnalistaNoAutorizado();
    error ResponsableNoRevocable();
    error ResponsablesIguales();
    error ResponsableNoAutorizado();
    error NoEresAnalista();
    error TextoInvalido();
    error ActivoNoExiste();
    error ActivoDesactivado();
    error CidInvalido();
    error HashEvidenciaVacio();
    error FaltanResponsables();
    error ResponsableNoSolicita();
    error FianzaIncorrecta();
    error SolicitudActiva();
    error SolicitudNoExiste();
    error SolicitudNoPendiente();
    error CuarentenaNoVigente();
    error LevantamientoYaSolicitado();
    error RemediacionNoSolicitada();
    error PlazoVencido();
    error PlazoNoVencido();
    error NoEresSOC();
    error NoEresResponsableServicio();
    error NoEresAprobador();
    error VotoYaEmitido();
    error SinSaldoRetirable();
    error FalloRetirada();

    event ContratoPausado(address indexed ejecutor);
    event ContratoReanudado(address indexed ejecutor);
    event AnalistaAutorizado(address indexed analista);
    event AnalistaRevocado(address indexed analista);
    event ResponsablesConfigurados(address indexed responsableSOC, address indexed responsableServicio);
    event ActivoRegistrado(uint256 indexed idActivo, string nombre, string servicio, Criticidad criticidad);
    event ActivoDesactivadoEvent(uint256 indexed idActivo);
    event CuarentenaSolicitada(
        uint256 indexed idSolicitud,
        uint256 indexed idActivo,
        address indexed solicitante,
        uint64 venceVotacion,
        uint256 fianza
    );
    event EvidenciaRegistrada(uint256 indexed idSolicitud, string cid, bytes32 hashSha256);
    event VotoEmitido(uint256 indexed idSolicitud, address indexed aprobador, bool aprueba);
    event CuarentenaAprobada(uint256 indexed idSolicitud, uint256 indexed idActivo, uint64 finCuarentena);
    event SolicitudRechazada(uint256 indexed idSolicitud, uint256 indexed idActivo);
    event SolicitudCaducada(uint256 indexed idSolicitud);
    event LevantamientoSolicitado(uint256 indexed idSolicitud, uint256 indexed idActivo, string cidRemediacion);
    event CuarentenaLevantada(uint256 indexed idSolicitud, uint256 indexed idActivo);
    event FianzaAbonada(address indexed beneficiario, uint256 indexed idSolicitud, uint256 cantidad);
    event FianzaRetirada(address indexed beneficiario, uint256 cantidad);

    modifier soloPropietario() {
        if (msg.sender != propietario) revert NoEresPropietario();
        _;
    }

    modifier cuandoNoPausado() {
        if (pausado) revert ContratoEnPausa();
        _;
    }

    modifier noReentrante() {
        if (_estadoReentrancia == 2) revert ReentranciaDetectada();
        _estadoReentrancia = 2;
        _;
        _estadoReentrancia = 1;
    }

    // Para pruebas/demo en Sepolia se despliega p. ej. con (180, 300, 1000000000000000)
    constructor(uint64 _plazoVotacion, uint64 _duracionCuarentena, uint256 _fianzaBase) {
        if (_plazoVotacion < MIN_PLAZO || _plazoVotacion > MAX_PLAZO) revert ParametrosInvalidos();
        if (_duracionCuarentena < MIN_PLAZO || _duracionCuarentena > 30 days) revert ParametrosInvalidos();
        if (_fianzaBase < MIN_FIANZA || _fianzaBase > MAX_FIANZA) revert ParametrosInvalidos();

        PLAZO_VOTACION = _plazoVotacion;
        DURACION_CUARENTENA = _duracionCuarentena;
        FIANZA_BASE = _fianzaBase;

        propietario = msg.sender;
        analistasAutorizados[msg.sender] = true;
    }

    // --- Administración y seguridad ---

    function pausar() external soloPropietario {
        pausado = true;
        emit ContratoPausado(msg.sender);
    }

    function reanudar() external soloPropietario {
        pausado = false;
        emit ContratoReanudado(msg.sender);
    }

    function autorizarAnalista(address analista) external soloPropietario cuandoNoPausado {
        if (analista == address(0)) revert DireccionCero();
        if (analistasAutorizados[analista]) revert AnalistaYaAutorizado();

        analistasAutorizados[analista] = true;
        emit AnalistaAutorizado(analista);
    }

    function revocarAnalista(address analista) external soloPropietario {
        if (analista == address(0)) revert DireccionCero();
        if (!analistasAutorizados[analista]) revert AnalistaNoAutorizado();
        if (analista == responsableSOC || analista == responsableServicio) revert ResponsableNoRevocable();

        analistasAutorizados[analista] = false;
        emit AnalistaRevocado(analista);
    }

    function configurarResponsables(
        address nuevoSOC,
        address nuevoResponsableServicio
    ) external soloPropietario cuandoNoPausado {
        if (nuevoSOC == address(0) || nuevoResponsableServicio == address(0)) revert DireccionCero();
        if (nuevoSOC == nuevoResponsableServicio) revert ResponsablesIguales();
        if (nuevoSOC == propietario || nuevoResponsableServicio == propietario) revert ResponsableNoAutorizado();
        if (!analistasAutorizados[nuevoSOC] || !analistasAutorizados[nuevoResponsableServicio]) {
            revert ResponsableNoAutorizado();
        }

        responsableSOC = nuevoSOC;
        responsableServicio = nuevoResponsableServicio;
        emit ResponsablesConfigurados(nuevoSOC, nuevoResponsableServicio);
    }

    // --- Inventario de equipos (para el panel de estado) ---

    function registrarActivo(
        string calldata nombre,
        string calldata servicio,
        Criticidad criticidad
    ) external soloPropietario cuandoNoPausado returns (uint256) {
        if (bytes(nombre).length == 0 || bytes(nombre).length > MAX_LEN_TEXTO) revert TextoInvalido();
        if (bytes(servicio).length == 0 || bytes(servicio).length > MAX_LEN_TEXTO) revert TextoInvalido();

        uint256 idActivo = ++totalActivos;
        activos[idActivo] = Activo({
            nombre: nombre,
            servicio: servicio,
            criticidad: criticidad,
            activo: true
        });

        emit ActivoRegistrado(idActivo, nombre, servicio, criticidad);
        return idActivo;
    }

    function desactivarActivo(uint256 idActivo) external soloPropietario cuandoNoPausado {
        Activo storage a = activos[idActivo];
        if (bytes(a.nombre).length == 0) revert ActivoNoExiste();
        if (!a.activo) revert ActivoDesactivado();

        _verificarYLimpiarAnterior(idActivo);
        a.activo = false;
        emit ActivoDesactivadoEvent(idActivo);
    }

    // --- Flujo de cuarentena y evidencias ---

    function solicitarCuarentena(
        uint256 idActivo,
        string calldata cidEvidencia,
        bytes32 hashEvidencia
    ) external payable cuandoNoPausado returns (uint256) {
        if (!analistasAutorizados[msg.sender]) revert NoEresAnalista();

        Activo storage a = activos[idActivo];
        if (bytes(a.nombre).length == 0) revert ActivoNoExiste();
        if (!a.activo) revert ActivoDesactivado();

        if (bytes(cidEvidencia).length == 0 || bytes(cidEvidencia).length > MAX_LEN_CID) revert CidInvalido();
        if (hashEvidencia == bytes32(0)) revert HashEvidenciaVacio();

        if (responsableSOC == address(0) || responsableServicio == address(0)) revert FaltanResponsables();
        if (msg.sender == responsableSOC || msg.sender == responsableServicio) revert ResponsableNoSolicita();

        uint256 fianzaRequerida = fianzaPorActivo(idActivo);
        if (msg.value != fianzaRequerida) revert FianzaIncorrecta();

        _verificarYLimpiarAnterior(idActivo);

        uint256 idSolicitud = ++totalSolicitudes;
        uint64 vence = uint64(block.timestamp + PLAZO_VOTACION);

        solicitudes[idSolicitud] = Solicitud({
            idActivo: idActivo,
            solicitante: msg.sender,
            aprobadorSOC: responsableSOC,
            responsableServicio: responsableServicio,
            venceVotacion: vence,
            finCuarentena: 0,
            votoSOC: false,
            apruebaSOC: false,
            votoServicio: false,
            apruebaServicio: false,
            estado: EstadoSolicitud.Pendiente
        });
        solicitudActualPorActivo[idActivo] = idSolicitud;
        _historialPorActivo[idActivo].push(idSolicitud);
        evidenciaPorSolicitud[idSolicitud] = cidEvidencia;
        hashEvidenciaPorSolicitud[idSolicitud] = hashEvidencia;
        fianzaPorSolicitud[idSolicitud] = fianzaRequerida;

        emit CuarentenaSolicitada(idSolicitud, idActivo, msg.sender, vence, fianzaRequerida);
        emit EvidenciaRegistrada(idSolicitud, cidEvidencia, hashEvidencia);
        return idSolicitud;
    }

    function votarSOC(uint256 idSolicitud, bool aprueba) external cuandoNoPausado {
        Solicitud storage s = solicitudes[idSolicitud];
        if (s.idActivo == 0) revert SolicitudNoExiste();
        if (s.estado != EstadoSolicitud.Pendiente) revert SolicitudNoPendiente();
        if (block.timestamp > s.venceVotacion) revert PlazoVencido();
        if (msg.sender != s.aprobadorSOC) revert NoEresSOC();
        if (!analistasAutorizados[msg.sender]) revert NoEresAnalista();
        if (s.votoSOC) revert VotoYaEmitido();

        s.votoSOC = true;
        s.apruebaSOC = aprueba;
        emit VotoEmitido(idSolicitud, msg.sender, aprueba);
        _resolverVotacion(idSolicitud, s);
    }

    function votarResponsableServicio(uint256 idSolicitud, bool aprueba) external cuandoNoPausado {
        Solicitud storage s = solicitudes[idSolicitud];
        if (s.idActivo == 0) revert SolicitudNoExiste();
        if (s.estado != EstadoSolicitud.Pendiente) revert SolicitudNoPendiente();
        if (block.timestamp > s.venceVotacion) revert PlazoVencido();
        if (msg.sender != s.responsableServicio) revert NoEresResponsableServicio();
        if (!analistasAutorizados[msg.sender]) revert NoEresAnalista();
        if (s.votoServicio) revert VotoYaEmitido();

        s.votoServicio = true;
        s.apruebaServicio = aprueba;
        emit VotoEmitido(idSolicitud, msg.sender, aprueba);
        _resolverVotacion(idSolicitud, s);
    }

    // Activa incluso en pausa para no bloquear la devolución de fianzas caducadas.
    function caducarSolicitud(uint256 idSolicitud) external {
        Solicitud storage s = solicitudes[idSolicitud];
        if (s.idActivo == 0) revert SolicitudNoExiste();
        if (s.estado != EstadoSolicitud.Pendiente) revert SolicitudNoPendiente();
        if (block.timestamp <= s.venceVotacion) revert PlazoNoVencido();

        s.estado = EstadoSolicitud.Caducada;
        _abonar(s.solicitante, idSolicitud, fianzaPorSolicitud[idSolicitud]);
        emit SolicitudCaducada(idSolicitud);
    }

    // --- Levantamiento anticipado tras remediación ---

    function solicitarLevantamiento(uint256 idActivo, string calldata cidRemediacion) external cuandoNoPausado {
        uint256 idSolicitud = solicitudActualPorActivo[idActivo];
        if (idSolicitud == 0) revert SolicitudNoExiste();

        Solicitud storage s = solicitudes[idSolicitud];
        if (s.estado != EstadoSolicitud.Aprobada || block.timestamp >= s.finCuarentena) {
            revert CuarentenaNoVigente();
        }
        if (!analistasAutorizados[msg.sender]) revert NoEresAnalista();
        if (msg.sender == s.aprobadorSOC || msg.sender == s.responsableServicio) revert ResponsableNoSolicita();
        if (bytes(remediacionPorSolicitud[idSolicitud]).length != 0) revert LevantamientoYaSolicitado();
        if (bytes(cidRemediacion).length == 0 || bytes(cidRemediacion).length > MAX_LEN_CID) revert CidInvalido();

        remediacionPorSolicitud[idSolicitud] = cidRemediacion;
        emit LevantamientoSolicitado(idSolicitud, idActivo, cidRemediacion);
    }

    function aprobarLevantamiento(uint256 idSolicitud) external cuandoNoPausado {
        Solicitud storage s = solicitudes[idSolicitud];
        if (s.idActivo == 0) revert SolicitudNoExiste();
        if (s.estado != EstadoSolicitud.Aprobada || block.timestamp >= s.finCuarentena) {
            revert CuarentenaNoVigente();
        }
        if (bytes(remediacionPorSolicitud[idSolicitud]).length == 0) revert RemediacionNoSolicitada();
        if (!analistasAutorizados[msg.sender]) revert NoEresAnalista();

        if (msg.sender == s.aprobadorSOC) {
            if (levVotoSOC[idSolicitud]) revert VotoYaEmitido();
            levVotoSOC[idSolicitud] = true;
        } else if (msg.sender == s.responsableServicio) {
            if (levVotoServicio[idSolicitud]) revert VotoYaEmitido();
            levVotoServicio[idSolicitud] = true;
        } else {
            revert NoEresAprobador();
        }

        if (levVotoSOC[idSolicitud] && levVotoServicio[idSolicitud]) {
            s.estado = EstadoSolicitud.Levantada;
            s.finCuarentena = uint64(block.timestamp);
            emit CuarentenaLevantada(idSolicitud, s.idActivo);
        }
    }

    // --- Fianzas (Pull Payment + CEI + ReentrancyGuard, activa incluso en pausa) ---

    function retirar() external noReentrante {
        uint256 cantidad = saldoRetirable[msg.sender];
        if (cantidad == 0) revert SinSaldoRetirable();

        saldoRetirable[msg.sender] = 0;
        (bool correcto, ) = payable(msg.sender).call{value: cantidad}("");
        if (!correcto) revert FalloRetirada();

        emit FianzaRetirada(msg.sender, cantidad);
    }

    // --- Consultas para el panel de equipos ---

    function fianzaPorActivo(uint256 idActivo) public view returns (uint256) {
        Activo storage a = activos[idActivo];
        if (bytes(a.nombre).length == 0) revert ActivoNoExiste();
        return a.criticidad == Criticidad.Alta ? FIANZA_BASE * 2 : FIANZA_BASE;
    }

    function estaEnCuarentena(uint256 idActivo) public view returns (bool) {
        uint256 idSolicitud = solicitudActualPorActivo[idActivo];
        if (idSolicitud == 0) return false;

        Solicitud storage s = solicitudes[idSolicitud];
        return s.estado == EstadoSolicitud.Aprobada && block.timestamp < s.finCuarentena;
    }

    function estadoEquipo(uint256 idActivo)
        external
        view
        returns (
            string memory nombre,
            string memory servicio,
            Criticidad criticidad,
            bool activo,
            uint256 idSolicitud,
            EstadoSolicitud estadoSolicitud,
            bool enCuarentena
        )
    {
        Activo storage a = activos[idActivo];
        if (bytes(a.nombre).length == 0) revert ActivoNoExiste();

        idSolicitud = solicitudActualPorActivo[idActivo];
        estadoSolicitud = idSolicitud == 0 ? EstadoSolicitud.Pendiente : solicitudes[idSolicitud].estado;
        return (
            a.nombre,
            a.servicio,
            a.criticidad,
            a.activo,
            idSolicitud,
            estadoSolicitud,
            estaEnCuarentena(idActivo)
        );
    }

    function obtenerHistorialActivo(uint256 idActivo) external view returns (uint256[] memory) {
        if (bytes(activos[idActivo].nombre).length == 0) revert ActivoNoExiste();
        return _historialPorActivo[idActivo];
    }

    // --- Funciones internas ---

    function _verificarYLimpiarAnterior(uint256 idActivo) internal {
        uint256 idAnterior = solicitudActualPorActivo[idActivo];
        if (idAnterior == 0) return;

        Solicitud storage anterior = solicitudes[idAnterior];
        if (anterior.estado == EstadoSolicitud.Pendiente && block.timestamp <= anterior.venceVotacion) {
            revert SolicitudActiva();
        }
        if (anterior.estado == EstadoSolicitud.Aprobada && block.timestamp < anterior.finCuarentena) {
            revert SolicitudActiva();
        }
        if (anterior.estado == EstadoSolicitud.Pendiente) {
            anterior.estado = EstadoSolicitud.Caducada;
            _abonar(anterior.solicitante, idAnterior, fianzaPorSolicitud[idAnterior]);
            emit SolicitudCaducada(idAnterior);
        }
    }

    function _resolverVotacion(uint256 idSolicitud, Solicitud storage s) internal {
        uint256 importe = fianzaPorSolicitud[idSolicitud];
        if ((s.votoSOC && !s.apruebaSOC) || (s.votoServicio && !s.apruebaServicio)) {
            s.estado = EstadoSolicitud.Rechazada;
            _abonar(propietario, idSolicitud, importe);
            emit SolicitudRechazada(idSolicitud, s.idActivo);
        } else if (s.votoSOC && s.apruebaSOC && s.votoServicio && s.apruebaServicio) {
            s.estado = EstadoSolicitud.Aprobada;
            s.finCuarentena = uint64(block.timestamp + DURACION_CUARENTENA);
            _abonar(s.solicitante, idSolicitud, importe);
            emit CuarentenaAprobada(idSolicitud, s.idActivo, s.finCuarentena);
        }
    }

    function _abonar(address beneficiario, uint256 idSolicitud, uint256 cantidad) internal {
        saldoRetirable[beneficiario] += cantidad;
        emit FianzaAbonada(beneficiario, idSolicitud, cantidad);
    }
}

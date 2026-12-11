# Cuarentena colectiva de equipos con evidencias en IPFS

Trabajo tutelado · Tecnologías de Registro Distribuido y Blockchain · Máster Interuniversitario en Ciberseguridad (Universidade de Vigo)

**Gabriel Ngodji Entcheu · Xulio Mougán Iglesias**

DApp en la que aislar un equipo exige la aprobación de dos partes (responsable del SOC y responsable del servicio). La evidencia se guarda en IPFS y su CID y su SHA-256 quedan registrados en Ethereum, de modo que cualquiera puede comprobar quién decidió qué y con qué prueba.

## Entregables

| Fichero | Contenido |
|---|---|
| [`memoria/memoria_trabajo_tutelado.pdf`](memoria/memoria_trabajo_tutelado.pdf) | Memoria |
| [`presentacion/presentacion_cuarentena_colectiva.pdf`](presentacion/presentacion_cuarentena_colectiva.pdf) | Presentación |
| [`videos/video_promocional.mp4`](videos/video_promocional.mp4) | Vídeo promocional (1 min) |
| [`videos/video_funcionamiento.mp4`](videos/video_funcionamiento.mp4) | Vídeo de funcionamiento y validación |

## Estructura

| Carpeta | Qué contiene |
|---|---|
| `contrato/` | `CuarentenaEvidenciasV2.sol` (trabajo tutelado) y `CuarentenaEvidencias.sol` (Práctica 2, punto de partida) |
| `dapp_ipfs/` | Aplicación web en React: panel de equipos, solicitud, bandeja de decisión, ficha del equipo, administración y fianzas |
| `memoria/` | Fuente LaTeX y figuras de la memoria; también la memoria de la Práctica 2 |
| `capturas/` | Capturas de las pruebas |
| `evidencias/` | Fichero de evidencia de ejemplo (datos ficticios) |

## Contrato desplegado (Sepolia)

- `CuarentenaEvidenciasV2`: `0x77E8d6DeD482104A4cC42Eb1A8e43A5134303233`
- Parámetros de la demo: votación de 180 s, cuarentena de 300 s y fianza base de 0,001 ETH (el doble para equipos de criticidad alta)

Contratos de la Práctica 2: `IpfsStorage` `0x84D04cE764dED4bB91c7E2F7553abE6521a24c89` · `CuarentenaEvidencias` `0x5cAE08FA1754f0b8d5E07184D6d1c90983A090a6`

## Cómo ejecutar la aplicación

Requisitos: Docker, Node.js 18.13.0 y MetaMask con la red Sepolia.

1. Nodo IPFS (desde una carpeta vacía dedicada a sus datos):
   ```
   docker run -d --name ipfs_host -v $PWD:/export -v $PWD:/data/ipfs \
     -p 4001:4001 -p 4001:4001/udp -p 127.0.0.1:8080:8080 -p 127.0.0.1:5001:5001 ipfs/kubo
   docker exec ipfs_host ipfs config --json API.HTTPHeaders.Access-Control-Allow-Origin \
     '["http://localhost:3000", "http://127.0.0.1:5001", "https://webui.ipfs.io"]'
   docker restart ipfs_host
   ```
2. Aplicación:
   ```
   cd dapp_ipfs
   npm install
   npm start
   ```
3. Abrir `http://localhost:3000` con MetaMask en Sepolia.

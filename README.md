# VoxelDesk — Interactive 3D System Telemetry Visualizer

VoxelDesk turns your live PC telemetry (CPU cores, RAM usage, disk capacity/I/O, GPU stats, network throughput, and listening ports) into an interactive glowing dark-mode **3D Cyber City** or **PCB Circuit Board** in the browser.

## Screenshots

| Cyber City Mode | Circuit Board Mode |
| :---: | :---: |
| ![VoxelDesk Cyber City Mode](docs/screenshots/cyber-city.png) | ![VoxelDesk Circuit Board Mode](docs/screenshots/circuit-board.png) |

<p align="center">
  <img src="docs/screenshots/controls-drawer.png" alt="VoxelDesk Controls Drawer with live processes and listening ports" width="80%" />
</p>

## Download & Run (No Install Required)

Grab the latest standalone Windows executable from [**Releases**](https://github.com/prioraj/voxeldesk/releases/latest):

1. Download **`VoxelDesk-v1.1.0-windows.exe`** (~11 MB)
2. Double-click to run — it starts the local telemetry bridge and opens `http://127.0.0.1:8765` in your browser automatically.
   *(Optional env vars: `VOXELDESK_PORT=8765`, `VOXELDESK_NO_BROWSER=1`)*

## Features

- **Two switchable 3D worlds:**
  - **Cyber City:** Per-core CPU skyscrapers, instanced RAM voxel matrix, disk storage monoliths with I/O pulse rings, spinning GPU reactor spire, and elevated fiber-optic network packet arcs.
  - **Circuit Board:** Dark obsidian PCB with CPU socket die pads, DDR memory LED segments, NVMe chip capacity bars, spinning GPU fans, and routed signal traces with live traveling pulses.
- **Live telemetry bridge (`server/main.py`):** FastAPI + WebSockets + `psutil`, with native **NVIDIA (`nvidia-smi`)** and **AMD Radeon (`atiadlxx.dll` ADL2 + `winreg` + PDH)** GPU telemetry (utilization, temperature, power draw, clock speed, and VRAM). Streams real system metrics at 2 Hz.
- **Automatic Demo fallback:** Opens alive immediately even without the backend running (ideal for GitHub Pages previews).
- **Voidborn-style HUD:** Mode switcher, Live/Demo/Auto source toggle, bloom & pulse speed sliders, auto-orbit toggle, top processes, active listening ports, and interactive hover tooltips on every 3D district.

## Run From Source

Double-click **`start.bat`** on Windows, or run manually:

```powershell
npm install
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r server\requirements.txt

# Terminal 1 — telemetry server
.\.venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8765

# Terminal 2 — frontend dev server
npm run dev
```

Open `http://localhost:5173`.

## Single-Server Production Build

```powershell
npm run build
.\.venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8765
```
When `dist/` exists, the FastAPI server serves both the built 3D app and `/ws/telemetry` from `http://127.0.0.1:8765`.

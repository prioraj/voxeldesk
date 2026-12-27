# VoxelDesk — Interactive 3D System Telemetry Visualizer

VoxelDesk turns your live PC telemetry (CPU cores, RAM usage, disk capacity/I/O, GPU stats, network throughput, and listening ports) into an interactive glowing dark-mode **3D Cyber City** or **PCB Circuit Board** in the browser.

## Features

- **Two switchable 3D worlds:**
  - **Cyber City:** Per-core CPU skyscrapers, instanced RAM voxel matrix, disk storage monoliths with I/O pulse rings, spinning GPU reactor spire, and elevated fiber-optic network packet arcs.
  - **Circuit Board:** Dark obsidian PCB with CPU socket die pads, DDR memory LED segments, NVMe chip capacity bars, spinning GPU fans, and routed signal traces with live traveling pulses.
- **Live telemetry bridge (`server/main.py`):** FastAPI + WebSockets + `psutil` (plus optional `nvidia-smi` GPU telemetry). Streams real system metrics at 2 Hz with zero bloat.
- **Automatic Demo fallback:** Opens alive immediately even without the backend running (ideal for GitHub Pages previews).
- **Voidborn-style HUD:** Mode switcher, Live/Demo/Auto source toggle, bloom & pulse speed sliders, auto-orbit toggle, top processes, active listening ports, and interactive hover tooltips on every 3D district.

## Quick Start (Windows)

Double-click **`start.bat`** to launch both the Python telemetry bridge (`127.0.0.1:8765`) and the Vite dev server (`localhost:5173`).

### Manual Start

1. **Install dependencies:**
   ```powershell
   npm install
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r server\requirements.txt
   ```
2. **Start the live telemetry server:**
   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8765
   ```
3. **Start the frontend (in a second terminal):**
   ```powershell
   npm run dev
   ```
   Open `http://localhost:5173`.

## Single-Server Production Build

```powershell
npm run build
.\.venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8765
```
When `dist/` exists, the FastAPI server serves both the built 3D app and `/ws/telemetry` from `http://127.0.0.1:8765`.

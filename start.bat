@echo off
title VoxelDesk Launcher
cd /d "%~dp0"

echo [VoxelDesk] Starting Python telemetry server on http://127.0.0.1:8765 ...
if exist ".venv\Scripts\python.exe" (
  start "VoxelDesk Telemetry" cmd /k ".venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8765"
) else (
  start "VoxelDesk Telemetry" cmd /k "python -m uvicorn server.main:app --host 127.0.0.1 --port 8765"
)

echo [VoxelDesk] Starting Vite frontend on http://localhost:5173 ...
start "VoxelDesk UI" cmd /k "npm run dev -- --open"

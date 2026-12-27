"""VoxelDesk live PC telemetry bridge using FastAPI, WebSockets, and psutil."""

from __future__ import annotations

import asyncio
import os
import platform
import shutil
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import psutil
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

try:
    from server.amd_gpu import AmdGpuMonitor
except ImportError:
    from amd_gpu import AmdGpuMonitor


class TelemetryCollector:
    """Collects non-blocking system metrics with rate deltas."""

    def __init__(self) -> None:
        self._last_time = time.monotonic()
        self._last_net = psutil.net_io_counters()
        self._last_disk = psutil.disk_io_counters()
        self._nvidia_smi = shutil.which("nvidia-smi")
        self._amd_gpu = AmdGpuMonitor() if not self._nvidia_smi else None
        self._gpu_check_at = 0.0
        self._cached_gpu: dict[str, Any] = {"available": False}
        self._procs_check_at = 0.0
        self._cached_procs: list[dict[str, Any]] = []
        self._ports_check_at = 0.0
        self._cached_ports: list[int] = []
        self._cached_conns = 0
        # Prime psutil CPU percentages
        psutil.cpu_percent(interval=None, percpu=True)
        psutil.cpu_percent(interval=None)
        self._boot_time = psutil.boot_time()

    def _poll_gpu(self, now: float) -> dict[str, Any]:
        if (now - self._gpu_check_at) < 1.0:
            return self._cached_gpu
        self._gpu_check_at = now

        if self._amd_gpu and self._amd_gpu.available:
            self._cached_gpu = self._amd_gpu.read()
            return self._cached_gpu

        if not self._nvidia_smi:
            return self._cached_gpu

        try:
            out = subprocess.check_output(
                [
                    self._nvidia_smi,
                    "--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total",
                    "--format=csv,noheader,nounits",
                ],
                timeout=1.5,
                stderr=subprocess.DEVNULL,
                text=True,
            ).strip()
            if out:
                first_line = out.splitlines()[0]
                parts = [p.strip() for p in first_line.split(",")]
                if len(parts) >= 5:
                    self._cached_gpu = {
                        "available": True,
                        "vendor": "nvidia",
                        "name": parts[0],
                        "util_percent": float(parts[1]),
                        "temp_c": float(parts[2]),
                        "mem_used_gb": round(float(parts[3]) / 1024.0, 2),
                        "mem_total_gb": round(float(parts[4]) / 1024.0, 2),
                    }
        except Exception:
            self._cached_gpu = {"available": False}
        return self._cached_gpu

    def _poll_processes(self, now: float) -> list[dict[str, Any]]:
        if (now - self._procs_check_at) < 2.5:
            return self._cached_procs
        self._procs_check_at = now
        items: list[dict[str, Any]] = []
        for proc in psutil.process_iter(["pid", "name", "cpu_percent", "memory_info"]):
            try:
                info = proc.info
                name = info.get("name") or "unknown"
                if name.lower() in ("system idle process", "idle"):
                    continue
                mem_info = info.get("memory_info")
                mem_mb = round((mem_info.rss / (1024 * 1024)), 1) if mem_info else 0.0
                cpu = float(info.get("cpu_percent") or 0.0)
                items.append(
                    {
                        "pid": info["pid"],
                        "name": name,
                        "cpu": round(cpu, 1),
                        "memory_mb": mem_mb,
                    }
                )
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                continue
        items.sort(key=lambda x: (x["cpu"], x["memory_mb"]), reverse=True)
        self._cached_procs = items[:8]
        return self._cached_procs

    def _poll_ports(self, now: float) -> tuple[list[int], int]:
        if (now - self._ports_check_at) < 3.0:
            return self._cached_ports, self._cached_conns
        self._ports_check_at = now
        listening: set[int] = set()
        established = 0
        try:
            for conn in psutil.net_connections(kind="inet"):
                if conn.status == psutil.CONN_LISTEN and conn.laddr:
                    listening.add(conn.laddr.port)
                elif conn.status == psutil.CONN_ESTABLISHED:
                    established += 1
        except (psutil.AccessDenied, OSError):
            pass
        self._cached_ports = sorted(listening)[:16]
        self._cached_conns = established
        return self._cached_ports, self._cached_conns

    def sample(self) -> dict[str, Any]:
        now = time.monotonic()
        dt = max(now - self._last_time, 0.05)
        self._last_time = now

        per_core = [round(v, 1) for v in psutil.cpu_percent(interval=None, percpu=True)]
        cpu_total = round(sum(per_core) / len(per_core), 1) if per_core else 0.0
        freq = psutil.cpu_freq()
        cpu_freq_mhz = round(freq.current, 0) if freq else 0.0

        vm = psutil.virtual_memory()
        memory = {
            "percent": round(vm.percent, 1),
            "used_gb": round(vm.used / (1024**3), 2),
            "total_gb": round(vm.total / (1024**3), 2),
            "available_gb": round(vm.available / (1024**3), 2),
        }

        disks: list[dict[str, Any]] = []
        seen_mounts: set[str] = set()
        for part in psutil.disk_partitions(all=False):
            if "cdrom" in part.opts or not part.fstype:
                continue
            if part.mountpoint in seen_mounts:
                continue
            try:
                usage = psutil.disk_usage(part.mountpoint)
                seen_mounts.add(part.mountpoint)
                disks.append(
                    {
                        "device": part.device.rstrip("\\"),
                        "mountpoint": part.mountpoint,
                        "percent": round(usage.percent, 1),
                        "used_gb": round(usage.used / (1024**3), 1),
                        "total_gb": round(usage.total / (1024**3), 1),
                    }
                )
            except (PermissionError, OSError):
                continue

        disk_io = psutil.disk_io_counters()
        read_mbps = 0.0
        write_mbps = 0.0
        if disk_io and self._last_disk:
            read_mbps = max(0.0, (disk_io.read_bytes - self._last_disk.read_bytes) / dt / (1024**2))
            write_mbps = max(0.0, (disk_io.write_bytes - self._last_disk.write_bytes) / dt / (1024**2))
        self._last_disk = disk_io

        net_io = psutil.net_io_counters()
        down_mbps = 0.0
        up_mbps = 0.0
        pkt_recv_s = 0.0
        pkt_sent_s = 0.0
        if net_io and self._last_net:
            down_mbps = max(0.0, (net_io.bytes_recv - self._last_net.bytes_recv) * 8 / dt / 1_000_000)
            up_mbps = max(0.0, (net_io.bytes_sent - self._last_net.bytes_sent) * 8 / dt / 1_000_000)
            pkt_recv_s = max(0.0, (net_io.packets_recv - self._last_net.packets_recv) / dt)
            pkt_sent_s = max(0.0, (net_io.packets_sent - self._last_net.packets_sent) / dt)
        self._last_net = net_io

        ports, active_conns = self._poll_ports(now)
        gpu = self._poll_gpu(now)
        procs = self._poll_processes(now)

        return {
            "source": "live",
            "timestamp": time.time(),
            "hostname": socket.gethostname(),
            "os": f"{platform.system()} {platform.release()}",
            "uptime_s": int(time.time() - self._boot_time),
            "cpu": {
                "total": cpu_total,
                "per_core": per_core,
                "freq_mhz": cpu_freq_mhz,
                "count_logical": psutil.cpu_count(logical=True) or len(per_core),
                "count_physical": psutil.cpu_count(logical=False) or len(per_core),
            },
            "memory": memory,
            "disks": disks[:6],
            "disk_io": {
                "read_mbps": round(read_mbps, 2),
                "write_mbps": round(write_mbps, 2),
            },
            "network": {
                "down_mbps": round(down_mbps, 2),
                "up_mbps": round(up_mbps, 2),
                "packets_recv_s": round(pkt_recv_s, 1),
                "packets_sent_s": round(pkt_sent_s, 1),
                "active_connections": active_conns,
                "listening_ports": ports,
            },
            "gpu": gpu,
            "top_processes": procs,
        }


collector = TelemetryCollector()
connected_clients: set[WebSocket] = set()


async def broadcast_loop() -> None:
    while True:
        if connected_clients:
            payload = collector.sample()
            stale: list[WebSocket] = []
            for ws in list(connected_clients):
                try:
                    await ws.send_json(payload)
                except Exception:
                    stale.append(ws)
            for ws in stale:
                connected_clients.discard(ws)
        await asyncio.sleep(0.5)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(broadcast_loop())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        if collector._amd_gpu:
            collector._amd_gpu.close()


app = FastAPI(title="VoxelDesk Telemetry Bridge", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "voxeldesk-telemetry"}


@app.get("/api/telemetry")
async def get_telemetry() -> dict[str, Any]:
    return collector.sample()


@app.websocket("/ws/telemetry")
async def telemetry_ws(ws: WebSocket) -> None:
    await ws.accept()
    connected_clients.add(ws)
    try:
        await ws.send_json(collector.sample())
        while True:
            # Keep socket alive; ignore optional client pings
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        connected_clients.discard(ws)


# Serve built frontend automatically (works both from source and PyInstaller bundle)
if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
    DIST_DIR = Path(sys._MEIPASS) / "dist"
else:
    DIST_DIR = Path(__file__).resolve().parent.parent / "dist"
if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="static")


def _open_browser_later(url: str, delay: float = 1.2) -> None:
    def _runner() -> None:
        time.sleep(delay)
        try:
            webbrowser.open(url)
        except Exception:
            pass

    threading.Thread(target=_runner, daemon=True).start()


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("VOXELDESK_PORT", "8765"))
    no_browser = os.environ.get("VOXELDESK_NO_BROWSER", "").lower() in ("1", "true", "yes")
    url = f"http://127.0.0.1:{port}"
    print(f"VoxelDesk running at {url}  (press Ctrl+C to quit)")
    if not no_browser:
        _open_browser_later(url)
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="info")

"""Read-only AMD GPU telemetry helper for Windows using ADL2 (atiadlxx.dll), winreg, and PDH counters."""

from __future__ import annotations

import ctypes
import subprocess
import sys
import threading
import time
from typing import Any

# AMD ADLPMLogSensors enum indices (from public AMD ADL SDK adl_defines.h)
PMLOG_CLK_GFXCLK = 1
PMLOG_TEMPERATURE_EDGE = 8
PMLOG_INFO_ACTIVITY_GFX = 19
PMLOG_ASIC_POWER = 23


class _ADLSingleSensorData(ctypes.Structure):
    _fields_ = [("supported", ctypes.c_int), ("value", ctypes.c_int)]


class _ADLPMLogDataOutput(ctypes.Structure):
    _fields_ = [("size", ctypes.c_int), ("sensors", _ADLSingleSensorData * 256)]


def _read_gpu_registry_info() -> tuple[str | None, float | None]:
    """Return (gpu_name, vram_total_gb) for the first non-basic Windows display adapter."""
    if sys.platform != "win32":
        return None, None
    import winreg

    key_path = r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}"
    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, key_path) as base:
            idx = 0
            while True:
                try:
                    sub = winreg.EnumKey(base, idx)
                    idx += 1
                except OSError:
                    break
                if not sub.isdigit():
                    continue
                try:
                    with winreg.OpenKey(base, sub) as sk:
                        desc, _ = winreg.QueryValueEx(sk, "DriverDesc")
                        if not desc or "basic display" in str(desc).lower():
                            continue
                        total_gb = None
                        try:
                            raw_mem, _ = winreg.QueryValueEx(sk, "HardwareInformation.qwMemorySize")
                            if isinstance(raw_mem, bytes):
                                raw_mem = int.from_bytes(raw_mem, "little")
                            total_gb = round(float(raw_mem) / (1024**3), 2)
                        except OSError:
                            pass
                        return str(desc), total_gb
                except OSError:
                    continue
    except OSError:
        pass
    return None, None


class AmdGpuMonitor:
    """Polls AMD Radeon GPUs natively via atiadlxx.dll with zero subprocess overhead per tick."""

    def __init__(self) -> None:
        self.available = False
        self.name = "AMD GPU"
        self.vram_total_gb = 0.0
        self._adl = None
        self._ctx = ctypes.c_void_p()
        self._pmlog_fn = None
        self._alloc_cb = None
        self._adapter_index = 0
        self._vram_used_gb = 0.0
        self._vram_lock = threading.Lock()
        self._vram_thread: threading.Thread | None = None
        self._stop_event = threading.Event()
        self._init_adl()

    def _init_adl(self) -> None:
        if sys.platform != "win32":
            return
        name, vram_total = _read_gpu_registry_info()
        if not name or "amd" not in name.lower() and "radeon" not in name.lower():
            return
        try:
            adl = ctypes.WinDLL("atiadlxx.dll")
            libc = ctypes.CDLL("msvcrt")
            libc.malloc.restype = ctypes.c_void_p
            libc.malloc.argtypes = [ctypes.c_size_t]

            malloc_type = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_int)
            self._alloc_cb = malloc_type(lambda sz: libc.malloc(sz))

            adl.ADL2_Main_Control_Create.argtypes = [
                malloc_type,
                ctypes.c_int,
                ctypes.POINTER(ctypes.c_void_p),
            ]
            adl.ADL2_Main_Control_Create.restype = ctypes.c_int

            ctx = ctypes.c_void_p()
            if adl.ADL2_Main_Control_Create(self._alloc_cb, 1, ctypes.byref(ctx)) != 0:
                return

            pmlog_fn = adl.ADL2_New_QueryPMLogData_Get
            pmlog_fn.argtypes = [
                ctypes.c_void_p,
                ctypes.c_int,
                ctypes.POINTER(_ADLPMLogDataOutput),
            ]
            pmlog_fn.restype = ctypes.c_int

            # Find first adapter index that supports GPU activity or temperature
            chosen_idx = 0
            for idx in range(4):
                out = _ADLPMLogDataOutput()
                out.size = ctypes.sizeof(out)
                if pmlog_fn(ctx, idx, ctypes.byref(out)) == 0:
                    if out.sensors[PMLOG_INFO_ACTIVITY_GFX].supported or out.sensors[PMLOG_TEMPERATURE_EDGE].supported:
                        chosen_idx = idx
                        break

            self._adl = adl
            self._ctx = ctx
            self._pmlog_fn = pmlog_fn
            self._adapter_index = chosen_idx
            self.name = name
            self.vram_total_gb = vram_total or 0.0
            self.available = True

            self._vram_thread = threading.Thread(target=self._vram_loop, daemon=True)
            self._vram_thread.start()
        except Exception:
            self.available = False

    def _vram_loop(self) -> None:
        """Background loop reading dedicated VRAM bytes via Windows GPU Adapter Memory counter."""
        ps_cmd = (
            "(Get-Counter '\\GPU Adapter Memory(*)\\Dedicated Usage' -ErrorAction SilentlyContinue)"
            ".CounterSamples | Measure-Object -Property CookedValue -Maximum | "
            "Select-Object -ExpandProperty Maximum"
        )
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        while not self._stop_event.is_set():
            try:
                out = subprocess.check_output(
                    ["powershell", "-NoProfile", "-Command", ps_cmd],
                    timeout=5.0,
                    stderr=subprocess.DEVNULL,
                    creationflags=flags,
                    text=True,
                ).strip()
                if out:
                    used_bytes = float(out.splitlines()[0].strip())
                    with self._vram_lock:
                        self._vram_used_gb = round(used_bytes / (1024**3), 2)
            except Exception:
                pass
            self._stop_event.wait(3.0)

    def read(self) -> dict[str, Any]:
        if not self.available or not self._pmlog_fn:
            return {"available": False}
        try:
            out = _ADLPMLogDataOutput()
            out.size = ctypes.sizeof(out)
            if self._pmlog_fn(self._ctx, self._adapter_index, ctypes.byref(out)) != 0:
                return {"available": False}

            util = (
                float(out.sensors[PMLOG_INFO_ACTIVITY_GFX].value)
                if out.sensors[PMLOG_INFO_ACTIVITY_GFX].supported
                else 0.0
            )
            temp = (
                float(out.sensors[PMLOG_TEMPERATURE_EDGE].value)
                if out.sensors[PMLOG_TEMPERATURE_EDGE].supported
                else None
            )
            power_w = (
                float(out.sensors[PMLOG_ASIC_POWER].value)
                if out.sensors[PMLOG_ASIC_POWER].supported
                else None
            )
            clk_mhz = (
                int(out.sensors[PMLOG_CLK_GFXCLK].value)
                if out.sensors[PMLOG_CLK_GFXCLK].supported
                else None
            )
            with self._vram_lock:
                vram_used = self._vram_used_gb

            return {
                "available": True,
                "vendor": "amd",
                "name": self.name,
                "util_percent": round(util, 1),
                "temp_c": round(temp, 0) if temp is not None else None,
                "power_w": round(power_w, 1) if power_w is not None else None,
                "clock_mhz": clk_mhz,
                "mem_used_gb": vram_used,
                "mem_total_gb": self.vram_total_gb,
            }
        except Exception:
            return {"available": False}

    def close(self) -> None:
        self._stop_event.set()
        if self._adl and self._ctx:
            try:
                self._adl.ADL2_Main_Control_Destroy.argtypes = [ctypes.c_void_p]
                self._adl.ADL2_Main_Control_Destroy(self._ctx)
            except Exception:
                pass
            self._adl = None

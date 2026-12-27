function barColor(pct) {
  if (pct >= 80) return '#ff2a6d';
  if (pct >= 55) return '#f59e0b';
  return '#00f5d4';
}

function formatUptime(sec = 0) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

export class HudController {
  constructor(root, callbacks) {
    this.root = root;
    this.cb = callbacks;
    this.drawerOpen = false;
    this.latestTelemetry = null;
    this._render();
    this._bind();
  }

  _render() {
    this.root.innerHTML = `
      <div class="hud-topbar">
        <div class="hud-panel hud-brand">
          <div class="brand-mark"></div>
          <div>
            <div class="brand-title">VoxelDesk</div>
            <div class="brand-sub" id="hud-host">Connecting...</div>
          </div>
          <span class="status-pill" id="hud-status">
            <span class="status-dot"></span>
            <span id="hud-status-text">DEMO</span>
          </span>
        </div>

        <div class="hud-panel hud-actions">
          <div class="seg-group">
            <button class="hud-btn active" data-mode="city">City</button>
            <button class="hud-btn" data-mode="circuit">Circuit</button>
          </div>
          <button class="hud-btn outline" id="btn-reset" title="Reset camera">Reset</button>
          <button class="hud-btn outline" id="btn-drawer">Controls</button>
        </div>
      </div>

      <div class="hud-bottom">
        <div class="hud-panel stat-card">
          <div class="stat-label">CPU</div>
          <div class="stat-value" id="stat-cpu">--%</div>
          <div class="stat-sub" id="stat-cpu-sub">-- cores</div>
          <div class="stat-bar"><div class="stat-bar-fill" id="bar-cpu" style="width:0%"></div></div>
        </div>
        <div class="hud-panel stat-card">
          <div class="stat-label">RAM</div>
          <div class="stat-value" id="stat-ram">--%</div>
          <div class="stat-sub" id="stat-ram-sub">-- / -- GB</div>
          <div class="stat-bar"><div class="stat-bar-fill" id="bar-ram" style="width:0%"></div></div>
        </div>
        <div class="hud-panel stat-card">
          <div class="stat-label">GPU</div>
          <div class="stat-value" id="stat-gpu">N/A</div>
          <div class="stat-sub" id="stat-gpu-sub">No sensor</div>
          <div class="stat-bar"><div class="stat-bar-fill" id="bar-gpu" style="width:0%"></div></div>
        </div>
        <div class="hud-panel stat-card">
          <div class="stat-label">Disk I/O</div>
          <div class="stat-value" id="stat-disk">--</div>
          <div class="stat-sub" id="stat-disk-sub">R/W MB/s</div>
          <div class="stat-bar"><div class="stat-bar-fill" id="bar-disk" style="width:0%;background:#f59e0b"></div></div>
        </div>
        <div class="hud-panel stat-card">
          <div class="stat-label">Network</div>
          <div class="stat-value" id="stat-net">--</div>
          <div class="stat-sub" id="stat-net-sub">↓0 ↑0 Mbps</div>
          <div class="stat-bar"><div class="stat-bar-fill" id="bar-net" style="width:0%;background:#38bdf8"></div></div>
        </div>
      </div>

      <div class="hud-panel hud-drawer collapsed" id="hud-drawer">
        <div class="drawer-section">
          <div class="section-title">Telemetry Source</div>
          <div class="seg-group" style="width:100%;justify-content:space-between">
            <button class="hud-btn active" data-source="auto" style="flex:1">Auto</button>
            <button class="hud-btn" data-source="live" style="flex:1">Live</button>
            <button class="hud-btn" data-source="demo" style="flex:1">Demo</button>
          </div>
          <div class="stat-sub" id="source-hint" style="margin-top:6px">Auto connects to local Python bridge, falls back to Demo.</div>
        </div>

        <div class="drawer-section">
          <div class="section-title">Scene Controls</div>
          <label class="control-row">
            <span>Bloom Glow</span>
            <input type="range" id="ctrl-bloom" min="0" max="1.6" step="0.05" value="0.42" />
          </label>
          <label class="control-row">
            <span>Pulse Speed</span>
            <input type="range" id="ctrl-speed" min="0.2" max="2.5" step="0.1" value="1" />
          </label>
          <label class="control-row" style="margin-bottom:0">
            <span>Auto Orbit</span>
            <input type="checkbox" id="ctrl-orbit" checked />
          </label>
        </div>

        <div class="drawer-section">
          <div class="section-title">Top Processes</div>
          <div class="proc-list" id="proc-list"></div>
        </div>

        <div class="drawer-section">
          <div class="section-title">Listening Ports</div>
          <div class="port-chips" id="port-chips"></div>
        </div>
      </div>

      <div class="hud-panel hint-badge">Drag to orbit · Scroll to zoom · Hover nodes to inspect</div>
      <div class="inspector-tooltip" id="inspector-tooltip"></div>
    `;

    this.els = {
      host: this.root.querySelector('#hud-host'),
      status: this.root.querySelector('#hud-status'),
      statusText: this.root.querySelector('#hud-status-text'),
      drawer: this.root.querySelector('#hud-drawer'),
      btnDrawer: this.root.querySelector('#btn-drawer'),
      btnReset: this.root.querySelector('#btn-reset'),
      sourceHint: this.root.querySelector('#source-hint'),
      statCpu: this.root.querySelector('#stat-cpu'),
      statCpuSub: this.root.querySelector('#stat-cpu-sub'),
      barCpu: this.root.querySelector('#bar-cpu'),
      statRam: this.root.querySelector('#stat-ram'),
      statRamSub: this.root.querySelector('#stat-ram-sub'),
      barRam: this.root.querySelector('#bar-ram'),
      statGpu: this.root.querySelector('#stat-gpu'),
      statGpuSub: this.root.querySelector('#stat-gpu-sub'),
      barGpu: this.root.querySelector('#bar-gpu'),
      statDisk: this.root.querySelector('#stat-disk'),
      statDiskSub: this.root.querySelector('#stat-disk-sub'),
      barDisk: this.root.querySelector('#bar-disk'),
      statNet: this.root.querySelector('#stat-net'),
      statNetSub: this.root.querySelector('#stat-net-sub'),
      barNet: this.root.querySelector('#bar-net'),
      procList: this.root.querySelector('#proc-list'),
      portChips: this.root.querySelector('#port-chips'),
      tooltip: this.root.querySelector('#inspector-tooltip'),
    };
  }

  _bind() {
    this.root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.root.querySelectorAll('[data-mode]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onModeChange?.(btn.dataset.mode);
      });
    });

    this.root.querySelectorAll('[data-source]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.root.querySelectorAll('[data-source]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onSourceChange?.(btn.dataset.source);
      });
    });

    this.els.btnDrawer.addEventListener('click', () => {
      this.drawerOpen = !this.drawerOpen;
      this.els.drawer.classList.toggle('collapsed', !this.drawerOpen);
      this.els.btnDrawer.classList.toggle('active', this.drawerOpen);
    });

    this.els.btnReset.addEventListener('click', () => this.cb.onResetCamera?.());

    this.root.querySelector('#ctrl-bloom').addEventListener('input', (e) => {
      this.cb.onBloomChange?.(parseFloat(e.target.value));
    });
    this.root.querySelector('#ctrl-speed').addEventListener('input', (e) => {
      this.cb.onSpeedChange?.(parseFloat(e.target.value));
    });
    this.root.querySelector('#ctrl-orbit').addEventListener('change', (e) => {
      this.cb.onOrbitToggle?.(e.target.checked);
    });
  }

  setConnectionState(isLive, hintText) {
    this.els.status.classList.toggle('is-live', isLive);
    this.els.statusText.textContent = isLive ? 'LIVE' : 'DEMO';
    if (hintText) this.els.sourceHint.textContent = hintText;
  }

  updateTelemetry(t) {
    this.latestTelemetry = t;
    this.els.host.textContent = `${t.hostname} · ${t.os} · up ${formatUptime(t.uptime_s)}`;

    const cpu = t.cpu?.total ?? 0;
    this.els.statCpu.textContent = `${cpu.toFixed(0)}%`;
    this.els.statCpuSub.textContent = `${t.cpu?.count_logical ?? 0} cores${t.cpu?.freq_mhz ? ` · ${(t.cpu.freq_mhz / 1000).toFixed(2)}GHz` : ''}`;
    this.els.barCpu.style.width = `${Math.min(100, cpu)}%`;
    this.els.barCpu.style.background = barColor(cpu);

    const ram = t.memory?.percent ?? 0;
    this.els.statRam.textContent = `${ram.toFixed(0)}%`;
    this.els.statRamSub.textContent = `${(t.memory?.used_gb ?? 0).toFixed(1)} / ${(t.memory?.total_gb ?? 0).toFixed(0)} GB`;
    this.els.barRam.style.width = `${Math.min(100, ram)}%`;
    this.els.barRam.style.background = barColor(ram);

    if (t.gpu?.available) {
      const gu = t.gpu.util_percent ?? 0;
      const tempPart = t.gpu.temp_c != null ? `${t.gpu.temp_c}°C` : '';
      const memPart = t.gpu.mem_total_gb ? `${t.gpu.mem_used_gb}/${t.gpu.mem_total_gb}G` : '';
      this.els.statGpu.textContent = `${gu.toFixed(0)}%`;
      this.els.statGpuSub.textContent = [tempPart, memPart].filter(Boolean).join(' · ') || (t.gpu.name ?? 'Active');
      this.els.barGpu.style.width = `${Math.min(100, gu)}%`;
      this.els.barGpu.style.background = '#c084fc';
    } else {
      this.els.statGpu.textContent = 'N/A';
      this.els.statGpuSub.textContent = 'No GPU sensor';
      this.els.barGpu.style.width = '0%';
    }

    const rMb = t.disk_io?.read_mbps ?? 0;
    const wMb = t.disk_io?.write_mbps ?? 0;
    this.els.statDisk.textContent = `${(rMb + wMb).toFixed(1)}`;
    this.els.statDiskSub.textContent = `R ${rMb.toFixed(1)} · W ${wMb.toFixed(1)} MB/s`;
    this.els.barDisk.style.width = `${Math.min(100, (rMb + wMb) * 1.2)}%`;

    const down = t.network?.down_mbps ?? 0;
    const up = t.network?.up_mbps ?? 0;
    this.els.statNet.textContent = `${(down + up).toFixed(1)}`;
    this.els.statNetSub.textContent = `↓${down.toFixed(1)} ↑${up.toFixed(1)} Mbps`;
    this.els.barNet.style.width = `${Math.min(100, (down + up) * 1.8)}%`;

    const procs = t.top_processes || [];
    this.els.procList.innerHTML = procs.slice(0, 6).map((p) => `
      <div class="proc-row">
        <span class="proc-name" title="${p.name}">${p.name}</span>
        <span class="proc-metric">${p.cpu.toFixed(1)}% · ${Math.round(p.memory_mb)}M</span>
      </div>
    `).join('') || '<div class="stat-sub">No data</div>';

    const ports = t.network?.listening_ports || [];
    this.els.portChips.innerHTML = ports.slice(0, 12).map((port) => `
      <span class="port-chip">:${port}</span>
    `).join('') || '<span class="stat-sub">None detected</span>';
  }

  updateTooltip(info) {
    const tt = this.els.tooltip;
    if (!info || !this.latestTelemetry) {
      tt.classList.remove('visible');
      return;
    }

    const t = this.latestTelemetry;
    let html = `<div class="tt-title">${info.label}</div>`;
    if (info.type === 'cpu') {
      const val = t.cpu?.per_core?.[info.index] ?? 0;
      html += `<div class="tt-line">Load: <strong>${val.toFixed(1)}%</strong></div>`;
      html += `<div class="tt-muted">Total CPU: ${t.cpu?.total?.toFixed(1)}% · ${t.cpu?.freq_mhz || '--'} MHz</div>`;
    } else if (info.type === 'ram') {
      html += `<div class="tt-line">Used: <strong>${t.memory?.used_gb} / ${t.memory?.total_gb} GB</strong> (${t.memory?.percent}%)</div>`;
      html += `<div class="tt-muted">Available: ${t.memory?.available_gb} GB</div>`;
    } else if (info.type === 'disk') {
      const d = t.disks?.[info.index];
      if (d) {
        html += `<div class="tt-line">Used: <strong>${d.used_gb} / ${d.total_gb} GB</strong> (${d.percent}%)</div>`;
        html += `<div class="tt-muted">I/O: R ${t.disk_io?.read_mbps} · W ${t.disk_io?.write_mbps} MB/s</div>`;
      }
    } else if (info.type === 'gpu') {
      if (t.gpu?.available) {
        const tempStr = t.gpu.temp_c != null ? ` · ${t.gpu.temp_c}°C` : '';
        const pwrStr = t.gpu.power_w != null ? ` · ${t.gpu.power_w}W` : '';
        const clkStr = t.gpu.clock_mhz != null ? ` · ${t.gpu.clock_mhz} MHz` : '';
        html += `<div class="tt-line">${t.gpu.name}</div>`;
        html += `<div class="tt-line">Util: <strong>${t.gpu.util_percent}%</strong>${tempStr}${pwrStr}</div>`;
        html += `<div class="tt-muted">VRAM: ${t.gpu.mem_used_gb} / ${t.gpu.mem_total_gb} GB${clkStr}</div>`;
      } else {
        html += `<div class="tt-muted">No GPU telemetry detected</div>`;
      }
    } else if (info.type === 'network') {
      html += `<div class="tt-line">↓ ${t.network?.down_mbps} Mbps · ↑ ${t.network?.up_mbps} Mbps</div>`;
      html += `<div class="tt-muted">${t.network?.active_connections} active connections</div>`;
    }

    tt.innerHTML = html;
    const x = Math.min(window.innerWidth - 230, info.x + 16);
    const y = Math.min(window.innerHeight - 100, info.y + 16);
    tt.style.left = `${Math.max(12, x)}px`;
    tt.style.top = `${Math.max(12, y)}px`;
    tt.classList.add('visible');
  }
}

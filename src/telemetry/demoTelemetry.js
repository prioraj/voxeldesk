/**
 * Smooth simulated telemetry generator used when the Python bridge isn't running
 * or when the user switches to Demo mode (e.g. GitHub Pages preview).
 */

const SAMPLE_PROCS = [
  'Code.exe',
  'chrome.exe',
  'python.exe',
  'node.exe',
  'VALORANT.exe',
  'Discord.exe',
  'dwm.exe',
  'explorer.exe',
];

export function createDemoTelemetryGenerator(coreCount = 12) {
  let phase = Math.random() * Math.PI * 2;
  let spikeTimer = 0;
  let activeSpike = 0;
  const startTime = Date.now() - 1000 * (3600 * 3 + 60 * 42);

  return function nextSnapshot() {
    phase += 0.22;
    spikeTimer += 0.5;
    if (spikeTimer > 6.5) {
      spikeTimer = 0;
      activeSpike = Math.random() > 0.35 ? 25 + Math.random() * 45 : 0;
    } else {
      activeSpike *= 0.84;
    }

    const per_core = [];
    for (let i = 0; i < coreCount; i++) {
      const wave =
        24 +
        18 * Math.sin(phase + i * 0.65) +
        12 * Math.cos(phase * 0.43 + i * 1.1) +
        (i % 3 === 0 ? activeSpike * 0.9 : activeSpike * 0.35) +
        (Math.random() - 0.5) * 9;
      per_core.push(Number(Math.min(99, Math.max(4, wave)).toFixed(1)));
    }

    const cpuTotal = Number(
      (per_core.reduce((sum, v) => sum + v, 0) / per_core.length).toFixed(1)
    );

    const memPct = Math.min(
      95,
      Math.max(32, 58 + 11 * Math.sin(phase * 0.18) + activeSpike * 0.14)
    );
    const totalGb = 32;
    const usedGb = Number(((memPct / 100) * totalGb).toFixed(2));

    const downMbps = Number(
      Math.max(0.4, 28 + 26 * Math.sin(phase * 0.37) + activeSpike * 1.6 + Math.random() * 14).toFixed(2)
    );
    const upMbps = Number(
      Math.max(0.2, 7.5 + 6.5 * Math.cos(phase * 0.29) + activeSpike * 0.45 + Math.random() * 4).toFixed(2)
    );

    const readMbps = Number(
      Math.max(0.1, 18 + 32 * Math.max(0, Math.sin(phase * 0.31)) + activeSpike * 2.2).toFixed(2)
    );
    const writeMbps = Number(
      Math.max(0.1, 9 + 18 * Math.max(0, Math.cos(phase * 0.47)) + activeSpike * 0.9).toFixed(2)
    );

    const top_processes = SAMPLE_PROCS.map((name, idx) => ({
      pid: 1200 + idx * 713,
      name,
      cpu: Number(
        Math.max(
          0.2,
          (cpuTotal * (0.34 / (idx + 1))) + (idx === 0 ? activeSpike * 0.25 : Math.random() * 2.4)
        ).toFixed(1)
      ),
      memory_mb: Number((2400 / (idx * 0.7 + 1) + Math.sin(phase + idx) * 80).toFixed(1)),
    })).sort((a, b) => b.cpu - a.cpu);

    return {
      source: 'demo',
      timestamp: Date.now() / 1000,
      hostname: 'VOXEL-RIG-SIM',
      os: 'Simulated Telemetry',
      uptime_s: Math.floor((Date.now() - startTime) / 1000),
      cpu: {
        total: cpuTotal,
        per_core,
        freq_mhz: Math.round(3600 + cpuTotal * 12.5),
        count_logical: coreCount,
        count_physical: Math.floor(coreCount / 2),
      },
      memory: {
        percent: Number(memPct.toFixed(1)),
        used_gb: usedGb,
        total_gb: totalGb,
        available_gb: Number((totalGb - usedGb).toFixed(2)),
      },
      disks: [
        { device: 'NVMe0:', mountpoint: 'C:\\', percent: 68.4, used_gb: 638.2, total_gb: 932.0 },
        { device: 'NVMe1:', mountpoint: 'D:\\', percent: 44.7, used_gb: 829.6, total_gb: 1863.0 },
        { device: 'SSD2:', mountpoint: 'E:\\', percent: 81.2, used_gb: 389.8, total_gb: 480.0 },
      ],
      disk_io: {
        read_mbps: readMbps,
        write_mbps: writeMbps,
      },
      network: {
        down_mbps: downMbps,
        up_mbps: upMbps,
        packets_recv_s: Number((downMbps * 112).toFixed(1)),
        packets_sent_s: Number((upMbps * 94).toFixed(1)),
        active_connections: Math.round(38 + Math.sin(phase * 0.25) * 14 + activeSpike * 0.4),
        listening_ports: [80, 443, 3000, 5173, 8000, 8765, 27017],
      },
      gpu: {
        available: true,
        name: 'Virtual RTX 4070',
        util_percent: Number(Math.min(99, Math.max(8, 34 + 28 * Math.sin(phase * 0.21) + activeSpike * 0.5)).toFixed(1)),
        temp_c: Number((51 + 14 * Math.sin(phase * 0.17) + activeSpike * 0.18).toFixed(0)),
        mem_used_gb: Number((4.8 + 2.1 * Math.max(0, Math.sin(phase * 0.15))).toFixed(2)),
        mem_total_gb: 12.0,
      },
      top_processes,
    };
  };
}

import * as THREE from 'three';
import {
  createGridTexture,
  createLabelSprite,
  lerp,
  loadColor,
} from './helpers.js';

export class CircuitBoardMode {
  constructor() {
    this.group = new THREE.Group();
    this.interactables = [];
    this.corePads = [];
    this.ramSegments = [];
    this.diskChips = [];
    this.pulses = [];
    this.traces = [];
    this._coreCount = 0;
    this._diskCount = 0;
    this._tmpColor = new THREE.Color();
    this._pulseTime = 0;
    this._smoothedCpu = [];
    this._smoothedRam = 50;
    this._smoothedGpu = 25;
    this._smoothedDown = 1;
    this._smoothedUp = 1;

    this._buildPcbSubstrate();
    this._buildCpuSocket();
    this._buildRamSlots();
    this._buildGpuPackage();
    this._buildTraces();
  }

  _buildPcbSubstrate() {
    const pcbTex = createGridTexture({
      bg: '#090909',
      minorColor: 'rgba(255, 255, 255, 0.05)',
      majorColor: 'rgba(255, 255, 255, 0.14)',
      minorStep: 24,
      majorStep: 96,
    });
    pcbTex.repeat.set(4, 3);

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.7, 25),
      new THREE.MeshStandardMaterial({
        map: pcbTex,
        metalness: 0.45,
        roughness: 0.55,
        emissive: '#0c0c0c',
        emissiveIntensity: 0.35,
      })
    );
    board.position.y = -0.35;
    this.group.add(board);

    const rim = new THREE.LineSegments(
      new THREE.EdgesGeometry(board.geometry),
      new THREE.LineBasicMaterial({ color: '#00ff66', transparent: true, opacity: 0.48 })
    );
    rim.position.copy(board.position);
    this.group.add(rim);

    // Corner mounting screws (brushed silver pads)
    const padGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.12, 24);
    const padMat = new THREE.MeshStandardMaterial({
      color: '#d4d4d4',
      metalness: 0.9,
      roughness: 0.25,
      emissive: '#333333',
      emissiveIntensity: 0.35,
    });
    const corners = [
      [-15.3, -10.8],
      [15.3, -10.8],
      [-15.3, 10.8],
      [15.3, 10.8],
    ];
    for (const [cx, cz] of corners) {
      const m = new THREE.Mesh(padGeo, padMat);
      m.position.set(cx, 0.06, cz);
      this.group.add(m);
    }

    // Subtle dark abyss floor below board
    const abyss = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshBasicMaterial({ color: '#040404' })
    );
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -1.2;
    this.group.add(abyss);
  }

  _buildCpuSocket() {
    this.cpuGroup = new THREE.Group();
    this.cpuGroup.position.set(-2.2, 0, -2);
    this.group.add(this.cpuGroup);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(10.8, 0.5, 9.6),
      new THREE.MeshStandardMaterial({
        color: '#1f1f1f',
        metalness: 0.85,
        roughness: 0.3,
      })
    );
    frame.position.y = 0.25;
    this.cpuGroup.add(frame);

    // Perimeter silver socket pins
    const pinGeo = new THREE.BoxGeometry(0.22, 0.2, 0.5);
    const pinMat = new THREE.MeshBasicMaterial({ color: '#d4d4d4' });
    for (let i = -4.6; i <= 4.6; i += 0.7) {
      const pTop = new THREE.Mesh(pinGeo, pinMat);
      pTop.position.set(i, 0.14, -5.0);
      const pBot = pTop.clone();
      pBot.position.z = 5.0;
      this.cpuGroup.add(pTop, pBot);
    }

    const label = createLabelSprite('CPU SOCKET', '#00ff66');
    label.position.set(0, 0.8, -6.1);
    this.cpuGroup.add(label);

    this.coreContainer = new THREE.Group();
    this.cpuGroup.add(this.coreContainer);
  }

  _rebuildCorePads(coreCount) {
    this._coreCount = coreCount;
    for (const item of this.corePads) {
      this.coreContainer.remove(item.mesh);
      this.interactables = this.interactables.filter((m) => m !== item.mesh);
    }
    this.corePads = [];
    this._smoothedCpu = new Array(coreCount).fill(20);

    const cols = Math.ceil(Math.sqrt(coreCount * 1.25));
    const rows = Math.ceil(coreCount / cols);
    const sx = Math.min(2.05, 8.8 / Math.max(cols, 1));
    const sz = Math.min(1.9, 7.6 / Math.max(rows, 1));
    const w = sx * 0.74;
    const d = sz * 0.74;

    for (let i = 0; i < coreCount; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const mat = new THREE.MeshStandardMaterial({
        color: '#171717',
        emissive: '#00ff66',
        emissiveIntensity: 0.9,
        metalness: 0.55,
        roughness: 0.25,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d), mat);
      mesh.position.set(
        (col - (cols - 1) / 2) * sx,
        0.8,
        (row - (rows - 1) / 2) * sz
      );
      mesh.userData = { type: 'cpu', index: i, label: `CPU Core ${i}` };
      this.coreContainer.add(mesh);
      this.interactables.push(mesh);
      this.corePads.push({ mesh, mat });
    }
  }

  _buildRamSlots() {
    this.ramGroup = new THREE.Group();
    this.ramGroup.position.set(9.2, 0, -2.5);
    this.group.add(this.ramGroup);

    const label = createLabelSprite('DDR MEMORY', '#f5f5f5');
    label.position.set(0, 0.9, -6.5);
    this.ramGroup.add(label);

    const stickCount = 4;
    const segsPerStick = 10;
    for (let s = 0; s < stickCount; s++) {
      const x = (s - (stickCount - 1) / 2) * 1.9;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 1.35, 10.6),
        new THREE.MeshStandardMaterial({
          color: '#171717',
          metalness: 0.75,
          roughness: 0.3,
        })
      );
      body.position.set(x, 0.675, 0);
      body.userData = { type: 'ram', label: 'RAM Memory Bank' };
      this.ramGroup.add(body);
      this.interactables.push(body);

      for (let k = 0; k < segsPerStick; k++) {
        const segMat = new THREE.MeshStandardMaterial({
          color: '#262626',
          emissive: '#e5e5e5',
          emissiveIntensity: 0.12,
        });
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.28, 0.76), segMat);
        seg.position.set(x, 1.48, (k - (segsPerStick - 1) / 2) * 0.96);
        this.ramGroup.add(seg);
        this.ramSegments.push({ mesh: seg, mat: segMat, threshold: this.ramSegments.length / (stickCount * segsPerStick) });
      }
    }
  }

  _rebuildDiskChips(disks) {
    this._diskCount = disks.length;
    for (const item of this.diskChips) {
      this.group.remove(item.root);
      this.interactables = this.interactables.filter((m) => m !== item.body);
    }
    this.diskChips = [];

    const maxSpan = 13.0;
    const stepX = disks.length > 1 ? Math.min(5.2, maxSpan / (disks.length - 1)) : 0;
    const startX = -11.5;
    disks.forEach((disk, idx) => {
      const root = new THREE.Group();
      root.position.set(disks.length > 1 ? startX + idx * stepX : -6.5, 0, 7.6);

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.6, 3.0),
        new THREE.MeshStandardMaterial({
          color: '#111827',
          metalness: 0.7,
          roughness: 0.35,
        })
      );
      body.position.y = 0.3;
      body.userData = { type: 'disk', index: idx, label: `Disk ${disk.device || idx}` };
      root.add(body);
      this.interactables.push(body);

      const barBg = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 0.14, 0.65),
        new THREE.MeshBasicMaterial({ color: '#0a0a0a' })
      );
      barBg.position.set(0, 0.65, 0.45);
      root.add(barBg);

      const barFillMat = new THREE.MeshStandardMaterial({
        color: '#e5e5e5',
        emissive: '#e5e5e5',
        emissiveIntensity: 1.25,
      });
      const barFill = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 0.5), barFillMat);
      barFill.position.set(0, 0.72, 0.45);
      root.add(barFill);

      const ledMat = new THREE.MeshBasicMaterial({ color: '#00ff66' });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.4), ledMat);
      led.position.set(-1.5, 0.7, -0.7);
      root.add(led);

      const label = createLabelSprite(disk.device || `NVMe ${idx}`, '#e5e5e5');
      label.scale.set(2.8, 0.7, 1);
      label.position.set(0, 0.85, 2.35);
      root.add(label);

      this.group.add(root);
      this.diskChips.push({ root, body, barFill, barFillMat, ledMat });
    });
  }

  _buildGpuPackage() {
    this.gpuGroup = new THREE.Group();
    this.gpuGroup.position.set(9.2, 0, 7.6);
    this.group.add(this.gpuGroup);

    const shroud = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.9, 4.6),
      new THREE.MeshStandardMaterial({
        color: '#161616',
        metalness: 0.75,
        roughness: 0.28,
      })
    );
    shroud.position.y = 0.45;
    shroud.userData = { type: 'gpu', label: 'GPU Die Module' };
    this.gpuGroup.add(shroud);
    this.interactables.push(shroud);

    this.gpuFans = [];
    for (const fx of [-2.2, 2.2]) {
      const fanGroup = new THREE.Group();
      fanGroup.position.set(fx, 0.98, 0);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.45, 0.08, 10, 32),
        new THREE.MeshBasicMaterial({ color: '#00ff66' })
      );
      ring.rotation.x = Math.PI / 2;
      fanGroup.add(ring);
      for (let b = 0; b < 6; b++) {
        const blade = new THREE.Mesh(
          new THREE.BoxGeometry(1.25, 0.08, 0.2),
          new THREE.MeshBasicMaterial({ color: '#e5e5e5' })
        );
        blade.rotation.y = (b / 6) * Math.PI * 2;
        fanGroup.add(blade);
      }
      this.gpuGroup.add(fanGroup);
      this.gpuFans.push(fanGroup);
    }

    const label = createLabelSprite('GPU MODULE', '#f5f5f5');
    label.position.set(0, 1.0, 3.25);
    this.gpuGroup.add(label);
  }

  _buildTraces() {
    const routes = [
      // CPU -> RAM
      [[3.2, 0.08, -4], [5.4, 0.08, -4], [6.4, 0.08, -3]],
      [[3.2, 0.08, -2], [6.4, 0.08, -2]],
      [[3.2, 0.08, 0], [5.4, 0.08, 0], [6.4, 0.08, 1]],
      // CPU -> Disks
      [[-5.5, 0.08, 2.8], [-5.5, 0.08, 5.2], [-11.5, 0.08, 6.2]],
      [[-2.2, 0.08, 2.8], [-2.2, 0.08, 5.0], [-6.3, 0.08, 6.2]],
      // CPU -> GPU
      [[1.0, 0.08, 2.8], [3.5, 0.08, 5.2], [5.2, 0.08, 7.6]],
      // NIC edge -> CPU
      [[-16.8, 0.08, -6.5], [-11.5, 0.08, -6.5], [-7.5, 0.08, -2.5]],
      [[-16.8, 0.08, -4.0], [-10.5, 0.08, -4.0], [-7.5, 0.08, -1.0]],
      [[-16.8, 0.08, -1.5], [-7.5, 0.08, -1.5]],
    ];

    routes.forEach((pts, idx) => {
      const vecs = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
      const curve = new THREE.CurvePath();
      for (let i = 0; i < vecs.length - 1; i++) {
        curve.add(new THREE.LineCurve3(vecs[i], vecs[i + 1]));
      }
      this.traces.push(curve);

      const lineGeo = new THREE.BufferGeometry().setFromPoints(vecs);
      const color = idx >= 6 ? '#00ff66' : idx >= 5 ? '#f5f5f5' : idx >= 3 ? '#b5b5b5' : '#e5e5e5';
      this.group.add(
        new THREE.Line(
          lineGeo,
          new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.48 })
        )
      );

      for (let p = 0; p < 3; p++) {
        const pulseMat = new THREE.MeshBasicMaterial({ color });
        const pulse = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.45), pulseMat);
        this.group.add(pulse);
        this.pulses.push({
          mesh: pulse,
          curveIdx: idx,
          t: (p / 3 + Math.random() * 0.1) % 1,
          speed: 0.25 + Math.random() * 0.2,
          dir: idx % 2 === 0 ? 1 : -1,
        });
      }
    });

    const nicLabel = createLabelSprite('NIC / PORTS', '#00ff66');
    nicLabel.scale.set(3.2, 0.8, 1);
    nicLabel.position.set(-13.8, 0.9, -8.2);
    this.group.add(nicLabel);
  }

  update(dt, telemetry, speedMult = 1) {
    this._pulseTime += dt * speedMult;
    const smooth = Math.min(1, dt * 6.5);

    const perCore = telemetry.cpu?.per_core || [20, 25, 30, 18];
    if (perCore.length !== this._coreCount) {
      this._rebuildCorePads(perCore.length);
    }

    const disks = telemetry.disks || [];
    if (disks.length !== this._diskCount) {
      this._rebuildDiskChips(disks);
    }

    // CPU Die Pads
    for (let i = 0; i < this.corePads.length; i++) {
      const pad = this.corePads[i];
      this._smoothedCpu[i] = lerp(this._smoothedCpu[i], perCore[i] ?? 0, smooth);
      const val = this._smoothedCpu[i];
      const h = 0.25 + (val / 100) * 2.2;
      pad.mesh.scale.y = h;
      pad.mesh.position.y = 0.5 + h / 2;
      loadColor(val, this._tmpColor);
      pad.mat.emissive.copy(this._tmpColor);
      pad.mat.emissiveIntensity = 0.45 + (val / 100) * 0.95;
    }

    // RAM DIMM Segments
    this._smoothedRam = lerp(this._smoothedRam, telemetry.memory?.percent ?? 50, smooth);
    const ramRatio = this._smoothedRam / 100;
    loadColor(this._smoothedRam, this._tmpColor);
    for (let i = 0; i < this.ramSegments.length; i++) {
      const seg = this.ramSegments[i];
      const active = seg.threshold <= ramRatio;
      seg.mat.emissive.copy(active ? this._tmpColor : new THREE.Color('#171717'));
      seg.mat.emissiveIntensity = active
        ? 0.8 + 0.25 * Math.sin(this._pulseTime * 3 + i * 0.3)
        : 0.08;
    }

    // Disk Chips
    const ioLevel = Math.min(
      1,
      ((telemetry.disk_io?.read_mbps ?? 0) + (telemetry.disk_io?.write_mbps ?? 0)) / 120
    );
    for (let i = 0; i < this.diskChips.length; i++) {
      const chip = this.diskChips[i];
      const pct = disks[i]?.percent ?? 0;
      const ratio = Math.max(0.05, pct / 100);
      chip.barFill.scale.x = ratio;
      chip.barFill.position.x = -(1 - ratio) * 1.6;
      loadColor(pct, this._tmpColor);
      chip.barFillMat.color.copy(this._tmpColor);
      chip.barFillMat.emissive.copy(this._tmpColor);
      const blink = Math.sin(this._pulseTime * (6 + ioLevel * 12) + i) > 0;
      chip.ledMat.color.set(ioLevel > 0.08 && blink ? '#00ff66' : '#1f2922');
    }

    // GPU Fans
    const gpuUtil = telemetry.gpu?.available ? telemetry.gpu.util_percent : 10;
    this._smoothedGpu = lerp(this._smoothedGpu, gpuUtil, smooth);
    const spin = (1.2 + (this._smoothedGpu / 100) * 10) * speedMult;
    for (const fan of this.gpuFans) {
      fan.rotation.y += dt * spin;
    }

    // Signal Pulses
    this._smoothedDown = lerp(this._smoothedDown, telemetry.network?.down_mbps ?? 0, smooth);
    this._smoothedUp = lerp(this._smoothedUp, telemetry.network?.up_mbps ?? 0, smooth);
    const netBoost = 0.55 + Math.min(2.6, Math.log10(this._smoothedDown + this._smoothedUp + 1) * 1.1);
    for (const p of this.pulses) {
      p.t += dt * p.speed * netBoost * p.dir * speedMult;
      if (p.t > 1) p.t -= 1;
      if (p.t < 0) p.t += 1;
      this.traces[p.curveIdx].getPoint(p.t, p.mesh.position);
    }
  }
}

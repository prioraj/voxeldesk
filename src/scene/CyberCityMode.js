import * as THREE from 'three';
import {
  createGridTexture,
  createLabelSprite,
  createWindowTexture,
  lerp,
  loadColor,
} from './helpers.js';

export class CyberCityMode {
  constructor() {
    this.group = new THREE.Group();
    this.interactables = [];
    this.coreTowers = [];
    this.ramVoxels = [];
    this.diskMonoliths = [];
    this.packets = [];
    this.packetCurves = [];
    this.portBeacons = [];
    this._coreCount = 0;
    this._diskCount = 0;
    this._tmpColor = new THREE.Color();
    this._tmpColor2 = new THREE.Color();
    this._pulseTime = 0;
    this._smoothedCpu = [];
    this._smoothedRam = 50;
    this._smoothedGpu = 25;
    this._smoothedDown = 1;
    this._smoothedUp = 1;
    this._smoothedRead = 0;
    this._smoothedWrite = 0;

    this._buildGroundAndSkyline();
    this._buildCpuPlinth();
    this._buildRamBank();
    this._buildGpuReactor();
    this._buildNetworkHighways();
  }

  _buildGroundAndSkyline() {
    const gridTex = createGridTexture({
      bg: '#070707',
      minorColor: 'rgba(255, 255, 255, 0.05)',
      majorColor: 'rgba(255, 255, 255, 0.14)',
    });
    const floorMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      roughness: 0.45,
      metalness: 0.6,
      emissive: '#0a0a0a',
      emissiveIntensity: 0.35,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    this.group.add(floor);

    // Subtle distant ambient skyline ring for depth
    const skylineMat = new THREE.MeshStandardMaterial({
      color: '#111111',
      roughness: 0.7,
      metalness: 0.5,
      emissive: '#0a0a0a',
      emissiveIntensity: 0.5,
    });
    const rimMat = new THREE.MeshBasicMaterial({
      color: '#525252',
      transparent: true,
      opacity: 0.42,
    });
    const count = 48;
    const dummy = new THREE.Object3D();
    const skyline = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), skylineMat, count);
    const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.04, 0.14, 1.04), rimMat, count);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.05;
      const radius = 32 + (i % 5) * 4.5;
      const w = 1.6 + (i % 3) * 0.9;
      const h = 2.5 + ((i * 19) % 11) * 1.1;
      dummy.position.set(Math.cos(angle) * radius, h / 2, Math.sin(angle) * radius);
      dummy.scale.set(w, h, w);
      dummy.rotation.y = (i % 4) * (Math.PI / 2);
      dummy.updateMatrix();
      skyline.setMatrixAt(i, dummy.matrix);

      dummy.position.y = h + 0.08;
      dummy.scale.set(w, 1, w);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(skyline, caps);

    // Glowing district rings
    const ringGeo = new THREE.RingGeometry(19.5, 19.72, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#00ff66',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.group.add(ring);
  }

  _buildCpuPlinth() {
    this.cpuGroup = new THREE.Group();
    this.group.add(this.cpuGroup);

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(11.4, 0.55, 9.2),
      new THREE.MeshStandardMaterial({
        color: '#141414',
        metalness: 0.75,
        roughness: 0.35,
        emissive: '#0d0d0d',
        emissiveIntensity: 0.5,
      })
    );
    plinth.position.set(0, 0.275, -1);
    this.cpuGroup.add(plinth);

    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(plinth.geometry),
      new THREE.LineBasicMaterial({ color: '#00ff66', transparent: true, opacity: 0.5 })
    );
    edge.position.copy(plinth.position);
    this.cpuGroup.add(edge);

    const label = createLabelSprite('CPU DISTRICT', '#00ff66');
    label.position.set(0, 0.7, -6.5);
    this.cpuGroup.add(label);

    this.cpuTowersContainer = new THREE.Group();
    this.cpuGroup.add(this.cpuTowersContainer);
  }

  _rebuildCpuTowers(coreCount) {
    this._coreCount = coreCount;
    for (const item of this.coreTowers) {
      this.cpuTowersContainer.remove(item.root);
      this.interactables = this.interactables.filter((m) => m !== item.body);
    }
    this.coreTowers = [];
    this._smoothedCpu = new Array(coreCount).fill(15);

    const cols = Math.ceil(Math.sqrt(coreCount * 1.35));
    const rows = Math.ceil(coreCount / cols);
    const spacingX = Math.min(2.1, 9.2 / Math.max(cols, 1));
    const spacingZ = Math.min(2.0, 6.8 / Math.max(rows, 1));
    const width = Math.min(1.25, spacingX * 0.68);
    const depth = Math.min(1.25, spacingZ * 0.68);

    const winTex = createWindowTexture('#ffffff');

    for (let i = 0; i < coreCount; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = (col - (cols - 1) / 2) * spacingX;
      const z = (row - (rows - 1) / 2) * spacingZ - 1;

      const root = new THREE.Group();
      root.position.set(x, 0.55, z);

      const bodyMat = new THREE.MeshStandardMaterial({
        color: '#171717',
        emissive: '#00ff66',
        emissiveMap: winTex,
        emissiveIntensity: 1.05,
        metalness: 0.65,
        roughness: 0.3,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(width, 1, depth), bodyMat);
      body.position.y = 0.5;
      body.userData = { type: 'cpu', index: i, label: `CPU Core ${i}` };
      root.add(body);

      const capMat = new THREE.MeshBasicMaterial({ color: '#00ff66' });
      const cap = new THREE.Mesh(new THREE.BoxGeometry(width * 1.06, 0.16, depth * 1.06), capMat);
      cap.position.y = 1.08;
      root.add(cap);

      const spireMat = new THREE.MeshBasicMaterial({
        color: '#f5f5f5',
        transparent: true,
        opacity: 0.85,
      });
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.9, 6), spireMat);
      spire.position.y = 1.5;
      root.add(spire);

      this.cpuTowersContainer.add(root);
      this.interactables.push(body);
      this.coreTowers.push({ root, body, bodyMat, cap, capMat, spire, spireMat, baseY: 0.55 });
    }
  }

  _buildRamBank() {
    this.ramGroup = new THREE.Group();
    this.ramGroup.position.set(-10.5, 0, 1.5);
    this.group.add(this.ramGroup);

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 0.45, 7.6),
      new THREE.MeshStandardMaterial({
        color: '#141414',
        metalness: 0.75,
        roughness: 0.35,
        emissive: '#0d0d0d',
        emissiveIntensity: 0.5,
      })
    );
    base.position.y = 0.225;
    base.userData = { type: 'ram', label: 'RAM Memory Bank' };
    this.ramGroup.add(base);
    this.interactables.push(base);

    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(base.geometry),
      new THREE.LineBasicMaterial({ color: '#e5e5e5', transparent: true, opacity: 0.45 })
    );
    edge.position.copy(base.position);
    this.ramGroup.add(edge);

    const label = createLabelSprite('RAM MATRIX', '#f5f5f5');
    label.position.set(0, 1.35, -5.2);
    this.ramGroup.add(label);

    // 4 x 4 x 5 = 80 voxel cells stacked vertically
    const geo = new THREE.BoxGeometry(0.86, 0.62, 1.05);
    const cols = 4;
    const rows = 5;
    const layers = 4;
    for (let y = 0; y < layers; y++) {
      for (let z = 0; z < rows; z++) {
        for (let x = 0; x < cols; x++) {
          const mat = new THREE.MeshStandardMaterial({
            color: '#171717',
            emissive: '#e5e5e5',
            emissiveIntensity: 0.08,
            metalness: 0.4,
            roughness: 0.3,
            transparent: true,
            opacity: 0.32,
          });
          const voxel = new THREE.Mesh(geo, mat);
          voxel.position.set(
            (x - (cols - 1) / 2) * 1.15,
            0.82 + y * 0.85,
            (z - (rows - 1) / 2) * 1.32
          );
          voxel.userData = { type: 'ram', label: 'RAM Memory Bank' };
          this.ramGroup.add(voxel);
          this.interactables.push(voxel);
          this.ramVoxels.push({ mesh: voxel, mat, threshold: this.ramVoxels.length / (cols * rows * layers) });
        }
      }
    }
  }

  _rebuildDiskMonoliths(disks) {
    this._diskCount = disks.length;
    for (const item of this.diskMonoliths) {
      this.group.remove(item.root);
      this.interactables = this.interactables.filter((m) => m !== item.outer);
    }
    this.diskMonoliths = [];

    const startZ = -((disks.length - 1) * 3.4) / 2 + 0.5;
    disks.forEach((disk, idx) => {
      const root = new THREE.Group();
      root.position.set(10.5, 0, startZ + idx * 3.4);

      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 0.45, 2.5),
        new THREE.MeshStandardMaterial({
          color: '#141414',
          metalness: 0.7,
          roughness: 0.35,
        })
      );
      pad.position.y = 0.225;
      root.add(pad);

      const maxH = 7.4;
      const outer = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, maxH, 1.75),
        new THREE.MeshStandardMaterial({
          color: '#171717',
          transparent: true,
          opacity: 0.38,
          metalness: 0.8,
          roughness: 0.2,
        })
      );
      outer.position.y = 0.45 + maxH / 2;
      outer.userData = { type: 'disk', index: idx, label: `Disk ${disk.device || idx}` };
      root.add(outer);
      this.interactables.push(outer);

      const wire = new THREE.LineSegments(
        new THREE.EdgesGeometry(outer.geometry),
        new THREE.LineBasicMaterial({ color: '#a3a3a3', transparent: true, opacity: 0.5 })
      );
      wire.position.copy(outer.position);
      root.add(wire);

      const fillMat = new THREE.MeshStandardMaterial({
        color: '#e5e5e5',
        emissive: '#e5e5e5',
        emissiveIntensity: 1.15,
        roughness: 0.25,
      });
      const fill = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1, 1.32), fillMat);
      fill.position.y = 0.95;
      root.add(fill);

      const ioRingMat = new THREE.MeshBasicMaterial({
        color: '#00ff66',
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });
      const ioRing = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.48, 32), ioRingMat);
      ioRing.rotation.x = -Math.PI / 2;
      ioRing.position.y = 0.5;
      root.add(ioRing);

      const label = createLabelSprite(disk.device || `DISK ${idx}`, '#e5e5e5');
      label.scale.set(2.8, 0.7, 1);
      label.position.set(0, maxH + 1.25, 0);
      root.add(label);

      this.group.add(root);
      this.diskMonoliths.push({ root, outer, fill, fillMat, ioRing, ioRingMat, maxH });
    });
  }

  _buildGpuReactor() {
    this.gpuGroup = new THREE.Group();
    this.gpuGroup.position.set(0, 0, 8.8);
    this.group.add(this.gpuGroup);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.6, 0.55, 8),
      new THREE.MeshStandardMaterial({
        color: '#141414',
        metalness: 0.8,
        roughness: 0.3,
        emissive: '#0c0c0c',
        emissiveIntensity: 0.55,
      })
    );
    base.position.y = 0.275;
    this.gpuGroup.add(base);

    this.gpuCoreMat = new THREE.MeshStandardMaterial({
      color: '#f5f5f5',
      emissive: '#f5f5f5',
      emissiveIntensity: 1.35,
      metalness: 0.3,
      roughness: 0.15,
    });
    this.gpuCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.35, 0), this.gpuCoreMat);
    this.gpuCore.position.y = 3.2;
    this.gpuCore.userData = { type: 'gpu', label: 'GPU Reactor Spire' };
    this.gpuGroup.add(this.gpuCore);
    this.interactables.push(this.gpuCore);

    this.gpuRingA = new THREE.Mesh(
      new THREE.TorusGeometry(2.15, 0.08, 12, 48),
      new THREE.MeshBasicMaterial({ color: '#e5e5e5', transparent: true, opacity: 0.85 })
    );
    this.gpuRingA.position.y = 3.2;
    this.gpuRingA.rotation.x = Math.PI / 2.6;
    this.gpuGroup.add(this.gpuRingA);

    this.gpuRingB = new THREE.Mesh(
      new THREE.TorusGeometry(2.55, 0.05, 12, 48),
      new THREE.MeshBasicMaterial({ color: '#00ff66', transparent: true, opacity: 0.65 })
    );
    this.gpuRingB.position.y = 3.2;
    this.gpuRingB.rotation.y = Math.PI / 3;
    this.gpuGroup.add(this.gpuRingB);

    const label = createLabelSprite('GPU REACTOR', '#f5f5f5');
    label.position.set(0, 0.8, 3.8);
    this.gpuGroup.add(label);
  }

  _buildNetworkHighways() {
    this.netGroup = new THREE.Group();
    this.group.add(this.netGroup);

    const anchors = [
      new THREE.Vector3(-18.5, 0.5, -9.5),
      new THREE.Vector3(-10.5, 0.5, 1.5),
      new THREE.Vector3(0, 0.5, 8.8),
      new THREE.Vector3(10.5, 0.5, 0.5),
      new THREE.Vector3(18.5, 0.5, -9.5),
      new THREE.Vector3(0, 0.5, -18.5),
    ];

    const hubTop = new THREE.Vector3(0, 4.8, -1);

    const pylonMat = new THREE.MeshStandardMaterial({
      color: '#171717',
      emissive: '#00ff66',
      emissiveIntensity: 0.55,
      metalness: 0.7,
      roughness: 0.25,
    });

    anchors.forEach((pos, idx) => {
      // Gateway pylons only on outer perimeter anchors
      if (idx === 0 || idx === 4 || idx === 5) {
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 3.4, 6), pylonMat);
        pylon.position.set(pos.x, 1.7, pos.z);
        pylon.userData = { type: 'network', label: 'Network Gateway' };
        this.netGroup.add(pylon);
        this.interactables.push(pylon);
        this.portBeacons.push(pylon);
      }

      const start = idx === 0 || idx === 4 || idx === 5 ? new THREE.Vector3(pos.x, 3.2, pos.z) : new THREE.Vector3(pos.x, 2.2, pos.z);
      const mid = start.clone().lerp(hubTop, 0.5);
      mid.y += idx === 0 || idx === 4 || idx === 5 ? 6.5 : 3.2;

      const curve = new THREE.QuadraticBezierCurve3(start, mid, hubTop);
      this.packetCurves.push({ curve, isWan: idx === 0 || idx === 4 || idx === 5 });

      const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(36));
      const lineMat = new THREE.LineBasicMaterial({
        color: idx === 0 || idx === 4 || idx === 5 ? '#00ff66' : '#a3a3a3',
        transparent: true,
        opacity: 0.3,
      });
      this.netGroup.add(new THREE.Line(lineGeo, lineMat));
    });

    // Packet orbs moving along fiber arcs
    const downGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const upGeo = new THREE.BoxGeometry(0.26, 0.26, 0.26);
    for (let i = 0; i < 42; i++) {
      const isDown = i % 2 === 0;
      const mat = new THREE.MeshBasicMaterial({
        color: isDown ? '#00ff66' : '#f5f5f5',
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(isDown ? downGeo : upGeo, mat);
      this.netGroup.add(mesh);
      this.packets.push({
        mesh,
        curveIdx: i % this.packetCurves.length,
        t: Math.random(),
        speed: 0.14 + Math.random() * 0.22,
        dir: isDown ? 1 : -1,
      });
    }
  }

  update(dt, telemetry, speedMult = 1) {
    this._pulseTime += dt * speedMult;
    const smooth = Math.min(1, dt * 6.5);

    const perCore = telemetry.cpu?.per_core || [20, 25, 30, 18];
    if (perCore.length !== this._coreCount) {
      this._rebuildCpuTowers(perCore.length);
    }

    const disks = telemetry.disks || [];
    if (disks.length !== this._diskCount) {
      this._rebuildDiskMonoliths(disks);
    }

    // Update CPU Core Towers
    for (let i = 0; i < this.coreTowers.length; i++) {
      const tower = this.coreTowers[i];
      const target = perCore[i] ?? 0;
      this._smoothedCpu[i] = lerp(this._smoothedCpu[i], target, smooth);
      const val = this._smoothedCpu[i];
      const h = 0.7 + (val / 100) * 8.2;

      tower.body.scale.y = h;
      tower.body.position.y = h / 2;
      tower.cap.position.y = h + 0.09;
      tower.spire.position.y = h + 0.56;
      tower.spire.scale.y = 0.5 + (val / 100) * 1.4;

      loadColor(val, this._tmpColor);
      tower.bodyMat.emissive.copy(this._tmpColor);
      tower.bodyMat.emissiveIntensity = 0.55 + (val / 100) * 1.05;
      tower.capMat.color.copy(this._tmpColor);
      tower.spireMat.color.copy(this._tmpColor);
    }

    // Update RAM Matrix
    this._smoothedRam = lerp(this._smoothedRam, telemetry.memory?.percent ?? 50, smooth);
    const ramRatio = this._smoothedRam / 100;
    const ramColor = loadColor(this._smoothedRam, this._tmpColor2);
    for (let i = 0; i < this.ramVoxels.length; i++) {
      const v = this.ramVoxels[i];
      const active = v.threshold <= ramRatio;
      const wave = 0.85 + 0.15 * Math.sin(this._pulseTime * 2.4 + i * 0.25);
      v.mat.emissive.copy(active ? ramColor : new THREE.Color('#1a1a1a'));
      v.mat.emissiveIntensity = active ? 1.15 * wave : 0.08;
      v.mat.opacity = active ? 0.92 : 0.2;
    }

    // Update Disk Monoliths
    this._smoothedRead = lerp(this._smoothedRead, telemetry.disk_io?.read_mbps ?? 0, smooth);
    this._smoothedWrite = lerp(this._smoothedWrite, telemetry.disk_io?.write_mbps ?? 0, smooth);
    const ioLevel = Math.min(1, (this._smoothedRead + this._smoothedWrite) / 150);

    for (let i = 0; i < this.diskMonoliths.length; i++) {
      const m = this.diskMonoliths[i];
      const pct = disks[i]?.percent ?? 0;
      const fillH = Math.max(0.25, (pct / 100) * (m.maxH - 0.35));
      m.fill.scale.y = fillH;
      m.fill.position.y = 0.55 + fillH / 2;
      loadColor(pct, this._tmpColor);
      m.fillMat.color.copy(this._tmpColor);
      m.fillMat.emissive.copy(this._tmpColor);
      m.fillMat.emissiveIntensity = 0.9 + ioLevel * 1.4;

      const ringPulse = 1 + ioLevel * 0.35 * (0.5 + 0.5 * Math.sin(this._pulseTime * (4 + ioLevel * 6) + i));
      m.ioRing.scale.set(ringPulse, ringPulse, 1);
      m.ioRingMat.opacity = 0.22 + ioLevel * 0.65;
    }

    // Update GPU Reactor
    const gpuAvail = !!telemetry.gpu?.available;
    const gpuUtil = gpuAvail ? telemetry.gpu.util_percent : 8;
    this._smoothedGpu = lerp(this._smoothedGpu, gpuUtil, smooth);
    const gRatio = this._smoothedGpu / 100;

    this.gpuCore.position.y = 3.15 + Math.sin(this._pulseTime * 2.2) * 0.22;
    this.gpuCore.rotation.y += dt * (0.4 + gRatio * 2.4) * speedMult;
    this.gpuCore.rotation.x += dt * (0.2 + gRatio * 1.0) * speedMult;
    this.gpuCore.scale.setScalar(gpuAvail ? 0.85 + gRatio * 0.5 : 0.6);
    this.gpuCoreMat.emissiveIntensity = gpuAvail ? 0.85 + gRatio * 1.8 : 0.22;
    this.gpuRingA.rotation.z += dt * (0.5 + gRatio * 2.8) * speedMult;
    this.gpuRingB.rotation.x += dt * (0.35 + gRatio * 2.1) * speedMult;

    // Update Network Packet Orbs
    this._smoothedDown = lerp(this._smoothedDown, telemetry.network?.down_mbps ?? 0, smooth);
    this._smoothedUp = lerp(this._smoothedUp, telemetry.network?.up_mbps ?? 0, smooth);
    const downBoost = 0.45 + Math.min(2.6, Math.log10(this._smoothedDown + 1) * 1.15);
    const upBoost = 0.45 + Math.min(2.6, Math.log10(this._smoothedUp + 1) * 1.15);

    for (const pkt of this.packets) {
      const rate = pkt.dir > 0 ? downBoost : upBoost;
      pkt.t += dt * pkt.speed * rate * pkt.dir * speedMult;
      if (pkt.t > 1) pkt.t -= 1;
      if (pkt.t < 0) pkt.t += 1;
      const curveObj = this.packetCurves[pkt.curveIdx];
      curveObj.curve.getPointAt(pkt.t, pkt.mesh.position);
      pkt.mesh.rotation.y += dt * 3;
      const scale = 0.75 + Math.min(0.85, (rate - 0.4) * 0.35);
      pkt.mesh.scale.setScalar(scale);
    }
  }
}

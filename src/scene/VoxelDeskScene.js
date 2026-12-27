import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CyberCityMode } from './CyberCityMode.js';
import { CircuitBoardMode } from './CircuitBoardMode.js';

export class VoxelDeskScene {
  constructor(canvas, { onInspect } = {}) {
    this.canvas = canvas;
    this.onInspect = onInspect;
    this.mode = 'city';
    this.autoRotate = true;
    this.speedMult = 1.0;
    this.telemetry = null;
    this._disposed = false;
    this._raf = 0;
    this._lastTime = performance.now();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#04070f');
    this.scene.fog = new THREE.FogExp2('#04070f', 0.0175);

    this.camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / window.innerHeight,
      0.1,
      220
    );
    this.camera.position.set(22, 18, 25);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI / 2.08;
    this.controls.minDistance = 9;
    this.controls.maxDistance = 64;
    this.controls.target.set(0, 2.2, 0.5);
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.45;

    this._buildLights();
    this._buildPostProcessing();

    this.cityMode = new CyberCityMode();
    this.circuitMode = new CircuitBoardMode();
    this.scene.add(this.cityMode.group);
    this.scene.add(this.circuitMode.group);
    this.circuitMode.group.visible = false;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-10, -10);
    this._hovered = null;

    this._bindEvents();
    this._loop(performance.now());
  }

  _buildLights() {
    this.scene.add(new THREE.AmbientLight('#1f3b5c', 0.85));

    const keyLight = new THREE.DirectionalLight('#7df9ff', 1.25);
    keyLight.position.set(18, 28, 16);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#c084fc', 0.75);
    rimLight.position.set(-22, 16, -18);
    this.scene.add(rimLight);

    const coreLight = new THREE.PointLight('#00f5d4', 18, 42, 1.4);
    coreLight.position.set(0, 7, -1);
    this.scene.add(coreLight);
  }

  _buildPostProcessing() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.45, 0.55);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  _bindEvents() {
    this._onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
    };
    window.addEventListener('resize', this._onResize);

    this._onPointerMove = (e) => {
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this._checkHover(e.clientX, e.clientY);
    };
    this.canvas.addEventListener('pointermove', this._onPointerMove);

    this._onClick = (e) => {
      if (this._hovered && this.onInspect) {
        this.onInspect({ ...this._hovered, x: e.clientX, y: e.clientY, pinned: true });
      }
    };
    this.canvas.addEventListener('click', this._onClick);

    this.controls.addEventListener('start', () => {
      if (this.autoRotate) {
        this.controls.autoRotate = false;
      }
    });
  }

  _activeMode() {
    return this.mode === 'city' ? this.cityMode : this.circuitMode;
  }

  _checkHover(clientX, clientY) {
    const targets = this._activeMode().interactables;
    if (!targets.length) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0 && hits[0].object.userData?.type) {
      this._hovered = hits[0].object.userData;
      this.canvas.style.cursor = 'pointer';
      if (this.onInspect) {
        this.onInspect({ ...this._hovered, x: clientX, y: clientY, pinned: false });
      }
    } else if (this._hovered) {
      this._hovered = null;
      this.canvas.style.cursor = 'grab';
      if (this.onInspect) {
        this.onInspect(null);
      }
    }
  }

  setMode(mode) {
    if (mode !== 'city' && mode !== 'circuit') return;
    this.mode = mode;
    this.cityMode.group.visible = mode === 'city';
    this.circuitMode.group.visible = mode === 'circuit';
    this._hovered = null;
    if (this.onInspect) this.onInspect(null);

    if (mode === 'city') {
      this.camera.position.set(22, 18, 25);
      this.controls.target.set(0, 2.2, 0.5);
    } else {
      this.camera.position.set(0, 35, 31);
      this.controls.target.set(0, 0, 0.5);
    }
    this.controls.update();
  }

  setBloom(strength) {
    this.bloomPass.strength = strength;
  }

  setSpeed(speed) {
    this.speedMult = speed;
  }

  setAutoRotate(enabled) {
    this.autoRotate = enabled;
    this.controls.autoRotate = enabled;
  }

  resetCamera() {
    this.setMode(this.mode);
  }

  setTelemetry(snapshot) {
    this.telemetry = snapshot;
  }

  _loop(now) {
    if (this._disposed) return;
    this._raf = requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTime) / 1000));
    this._lastTime = now;

    if (this.telemetry) {
      this._activeMode().update(dt, this.telemetry, this.speedMult);
    }

    this.controls.update();
    this.composer.render();
  }

  dispose() {
    this._disposed = true;
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('click', this._onClick);
    this.controls.dispose();
    this.renderer.dispose();
  }
}

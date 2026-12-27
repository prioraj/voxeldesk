import './style.css';
import { VoxelDeskScene } from './scene/VoxelDeskScene.js';
import { HudController } from './ui/hud.js';
import { createDemoTelemetryGenerator } from './telemetry/demoTelemetry.js';

const canvas = document.querySelector('#scene-canvas');
const hudRoot = document.querySelector('#hud-root');

const nextDemo = createDemoTelemetryGenerator(12);
let sourcePref = 'auto'; // 'auto' | 'live' | 'demo'
let ws = null;
let wsConnected = false;
let retryTimer = null;
let demoTimer = null;

const hud = new HudController(hudRoot, {
  onModeChange: (mode) => scene.setMode(mode),
  onResetCamera: () => scene.resetCamera(),
  onBloomChange: (val) => scene.setBloom(val),
  onSpeedChange: (val) => scene.setSpeed(val),
  onOrbitToggle: (enabled) => scene.setAutoRotate(enabled),
  onSourceChange: (src) => {
    sourcePref = src;
    if (src === 'demo') {
      disconnectWs();
      startDemo();
      hud.setConnectionState(false, 'Showing simulated telemetry.');
    } else {
      connectWs();
    }
  },
});

const scene = new VoxelDeskScene(canvas, {
  onInspect: (info) => hud.updateTooltip(info),
});

function applySnapshot(snapshot) {
  scene.setTelemetry(snapshot);
  hud.updateTelemetry(snapshot);
}

function startDemo() {
  if (demoTimer) return;
  applySnapshot(nextDemo());
  demoTimer = window.setInterval(() => {
    if (!wsConnected || sourcePref === 'demo') {
      applySnapshot(nextDemo());
    }
  }, 600);
}

function stopDemo() {
  if (demoTimer) {
    clearInterval(demoTimer);
    demoTimer = null;
  }
}

function disconnectWs() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (ws) {
    ws.onclose = null;
    ws.onerror = null;
    ws.onmessage = null;
    ws.close();
    ws = null;
  }
  wsConnected = false;
}

function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  // Use Vite proxy when served on 5173, or same origin when served by FastAPI
  if (location.port === '5173') {
    return `${proto}//${location.host}/ws/telemetry`;
  }
  return `${proto}//127.0.0.1:8765/ws/telemetry`;
}

function connectWs() {
  disconnectWs();
  if (sourcePref === 'demo') return;

  try {
    ws = new WebSocket(wsUrl());
  } catch {
    handleWsFallback();
    return;
  }

  ws.onopen = () => {
    wsConnected = true;
    stopDemo();
    hud.setConnectionState(true, 'Connected to local Python telemetry bridge.');
  };

  ws.onmessage = (evt) => {
    try {
      const payload = JSON.parse(evt.data);
      applySnapshot(payload);
    } catch {
      // Ignore malformed packets
    }
  };

  ws.onerror = () => {
    // Wait for onclose to handle retry
  };

  ws.onclose = () => {
    wsConnected = false;
    handleWsFallback();
  };
}

function handleWsFallback() {
  if (sourcePref === 'live') {
    hud.setConnectionState(false, 'Waiting for bridge on 127.0.0.1:8765 (run start.bat or uvicorn)...');
    retryTimer = window.setTimeout(connectWs, 3000);
  } else if (sourcePref === 'auto') {
    startDemo();
    hud.setConnectionState(false, 'Bridge offline — running Demo mode. Start server/main.py for live stats.');
    retryTimer = window.setTimeout(connectWs, 5000);
  }
}

// Start in Demo immediately so the 3D scene is alive on frame 1, then probe Live WS
startDemo();
connectWs();

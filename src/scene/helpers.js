import * as THREE from 'three';

const LOW_COLOR = new THREE.Color('#00ff66');
const MID_COLOR = new THREE.Color('#f59e0b');
const HIGH_COLOR = new THREE.Color('#ff2a6d');

export function loadColor(pct, target = new THREE.Color()) {
  const t = Math.min(1, Math.max(0, pct / 100));
  if (t < 0.55) {
    target.copy(LOW_COLOR).lerp(MID_COLOR, t / 0.55);
  } else {
    target.copy(MID_COLOR).lerp(HIGH_COLOR, (t - 0.55) / 0.45);
  }
  return target;
}

export function lerp(a, b, alpha) {
  return a + (b - a) * alpha;
}

export function createGridTexture({
  size = 512,
  bg = '#070707',
  minorColor = 'rgba(255, 255, 255, 0.05)',
  majorColor = 'rgba(255, 255, 255, 0.14)',
  minorStep = 32,
  majorStep = 128,
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.lineWidth = 1;
  ctx.strokeStyle = minorColor;
  ctx.beginPath();
  for (let i = 0; i <= size; i += minorStep) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
  }
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = majorColor;
  ctx.beginPath();
  for (let i = 0; i <= size; i += majorStep) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 4;
  return tex;
}

export function createWindowTexture(colorHex = '#ffffff') {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0d0d0d';
  ctx.fillRect(0, 0, 64, 128);

  for (let y = 6; y < 124; y += 10) {
    for (let x = 6; x < 58; x += 14) {
      if ((x * 7 + y * 13) % 5 === 0) continue;
      ctx.fillStyle = colorHex;
      ctx.globalAlpha = 0.72 + ((x + y) % 3) * 0.1;
      ctx.fillRect(x, y, 8, 4);
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

export function createLabelSprite(text, color = '#f5f5f5') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(10, 10, 10, 0.92)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = '600 22px "Segoe UI", ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.2, 1.05, 1);
  return sprite;
}

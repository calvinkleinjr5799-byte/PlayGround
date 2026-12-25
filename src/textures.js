import * as THREE from '../vendor/three.module.js';

export function makeCanvasTexture(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function hexToRgb(hex) {
  const n = typeof hex === 'number' ? hex : parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function shade(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

// ------------------------------------------------------------------ arena floor
export function makeArenaTexture() {
  return makeCanvasTexture(1024, 1024, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.save();
    g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#ffe9c4'; g.fillRect(0, 0, w, h);

    const n = 12, cell = w / n;
    const r = rng(7919);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const cx = x * cell + cell / 2, cy = y * cell + cell / 2;
        const odd = (x + y) % 2 === 0;
        g.fillStyle = odd ? '#ffdfae' : '#fff1d6';
        g.fillRect(x * cell, y * cell, cell, cell);
        // gentle sun-bleached variation
        g.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.06})`;
        g.fillRect(x * cell, y * cell, cell, cell);
        // tile bevel
        g.strokeStyle = 'rgba(205, 139, 96, 0.36)';
        g.lineWidth = 3;
        g.strokeRect(x * cell + 1.5, y * cell + 1.5, cell - 3, cell - 3);
        g.strokeStyle = 'rgba(255,255,255,0.52)';
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(x * cell + 5, y * cell + cell - 6); g.lineTo(x * cell + 5, y * cell + 5); g.lineTo(x * cell + cell - 6, y * cell + 5); g.stroke();
        // tiny centre diamond on alternating tiles
        if (odd) {
          g.save(); g.translate(cx, cy); g.rotate(Math.PI / 4);
          g.fillStyle = 'rgba(255, 178, 107, 0.46)'; g.fillRect(-9, -9, 18, 18);
          g.restore();
        }
      }
    }

    // big soft central medallion (under the player's feet)
    const cx = w / 2, cy = h / 2;
    g.fillStyle = 'rgba(39, 214, 196, 0.28)'; g.beginPath(); g.arc(cx, cy, 170, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(42, 22, 72, 0.32)'; g.lineWidth = 8; g.beginPath(); g.arc(cx, cy, 170, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255, 255, 255, 0.7)'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, 148, 0, Math.PI * 2); g.stroke();
    g.save(); g.translate(cx, cy);
    g.fillStyle = 'rgba(255, 93, 115, 0.75)';
    for (let i = 0; i < 8; i++) {
      g.rotate(Math.PI / 4);
      g.beginPath();
      for (let p = 0; p < 10; p++) {
        const a = (p / 10) * Math.PI * 2 - Math.PI / 2;
        const rad = p % 2 === 0 ? 74 : 36;
        g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      g.closePath(); g.fill();
    }
    g.restore();
    g.fillStyle = 'rgba(255, 210, 63, 0.95)'; g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(42, 22, 72, 0.5)'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.stroke();

    // radial sun-bleach wash near edge
    const grad = g.createRadialGradient(cx, cy, 300, cx, cy, 512);
    grad.addColorStop(0, 'rgba(255, 150, 110, 0)');
    grad.addColorStop(0.82, 'rgba(255, 140, 100, 0.08)');
    grad.addColorStop(1, 'rgba(163, 74, 103, 0.32)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.restore();
  });
}

export function makeGroundTexture() {
  return makeCanvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#5f4682'; g.fillRect(0, 0, w, h);
    const r = rng(1337);
    const cols = 4, rowH = 32;
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 5; col++) {
        const off = row % 2 ? cols * 16 : 0;
        const x = col * 64 + off, y = row * rowH;
        const tone = 0.04 + r() * 0.09;
        g.fillStyle = `rgba(${130 + r() * 30 | 0}, ${92 + r() * 24 | 0}, ${170 + r() * 30 | 0}, ${tone + 0.22})`;
        g.fillRect(x + 2, y + 2, 60, 28);
        g.strokeStyle = 'rgba(34, 18, 62, 0.38)'; g.lineWidth = 2;
        g.strokeRect(x + 2, y + 2, 60, 28);
        g.fillStyle = 'rgba(255, 255, 255, 0.035)'; g.fillRect(x + 4, y + 4, 56, 4);
      }
    }
    // scattered flecks
    for (let i = 0; i < 80; i++) {
      g.fillStyle = `rgba(255, 220, 190, ${0.04 + r() * 0.06})`;
      g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 2, 0, Math.PI * 2); g.fill();
    }
  });
}

// ------------------------------------------------------------------ buildings
export function makeFacadeTexture(base, accent, seed = 1, opts = {}) {
  return makeCanvasTexture(256, 384, (g, w, h) => {
    const r = rng(seed * 977 + 31);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const lg = g.createLinearGradient(0, 0, 0, h);
    lg.addColorStop(0, 'rgba(255,255,255,0.20)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0.02)');
    lg.addColorStop(1, 'rgba(34, 14, 64, 0.24)');
    g.fillStyle = lg; g.fillRect(0, 0, w, h);

    // subtle horizontal siding
    g.strokeStyle = 'rgba(40, 18, 70, 0.09)'; g.lineWidth = 2;
    for (let y = 20; y < h; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }

    // upper windows (3 rows × 3 columns)
    const rows = [30, 122, 214];
    const colsX = [26, 106, 186];
    const ww = 46, wh = 54;
    rows.forEach((y0, ri) => {
      colsX.forEach((x0, ci) => {
        const lit = r() > 0.22;
        g.fillStyle = rgba(accent, 0.95);
        roundRect(g, x0 - 6, y0 - 6, ww + 12, wh + 14, 5); g.fill();
        g.fillStyle = 'rgba(42, 22, 72, 0.35)';
        roundRect(g, x0 - 3, y0 - 2, ww + 6, wh + 7, 3); g.fill();
        const glass = g.createLinearGradient(x0, y0, x0 + ww, y0 + wh);
        if (lit) { glass.addColorStop(0, '#fff0ad'); glass.addColorStop(0.55, '#ffc86a'); glass.addColorStop(1, '#ff9e7a'); }
        else { glass.addColorStop(0, '#c6dcff'); glass.addColorStop(0.6, '#8fb6f2'); glass.addColorStop(1, '#6f8bdc'); }
        g.fillStyle = glass; roundRect(g, x0, y0, ww, wh, 3); g.fill();
        // reflections
        g.save(); g.beginPath(); roundRect(g, x0, y0, ww, wh, 3); g.clip();
        g.fillStyle = 'rgba(255,255,255,0.27)';
        g.beginPath(); g.moveTo(x0 - 8, y0 + 34); g.lineTo(x0 + 24, y0 - 8); g.lineTo(x0 + 38, y0 - 8); g.lineTo(x0 - 8, y0 + 52); g.fill();
        g.restore();
        // mullions
        g.strokeStyle = rgba(accent, 0.9); g.lineWidth = 4;
        g.beginPath(); g.moveTo(x0 + ww / 2, y0); g.lineTo(x0 + ww / 2, y0 + wh); g.moveTo(x0, y0 + wh * 0.48); g.lineTo(x0 + ww, y0 + wh * 0.48); g.stroke();
        // flower box
        if ((ri + ci) % 2 === 0) {
          g.fillStyle = shade(accent, -0.18); roundRect(g, x0 - 4, y0 + wh + 2, ww + 8, 9, 3); g.fill();
          for (let f = 0; f < 4; f++) {
            g.fillStyle = ['#ff79b8', '#ffe27a', '#ff6b6b'][(f + ri) % 3];
            g.beginPath(); g.arc(x0 + 4 + f * 12.5, y0 + wh + 2, 4.5, 0, Math.PI * 2); g.fill();
          }
        }
      });
    });

    // storefront band
    g.fillStyle = shade(base, -0.1); g.fillRect(0, 290, w, 94);
    g.fillStyle = rgba(accent, 0.98); g.fillRect(0, 284, w, 12);
    // door and shop windows
    const glass2 = g.createLinearGradient(0, 300, 0, 380);
    glass2.addColorStop(0, '#ffe9a0'); glass2.addColorStop(1, '#ffb26e');
    g.fillStyle = glass2;
    roundRect(g, 16, 306, 72, 70, 6); g.fill();
    roundRect(g, 168, 306, 72, 70, 6); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.beginPath(); g.moveTo(24, 374); g.lineTo(56, 308); g.lineTo(66, 308); g.lineTo(34, 374); g.fill();
    g.beginPath(); g.moveTo(176, 374); g.lineTo(208, 308); g.lineTo(218, 308); g.lineTo(186, 374); g.fill();
    g.fillStyle = shade('#4a2a68', -0.05); roundRect(g, 101, 306, 54, 78, 8); g.fill();
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(144, 346, 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = glass2; roundRect(g, 109, 313, 38, 30, 4); g.fill();
    // awning
    g.fillStyle = accent; g.fillRect(0, 272, w, 16);
    const stripes = 8, sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 ? '#fff4dd' : accent;
      g.beginPath(); g.moveTo(i * sw, 286); g.lineTo((i + 1) * sw, 286); g.lineTo((i + 1) * sw, 300); g.lineTo(i * sw, 300); g.fill();
      g.beginPath(); g.arc(i * sw + sw / 2, 300, sw / 2, 0, Math.PI); g.fill();
    }
    // ground-floor outline
    g.strokeStyle = 'rgba(42, 22, 72, 0.3)'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
  });
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function makeSignTexture(text, bg, fg, { w = 512, h = 160, border = '#2a1648', borderW = 10, icon = true, size = 84, sub = '' } = {}) {
  return makeCanvasTexture(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = border;
    roundRect(g, 0, 0, w, h, 28); g.fill();
    g.fillStyle = bg;
    roundRect(g, borderW, borderW, w - borderW * 2, h - borderW * 2, 20); g.fill();
    // highlight
    g.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(g, borderW + 8, borderW + 6, w - borderW * 2 - 16, (h - borderW * 2) * 0.34, 12); g.fill();

    let fontSize = size;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const maxW = w - (icon ? 132 : 60);
    do { g.font = `${fontSize}px "Titan One", "Arial Black", sans-serif`; fontSize -= 2; } while (g.measureText(text).width > maxW && fontSize > 20);
    const tx = icon ? w / 2 + 20 : w / 2;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(42, 22, 72, 0.55)'; g.lineWidth = 7;
    g.strokeText(text, tx, h / 2 + (sub ? -6 : 4));
    g.fillStyle = fg;
    g.fillText(text, tx, h / 2 + (sub ? -6 : 4));
    if (sub) {
      g.font = `900 ${Math.round(h * 0.15)}px Nunito, sans-serif`;
      g.fillStyle = fg; g.globalAlpha = 0.85;
      g.fillText(sub, tx, h * 0.76); g.globalAlpha = 1;
    }
    if (icon) {
      g.save();
      g.translate(72, h / 2);
      g.fillStyle = fg; g.strokeStyle = border; g.lineWidth = 5;
      drawStar(g, 0, 0, 5, 34, 15); g.fill(); g.stroke();
      g.restore();
    }
  });
}

function drawStar(g, cx, cy, spikes, outer, inner) {
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
}

// ------------------------------------------------------------------ FX textures
export function makeSunTexture() {
  return makeCanvasTexture(256, 256, (g, w, h) => {
    const grad = g.createRadialGradient(128, 128, 6, 128, 128, 126);
    grad.addColorStop(0, 'rgba(255, 250, 220, 1)');
    grad.addColorStop(0.26, 'rgba(255, 232, 164, 1)');
    grad.addColorStop(0.5, 'rgba(255, 190, 120, 0.72)');
    grad.addColorStop(0.78, 'rgba(255, 140, 110, 0.24)');
    grad.addColorStop(1, 'rgba(255, 120, 110, 0)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
}

export function makeMarkerTexture() {
  return makeCanvasTexture(160, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.save(); g.translate(80, 80);
    g.fillStyle = '#2a1648';
    g.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rad = i % 2 === 0 ? 74 : 57;
      g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    g.closePath(); g.fill();
    g.fillStyle = '#ffd23f'; g.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rad = i % 2 === 0 ? 65 : 49;
      g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    g.closePath(); g.fill();
    g.fillStyle = '#2a1648';
    g.font = '400 92px "Titan One", "Arial Black", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('!', 0, 6);
    g.restore();
  });
}

export function makeNameplateTexture(name, bg, fg = '#fff4dd') {
  return makeCanvasTexture(512, 112, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#2a1648'; roundRect(g, 4, 6, w - 8, h - 12, 44); g.fill();
    g.fillStyle = bg; roundRect(g, 13, 15, w - 26, h - 30, 36); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)'; roundRect(g, 22, 19, w - 44, 24, 20); g.fill();
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 52; const maxW = w - 70;
    do { g.font = `400 ${size}px "Titan One", "Arial Black", sans-serif`; size -= 2; } while (g.measureText(name).width > maxW && size > 20);
    g.lineWidth = 8; g.strokeStyle = 'rgba(42, 22, 72, 0.75)'; g.lineJoin = 'round';
    g.strokeText(name, w / 2, h / 2 + 4);
    g.fillText(name, w / 2, h / 2 + 4);
  });
}

export function makeSmileyTexture() {
  return makeCanvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#2a1648'; g.stroke();
    g.fillStyle = '#2a1648';
    g.beginPath(); g.ellipse(44, 52, 8, 12, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(84, 52, 8, 12, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 8; g.lineCap = 'round';
    g.beginPath(); g.arc(64, 66, 28, 0.18 * Math.PI, 0.82 * Math.PI); g.stroke();
  });
}

export function makeRadialGlowTexture(color = '255, 240, 170') {
  return makeCanvasTexture(128, 128, (g, w, h) => {
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, `rgba(${color}, 1)`);
    grad.addColorStop(0.35, `rgba(${color}, .55)`);
    grad.addColorStop(1, `rgba(${color}, 0)`);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
}

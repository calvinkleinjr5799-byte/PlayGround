import * as THREE from '../vendor/three.module.js';
import { makeMarkerTexture, makeNameplateTexture } from './textures.js';

const lam = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
const basic = (color, opts = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opts });

function part(parent, geometry, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz);
  parent.add(m); return m;
}

// ------------------------------------------------------------------ smoothie pickups
const SMOOTHIE_COLORS = [0xff5fa5, 0xffd23f, 0x2fd6c4];

export function buildSmoothieMesh(index) {
  const g = new THREE.Group();
  const color = SMOOTHIE_COLORS[index % SMOOTHIE_COLORS.length];
  const cream = lam(0xfff4e2), dark = basic(0x2a1648);
  const smoothie = lam(color), accent = lam(index % 3 === 1 ? 0xff5fa5 : 0x27d6c4);
  const hs = 1.05;

  // halo glow ring just above the tiles
  const haloMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.78, 30), haloMat);
  halo.rotation.x = -Math.PI / 2; halo.position.y = 0.035; g.add(halo);
  const halo2 = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 24), haloMat.clone());
  halo2.material.opacity = 0.35; halo2.rotation.x = -Math.PI / 2; halo2.position.y = 0.04; g.add(halo2);

  // cup
  part(g, new THREE.CylinderGeometry(0.34, 0.23, 0.72, 12), cream, 0, 0.55, 0);
  part(g, new THREE.CylinderGeometry(0.315, 0.265, 0.3, 12), smoothie, 0, 0.5, 0);
  // little heart logo on the front of the cup
  part(g, new THREE.SphereGeometry(0.085, 8, 6), cream, -0.045, 0.66, 0.305, 1, 1, 0.4, 0, 0, 0.5);
  part(g, new THREE.SphereGeometry(0.085, 8, 6), cream, 0.045, 0.66, 0.305, 1, 1, 0.4, 0, 0, -0.5);
  // domed lid + whipped cream
  part(g, new THREE.SphereGeometry(0.335, 12, 8), smoothie, 0, 0.92, 0, 1, 0.6, 1);
  part(g, new THREE.TorusGeometry(0.34, 0.045, 6, 14), cream, 0, 0.915, 0, 1, 1, 1, Math.PI / 2, 0, 0);
  part(g, new THREE.SphereGeometry(0.15, 8, 6), cream, -0.05, 1.12, 0.02, 1, 0.75, 1);
  part(g, new THREE.SphereGeometry(0.11, 8, 6), cream, 0.09, 1.17, -0.02, 1, 0.8, 1);
  // straw
  const straw = part(g, new THREE.CylinderGeometry(0.052, 0.052, 0.95, 8), accent, 0.16, 1.52, -0.03, 1, 1, 1, 0, 0, -0.24);
  part(g, new THREE.CylinderGeometry(0.056, 0.056, 0.1, 8), cream, 0.2, 1.57, -0.03, 1, 1, 1, 0, 0, -0.24);
  // fruit slice on the rim
  part(g, new THREE.CylinderGeometry(0.17, 0.17, 0.06, 12), basic(0xffb347), -0.3, 1.02, 0.08, 1, 1, 1, 0.3, 0, 0.55);
  part(g, new THREE.CylinderGeometry(0.11, 0.11, 0.075, 12), basic(0xffe27a), -0.3, 1.02, 0.08, 1, 1, 1, 0.3, 0, 0.55);
  // tiny umbrella pick
  part(g, new THREE.CylinderGeometry(0.018, 0.018, 0.46, 5), dark, 0.02, 1.32, 0.18, 1, 1, 1, 0, 0, 0.1);
  part(g, new THREE.ConeGeometry(0.2, 0.12, 8), basic(0xff5fa5), 0.04, 1.52, 0.18, 1, 1, 1, 0, 0, 0.1);

  g.scale.setScalar(hs);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  g.userData.halo = halo; g.userData.halo2 = halo2; g.userData.color = color;
  return g;
}

export function styleSmoothieMesh(mesh, index) {
  // pool slots reuse a single color for predictable visuals; each slot is built once
  mesh.scale.setScalar(1.05);
}

// ------------------------------------------------------------------ giant attack telegraphs
const ringGeo = new THREE.PlaneGeometry(2, 2);

const ringVertex = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const ringFragment = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform float uProgress;
  uniform float uTime;
  uniform float uPulse;
  uniform float uAlpha;
  uniform vec3 uColor;
  uniform vec3 uColor2;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);
    float prog = clamp(uProgress, 0.0, 1.0);

    // outer dashed ring, slowly marching
    float outerS = smoothstep(0.865, 0.89, r) * (1.0 - smoothstep(0.965, 0.995, r));
    float seg = fract((ang / 6.28318) * 9.0 + uTime * 0.62);
    float dash = smoothstep(0.36, 0.46, seg) * (1.0 - smoothstep(0.84, 0.94, seg));

    // growing fill that reaches the rim right as the giant lands
    float fillR = mix(0.11, 1.0, prog);
    float inside = 1.0 - smoothstep(fillR - 0.03, fillR + 0.004, r);
    float edge = smoothstep(fillR - 0.105, fillR - 0.03, r) * (1.0 - smoothstep(fillR - 0.025, fillR + 0.012, r));

    float stripes = step(0.5, fract((p.x + p.y) * 5.0 - uTime * 1.05));
    float rings = smoothstep(0.035, 0.0, abs(fract(r * 5.0 - uTime * 0.55) - 0.5) - 0.02);

    vec3 col = mix(uColor2, uColor, 0.38 + 0.42 * stripes);
    col = mix(col, vec3(1.0, 0.97, 0.86), edge * 0.55 + rings * 0.14 * inside);

    float alpha = 0.0;
    alpha += outerS * dash * 0.95;
    alpha += inside * (0.24 + 0.12 * stripes + 0.1 * rings);
    alpha += edge * 0.92;
    float c1 = 1.0 - smoothstep(0.04, 0.062, r);
    float c2 = smoothstep(0.11, 0.13, r) * (1.0 - smoothstep(0.152, 0.176, r));
    alpha += (c1 + c2) * 0.85;

    float flash = 0.86 + 0.14 * sin(uTime * 21.0) * uPulse;
    col = mix(col, vec3(1.0, 0.98, 0.88), outerS * dash * 0.3 + uPulse * prog * 0.18);
    gl_FragColor = vec4(col * flash, alpha * uAlpha);
    #include <colorspace_fragment>
  }`;

let markerTexture = null;
const plateTextures = new Map();

export function createTelegraph(variant) {
  if (!markerTexture) markerTexture = makeMarkerTexture();
  if (!plateTextures.has(variant.key)) plateTextures.set(variant.key, makeNameplateTexture(variant.name, variant.uiColor));

  const uniforms = {
    uProgress: { value: 0 }, uTime: { value: 0 }, uPulse: { value: 0.35 }, uAlpha: { value: 0 },
    uColor: { value: new THREE.Color(variant.marker) }, uColor2: { value: new THREE.Color(0xffe27a) },
  };
  const ringMat = new THREE.ShaderMaterial({
    uniforms, vertexShader: ringVertex, fragmentShader: ringFragment,
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.scale.setScalar(variant.radius);
  ring.renderOrder = 2;

  const markerMat = new THREE.SpriteMaterial({ map: markerTexture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const marker = new THREE.Sprite(markerMat);
  marker.scale.set(1.55, 1.55, 1);
  marker.renderOrder = 30;

  const plateMat = new THREE.SpriteMaterial({ map: plateTextures.get(variant.key), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const plate = new THREE.Sprite(plateMat);
  plate.scale.set(4.7, 1.03, 1);
  plate.renderOrder = 29;

  return { ring, marker, plate, uniforms, ringMat, markerMat, plateMat };
}

export function disposeTelegraph(t, scene) {
  scene.remove(t.ring); scene.remove(t.marker); scene.remove(t.plate);
  t.ringMat.dispose(); t.markerMat.dispose(); t.plateMat.dispose();
  // textures are cached and shared between attacks, so they stay alive
}

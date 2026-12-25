import * as THREE from '../vendor/three.module.js';
import {
  makeArenaTexture, makeGroundTexture, makeFacadeTexture, makeSignTexture, makeSunTexture, rng, shade,
} from './textures.js';

const lam = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
const basic = (color, opts = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opts });

function addBox(parent, w, h, d, material, x = 0, y = 0, z = 0, cast = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z); m.castShadow = cast;
  parent.add(m); return m;
}

// ------------------------------------------------------------------ sky
function buildSky(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(165, 32, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x3648d6) },
        midColor: { value: new THREE.Color(0xff7c9c) },
        lowColor: { value: new THREE.Color(0xffc07a) },
      },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vDir;
        uniform vec3 topColor; uniform vec3 midColor; uniform vec3 lowColor;
        void main() {
          float h = normalize(vDir).y;
          vec3 c = mix(midColor, topColor, smoothstep(0.03, 0.62, h));
          c = mix(lowColor, c, smoothstep(-0.12, 0.12, h));
          float glow = exp(-pow((h - 0.02) * 5.5, 2.0));
          c += vec3(1.0, 0.45, 0.25) * glow * 0.14;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  sky.frustumCulled = false;
  scene.add(sky);

  const sunMat = new THREE.SpriteMaterial({ map: makeSunTexture(), transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.NormalBlending });
  const sun = new THREE.Sprite(sunMat);
  sun.position.set(-26, 22, -104);
  sun.scale.set(46, 46, 1);
  scene.add(sun);
}

// ------------------------------------------------------------------ buildings
const PALETTES = [
  { base: '#ff8a73', accent: '#ffe3b9', roof: '#a63d5c', sign: '#ffd23f' },
  { base: '#ffd06b', accent: '#fff1cf', roof: '#b06142', sign: '#ff6f91' },
  { base: '#7ed9c8', accent: '#fff2d8', roof: '#2c8089', sign: '#ffd23f' },
  { base: '#b69dff', accent: '#ffe8c6', roof: '#56379d', sign: '#ffe27a' },
  { base: '#ff9ec4', accent: '#fff1d5', roof: '#a3366f', sign: '#fff4dd' },
  { base: '#82baff', accent: '#fff0cc', roof: '#385aab', sign: '#ffe27a' },
  { base: '#f7a95e', accent: '#fff2d5', roof: '#9b4a33', sign: '#fff4dd' },
  { base: '#93e0a9', accent: '#fff2d5', roof: '#397e62', sign: '#ff6f91' },
];

function makeBuilding({ w, h, d, palette, seed = 1, roofStyle = 'flat', sign = null, signSize = 1, billboard = null }) {
  const group = new THREE.Group();
  const tex = makeFacadeTexture(palette.base, palette.accent, seed, { h });
  const facade = new THREE.MeshLambertMaterial({ map: tex });
  const body = addBox(group, w, h, d, facade, 0, h / 2, 0);
  body.castShadow = false;

  const roofMat = lam(palette.roof);
  addBox(group, w + 0.55, 0.5, d + 0.55, roofMat, 0, h + 0.22, 0);
  if (roofStyle === 'gable') {
    const r = (w / 2) * Math.SQRT2 * 1.04;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, 2.4, 4), lam(shade(palette.roof, -0.05)));
    cone.rotation.y = Math.PI / 4; cone.scale.z = d / w; cone.position.y = h + 1.65;
    group.add(cone);
  } else if (roofStyle === 'dome') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam(shade(palette.roof, 0.09)));
    dome.scale.set(w * 0.28, 1.0, d * 0.3); dome.position.set(0, h + 0.45, 0);
    group.add(dome);
    addBox(group, w * 0.6, 0.25, d * 0.64, roofMat, 0, h + 0.45, 0);
  } else {
    // flat roof clutter: AC unit + water tank / vent
    addBox(group, 1.1, 0.65, 0.9, lam(shade(palette.base, -0.18)), w * 0.24, h + 0.8, -d * 0.15);
    if (seed % 2 === 0) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.15, 8), lam('#5a3f76'));
      tank.position.set(-w * 0.24, h + 1.0, -d * 0.1); group.add(tank);
      const lid = new THREE.Mesh(new THREE.ConeGeometry(0.64, 0.42, 8), lam('#3b255d'));
      lid.position.set(-w * 0.24, h + 1.78, -d * 0.1); group.add(lid);
    } else {
      addBox(group, 0.8, 0.9, 0.8, lam(palette.roof), -w * 0.24, h + 0.9, -d * 0.08);
    }
  }

  if (sign) {
    const sw = Math.min(w * 0.8, 6.3);
    const tex = makeSignTexture(sign.text, sign.bg, sign.fg, { w: 512, h: 160, size: 84, borderW: 10, icon: sign.icon !== false });
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(sw * signSize, sw * signSize * 160 / 512), mat);
    plane.position.set(0, h * 0.84, d / 2 + 0.12);
    group.add(plane);
  }

  if (billboard) {
    const bw = billboard.w || w * 0.9, bh = bw * 160 / 512;
    const tex = makeSignTexture(billboard.text, billboard.bg, billboard.fg, { w: 640, h: 200, size: 102, borderW: 14, icon: true, sub: billboard.sub || '' });
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), mat);
    const baseY = roofStyle === 'flat' ? h + 0.45 : h + 2.9;
    plane.position.set(0, baseY + bh * 0.5 + 1.25, d * 0.12);
    group.add(plane);
    const poleMat = lam('#3a225c');
    [-bw * 0.3, bw * 0.3].forEach((x) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, bh + 2.0, 6), poleMat);
      pole.position.set(x, baseY + (bh + 2.0) / 2, d * 0.12 - 0.09);
      group.add(pole);
    });
    const back = addBox(group, bw * 0.96, bh * 0.88, 0.1, lam('#3a225c'), 0, baseY + bh * 0.5 + 1.25, d * 0.12 - 0.08);
    back.renderOrder = 0;
  }
  return group;
}

function buildCity(scene) {
  // hero building straight back with rooftop billboard
  const heroPalette = { base: '#ff836d', accent: '#ffe4b9', roof: '#a53a60' };
  const hero = makeBuilding({
    w: 12.2, h: 14.2, d: 6.4, palette: heroPalette, seed: 3, roofStyle: 'flat',
    sign: { text: 'MALL OF SNACKS', bg: '#27d6c4', fg: '#2a1648', icon: true },
    billboard: { text: 'SIT HAPPENS!', bg: '#ffd23f', fg: '#2a1648', w: 12.4, sub: 'A TINY RUNNER VS. GIANT PROBLEMS' },
  });
  hero.position.set(0, 0, -29.8);
  scene.add(hero);
  // flanking step-towers to frame the hero
  [[-11.5, -28.2, 9.0, 11.4, 3], [11.5, -28.2, 9.0, 11.4, 4]].forEach(([x, z, w, h, idx], i) => {
    const b = makeBuilding({ w, h, d: 6.4, palette: PALETTES[idx], seed: 20 + i, roofStyle: 'gable' });
    b.position.set(x, 0, z);
    b.lookAt(0, 0, 0);
    scene.add(b);
  });

  const defs = [
    { a: 146, R: 29.6, w: 8.2, h: 9.2, d: 6.0, p: 4, roof: 'dome', billboard: { text: 'NAPS 4 LESS', bg: '#6d4cf2', fg: '#fff4dd', w: 7.0 } },
    { a: 166, R: 28.2, w: 7.6, h: 11.8, d: 5.8, p: 2, roof: 'gable' },
    { a: 186, R: 29.4, w: 8.4, h: 8.6, d: 6.2, p: 0, roof: 'flat', sign: { text: 'BIG BITE', bg: '#ffd23f', fg: '#2a1648' } },
    { a: 207, R: 28.6, w: 7.8, h: 12.4, d: 5.8, p: 3, roof: 'gable' },
    { a: 227, R: 29.8, w: 8.6, h: 9.8, d: 6.2, p: 1, roof: 'dome', billboard: { text: 'SMOOTHIE BAR', bg: '#27d6c4', fg: '#2a1648', w: 7.2 } },
    { a: 247, R: 28.5, w: 8.0, h: 11.0, d: 6.0, p: 6, roof: 'gable', sign: { text: 'TINY DINER', bg: '#ffd23f', fg: '#2a1648' } },
    { a: 293, R: 28.4, w: 8.2, h: 12.2, d: 6.0, p: 5, roof: 'gable', sign: { text: 'MEGA GYM', bg: '#ff5d73', fg: '#fff4dd' } },
    { a: 313, R: 29.8, w: 8.6, h: 9.0, d: 6.2, p: 7, roof: 'dome', billboard: { text: 'PLOP MART', bg: '#ffd23f', fg: '#2a1648', w: 7.2 } },
    { a: 334, R: 28.2, w: 7.8, h: 12.0, d: 5.8, p: 2, roof: 'gable' },
    { a: 353, R: 29.5, w: 8.4, h: 9.0, d: 6.0, p: 1, roof: 'flat', sign: { text: 'NAPS 4 LESS', bg: '#6d4cf2', fg: '#fff4dd' } },
    { a: 374, R: 28.6, w: 7.8, h: 11.4, d: 5.8, p: 4, roof: 'gable' },
    { a: 392, R: 29.8, w: 8.4, h: 10.2, d: 6.0, p: 3, roof: 'flat', billboard: { text: 'MEGA GYM', bg: '#ff5d73', fg: '#fff4dd', w: 7.0 } },
  ];
  defs.forEach((def, i) => {
    const pal = PALETTES[def.p];
    const b = makeBuilding({
      w: def.w, h: def.h, d: def.d, palette: pal, seed: 40 + i, roofStyle: def.roof,
      sign: def.sign || null, billboard: def.billboard || null,
    });
    const a = THREE.MathUtils.degToRad(def.a);
    b.position.set(Math.cos(a) * def.R, 0, Math.sin(a) * def.R);
    b.lookAt(0, 4, 0);
    scene.add(b);
  });
}

// ------------------------------------------------------------------ props
function addTree(scene, x, z, s, color, seed) {
  const g = new THREE.Group();
  const trunkMat = lam('#6a4160');
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.4, 2.6, 7), trunkMat);
  trunk.position.y = 1.3; trunk.castShadow = true; g.add(trunk);
  const planter = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.55, 10), lam('#3d286a'));
  planter.position.y = 0.27; g.add(planter);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.1, 6, 14).rotateX(Math.PI / 2), lam('#ffd23f'));
  rim.position.y = 0.56; g.add(rim);
  const leafMat = lam(color);
  const leafMat2 = lam(shade(color, -0.1));
  const blobs = [
    [0, 3.7, 0, 1.55, 1.35, 1.5, leafMat],
    [-1.05, 3.2, 0.25, 1.0, 0.9, 1.0, leafMat2],
    [0.95, 3.25, -0.25, 1.05, 0.92, 1.0, leafMat2],
    [0.15, 4.55, 0.1, 0.95, 0.9, 0.95, leafMat],
    [-0.3, 3.05, 0.95, 0.8, 0.75, 0.8, leafMat],
  ];
  blobs.forEach(([bx, by, bz, sx, sy, sz, mat]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mat);
    m.position.set(bx, by, bz); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m);
  });
  // little fruit dots
  const r = rng(seed * 131 + 7);
  for (let i = 0; i < 4; i++) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.17, 6, 5), basic(i % 2 ? '#fff1a8' : '#ff6f91'));
    const a = r() * Math.PI * 2, el = 2.8 + r() * 1.6;
    dot.position.set(Math.cos(a) * 1.55, el, Math.sin(a) * 1.55);
    g.add(dot);
  }
  g.position.set(x, 0, z); g.scale.setScalar(s);
  g.rotation.y = r() * 6;
  scene.add(g);
}

function addBench(scene, angle, radius) {
  const g = new THREE.Group();
  const wood = lam('#ffb26b'), woodDark = lam('#e07a4f'), metal = lam('#3a225c');
  addBox(g, 3.0, 0.18, 0.85, wood, 0, 0.78, 0);
  addBox(g, 3.0, 0.75, 0.16, wood, 0, 1.25, -0.4);
  addBox(g, 3.1, 0.12, 0.12, woodDark, 0, 0.95, 0.36);
  [-1.25, 1.25].forEach((x) => {
    addBox(g, 0.16, 0.78, 0.75, metal, x, 0.39, 0);
    addBox(g, 0.16, 0.9, 0.16, metal, x, 1.2, -0.42);
  });
  const a = THREE.MathUtils.degToRad(angle);
  g.position.set(Math.cos(a) * radius, 0, Math.sin(a) * radius);
  g.lookAt(0, 0.8, 0);
  scene.add(g);
}

function addStringLights(scene) {
  const poleMat = lam('#3a225c');
  const gold = basic('#ffe27a');
  const R = 18.8, H = 6.3;
  const angles = [];
  for (let a = 120; a <= 420; a += 30) angles.push(THREE.MathUtils.degToRad(a));
  const points = angles.map((a) => new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R));
  points.forEach((pt) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, H, 7), poleMat);
    pole.position.set(pt.x, H / 2, pt.z); pole.castShadow = true; scene.add(pole);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.44, 0.5, 9), poleMat);
    base.position.set(pt.x, 0.25, pt.z); scene.add(base);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.24, 9, 7), gold);
    knob.position.set(pt.x, H + 0.16, pt.z); scene.add(knob);
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.36, 8), gold);
    top.position.set(pt.x, H + 0.48, pt.z); scene.add(top);
  });

  const wireMat = lam('#2a1648');
  const bulbGeo = new THREE.SphereGeometry(0.145, 8, 6);
  const bulbMat = basic('#ffffff');
  const bulbCount = (points.length - 1) * 7;
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbCount);
  bulbs.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const colors = ['#ffe27a', '#ff8fb8', '#66f0dc', '#ffb347', '#bda8ff'].map((c) => new THREE.Color(c));
  let bi = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i].clone().setY(H - 0.05), p2 = points[i + 1].clone().setY(H - 0.05);
    const mid = p0.clone().add(p2).multiplyScalar(0.5); mid.y -= 0.95;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.035, 4, false), wireMat);
    scene.add(wire);
    for (let k = 0; k < 7; k++) {
      const t = 0.1 + (k / 6) * 0.8;
      const p = curve.getPoint(t);
      dummy.position.set(p.x, p.y - 0.2, p.z);
      dummy.scale.setScalar(0.85 + (k % 2) * 0.25);
      dummy.updateMatrix();
      bulbs.setMatrixAt(bi, dummy.matrix);
      bulbs.setColorAt(bi, colors[(i + k) % colors.length]);
      bi++;
    }
  }
  bulbs.instanceMatrix.needsUpdate = true;
  if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  scene.add(bulbs);
}

function addSmoothieTruck(scene) {
  const g = new THREE.Group();
  const pink = lam('#ff6fb5'), cream = lam('#fff2d6'), teal = lam('#27d6c4'), ink = lam('#2a1648'), yellow = lam('#ffd23f');
  // main van body (front = +Z after lookAt)
  addBox(g, 2.9, 2.5, 5.4, pink, 0, 2.25, 0, true);
  addBox(g, 2.95, 0.35, 5.45, cream, 0, 3.55, 0);
  addBox(g, 2.96, 0.32, 5.45, teal, 0, 0.88, 0);
  addBox(g, 2.4, 0.8, 1.15, pink, 0, 3.3, 1.75);
  // windshield
  const glass = basic('#bfe6ff');
  addBox(g, 1.9, 0.78, 0.08, glass, 0, 3.05, 2.7);
  addBox(g, 0.08, 0.9, 1.8, glass, 1.46, 3.02, 1.5);
  addBox(g, 0.08, 0.9, 1.8, glass, -1.46, 3.02, 1.5);
  // serving window on the arena-facing side (left, -X, rotated toward center)
  addBox(g, 0.09, 1.1, 2.7, basic('#ffe6a8'), -1.47, 2.65, -0.55);
  addBox(g, 0.1, 0.2, 2.9, yellow, -1.5, 3.28, -0.55);
  for (let i = 0; i < 6; i++) addBox(g, 0.12, 0.22, 0.26, i % 2 ? cream : teal, -1.54, 3.12, -1.72 + i * 0.48);
  // wheels
  const tire = lam('#241536'), hub = lam('#ffe7b0');
  [[-1.42, 1.7], [1.42, 1.7], [-1.42, -1.75], [1.42, -1.75]].forEach(([x, z]) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.36, 14), tire);
    wheel.rotation.z = Math.PI / 2; wheel.position.set(x, 0.62, z); g.add(wheel);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.39, 10), hub);
    cap.rotation.z = Math.PI / 2; cap.position.set(x, 0.62, z); g.add(cap);
  });
  // roof cup — giant smoothie
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.5, 1.5, 12), cream);
  cup.position.set(-0.35, 4.65, 0.4); g.add(cup);
  const drink = new THREE.Mesh(new THREE.SphereGeometry(0.73, 12, 8), lam('#ff7ab8'));
  drink.position.set(-0.35, 5.35, 0.4); drink.scale.y = 0.55; g.add(drink);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2), basic('#ffe0ef', { transparent: true, opacity: 0.75 }));
  dome.position.set(-0.35, 5.72, 0.4); g.add(dome);
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.3, 8), teal);
  straw.position.set(0.1, 6.15, 0.4); straw.rotation.z = -0.3; g.add(straw);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.63, 0.33, 0.55, 12), pink);
  band.position.set(-0.35, 4.62, 0.4); g.add(band);
  // roof sign
  const signTex = makeSignTexture('SMOOTHIE BAR', '#ffd23f', '#2a1648', { w: 512, h: 160, size: 84, icon: true });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.18), new THREE.MeshBasicMaterial({ map: signTex, transparent: true, toneMapped: false }));
  sign.position.set(0, 4.55, 2.76); g.add(sign);
  const a = THREE.MathUtils.degToRad(322);
  g.position.set(Math.cos(a) * 23.4, 0, Math.sin(a) * 23.4);
  g.lookAt(0, 2.5, 0);
  scene.add(g);
}

function addClouds(scene) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffd8e4, emissive: 0xff829b, emissiveIntensity: 0.22, transparent: true, opacity: 0.92, flatShading: true, fog: false });
  const geo = new THREE.SphereGeometry(1, 9, 6);
  const r = rng(90210);
  const defs = [
    [-46, 30, -68, 7.0], [-18, 37, -82, 6.0], [18, 32, -78, 7.5], [44, 38, -62, 6.0],
    [-58, 21, -42, 5.0], [58, 23, -46, 5.2], [0, 24, -92, 8.5],
  ];
  defs.forEach(([x, y, z, s]) => {
    const c = new THREE.Group();
    const blobs = [[0, 0, 0, 1.0, 0.44, 0.6], [-0.8, -0.04, 0.05, 0.62, 0.35, 0.5], [0.82, -0.06, 0, 0.7, 0.34, 0.5], [-0.25, 0.26, -0.05, 0.52, 0.4, 0.46], [0.35, 0.2, -0.02, 0.48, 0.36, 0.42]];
    blobs.forEach(([bx, by, bz, sx, sy, sz]) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(bx + (r() - 0.5) * 0.2, by, bz); m.scale.set(sx * s, sy * s, sz * s); c.add(m);
    });
    c.position.set(x, y, z); c.rotation.y = (r() - 0.5) * 0.8;
    scene.add(c);
  });
}

// ------------------------------------------------------------------ main world builder
export function buildWorld(scene, renderer) {
  scene.fog = new THREE.Fog(0xf08b8c, 48, 142);
  scene.background = new THREE.Color(0xf08b8c);

  buildSky(scene);

  // lights
  const hemi = new THREE.HemisphereLight(0xffe4d0, 0x4b3b8f, 1.45);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0xffd8d0, 0.28);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff0d4, 2.75);
  sun.position.set(16, 34, 15);
  sun.castShadow = true;
  const isSmall = Math.min(window.innerWidth, window.innerHeight) < 700;
  const shadowSize = isSmall ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -25; sun.shadow.camera.right = 25;
  sun.shadow.camera.top = 25; sun.shadow.camera.bottom = -25;
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 2.2;
  scene.add(sun);
  scene.add(sun.target);

  // cool rim light from behind for silhouette pop
  const rim = new THREE.DirectionalLight(0xff8fb5, 0.55);
  rim.position.set(-14, 12, -18);
  scene.add(rim);

  // ground
  const groundTex = makeGroundTexture();
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(22, 22);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), new THREE.MeshLambertMaterial({ map: groundTex }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06; ground.receiveShadow = true;
  scene.add(ground);

  // arena floor
  const arenaTex = makeArenaTexture();
  arenaTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const arena = new THREE.Mesh(new THREE.CircleGeometry(16.5, 96), new THREE.MeshLambertMaterial({ map: arenaTex }));
  arena.rotation.x = -Math.PI / 2; arena.position.y = 0.02; arena.receiveShadow = true;
  scene.add(arena);

  // border bands
  const band = (rIn, rOut, color, y, opts = {}) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 100), new THREE.MeshLambertMaterial({ color, ...opts }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; scene.add(m); return m;
  };
  band(16.42, 17.25, 0x1fc4b4, 0.055, { emissive: 0x0b5e58, emissiveIntensity: 0.55 });
  band(16.26, 16.42, 0xffd23f, 0.065, { emissive: 0x8a5a00, emissiveIntensity: 0.35 });
  band(17.25, 17.6, 0x3a225c, 0.04);
  band(17.6, 17.82, 0xff8a73, 0.03);

  // marquee bulbs around the rim
  const bulbCount = 30;
  const bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.135, 8, 6), basic(0xffe98a), bulbCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < bulbCount; i++) {
    const a = (i / bulbCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 16.84, 0.24, Math.sin(a) * 16.84);
    dummy.scale.setScalar(1); dummy.updateMatrix();
    bulbMesh.setMatrixAt(i, dummy.matrix);
  }
  bulbMesh.instanceMatrix.needsUpdate = true;
  scene.add(bulbMesh);

  buildCity(scene);
  addStringLights(scene);
  addSmoothieTruck(scene);

  // festive trees & benches around the plaza
  const leafColors = ['#ff8fb8', '#ffb347', '#57d3a3', '#b08cff', '#ff7d6b', '#ffe066'];
  const treeAngles = [8, 26, 47, 134, 156, 174, 194, 214, 236, 256, 278, 298, 318, 338, 358, 378, 398, 418];
  treeAngles.forEach((deg, i) => {
    const a = THREE.MathUtils.degToRad(deg);
    const R = 20.6 + (i % 3) * 0.55;
    addTree(scene, Math.cos(a) * R, Math.sin(a) * R, 0.84 + (i % 3) * 0.11, leafColors[i % leafColors.length], i + 3);
  });
  [155, 200, 240, 300, 340, 385].forEach((deg) => addBench(scene, deg, 19.45));
  addClouds(scene);

  return { sun, hemi, arenaTex };
}

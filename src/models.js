import * as THREE from '../vendor/three.module.js';

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (t) => t * t * (3 - 2 * t);

// ============================================================================
// Geometry / material helpers
// ============================================================================
const geoCache = new Map();
function cached(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
const SPH = () => cached('sph12', () => new THREE.SphereGeometry(1, 12, 9));
const SPH_HI = () => cached('sph16', () => new THREE.SphereGeometry(1, 18, 13));
const SPH_LO = () => cached('sph9', () => new THREE.SphereGeometry(1, 9, 7));
const cap = (r, l, seg = 4) => cached(`cap-${r}-${l}-${seg}`, () => new THREE.CapsuleGeometry(r, l, seg, 10));
const capZ = (r, l, seg = 4) => cached(`capz-${r}-${l}-${seg}`, () => { const g = new THREE.CapsuleGeometry(r, l, seg, 10); g.rotateX(Math.PI / 2); return g; });
const flatTorus = (r, tube, tub = 6, rad = 20) => cached(`ft-${r}-${tube}-${tub}-${rad}`, () => { const g = new THREE.TorusGeometry(r, tube, tub, rad); g.rotateX(Math.PI / 2); return g; });
const torus = (r, tube, tub = 6, rad = 16, arc = Math.PI * 2) => cached(`t-${r}-${tube}-${tub}-${rad}-${arc}`, () => new THREE.TorusGeometry(r, tube, tub, rad, arc));
const box = (w, h, d) => cached(`b-${w}-${h}-${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, seg = 12, open = false) => cached(`c-${rt}-${rb}-${h}-${seg}-${open}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
const hairCap = (len) => cached(`haircap-${len}`, () => new THREE.SphereGeometry(1.05, 18, 10, 0, Math.PI * 2, 0, Math.PI * len));

const lam = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
const basic = (color, opts = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opts });

function part(parent, geometry, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, shadows = true) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  m.castShadow = shadows;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

// ============================================================================
// Player — a pint-sized courier with a backwards cap and a smiley backpack
// ============================================================================
export function createPlayerRig(smileyTexture) {
  const root = new THREE.Group();
  root.scale.setScalar(0.82);
  const body = new THREE.Group();
  root.add(body);

  const m = {
    skin: lam(0xf2b58c), hoodie: lam(0x19c8b8), hoodieDark: lam(0x0f9d92), shorts: lam(0xffd23f),
    shoe: lam(0xfff4e2), sole: lam(0xff6b6b), cap: lam(0xff5d73), capDark: lam(0xd93a53),
    pack: lam(0x7257f5), packLight: lam(0x947dff), hair: lam(0x3b2234), ink: basic(0x2a1648),
    white: basic(0xffffff), blush: basic(0xff8ca3, { transparent: true, opacity: 0.62, depthWrite: false }),
    patch: basic(0xffd23f), smiley: basic(0xffffff, { map: smileyTexture, transparent: true }),
  };

  // Legs
  function makeLeg(x) {
    const leg = new THREE.Group();
    leg.position.set(x, 0.76, 0);
    body.add(leg);
    part(leg, cap(0.135, 0.25, 3), m.skin, 0, -0.26, 0);
    part(leg, cyl(0.155, 0.15, 0.16, 10), m.white, 0, -0.41, 0);
    part(leg, capZ(0.15, 0.25, 3), m.shoe, 0, -0.62, 0.10, 1.12, 0.82, 1);
    part(leg, box(0.36, 0.08, 0.62), m.sole, 0, -0.71, 0.11);
    part(leg, SPH(), m.sole, 0, -0.61, 0.39, 0.16, 0.07, 0.09);
    return leg;
  }
  const legL = makeLeg(-0.18), legR = makeLeg(0.18);

  // Shorts + hoodie torso
  part(body, cyl(0.34, 0.385, 0.28, 12), m.shorts, 0, 0.82, 0);
  part(body, torus(0.36, 0.045, 6, 14), m.ink, 0, 0.94, 0, 1, 1, 0.86, Math.PI / 2, 0, 0); // belt line
  part(body, cap(0.37, 0.34, 4), m.hoodie, 0, 1.14, 0, 1, 1, 0.88);
  part(body, box(0.34, 0.15, 0.06), m.hoodieDark, 0, 0.99, 0.325);
  part(body, SPH(), m.hoodieDark, 0, 1.5, -0.25, 0.4, 0.2, 0.22);
  part(body, cyl(0.025, 0.025, 0.2, 6), m.white, -0.1, 1.33, 0.345);
  part(body, cyl(0.025, 0.025, 0.2, 6), m.white, 0.1, 1.33, 0.345);

  // Backpack (faces the camera while running away)
  part(body, cap(0.24, 0.22, 4), m.pack, 0, 1.14, -0.395, 1.08, 1, 0.66);
  part(body, box(0.32, 0.22, 0.06), m.packLight, 0, 1.02, -0.575);
  const smiley = part(body, cached('plane', () => new THREE.PlaneGeometry(1, 1)), m.smiley, 0, 1.24, -0.60, 0.26, 0.26, 1, 0, Math.PI, 0, false);
  smiley.renderOrder = 1;
  part(body, cap(0.095, 0.24, 3), m.cap, 0, 1.55, -0.42, 1, 1, 1, 0, 0, Math.PI / 2);
  part(body, cap(0.035, 0.36, 2), m.ink, 0, 1.46, -0.11, 1, 1, 1, 0, 0, Math.PI / 2);
  part(body, cap(0.035, 0.36, 2), m.ink, 0.0, 1.46, -0.13, 1, 1, 1, 0, 0.4, Math.PI / 2);

  // Arms
  function makeArm(x, side) {
    const arm = new THREE.Group();
    arm.position.set(x, 1.39, 0);
    body.add(arm);
    part(arm, cap(0.125, 0.26, 3), m.hoodie, 0, -0.25, 0);
    part(arm, SPH(), m.hoodieDark, 0, -0.47, 0, 0.135, 0.06, 0.135);
    part(arm, SPH(), m.skin, 0, -0.57, 0, 0.145, 0.145, 0.145);
    return arm;
  }
  const armL = makeArm(-0.45, -1), armR = makeArm(0.45, 1);
  armL.rotation.z = 0.16; armR.rotation.z = -0.16;

  // Head
  const head = new THREE.Group();
  head.position.set(0, 1.58, 0.02);
  body.add(head);
  part(head, SPH_HI(), m.skin, 0, 0.25, 0, 0.42, 0.41, 0.39);
  // ears
  part(head, SPH(), m.skin, -0.41, 0.24, 0, 0.085, 0.11, 0.07);
  part(head, SPH(), m.skin, 0.41, 0.24, 0, 0.085, 0.11, 0.07);
  // eyes
  [-1, 1].forEach((s) => {
    part(head, SPH(), m.white, s * 0.145, 0.28, 0.35, 0.12, 0.155, 0.065, 0, 0, 0, false);
    part(head, SPH(), m.ink, s * 0.135, 0.27, 0.397, 0.072, 0.105, 0.05, 0, 0, 0, false);
    part(head, SPH(), m.white, s * 0.115, 0.315, 0.437, 0.032, 0.04, 0.025, 0, 0, 0, false);
    part(head, SPH(), m.blush, s * 0.255, 0.13, 0.332, 0.085, 0.052, 0.02, -0.12, s * 0.52, 0, false);
  });
  // smile
  part(head, torus(0.08, 0.022, 6, 10, Math.PI), m.ink, 0, 0.17, 0.385, 1, 1, 1, 0, 0, Math.PI, false);
  // hair fringe + sideburns
  part(head, SPH(), m.hair, 0, 0.49, 0.25, 0.3, 0.16, 0.18);
  part(head, SPH(), m.hair, -0.23, 0.46, 0.24, 0.18, 0.15, 0.17, 0, 0, 0.3);
  part(head, SPH(), m.hair, 0.23, 0.46, 0.24, 0.18, 0.15, 0.17, 0, 0, -0.3);
  part(head, SPH(), m.hair, -0.37, 0.27, 0.10, 0.085, 0.17, 0.14);
  part(head, SPH(), m.hair, 0.37, 0.27, 0.10, 0.085, 0.17, 0.14);
  // backwards cap
  const capCrown = cached('capCrown', () => new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2));
  part(head, capCrown, m.cap, 0, 0.5, 0, 0.445, 0.35, 0.43);
  part(head, flatTorus(0.42, 0.055, 6, 16), m.capDark, 0, 0.505, 0, 1, 0.8, 1);
  part(head, SPH(), m.cap, 0, 0.49, -0.43, 0.3, 0.04, 0.25, 0.1, 0, 0);
  part(head, SPH(), m.patch, 0, 0.62, 0.39, 0.105, 0.105, 0.035);
  part(head, SPH(), m.capDark, 0, 0.86, 0, 0.075, 0.06, 0.075);

  return { root, body, head, legL, legR, armL, armR };
}

export function posePlayer(rig, { speed = 0, phase = 0, time = 0, dash = 0, idle = 0 }) {
  const sw = Math.sin(phase), cw = Math.cos(phase);
  const s = clamp01(speed);
  rig.legL.rotation.x = sw * 1.05 * s;
  rig.legR.rotation.x = -sw * 1.05 * s;
  rig.armL.rotation.x = -sw * 0.95 * s + Math.sin(time * 2.2) * 0.05 * idle;
  rig.armR.rotation.x = sw * 0.95 * s - Math.sin(time * 2.2) * 0.05 * idle;
  rig.armL.rotation.z = 0.16 + s * 0.1;
  rig.armR.rotation.z = -0.16 - s * 0.1;
  rig.legL.rotation.z = sw * 0.05 * s;
  rig.legR.rotation.z = -sw * 0.05 * s;
  rig.body.position.y = Math.abs(cw) * 0.065 * s + Math.sin(time * 2.4) * 0.02 * (1 - s) + Math.sin(time * 5.2) * 0.035 * idle;
  rig.body.rotation.x = 0.14 * s + dash * 0.32;
  rig.body.rotation.z = Math.sin(phase) * 0.055 * s + Math.sin(time * 2.1) * 0.025 * idle;
  rig.head.rotation.x = -0.075 * s - dash * 0.22 + Math.sin(time * 2.4) * 0.015;
  rig.head.rotation.y = Math.sin(time * 1.1) * 0.12 * idle;
  rig.head.rotation.z = Math.sin(phase) * 0.03 * s;
}

// ============================================================================
// Giantesses
// ============================================================================
export const GIANT_VARIANTS = {
  tanya: {
    key: 'tanya', name: 'TANYA TUSH', scale: 1.0, radius: 2.9, warn: 1.5, sitTime: 0.62, enter: 0.36,
    hairStyle: 'ponytail', uiColor: '#ff7b61', marker: 0xff7b61, sparks: [0xff7b61, 0xffd23f, 0xfff4dd],
    c: { skin: 0xf0b184, hair: 0x7b351f, top: 0x16b8a8, trim: 0xfff1d6, bottom: 0xff7b61, shoe: 0xfff4e2, sole: 0xffc53d, sock: 0xfff4e2, accent: 0xffd23f, lips: 0xd9485a, eye: 0x3a2233, blush: 0xff8a7a, nail: 0xff5d73 },
  },
  bubbles: {
    key: 'bubbles', name: 'BUBBLES BONK', scale: 0.89, radius: 2.45, warn: 1.22, sitTime: 0.5, enter: 0.3,
    hairStyle: 'buns', uiColor: '#ff6fb5', marker: 0xff6fb5, sparks: [0xff6fb5, 0x27d6c4, 0xffe66b],
    c: { skin: 0xffd1b3, hair: 0xffdf6b, top: 0xff6fb5, trim: 0xfff4dd, bottom: 0x6d5cf6, shoe: 0xfdf4e6, sole: 0x27d6c4, sock: 0xffd23f, accent: 0x27d6c4, lips: 0xe84771, eye: 0x3250b5, blush: 0xff9aae, nail: 0x27d6c4 },
  },
  mae: {
    key: 'mae', name: 'MEGA MAE', scale: 1.12, radius: 3.35, warn: 1.65, sitTime: 0.64, enter: 0.4,
    hairStyle: 'afro', uiColor: '#9b6dff', marker: 0x9b6dff, sparks: [0x9b6dff, 0x3ddc97, 0xffd23f],
    c: { skin: 0x8b5a3c, hair: 0x24152b, top: 0x8b5cf6, trim: 0xffefcf, bottom: 0x3ddc97, shoe: 0xff9f43, sole: 0xfff1d6, sock: 0xfff1d6, accent: 0xffd23f, lips: 0xc93b61, eye: 0x26132f, blush: 0xff8a7a, nail: 0xffd23f },
  },
  bertha: {
    key: 'bertha', name: 'BIG BERTHA', boss: true, scale: 1.33, radius: 4.05, warn: 1.9, sitTime: 0.85, enter: 0.45,
    hairStyle: 'crown', uiColor: '#e8344e', marker: 0xff3b5c, sparks: [0xffd23f, 0xe8344e, 0xfff4dd],
    c: { skin: 0xf2b38c, hair: 0xf7d55d, top: 0xffc233, trim: 0xb01e3a, bottom: 0xc9183a, shoe: 0xfff4dd, sole: 0xffc233, sock: 0xffc233, accent: 0xffd23f, lips: 0xc41d45, eye: 0x3c2444, blush: 0xff8a8a, nail: 0xb01e3a },
  },
};

const HIP_STAND = 6.36;
const HIP_SIT = 2.62;
const TORSO_Y = 1.05;
const SIT_THIGH_X = -1.74, SIT_KNEE_X = 1.42, SIT_FOOT_X = 0.32, SIT_THIGH_Z = 0.34;

const giantMats = new Map();
function getGiantMats(v) {
  if (giantMats.has(v.key)) return giantMats.get(v.key);
  const c = v.c;
  const mats = {
    skin: lam(c.skin), hair: lam(c.hair), top: lam(c.top), trim: lam(c.trim), bottom: lam(c.bottom),
    shoe: lam(c.shoe), sole: lam(c.sole), sock: lam(c.sock), accent: lam(c.accent), lips: lam(c.lips),
    eye: basic(c.eye), white: basic(0xfffaf0), ink: basic(0x2a1648), glint: basic(0xffffff),
    blush: basic(c.blush, { transparent: true, opacity: 0.36, depthWrite: false }),
    nail: basic(c.nail), gold: lam(0xffd23f), gemRed: basic(0xff3b5c), gemTeal: basic(0x27d6c4), gemBlue: basic(0x5b8cff),
  };
  giantMats.set(v.key, mats);
  return mats;
}

export function createGiantRig(variantKey) {
  const v = GIANT_VARIANTS[variantKey];
  const m = getGiantMats(v);
  const root = new THREE.Group();
  root.scale.setScalar(v.scale);
  const rig = { root, variant: v };

  const pelvis = new THREE.Group();
  pelvis.position.y = HIP_STAND;
  root.add(pelvis);
  rig.pelvis = pelvis;

  // --- the star of the show: a generous, fully-clothed rear in comfy shorts
  part(pelvis, SPH(), m.bottom, 0, -0.22, -0.28, 2.56, 2.30, 2.20);
  if (variantKey === 'bertha') {
    // flared peplum for the queen
    part(pelvis, flatTorus(2.06, 0.3, 6, 22), m.bottom, 0, 0.25, -0.18, 1.02, 0.85, 0.95);
    part(pelvis, flatTorus(2.28, 0.12, 6, 22), m.accent, 0, 0.08, -0.18, 1.02, 0.85, 0.95);
  }
  // belt + buckle
  part(pelvis, flatTorus(1.36, 0.16, 6, 22), m.accent, 0, 0.8, 0, 1, 1, 0.8);
  part(pelvis, SPH(), m.accent, 0, 0.8, 1.18, 0.24, 0.24, 0.13);
  part(pelvis, SPH(), m.trim, 0, 0.8, 1.29, 0.1, 0.1, 0.06);
  // tiny back pockets (visible when she turns away after standing up)
  [-0.78, 0.78].forEach((x) => part(pelvis, SPH(), m.accent, x, 0.15, -2.26, 0.44, 0.38, 0.1));

  // --- torso
  const torso = new THREE.Group();
  torso.position.set(0, TORSO_Y, 0);
  pelvis.add(torso);
  rig.torso = torso;
  part(torso, cyl(1.26, 1.42, 1.15, 12), m.top, 0, 0.28, 0);
  part(torso, SPH_HI(), m.top, 0, 1.45, 0.02, 1.66, 1.1, 0.97);
  part(torso, flatTorus(1.43, 0.12, 6, 22), m.trim, 0, -0.26, 0, 1, 1, 0.82);
  // zip + zipper pull
  part(torso, box(0.11, 0.78, 0.06), m.trim, 0, 0.38, 1.28);
  part(torso, box(0.11, 0.98, 0.06), m.trim, 0, 1.34, 0.955);
  part(torso, box(0.19, 0.24, 0.1), m.accent, 0, 1.83, 0.93);
  // collar + neck
  part(torso, flatTorus(0.52, 0.15, 6, 16), m.trim, 0, 2.07, 0.02);
  part(torso, cyl(0.4, 0.48, 0.58, 10), m.skin, 0, 2.22, 0.02);
  // shoulder puffs
  part(torso, SPH(), m.top, -1.4, 1.86, 0, 0.56, 0.48, 0.52);
  part(torso, SPH(), m.top, 1.4, 1.86, 0, 0.56, 0.48, 0.52);
  // cute chest emblem / pocket detail
  if (variantKey === 'tanya') {
    part(torso, flatTorus(0.24, 0.075, 6, 14), m.accent, -0.82, 1.66, 0.88, 1, 1, 1, 0.95, 0, 0);
  } else if (variantKey === 'bubbles') {
    [-0.78, 0.78].forEach((x) => {
      part(torso, SPH(), m.accent, x, 1.76, 0.86, 0.26, 0.26, 0.22);
      part(torso, SPH(), m.trim, x, 1.76, 0.96, 0.1, 0.1, 0.07);
    });
  } else if (variantKey === 'mae') {
    part(torso, flatTorus(0.58, 0.12, 6, 18), m.accent, 0, 0.42, 0.10, 1, 1, 1.02, 0.22, 0, 0); // kangaroo pocket trim
  } else {
    // gold buttons + epaulettes
    [0.62, 1.02, 1.42].forEach((y) => [-0.62, 0.62].forEach((x) => part(torso, SPH(), m.accent, x, y, 0.9 + (1.42 - y) * 0.15, 0.13, 0.13, 0.1)));
    part(torso, flatTorus(0.42, 0.12, 6, 16), m.trim, -1.32, 2.2, 0, 1, 1, 0.75);
    part(torso, flatTorus(0.42, 0.12, 6, 16), m.trim, 1.32, 2.2, 0, 1, 1, 0.75);
  }

  // --- head
  const head = new THREE.Group();
  head.position.set(0, 3.0, 0.04);
  torso.add(head);
  rig.head = head;
  part(head, SPH_HI(), m.skin, 0, 0, 0, 1.0, 1.03, 0.95);
  // ears
  part(head, SPH(), m.skin, -0.99, -0.04, 0.0, 0.16, 0.25, 0.2);
  part(head, SPH(), m.skin, 0.99, -0.04, 0.0, 0.16, 0.25, 0.2);
  // eyes
  [-1, 1].forEach((s) => {
    part(head, SPH(), m.white, s * 0.37, 0.15, 0.875, 0.255, 0.31, 0.115, 0, 0, 0, false);
    part(head, SPH(), m.eye, s * 0.355, 0.13, 0.975, 0.145, 0.19, 0.07, 0, 0, 0, false);
    part(head, SPH(), m.glint, s * 0.315, 0.21, 1.038, 0.052, 0.062, 0.03, 0, 0, 0, false);
    part(head, SPH(), m.glint, s * 0.405, 0.075, 1.032, 0.025, 0.028, 0.02, 0, 0, 0, false);
    // lashes
    part(head, box(0.34, 0.075, 0.09), m.ink, s * 0.39, 0.455, 0.905, 1, 1, 1, 0, 0, s * 0.17, false);
    part(head, SPH(), m.ink, s * 0.56, 0.49, 0.88, 0.09, 0.06, 0.07, 0, 0, s * 0.5, false);
    // brows
    part(head, box(0.34, 0.075, 0.07), m.hair, s * 0.37, 0.6, 0.89, 1, 1, 1, 0, 0, -s * 0.14, false);
    // blush
    part(head, SPH(), m.blush, s * 0.6, -0.18, 0.76, 0.23, 0.14, 0.045, 0, s * 0.55, 0, false);
  });
  // nose
  part(head, SPH(), m.skin, 0, -0.08, 1.0, 0.16, 0.14, 0.16);
  // lips — a friendly confident smirk
  part(head, SPH(), m.lips, 0, -0.34, 0.91, 0.3, 0.09, 0.11, 0.2, 0, 0.04, false);
  part(head, SPH(), m.lips, 0.05, -0.4, 0.91, 0.24, 0.09, 0.1, -0.1, 0, -0.06, false);
  part(head, SPH(), m.white, 0.04, -0.355, 0.995, 0.14, 0.026, 0.018, 0.1, 0, 0, false);

  // hair base — cap on top, bulk at back, bangs and side locks
  part(head, hairCap(0.42), m.hair, 0, 0.07, -0.02);
  part(head, SPH(), m.hair, 0, -0.12, -0.4, 1.0, 1.06, 0.76);
  part(head, SPH(), m.hair, 0, 0.67, 0.6, 0.54, 0.27, 0.32, 0.15, 0, 0);
  part(head, SPH(), m.hair, -0.52, 0.57, 0.49, 0.35, 0.3, 0.32, 0.1, 0, 0.35);
  part(head, SPH(), m.hair, 0.52, 0.57, 0.49, 0.35, 0.3, 0.32, 0.1, 0, -0.35);
  part(head, SPH(), m.hair, -0.86, 0.08, 0.27, 0.22, 0.58, 0.28, 0, 0, -0.1);
  part(head, SPH(), m.hair, 0.86, 0.08, 0.27, 0.22, 0.58, 0.28, 0, 0, 0.1);

  // hair styles
  const hairSwing = new THREE.Group();
  head.add(hairSwing);
  rig.hairSwing = hairSwing;
  if (variantKey === 'tanya') {
    hairSwing.position.set(0, 0.6, -0.76);
    part(hairSwing, SPH(), m.hair, 0, 0.14, -0.22, 0.55, 0.55, 0.48);
    part(hairSwing, SPH(), m.hair, 0, -0.35, -0.7, 0.46, 0.6, 0.44, 0.35, 0, 0);
    part(hairSwing, SPH(), m.hair, 0, -1.08, -0.92, 0.37, 0.56, 0.34, 0.5, 0, 0);
    part(hairSwing, torus(0.36, 0.115, 6, 16), m.accent, 0, 0.26, -0.32, 1, 1, 1, 0.85, 0, 0);
    // flirty front swoop
    part(head, SPH(), m.hair, -0.24, 0.82, 0.48, 0.44, 0.22, 0.3, 0.15, 0, -0.32);
  } else if (variantKey === 'bubbles') {
    hairSwing.position.set(0, 0.74, 0);
    [-1, 1].forEach((s) => {
      part(hairSwing, SPH(), m.hair, s * 0.94, 0.92, -0.14, 0.6, 0.58, 0.57);
      part(hairSwing, torus(0.4, 0.115, 6, 16), m.accent, s * 0.86, 0.69, -0.1, 1, 1, 1, Math.PI / 2, 0, s * 0.35);
    });
    part(head, SPH(), m.hair, 0, 0.87, 0.44, 0.3, 0.23, 0.26);
    // little star hair clip
    part(head, SPH(), m.accent, 0.58, 0.72, 0.6, 0.15, 0.15, 0.08);
  } else if (variantKey === 'mae') {
    const puffs = [
      [0, 0.96, -0.06, 0.74, 0.64, 0.66], [-0.96, 0.55, -0.1, 0.55, 0.6, 0.56], [0.96, 0.55, -0.1, 0.55, 0.6, 0.56],
      [-0.52, 0.98, -0.28, 0.5, 0.48, 0.5], [0.52, 0.98, -0.28, 0.5, 0.48, 0.5], [0, 0.35, -0.82, 0.86, 0.88, 0.52],
      [-0.72, 0.68, -0.66, 0.5, 0.55, 0.46], [0.72, 0.68, -0.66, 0.5, 0.55, 0.46],
    ];
    puffs.forEach(([x, y, z, sx, sy, sz]) => part(head, SPH(), m.hair, x, y, z, sx, sy, sz));
    // golden hoops + gold hair beads
    [-1, 1].forEach((s) => {
      part(head, torus(0.28, 0.065, 6, 16), m.accent, s * 1.08, -0.37, 0.04, 1, 1, 1, 0, 0, 0);
      part(head, SPH(), m.accent, s * 0.8, 0.86, -0.2, 0.12, 0.12, 0.12);
    });
  } else {
    hairSwing.position.set(0, 0.76, -0.02);
    part(hairSwing, SPH(), m.hair, 0, 1.0, -0.08, 0.8, 0.7, 0.72);
    part(hairSwing, SPH(), m.hair, 0, 0.42, -0.76, 0.94, 0.44, 0.5);
    part(head, flatTorus(0.62, 0.12, 6, 18), m.gold, 0, 0.78, 0.0, 1, 0.8, 1);
    // tiara
    part(head, torus(0.52, 0.085, 6, 16, Math.PI), m.gold, 0, 0.73, 0.5, 1, 1, 1, -0.28, 0, 0);
    const gems = [[-0.46, 0.81, 0.54, m.gemTeal], [0, 1.0, 0.47, m.gemRed], [0.46, 0.81, 0.54, m.gemTeal]];
    gems.forEach(([x, y, z, mat]) => part(head, SPH(), mat, x, y, z, 0.11, 0.11, 0.09));
    [-1, 1].forEach((s) => {
      part(head, torus(0.3, 0.07, 6, 16), m.gold, s * 1.08, -0.38, 0.04);
      part(head, SPH(), m.gemRed, s * 1.08, -0.7, 0.04, 0.11, 0.11, 0.07);
    });
  }

  // --- arms
  const arms = [];
  [-1, 1].forEach((side) => {
    const group = new THREE.Group();
    group.position.set(side * 1.62, 1.82, 0);
    torso.add(group);
    part(group, SPH(), m.top, 0, 0, 0, 0.58, 0.54, 0.56);
    part(group, cap(0.45, 0.94, 4), m.top, 0, -0.94, 0);
    const elbow = new THREE.Group();
    elbow.position.set(0, -1.86, 0);
    group.add(elbow);
    part(elbow, SPH(), m.skin, 0, 0, 0, 0.43, 0.43, 0.43);
    part(elbow, cap(0.39, 0.76, 4), m.skin, 0, -0.77, 0);
    part(elbow, flatTorus(0.4, 0.09, 6, 14), m.accent, 0, -1.26, 0);
    part(elbow, SPH(), m.skin, 0, -1.62, 0, 0.45, 0.46, 0.48);
    part(elbow, SPH(), m.skin, -side * 0.32, -1.46, 0.28, 0.19, 0.25, 0.2);
    // painted nails
    [-0.2, 0, 0.2].forEach((x) => part(elbow, SPH(), m.nail, x, -1.86, 0.34, 0.09, 0.09, 0.06));
    arms.push({ group, elbow, side });
  });
  rig.arms = arms;

  // --- legs
  const legs = [];
  [-1, 1].forEach((side) => {
    const group = new THREE.Group();
    group.position.set(side * 1.03, -0.08, 0.06);
    pelvis.add(group);
    part(group, cap(0.84, 1.32, 4), m.skin, 0, -1.5, 0);
    // shorts cuff around upper thigh
    part(group, cyl(0.93, 1.0, 0.86, 12), m.bottom, 0, -0.55, 0);
    part(group, flatTorus(0.96, 0.12, 6, 18), m.accent, 0, -0.98, 0);
    part(group, SPH(), m.skin, 0, -3.0, 0, 0.62, 0.62, 0.62);
    const knee = new THREE.Group();
    knee.position.set(0, -3.0, 0);
    group.add(knee);
    part(knee, cap(0.55, 1.68, 4), m.skin, 0, -1.39, 0);
    // scrunched sock
    part(knee, cyl(0.61, 0.56, 0.72, 12), m.sock, 0, -2.12, 0);
    part(knee, flatTorus(0.61, 0.085, 6, 16), m.accent, 0, -1.82, 0);
    const foot = new THREE.Group();
    foot.position.set(0, -2.78, 0.2);
    knee.add(foot);
    part(foot, capZ(0.5, 0.86, 4), m.shoe, 0, 0, 0.18, 1.12, 0.78, 1.02);
    part(foot, box(1.2, 0.24, 1.98), m.sole, 0, -0.38, 0.2);
    part(foot, SPH(), m.sock, 0, 0.03, 1.02, 0.56, 0.38, 0.42);
    part(foot, box(0.62, 0.16, 0.54), m.accent, 0, 0.4, 0.2, 1, 1, 1, 0.16, 0, 0);
    [0.02, 0.3].forEach((z) => part(foot, box(0.72, 0.075, 0.12), m.trim, 0, 0.46, z, 1, 1, 1, 0.12, 0, 0));
    legs.push({ group, knee, foot, side });
  });
  rig.legs = legs;

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = true; } });
  return rig;
}

/**
 * pose: { sit, aim, akimbo, walk, phase, time, bounce, sway, tilt, torsoTilt, headTilt, lookY, wave, flattened }
 */
export function poseGiant(rig, p = {}) {
  const sit = clamp01(p.sit || 0);
  const aim = clamp01(p.aim || 0);
  const akimbo = clamp01(p.akimbo || 0);
  const walk = clamp01(p.walk || 0);
  const wave = clamp01(p.wave || 0);
  const phase = p.phase || 0;
  const t = p.time || 0;
  const bounce = p.bounce || 0;

  const pelvisY = lerp(HIP_STAND, HIP_SIT, sit) + bounce;
  rig.pelvis.position.set(p.sway || 0, pelvisY, 0);
  rig.pelvis.rotation.z = Math.sin(phase) * 0.035 * walk + (p.tilt || 0) + Math.sin(t * 1.3) * 0.012 * (1 - sit);
  rig.pelvis.rotation.y = Math.sin(phase) * 0.055 * walk;
  rig.pelvis.rotation.x = 0;

  rig.torso.position.y = TORSO_Y + sit * 0.03;
  rig.torso.rotation.x = lerp(-0.03, 0.19, sit) + Math.abs(Math.sin(phase)) * 0.025 * walk + Math.sin(t * 1.5) * 0.012 + aim * Math.sin(t * 15) * 0.012 + (p.torsoLean || 0);
  rig.torso.rotation.z = Math.sin(phase) * 0.04 * walk + (p.torsoTilt || 0);
  rig.torso.rotation.y = (p.torsoTwist || 0);

  rig.head.rotation.x = lerp(-0.02, 0.2, sit) - aim * 0.1 + Math.sin(t * 2.1) * 0.015;
  rig.head.rotation.y = (p.lookY || 0) + Math.sin(t * 0.8) * 0.04 * (1 - sit);
  rig.head.rotation.z = (p.headTilt || 0) + Math.sin(t * 1.1) * 0.015;
  rig.hairSwing.rotation.x = -0.03 + Math.sin(t * 2.2) * 0.035 + sit * Math.sin(t * 9.5) * 0.07 + walk * Math.sin(phase * 2) * 0.06 - aim * 0.08;
  rig.hairSwing.rotation.z = Math.sin(phase) * walk * 0.05 + sit * Math.sin(t * 4.6) * 0.03;

  for (const leg of rig.legs) {
    const s = leg.side;
    const wp = phase + (s > 0 ? Math.PI : 0);
    const swing = Math.sin(wp) * 0.56 * walk;
    const kneeSwing = Math.max(0, Math.sin(wp - 0.55)) * 0.7 * walk;
    leg.group.rotation.x = lerp(swing + 0.02, SIT_THIGH_X, sit);
    leg.group.rotation.z = s * lerp(0.13, SIT_THIGH_Z, sit);
    leg.group.rotation.y = lerp(0, s * -0.1, sit);
    leg.knee.rotation.x = lerp(kneeSwing, SIT_KNEE_X, sit);
    leg.foot.rotation.x = lerp(-kneeSwing * 0.35, SIT_FOOT_X, sit);
  }

  for (const arm of rig.arms) {
    const s = arm.side;
    const wp = phase + (s > 0 ? 0 : Math.PI);
    // idle / walk
    let ux = 0.05 + Math.sin(wp) * 0.4 * walk;
    let uz = s * (0.3 + Math.abs(Math.sin(phase)) * 0.03 * walk);
    let ex = -0.22 - Math.abs(Math.sin(wp)) * 0.14 * walk;
    let ez = -s * 0.1;
    // hands on hips
    if (akimbo > 0) {
      ux = lerp(ux, 0.18, akimbo); uz = lerp(uz, s * 1.02, akimbo); ex = lerp(ex, -0.18, akimbo); ez = lerp(ez, -s * 1.86, akimbo);
    }
    // arms up, ready to plop
    if (aim > 0) {
      const raiseX = -2.42 + Math.sin(t * 15) * 0.08;
      const raiseZ = s * 0.42 + Math.sin(t * 15 + s) * 0.03;
      ux = lerp(ux, raiseX, aim); uz = lerp(uz, raiseZ, aim); ex = lerp(ex, -0.3 + Math.sin(t * 15 + 1) * 0.09, aim); ez = lerp(ez, -s * 0.2, aim);
    }
    // title-screen wave with the right arm
    if (wave > 0 && s > 0) {
      ux = lerp(ux, -2.58, wave); uz = lerp(uz, 0.48, wave);
      ex = lerp(ex, 0.05, wave); ez = lerp(ez, 0.25 + Math.sin(t * 7.5) * 0.42, wave);
    }
    // arms out for balance while sitting
    if (sit > 0) {
      ux = lerp(ux, 0.64, sit); uz = lerp(uz, s * 1.12, sit); ex = lerp(ex, -0.34, sit); ez = lerp(ez, -s * 0.22, sit);
    }
    arm.group.rotation.x = ux;
    arm.group.rotation.z = uz;
    arm.group.rotation.y = 0;
    arm.elbow.rotation.x = ex;
    arm.elbow.rotation.z = ez;
  }
}

export { HIP_SIT, HIP_STAND };

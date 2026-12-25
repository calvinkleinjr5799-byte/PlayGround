import * as THREE from '../vendor/three.module.js';
import { buildWorld } from './world.js';
import {
  createPlayerRig, posePlayer, createGiantRig, poseGiant, GIANT_VARIANTS, clamp01, lerp,
} from './models.js';
import { Particles, Shockwaves, GhostTrail } from './fx.js';
import { GameAudio } from './audio.js';
import { makeSmileyTexture } from './textures.js';
import { buildSmoothieMesh, createTelegraph, disposeTelegraph } from './targets.js';

// ------------------------------------------------------------------ config
const ARENA_LIMIT = 15.75;
const SPEED = 7.4;
const DASH_SPEED = 25;
const DASH_TIME = 0.19;
const DASH_COOLDOWN = 1.45;
const DURATION = 60;
const BEST_KEY = 'sit-happens-best-v1';
const MODES = {
  chill: { label: 'CHILL', hearts: 3, spawnMul: 1.0, warnMul: 1.0, scoreMul: 1.0 },
  chaos: { label: 'CHAOS', hearts: 2, spawnMul: 0.79, warnMul: 0.9, scoreMul: 1.25 },
};

const $ = (id) => document.getElementById(id);
const dom = {
  canvas: $('game-canvas'), hud: $('hud'), scoreCard: document.querySelector('.score-card'), scoreValue: $('score-value'),
  combo: $('combo-chip'), comboValue: $('combo-value'), timer: document.querySelector('.timer-pill'), timerValue: $('timer-value'),
  timerFill: $('timer-fill'), hearts: $('hearts'), muteBtn: $('mute-btn'), pauseBtn: $('pause-btn'), announce: $('announce'),
  floatLayer: $('float-layer'), countdown: $('countdown'), dashCard: document.querySelector('.dash-card'), dashFill: $('dash-fill'),
  dashStatus: $('dash-status'), smoothieCard: document.querySelector('.smoothie-card'), smoothieValue: $('smoothie-value'),
  titleScreen: $('title-screen'), startBtn: $('start-btn'), modePills: Array.from(document.querySelectorAll('.mode-pill')),
  titleModeLabel: $('title-mode-label'), bestScore: $('best-score'), loading: $('loading-screen'), pauseScreen: $('pause-screen'),
  resumeBtn: $('resume-btn'), restartBtnPause: $('restart-btn-pause'), quitBtn: $('quit-btn'), resultScreen: $('result-screen'),
  resultCard: $('result-card'), resultRibbon: $('result-ribbon'), resultKicker: $('result-kicker'), resultTitle: $('result-title'),
  resultCopy: $('result-copy'), resultScore: $('result-score'), newBest: $('new-best'), statTime: $('stat-time'),
  statDodges: $('stat-dodges'), statSmoothies: $('stat-smoothies'), statCombo: $('stat-combo'), againBtn: $('again-btn'),
  titleBtn: $('title-btn'), resultModeLabel: $('result-mode-label'), resultBest: $('result-best'), damageFlash: $('damage-flash'),
  speedTint: $('speed-tint'), joystick: $('joystick'), joyKnob: $('joy-knob'), dashBtn: $('dash-btn'), mobileControls: $('mobile-controls'),
};

const audio = new GameAudio();
const isCoarse = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;

let renderer, scene, camera;
let W = window.innerWidth, H = window.innerHeight;
let playerRig, player, titleGroup, titleRigs = [], particles, shockwaves, ghosts;
let smoothies = [], giants = [], nameTex = null;

let state = 'title';
let pausedFrom = null;
let mode = 'chill';
let modeCfg = MODES[mode];
let muted = false;
let bests = { chill: 0, chaos: 0 };

// run state
let score = 0, combo = 0, comboTimer = 0, comboMax = 1, hearts = 3, maxHearts = 3;
let gameTime = 0, remaining = DURATION, visualTime = 0, goT = 0, countdownT = 0, lastCount = null;
let dashCooldown = 0, dashTimer = 0, dashInvuln = 0, invuln = 0, scoreTick = 0, lastSecond = 0;
let spawnTimer = 0, smoothieTimer = 0, introStage = 0, forceNext = null;
let lastVariants = [], runStats = { near: 0, smoothies: 0, hits: 0 };
let endResult = null, endT = 0, overlayShown = false, confettiTimer = 0;
let shake = 0, runPhase = 0;
let fpsEstimate = 60;

const playerPos = new THREE.Vector3(0, 0, 5.4);
const vel = new THREE.Vector3();
const dashDir = new THREE.Vector3(0, 0, -1);
const targetVel = new THREE.Vector3();
const inputVec = new THREE.Vector3();
const tmpV1 = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
const camTarget = new THREE.Vector3(), lookTarget = new THREE.Vector3();

const keys = new Set();
const joy = { x: 0, y: 0, active: false, id: null };

// cached HUD values
const hudCache = { score: -1, time: '', combo: -1, comboShown: null, smoothies: -1, dashPct: -1, dashReady: null, urgent: null, dashDenied: 0 };
let heartEls = [];
let announceTimer = 0;

// ============================================================================
// Boot
// ============================================================================
async function init() {
  try {
    const fontLoad = Promise.all([
      document.fonts.load('400 80px "Titan One"'),
      document.fonts.load('700 20px "Nunito"'),
      document.fonts.load('900 20px "Nunito"'),
    ]).catch(() => {});
    await Promise.race([fontLoad, new Promise((r) => setTimeout(r, 2400))]);

    try {
      const stored = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
      bests.chill = Math.max(0, Number(stored.chill) || 0);
      bests.chaos = Math.max(0, Number(stored.chaos) || 0);
      muted = stored.muted === true;
    } catch (_) { /* storage may be unavailable */ }

    renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarse ? 1.75 : 2));
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 260);
    buildWorld(scene, renderer);

    // player
    nameTex = makeSmileyTexture();
    playerRig = createPlayerRig(nameTex);
    player = playerRig.root;
    scene.add(player);
    posePlayer(playerRig, { idle: 1, time: 0 });

    // title scene stars
    titleGroup = new THREE.Group();
    scene.add(titleGroup);
    const tanya = createGiantRig('tanya');
    const bubbles = createGiantRig('bubbles');
    const mae = createGiantRig('mae');
    titleRigs = [{ rig: tanya, key: 'tanya' }, { rig: bubbles, key: 'bubbles' }, { rig: mae, key: 'mae' }];
    titleRigs.forEach((t) => titleGroup.add(t.rig.root));

    particles = new Particles(scene, 480);
    shockwaves = new Shockwaves(scene, 8);
    ghosts = new GhostTrail(scene, player, 8);

    // smoothie pickup pool (3 color variants)
    for (let i = 0; i < 3; i++) {
      const mesh = buildSmoothieMesh(i);
      mesh.visible = false;
      scene.add(mesh);
      smoothies.push({ mesh, pos: new THREE.Vector3(), phase: 0, age: 0, spin: Math.random() * 6, active: false, color: mesh.userData.color });
    }

    setupUI();
    setMode('chill', true);
    applyMuteUI();
    layoutTitle();
    snapTitleCamera();
    updateTitle(0);

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

    // debug / QA hooks
    window.__sit = {
      get state() { return state; }, get mode() { return mode; }, get score() { return score; }, get hearts() { return hearts; },
      get remaining() { return remaining; }, get combo() { return combo; }, get fps() { return Math.round(fpsEstimate); },
      get player() { return { x: playerPos.x, z: playerPos.z, rot: player.rotation.y, dashCooldown, dashTimer, invuln }; },
      get giants() { return giants.map((g) => ({ key: g.key, state: g.state, age: g.age, warn: g.warn, target: [g.target.x, g.target.z], radius: g.variant.radius })); },
      start(m) { if (m && MODES[m]) setMode(m, true); if (state !== 'title') goTitle(); startRun(); },
      spawn(key, x, z) { if (state !== 'playing' || !GIANT_VARIANTS[key]) return false; spawnGiant(key, { x, z }); return true; },
      setTime(t) { if (state === 'playing') { gameTime = Math.max(0, Math.min(DURATION, t)); remaining = DURATION - gameTime; } },
      setPlayer(x, z) { if (state === 'playing') { playerPos.set(x, 0, z); vel.set(0, 0, 0); player.position.set(x, 0, z); } },
      clearGiants() { clearGiants(); },
      get smoothies() { return smoothies.filter((s) => s.active).map((s) => ({ x: s.pos.x, z: s.pos.z })); },
      hurt(n = 1) { if (state === 'playing') { hearts = Math.max(0, hearts - n); syncHearts(hearts); if (hearts <= 0) triggerEnd(false); } },
    };

    renderer.render(scene, camera);
    requestAnimationFrame((t) => {
      lastTime = t;
      frame(t);
      dom.loading.classList.add('done');
      setTimeout(() => dom.loading.remove(), 700);
    });
  } catch (err) {
    console.error(err);
    if (dom.loading) {
      dom.loading.innerHTML = '<div class="loading-logo"><span>SIT</span> HAPPENS!</div><p style="max-width:340px;text-align:center;line-height:1.5">Could not start WebGL. Try enabling hardware acceleration or a modern browser.</p>';
    }
  }
}

// ============================================================================
// HUD helpers
// ============================================================================
function popEl(el) { if (!el) return; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }

function buildHearts() {
  dom.hearts.innerHTML = '';
  heartEls = [];
  for (let i = 0; i < maxHearts; i++) {
    const s = document.createElement('span');
    s.className = 'heart';
    s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.7-9.4-9.1C1 8 3.2 4.5 6.8 4.5c2.1 0 3.7 1.1 5.2 2.7 1.5-1.6 3.1-2.7 5.2-2.7 3.6 0 5.8 3.5 4.2 7.4C19.5 16.3 12 21 12 21z"/></svg>';
    dom.hearts.appendChild(s);
    heartEls.push(s);
  }
  dom.hearts.setAttribute('aria-label', `${maxHearts} hearts remaining`);
}

function syncHearts(lostIndex = -1) {
  heartEls.forEach((el, i) => {
    el.classList.toggle('lost', i >= hearts);
    if (i === lostIndex) popEl(el);
  });
  dom.hearts.setAttribute('aria-label', `${hearts} hearts remaining`);
}

function announce(text, color = '', dur = 2150) {
  const el = dom.announce;
  el.textContent = text;
  el.className = 'announce ' + color;
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => { el.classList.remove('show'); }, dur);
}

function floatText(world, text, cls = '') {
  if (!camera) return;
  tmpV3.copy(world).project(camera);
  if (tmpV3.z > 1) return;
  let x = (tmpV3.x * 0.5 + 0.5) * W;
  let y = (-tmpV3.y * 0.5 + 0.5) * H;
  x = Math.max(78, Math.min(W - 78, x));
  y = Math.max(128, Math.min(H - 122, y));
  const el = document.createElement('div');
  el.className = 'float-text ' + cls;
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  dom.floatLayer.appendChild(el);
  setTimeout(() => el.remove(), 1000);
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function updateHUD() {
  if (state === 'title') return;
  const scoreStr = String(score).padStart(6, '0');
  if (hudCache.score !== score) { dom.scoreValue.textContent = scoreStr; hudCache.score = score; }
  const secLeft = Math.max(0, Math.ceil(remaining));
  const tStr = fmtTime(secLeft);
  if (hudCache.time !== tStr) { dom.timerValue.textContent = tStr; hudCache.time = tStr; }
  dom.timerFill.style.width = (clamp01(remaining / DURATION) * 100).toFixed(1) + '%';
  const urgent = state === 'playing' && remaining <= 10;
  if (hudCache.urgent !== urgent) { dom.timer.classList.toggle('urgent', urgent); hudCache.urgent = urgent; }

  if (hudCache.smoothies !== runStats.smoothies) { dom.smoothieValue.textContent = String(runStats.smoothies); hudCache.smoothies = runStats.smoothies; }

  const showCombo = combo > 0;
  if (hudCache.comboShown !== showCombo) { dom.combo.classList.toggle('show', showCombo); hudCache.comboShown = showCombo; }
  if (hudCache.combo !== combo) {
    const grew = combo > hudCache.combo && hudCache.combo >= 0;
    dom.comboValue.textContent = 'x' + Math.max(1, combo);
    hudCache.combo = combo;
    if (grew && showCombo) popEl(dom.combo);
  }

  const pct = clamp01(1 - dashCooldown / DASH_COOLDOWN);
  const ready = dashCooldown <= 0;
  const pctInt = Math.round(pct * 100);
  if (hudCache.dashPct !== pctInt) {
    dom.dashFill.style.width = pctInt + '%';
    dom.dashBtn.style.setProperty('--p', String(Math.round(pct * 100) / 100));
    hudCache.dashPct = pctInt;
  }
  if (hudCache.dashReady !== ready) {
    dom.dashStatus.textContent = ready ? 'READY' : 'WAIT';
    dom.dashCard.classList.toggle('cooling', !ready);
    dom.dashBtn.classList.toggle('cooling', !ready);
    hudCache.dashReady = ready;
  }
}

function flashDamage() {
  dom.damageFlash.classList.add('on');
  setTimeout(() => dom.damageFlash.classList.remove('on'), 120);
}

function persistBests() {
  try { localStorage.setItem(BEST_KEY, JSON.stringify({ ...bests, muted })); } catch (_) { /* ignore */ }
}

// ============================================================================
// Mode & title
// ============================================================================
function setMode(next, silent = false) {
  if (!MODES[next]) return;
  mode = next;
  modeCfg = MODES[mode];
  dom.modePills.forEach((p) => p.classList.toggle('active', p.dataset.mode === mode));
  dom.titleModeLabel.textContent = modeCfg.label;
  dom.bestScore.textContent = bests[mode].toLocaleString('en-US');
  dom.resultModeLabel.textContent = modeCfg.label;
  if (!silent) audio.select();
}

function applyMuteUI() {
  dom.muteBtn.classList.toggle('muted', muted);
  dom.muteBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  audio.setMuted(muted);
}
function toggleMute() {
  muted = !muted;
  if (!muted) audio.ensure();
  applyMuteUI();
  if (!muted) audio.click();
  persistBests();
}

function titleProfile() {
  const a = W / H;
  if (a < 0.82) return { pos: new THREE.Vector3(0.4, 12.4, 26), look: new THREE.Vector3(0.5, 6.5, -1.2), fov: 45 };
  if (a < 1.3) return { pos: new THREE.Vector3(1.8, 10.5, 24.5), look: new THREE.Vector3(2.8, 5.8, -1.4), fov: 42 };
  return { pos: new THREE.Vector3(2.6, 9.4, 23.8), look: new THREE.Vector3(4.8, 5.7, -1.4), fov: 40 };
}

function layoutTitle() {
  if (!titleRigs.length) return;
  const byKey = Object.fromEntries(titleRigs.map((t) => [t.key, t.rig]));
  const tanya = byKey.tanya, bubbles = byKey.bubbles, mae = byKey.mae;
  const a = W / H;
  const playerRoot = playerRig.root;
  playerRoot.scale.setScalar(0.82);
  playerRig.body.scale.set(1, 1, 1);
  playerRoot.position.y = 0;
  if (a < 0.82) {
    tanya.root.position.set(1.05, 0, 1.6); tanya.root.rotation.y = -0.1;
    bubbles.root.position.set(7.4, 0, -5.2); bubbles.root.rotation.y = -0.08;
    mae.root.position.set(-6.6, 0, -7.4); mae.root.rotation.y = 0.12;
    playerRoot.position.set(0.25, 0, 5.9); playerRoot.rotation.y = 2.75;
  } else if (a < 1.3) {
    tanya.root.position.set(4.7, 0, 1.5); tanya.root.rotation.y = -0.22;
    bubbles.root.position.set(9.4, 0, -5.6); bubbles.root.rotation.y = -0.06;
    mae.root.position.set(-1.2, 0, -7.0); mae.root.rotation.y = 0.12;
    playerRoot.position.set(2.9, 0, 5.7); playerRoot.rotation.y = 2.6;
  } else {
    tanya.root.position.set(7.1, 0, 1.2); tanya.root.rotation.y = -0.26;
    bubbles.root.position.set(11.6, 0, -5.4); bubbles.root.rotation.y = -0.08;
    mae.root.position.set(2.0, 0, -7.2); mae.root.rotation.y = 0.12;
    playerRoot.position.set(4.2, 0, 5.7); playerRoot.rotation.y = 2.55;
  }
}

function snapTitleCamera() {
  const t = titleProfile();
  camera.position.copy(t.pos);
  camera.lookAt(t.look);
  camera.fov = t.fov;
  camera.updateProjectionMatrix();
}

function updateTitle(dt) {
  titleGroup.visible = true;
  const byKey = Object.fromEntries(titleRigs.map((t) => [t.key, t.rig]));
  const t = visualTime;
  poseGiant(byKey.tanya, { akimbo: 1, time: t, sway: Math.sin(t * 1.1) * 0.12, tilt: Math.sin(t * 1.1) * 0.026, headTilt: Math.sin(t * 0.8) * 0.055, lookY: -0.06 });
  poseGiant(byKey.bubbles, { akimbo: 1, wave: 1, time: t + 1.7, sway: Math.sin(t * 1.35 + 2) * 0.1, tilt: Math.sin(t * 1.35 + 2) * 0.022, headTilt: 0.07, lookY: -0.08 });
  poseGiant(byKey.mae, { akimbo: 1, time: t + 0.7, sway: Math.sin(t * 0.95 + 1) * 0.11, tilt: Math.sin(t * 0.95 + 1) * 0.024, headTilt: -0.045, lookY: 0.05 });
  playerRig.root.position.y = 0;
  posePlayer(playerRig, { idle: 1, time: t });
  const p = titleProfile();
  camera.position.set(p.pos.x + Math.sin(t * 0.22) * 0.45, p.pos.y + Math.sin(t * 0.31) * 0.22, p.pos.z);
  camera.lookAt(p.look);
  if (Math.abs(camera.fov - p.fov) > 0.01) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
}

// ============================================================================
// Camera
// ============================================================================
function camProfile() {
  const a = W / H;
  if (a < 0.72) return { pos: new THREE.Vector3(0, 25.5, 22.5), look: new THREE.Vector3(0, 1.3, -2.2), fov: 50 };
  if (a < 1.05) return { pos: new THREE.Vector3(0, 22.8, 20), look: new THREE.Vector3(0, 1.5, -1.8), fov: 48 };
  if (a < 1.45) return { pos: new THREE.Vector3(0, 20.6, 17.6), look: new THREE.Vector3(0, 1.6, -1.4), fov: 46 };
  return { pos: new THREE.Vector3(0, 19.4, 16.9), look: new THREE.Vector3(0, 1.6, -1.25), fov: 44 };
}

function updateCamera(dt, snap = false) {
  const p = camProfile();
  camTarget.set(playerPos.x + p.pos.x + vel.x * 0.07, p.pos.y, playerPos.z + p.pos.z + vel.z * 0.07);
  lookTarget.set(playerPos.x + p.look.x + vel.x * 0.11, p.look.y, playerPos.z + p.look.z + vel.z * 0.11);
  if (snap) {
    camPos.copy(camTarget); camLook.copy(lookTarget);
    camera.fov = p.fov; camera.updateProjectionMatrix();
  } else {
    const k = 1 - Math.exp(-dt * 5.2);
    camPos.lerp(camTarget, k); camLook.lerp(lookTarget, k);
    camera.fov += (p.fov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
  camera.position.copy(camPos);
  // allow tiny FOV punch while dashing without moving camPos
  camera.fov += ((dashTimer > 0 ? 3.2 : 0) - (camera.fov - p.fov)) * Math.min(1, dt * 10);
  let sx = 0, sy = 0, sz = 0, lx = 0, ly = 0, lz = 0;
  if (shake > 0.002) {
    sx = (Math.random() - 0.5) * shake; sy = (Math.random() - 0.5) * shake * 0.75; sz = (Math.random() - 0.5) * shake;
    lx = (Math.random() - 0.5) * shake * 0.3; ly = (Math.random() - 0.5) * shake * 0.3; lz = (Math.random() - 0.5) * shake * 0.3;
  }
  camera.position.x += sx; camera.position.y += sy; camera.position.z += sz;
  camera.lookAt(camLook.x + lx, camLook.y + ly, camLook.z + lz);
  if (!snap) { shake *= Math.exp(-dt * 7.5); if (shake < 0.003) shake = 0; }
}

// ============================================================================
// Run lifecycle
// ============================================================================
function clearGiants() {
  for (const g of giants) {
    scene.remove(g.rig.root);
    disposeTelegraph(g.vis, scene);
  }
  giants.length = 0;
}

function resetSmoothies() {
  for (const s of smoothies) { s.active = false; s.mesh.visible = false; }
}

function resetPlayerLook() {
  playerRig.body.scale.set(1, 1, 1);
  playerRig.body.position.set(0, 0, 0);
  playerRig.body.rotation.set(0, 0, 0);
  playerRig.head.rotation.set(0, 0, 0);
  player.visible = true;
  player.position.y = 0;
}

function resetRun() {
  clearGiants();
  resetSmoothies();
  ghosts.clear();
  clearTimeout(announceTimer);
  dom.floatLayer.innerHTML = '';
  dom.announce.classList.remove('show');
  dom.countdown.classList.add('hidden');
  dom.countdown.classList.remove('pop', 'go');
  dom.damageFlash.classList.remove('on');
  dom.speedTint.classList.remove('on');
  dom.resultScreen.classList.add('hidden');
  dom.pauseScreen.classList.add('hidden');

  titleGroup.visible = false;
  resetPlayerLook();
  modeCfg = MODES[mode];
  maxHearts = modeCfg.hearts;
  hearts = maxHearts;
  buildHearts();
  score = 0; combo = 0; comboTimer = 0; comboMax = 1;
  gameTime = 0; remaining = DURATION; goT = 0; countdownT = 2.25; lastCount = null;
  dashCooldown = 0; dashTimer = 0; dashInvuln = 0; invuln = 0; scoreTick = 0; lastSecond = 0;
  spawnTimer = 0.8; smoothieTimer = 1.8; introStage = 0; forceNext = null; lastVariants = [];
  runStats = { near: 0, smoothies: 0, hits: 0 };
  runPhase = 0; shake = 0; endResult = null; endT = 0; overlayShown = false; confettiTimer = 0;
  pausedFrom = null;
  state = 'countdown';
  keys.clear(); resetJoystick();
  playerPos.set(0, 0, 5.4); vel.set(0, 0, 0); dashDir.set(0, -0, -1);
  player.rotation.y = Math.PI;

  hudCache.score = -1; hudCache.time = ''; hudCache.combo = -1; hudCache.comboShown = null; hudCache.smoothies = -1;
  hudCache.dashPct = -1; hudCache.dashReady = null; hudCache.urgent = null;
  dom.timer.classList.remove('urgent');
  dom.combo.classList.remove('show', 'bump');

  // starting smoothies
  spawnSmoothie(); spawnSmoothie();
  updateCamera(0, true);
  updateHUD();
}

function startRun() {
  audio.ensure();
  audio.setMuted(muted);
  audio.click();
  if (!dom.titleScreen.classList.contains('hidden')) {
    dom.titleScreen.classList.add('leaving');
    setTimeout(() => { dom.titleScreen.classList.add('hidden'); dom.titleScreen.classList.remove('leaving'); }, 300);
  }
  dom.hud.classList.remove('hidden');
  document.body.classList.add('in-game');
  resetRun();
  audio.startMusic();
}

function goTitle() {
  clearGiants();
  resetSmoothies();
  ghosts.clear();
  clearTimeout(announceTimer);
  dom.floatLayer.innerHTML = '';
  dom.announce.classList.remove('show');
  dom.hud.classList.add('hidden');
  document.body.classList.remove('in-game');
  dom.pauseScreen.classList.add('hidden');
  dom.resultScreen.classList.add('hidden');
  dom.countdown.classList.add('hidden');
  dom.damageFlash.classList.remove('on');
  dom.speedTint.classList.remove('on');
  dom.titleScreen.classList.remove('hidden', 'leaving');
  state = 'title';
  pausedFrom = null;
  keys.clear(); resetJoystick();
  resetPlayerLook();
  audio.stopMusic();
  titleGroup.visible = true;
  setMode(mode, true);
  layoutTitle();
  snapTitleCamera();
  updateTitle(0);
}

function beginPlaying() {
  if (state !== 'countdown') return;
  state = 'playing';
  countdownT = 0;
  gameTime = 0; remaining = DURATION; goT = 0.56; scoreTick = 0;
  spawnTimer = 0.8; smoothieTimer = 1.8;
  announce('SURVIVE 60 SECONDS!', 'teal');
}

function updateCountdown(dt) {
  countdownT -= dt;
  let n = 3;
  if (countdownT <= 0.35) n = 0; else if (countdownT <= 0.95) n = 1; else if (countdownT <= 1.55) n = 2;
  if (n !== lastCount) {
    lastCount = n;
    dom.countdown.textContent = n === 0 ? 'GO!' : String(n);
    dom.countdown.classList.remove('hidden', 'pop', 'go');
    void dom.countdown.offsetWidth;
    dom.countdown.classList.add('pop');
    if (n === 0) dom.countdown.classList.add('go');
    if (n > 0) audio.countdownTick(n);
    else { audio.countdownGo(); beginPlaying(); }
  }
  posePlayer(playerRig, { idle: 1, time: visualTime });
  player.position.set(playerPos.x, 0, playerPos.z);
  player.rotation.y = Math.PI;
}

function pauseGame() {
  if (state !== 'playing' && state !== 'countdown') return;
  pausedFrom = state;
  state = 'paused';
  keys.clear(); resetJoystick();
  audio.pauseMusic();
  dom.pauseScreen.classList.remove('hidden');
  setTimeout(() => { try { dom.resumeBtn.focus({ preventScroll: true }); } catch (_) {} }, 60);
}

function resumeGame() {
  if (state !== 'paused') return;
  state = pausedFrom || 'playing';
  pausedFrom = null;
  dom.pauseScreen.classList.add('hidden');
  audio.ensure();
  audio.startMusic();
  dom.pauseBtn.blur();
}

function triggerEnd(win) {
  if (state !== 'playing') return;
  state = 'ending';
  endT = 0; overlayShown = false;
  endResult = { win };
  keys.clear(); resetJoystick();
  if (dashTimer > 0) { dashTimer = 0; dom.speedTint.classList.remove('on'); }
  player.visible = true;
  dom.countdown.classList.add('hidden');
  combo = 0;
  if (win) {
    const bonus = Math.round(hearts * 250 * modeCfg.scoreMul);
    endResult.bonus = bonus;
    score += bonus;
    dom.speedTint.classList.remove('on');
    playerRig.body.scale.set(1, 1, 1);
    audio.finish(true);
    audio.pauseMusic();
    announce('SHIFT SURVIVED!', 'teal');
  } else {
    playerRig.body.scale.set(1.38, 0.17, 1.38);
    playerRig.body.position.y = 0.04;
    playerRig.body.rotation.x = 0;
    player.position.y = 0;
    audio.finish(false);
    audio.pauseMusic();
    announce(['SPLAT!', 'PANCKED!', 'OOF!', 'TIMBERRR!'][Math.floor(Math.random() * 4)], 'coral', 1200);
  }
}

function showResult() {
  const win = endResult.win;
  const prevBest = bests[mode];
  const isNewBest = score > prevBest;
  if (isNewBest) { bests[mode] = score; persistBests(); }

  dom.resultCard.classList.toggle('win', win);
  dom.resultCard.classList.toggle('lose', !win);
  dom.resultRibbon.textContent = win ? 'SHIFT SURVIVED!' : 'SHIFT OVER';
  dom.resultKicker.textContent = win ? 'CERTIFIED PLOP DODGER' : 'SHIFT REPORT';
  dom.resultTitle.textContent = win ? 'YOU SURVIVED!' : 'SQUISHED!';
  const loseLines = ['Three plops and you\'re pancake-flat.', 'The cushion has spoken.', 'Gravity: 1. You: 0.', 'That\'s gonna leave a mark on the pavement.'];
  const winLines = ['Sixty seconds. Zero pancake moments. Legendary.', 'You out-ran every last plop. The city cheers!', 'Not today, gravity. Not today.'];
  dom.resultCopy.textContent = win ? winLines[Math.floor(Math.random() * winLines.length)] : loseLines[Math.floor(Math.random() * loseLines.length)];
  dom.resultScore.textContent = score.toLocaleString('en-US');
  dom.newBest.classList.toggle('hidden', !isNewBest);
  dom.statTime.textContent = win ? '1:00' : fmtTime(gameTime);
  dom.statDodges.textContent = String(runStats.near);
  dom.statSmoothies.textContent = String(runStats.smoothies);
  dom.statCombo.textContent = 'x' + Math.max(1, comboMax);
  dom.resultModeLabel.textContent = modeCfg.label;
  dom.resultBest.textContent = bests[mode].toLocaleString('en-US');
  dom.titleModeLabel.textContent = modeCfg.label;
  dom.bestScore.textContent = bests[mode].toLocaleString('en-US');
  dom.resultScreen.classList.remove('hidden');
  setTimeout(() => { try { dom.againBtn.focus({ preventScroll: true }); } catch (_) {} }, 80);
}

// ============================================================================
// Player & input
// ============================================================================
function currentInput() {
  let x = 0, y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
  x += joy.x; y += joy.y;
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  return { x, y, len: Math.min(1, len) };
}

function tryDash() {
  if (state !== 'playing') return;
  if (dashTimer > 0) return;
  if (dashCooldown > 0) {
    audio.dashDenied();
    hudCache.dashDenied = visualTime;
    return;
  }
  const inp = currentInput();
  if (inp.len > 0.18) dashDir.set(inp.x, 0, inp.y).normalize();
  else dashDir.set(Math.sin(player.rotation.y), 0, Math.cos(player.rotation.y));
  dashTimer = DASH_TIME; dashCooldown = DASH_COOLDOWN; dashInvuln = 0.27;
  dom.speedTint.classList.add('on');
  audio.dash();
  if (navigator.vibrate) { try { navigator.vibrate(12); } catch (_) {} }
  ghosts.spawn(0x57fff0, 0.42);
  const ang = Math.atan2(-dashDir.z, -dashDir.x);
  particles.burst({
    pos: tmpV1.set(playerPos.x, 0.55, playerPos.z), count: 10, colors: [0x57fff0, 0xffffff, 0x27d6c4],
    speed: [2, 5.5], up: [0.4, 2], size: [0.18, 0.38], life: [0.25, 0.5], gravity: 4, drag: 2, radius: 0.25, flat: true, angle: ang, spread: 1.1,
  });
  // little teleport nudge feels snappier
  player.rotation.y = Math.atan2(dashDir.x, dashDir.z);
}

function dampAngle(cur, target, lambda, dt) {
  let diff = target - cur;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * (1 - Math.exp(-lambda * dt));
}

function updatePlayer(dt) {
  let dashing = false;
  if (dashTimer > 0) {
    dashing = true;
    dashTimer -= dt;
    if (dashTimer <= 0) { dashTimer = 0; vel.copy(dashDir).multiplyScalar(SPEED); dom.speedTint.classList.remove('on'); }
    playerPos.addScaledVector(dashDir, DASH_SPEED * dt);
    vel.copy(dashDir).multiplyScalar(SPEED * 1.35);
    runPhase += dt * 30;
    // afterimage every ~45 ms
    if (!playerRig._ghostT || visualTime - playerRig._ghostT > 0.045) {
      playerRig._ghostT = visualTime;
      ghosts.spawn(0x57fff0, 0.4);
    }
  } else {
    const inp = currentInput();
    targetVel.set(inp.x * SPEED, 0, inp.y * SPEED);
    vel.lerp(targetVel, 1 - Math.exp(-dt * 16));
    playerPos.addScaledVector(vel, dt);
    const sp = vel.length();
    if (sp > 0.3) {
      runPhase += dt * (5.5 + (sp / SPEED) * 11.5);
      player.rotation.y = dampAngle(player.rotation.y, Math.atan2(vel.x, vel.z), 14, dt);
    }
  }
  // arena bounds
  const r = Math.hypot(playerPos.x, playerPos.z);
  if (r > ARENA_LIMIT) {
    const k = ARENA_LIMIT / r;
    playerPos.x *= k; playerPos.z *= k;
    const nx = playerPos.x / ARENA_LIMIT, nz = playerPos.z / ARENA_LIMIT;
    const vn = vel.x * nx + vel.z * nz;
    if (vn > 0) { vel.x -= nx * vn; vel.z -= nz * vn; }
  }
  player.position.set(playerPos.x, 0, playerPos.z);

  const sp = vel.length();
  const ratio = clamp01(sp / SPEED);
  posePlayer(playerRig, { speed: Math.min(1.12, ratio), phase: runPhase, time: visualTime, dash: dashing ? 1 : 0, idle: 1 - ratio });
  // blinking while briefly invulnerable after a bonk
  if (invuln > 0 && dashTimer <= 0 && state === 'playing') {
    player.visible = Math.floor(visualTime * 22) % 2 === 0;
  } else if (state === 'playing') {
    player.visible = true;
  }
}

function updateCombo(dt) {
  if (comboTimer > 0) {
    comboTimer -= dt;
    if (comboTimer <= 0 && combo > 0) { combo = 0; comboTimer = 0; }
  }
}

// ============================================================================
// Giant spawning & lifecycle
// ============================================================================
function intervalFor(elapsed) {
  let base = 2.15;
  if (elapsed >= 51) base = 0.98;
  else if (elapsed >= 37) base = 1.25;
  else if (elapsed >= 21) base = 1.55;
  else if (elapsed >= 8) base = 1.82;
  return Math.max(0.74, base * modeCfg.spawnMul);
}

function activeBoss() { return giants.find((g) => g.key === 'bertha' && !g.done); }

function pickVariant() {
  let forced = forceNext;
  forceNext = null;
  if (forced) {
    if (forced === 'bertha' && activeBoss()) { /* one queen at a time */ } else return forced;
  }
  const stage = elapsedStage();
  let pool = [['tanya'], ['tanya', 'bubbles'], ['tanya', 'bubbles', 'mae'], ['tanya', 'bubbles', 'mae', 'bertha']][stage];
  if (pool.includes('bertha') && activeBoss()) pool = pool.filter((k) => k !== 'bertha');
  if (lastVariants.length) {
    const last = lastVariants[lastVariants.length - 1];
    const fresh = pool.filter((k) => k !== last);
    if (fresh.length) pool = fresh;
  }
  const weights = { tanya: 1.0, bubbles: 1.12, mae: 0.95, bertha: 0.82 };
  let total = 0;
  for (const k of pool) total += weights[k];
  let roll = Math.random() * total;
  for (const k of pool) { roll -= weights[k]; if (roll <= 0) return k; }
  return pool[0];
}

function elapsedStage() {
  if (gameTime < 8) return 0;
  if (gameTime < 21) return 1;
  if (gameTime < 37) return 2;
  return 3;
}

function updateStages() {
  if (introStage < 1 && gameTime >= 8) {
    introStage = 1; forceNext = 'bubbles'; spawnTimer = Math.min(spawnTimer, 0.35);
    announce('BUBBLES BONK JOINS THE PARTY!', 'pink');
  } else if (introStage < 2 && gameTime >= 21) {
    introStage = 2; forceNext = 'mae'; spawnTimer = Math.min(spawnTimer, 0.35);
    announce('MEGA MAE CRASHES IN!', 'purple');
  } else if (introStage < 3 && gameTime >= 37) {
    introStage = 3; forceNext = 'bertha'; spawnTimer = Math.min(spawnTimer, 0.4);
    announce('BIG BERTHA MEANS BUSINESS!', 'coral');
    audio.warnBoss();
  } else if (introStage < 4 && gameTime >= 51) {
    introStage = 4; spawnTimer = Math.min(spawnTimer, 0.45);
    announce('FINAL STRETCH — HOLD ON TIGHT!', '', 1800);
  }
}

function updateSpawning(dt) {
  spawnTimer -= dt;
  if (spawnTimer > 0) return;
  const maxActive = gameTime < 21 ? 3 : gameTime < 37 ? 4 : 5;
  if (giants.length >= maxActive) { spawnTimer = 0.3; return; }
  const key = pickVariant();
  if (!key) { spawnTimer = 0.4; return; }
  spawnGiant(key);
  lastVariants.push(key);
  if (lastVariants.length > 6) lastVariants.shift();
  spawnTimer = intervalFor(gameTime) * (key === 'bertha' ? 1.28 : 1);
}

function spawnGiant(key, forcedPos = null) {
  const v = GIANT_VARIANTS[key];
  let tx, tz;
  if (forcedPos) {
    tx = forcedPos.x; tz = forcedPos.z;
  } else {
    const lead = 0.32;
    tx = playerPos.x + vel.x * lead + (Math.random() - 0.5) * 0.35;
    tz = playerPos.z + vel.z * lead + (Math.random() - 0.5) * 0.35;
  }
  let rr = Math.hypot(tx, tz);
  const maxR = 14.2;
  if (rr > maxR) { tx *= maxR / rr; tz *= maxR / rr; rr = maxR; }
  const target = new THREE.Vector3(tx, 0, tz);
  const camDir = new THREE.Vector3(camera.position.x - tx, 0, camera.position.z - tz);
  if (camDir.lengthSq() < 0.01) camDir.set(0, 0, 1);
  camDir.normalize();
  const dirAway = camDir.clone().negate();
  const slideDist = 3.35;
  const sitRoot = target.clone().addScaledVector(dirAway, 0.28 * v.scale);
  const anchor = sitRoot.clone().addScaledVector(dirAway, slideDist);
  const enterStart = anchor.clone().addScaledVector(dirAway, 1.6 + 0.7 * v.scale);
  const exitEnd = sitRoot.clone().addScaledVector(dirAway, slideDist + 5.8);
  const rotBase = Math.atan2(-dirAway.x, -dirAway.z);
  const rotExit = Math.atan2(dirAway.x, dirAway.z);
  let rotDelta = rotExit - rotBase;
  while (rotDelta > Math.PI) rotDelta -= Math.PI * 2;
  while (rotDelta < -Math.PI) rotDelta += Math.PI * 2;
  if (Math.abs(rotDelta) < 0.01) rotDelta = Math.PI;

  const rig = createGiantRig(key);
  rig.root.position.copy(enterStart);
  rig.root.rotation.y = rotBase;
  scene.add(rig.root);
  const vis = createTelegraph(v);
  vis.ring.position.set(target.x, 0.09, target.z);
  vis.marker.position.set(target.x, 4.8, target.z);
  vis.plate.position.set(target.x, 7.0, target.z);
  vis.ring.visible = true; vis.marker.visible = true; vis.plate.visible = true;
  scene.add(vis.ring); scene.add(vis.marker); scene.add(vis.plate);
  if (v.boss) { vis.plate.scale.set(5.4, 1.18, 1); vis.marker.scale.set(1.8, 1.8, 1); }

  giants.push({
    key, variant: v, rig, target, anchor, sitRoot, enterStart, exitEnd, dirAway, camDir, rotBase, rotDelta,
    age: 0, warn: v.warn * modeCfg.warnMul, enterDur: v.enter, slamDur: 0.28, sitDur: v.sitTime, state: 'warn',
    a: 0, sitAge: 0, exitAge: 0, seed: Math.random() * Math.PI * 2, done: false, impactDone: false, vis,
  });
  audio.whoosh(v.boss);
}

function hideTelegraph(g) {
  g.vis.ring.visible = false; g.vis.marker.visible = false; g.vis.plate.visible = false;
}

function slamFx(g) {
  const v = g.variant, p = g.target;
  shockwaves.spawn(p.x, p.z, v.radius * 0.62, v.radius * 2.35, 0xfff2cf, 0.58, 0.82, 0.11);
  shockwaves.spawn(p.x, p.z, v.radius * 0.42, v.radius * 1.62, v.marker, 0.46, 0.66, 0.12);
  particles.burst({
    pos: tmpV1.set(p.x, 0.25, p.z), count: Math.round(18 + v.radius * 3), colors: [0xfff2cf, 0xffe1ba, 0xffcda8],
    speed: [3.5, 8 + v.radius], up: [0.5, 2.4], size: [0.5, 1.15], life: [0.45, 0.85], gravity: 1.2, drag: 2.3, radius: v.radius * 0.55,
  });
  particles.burst({
    pos: tmpV1.set(p.x, 0.5, p.z), count: 16 + Math.round(v.radius * 3), colors: v.sparks,
    speed: [5, 12 + v.radius], up: [4.5, 11], size: [0.22, 0.55], life: [0.45, 0.95], gravity: 13, drag: 1.3, radius: v.radius * 0.35,
  });
  audio.slam(v.boss);
  if (state === 'playing' || state === 'ending') {
    const d = Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
    shake = Math.max(shake, (0.22 + clamp01(1 - d / (v.radius + 12)) * 0.62) * (v.boss ? 1.3 : 1));
  }
}

function resolveImpact(g) {
  if (g.impactDone) return;
  g.impactDone = true;
  if (state !== 'playing') return;
  const v = g.variant;
  const dx = playerPos.x - g.target.x, dz = playerPos.z - g.target.z;
  const d = Math.hypot(dx, dz);
  const hitR = v.radius + 0.22;
  if (d <= hitR) {
    if (dashInvuln > 0 || dashTimer > 0) {
      giveNearMiss(g, true);
    } else if (invuln <= 0) {
      giveHit(g);
    }
  } else if (d <= hitR + 1.35) {
    giveNearMiss(g, false);
  }
}

function boostCombo() {
  combo = Math.min(9, combo + 1);
  comboTimer = 4.3;
  comboMax = Math.max(comboMax, combo);
}

function giveNearMiss(g, dashed) {
  runStats.near++;
  boostCombo();
  const pts = Math.round((dashed ? 35 : 25) * combo * modeCfg.scoreMul);
  score += pts;
  floatText(tmpV1.set(g.target.x, 2.4, g.target.z), dashed ? `DASHED THROUGH! +${pts}` : `TOO CLOSE! +${pts}`, 'good');
  audio.nearMiss();
  popEl(dom.scoreCard);
  if (navigator.vibrate && !dashed) { try { navigator.vibrate(8); } catch (_) {} }
}

function giveHit(g) {
  hearts = Math.max(0, hearts - 1);
  runStats.hits++;
  const lostIndex = hearts;
  combo = 0; comboTimer = 0;
  invuln = 1.35;
  shake = Math.max(shake, 0.95);
  flashDamage();
  audio.hit();
  if (navigator.vibrate) { try { navigator.vibrate(70); } catch (_) {} }
  syncHearts(lostIndex);
  floatText(tmpV1.set(playerPos.x, 2.5, playerPos.z), ['SPLAT!', 'BONK!', 'PANCKED!', 'OOF!'][Math.floor(Math.random() * 4)], 'bad');
  particles.burst({
    pos: tmpV1.set(playerPos.x, 1.0, playerPos.z), count: 14, colors: [0xff5d73, 0xffd23f, 0xffffff],
    speed: [3, 8], up: [3, 8], size: [0.2, 0.46], life: [0.35, 0.7], gravity: 13, drag: 1.3, radius: 0.25,
  });
  if (hearts <= 0) triggerEnd(false);
}

function updateGiants(dt) {
  for (let i = giants.length - 1; i >= 0; i--) {
    const g = giants[i];
    const v = g.variant, root = g.rig.root;
    g.age += dt;
    g.vis.uniforms.uTime.value = visualTime + g.seed;
    const pose = { time: visualTime + g.seed };

    if (g.state === 'warn') {
      const prog = clamp01(g.age / g.warn);
      const u = g.vis.uniforms;
      u.uProgress.value = prog;
      u.uPulse.value = prog > 0.72 ? 1 : 0.32;
      u.uAlpha.value = clamp01(g.age / 0.18);
      const baseScale = v.boss ? 1.8 : 1.55;
      const ms = baseScale * (1 + 0.07 * Math.sin(visualTime * 9 + g.seed) + 0.22 * prog);
      g.vis.marker.scale.set(ms, ms, 1);
      g.vis.ring.position.set(g.target.x, 0.09, g.target.z);
      g.vis.ring.scale.setScalar(v.radius);
      g.vis.marker.position.set(g.target.x, 4.8 + Math.sin(visualTime * 3 + g.seed) * 0.22 + prog * 0.25, g.target.z);
      g.vis.plate.position.set(g.target.x, 7.0, g.target.z);

      if (g.age < g.enterDur) {
        const t = clamp01(g.age / g.enterDur);
        const e = 1 - Math.pow(1 - t, 2.2);
        root.position.lerpVectors(g.enterStart, g.anchor, e);
        pose.walk = 1; pose.phase = g.age * 15;
      } else {
        root.position.copy(g.anchor);
        const raiseT = Math.sin(clamp01((prog - 0.52) / 0.26) * Math.PI / 2);
        pose.akimbo = (v.boss ? 0.25 : 0.9) * (1 - raiseT);
        pose.aim = raiseT;
        pose.sit = raiseT * 0.07;
        pose.sway = Math.sin(g.age * 12 + g.seed) * 0.07 * raiseT;
        pose.tilt = Math.sin(g.age * 12 + g.seed + 1) * 0.035 * raiseT;
        pose.headTilt = Math.sin(visualTime * 2 + g.seed) * 0.03 + (1 - raiseT) * Math.sin(g.seed) * 0.05;
        pose.lookY = Math.sin(visualTime * 1.3 + g.seed) * 0.07;
        pose.torsoTwist = Math.sin(g.age * 12 + g.seed) * 0.035 * raiseT;
      }
      if (prog >= 1) {
        g.state = 'slam'; g.a = 0;
        audio.whoosh(v.boss);
        u.uPulse.value = 1;
      }
    } else if (g.state === 'slam') {
      g.a = Math.min(1, g.a + dt / g.slamDur);
      const e = g.a * g.a;
      root.position.lerpVectors(g.anchor, g.sitRoot, e);
      pose.sit = e; pose.walk = 0;
      g.vis.uniforms.uProgress.value = 1; g.vis.uniforms.uAlpha.value = 1; g.vis.uniforms.uPulse.value = 1;
      const ms = (v.boss ? 1.8 : 1.55) * (1.22 + 0.11 * Math.sin(visualTime * 26));
      g.vis.marker.scale.set(ms, ms, 1);
      g.vis.marker.position.set(g.target.x, 4.8 + Math.sin(visualTime * 22) * 0.1, g.target.z);
      if (g.a >= 1) {
        g.state = 'sit'; g.sitAge = 0;
        root.position.copy(g.sitRoot);
        hideTelegraph(g);
        slamFx(g);
        resolveImpact(g);
      }
    } else if (g.state === 'sit') {
      g.sitAge += dt;
      const st = g.sitAge;
      root.position.copy(g.sitRoot);
      pose.sit = 1;
      const decay = Math.exp(-st * 4.2);
      pose.bounce = Math.abs(Math.sin(st * 15)) * 0.17 * decay;
      pose.tilt = Math.sin(st * 15) * 0.028 * Math.exp(-st * 3.2);
      pose.headTilt = Math.sin(st * 7 + 0.5) * 0.055 * Math.exp(-st * 2.2);
      pose.lookY = 0;
      if (st >= g.sitDur) { g.state = 'exit'; g.exitAge = 0; g.age = 0; }
    } else if (g.state === 'exit') {
      g.exitAge += dt;
      const et = g.exitAge;
      const standT = clamp01(et / 0.3);
      const standE = standT * standT * (3 - 2 * standT);
      pose.sit = 1 - standE;
      const turnT = clamp01((et - 0.26) / 0.4);
      const turnE = turnT * turnT * (3 - 2 * turnT);
      root.rotation.y = g.rotBase + g.rotDelta * turnE;
      root.position.copy(g.sitRoot);
      if (et > 0.58) {
        const walkT = clamp01((et - 0.58) / 0.94);
        const we = walkT * (2 - walkT);
        root.position.lerpVectors(g.sitRoot, g.exitEnd, we);
        pose.walk = 1; pose.phase = (et - 0.58) * 14;
      }
      if (et >= 1.55) g.done = true;
    }

    poseGiant(g.rig, pose);

    if (g.done) {
      scene.remove(root);
      disposeTelegraph(g.vis, scene);
      giants.splice(i, 1);
    }
  }
}

// ============================================================================
// Smoothies
// ============================================================================
function pickSmoothieSpot() {
  let best = { x: 0, z: -6 }, bestScore = -1;
  for (let i = 0; i < 28; i++) {
    const a = Math.random() * Math.PI * 2;
    const rr = 3.2 + Math.sqrt(Math.random()) * 10.9;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    let s = Math.min(9, Math.hypot(x - playerPos.x, z - playerPos.z));
    for (const o of smoothies) if (o.active) s = Math.min(s, Math.hypot(x - o.pos.x, z - o.pos.z) * 1.15);
    for (const g of giants) {
      if (g.state === 'warn' || g.state === 'slam') s = Math.min(s, Math.max(0, Math.hypot(x - g.target.x, z - g.target.z) - g.variant.radius - 1.2));
    }
    if (s > bestScore) { bestScore = s; best = { x, z }; }
    if (s > 3.2) break;
  }
  return best;
}

function spawnSmoothie() {
  const s = smoothies.find((it) => !it.active);
  if (!s) return;
  const p = pickSmoothieSpot();
  s.active = true; s.age = 0; s.phase = Math.random() * Math.PI * 2;
  s.pos.set(p.x, 0, p.z);
  s.mesh.position.set(p.x, 0.12, p.z);
  s.mesh.rotation.y = Math.random() * Math.PI * 2;
  s.mesh.visible = true;
}

function updateSmoothieVisuals(dt) {
  for (const s of smoothies) {
    if (!s.active) continue;
    s.age += dt;
    const t = visualTime + s.phase;
    const scaleIn = s.age < 0.28 ? 0.2 + 0.8 * (1 - Math.pow(1 - s.age / 0.28, 2)) : 1;
    s.mesh.scale.setScalar(1.05 * scaleIn * (1 + 0.03 * Math.sin(t * 4)));
    s.mesh.position.set(s.pos.x, 0.15 + Math.sin(t * 2.6) * 0.15, s.pos.z);
    s.mesh.rotation.y += dt * 1.7;
    const halo = s.mesh.userData.halo, halo2 = s.mesh.userData.halo2;
    if (halo) { halo.scale.setScalar(1 + 0.09 * Math.sin(t * 3.4)); halo.material.opacity = 0.52 + 0.16 * Math.sin(t * 3.4); }
    if (halo2) { halo2.scale.setScalar(1 + 0.14 * Math.sin(t * 2.6 + 1)); }
  }
}

function collectSmoothie(s, index) {
  s.active = false;
  s.mesh.visible = false;
  runStats.smoothies++;
  boostCombo();
  dashCooldown = 0; // a fresh sip refreshes your dash
  const pts = Math.round(50 * combo * modeCfg.scoreMul);
  score += pts;
  floatText(tmpV1.set(s.pos.x, 2.2, s.pos.z), `SIP! +${pts}`, 'sip');
  popEl(dom.smoothieCard);
  popEl(dom.scoreCard);
  shockwaves.spawn(s.pos.x, s.pos.z, 0.42, 1.45, 0xffe27a, 0.38, 0.62, 0.12);
  particles.burst({
    pos: tmpV1.set(s.pos.x, 1.15, s.pos.z), count: 18, colors: [0xff6fb5, 0x27d6c4, 0xffe27a, 0xffffff],
    speed: [2.5, 7.5], up: [3, 9], size: [0.2, 0.48], life: [0.4, 0.8], gravity: 11, drag: 1.4, radius: 0.25,
  });
  audio.pickup(combo);
  if (navigator.vibrate) { try { navigator.vibrate(10); } catch (_) {} }
  // every fifth smoothie patches you up
  if (hearts < maxHearts && runStats.smoothies % 5 === 0) {
    hearts++;
    syncHearts(-1);
    floatText(tmpV1.set(playerPos.x, 2.8, playerPos.z), 'SECOND WIND! +♥', 'good');
  }
}

function updateSmoothies(dt) {
  smoothieTimer -= dt;
  if (smoothieTimer <= 0) {
    if (smoothies.filter((s) => s.active).length < 3) spawnSmoothie();
    smoothieTimer = Math.max(1.75, 2.9 - gameTime * 0.012);
  }
  for (let i = 0; i < smoothies.length; i++) {
    const s = smoothies[i];
    if (!s.active) continue;
    const dx = s.pos.x - playerPos.x, dz = s.pos.z - playerPos.z;
    if (dx * dx + dz * dz < 1.15 * 1.15) collectSmoothie(s, i);
  }
}

// ============================================================================
// Confetti
// ============================================================================
const CONFETTI_COLORS = [0xffd23f, 0xff5d73, 0x27d6c4, 0xff79b8, 0x9b6dff, 0xffffff, 0xc5f36a];
function updateWinConfetti(dt) {
  if (!endResult || !endResult.win || endT > 2.9) return;
  confettiTimer -= dt;
  if (confettiTimer > 0) return;
  confettiTimer = 0.11;
  for (let k = 0; k < 3; k++) {
    const c = new THREE.Color(CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0]);
    particles.spawnOne(
      playerPos.x + (Math.random() - 0.5) * 15, 12 + Math.random() * 3, playerPos.z - 4 + (Math.random() - 0.5) * 14,
      (Math.random() - 0.5) * 3.2, -1 + Math.random() * 2.4, (Math.random() - 0.5) * 3.2,
      c.r, c.g, c.b, 0.24 + Math.random() * 0.22, 2.3 + Math.random() * 0.6, 3.2, 0.9
    );
  }
}

// ============================================================================
// Main update / render
// ============================================================================
function update(dt) {
  visualTime += dt;
  if (state === 'paused') return;
  particles.update(dt);
  shockwaves.update(dt);
  ghosts.update(dt);

  if (state === 'title') {
    updateTitle(dt);
    return;
  }

  updateCamera(dt, false);
  updateSmoothieVisuals(dt);

  if (state === 'countdown') {
    updateCountdown(dt);
    if (state === 'countdown') { updateHUD(); return; }
  }

  if (state === 'playing') {
    gameTime += dt;
    remaining = Math.max(0, DURATION - gameTime);
    dashCooldown = Math.max(0, dashCooldown - dt);
    dashInvuln = Math.max(0, dashInvuln - dt);
    invuln = Math.max(0, invuln - dt);
    if (goT > 0) { goT -= dt; if (goT <= 0) dom.countdown.classList.add('hidden'); }
    updatePlayer(dt);
    updateStages();
    updateSpawning(dt);
    updateSmoothies(dt);
    updateCombo(dt);
    scoreTick += dt;
    while (scoreTick >= 1) { scoreTick -= 1; score += Math.round(5 * modeCfg.scoreMul); }
    if (remaining <= 0) triggerEnd(true);
    updateGiants(dt);
  } else if (state === 'ending' || state === 'result') {
    if (state === 'ending') endT += dt;
    else { endT += dt; }
    if (endResult && endResult.win) {
      const jump = Math.min(endT, 1.35);
      player.position.y = Math.abs(Math.sin(jump * 7.2)) * 0.58 * Math.max(0, 1 - endT * 0.5);
      posePlayer(playerRig, { idle: 1, time: visualTime });
      updateWinConfetti(dt);
    }
    updateGiants(dt);
    if (state === 'ending' && endT >= 0.82) {
      overlayShown = true;
      state = 'result';
      showResult();
    }
  }
  updateHUD();
}

let lastTime = 0;
const dbSize = new THREE.Vector2();

function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.max(0, (now - lastTime) / 1000);
  lastTime = now;
  if (raw > 0 && raw < 0.4) fpsEstimate += (1 / raw - fpsEstimate) * 0.05;
  const dt = Math.min(raw, 0.05);
  try { update(dt); } catch (err) { console.error(err); }
  renderer.getDrawingBufferSize(dbSize);
  particles.setScale(dbSize.y, camera.fov);
  renderer.render(scene, camera);
}

function onResize() {
  if (!renderer) return;
  W = window.innerWidth; H = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarse ? 1.75 : 2));
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  if (state === 'title') { layoutTitle(); snapTitleCamera(); }
  else { updateCamera(0, true); }
}

// ============================================================================
// UI wiring
// ============================================================================
function resetJoystick() {
  joy.x = 0; joy.y = 0; joy.active = false; joy.id = null;
  if (dom.joyKnob) dom.joyKnob.style.transform = 'translate(0px, 0px)';
}

function updateJoystick(e) {
  const r = dom.joystick.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const max = r.width * 0.34;
  const len = Math.hypot(dx, dy);
  if (len > max) { dx *= max / len; dy *= max / len; }
  joy.x = dx / max; joy.y = dy / max;
  dom.joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
}

function setupUI() {
  dom.modePills.forEach((pill) => pill.addEventListener('click', () => setMode(pill.dataset.mode)));
  dom.startBtn.addEventListener('click', () => { startRun(); });
  dom.pauseBtn.addEventListener('click', (e) => { e.currentTarget.blur(); pauseGame(); });
  dom.muteBtn.addEventListener('click', (e) => { e.currentTarget.blur(); toggleMute(); });
  dom.resumeBtn.addEventListener('click', () => { resumeGame(); });
  dom.restartBtnPause.addEventListener('click', () => {
    dom.pauseScreen.classList.add('hidden'); pausedFrom = null;
    startRun();
  });
  dom.quitBtn.addEventListener('click', () => { goTitle(); });
  dom.againBtn.addEventListener('click', () => { startRun(); });
  dom.titleBtn.addEventListener('click', () => { goTitle(); });
  dom.resultScreen.addEventListener('pointerdown', (e) => { if (e.target === dom.resultScreen && state === 'result') { /* modal stays until choice */ } });

  // keyboard
  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
    if (e.repeat) return;
    if (code === 'KeyP' || code === 'Escape') {
      if (state === 'playing' || state === 'countdown' || state === 'paused') togglePauseKey();
      return;
    }
    if (code === 'KeyM') { toggleMute(); return; }
    if (state === 'title') {
      if (code === 'Enter' && !e.target.closest('button')) startRun();
      return;
    }
    if (state !== 'playing') return;
    if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') { tryDash(); return; }
    keys.add(code);
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); });
  window.addEventListener('blur', () => { keys.clear(); resetJoystick(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (state === 'playing' || state === 'countdown')) pauseGame();
  });
  dom.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // touch joystick
  dom.joystick.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (joy.active) return;
    joy.active = true; joy.id = e.pointerId;
    try { dom.joystick.setPointerCapture(e.pointerId); } catch (_) {}
    updateJoystick(e);
  });
  dom.joystick.addEventListener('pointermove', (e) => {
    if (!joy.active || e.pointerId !== joy.id) return;
    e.preventDefault();
    updateJoystick(e);
  });
  const endJoy = (e) => { if (e.pointerId === joy.id) resetJoystick(); };
  dom.joystick.addEventListener('pointerup', endJoy);
  dom.joystick.addEventListener('pointercancel', endJoy);
  dom.joystick.addEventListener('lostpointercapture', endJoy);

  // dash button
  dom.dashBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (state !== 'playing') return;
    dom.dashBtn.classList.add('pressed');
    setTimeout(() => dom.dashBtn.classList.remove('pressed'), 130);
    tryDash();
  });
  dom.dashBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  // prevent pinch-zoom / double-tap zoom on iOS Safari
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
}

function togglePauseKey() {
  if (state === 'paused') resumeGame(); else pauseGame();
}

init();

import * as THREE from '../vendor/three.module.js';

const easeOut = (t) => 1 - Math.pow(1 - t, 3);

// ------------------------------------------------------------------ point sprite particles
export class Particles {
  constructor(scene, capacity = 460) {
    this.cap = capacity;
    this.cursor = 0;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 4);
    this.size = new Float32Array(capacity);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.baseSize = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) this.pos[i * 3 + 1] = -999;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 900 } },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute vec4 aColor;
        varying vec4 vColor;
        uniform float uScale;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.1, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying vec4 vColor;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          float a = smoothstep(0.5, 0.16, d);
          float core = smoothstep(0.24, 0.0, d);
          if (a <= 0.002) discard;
          gl_FragColor = vec4(vColor.rgb + core * 0.18, vColor.a * a);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.geometry = geo;
  }

  setScale(bufferHeight, cameraFov) {
    // aSize is in world units; convert to pixels at 1 unit depth
    this.material.uniforms.uScale.value = bufferHeight / (2 * Math.tan(THREE.MathUtils.degToRad(cameraFov) / 2));
  }

  spawnOne(x, y, z, vx, vy, vz, r, g, b, size, life, gravity = 12, drag = 1.4) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.cap;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = 1;
    this.baseSize[i] = size; this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.gravity[i] = gravity; this.drag[i] = drag;
  }

  /** colors: array of THREE.Color or hex numbers */
  burst({ pos, count = 24, colors = [0xffd23f, 0xffffff], speed = [4, 11], up = [2, 7], size = [0.22, 0.55], life = [0.4, 0.85], gravity = 13, drag = 1.5, radius = 0.4, flat = false, angle = null, spread = Math.PI * 2 }) {
    const cols = colors.map((c) => (c.isColor ? c : new THREE.Color(c)));
    for (let k = 0; k < count; k++) {
      const a = angle !== null ? angle + (Math.random() - 0.5) * spread : Math.random() * Math.PI * 2;
      const sp = speed[0] + Math.random() * (speed[1] - speed[0]);
      const c = cols[(Math.random() * cols.length) | 0];
      const rr = Math.random() * radius;
      this.spawnOne(
        pos.x + Math.cos(a) * rr, pos.y + Math.random() * 0.3, pos.z + Math.sin(a) * rr,
        Math.cos(a) * sp, flat ? (Math.random() - 0.3) * 1.2 : up[0] + Math.random() * (up[1] - up[0]), Math.sin(a) * sp,
        c.r, c.g, c.b, size[0] + Math.random() * (size[1] - size[0]), life[0] + Math.random() * (life[1] - life[0]), gravity, drag
      );
    }
  }

  update(dt) {
    const { pos, vel, life, maxLife, size, baseSize, col, gravity, drag } = this;
    for (let i = 0; i < this.cap; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) { size[i] = 0; col[i * 4 + 3] = 0; pos[i * 3 + 1] = -999; continue; }
      const k = Math.exp(-drag[i] * dt);
      vel[i * 3] *= k; vel[i * 3 + 1] = vel[i * 3 + 1] * k - gravity[i] * dt; vel[i * 3 + 2] *= k;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] < 0.08 && gravity[i] > 0) { pos[i * 3 + 1] = 0.08; vel[i * 3 + 1] *= -0.32; }
      const t = life[i] / maxLife[i];
      col[i * 4 + 3] = Math.min(1, t * 2.4);
      size[i] = baseSize[i] * (0.55 + 0.45 * Math.min(1, t * 2.2));
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ expanding ground rings
export class Shockwaves {
  constructor(scene, count = 7) {
    this.pool = [];
    const geo = new THREE.RingGeometry(0.80, 1.0, 64);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.renderOrder = 3;
      scene.add(mesh);
      this.pool.push({ mesh, mat, life: 0, dur: 0, r0: 1, r1: 2, alpha: 1, active: false });
    }
    this.cursor = 0;
  }

  spawn(x, z, r0, r1, color = 0xffe27a, dur = 0.5, alpha = 0.85, y = 0.1) {
    const e = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    e.active = true; e.life = dur; e.dur = dur; e.r0 = r0; e.r1 = r1; e.alpha = alpha;
    e.mesh.visible = true; e.mesh.position.set(x, y, z); e.mesh.scale.setScalar(r0);
    e.mat.color.set(color); e.mat.opacity = alpha;
  }

  update(dt) {
    for (const e of this.pool) {
      if (!e.active) continue;
      e.life -= dt;
      if (e.life <= 0) { e.active = false; e.mesh.visible = false; continue; }
      const t = 1 - e.life / e.dur;
      const r = e.r0 + (e.r1 - e.r0) * easeOut(t);
      e.mesh.scale.setScalar(r);
      e.mat.opacity = e.alpha * Math.pow(1 - t, 1.6);
    }
  }
}

// ------------------------------------------------------------------ dash afterimages
export class GhostTrail {
  constructor(scene, root, max = 7) {
    this.scene = scene; this.root = root; this.max = max;
    this.items = [];
  }

  spawn(color = 0x57fff0, opacity = 0.42) {
    if (this.items.length >= this.max) {
      const old = this.items.shift();
      this.scene.remove(old.mesh);
      old.mesh.traverse((o) => { if (o.isMesh) o.material.dispose(); });
    }
    const ghost = this.root.clone(true);
    ghost.traverse((o) => {
      if (o.isMesh) {
        if (o.isInstancedMesh) { o.visible = false; return; }
        o.material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
        o.castShadow = false; o.receiveShadow = false;
      }
    });
    ghost.position.copy(this.root.position);
    ghost.quaternion.copy(this.root.quaternion);
    ghost.scale.copy(this.root.scale);
    this.scene.add(ghost);
    this.items.push({ mesh: ghost, life: 0.24, dur: 0.24, base: opacity });
  }

  clear() {
    for (const it of this.items) {
      this.scene.remove(it.mesh);
      it.mesh.traverse((o) => { if (o.isMesh) o.material.dispose(); });
    }
    this.items.length = 0;
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      if (it.life <= 0) {
        this.scene.remove(it.mesh);
        it.mesh.traverse((o) => { if (o.isMesh) o.material.dispose(); });
        this.items.splice(i, 1);
      } else {
        const a = it.life / it.dur;
        it.mesh.traverse((o) => { if (o.isMesh) o.material.opacity = it.base * a * a; });
      }
    }
  }
}

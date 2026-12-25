// All audio is synthesized with the Web Audio API — no sample files needed.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.muted = false;
    this.musicOn = false;
    this.timer = null;
    this.step = 0;
    this.nextTime = 0;
    this.noiseBuffer = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.72;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      this.master.connect(comp).connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.0001;
      this.musicBus.connect(this.master);
      // 2 seconds of white noise, reused by every noise-based sound
      const len = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    } catch (err) {
      console.warn('Audio unavailable', err);
      this.ctx = null;
      return false;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(muted ? 0 : 0.72, t, 0.025);
  }

  // ------------------------------------------------------------------ primitives
  tone({ f0 = 440, f1 = f0, type = 'sine', dur = 0.2, vol = 0.25, delay = 0, attack = 0.008, bus = 'sfx', filter = null, detune = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    if (detune) osc.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (filter) {
      const f = this.ctx.createBiquadFilter();
      f.type = filter.type || 'lowpass';
      f.frequency.setValueAtTime(filter.f0 || 800, t);
      if (filter.f1) f.frequency.exponentialRampToValueAtTime(filter.f1, t + dur);
      f.Q.value = filter.q || 0.7;
      node.connect(f);
      node = f;
    }
    node.connect(g).connect(bus === 'music' ? this.musicBus : this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  noise({ dur = 0.15, vol = 0.2, type = 'bandpass', f0 = 1200, f1 = f0, q = 0.9, delay = 0, attack = 0.005, bus = 'sfx' }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus === 'music' ? this.musicBus : this.sfxBus);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.03);
  }

  // ------------------------------------------------------------------ UI / gameplay SFX
  click() { this.tone({ f0: 620, f1: 840, type: 'triangle', dur: 0.07, vol: 0.18 }); }
  select() { this.tone({ f0: 520, f1: 720, type: 'triangle', dur: 0.08, vol: 0.16 }); }
  countdownTick(n) {
    this.tone({ f0: 360 + n * 75, type: 'square', dur: 0.11, vol: 0.11, filter: { type: 'lowpass', f0: 1500 } });
    this.tone({ f0: 720 + n * 150, type: 'triangle', dur: 0.14, vol: 0.14 });
  }
  countdownGo() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone({ f0: f, type: 'triangle', dur: 0.34, vol: 0.16, delay: i * 0.045 }));
    this.noise({ dur: 0.22, vol: 0.1, f0: 5000, f1: 9000, type: 'highpass' });
  }
  dash() {
    this.noise({ dur: 0.2, vol: 0.22, f0: 500, f1: 4200, q: 1.2 });
    this.tone({ f0: 180, f1: 760, type: 'sawtooth', dur: 0.18, vol: 0.1, filter: { type: 'lowpass', f0: 1800 } });
  }
  dashDenied() { this.tone({ f0: 160, f1: 110, type: 'square', dur: 0.08, vol: 0.05, filter: { type: 'lowpass', f0: 700 } }); }
  windup() { this.tone({ f0: 220, f1: 440, type: 'sine', dur: 0.32, vol: 0.06, attack: 0.12 }); }
  whoosh(strong = false) { this.noise({ dur: strong ? 0.38 : 0.28, vol: strong ? 0.18 : 0.12, f0: 240, f1: 1600, q: 1.1, attack: 0.1 }); }
  slam(strong = false) {
    const v = strong ? 1.25 : 1;
    this.tone({ f0: strong ? 130 : 115, f1: 34, type: 'sine', dur: 0.52, vol: 0.62 * v, attack: 0.004 });
    this.tone({ f0: 70, f1: 42, type: 'triangle', dur: 0.38, vol: 0.3 * v, attack: 0.004 });
    this.noise({ dur: 0.3, vol: 0.34 * v, type: 'lowpass', f0: 1400, f1: 180, q: 0.8 });
    this.noise({ dur: 0.12, vol: 0.12, type: 'highpass', f0: 3500 });
    // rubbery cartoon boing-boing
    this.tone({ f0: 150, f1: 70, type: 'sine', dur: 0.32, vol: 0.18 * v, delay: 0.08, attack: 0.02 });
    this.tone({ f0: 100, f1: 56, type: 'sine', dur: 0.38, vol: 0.12 * v, delay: 0.2, attack: 0.02 });
  }
  nearMiss() {
    this.tone({ f0: 660, f1: 990, type: 'triangle', dur: 0.11, vol: 0.16 });
    this.tone({ f0: 990, f1: 1320, type: 'triangle', dur: 0.14, vol: 0.14, delay: 0.075 });
  }
  pickup(combo = 1) {
    const base = 620 + Math.min(combo, 8) * 48;
    [1, 1.26, 1.5, 2].forEach((m, i) => this.tone({ f0: base * m, type: 'triangle', dur: 0.16, vol: 0.15, delay: i * 0.055 }));
    this.noise({ dur: 0.18, vol: 0.05, type: 'highpass', f0: 6000 });
  }
  hit() {
    this.tone({ f0: 240, f1: 58, type: 'sawtooth', dur: 0.4, vol: 0.22, filter: { type: 'lowpass', f0: 1100, f1: 200 } });
    this.tone({ f0: 130, f1: 42, type: 'sine', dur: 0.42, vol: 0.42 });
    this.noise({ dur: 0.28, vol: 0.26, type: 'bandpass', f0: 900, f1: 250, q: 0.8 });
  }
  warnBoss() {
    [0, 0.22, 0.44, 0.66].forEach((d, i) => this.tone({ f0: i % 2 ? 392 : 523, type: 'square', dur: 0.16, vol: 0.07, delay: d, filter: { type: 'lowpass', f0: 1300 } }));
  }
  finish(win) {
    if (win) {
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => {
        this.tone({ f0: f, type: 'triangle', dur: 0.4, vol: 0.2, delay: i * 0.095 });
        this.tone({ f0: f / 2, type: 'sine', dur: 0.34, vol: 0.1, delay: i * 0.095 });
      });
      this.noise({ dur: 0.5, vol: 0.06, type: 'highpass', f0: 5000, delay: 0.1 });
    } else {
      [392, 349, 294, 247, 196].forEach((f, i) => this.tone({ f0: f, f1: f * 0.94, type: 'triangle', dur: 0.42, vol: 0.18, delay: i * 0.15 }));
      this.tone({ f0: 98, f1: 49, type: 'sine', dur: 0.9, vol: 0.3, delay: 0.3 });
    }
  }

  // ------------------------------------------------------------------ music loop
  startMusic() {
    if (!this.ensure()) return;
    this.musicOn = true;
    const t = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setValueAtTime(Math.max(0.0001, this.musicBus.gain.value), t);
    this.musicBus.gain.setTargetAtTime(0.5, t, 0.12);
    this.nextTime = Math.max(this.nextTime, t + 0.08);
    if (!this.timer) this.timer = setInterval(() => this.scheduler(), 25);
  }

  pauseMusic() {
    if (!this.ctx) return;
    this.musicOn = false;
    const t = this.ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setTargetAtTime(0.0001, t, 0.06);
  }

  stopMusic() {
    this.pauseMusic();
    this.step = 0;
  }

  scheduler() {
    if (!this.ctx || !this.musicOn) return;
    if (this.nextTime < this.ctx.currentTime - 0.2) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < this.ctx.currentTime + 0.13) {
      this.scheduleStep(this.step, this.nextTime);
      this.step = (this.step + 1) % 64;
      this.nextTime += 60 / 114 / 4;
    }
  }

  scheduleStep(step, time) {
    const delay = Math.max(0, time - this.ctx.currentTime);
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const bus = 'music';
    const chords = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]];
    const roots = [36, 33, 29, 31];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

    // drums
    if ([0, 6, 8, 10].includes(s) || (bar === 3 && s === 14)) this.kick(time);
    if (s === 4 || s === 12) this.clap(time);
    if (s % 2 === 0) this.hat(time, s % 4 === 0 ? 0.085 : 0.055, 0.035);
    if (s === 7 || s === 15) this.hat(time, 0.06, 0.12);
    if (s % 4 === 2) this.noise({ dur: 0.045, vol: 0.035, type: 'highpass', f0: 6500, delay, bus });

    // bass — bouncy 8ths with octave pops
    if (s % 2 === 0) {
      const offs = [0, 0, 12, 7, 0, 12, 7, 12][s / 2];
      const m = roots[bar] + offs;
      this.tone({ f0: mtof(m), type: 'triangle', dur: 0.2, vol: 0.22, delay, attack: 0.008, bus, filter: { type: 'lowpass', f0: 520, q: 1.2 } });
      this.tone({ f0: mtof(m) * 1.003, type: 'square', dur: 0.14, vol: 0.035, delay, bus, filter: { type: 'lowpass', f0: 380 } });
    }

    // offbeat chord stabs
    if ([3, 6, 11, 14].includes(s)) {
      const chord = chords[bar];
      const notes = s === 11 ? chord.slice(1, 3) : [chord[1], chord[2], chord[3]];
      notes.forEach((m) => this.tone({ f0: mtof(m), type: 'triangle', dur: 0.17, vol: 0.058, delay, bus, attack: 0.015 }));
    }

    // plucky pentatonic melody, two-bar phrase
    const motifA = { 0: 76, 3: 79, 6: 81, 10: 79, 12: 76, 14: 74 };
    const motifB = { 0: 72, 2: 76, 6: 79, 8: 81, 11: 84, 14: 79 };
    const phrase = bar % 2 === 0 ? motifA : motifB;
    if (phrase[s] !== undefined && (bar === 1 || bar === 3 ? s !== 8 : true)) {
      const m = phrase[s];
      this.tone({ f0: mtof(m), type: 'triangle', dur: 0.24, vol: 0.075, delay, bus, attack: 0.004 });
      this.tone({ f0: mtof(m) * 2, type: 'sine', dur: 0.14, vol: 0.03, delay, bus });
    }
    if (bar === 2 && s === 0) {
      this.tone({ f0: mtof(84), type: 'sine', dur: 0.4, vol: 0.04, delay, bus });
    }
  }

  kick(time) {
    if (!this.ctx) return;
    const delay = Math.max(0, time - this.ctx.currentTime);
    this.tone({ f0: 145, f1: 44, type: 'sine', dur: 0.2, vol: 0.34, delay, bus: 'music', attack: 0.003 });
    this.noise({ dur: 0.025, vol: 0.05, type: 'lowpass', f0: 900, delay, bus: 'music' });
  }

  clap(time) {
    const delay = Math.max(0, time - this.ctx.currentTime);
    this.noise({ dur: 0.13, vol: 0.13, type: 'bandpass', f0: 1600, q: 1.2, delay, bus: 'music' });
    this.tone({ f0: 190, f1: 130, type: 'triangle', dur: 0.09, vol: 0.09, delay, bus: 'music' });
  }

  hat(time, vol, dur) {
    const delay = Math.max(0, time - this.ctx.currentTime);
    this.noise({ dur, vol, type: 'highpass', f0: 7800, delay, bus: 'music' });
  }
}

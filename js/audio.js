// Generated WebAudio sound design: noise + filtered tones through a small
// reverb and a master compressor, so nothing sounds like a square-wave beep.
const MISSION_TRACKS = [
  'assets/music/mission1.mp3',
  'assets/music/mission2.mp3',
  'assets/music/mission3.mp3',
  'assets/music/mission4.mp3',
  'assets/music/mission5.mp3',
  'assets/music/mission6.mp3',
];

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.bus = null;
    this.reverbSend = null;
    this.muted = false;
    this.noise = null;
    this.ambience = null;
    this.music = null;
    this.musicMuted = false;
    this._track = MISSION_TRACKS[0];
    this.musicEl = new Audio(this._track);
    this.musicEl.loop = true;
    this.musicEl.preload = 'auto';
    this._musicChain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const c = new AC();
    this.ctx = c;

    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;

    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(comp);
    comp.connect(c.destination);

    this.bus = c.createGain();
    this.bus.gain.value = 1;
    this.bus.connect(this.master);

    const conv = c.createConvolver();
    conv.buffer = this._makeIR(1.3, 3.0);
    const dark = c.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 3200;
    this.reverbSend = c.createGain();
    this.reverbSend.gain.value = 0.55;
    conv.connect(dark);
    dark.connect(this.reverbSend);
    this.reverbSend.connect(this.master);

    const len = Math.floor(c.sampleRate * 1.2);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;

    this.startAmbience();
    return true;
  }

  _makeIR(seconds, decay) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const fade = Math.min(1, i / (c.sampleRate * 0.012));
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * fade;
      }
    }
    return buf;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05);
    }
  }

  _out(send = 0) {
    const g = this.ctx.createGain();
    g.connect(this.bus);
    if (send > 0 && this.reverbSend) {
      const s = this.ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(this.reverbSend);
    }
    return g;
  }

  _noiseBurst({ dur = 0.12, type = 'lowpass', freq = 1200, q = 1, gain = 0.2, when = 0, slideTo = 0, attack = 0.003, send = 0, rate = 1 }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + when;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = rate;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const out = this._out(send);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 0.6);
    src.stop(t + dur + 0.05);
  }

  _tone({ freq = 440, dur = 0.15, type = 'sine', gain = 0.15, slideTo = 0, when = 0, attack = 0.008, send = 0, filter = 0, detune = 0 }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      o.connect(f);
      node = f;
    }
    const out = this._out(send);
    node.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  _thump({ freq = 130, dur = 0.2, gain = 0.2, slideTo = 50, when = 0, send = 0 }) {
    this._tone({ freq, dur, type: 'sine', gain, slideTo, when, attack: 0.002, send, filter: 520 });
  }

  _click({ freq = 2400, q = 2.5, gain = 0.08, when = 0, dur = 0.025, send = 0 }) {
    this._noiseBurst({ dur, type: 'bandpass', freq, q, gain, when, send });
  }

  startAmbience() {
    const c = this.ctx;
    if (!c) return;
    const bus = c.createGain();
    bus.gain.value = 0;
    bus.connect(this.master);

    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const droneGain = c.createGain();
    droneGain.gain.value = 0.3;
    lp.connect(droneGain);
    droneGain.connect(bus);

    const o1 = c.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = 46;
    const o2 = c.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 69.4;
    const o2g = c.createGain();
    o2g.gain.value = 0.55;
    o1.connect(lp);
    o2.connect(o2g);
    o2g.connect(lp);
    o1.start();
    o2.start();

    const wind = c.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const wf = c.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.value = 360;
    wf.Q.value = 0.6;
    const wg = c.createGain();
    wg.gain.value = 0.045;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.06;
    const lg = c.createGain();
    lg.gain.value = 0.022;
    lfo.connect(lg);
    lg.connect(wg.gain);
    lfo.start();
    wind.connect(wf);
    wf.connect(wg);
    wg.connect(bus);
    wind.start();

    bus.gain.setValueAtTime(0, c.currentTime);
    bus.gain.linearRampToValueAtTime(0.05, c.currentTime + 6);
    this.ambience = bus;
  }

  _ensureMusicChain() {
    if (!this.ctx) return null;
    if (!this._musicChain) {
      const src = this.ctx.createMediaElementSource(this.musicEl);
      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;
      src.connect(gain);
      gain.connect(this.master);
      this._musicChain = { src, gain };
    }
    return this._musicChain;
  }

  startMissionMusic(index = 0) {
    const i = Math.abs(Math.floor(index)) % MISSION_TRACKS.length;
    const src = MISSION_TRACKS[i];
    if (src !== this._track) {
      if (this.music) this.stopMusic(0.3);
      this._track = src;
      this.musicEl.src = src;
      this.musicEl.load();
    }
    this.startMusic();
  }

  startMusic() {
    if (!this.ctx || this.music) return;
    const chain = this._ensureMusicChain();
    if (!chain) return;
    const c = this.ctx;
    try { this.musicEl.currentTime = 0; } catch (e) { /* not loaded yet */ }
    const p = this.musicEl.play();
    if (p && p.catch) p.catch(() => {});
    const g = chain.gain.gain;
    g.cancelScheduledValues(c.currentTime);
    g.setValueAtTime(0.0001, c.currentTime);
    g.linearRampToValueAtTime(this.musicMuted ? 0.0001 : 0.3, c.currentTime + 2.5);
    this.music = { el: this.musicEl, chain, gainTarget: 0.3 };
  }

  stopMusic(fade = 1.2) {
    const m = this.music;
    if (!m || !this.ctx) return;
    this.music = null;
    const c = this.ctx;
    const g = m.chain.gain.gain;
    g.cancelScheduledValues(c.currentTime);
    g.setValueAtTime(Math.max(0.0001, g.value), c.currentTime);
    g.linearRampToValueAtTime(0.0001, c.currentTime + fade);
    setTimeout(() => {
      if (this.music) return;
      try { m.el.pause(); } catch (e) { /* gone */ }
    }, fade * 1000);
  }

  setMusicMuted(m) {
    this.musicMuted = !!m;
    if (this.music && this.ctx) {
      this.music.chain.gain.gain.setTargetAtTime(m ? 0.0001 : this.music.gainTarget, this.ctx.currentTime, 0.25);
    }
  }

  setMusicIntensity(x) {
    if (!this.music || !this.ctx) return;
    const v = 0.3 + Math.max(0, Math.min(1, x)) * 0.1;
    if (Math.abs(v - this.music.gainTarget) < 0.01) return;
    this.music.gainTarget = v;
    if (!this.musicMuted) {
      this.music.chain.gain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.6);
    }
  }

  shot(kind) {
    if (!this.ctx) return;
    const r = 0.95 + Math.random() * 0.1;
    if (kind === 'silenced') {
      this._noiseBurst({ dur: 0.055, type: 'bandpass', freq: 2300 * r, q: 1.1, gain: 0.13, send: 0.04 });
      this._thump({ freq: 150, dur: 0.07, gain: 0.06, slideTo: 70 });
      this._click({ freq: 4200, gain: 0.04, when: 0.01, dur: 0.015 });
    } else if (kind === 'rifle') {
      this._noiseBurst({ dur: 0.22, type: 'lowpass', freq: 5600 * r, gain: 0.4, slideTo: 520, send: 0.22 });
      this._noiseBurst({ dur: 0.03, type: 'highpass', freq: 3200, gain: 0.1, send: 0.1 });
      this._thump({ freq: 95, dur: 0.19, gain: 0.24, slideTo: 38, send: 0.15 });
    } else {
      this._noiseBurst({ dur: 0.13, type: 'lowpass', freq: 3800 * r, gain: 0.23, slideTo: 620, send: 0.14 });
      this._noiseBurst({ dur: 0.025, type: 'highpass', freq: 2600, gain: 0.08, send: 0.06 });
      this._thump({ freq: 160, dur: 0.11, gain: 0.12, slideTo: 62, send: 0.08 });
    }
  }

  dry() {
    this._click({ freq: 3000, q: 1.8, gain: 0.05, dur: 0.02 });
    this._tone({ freq: 1800, dur: 0.02, type: 'sine', gain: 0.02, filter: 3000 });
  }

  reload() {
    this._click({ freq: 2600, q: 3, gain: 0.08, when: 0.0, dur: 0.02 });
    this._click({ freq: 1700, q: 3, gain: 0.07, when: 0.13, dur: 0.025 });
    this._click({ freq: 3100, q: 3, gain: 0.09, when: 0.3, dur: 0.025 });
    this._tone({ freq: 2350, dur: 0.14, type: 'sine', gain: 0.018, when: 0.3, send: 0.12 });
  }

  knife() {
    this._noiseBurst({ dur: 0.12, type: 'bandpass', freq: 2700, q: 1.4, gain: 0.12, slideTo: 700, send: 0.08 });
    this._tone({ freq: 3200, dur: 0.04, type: 'sine', gain: 0.015, when: 0.03, filter: 5000 });
  }

  hit() {
    this._noiseBurst({ dur: 0.055, type: 'lowpass', freq: 520, gain: 0.12, slideTo: 260 });
    this._thump({ freq: 190, dur: 0.05, gain: 0.05, slideTo: 90 });
  }

  hurt() {
    this._thump({ freq: 145, dur: 0.2, gain: 0.14, slideTo: 70 });
    this._noiseBurst({ dur: 0.12, type: 'lowpass', freq: 700, gain: 0.1, slideTo: 300 });
    this._tone({ freq: 190, dur: 0.16, type: 'triangle', gain: 0.05, slideTo: 120, filter: 600 });
  }

  step(fast) {
    this._noiseBurst({
      dur: 0.05,
      type: 'lowpass',
      freq: (fast ? 720 : 500) * (0.85 + Math.random() * 0.3),
      gain: fast ? 0.04 : 0.028,
      rate: 0.8 + Math.random() * 0.35,
    });
  }

  pickup() {
    this._tone({ freq: 880, dur: 0.28, type: 'sine', gain: 0.08, send: 0.18, attack: 0.004 });
    this._tone({ freq: 1320, dur: 0.22, type: 'sine', gain: 0.05, when: 0.03, send: 0.2 });
    this._noiseBurst({ dur: 0.05, type: 'highpass', freq: 4200, gain: 0.03, when: 0.02, send: 0.1 });
  }

  objective() {
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      this._tone({ freq: f, dur: 0.5, type: 'sine', gain: 0.06, when: i * 0.11, attack: 0.02, send: 0.25, filter: 2400 });
      this._tone({ freq: f * 2, dur: 0.3, type: 'sine', gain: 0.02, when: i * 0.11, attack: 0.02, send: 0.2 });
    });
  }

  explode() {
    this._noiseBurst({ dur: 0.9, type: 'lowpass', freq: 950, gain: 0.42, slideTo: 50, send: 0.35 });
    this._noiseBurst({ dur: 0.25, type: 'highpass', freq: 1600, gain: 0.08, send: 0.2 });
    this._tone({ freq: 66, dur: 0.8, type: 'sine', gain: 0.26, slideTo: 24, send: 0.2, filter: 200 });
  }

  alert() {
    this._tone({ freq: 720, dur: 0.1, type: 'sine', gain: 0.07, filter: 1800, send: 0.1 });
    this._tone({ freq: 560, dur: 0.14, type: 'sine', gain: 0.06, when: 0.1, filter: 1600, send: 0.1 });
  }

  detected() {
    this._tone({ freq: 900, dur: 0.08, type: 'sine', gain: 0.06, slideTo: 1150, filter: 2600 });
    this._tone({ freq: 1200, dur: 0.09, type: 'sine', gain: 0.055, when: 0.12, slideTo: 1450, filter: 3000 });
  }

  alarm() {
    for (let i = 0; i < 3; i++) {
      this._tone({ freq: 500, dur: 0.3, type: 'sine', gain: 0.06, slideTo: 720, when: i * 0.3, filter: 1500, send: 0.2 });
      this._tone({ freq: 240, dur: 0.12, type: 'sine', gain: 0.035, when: i * 0.3, filter: 700 });
    }
  }

  win() {
    const notes = [392, 523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      this._tone({ freq: f, dur: 1.0, type: 'sine', gain: 0.055, when: i * 0.12, attack: 0.06, send: 0.3, filter: 2400 });
    });
    this._tone({ freq: 1046.5, dur: 0.8, type: 'sine', gain: 0.03, when: 0.5, attack: 0.04, send: 0.3 });
  }

  lose() {
    this._tone({ freq: 196, dur: 1.3, type: 'sine', gain: 0.07, slideTo: 98, attack: 0.05, send: 0.3, filter: 900 });
    this._tone({ freq: 147, dur: 1.3, type: 'sine', gain: 0.05, slideTo: 73, attack: 0.05, send: 0.3, filter: 700 });
    this._noiseBurst({ dur: 1.0, type: 'lowpass', freq: 300, gain: 0.03, send: 0.2 });
  }

  click() {
    this._click({ freq: 2600, q: 2, gain: 0.035, dur: 0.015 });
    this._tone({ freq: 1200, dur: 0.02, type: 'sine', gain: 0.012, filter: 2500 });
  }
}

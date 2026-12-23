// audio.js — every sound is a WebAudio oscillator or noise burst made in code:
// an engine hum that follows speed, drift screech, boost whoosh, pickup blip,
// spin tumble, countdown beeps and a finish fanfare. No audio files.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.noiseBuf = null;
  }

  /** Call from a user gesture; headless runs stay silent without error. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      // Engine hum: a low sawtooth whose pitch follows speed.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 420;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filt).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();
    } catch (e) {
      this.ctx = null;
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.engineGain) this.engineGain.gain.value = 0;
  }

  /** Engine hum follows the player's speed; call every frame. */
  engine(speed01, racing) {
    if (!this.ctx || this.muted || !this.engineGain) return;
    const target = racing ? 0.018 + speed01 * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.1);
    this.engineOsc.frequency.setTargetAtTime(52 + speed01 * 130, this.ctx.currentTime, 0.08);
  }

  blip(freq, dur, type, vol, when = 0) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(this.ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch (e) { /* silent */ }
  }

  noise(dur, vol, filterFreq) {
    if (!this.ctx || this.muted || !this.noiseBuf) return;
    try {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = filterFreq || 900;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filt).connect(g).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + dur + 0.02);
    } catch (e) { /* silent */ }
  }

  countBeep(final) {
    this.blip(final ? 880 : 440, final ? 0.35 : 0.16, 'square', 0.1);
  }

  pickup() {
    this.blip(660, 0.09, 'sine', 0.12);
    this.blip(990, 0.12, 'sine', 0.12, 0.07);
  }

  boost() {
    this.noise(0.5, 0.16, 1600);
    this.blip(180, 0.4, 'sawtooth', 0.08);
  }

  driftScreech() {
    this.noise(0.25, 0.05, 2400);
  }

  spin() {
    this.blip(320, 0.5, 'triangle', 0.14);
    this.blip(160, 0.5, 'triangle', 0.12, 0.1);
  }

  bump() {
    this.noise(0.12, 0.12, 300);
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.blip(f, 0.28, 'triangle', 0.12, i * 0.14));
  }
}

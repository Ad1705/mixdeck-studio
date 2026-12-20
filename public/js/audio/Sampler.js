/**
 * Sampler — 4 pads DJ one-shot synthétisés en temps réel (Airhorn, Riser, Impact Sub, Laser).
 */
export class Sampler {
  constructor(audioCtx, destination) {
    this.ctx = audioCtx;
    this.output = audioCtx.createGain();
    this.output.gain.value = 0.65;
    this.output.connect(destination);
    this._noiseBuf = this._makeNoise(2.5);
  }

  setVolume(val) {
    this.output.gain.setTargetAtTime(val, this.ctx.currentTime, 0.02);
  }

  _makeNoise(sec) {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  trigger(name) {
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const now = this.ctx.currentTime;
    switch (name) {
      case 'airhorn':
        this._airhorn(now);
        break;
      case 'riser':
        this._riser(now);
        break;
      case 'subdrop':
        this._subdrop(now);
        break;
      case 'laser':
        this._laser(now);
        break;
    }
  }

  _airhorn(t) {
    const freqs = [392, 493.88, 587.33, 783.99];
    const master = this.ctx.createGain();
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1400;
    filt.Q.value = 1.2;

    master.gain.setValueAtTime(0.001, t);
    master.gain.linearRampToValueAtTime(0.4, t + 0.015);
    master.gain.setValueAtTime(0.38, t + 0.12);
    master.gain.exponentialRampToValueAtTime(0.001, t + 0.65);

    filt.connect(master);
    master.connect(this.output);

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.94, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.04);
      osc.connect(filt);
      osc.start(t);
      osc.stop(t + 0.68);
    }
  }

  _riser(t) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(6000, t + 1.8);
    bp.Q.value = 4.0;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 1.72);
    g.gain.linearRampToValueAtTime(0.001, t + 1.85);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.output);
    src.start(t);
    src.stop(t + 1.9);
  }

  _subdrop(t) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 1.1);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.8, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);

    osc.connect(g);
    g.connect(this.output);
    osc.start(t);
    osc.stop(t + 1.25);
  }

  _laser(t) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(2200, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.32);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

    osc.connect(g);
    g.connect(this.output);
    osc.start(t);
    osc.stop(t + 0.36);
  }
}

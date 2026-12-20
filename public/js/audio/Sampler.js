/**
 * Sampler — 8 pads DJ one-shot (4 classiques + 4 club) entièrement personnalisables
 * par glisser-déposer ou import de vos propres fichiers audio (MP3/WAV/OGG/AIFF).
 */
export class Sampler {
  constructor(audioCtx, destination) {
    this.ctx = audioCtx;
    this.output = audioCtx.createGain();
    this.output.gain.value = 0.65;
    this.output.connect(destination);
    this._noiseBuf = this._makeNoise(2.5);
    this.customBuffers = new Map(); // slotName -> { buffer: AudioBuffer, label: string }
  }

  setVolume(val) {
    if (!Number.isFinite(val)) return;
    this.output.gain.setTargetAtTime(Math.max(0, Math.min(1.5, val)), this.ctx.currentTime, 0.02);
  }

  loadCustomSample(slotName, audioBuffer, label = '') {
    if (!slotName || !audioBuffer) return;
    this.customBuffers.set(slotName, { buffer: audioBuffer, label });
  }

  clearCustomSample(slotName) {
    this.customBuffers.delete(slotName);
  }

  hasCustomSample(slotName) {
    return this.customBuffers.has(slotName);
  }

  _makeNoise(sec) {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  trigger(name) {
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});

    // Play user-loaded custom jingle/sample if assigned to this pad
    const custom = this.customBuffers.get(name);
    if (custom && custom.buffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = custom.buffer;
      const g = this.ctx.createGain();
      g.gain.value = 0.9;
      src.connect(g);
      g.connect(this.output);
      src.start();
      return;
    }

    const now = this.ctx.currentTime;
    switch (name) {
      case 'airhorn': this._airhorn(now); break;
      case 'riser': this._riser(now); break;
      case 'subdrop': this._subdrop(now); break;
      case 'laser': this._laser(now); break;
      case 'clap': this._clap(now); break;
      case 'siren': this._siren(now); break;
      case 'vox': this._voxChord(now); break;
      case 'impact': this._impact(now); break;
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

  _clap(t) {
    for (let k = 0; k < 3; k++) {
      const start = t + k * 0.012;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.55, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + (k === 2 ? 0.24 : 0.03));
      src.connect(bp);
      bp.connect(g);
      g.connect(this.output);
      src.start(start);
      src.stop(start + 0.26);
    }
  }

  _siren(t) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 6.5;
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = 260;
    osc.frequency.value = 880;
    lfo.connect(lfoG);
    lfoG.connect(osc.frequency);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);

    osc.connect(g);
    g.connect(this.output);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.95);
    lfo.stop(t + 0.95);
  }

  _voxChord(t) {
    const freqs = [261.63, 311.13, 392.0, 466.16];
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(900, t);
    filt.frequency.exponentialRampToValueAtTime(2200, t + 0.25);
    filt.Q.value = 2.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    filt.connect(g);
    g.connect(this.output);
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.connect(filt);
      osc.start(t);
      osc.stop(t + 0.6);
    }
  }

  _impact(t) {
    this._subdrop(t);
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3600, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + 1.1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.output);
    src.start(t);
    src.stop(t + 1.25);
  }
}

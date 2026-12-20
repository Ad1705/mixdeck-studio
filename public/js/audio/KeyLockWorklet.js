/**
 * KeyLockWorklet.js — AudioWorkletProcessor temps réel (zéro dépendance) contenant :
 * 1. 'keylock-processor' : Master Tempo / Key Lock stéréo par double fenêtre de Hann
 *    (maintient la tonalité originale quand on modifie le BPM via le Pitch Fader).
 *    Bypass transparent 0 latence lorsque désactivé ou quand pitchFactor ≈ 1.0.
 * 2. 'wav-tap-processor' : Capture PCM stéréo sans perte pour l'enregistrement Master en .WAV.
 */

class KeyLockProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'enabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'pitchFactor', defaultValue: 1.0, minValue: 0.5, maxValue: 2.0, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.bufSize = 8192;
    this.mask = this.bufSize - 1;
    this.winSize = 2048; // ~46 ms @ 44.1 kHz : doux pour les voix et net pour les kicks
    this.ringL = new Float32Array(this.bufSize);
    this.ringR = new Float32Array(this.bufSize);
    this.writeIdx = 0;
    this.phase = 0;
  }

  _readLinear(ring, pos) {
    const wrapped = ((pos % this.bufSize) + this.bufSize) % this.bufSize;
    const i0 = wrapped | 0;
    const i1 = (i0 + 1) & this.mask;
    const frac = wrapped - i0;
    return ring[i0] + (ring[i1] - ring[i0]) * frac;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length || !output || !output.length) return true;

    const inL = input[0];
    const inR = input[1] || input[0];
    const outL = output[0];
    const outR = output[1] || output[0];
    const n = inL.length;

    const enabled = parameters.enabled[0] > 0.5;
    const factor = parameters.pitchFactor[0]; // 1 / playbackRate

    // Always keep ring buffer warm for click-free engagement
    for (let i = 0; i < n; i++) {
      this.ringL[this.writeIdx] = inL[i];
      this.ringR[this.writeIdx] = inR[i];
      this.writeIdx = (this.writeIdx + 1) & this.mask;
    }

    // Transparent zero-latency bypass when Key Lock OFF or pitch near 0%
    if (!enabled || Math.abs(factor - 1.0) < 0.0025) {
      outL.set(inL);
      if (outR !== outL) outR.set(inR);
      return true;
    }

    const win = this.winSize;
    const phaseInc = (1.0 - factor) / win;
    const baseWrite = (this.writeIdx - n + this.bufSize) & this.mask;

    for (let i = 0; i < n; i++) {
      this.phase += phaseInc;
      if (this.phase >= 1.0) this.phase -= 1.0;
      else if (this.phase < 0.0) this.phase += 1.0;

      const p1 = this.phase;
      const p2 = p1 >= 0.5 ? p1 - 0.5 : p1 + 0.5;

      // Raised-cosine (Hann) crossfade weights: w1 + w2 === 1.0 everywhere!
      const w1 = 0.5 - 0.5 * Math.cos(p1 * Math.PI * 2);
      const w2 = 1.0 - w1;

      const curW = baseWrite + i;
      const d1 = p1 * win + 32;
      const d2 = p2 * win + 32;

      const sL = this._readLinear(this.ringL, curW - d1) * w1 + this._readLinear(this.ringL, curW - d2) * w2;
      const sR = this._readLinear(this.ringR, curW - d1) * w1 + this._readLinear(this.ringR, curW - d2) * w2;

      outL[i] = sL;
      if (outR !== outL) outR[i] = sR;
    }

    return true;
  }
}

class WavTapProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.recording = false;
    this.chunkLen = 4096;
    this.bufL = new Float32Array(this.chunkLen);
    this.bufR = new Float32Array(this.chunkLen);
    this.pos = 0;

    this.port.onmessage = (e) => {
      const cmd = e.data && e.data.cmd;
      if (cmd === 'start') {
        this.pos = 0;
        this.recording = true;
      } else if (cmd === 'stop') {
        if (this.recording && this.pos > 0) {
          this.port.postMessage({
            l: this.bufL.slice(0, this.pos),
            r: this.bufR.slice(0, this.pos),
          });
        }
        this.pos = 0;
        this.recording = false;
        this.port.postMessage({ done: true });
      }
    };
  }

  process(inputs) {
    if (!this.recording) return true;
    const input = inputs[0];
    if (!input || !input.length) return true;
    const inL = input[0];
    const inR = input[1] || input[0];
    const n = inL.length;

    for (let i = 0; i < n; i++) {
      this.bufL[this.pos] = inL[i];
      this.bufR[this.pos] = inR[i];
      this.pos++;
      if (this.pos >= this.chunkLen) {
        const outL = this.bufL;
        const outR = this.bufR;
        this.bufL = new Float32Array(this.chunkLen);
        this.bufR = new Float32Array(this.chunkLen);
        this.pos = 0;
        this.port.postMessage({ l: outL, r: outR }, [outL.buffer, outR.buffer]);
      }
    }
    return true;
  }
}

registerProcessor('keylock-processor', KeyLockProcessor);
registerProcessor('wav-tap-processor', WavTapProcessor);

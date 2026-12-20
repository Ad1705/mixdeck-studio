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

    // Pre-computed 2048-entry Hann window LUT (zero Math.cos calls in audio thread!)
    this.lutSize = 2048;
    this.lutMask = 2047;
    this.hannLut = new Float32Array(this.lutSize);
    const twoPiOverN = (Math.PI * 2) / this.lutSize;
    for (let i = 0; i < this.lutSize; i++) {
      this.hannLut[i] = 0.5 - 0.5 * Math.cos(i * twoPiOverN);
    }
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
    const ringL = this.ringL;
    const ringR = this.ringR;
    const mask = this.mask;

    // Always keep ring buffer warm for click-free engagement
    let wIdx = this.writeIdx;
    for (let i = 0; i < n; i++) {
      ringL[wIdx] = inL[i];
      ringR[wIdx] = inR[i];
      wIdx = (wIdx + 1) & mask;
    }
    this.writeIdx = wIdx;

    // Transparent zero-latency bypass when Key Lock OFF or pitch near 0%
    if (!enabled || Math.abs(factor - 1.0) < 0.0025) {
      outL.set(inL);
      if (outR !== outL) outR.set(inR);
      return true;
    }

    const win = this.winSize;
    const phaseInc = (1.0 - factor) / win;
    const baseWrite = (wIdx - n + this.bufSize) & mask;
    const hannLut = this.hannLut;
    const lutSize = this.lutSize;
    const lutMask = this.lutMask;
    let phase = this.phase;

    for (let i = 0; i < n; i++) {
      phase += phaseInc;
      if (phase >= 1.0) phase -= 1.0;
      else if (phase < 0.0) phase += 1.0;

      const p2 = phase >= 0.5 ? phase - 0.5 : phase + 0.5;

      // Fast LUT Hann crossfade weights (w1 + w2 === 1.0 everywhere)
      const w1 = hannLut[(phase * lutSize) & lutMask];
      const w2 = 1.0 - w1;

      const curW = baseWrite + i;
      const pos1 = curW - (phase * win + 32);
      const pos2 = curW - (p2 * win + 32);

      // Bitwise wrap + linear interpolation (zero float modulo!)
      const f1 = Math.floor(pos1);
      const frac1 = pos1 - f1;
      const a0 = f1 & mask;
      const a1 = (a0 + 1) & mask;

      const f2 = Math.floor(pos2);
      const frac2 = pos2 - f2;
      const b0 = f2 & mask;
      const b1 = (b0 + 1) & mask;

      const sL1 = ringL[a0] + (ringL[a1] - ringL[a0]) * frac1;
      const sL2 = ringL[b0] + (ringL[b1] - ringL[b0]) * frac2;
      outL[i] = sL1 * w1 + sL2 * w2;

      if (outR !== outL) {
        const sR1 = ringR[a0] + (ringR[a1] - ringR[a0]) * frac1;
        const sR2 = ringR[b0] + (ringR[b1] - ringR[b0]) * frac2;
        outR[i] = sR1 * w1 + sR2 * w2;
      }
    }
    this.phase = phase;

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

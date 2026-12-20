/**
 * AudioEngine — Orchestre le contexte Web Audio global, les deux platines (A et B),
 * le Crossfader (courbes Mix / Linéaire / Scratch + Reverse), le rack Beat FX
 * (Echo synchro BPM, Reverb, Flanger, Bitcrusher, Auto-Filter), le monitoring casque
 * (PFL + Split Mono), le limiteur Master, les VU-mètres stéréo et l'enregistreur de mix !
 */

import { DeckAudio } from './DeckAudio.js';
import { Sampler } from './Sampler.js';

export class AudioEngine {
  constructor() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx({ latencyHint: 'interactive' });

    // Buses
    this.masterMixBus = this.ctx.createGain();
    this.masterMixBus.gain.value = 1.0;

    this.cueBus = this.ctx.createGain();
    this.cueBus.gain.value = 1.0;

    this.fxInputBus = this.ctx.createGain();
    this.fxInputBus.gain.value = 1.0;

    // Master FX send tap (when FX target === 'MST')
    this.masterFxSendGain = this.ctx.createGain();
    this.masterFxSendGain.gain.value = 0;
    this.masterMixBus.connect(this.masterFxSendGain);
    this.masterFxSendGain.connect(this.fxInputBus);

    // Master output chain: masterMixBus + fxReturn -> masterVolume -> limiter -> split L/R analysers + output routing
    this.masterVolumeGain = this.ctx.createGain();
    this.masterVolumeGain.gain.value = 0.85;

    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2.0;
    this.limiter.knee.value = 6.0;
    this.limiter.ratio.value = 12.0;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.08;

    this.masterMixBus.connect(this.masterVolumeGain);
    this.masterVolumeGain.connect(this.limiter);

    // Stereo Master VU Analysers
    this.splitter = this.ctx.createChannelSplitter(2);
    this.analyserL = this.ctx.createAnalyser();
    this.analyserR = this.ctx.createAnalyser();
    this.analyserL.fftSize = 512;
    this.analyserR.fftSize = 512;
    this._vuL = new Float32Array(512);
    this._vuR = new Float32Array(512);
    this._masterMeterOut = { left: 0, right: 0 };
    this._hasUserUnlocked = false;
    this.ctx.onstatechange = () => {
      if (this._hasUserUnlocked && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    };
    this.limiter.connect(this.splitter);
    this.splitter.connect(this.analyserL, 0);
    this.splitter.connect(this.analyserR, 1);

    // Recording destination (always records clean stereo Master!)
    this.recordDest = this.ctx.createMediaStreamDestination();
    this.limiter.connect(this.recordDest);
    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.isRecording = false;

    // Output Monitoring Router (Normal Stereo Mix vs Split Mono PFL)
    this.splitMono = false;
    this.cueMix = 0.5;   // 0 = Master only, 1 = Cue only (when PFL active)
    this.cueVolume = 0.85;
    this._buildMonitoringGraph();

    // Build Beat FX Rack
    this.fxState = {
      enabled: false,
      type: 'echo',      // echo | reverb | flanger | bitcrush | autofilter
      target: 'MST',     // A | B | MST
      level: 0.45,       // wet amount 0..1
      beats: 0.5,        // beat division for synced FX
    };
    this._buildFxRack();

    // Create Decks A and B
    this.deckA = new DeckAudio('A', this.ctx, this.masterMixBus, this.cueBus, this.fxInputBus);
    this.deckB = new DeckAudio('B', this.ctx, this.masterMixBus, this.cueBus, this.fxInputBus);

    // Create Sampler (routed to masterMixBus)
    this.sampler = new Sampler(this.ctx, this.masterMixBus);

    // Crossfader state
    this.crossfader = 0; // -1 (A) .. 0 (center) .. +1 (B)
    this.crossfaderCurve = 'mix'; // mix | linear | scratch
    this.crossfaderReverse = false;
    this._applyCrossfader();
    this._applyFxRouting();
  }

  async resume() {
    this._hasUserUnlocked = true;
    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
      try {
        await this.ctx.resume();
      } catch (_) {}
    }
  }

  _safeTarget(param, value, timeConstant = 0.015) {
    if (!param || !Number.isFinite(value)) return;
    try {
      param.setTargetAtTime(value, this.ctx.currentTime, timeConstant);
    } catch (_) {}
  }

  _buildMonitoringGraph() {
    const c = this.ctx;
    // Normal stereo output gains
    this.normalMasterOut = c.createGain();
    this.normalCueOut = c.createGain();

    this.limiter.connect(this.normalMasterOut);
    this.cueBus.connect(this.normalCueOut);
    this.normalMasterOut.connect(c.destination);
    this.normalCueOut.connect(c.destination);

    // Split Mono output (Left = Master mono, Right = Cue/PFL mono)
    this.splitMasterMono = c.createGain();
    this.splitMasterMono.channelCount = 1;
    this.splitMasterMono.channelCountMode = 'explicit';

    this.splitCueMono = c.createGain();
    this.splitCueMono.channelCount = 1;
    this.splitCueMono.channelCountMode = 'explicit';

    this.splitMerger = c.createChannelMerger(2);
    this.splitMasterOutGain = c.createGain();
    this.splitCueOutGain = c.createGain();

    this.limiter.connect(this.splitMasterMono);
    this.splitMasterMono.connect(this.splitMasterOutGain);
    this.splitMasterOutGain.connect(this.splitMerger, 0, 0); // Left ear = Master

    this.cueBus.connect(this.splitCueMono);
    this.splitCueMono.connect(this.splitCueOutGain);
    this.splitCueOutGain.connect(this.splitMerger, 0, 1);    // Right ear = Cue

    this.splitMerger.connect(c.destination);

    this._updateMonitoringGains();
  }

  _updateMonitoringGains() {
    const now = this.ctx.currentTime;
    const anyPfl = (this.deckA && this.deckA.pflActive) || (this.deckB && this.deckB.pflActive);

    if (this.splitMono) {
      // Mute stereo direct path, enable L=Master / R=Cue split
      this.normalMasterOut.gain.setTargetAtTime(0, now, 0.015);
      this.normalCueOut.gain.setTargetAtTime(0, now, 0.015);
      this.splitMasterOutGain.gain.setTargetAtTime(1.0, now, 0.015);
      // Right ear hears cue blend (Cue/Master mix)
      this.splitCueOutGain.gain.setTargetAtTime(anyPfl ? this.cueVolume : 0, now, 0.015);
    } else {
      this.splitMasterOutGain.gain.setTargetAtTime(0, now, 0.015);
      this.splitCueOutGain.gain.setTargetAtTime(0, now, 0.015);

      if (anyPfl) {
        // Blend Master and Cue in stereo headphones/speakers for easy practice without splitter cable
        const masterScale = Math.max(0.12, 1 - this.cueMix * 0.75);
        const cueScale = this.cueMix * this.cueVolume * 0.9;
        this.normalMasterOut.gain.setTargetAtTime(masterScale, now, 0.02);
        this.normalCueOut.gain.setTargetAtTime(cueScale, now, 0.02);
      } else {
        this.normalMasterOut.gain.setTargetAtTime(1.0, now, 0.02);
        this.normalCueOut.gain.setTargetAtTime(0.0, now, 0.02);
      }
    }
  }

  setSplitMono(enabled) {
    this.splitMono = Boolean(enabled);
    this._updateMonitoringGains();
  }

  setCueMix(val0to1) {
    this.cueMix = Math.max(0, Math.min(1, val0to1));
    this._updateMonitoringGains();
  }

  setCueVolume(val0to1) {
    this.cueVolume = Math.max(0, Math.min(1, val0to1));
    this._updateMonitoringGains();
  }

  setDeckPfl(deckId, active) {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    deck.setPfl(active);
    this._updateMonitoringGains();
  }

  // ==================== CROSSFADER & MASTER ====================

  setMasterVolume(val0to1) {
    if (!Number.isFinite(val0to1)) return;
    const g = Math.pow(Math.max(0, Math.min(1, val0to1)), 1.25);
    this._safeTarget(this.masterVolumeGain.gain, g, 0.015);
  }

  setCrossfader(valMinus1To1) {
    if (!Number.isFinite(valMinus1To1)) return;
    this.crossfader = Math.max(-1, Math.min(1, valMinus1To1));
    this._applyCrossfader();
  }

  setCrossfaderCurve(curve) {
    this.crossfaderCurve = curve;
    this._applyCrossfader();
  }

  setCrossfaderReverse(rev) {
    this.crossfaderReverse = Boolean(rev);
    this._applyCrossfader();
  }

  _applyCrossfader() {
    let x = this.crossfader; // -1 (left/A) .. +1 (right/B)
    if (this.crossfaderReverse) x = -x;

    // Normalize to t in [0, 1] (0 = full A, 1 = full B)
    const t = (x + 1) * 0.5;
    let gainA, gainB;

    if (this.crossfaderCurve === 'linear') {
      gainA = 1 - t;
      gainB = t;
    } else if (this.crossfaderCurve === 'scratch') {
      // Sharp cut curve: full volume across 90% of travel, sharp drop at edges
      gainA = t > 0.92 ? (1 - t) / 0.08 : 1.0;
      gainB = t < 0.08 ? t / 0.08 : 1.0;
    } else {
      // 'mix' — Smooth equal-power cosine/sine curve (no dip in center!)
      gainA = Math.cos(t * Math.PI * 0.5);
      gainB = Math.sin(t * Math.PI * 0.5);
    }

    this.deckA.setCrossfaderGain(gainA);
    this.deckB.setCrossfaderGain(gainB);
  }

  // ==================== BEAT FX RACK ====================

  _buildFxRack() {
    const c = this.ctx;
    this.fxWetGain = c.createGain();
    this.fxWetGain.gain.value = 0;
    this.fxWetGain.connect(this.masterVolumeGain);

    // 1. ECHO (BPM-synced Feedback Delay with warm lowpass filter)
    this.echoIn = c.createGain();
    this.echoIn.gain.value = 0;
    this.echoDelay = c.createDelay(2.5);
    this.echoDelay.delayTime.value = 0.25;
    this.echoFeedback = c.createGain();
    this.echoFeedback.gain.value = 0.48;
    this.echoFilter = c.createBiquadFilter();
    this.echoFilter.type = 'lowpass';
    this.echoFilter.frequency.value = 2800;

    this.fxInputBus.connect(this.echoIn);
    this.echoIn.connect(this.echoDelay);
    this.echoDelay.connect(this.echoFilter);
    this.echoFilter.connect(this.echoFeedback);
    this.echoFeedback.connect(this.echoDelay);
    this.echoFilter.connect(this.fxWetGain);

    // 2. REVERB (Synthetic Stereo Hall Convolver)
    this.reverbIn = c.createGain();
    this.reverbIn.gain.value = 0;
    this.convolver = c.createConvolver();
    this.convolver.buffer = this._createReverbImpulse(2.4, 2.8);
    this.reverbHp = c.createBiquadFilter();
    this.reverbHp.type = 'highpass';
    this.reverbHp.frequency.value = 220;

    this.fxInputBus.connect(this.reverbIn);
    this.reverbIn.connect(this.convolver);
    this.convolver.connect(this.reverbHp);
    this.reverbHp.connect(this.fxWetGain);

    // 3. FLANGER (Modulated short delay with feedback)
    this.flangerIn = c.createGain();
    this.flangerIn.gain.value = 0;
    this.flangerDelay = c.createDelay(0.05);
    this.flangerDelay.delayTime.value = 0.005;
    this.flangerFb = c.createGain();
    this.flangerFb.gain.value = 0.65;
    this.flangerLfo = c.createOscillator();
    this.flangerLfo.type = 'sine';
    this.flangerLfo.frequency.value = 0.4;
    this.flangerDepth = c.createGain();
    this.flangerDepth.gain.value = 0.0035;
    this.flangerLfo.connect(this.flangerDepth);
    this.flangerDepth.connect(this.flangerDelay.delayTime);
    this.flangerLfo.start();

    this.fxInputBus.connect(this.flangerIn);
    this.flangerIn.connect(this.flangerDelay);
    this.flangerDelay.connect(this.flangerFb);
    this.flangerFb.connect(this.flangerDelay);
    this.flangerDelay.connect(this.fxWetGain);

    // 4. BITCRUSHER / LO-FI (Quantized WaveShaper + Bandpass)
    this.crushIn = c.createGain();
    this.crushIn.gain.value = 0;
    this.shaper = c.createWaveShaper();
    this.shaper.curve = this._makeBitcrushCurve(16);
    this.crushFilt = c.createBiquadFilter();
    this.crushFilt.type = 'bandpass';
    this.crushFilt.frequency.value = 1800;
    this.crushFilt.Q.value = 0.8;

    this.fxInputBus.connect(this.crushIn);
    this.crushIn.connect(this.shaper);
    this.shaper.connect(this.crushFilt);
    this.crushFilt.connect(this.fxWetGain);

    // 5. AUTO-FILTER (LFO-swept resonant bandpass synced to BPM)
    this.autoFiltIn = c.createGain();
    this.autoFiltIn.gain.value = 0;
    this.autoFilt = c.createBiquadFilter();
    this.autoFilt.type = 'bandpass';
    this.autoFilt.frequency.value = 1100;
    this.autoFilt.Q.value = 4.2;
    this.autoFiltLfo = c.createOscillator();
    this.autoFiltLfo.type = 'sine';
    this.autoFiltLfo.frequency.value = 0.5;
    this.autoFiltDepth = c.createGain();
    this.autoFiltDepth.gain.value = 900;
    this.autoFiltLfo.connect(this.autoFiltDepth);
    this.autoFiltDepth.connect(this.autoFilt.frequency);
    this.autoFiltLfo.start();

    this.fxInputBus.connect(this.autoFiltIn);
    this.autoFiltIn.connect(this.autoFilt);
    this.autoFilt.connect(this.fxWetGain);
  }

  _createReverbImpulse(duration, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const impulse = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  _makeBitcrushCurve(steps) {
    const n = 2048;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.round(x * steps) / steps;
    }
    return curve;
  }

  setFxParams(partial) {
    Object.assign(this.fxState, partial);
    this._applyFxRouting();
  }

  syncFxTempo() {
    let bpm = 124;
    if (this.fxState.target === 'A' && this.deckA.baseBpm) {
      bpm = this.deckA.getEffectiveBpm();
    } else if (this.fxState.target === 'B' && this.deckB.baseBpm) {
      bpm = this.deckB.getEffectiveBpm();
    } else if (this.deckA.isPlaying && this.deckA.baseBpm) {
      bpm = this.deckA.getEffectiveBpm();
    } else if (this.deckB.isPlaying && this.deckB.baseBpm) {
      bpm = this.deckB.getEffectiveBpm();
    }

    const beatSec = 60 / Math.max(60, Math.min(220, bpm));
    const now = this.ctx.currentTime;

    // Echo delay time synced to beat division
    const delayTime = Math.min(2.0, Math.max(0.05, beatSec * this.fxState.beats));
    this.echoDelay.delayTime.setTargetAtTime(delayTime, now, 0.04);

    // Flanger & Auto-Filter LFO synced to 4x beat division
    const lfoHz = 1 / Math.max(0.25, beatSec * this.fxState.beats * 4);
    this.flangerLfo.frequency.setTargetAtTime(lfoHz, now, 0.05);
    this.autoFiltLfo.frequency.setTargetAtTime(lfoHz * 2, now, 0.05);
  }

  _applyFxRouting() {
    const now = this.ctx.currentTime;
    const { enabled, type, target, level } = this.fxState;

    // Route selected source to fxInputBus
    this.deckA.setFxSend(enabled && target === 'A');
    this.deckB.setFxSend(enabled && target === 'B');
    this.masterFxSendGain.gain.setTargetAtTime(enabled && target === 'MST' ? 1.0 : 0.0, now, 0.02);

    // Enable only selected FX unit input (tails naturally ring out when turned off!)
    this.echoIn.gain.setTargetAtTime(enabled && type === 'echo' ? 1.0 : 0.0, now, 0.02);
    this.reverbIn.gain.setTargetAtTime(enabled && type === 'reverb' ? 1.0 : 0.0, now, 0.02);
    this.flangerIn.gain.setTargetAtTime(enabled && type === 'flanger' ? 1.0 : 0.0, now, 0.02);
    this.crushIn.gain.setTargetAtTime(enabled && type === 'bitcrush' ? 1.0 : 0.0, now, 0.02);
    this.autoFiltIn.gain.setTargetAtTime(enabled && type === 'autofilter' ? 1.0 : 0.0, now, 0.02);

    // Wet level
    const wetGain = enabled ? level * 0.95 : (type === 'echo' || type === 'reverb' ? level * 0.7 : 0);
    this.fxWetGain.gain.setTargetAtTime(wetGain, now, 0.03);

    this.syncFxTempo();
  }

  // ==================== METERS & RECORDING ====================

  getMasterMeterLevels() {
    const out = this._masterMeterOut;
    if (!this.deckA.isPlaying && !this.deckB.isPlaying && !this.fxState.enabled) {
      out.left = 0;
      out.right = 0;
      return out;
    }
    this.analyserL.getFloatTimeDomainData(this._vuL);
    this.analyserR.getFloatTimeDomainData(this._vuR);
    let peakL = 0;
    let peakR = 0;
    for (let i = 0; i < this._vuL.length; i += 2) {
      const l = Math.abs(this._vuL[i]);
      const r = Math.abs(this._vuR[i]);
      if (l > peakL) peakL = l;
      if (r > peakR) peakR = r;
    }
    out.left = Math.min(1.2, peakL * 1.15);
    out.right = Math.min(1.2, peakR * 1.15);
    return out;
  }

  startRecording() {
    if (this.isRecording) return false;
    if (typeof MediaRecorder === 'undefined') return false;

    this.recordedChunks = [];
    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    this.mediaRecorder = mimeType
      ? new MediaRecorder(this.recordDest.stream, { mimeType })
      : new MediaRecorder(this.recordDest.stream);

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.recordedChunks.push(e.data);
    };
    this.mediaRecorder.start(250);
    this.isRecording = true;
    return true;
  }

  stopRecording() {
    return new Promise((resolve) => {
      if (!this.isRecording || !this.mediaRecorder) {
        resolve(null);
        return;
      }
      this.mediaRecorder.onstop = () => {
        const type = this.mediaRecorder.mimeType || 'audio/webm';
        const blob = new Blob(this.recordedChunks, { type });
        this.recordedChunks = [];
        this.isRecording = false;
        resolve(blob);
      };
      this.mediaRecorder.stop();
    });
  }
}

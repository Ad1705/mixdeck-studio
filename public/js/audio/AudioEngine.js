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
    // 'balanced' keeps low DJ latency while remaining 100% compatible with Bluetooth A2DP headsets on Linux/Windows
    this.ctx = new AudioCtx({ latencyHint: 'balanced' });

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
    this._fftBins = new Uint8Array(this.analyserL.frequencyBinCount);
    this._specOut = { low: 0, mid: 0, high: 0, peak: 0 };
    this._masterMeterOut = { left: 0, right: 0 };
    this._hasUserUnlocked = false;
    this._deviceBounceTimer = null;
    this.ctx.onstatechange = () => {
      if (this._hasUserUnlocked && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
        this.ctx.resume().catch(() => {});
      }
    };
    // Auto-recover audio routing when a Bluetooth headset or USB audio interface connects/switches
    if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        if (!this._hasUserUnlocked) return;
        clearTimeout(this._deviceBounceTimer);
        this._deviceBounceTimer = setTimeout(() => {
          this.refreshAudioOutput().catch(() => {});
        }, 350);
      });
    }
    this.limiter.connect(this.splitter);
    this.splitter.connect(this.analyserL, 0);
    this.splitter.connect(this.analyserR, 1);

    // Recording destination (created lazily only if WebM fallback is used — avoids extra GStreamer/Bluetooth pipelines)
    this.recordDest = null;
    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.isRecording = false;
    this._recordingMode = 'webm'; // 'wav' | 'webm'
    this._wavTapNode = null;
    this._wavChunksL = [];
    this._wavChunksR = [];
    this._wavResolveStop = null;

    // Dual Audio Output Routing (created lazily only when user picks a 2nd headphone sound card via setSinkId)
    this.cueStreamDest = null;
    this._cueSinkEl = null;
    this.dualCueActive = false;
    this.masterSinkId = '';
    this.cueSinkId = '';
    this.workletReady = false;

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

    // Create Decks A, B and optional 4-deck C & D (zero CPU overhead when empty/paused)
    this.deckA = new DeckAudio('A', this.ctx, this.masterMixBus, this.cueBus, this.fxInputBus);
    this.deckB = new DeckAudio('B', this.ctx, this.masterMixBus, this.cueBus, this.fxInputBus);
    this.deckC = new DeckAudio('C', this.ctx, this.masterMixBus, this.cueBus, this.fxInputBus);
    this.deckD = new DeckAudio('D', this.ctx, this.masterMixBus, this.cueBus, this.fxInputBus);
    this.deckC.setCrossfaderGain(1.0);
    this.deckD.setCrossfaderGain(1.0);
    this.deckC.setChannelFader(0.8);
    this.deckD.setChannelFader(0.8);

    // Microphone Input + Auto-Talkover state
    this.micActive = false;
    this.talkoverEnabled = true;
    this.micStream = null;
    this.micSource = null;
    this.micGain = this.ctx.createGain();
    this.micGain.gain.value = 0.85;
    this.micHp = this.ctx.createBiquadFilter();
    this.micHp.type = 'highpass';
    this.micHp.frequency.value = 110;
    this.micAnalyser = this.ctx.createAnalyser();
    this.micAnalyser.fftSize = 256;
    this._micBuf = new Float32Array(256);
    this._lastMicSpeechMs = 0;
    this._talkoverDucked = false;
    this.micHp.connect(this.micAnalyser);
    this.micAnalyser.connect(this.micGain);
    this.micGain.connect(this.limiter);

    // Instant Library Track Preview Player (routed cleanly without touching Deck A/B/C/D)
    this._previewSrc = null;
    this._previewTimer = null;
    this._previewTrackId = null;
    this._previewGain = this.ctx.createGain();
    this._previewGain.gain.value = 0.7;
    this._previewGain.connect(this.cueBus);
    this._previewMasterTap = this.ctx.createGain();
    this._previewMasterTap.gain.value = 0.45;
    this._previewGain.connect(this._previewMasterTap);
    this._previewMasterTap.connect(this.masterVolumeGain);

    // Create Sampler (routed to masterMixBus)
    this.sampler = new Sampler(this.ctx, this.masterMixBus);

    // Crossfader state
    this.crossfader = 0; // -1 (A) .. 0 (center) .. +1 (B)
    this.crossfaderCurve = 'mix'; // mix | linear | scratch
    this.crossfaderReverse = false;
    this._applyCrossfader();
    this._applyFxRouting();

    // Load Key Lock + WAV Recorder AudioWorklets asynchronously (zero-crash fallback if unsupported)
    this._initWorklets();
  }

  async _initWorklets() {
    if (!this.ctx.audioWorklet) return;
    try {
      await this.ctx.audioWorklet.addModule('js/audio/KeyLockWorklet.js');
      const klA = new AudioWorkletNode(this.ctx, 'keylock-processor', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      const klB = new AudioWorkletNode(this.ctx, 'keylock-processor', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      this.deckA.attachKeyLockNode(klA);
      this.deckB.attachKeyLockNode(klB);

      const tap = new AudioWorkletNode(this.ctx, 'wav-tap-processor', { numberOfInputs: 1, numberOfOutputs: 0 });
      // Keep WAV tap disconnected until user actually starts recording (zero AudioWorklet overhead during playback!)
      tap.port.onmessage = (e) => {
        const d = e.data;
        if (!d) return;
        if (d.l && d.r) {
          this._wavChunksL.push(d.l);
          this._wavChunksR.push(d.r);
        }
        if (d.done && this._wavResolveStop) {
          this._finishWavRecording();
        }
      };
      this._wavTapNode = tap;
      this._wavTapConnected = false;
      this.workletReady = true;
    } catch (err) {
      console.warn('[MixDeck AudioWorklet fallback]', err);
    }
  }

  _encodeWavChunks(chunksL, chunksR, sampleRate) {
    let totalSamples = 0;
    for (const c of chunksL) totalSamples += c.length;
    const dataSize = totalSamples * 4; // stereo 16-bit
    const buf = new ArrayBuffer(44 + dataSize);
    const dv = new DataView(buf);
    const wStr = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
    wStr(0, 'RIFF');
    dv.setUint32(4, 36 + dataSize, true);
    wStr(8, 'WAVE');
    wStr(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 2, true);
    dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * 4, true);
    dv.setUint16(32, 4, true);
    dv.setUint16(34, 16, true);
    wStr(36, 'data');
    dv.setUint32(40, dataSize, true);

    let p = 44;
    for (let k = 0; k < chunksL.length; k++) {
      const l = chunksL[k];
      const r = chunksR[k];
      for (let i = 0; i < l.length; i++) {
        const sl = Math.max(-1, Math.min(1, l[i]));
        const sr = Math.max(-1, Math.min(1, r[i]));
        dv.setInt16(p, sl < 0 ? sl * 0x8000 : sl * 0x7fff, true);
        dv.setInt16(p + 2, sr < 0 ? sr * 0x8000 : sr * 0x7fff, true);
        p += 4;
      }
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  async setMasterOutputDevice(deviceId) {
    this.masterSinkId = deviceId || '';
    if (typeof this.ctx.setSinkId === 'function') {
      await this.ctx.setSinkId(this.masterSinkId);
      return true;
    }
    return false;
  }

  async setCueOutputDevice(deviceId) {
    this.cueSinkId = deviceId || '';
    if (!this.cueSinkId) {
      this.dualCueActive = false;
      if (this._cueSinkEl) {
        this._cueSinkEl.muted = true;
        try { this._cueSinkEl.pause(); } catch (_) {}
      }
      this._updateMonitoringGains();
      return true;
    }
    if (!this.cueStreamDest) {
      this.cueStreamDest = this.ctx.createMediaStreamDestination();
      this.cueBus.connect(this.cueStreamDest);
    }
    if (!this._cueSinkEl) {
      this._cueSinkEl = document.createElement('audio');
      this._cueSinkEl.autoplay = true;
      this._cueSinkEl.srcObject = this.cueStreamDest.stream;
      this._cueSinkEl.muted = true;
    }
    if (typeof this._cueSinkEl.setSinkId === 'function') {
      await this._cueSinkEl.setSinkId(this.cueSinkId);
      this._cueSinkEl.muted = false;
      this._cueSinkEl.volume = Math.max(0, Math.min(1, this.cueVolume));
      try { await this._cueSinkEl.play(); } catch (_) {}
      this.dualCueActive = true;
      this._updateMonitoringGains();
      return true;
    }
    return false;
  }

  /**
   * Force le système audio (PipeWire / PulseAudio / Bluetooth / WASAPI) à ré-attacher
   * la sortie audio par défaut (utile après connexion d'un casque Bluetooth en cours de session).
   */
  async refreshAudioOutput() {
    this._hasUserUnlocked = true;
    try {
      if (typeof this.ctx.setSinkId === 'function' && !this.masterSinkId) {
        await this.ctx.setSinkId('');
      }
    } catch (_) {}
    try {
      if (this.ctx.state === 'running') {
        await this.ctx.suspend();
        await new Promise((r) => setTimeout(r, 90));
      }
      await this.ctx.resume();
    } catch (_) {}
    return this.ctx.state === 'running';
  }

  async resume() {
    this._hasUserUnlocked = true;
    if (this.ctx.state !== 'running') {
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
    const anyPfl = (this.deckA && this.deckA.pflActive)
      || (this.deckB && this.deckB.pflActive)
      || (this.deckC && this.deckC.pflActive)
      || (this.deckD && this.deckD.pflActive);

    if (this.dualCueActive) {
      // Dedicated hardware headphone card active -> Master stays 100% clean stereo on speakers!
      this.splitMasterOutGain.gain.setTargetAtTime(0, now, 0.015);
      this.splitCueOutGain.gain.setTargetAtTime(0, now, 0.015);
      this.normalMasterOut.gain.setTargetAtTime(1.0, now, 0.015);
      this.normalCueOut.gain.setTargetAtTime(0.0, now, 0.015);
      if (this._cueSinkEl) {
        this._cueSinkEl.volume = Math.max(0, Math.min(1, this.cueVolume));
      }
      return;
    }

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
    const map = { A: this.deckA, B: this.deckB, C: this.deckC, D: this.deckD };
    const deck = map[deckId];
    if (!deck) return;
    deck.setPfl(active);
    this._updateMonitoringGains();
  }

  // ==================== MICROPHONE + AUTO-TALKOVER ====================

  async enableMic() {
    if (this.micActive) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Entrée micro non supportée par ce navigateur');
    }
    await this.resume();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.micStream = stream;
    this.micSource = this.ctx.createMediaStreamSource(stream);
    this.micSource.connect(this.micHp);
    this.micActive = true;
    return true;
  }

  disableMic() {
    if (this.micSource) {
      try { this.micSource.disconnect(); } catch (_) {}
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.micActive = false;
    if (this._talkoverDucked) {
      this._talkoverDucked = false;
      this._safeTarget(this.masterMixBus.gain, 1.0, 0.12);
    }
  }

  setMicGain(v) {
    this._safeTarget(this.micGain.gain, Math.max(0, Math.min(1.8, v * 1.4)), 0.02);
  }

  setTalkover(enabled) {
    this.talkoverEnabled = Boolean(enabled);
    if (!this.talkoverEnabled && this._talkoverDucked) {
      this._talkoverDucked = false;
      this._safeTarget(this.masterMixBus.gain, 1.0, 0.12);
    }
  }

  tickTalkover(nowMs) {
    if (!this.micActive) return 0;
    this.micAnalyser.getFloatTimeDomainData(this._micBuf);
    let peak = 0;
    for (let i = 0; i < this._micBuf.length; i += 2) {
      const a = Math.abs(this._micBuf[i]);
      if (a > peak) peak = a;
    }
    if (this.talkoverEnabled) {
      if (peak > 0.038) {
        this._lastMicSpeechMs = nowMs;
        if (!this._talkoverDucked) {
          this._talkoverDucked = true;
          this._safeTarget(this.masterMixBus.gain, 0.28, 0.04); // −11 dB smooth ducking
        }
      } else if (this._talkoverDucked && nowMs - this._lastMicSpeechMs > 650) {
        this._talkoverDucked = false;
        this._safeTarget(this.masterMixBus.gain, 1.0, 0.18);
      }
    }
    return Math.min(1, peak * 3.5);
  }

  // ==================== INSTANT LIBRARY PREVIEW PLAYER ====================

  playPreview(trackId, audioBuffer, onEnded = null) {
    this.stopPreview();
    if (!audioBuffer) return;
    this.resume();
    // Mute preview on main speakers if dedicated dual headphone card is active!
    this._safeTarget(this._previewMasterTap.gain, this.dualCueActive ? 0.0 : 0.45, 0.01);

    const src = this.ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(this._previewGain);
    const startOffset = audioBuffer.duration > 30 ? Math.min(audioBuffer.duration - 12, audioBuffer.duration * 0.25) : 0;
    const playLen = Math.min(14, Math.max(2, audioBuffer.duration - startOffset));
    src.start(0, startOffset, playLen);
    this._previewSrc = src;
    this._previewTrackId = trackId;
    src.onended = () => {
      if (this._previewSrc === src) {
        this._previewSrc = null;
        this._previewTrackId = null;
        if (onEnded) onEnded();
      }
    };
  }

  stopPreview() {
    if (this._previewSrc) {
      const old = this._previewSrc;
      this._previewSrc = null;
      this._previewTrackId = null;
      try { old.onended = null; old.stop(); old.disconnect(); } catch (_) {}
    }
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
    if (!this.deckA.isPlaying && !this.deckB.isPlaying && !this.deckC.isPlaying && !this.deckD.isPlaying && !this.fxState.enabled && !this.micActive) {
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

  getSpectrumBands() {
    const out = this._specOut;
    if (!this.deckA.isPlaying && !this.deckB.isPlaying) {
      out.low = 0; out.mid = 0; out.high = 0; out.peak = 0;
      return out;
    }
    this.analyserL.getByteFrequencyData(this._fftBins);
    const n = this._fftBins.length;
    let low = 0, mid = 0, high = 0;
    const b1 = Math.max(2, Math.floor(n * 0.06));
    const b2 = Math.max(b1 + 2, Math.floor(n * 0.35));
    for (let i = 0; i < b1; i++) low += this._fftBins[i];
    for (let i = b1; i < b2; i++) mid += this._fftBins[i];
    for (let i = b2; i < n; i++) high += this._fftBins[i];
    out.low = Math.min(1, (low / (b1 * 255)) * 1.15);
    out.mid = Math.min(1, (mid / ((b2 - b1) * 255)) * 1.35);
    out.high = Math.min(1, (high / ((n - b2) * 255)) * 1.8);
    out.peak = Math.max(out.low, out.mid, out.high);
    return out;
  }

  _finishWavRecording() {
    clearTimeout(this._wavStopTimer);
    if (this._wavTapNode && this._wavTapConnected) {
      try { this.limiter.disconnect(this._wavTapNode); } catch (_) {}
      this._wavTapConnected = false;
    }
    const resolve = this._wavResolveStop;
    this._wavResolveStop = null;
    const blob = this._encodeWavChunks(this._wavChunksL, this._wavChunksR, this.ctx.sampleRate);
    this._wavChunksL = [];
    this._wavChunksR = [];
    if (resolve) resolve({ blob, ext: 'wav' });
  }

  startRecording(preferWav = true) {
    if (this.isRecording) return false;

    if (preferWav && this._wavTapNode) {
      this._wavChunksL = [];
      this._wavChunksR = [];
      this._recordingMode = 'wav';
      if (!this._wavTapConnected) {
        try {
          this.limiter.connect(this._wavTapNode);
          this._wavTapConnected = true;
        } catch (_) {}
      }
      this._wavTapNode.port.postMessage({ cmd: 'start' });
      this.isRecording = true;
      return true;
    }

    if (typeof MediaRecorder === 'undefined') return false;
    if (!this.recordDest) {
      this.recordDest = this.ctx.createMediaStreamDestination();
      this.limiter.connect(this.recordDest);
    }
    this._recordingMode = 'webm';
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
    if (!this.isRecording) return Promise.resolve(null);
    this.isRecording = false;

    if (this._recordingMode === 'wav' && this._wavTapNode) {
      return new Promise((resolve) => {
        this._wavResolveStop = resolve;
        this._wavTapNode.port.postMessage({ cmd: 'stop' });
        // Safety fallback in case AudioContext was suspended when stopping REC
        clearTimeout(this._wavStopTimer);
        this._wavStopTimer = setTimeout(() => {
          if (this._wavResolveStop) this._finishWavRecording();
        }, 1200);
      });
    }

    return new Promise((resolve) => {
      if (!this.mediaRecorder) {
        resolve(null);
        return;
      }
      this.mediaRecorder.onstop = () => {
        const type = this.mediaRecorder.mimeType || 'audio/webm';
        const blob = new Blob(this.recordedChunks, { type });
        this.recordedChunks = [];
        resolve({ blob, ext: 'webm' });
      };
      this.mediaRecorder.stop();
    });
  }
}

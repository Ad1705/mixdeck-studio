/**
 * DeckAudio — Moteur audio complet d'une platine DJ (Platine A ou B).
 * Gère la lecture, le pitch/tempo, le scratch (avant & arrière), le mode CUE CDJ,
 * les 8 Hot Cues, les boucles synchronisées au BPM, l'EQ 3 bandes + Kill,
 * le filtre Color FX (LPF/HPF), le niveau PFL (casque) et l'analyseur VU.
 */

export const HOT_CUE_COLORS = [
  '#ff3b5c', '#ff9100', '#ffd600', '#00e676',
  '#00e5ff', '#2979ff', '#b388ff', '#ff4081',
];

export class DeckAudio {
  constructor(id, audioCtx, masterBus, cueBus, fxSendBus) {
    this.id = id;
    this.ctx = audioCtx;

    // Audio buffers & track metadata
    this.buffer = null;
    this.reversedBuffer = null;
    this.trackMeta = null;
    this.analysis = null;

    // Playback state
    this.isPlaying = false;
    this.source = null;
    this.aiSources = [];
    this._brakeSources = [];
    this.direction = 1; // 1 = forward, -1 = reverse
    this.reverseHold = false;
    this._barBeatOut = { bar: 1, beat: 1, phraseBar: 1 };

    // Hybrid Stems (Real-time DSP + optional 4-track AI Demucs)
    this.stemEnabled = { vocals: true, drums: true, bass: true, other: true };
    this.stemMode = 'dsp'; // 'dsp' | 'ai'
    this.aiStems = null;
    this.aiStemsReversed = null;

    // Drift-free timeline anchor
    this.anchorCtxTime = 0;
    this.anchorTrackTime = 0;
    this.pausedTime = 0;

    // Tempo / Pitch / Scratch
    this.pitchPercent = 0;     // -range..+range (e.g., -8..+8)
    this.pitchRange = 8;       // 8, 16, or 50 (%)
    this.nudgeOffset = 0;      // temporary pitch bend (-0.08..+0.08)
    this.scratching = false;
    this.scratchVelocity = 0; // signed playback rate during scratch
    this.wasPlayingBeforeScratch = false;
    this.vinylBrake = false;   // optional smooth stop

    // Cue & Hot Cues
    this.cuePoint = 0;
    this.cuePreviewing = false;
    this.hotCues = new Array(8).fill(null); // { time, color }

    // Loop state
    this.loopActive = false;
    this.loopStart = 0;
    this.loopEnd = 0;
    this.loopBeats = 4;

    // Pro DJ Performance Modes: Quantize, Slip Mode, Key Lock (Master Tempo), Loop Roll & Pitch Play
    this.quantize = true;
    this.slipMode = false;
    this.slipActive = false;
    this.slipAnchorCtxTime = 0;
    this.slipAnchorTrackTime = 0;
    this.keyLock = false;
    this.keyLockNode = null;
    this._keyLockSpliced = false;
    this._loopRollActive = false;
    this._loopRollPrevSlip = false;
    this.pitchPlayMode = false;
    this.pitchPlaySemitones = 0;
    this.pitchPlayAnchorCue = 0;

    // Tap tempo history
    this._tapTimes = [];

    // Mixer channel parameters
    this.trim = 1.0;
    this.eqValues = { low: 0, mid: 0, high: 0 };
    this.eqKills = { low: false, mid: false, high: false };
    this.colorFxMode = 'filter'; // filter | noise | echo | sweep | crush
    this.filterValue = 0; // -1 .. 0 (OFF) .. +1
    this.channelFader = 0.85;
    this.crossfaderGainVal = 1.0;
    this.pflActive = false;
    this.fxSendActive = false;

    // Build Web Audio graph
    this._buildGraph(masterBus, cueBus, fxSendBus);
  }

  _buildGraph(masterBus, cueBus, fxSendBus) {
    const c = this.ctx;

    // Source anti-click gain -> Key Lock splice bus (pre-stems)
    this.sourceGain = c.createGain();
    this.sourceGain.gain.value = 1.0;

    this.postKeyLock = c.createGain();
    this.postKeyLock.gain.value = 1.0;
    this.sourceGain.connect(this.postKeyLock);

    // Dedicated AI Stem Gains (4 sample-locked AudioBufferSourceNodes -> sourceGain)
    this.aiStemGains = {};
    for (const s of ['vocals', 'drums', 'bass', 'other']) {
      const g = c.createGain();
      g.gain.value = 1.0;
      g.connect(this.sourceGain);
      this.aiStemGains[s] = g;
    }

    // Hybrid Stems Router: transparent bypass vs real-time 4-stem DSP matrix
    this.dspBypassGain = c.createGain();
    this.dspBypassGain.gain.value = 1.0;

    this.dspMatrixOut = c.createGain();
    this.dspMatrixOut.gain.value = 0.0;

    // --- Real-Time DSP 4-Stem Matrix ---
    this.dspStemGains = {
      vocals: c.createGain(),
      drums: c.createGain(),
      bass: c.createGain(),
      other: c.createGain(),
    };

    // 1. BASS Stem (< 220 Hz, 2-pole lowpass)
    const bassLp1 = c.createBiquadFilter();
    bassLp1.type = 'lowpass';
    bassLp1.frequency.value = 220;
    const bassLp2 = c.createBiquadFilter();
    bassLp2.type = 'lowpass';
    bassLp2.frequency.value = 220;
    this.postKeyLock.connect(bassLp1);
    bassLp1.connect(bassLp2);
    bassLp2.connect(this.dspStemGains.bass);
    this.dspStemGains.bass.connect(this.dspMatrixOut);

    // High-pass > 220 Hz feed for Mid/Side Vocal + Inst + Drums
    const aboveBassHp = c.createBiquadFilter();
    aboveBassHp.type = 'highpass';
    aboveBassHp.frequency.value = 220;
    this.postKeyLock.connect(aboveBassHp);

    // Mid/Side decomposition (Mid = 0.5*(L+R), Side = 0.5*(L-R))
    const msSplit = c.createChannelSplitter(2);
    aboveBassHp.connect(msSplit);

    const midL = c.createGain(); midL.gain.value = 0.5;
    const midR = c.createGain(); midR.gain.value = 0.5;
    const midBus = c.createGain();
    msSplit.connect(midL, 0);
    msSplit.connect(midR, 1);
    midL.connect(midBus);
    midR.connect(midBus);

    const sideL = c.createGain(); sideL.gain.value = 0.5;
    const sideR = c.createGain(); sideR.gain.value = -0.5;
    const sideBus = c.createGain();
    msSplit.connect(sideL, 0);
    msSplit.connect(sideR, 1);
    sideL.connect(sideBus);
    sideR.connect(sideBus);

    // 2. VOCALS Stem (Center Mid presence band 280 Hz – 4000 Hz)
    const vocHp = c.createBiquadFilter();
    vocHp.type = 'highpass';
    vocHp.frequency.value = 280;
    const vocLp = c.createBiquadFilter();
    vocLp.type = 'lowpass';
    vocLp.frequency.value = 4000;
    midBus.connect(vocHp);
    vocHp.connect(vocLp);
    vocLp.connect(this.dspStemGains.vocals);
    this.dspStemGains.vocals.connect(this.dspMatrixOut);

    // 3. INST / OTHER Stem (Stereo Side re-widened L=+1/R=-1 + low-mid harmonic warmth)
    const sideLp = c.createBiquadFilter();
    sideLp.type = 'lowpass';
    sideLp.frequency.value = 6500;
    sideBus.connect(sideLp);

    const sideInvR = c.createGain(); sideInvR.gain.value = -1.25;
    const sidePosL = c.createGain(); sidePosL.gain.value = 1.25;
    const sideMerger = c.createChannelMerger(2);
    sideLp.connect(sidePosL);
    sideLp.connect(sideInvR);
    sidePosL.connect(sideMerger, 0, 0);
    sideInvR.connect(sideMerger, 0, 1);
    sideMerger.connect(this.dspStemGains.other);

    // Gentle low-mid body for mono compatibility when vocals are muted
    const warmMidLp = c.createBiquadFilter();
    warmMidLp.type = 'lowpass';
    warmMidLp.frequency.value = 480;
    const warmMidGain = c.createGain();
    warmMidGain.gain.value = 0.35;
    midBus.connect(warmMidLp);
    warmMidLp.connect(warmMidGain);
    warmMidGain.connect(this.dspStemGains.other);
    this.dspStemGains.other.connect(this.dspMatrixOut);

    // 4. DRUMS Stem (Crisp highs > 4000 Hz + punchy kick/snare snap ~170 Hz)
    const drumHiHp = c.createBiquadFilter();
    drumHiHp.type = 'highpass';
    drumHiHp.frequency.value = 4000;
    aboveBassHp.connect(drumHiHp);
    drumHiHp.connect(this.dspStemGains.drums);

    const drumSnapBp = c.createBiquadFilter();
    drumSnapBp.type = 'bandpass';
    drumSnapBp.frequency.value = 175;
    drumSnapBp.Q.value = 1.3;
    const drumSnapGain = c.createGain();
    drumSnapGain.gain.value = 0.6;
    this.postKeyLock.connect(drumSnapBp);
    drumSnapBp.connect(drumSnapGain);
    drumSnapGain.connect(this.dspStemGains.drums);
    this.dspStemGains.drums.connect(this.dspMatrixOut);

    // Trim / Gain
    this.trimGain = c.createGain();
    this.trimGain.gain.value = this.trim;

    // 3-band EQ
    this.eqLow = c.createBiquadFilter();
    this.eqLow.type = 'lowshelf';
    this.eqLow.frequency.value = 250;
    this.eqLow.gain.value = 0;

    this.eqMid = c.createBiquadFilter();
    this.eqMid.type = 'peaking';
    this.eqMid.frequency.value = 1100;
    this.eqMid.Q.value = 0.85;
    this.eqMid.gain.value = 0;

    this.eqHigh = c.createBiquadFilter();
    this.eqHigh.type = 'highshelf';
    this.eqHigh.frequency.value = 3400;
    this.eqHigh.gain.value = 0;

    // Color FX Filter (bipolar LPF / HPF / Sweep) + Parallel DJM Color FX branches (Noise, Dub Echo, Crush)
    this.colorFilter = c.createBiquadFilter();
    this.colorFilter.type = 'lowpass';
    this.colorFilter.frequency.value = 22000;
    this.colorFilter.Q.value = 0.7;

    this.colorOut = c.createGain();
    this.colorOut.gain.value = 1.0;
    this.colorFilter.connect(this.colorOut);

    // DJM Color FX — Dub Echo branch
    this.cfxEchoIn = c.createGain();
    this.cfxEchoIn.gain.value = 0;
    this.cfxEchoDelay = c.createDelay(1.5);
    this.cfxEchoDelay.delayTime.value = 0.25;
    this.cfxEchoFb = c.createGain();
    this.cfxEchoFb.gain.value = 0.42;
    this.cfxEchoFilt = c.createBiquadFilter();
    this.cfxEchoFilt.type = 'bandpass';
    this.cfxEchoFilt.frequency.value = 1800;
    this.cfxEchoFilt.Q.value = 0.8;
    this.cfxEchoOut = c.createGain();
    this.cfxEchoOut.gain.value = 0;
    this.eqHigh.connect(this.cfxEchoIn);
    this.cfxEchoIn.connect(this.cfxEchoDelay);
    this.cfxEchoDelay.connect(this.cfxEchoFilt);
    this.cfxEchoFilt.connect(this.cfxEchoFb);
    this.cfxEchoFb.connect(this.cfxEchoDelay);
    this.cfxEchoFilt.connect(this.cfxEchoOut);
    this.cfxEchoOut.connect(this.colorOut);

    // DJM Color FX — Bitcrush branch
    this.cfxCrushIn = c.createGain();
    this.cfxCrushIn.gain.value = 0;
    this.cfxCrushShaper = c.createWaveShaper();
    const cCurve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i * 2) / 1024 - 1;
      cCurve[i] = Math.round(x * 8) / 8;
    }
    this.cfxCrushShaper.curve = cCurve;
    this.cfxCrushOut = c.createGain();
    this.cfxCrushOut.gain.value = 0;
    this.eqHigh.connect(this.cfxCrushIn);
    this.cfxCrushIn.connect(this.cfxCrushShaper);
    this.cfxCrushShaper.connect(this.cfxCrushOut);
    this.cfxCrushOut.connect(this.colorOut);

    // DJM Color FX — White Noise generator branch (lazy-started only when Noise mode is turned!)
    this.cfxNoiseFilt = c.createBiquadFilter();
    this.cfxNoiseFilt.type = 'bandpass';
    this.cfxNoiseFilt.frequency.value = 1200;
    this.cfxNoiseFilt.Q.value = 1.6;
    this.cfxNoiseGain = c.createGain();
    this.cfxNoiseGain.gain.value = 0;
    this.cfxNoiseFilt.connect(this.cfxNoiseGain);
    this.cfxNoiseGain.connect(this.colorOut);
    this._cfxNoiseSrc = null;

    // Channel VU Analyser (post-EQ, pre-fader like Pioneer DJM)
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.75;
    this._vuData = new Float32Array(this.analyser.fftSize);

    // PFL (Headphone Cue) Tap (pre-fader!)
    this.pflGain = c.createGain();
    this.pflGain.gain.value = 0;

    // Channel Volume Fader
    this.faderGain = c.createGain();
    this.faderGain.gain.value = this.channelFader;

    // Crossfader Gain
    this.xfaderGain = c.createGain();
    this.xfaderGain.gain.value = this.crossfaderGainVal;

    // FX Send Tap (post-fader, post-crossfader so FX matches mix)
    this.fxSendGain = c.createGain();
    this.fxSendGain.gain.value = 0;

    // Main stem router into Trim -> 3-band EQ -> Color Filter
    this.postKeyLock.connect(this.dspBypassGain);
    this.dspBypassGain.connect(this.trimGain);
    this.dspMatrixOut.connect(this.trimGain);
    this.trimGain.connect(this.eqLow);
    this.eqLow.connect(this.eqMid);
    this.eqMid.connect(this.eqHigh);
    this.eqHigh.connect(this.colorFilter);

    // Taps after Color FX stage
    this.colorOut.connect(this.analyser);
    this.colorOut.connect(this.pflGain);
    this.pflGain.connect(cueBus);

    // Main path
    this.colorOut.connect(this.faderGain);
    this.faderGain.connect(this.xfaderGain);
    this.xfaderGain.connect(masterBus);

    // FX Send tap
    this.xfaderGain.connect(this.fxSendGain);
    this.fxSendGain.connect(fxSendBus);
  }

  attachKeyLockNode(workletNode) {
    if (!workletNode || this.keyLockNode) return;
    // Keep direct sourceGain -> postKeyLock hardware bypass until Key Lock is actively needed!
    // Prevents WebKit2GTK / Bluetooth AudioWorklet silence issues and saves CPU when MT is OFF.
    this.keyLockNode = workletNode;
    this._keyLockSpliced = false;
    this._updateKeyLockParams();
  }

  setKeyLock(enabled) {
    this.keyLock = Boolean(enabled);
    this._updateKeyLockParams();
  }

  _updateKeyLockParams() {
    if (!this.keyLockNode) return;
    const active = Boolean(
      this.keyLock
      && !this.scratching
      && !(this.pitchPlayMode && this.pitchPlaySemitones !== 0)
      && Math.abs(this.pitchRatio - 1.0) >= 0.0025
    );

    // Dynamically splice KeyLock AudioWorklet ONLY when actively pitch-shifting!
    if (active && !this._keyLockSpliced) {
      try {
        this.sourceGain.disconnect(this.postKeyLock);
        this.sourceGain.connect(this.keyLockNode);
        this.keyLockNode.connect(this.postKeyLock);
        this._keyLockSpliced = true;
      } catch (_) {
        try { this.sourceGain.connect(this.postKeyLock); } catch (_e) {}
        this._keyLockSpliced = false;
      }
    } else if (!active && this._keyLockSpliced) {
      try { this.sourceGain.disconnect(this.keyLockNode); } catch (_) {}
      try { this.keyLockNode.disconnect(this.postKeyLock); } catch (_) {}
      try { this.sourceGain.connect(this.postKeyLock); } catch (_) {}
      this._keyLockSpliced = false;
    }

    const factor = active ? Math.max(0.5, Math.min(2.0, 1 / Math.max(0.5, this.pitchRatio))) : 1.0;
    const now = this.ctx.currentTime;
    try {
      this.keyLockNode.parameters.get('enabled').setValueAtTime(active ? 1 : 0, now);
      this.keyLockNode.parameters.get('pitchFactor').setValueAtTime(factor, now);
    } catch (_) {}
  }

  setPitchPlayMode(enabled) {
    this.pitchPlayMode = Boolean(enabled);
    if (!this.pitchPlayMode && this.pitchPlaySemitones !== 0) {
      this._commitAnchor();
      this.pitchPlaySemitones = 0;
      this._applyLiveRate();
    }
  }

  /**
   * Mode Pitch Play : déclenche le Hot Cue ancre à une hauteur musicale (+ ou − demi-tons).
   */
  triggerPitchPlay(semitones) {
    if (!this.buffer) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const anchorHc = this.hotCues[this.pitchPlayAnchorCue] || this.hotCues.find(Boolean);
    const targetTime = anchorHc ? anchorHc.time : this.cuePoint;
    this.cuePreviewing = false;
    this.pitchPlaySemitones = semitones;
    this._updateKeyLockParams();
    this._startSourceAt(targetTime, this._activeSignedRate());
  }

  applyAutoCues() {
    if (!this.analysis || !Array.isArray(this.analysis.sections) || this.analysis.sections.length === 0) {
      return 0;
    }
    let count = 0;
    for (let i = 0; i < Math.min(4, this.analysis.sections.length); i++) {
      const sec = this.analysis.sections[i];
      this.hotCues[i] = {
        time: sec.time,
        end: null,
        color: sec.color || HOT_CUE_COLORS[i],
        name: sec.label,
      };
      count++;
    }
    return count;
  }

  startLoopRoll(beats) {
    if (!this.buffer || !this.baseBpm) return;
    if (this._loopRollActive) return;
    this._loopRollActive = true;
    this._loopRollPrevSlip = this.slipMode;
    this.slipMode = true;
    this._beginSlipIfEnabled();

    const cur = this.getCurrentTime();
    const beatSec = 60 / this.baseBpm;
    const start = this.quantize ? this._quantizeTime(cur, 0.25) : cur;
    const end = Math.min(this.duration - 0.02, start + beats * beatSec);
    if (end - start < 0.03) return;

    this.loopBeats = beats;
    this.loopStart = start;
    this.loopEnd = end;
    this.loopActive = true;
    if (this.isPlaying && !this.reverseHold) {
      this._startSourceAt(Math.max(start, Math.min(cur, end - 0.01)), this._activeSignedRate());
    }
  }

  endLoopRoll() {
    if (!this._loopRollActive) return;
    this._loopRollActive = false;
    this.exitLoop();
    this.slipMode = this._loopRollPrevSlip;
    if (!this.slipMode) this.slipActive = false;
  }

  _safeTarget(param, value, timeConstant = 0.015) {
    if (!param || !Number.isFinite(value)) return;
    try {
      param.setTargetAtTime(value, this.ctx.currentTime, timeConstant);
    } catch (_) {}
  }

  /**
   * Charge un nouvel AudioBuffer + métadonnées + analyse sur la platine.
   * Restaure aussi les Hot Cues, Memory Cues et Boucles (ex: depuis Rekordbox).
   */
  loadTrack(audioBuffer, analysis, meta, presetCues = null) {
    if (!audioBuffer || !Number.isFinite(audioBuffer.duration) || audioBuffer.duration <= 0) {
      throw new Error('Tampon audio vide ou invalide');
    }
    this.stopSource();
    this.isPlaying = false;
    this.cuePreviewing = false;
    this.loopActive = false;
    this.loopStart = 0;
    this.loopEnd = 0;
    this.reverseHold = false;
    this.direction = 1;
    this.slipActive = false;

    this.buffer = audioBuffer;
    // Lazy-create reversedBuffer only when reverse/back-scratch is actually used (2x faster load, ~50% less RAM!)
    this.reversedBuffer = null;
    this.analysis = analysis;
    this.trackMeta = meta;

    // Reset Stems state for newly loaded track
    this.aiStems = null;
    this.aiStemsReversed = null;
    this.stemMode = 'dsp';
    this.stemEnabled = { vocals: true, drums: true, bass: true, other: true };
    this._applyStemGains();

    this.hotCues = new Array(8).fill(null);

    // Restore preset Rekordbox Hot Cues (A..H) if provided
    if (presetCues && Array.isArray(presetCues.hotCues)) {
      for (let i = 0; i < 8; i++) {
        const hc = presetCues.hotCues[i];
        if (hc && typeof hc.time === 'number' && hc.time >= 0 && hc.time < audioBuffer.duration) {
          this.hotCues[i] = {
            time: hc.time,
            end: (typeof hc.end === 'number' && hc.end > hc.time) ? hc.end : null,
            color: hc.color || HOT_CUE_COLORS[i],
            name: hc.name || '',
          };
        }
      }
    }

    // Restore saved Rekordbox loop (ready for RELOOP)
    if (presetCues && Array.isArray(presetCues.loops) && presetCues.loops.length > 0) {
      const lp = presetCues.loops[0];
      if (typeof lp.time === 'number' && typeof lp.end === 'number' && lp.end > lp.time && lp.end <= audioBuffer.duration) {
        this.loopStart = lp.time;
        this.loopEnd = lp.end;
      }
    }

    // Set initial Cue Point to first Rekordbox Memory Cue if available, else firstBeat
    let initialCue = analysis.firstBeat || 0;
    if (presetCues && typeof presetCues.cuePoint === 'number' && presetCues.cuePoint >= 0 && presetCues.cuePoint < audioBuffer.duration) {
      initialCue = presetCues.cuePoint;
    } else if (presetCues && Array.isArray(presetCues.memoryCues) && presetCues.memoryCues.length > 0) {
      const mc = presetCues.memoryCues[0];
      if (typeof mc.time === 'number' && mc.time >= 0 && mc.time < audioBuffer.duration) {
        initialCue = mc.time;
      }
    }

    this.cuePoint = initialCue;
    this.pausedTime = initialCue;
    this.anchorTrackTime = initialCue;
  }

  _ensureReversedBuffer() {
    if (!this.reversedBuffer && this.buffer) {
      this.reversedBuffer = this._createReversedBuffer(this.buffer);
    }
    return this.reversedBuffer;
  }

  _ensureAiStemsReversed() {
    if (!this.aiStemsReversed && this.aiStems) {
      this.aiStemsReversed = {};
      for (const name of ['vocals', 'drums', 'bass', 'other']) {
        if (this.aiStems[name]) {
          this.aiStemsReversed[name] = this._createReversedBuffer(this.aiStems[name]);
        }
      }
    }
    return this.aiStemsReversed;
  }

  _createReversedBuffer(buf) {
    const rev = this.ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const src = buf.getChannelData(ch);
      const dst = rev.getChannelData(ch);
      const len = src.length;
      for (let i = 0; i < len; i++) {
        dst[i] = src[len - 1 - i];
      }
    }
    return rev;
  }

  get duration() {
    return this.buffer ? this.buffer.duration : 0;
  }

  get baseBpm() {
    return this.analysis ? this.analysis.bpm : 0;
  }

  get firstBeat() {
    return this.analysis ? this.analysis.firstBeat : 0;
  }

  get pitchRatio() {
    const base = Math.max(0.25, 1 + this.pitchPercent / 100 + this.nudgeOffset);
    if (this.pitchPlayMode && this.pitchPlaySemitones !== 0) {
      return Math.max(0.25, Math.min(3.5, base * Math.pow(2, this.pitchPlaySemitones / 12)));
    }
    return base;
  }

  getEffectiveBpm() {
    return this.baseBpm * this.pitchRatio;
  }

  /**
   * Retourne la position exacte en secondes dans la piste.
   */
  getCurrentTime() {
    if (!this.buffer) return 0;
    if (!this.isPlaying) {
      return Math.max(0, Math.min(this.duration, this.pausedTime));
    }

    const elapsed = Math.max(0, this.ctx.currentTime - this.anchorCtxTime);
    const rate = this._activeSignedRate();
    let t = this.anchorTrackTime + elapsed * rate;

    if (this.loopActive && rate > 0 && this.loopEnd > this.loopStart) {
      const loopLen = this.loopEnd - this.loopStart;
      if (t >= this.loopEnd) {
        t = this.loopStart + ((t - this.loopStart) % loopLen);
      }
    }

    if (t < 0) t = 0;
    if (t > this.duration) t = this.duration;
    return t;
  }

  _activeSignedRate() {
    if (this.scratching) {
      return this.scratchVelocity;
    }
    const dir = this.reverseHold ? -1 : 1;
    return dir * this.pitchRatio;
  }

  /**
   * Snapshot l'ancre temporelle avant toute modification de vitesse ou direction.
   */
  _commitAnchor() {
    if (!this.buffer) return;
    if (this.isPlaying) {
      this.anchorTrackTime = this.getCurrentTime();
      this.anchorCtxTime = this.ctx.currentTime;
    } else {
      this.anchorTrackTime = this.pausedTime;
      this.anchorCtxTime = this.ctx.currentTime;
    }
  }

  /**
   * Démarre un nouveau AudioBufferSourceNode à la position exacte.
   */
  _startSourceAt(trackTime, signedRate) {
    this.stopSource();
    if (!this.buffer) return;

    const absRate = Math.abs(signedRate);
    if (absRate < 0.015) {
      // Virtually stopped (e.g., holding vinyl platter still)
      this.anchorTrackTime = trackTime;
      this.anchorCtxTime = this.ctx.currentTime;
      this.isPlaying = true;
      return;
    }

    const dir = signedRate >= 0 ? 1 : -1;
    this.direction = dir;
    const rateVal = Math.min(4.0, Math.max(0.05, absRate));

    let offset = Math.max(0, Math.min(this.duration - 0.005, trackTime));
    const useLoop = dir === 1 && this.loopActive && this.loopEnd > this.loopStart && offset < this.loopEnd;
    if (dir === -1) {
      offset = Math.max(0, Math.min(this.duration - 0.005, this.duration - offset));
    }

    // Smooth 5ms anti-click fade in
    const now = this.ctx.currentTime;
    this.sourceGain.gain.cancelScheduledValues(now);
    this.sourceGain.gain.setValueAtTime(0.001, now);
    this.sourceGain.gain.linearRampToValueAtTime(1.0, now + 0.006);

    const onEndHandler = (refSrc) => () => {
      if (this.source === refSrc && !this.scratching) {
        const cur = this.getCurrentTime();
        if ((this.direction === 1 && cur >= this.duration - 0.05) || (this.direction === -1 && cur <= 0.05)) {
          this.stopSource();
          this.isPlaying = false;
          this.pausedTime = this.direction === 1 ? this.duration : 0;
          this.anchorTrackTime = this.pausedTime;
        }
      }
    };

    if (this.stemMode === 'ai' && this.aiStems) {
      // True 4-track sample-locked AI Stems playback!
      const bank = dir === 1 ? this.aiStems : this._ensureAiStemsReversed();
      const srcs = [];
      for (const name of ['vocals', 'drums', 'bass', 'other']) {
        const buf = bank[name];
        if (!buf) continue;
        const s = this.ctx.createBufferSource();
        s.buffer = buf;
        s.playbackRate.value = rateVal;
        if (useLoop) {
          s.loop = true;
          s.loopStart = this.loopStart;
          s.loopEnd = this.loopEnd;
        }
        s.connect(this.aiStemGains[name]);
        srcs.push(s);
      }
      this.aiSources = srcs;
      this.source = srcs[0] || null;
      if (this.source) this.source.onended = onEndHandler(this.source);
      for (const s of srcs) {
        s.start(now, Math.min(offset, s.buffer.duration - 0.005));
      }
    } else {
      // Standard single buffer (with instant real-time DSP Stems matrix)
      const src = this.ctx.createBufferSource();
      src.buffer = dir === 1 ? this.buffer : this._ensureReversedBuffer();
      src.playbackRate.value = rateVal;
      if (useLoop) {
        src.loop = true;
        src.loopStart = this.loopStart;
        src.loopEnd = this.loopEnd;
      }
      src.connect(this.sourceGain);
      src.onended = onEndHandler(src);
      src.start(now, offset);
      this.source = src;
      this.aiSources = [];
    }

    this.anchorTrackTime = trackTime;
    this.anchorCtxTime = now;
    this.isPlaying = true;
  }

  stopSource() {
    if (this._brakeSources && this._brakeSources.length > 0) {
      const braking = this._brakeSources;
      this._brakeSources = [];
      for (const old of braking) {
        try {
          old.onended = null;
          old.stop();
          old.disconnect();
        } catch (_) {}
      }
    }
    if (this.aiSources && this.aiSources.length > 0) {
      const oldList = this.aiSources;
      this.aiSources = [];
      this.source = null;
      for (const old of oldList) {
        try {
          old.onended = null;
          old.stop();
          old.disconnect();
        } catch (_) {}
      }
      return;
    }
    if (this.source) {
      const old = this.source;
      this.source = null;
      try {
        old.onended = null;
        old.stop();
        old.disconnect();
      } catch (_) {}
    }
  }

  _allActiveSources() {
    return this.aiSources && this.aiSources.length > 0
      ? this.aiSources
      : (this.source ? [this.source] : []);
  }

  // ==================== TRANSPORT ====================

  play() {
    if (!this.buffer) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});

    // If latching from Cue Preview, just release preview lock
    if (this.cuePreviewing && this.isPlaying) {
      this.cuePreviewing = false;
      return;
    }

    if (this.isPlaying) return;
    if (this.pausedTime >= this.duration - 0.05) {
      this.pausedTime = 0;
    }
    this._startSourceAt(this.pausedTime, this._activeSignedRate());
  }

  pause() {
    if (!this.buffer) return;
    if (!this.isPlaying) return;

    this.cuePreviewing = false;
    const nowPos = this.getCurrentTime();

    if (this.vinylBrake && this.source) {
      // Short authentic vinyl slowdown (~220ms) across all active sources (single or 4 AI stems)
      const srcs = this._allActiveSources();
      const now = this.ctx.currentTime;
      this._brakeSources = srcs;
      try {
        for (const s of srcs) {
          s.onended = null;
          s.playbackRate.cancelScheduledValues(now);
          s.playbackRate.setValueAtTime(Math.max(0.05, s.playbackRate.value), now);
          s.playbackRate.exponentialRampToValueAtTime(0.05, now + 0.22);
          s.stop(now + 0.24);
        }
        this.sourceGain.gain.cancelScheduledValues(now);
        this.sourceGain.gain.setValueAtTime(1.0, now);
        this.sourceGain.gain.linearRampToValueAtTime(0.001, now + 0.23);
      } catch (_) {}
      this.source = null;
      this.aiSources = [];
      this.isPlaying = false;
      this.pausedTime = Math.min(this.duration, nowPos + 0.08);
      this.anchorTrackTime = this.pausedTime;
      return;
    }

    this.pausedTime = nowPos;
    this.anchorTrackTime = nowPos;
    this.isPlaying = false;
    this.stopSource();
  }

  togglePlay() {
    if (this.isPlaying && !this.cuePreviewing) {
      this.pause();
    } else {
      this.play();
    }
  }

  seek(timeSec) {
    if (!this.buffer || !Number.isFinite(timeSec)) return;
    const clamped = Math.max(0, Math.min(this.duration - 0.01, timeSec));
    if (this.isPlaying) {
      this._startSourceAt(clamped, this._activeSignedRate());
    } else {
      this.pausedTime = clamped;
      this.anchorTrackTime = clamped;
    }
  }

  /**
   * Comportement CUE authentique Pioneer CDJ :
   * - En lecture : stop et retour instantané au Cue Point
   * - En pause hors Cue : définit le nouveau Cue Point ici
   * - En pause sur le Cue : lecture temporaire tant que le bouton reste enfoncé
   */
  cueDown() {
    if (!this.buffer) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    if (this.isPlaying && !this.cuePreviewing) {
      this.pause();
      this.pausedTime = this.cuePoint;
      this.anchorTrackTime = this.cuePoint;
      return;
    }

    const cur = this.getCurrentTime();
    if (Math.abs(cur - this.cuePoint) > 0.08) {
      this.cuePoint = cur;
      this.pausedTime = cur;
      this.anchorTrackTime = cur;
    } else {
      this.cuePreviewing = true;
      this._startSourceAt(this.cuePoint, this._activeSignedRate());
    }
  }

  cueUp() {
    if (this.cuePreviewing) {
      this.cuePreviewing = false;
      this.isPlaying = false;
      this.stopSource();
      this.pausedTime = this.cuePoint;
      this.anchorTrackTime = this.cuePoint;
    }
  }

  // ==================== QUANTIZE, SLIP MODE, BEAT JUMP & BEATGRID ====================

  _quantizeTime(timeSec, beatFraction = 1) {
    if (!this.quantize || !this.baseBpm || this.baseBpm <= 0) return timeSec;
    const step = (60 / this.baseBpm) * beatFraction;
    const rel = timeSec - this.firstBeat;
    const snapped = this.firstBeat + Math.round(rel / step) * step;
    return Math.max(0, Math.min(this.duration - 0.01, snapped));
  }

  _beginSlipIfEnabled() {
    if (!this.slipMode || !this.isPlaying || this.slipActive) return;
    this.slipAnchorTrackTime = this.getCurrentTime();
    this.slipAnchorCtxTime = this.ctx.currentTime;
    this.slipActive = true;
  }

  getSlipTime() {
    if (!this.slipActive || !this.buffer) return this.getCurrentTime();
    const elapsed = Math.max(0, this.ctx.currentTime - this.slipAnchorCtxTime);
    return Math.max(0, Math.min(this.duration - 0.01, this.slipAnchorTrackTime + elapsed * this.pitchRatio));
  }

  isSlipRunning() {
    return this.slipActive && this.slipMode && this.isPlaying;
  }

  _commitSlipAnchor() {
    if (!this.slipActive) return;
    this.slipAnchorTrackTime = this.getSlipTime();
    this.slipAnchorCtxTime = this.ctx.currentTime;
  }

  _endSlipIfActive() {
    if (!this.slipActive) return false;
    // Stay in slip if another slip trigger (reverse/scratch/loop) is still active
    if (this.scratching || this.reverseHold || this.loopActive) return false;
    const target = this.getSlipTime();
    this.slipActive = false;
    if (this.isPlaying) {
      this._startSourceAt(target, this._activeSignedRate());
    } else {
      this.pausedTime = target;
      this.anchorTrackTime = target;
    }
    return true;
  }

  setSlipMode(enabled) {
    this.slipMode = Boolean(enabled);
    if (!this.slipMode) {
      this.slipActive = false;
    }
  }

  setQuantize(enabled) {
    this.quantize = Boolean(enabled);
  }

  /**
   * Beat Jump : saute instantanément de N temps (positif ou négatif) sans casser le tempo.
   * Si une boucle est active, déplace la fenêtre de boucle de N temps (Loop Move).
   */
  beatJump(beats) {
    if (!this.buffer) return;
    const bpm = this.baseBpm || 120;
    const deltaSec = beats * (60 / bpm);
    const cur = this.getCurrentTime();

    if (this.loopActive && this.loopEnd > this.loopStart) {
      const len = this.loopEnd - this.loopStart;
      const newStart = Math.max(0, Math.min(this.duration - len - 0.02, this.loopStart + deltaSec));
      const newEnd = newStart + len;
      const offsetInLoop = Math.max(0, Math.min(len - 0.01, cur - this.loopStart));
      this.loopStart = newStart;
      this.loopEnd = newEnd;
      this.seek(newStart + offsetInLoop);
      return;
    }

    const next = Math.max(0, Math.min(this.duration - 0.02, cur + deltaSec));
    this.seek(next);
  }

  /**
   * Décalage fin de la Beatgrid (±10ms) ou calage du 1er temps sur la tête de lecture.
   */
  shiftBeatgrid(deltaSec) {
    if (!this.analysis) return;
    const beatSec = 60 / (this.baseBpm || 120);
    let next = (this.analysis.firstBeat || 0) + deltaSec;
    while (next < 0) next += beatSec;
    while (next >= beatSec) next -= beatSec;
    this.analysis.firstBeat = Math.round(next * 10000) / 10000;
  }

  setBeatgridHere() {
    if (!this.analysis) return;
    const beatSec = 60 / (this.baseBpm || 120);
    const cur = this.getCurrentTime();
    this.analysis.firstBeat = Math.round((cur % beatSec) * 10000) / 10000;
  }

  // ==================== HOT CUES ====================

  triggerHotCue(index) {
    if (!this.buffer || index < 0 || index >= 8) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    const hc = this.hotCues[index];
    if (!hc) {
      // Set new Hot Cue at current position (quantized to nearest 1/4 beat when Quantize is ON)
      const pos = this._quantizeTime(this.getCurrentTime(), 0.25);
      this.hotCues[index] = {
        time: pos,
        color: HOT_CUE_COLORS[index],
      };
    } else {
      // Jump to Hot Cue (and activate loop if it is a Hot Loop from Rekordbox!)
      this.pitchPlayAnchorCue = index;
      this.cuePreviewing = false;
      if (hc.end && hc.end > hc.time + 0.05 && hc.end <= this.duration) {
        this.loopStart = hc.time;
        this.loopEnd = hc.end;
        this.loopActive = true;
        if (this.baseBpm) {
          this.loopBeats = Math.round(((hc.end - hc.time) / (60 / this.baseBpm)) * 4) / 4;
        }
      }
      if (this.isPlaying) {
        this._startSourceAt(hc.time, this._activeSignedRate());
      } else {
        this.pausedTime = hc.time;
        this._startSourceAt(hc.time, this._activeSignedRate());
      }
    }
  }

  clearHotCue(index) {
    if (index >= 0 && index < 8) {
      this.hotCues[index] = null;
    }
  }

  // ==================== PITCH / TEMPO / SYNC ====================

  setPitchPercent(percent) {
    if (!Number.isFinite(percent)) return;
    const clamped = Math.max(-this.pitchRange, Math.min(this.pitchRange, percent));
    this._commitAnchor();
    this._commitSlipAnchor();
    this.pitchPercent = clamped;
    this._applyLiveRate();
  }

  setPitchRange(range) {
    this.pitchRange = range;
    this.setPitchPercent(this.pitchPercent);
  }

  setNudge(offset) {
    this._commitAnchor();
    this.nudgeOffset = offset;
    this._applyLiveRate();
  }

  _applyLiveRate() {
    this._updateKeyLockParams();
    if (!this.isPlaying || this.scratching) return;
    const rate = Math.min(4, Math.max(0.05, Math.abs(this._activeSignedRate())));
    for (const s of this._allActiveSources()) {
      s.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.008);
    }
  }

  /**
   * Synchronise le BPM et optionnellement la phase du beat sur l'autre platine.
   */
  syncTo(otherDeck, alignPhase = true) {
    if (!this.buffer || !otherDeck.buffer || !this.baseBpm || !otherDeck.baseBpm) return;
    const targetBpm = otherDeck.getEffectiveBpm();
    const neededRatio = targetBpm / this.baseBpm;
    let neededPercent = (neededRatio - 1) * 100;

    // Auto-expand pitch range if needed so sync actually reaches target BPM
    if (Math.abs(neededPercent) > this.pitchRange) {
      this.pitchRange = Math.abs(neededPercent) <= 16 ? 16 : 50;
    }
    neededPercent = Math.max(-this.pitchRange, Math.min(this.pitchRange, neededPercent));
    this.setPitchPercent(neededPercent);

    // Align beat phase seamlessly if both are playing
    if (alignPhase && this.isPlaying && otherDeck.isPlaying) {
      const myPhase = this.getBeatPhase();
      const targetPhase = otherDeck.getBeatPhase();
      let phaseDiff = targetPhase - myPhase;
      if (phaseDiff > 0.5) phaseDiff -= 1;
      if (phaseDiff < -0.5) phaseDiff += 1;

      const beatDur = 60 / this.baseBpm;
      const newTime = this.getCurrentTime() + phaseDiff * beatDur;
      if (newTime >= 0 && newTime < this.duration) {
        this.seek(newTime);
      }
    }
  }

  /**
   * Retourne la phase du beat courant dans [0, 1).
   */
  getBeatPhase() {
    if (!this.baseBpm) return 0;
    const beatSec = 60 / this.baseBpm;
    const rel = this.getCurrentTime() - this.firstBeat;
    const mod = ((rel % beatSec) + beatSec) % beatSec;
    return mod / beatSec;
  }

  /**
   * Retourne { bar, beat, phraseBar } (objet réutilisé sans allocation GC à 60fps).
   */
  getBarBeat() {
    const out = this._barBeatOut;
    if (!this.baseBpm) {
      out.bar = 1;
      out.beat = 1;
      out.phraseBar = 1;
      return out;
    }
    const beatSec = 60 / this.baseBpm;
    const totalBeats = Math.max(0, Math.floor((this.getCurrentTime() - this.firstBeat) / beatSec));
    out.beat = (totalBeats % 4) + 1;
    out.bar = Math.floor(totalBeats / 4) + 1;
    out.phraseBar = ((out.bar - 1) % 8) + 1;
    return out;
  }

  halfBpm() {
    if (!this.analysis) return;
    if (this.analysis.bpm > 60) {
      this.analysis.bpm = Math.round((this.analysis.bpm / 2) * 10) / 10;
    }
  }

  doubleBpm() {
    if (!this.analysis) return;
    if (this.analysis.bpm < 240) {
      this.analysis.bpm = Math.round((this.analysis.bpm * 2) * 10) / 10;
    }
  }

  tapBpm() {
    if (!this.analysis) return null;
    const now = performance.now();
    if (this._tapTimes.length > 0 && now - this._tapTimes[this._tapTimes.length - 1] > 2200) {
      this._tapTimes = [];
    }
    this._tapTimes.push(now);
    if (this._tapTimes.length > 8) this._tapTimes.shift();

    if (this._tapTimes.length >= 2) {
      let sum = 0;
      for (let i = 1; i < this._tapTimes.length; i++) {
        sum += this._tapTimes[i] - this._tapTimes[i - 1];
      }
      const avgMs = sum / (this._tapTimes.length - 1);
      const tappedEffBpm = 60000 / avgMs;
      const newBaseBpm = tappedEffBpm / this.pitchRatio;
      if (newBaseBpm >= 50 && newBaseBpm <= 240) {
        this.analysis.bpm = Math.round(newBaseBpm * 10) / 10;
        return this.analysis.bpm;
      }
    }
    return this.analysis.bpm;
  }

  // ==================== SCRATCH & REVERSE ====================

  setReverseHold(active) {
    if (!this.buffer || this.reverseHold === active) return;
    if (active) {
      this._beginSlipIfEnabled();
    }
    const cur = this.getCurrentTime();
    this.reverseHold = active;
    if (!active && this._endSlipIfActive()) {
      return;
    }
    if (this.isPlaying) {
      this._startSourceAt(cur, this._activeSignedRate());
    }
  }

  startScratch() {
    if (!this.buffer) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.wasPlayingBeforeScratch = this.isPlaying;
    this._beginSlipIfEnabled();
    const cur = this.getCurrentTime();
    this.scratching = true;
    this.scratchVelocity = 0;
    this._updateKeyLockParams();
    this.stopSource();
    this.anchorTrackTime = cur;
    this.anchorCtxTime = this.ctx.currentTime;
    this.isPlaying = true;
  }

  updateScratch(velocityRate) {
    if (!this.scratching || !this.buffer) return;
    const cur = this.getCurrentTime();
    const clamped = Math.max(-3.5, Math.min(3.5, velocityRate));
    const prevSign = Math.sign(this.scratchVelocity);
    const newSign = Math.sign(clamped);

    this.scratchVelocity = clamped;

    if (Math.abs(clamped) < 0.04) {
      this.stopSource();
      this.anchorTrackTime = cur;
      this.anchorCtxTime = this.ctx.currentTime;
      return;
    }

    if (!this.source || prevSign !== newSign) {
      this._startSourceAt(cur, clamped);
    } else {
      this._commitAnchor();
      const absRate = Math.abs(clamped);
      for (const s of this._allActiveSources()) {
        s.playbackRate.setTargetAtTime(absRate, this.ctx.currentTime, 0.01);
      }
    }
  }

  endScratch() {
    if (!this.scratching) return;
    const cur = this.getCurrentTime();
    this.scratching = false;
    this.scratchVelocity = 0;
    this._updateKeyLockParams();

    if (this.wasPlayingBeforeScratch) {
      if (this._endSlipIfActive()) return;
      this._startSourceAt(cur, this._activeSignedRate());
    } else {
      this.slipActive = false;
      this.stopSource();
      this.isPlaying = false;
      this.pausedTime = cur;
      this.anchorTrackTime = cur;
    }
  }

  // ==================== LOOPING ====================

  setAutoLoop(beats) {
    if (!this.buffer || !this.baseBpm) return;

    // Toggle off if clicking same active auto-loop size
    if (this.loopActive && Math.abs(this.loopBeats - beats) < 0.001) {
      this.exitLoop();
      return;
    }

    this._beginSlipIfEnabled();

    const cur = this.getCurrentTime();
    const beatSec = 60 / this.baseBpm;
    const start = this.quantize ? this._quantizeTime(cur, 1) : cur;
    const end = Math.min(this.duration - 0.02, start + beats * beatSec);

    if (end - start < 0.04) return;

    this.loopBeats = beats;
    this.loopStart = start;
    this.loopEnd = end;
    this.loopActive = true;

    if (this.isPlaying && !this.reverseHold) {
      this._startSourceAt(Math.max(start, Math.min(cur, end - 0.01)), this._activeSignedRate());
    }
  }

  setLoopIn() {
    if (!this.buffer) return;
    this.loopStart = this._quantizeTime(this.getCurrentTime(), 0.5);
    if (this.loopEnd <= this.loopStart) {
      this.loopEnd = Math.min(this.duration, this.loopStart + (60 / (this.baseBpm || 120)) * 4);
    }
  }

  setLoopOut() {
    if (!this.buffer) return;
    const cur = this._quantizeTime(this.getCurrentTime(), 0.5);
    if (cur <= this.loopStart + 0.05) return;
    this._beginSlipIfEnabled();
    this.loopEnd = cur;
    this.loopActive = true;
    if (this.baseBpm) {
      this.loopBeats = Math.round(((this.loopEnd - this.loopStart) / (60 / this.baseBpm)) * 4) / 4;
    }
    if (this.isPlaying && !this.reverseHold) {
      this._startSourceAt(this.loopStart, this._activeSignedRate());
    }
  }

  toggleReloop() {
    if (!this.buffer) return;
    if (this.loopActive) {
      this.exitLoop();
    } else if (this.loopEnd > this.loopStart + 0.05) {
      this._beginSlipIfEnabled();
      this.loopActive = true;
      if (this.isPlaying) {
        const cur = this.getCurrentTime();
        const pos = cur >= this.loopStart && cur < this.loopEnd ? cur : this.loopStart;
        this._startSourceAt(pos, this._activeSignedRate());
      }
    }
  }

  exitLoop() {
    if (!this.loopActive) return;
    const cur = this.getCurrentTime();
    this.loopActive = false;
    if (this._endSlipIfActive()) return;
    if (this.isPlaying && this.source) {
      this.anchorTrackTime = cur;
      this.anchorCtxTime = this.ctx.currentTime;
      for (const s of this._allActiveSources()) {
        s.loop = false;
      }
    }
  }

  // ==================== HYBRID STEMS (REAL-TIME DSP + TRUE 4-TRACK AI) ====================

  _applyStemGains() {
    const now = this.ctx.currentTime;
    const { vocals, drums, bass, other } = this.stemEnabled;
    const allOn = vocals && drums && bass && other;

    if (this.stemMode === 'ai' && this.aiStems) {
      // Bypass DSP matrix; control each isolated AI stem directly
      this.dspBypassGain.gain.setTargetAtTime(1.0, now, 0.012);
      this.dspMatrixOut.gain.setTargetAtTime(0.0, now, 0.012);
      for (const name of ['vocals', 'drums', 'bass', 'other']) {
        this.aiStemGains[name].gain.setTargetAtTime(this.stemEnabled[name] ? 1.0 : 0.0, now, 0.012);
      }
    } else {
      // Real-Time DSP Stems: transparent bypass when all 4 ON, active 4-band Mid/Side matrix when any muted
      for (const name of ['vocals', 'drums', 'bass', 'other']) {
        this.aiStemGains[name].gain.setTargetAtTime(1.0, now, 0.012);
        this.dspStemGains[name].gain.setTargetAtTime(this.stemEnabled[name] ? 1.0 : 0.0, now, 0.015);
      }
      this.dspBypassGain.gain.setTargetAtTime(allOn ? 1.0 : 0.0, now, 0.015);
      this.dspMatrixOut.gain.setTargetAtTime(allOn ? 0.0 : 1.0, now, 0.015);
    }
  }

  toggleStem(name) {
    if (!(name in this.stemEnabled)) return;
    this.stemEnabled[name] = !this.stemEnabled[name];
    this._applyStemGains();
  }

  /**
   * Solo un stem (ex: Acapella en 1 clic droit sur VOC).
   * Si ce stem était déjà seul actif, réactive les 4 stems.
   */
  soloStem(name) {
    if (!(name in this.stemEnabled)) return;
    const othersOff = Object.entries(this.stemEnabled).every(([k, v]) => (k === name ? v : !v));
    if (othersOff) {
      this.resetStems();
    } else {
      for (const k of Object.keys(this.stemEnabled)) {
        this.stemEnabled[k] = k === name;
      }
      this._applyStemGains();
    }
  }

  resetStems() {
    this.stemEnabled = { vocals: true, drums: true, bass: true, other: true };
    this._applyStemGains();
  }

  loadAiStems(stemsBuffers) {
    if (!stemsBuffers || !stemsBuffers.vocals) return;
    this.aiStems = stemsBuffers;
    // Lazy-build reversed AI stems only when reverse/back-scratch is actually triggered
    this.aiStemsReversed = null;
    this.setStemMode('ai');
  }

  setStemMode(mode) {
    if (mode === 'ai' && !this.aiStems) return;
    if (this.stemMode === mode) {
      this._applyStemGains();
      return;
    }
    const wasPlaying = this.isPlaying;
    const cur = this.getCurrentTime();
    this.stemMode = mode;
    this._applyStemGains();
    if (wasPlaying) {
      this._startSourceAt(cur, this._activeSignedRate());
    }
  }

  halveLoop() {
    if (!this.loopActive) return;
    const len = this.loopEnd - this.loopStart;
    if (len < 0.08) return;
    this.loopEnd = this.loopStart + len * 0.5;
    this.loopBeats *= 0.5;
    if (this.isPlaying && !this.reverseHold) {
      const cur = this.getCurrentTime();
      const pos = cur >= this.loopEnd ? this.loopStart : cur;
      this._startSourceAt(pos, this._activeSignedRate());
    }
  }

  doubleLoop() {
    if (!this.loopActive) return;
    const len = this.loopEnd - this.loopStart;
    const newEnd = Math.min(this.duration - 0.02, this.loopStart + len * 2);
    if (newEnd <= this.loopEnd) return;
    this.loopEnd = newEnd;
    this.loopBeats *= 2;
    if (this.isPlaying && this.source && !this.reverseHold) {
      const cur = this.getCurrentTime();
      this._startSourceAt(cur, this._activeSignedRate());
    }
  }

  // ==================== MIXER / EQ / FILTER ====================

  setTrim(norm0to1) {
    if (!Number.isFinite(norm0to1)) return;
    // 0..1 maps to 0..2.0 (0.5 = unity 1.0)
    this.trim = Math.max(0, Math.min(1, norm0to1)) * 2.0;
    this._safeTarget(this.trimGain.gain, this.trim, 0.015);
  }

  setEq(band, valMinus1To1) {
    if (!Number.isFinite(valMinus1To1)) return;
    this.eqValues[band] = Math.max(-1, Math.min(1, valMinus1To1));
    this._applyEqBand(band);
  }

  setEqKill(band, killed) {
    this.eqKills[band] = Boolean(killed);
    this._applyEqBand(band);
  }

  _applyEqBand(band) {
    const node = band === 'low' ? this.eqLow : band === 'mid' ? this.eqMid : this.eqHigh;
    const v = this.eqValues[band];
    const killed = this.eqKills[band];
    let db;
    if (killed || v <= -0.97) {
      db = -42; // Strong DJ isolator cut
    } else if (v < 0) {
      db = v * 28; // Smooth attenuation down to -28dB
    } else {
      db = v * 12; // Musical boost up to +12dB
    }
    this._safeTarget(node.gain, db, 0.015);
  }

  _ensureColorNoiseSource() {
    if (this._cfxNoiseSrc) return;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.cfxNoiseFilt);
    src.start();
    this._cfxNoiseSrc = src;
  }

  setColorFxMode(mode) {
    const valid = ['filter', 'noise', 'echo', 'sweep', 'crush'];
    this.colorFxMode = valid.includes(mode) ? mode : 'filter';
    this.setFilter(this.filterValue);
  }

  /**
   * Color FX bipolaire multi-modes (style Pioneer DJM-900NXS2) :
   * - filter : LPF à gauche / HPF à droite
   * - noise  : White Noise balayé en fréquence (build-up club)
   * - echo   : Dub Echo synchro BPM par voie
   * - sweep  : Band-pass résonant / Sweep vocal
   * - crush  : Bitcrusher Lo-Fi + filtre
   */
  setFilter(valMinus1To1) {
    if (!Number.isFinite(valMinus1To1)) return;
    const v = Math.max(-1, Math.min(1, valMinus1To1));
    this.filterValue = v;
    const amt = Math.abs(v);
    const mode = this.colorFxMode;

    // Reset auxiliary Color FX branches cleanly when centered or inactive
    if (amt < 0.03) {
      this.colorFilter.type = 'lowpass';
      this._safeTarget(this.colorFilter.frequency, 22000, 0.02);
      this._safeTarget(this.colorFilter.Q, 0.7, 0.02);
      this._safeTarget(this.cfxNoiseGain.gain, 0, 0.02);
      this._safeTarget(this.cfxEchoIn.gain, 0, 0.02);
      this._safeTarget(this.cfxEchoOut.gain, 0, 0.04);
      this._safeTarget(this.cfxCrushIn.gain, 0, 0.02);
      this._safeTarget(this.cfxCrushOut.gain, 0, 0.02);
      return;
    }

    // Silence unused auxiliary branches
    if (mode !== 'noise') this._safeTarget(this.cfxNoiseGain.gain, 0, 0.02);
    if (mode !== 'echo') {
      this._safeTarget(this.cfxEchoIn.gain, 0, 0.02);
      this._safeTarget(this.cfxEchoOut.gain, 0, 0.03);
    }
    if (mode !== 'crush') {
      this._safeTarget(this.cfxCrushIn.gain, 0, 0.02);
      this._safeTarget(this.cfxCrushOut.gain, 0, 0.02);
    }

    if (mode === 'noise') {
      this._ensureColorNoiseSource();
      this.colorFilter.type = 'lowpass';
      this._safeTarget(this.colorFilter.frequency, 22000, 0.02);
      this._safeTarget(this.colorFilter.Q, 0.7, 0.02);
      const freq = v < 0 ? 1800 * Math.pow(160 / 1800, amt) : 450 * Math.pow(7500 / 450, amt);
      this._safeTarget(this.cfxNoiseFilt.frequency, freq, 0.025);
      this._safeTarget(this.cfxNoiseFilt.Q, 1.4 + amt * 4.5, 0.025);
      this._safeTarget(this.cfxNoiseGain.gain, amt * 0.32, 0.02);
    } else if (mode === 'echo') {
      const beatSec = 60 / Math.max(70, Math.min(200, this.getEffectiveBpm() || 124));
      const dTime = v < 0 ? beatSec * 0.25 : beatSec * 0.5;
      this.colorFilter.type = v < 0 ? 'lowpass' : 'highpass';
      this._safeTarget(this.colorFilter.frequency, v < 0 ? 22000 - amt * 12000 : 20 + amt * 900, 0.025);
      this._safeTarget(this.colorFilter.Q, 0.9, 0.02);
      this._safeTarget(this.cfxEchoDelay.delayTime, Math.min(1.4, Math.max(0.06, dTime)), 0.03);
      this._safeTarget(this.cfxEchoFb.gain, 0.25 + amt * 0.45, 0.025);
      this._safeTarget(this.cfxEchoIn.gain, 1.0, 0.02);
      this._safeTarget(this.cfxEchoOut.gain, amt * 0.78, 0.025);
    } else if (mode === 'sweep') {
      this.colorFilter.type = 'bandpass';
      const freq = v < 0 ? 1800 * Math.pow(180 / 1800, amt) : 650 * Math.pow(5200 / 650, amt);
      this._safeTarget(this.colorFilter.frequency, freq, 0.02);
      this._safeTarget(this.colorFilter.Q, 1.2 + amt * 5.2, 0.02);
    } else if (mode === 'crush') {
      this.colorFilter.type = v < 0 ? 'lowpass' : 'highpass';
      this._safeTarget(this.colorFilter.frequency, v < 0 ? 14000 * Math.pow(450 / 14000, amt) : 40 * Math.pow(3200 / 40, amt), 0.02);
      this._safeTarget(this.colorFilter.Q, 1.2 + amt * 2.5, 0.02);
      this._safeTarget(this.cfxCrushIn.gain, 1.0, 0.02);
      this._safeTarget(this.cfxCrushOut.gain, amt * 0.75, 0.02);
    } else {
      // Classic DJM Filter (LPF left / HPF right)
      if (v < 0) {
        const freq = 18000 * Math.pow(140 / 18000, amt);
        this.colorFilter.type = 'lowpass';
        this._safeTarget(this.colorFilter.frequency, freq, 0.02);
        this._safeTarget(this.colorFilter.Q, 0.8 + amt * 3.8, 0.02);
      } else {
        const freq = 28 * Math.pow(6800 / 28, amt);
        this.colorFilter.type = 'highpass';
        this._safeTarget(this.colorFilter.frequency, freq, 0.02);
        this._safeTarget(this.colorFilter.Q, 0.8 + amt * 3.8, 0.02);
      }
    }
  }

  setChannelFader(val0to1) {
    if (!Number.isFinite(val0to1)) return;
    // Slightly curved audio fader taper for natural club control
    this.channelFader = Math.max(0, Math.min(1, val0to1));
    const gain = Math.pow(this.channelFader, 1.35);
    this._safeTarget(this.faderGain.gain, gain, 0.01);
  }

  setCrossfaderGain(g) {
    if (!Number.isFinite(g)) return;
    this.crossfaderGainVal = Math.max(0, Math.min(1.5, g));
    this._safeTarget(this.xfaderGain.gain, this.crossfaderGainVal, 0.008);
  }

  setPfl(active) {
    this.pflActive = Boolean(active);
    this._safeTarget(this.pflGain.gain, this.pflActive ? 1.0 : 0.0, 0.015);
  }

  setFxSend(active) {
    this.fxSendActive = Boolean(active);
    this._safeTarget(this.fxSendGain.gain, this.fxSendActive ? 1.0 : 0.0, 0.015);
  }

  /**
   * Niveau crête courant (0..1.2) pour le VU-mètre du canal.
   */
  getMeterLevel() {
    if (!this.isPlaying) return 0;
    this.analyser.getFloatTimeDomainData(this._vuData);
    let peak = 0;
    for (let i = 0; i < this._vuData.length; i += 2) {
      const a = Math.abs(this._vuData[i]);
      if (a > peak) peak = a;
    }
    return Math.min(1.2, peak * 1.15);
  }
}

/**
 * main.js — Contrôleur principal de MixDeck Studio.
 * Relie AudioEngine, JogWheels, WaveformRenderer, KnobControls, VUMeters,
 * LibraryUI, raccourcis clavier, glisser-déposer et mode entraînement.
 */

import { AudioEngine } from './audio/AudioEngine.js';
import { TrackAnalyzer } from './audio/TrackAnalyzer.js';
import { DemoSynthesizer, DEMO_TRACKS } from './audio/DemoSynthesizer.js';
import { AiffDecoder } from './audio/AiffDecoder.js';
import { Id3Parser } from './audio/Id3Parser.js';
import { CamelotHelper } from './audio/CamelotHelper.js';
import { KnobControl } from './ui/KnobControl.js';
import { JogWheel } from './ui/JogWheel.js';
import { WaveformRenderer } from './ui/WaveformRenderer.js';
import { VUMeter } from './ui/VUMeter.js';
import { LibraryUI } from './ui/LibraryUI.js';
import { KeyBindingManager } from './ui/KeyBindingManager.js';
import { MidiManager } from './ui/MidiManager.js';
import { AcademyManager } from './ui/AcademyManager.js';
import { FeatureManager } from './ui/FeatureManager.js';
import { MixCoach } from './ui/MixCoach.js';
import { SetPlanner } from './ui/SetPlanner.js';
import { MixGuide } from './ui/MixGuide.js';

const PITCH_PLAY_SEMITONES = [-3, -2, -1, 0, 2, 4, 5, 7];
const PITCH_PLAY_LABELS = ['-3st', '-2st', '-1st', '0 ★', '+2st', '+4st', '+5st', '+7st'];

class MixDeckApp {
  constructor() {
    this.engine = new AudioEngine();
    this.blindMode = false;
    this.recStartTime = 0;

    // Persistent Cue DB (local server JSON + localStorage mirror)
    this.cueStore = {};

    // Session Setlist History
    this.setlist = [];
    this._playAccum = { A: { trackId: null, sec: 0, logged: false }, B: { trackId: null, sec: 0, logged: false } };
    this._lastFrameMs = performance.now();

    // Auto-Mix, Smart Fader, Loop Roll & Party Visualizer state
    this.autoMixEnabled = false;
    this.autoMixTransition = null; // { fromDeck, toDeck, startMs, durationMs, fromXf, toXf }
    this.autoMixBusy = false;
    this._recentAutoMixIds = [];
    this.smartFaderEnabled = false;
    this._loopRollMode = { A: false, B: false };
    this._recTracklist = [];
    this._vizChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mixdeck-visualizer') : null;
    this._vizWin = null;
    this._vizActive = false;
    this._lastVizMs = 0;
    this._cueSaveTimers = { A: null, B: null };

    // Load generation counters & AbortControllers to cancel stale downloads on rapid track clicks
    this._loadSeq = { A: 0, B: 0, C: 0, D: 0 };
    this._loadAbort = { A: null, B: null, C: null, D: null };
    this._previewSeq = 0;
    this._lastRefKey = undefined;
    this._lastMidiLedMs = 0;
    this._midiLedBuf = {};
    this._lastLoopErrMs = 0;

    // Cached DOM references for zero-lookup 60fps render loop
    this._dom = {
      A: this._cacheDeckDom('a'),
      B: this._cacheDeckDom('b'),
      C: this._cacheMiniDeckDom('c'),
      D: this._cacheMiniDeckDom('d'),
      phaseInd: document.getElementById('phase-indicator'),
      phaseStatus: document.getElementById('phase-status'),
      recLabel: document.getElementById('rec-label'),
      micLed: document.getElementById('mic-led'),
    };

    // UI references
    this.toastEl = document.getElementById('toast');
    this._toastTimer = null;

    // Initialize visual components
    this.jogA = new JogWheel(document.getElementById('jog-a'), this.engine.deckA, {
      accent: '#00e5ff',
      deckLabel: 'A',
    });
    this.jogB = new JogWheel(document.getElementById('jog-b'), this.engine.deckB, {
      accent: '#ff7043',
      deckLabel: 'B',
    });

    this.waveforms = new WaveformRenderer(
      document.getElementById('parallel-waveform'),
      document.getElementById('overview-a'),
      document.getElementById('overview-b'),
      this.engine.deckA,
      this.engine.deckB
    );

    this.vuA = new VUMeter(document.getElementById('vu-a'), 14);
    this.vuB = new VUMeter(document.getElementById('vu-b'), 14);
    this.vuMasterL = new VUMeter(document.getElementById('vu-master-l'), 14);
    this.vuMasterR = new VUMeter(document.getElementById('vu-master-r'), 14);

    // Build Rotary Knobs
    this._initKnobs();

    // Bind Deck A & B Controls + Mini-Decks C & D
    this._bindDeck('A', this.engine.deckA, this.engine.deckB, this.jogA);
    this._bindDeck('B', this.engine.deckB, this.engine.deckA, this.jogB);
    this._bindMiniDeck('C', this.engine.deckC);
    this._bindMiniDeck('D', this.engine.deckD);

    // Bind Mixer, FX, Sampler, Topbar, Modals, Drag & Drop, Keyboard
    this._bindMixer();
    this._bindTopbarAndModals();
    this._bindDeckModelSwitcher();
    this._bindDragAndDrop();
    this._bindKeyboard();
    this._bindMidi();

    // Initialize Library Crate
    this.library = new LibraryUI(
      document.getElementById('library-section'),
      (track, deckId) => this.loadTrackToDeck(track, deckId),
      (msg) => this.showToast(msg)
    );
    this.library.setPreviewHandler((track) => this._previewLibraryTrack(track));
    this._analysisQueue = [];
    this._analysisRunning = false;
    this.library.setOnTracksAdded((items) => this._enqueueTrackAnalysis(items));
    this._bindUsbRekordboxModal();
    this._bindSoundCloudModal();
    this._bindAudiusModal();
    this._bindSetlistModal();
    this._bindAutoMix();
    this._bindStemsAiModal();
    this._bindHardwareExportModal();
    this.academy = new AcademyManager(this);
    this.mixCoach = new MixCoach(this);
    this.mixGuide = new MixGuide(this);
    this.setPlanner = new SetPlanner(this);
    this.features = new FeatureManager(this);

    // Unlock Web Audio on first user gesture
    const unlock = () => {
      this.engine.resume();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    // Start server lifecycle heartbeat (auto-stops local server cleanly when last app window closes)
    this._startClientHeartbeat();

    // Load saved Cue Store, then auto-load 2 starter tracks
    this._loadCueStore().finally(() => {
      this._preloadStarterDecks();
    });

    // Force clean canvas repaint when returning from another browser tab (e.g., Party Visualizer)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this.waveforms._lastStateSig = '';
        this.jogA._lastDrawSig = '';
        this.jogB._lastDrawSig = '';
      }
    });

    // Start 60fps UI animation loop
    this._startLoop();
  }

  _startClientHeartbeat() {
    const tabId = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const ping = () => {
      fetch('/api/client/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabId }),
        keepalive: true,
      }).catch(() => {});
    };

    ping();
    setInterval(ping, 3000);

    let byeSent = false;
    const sendBye = () => {
      if (byeSent) return;
      byeSent = true;
      const payload = JSON.stringify({ tabId });
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/client/bye', new Blob([payload], { type: 'application/json' }));
      } else {
        fetch('/api/client/bye', { method: 'POST', body: payload, keepalive: true }).catch(() => {});
      }
    };

    window.addEventListener('pagehide', sendBye);
    window.addEventListener('beforeunload', sendBye);
  }

  // ==================== PERSISTENT CUE & BEATGRID STORAGE ====================

  _getTrackStorageKey(trackItemOrMeta) {
    if (!trackItemOrMeta) return null;
    if (trackItemOrMeta.id && /^(demo-|rb-|aud-|sc-|server-)/.test(trackItemOrMeta.id)) {
      return trackItemOrMeta.id;
    }
    const title = String(trackItemOrMeta.title || '').trim().toLowerCase();
    const artist = String(trackItemOrMeta.artist || '').trim().toLowerCase();
    return title ? `track:${title}|${artist}` : (trackItemOrMeta.id || null);
  }

  async _loadCueStore() {
    // 1. Load localStorage first (instant offline fallback)
    try {
      const local = JSON.parse(localStorage.getItem('mixdeck_cue_store_v1') || '{}');
      if (local && typeof local === 'object') Object.assign(this.cueStore, local);
    } catch (_) {}

    // 2. Merge server-side persistent JSON (.mixdeck_cues.json)
    try {
      const res = await fetch('/api/cues');
      if (res.ok) {
        const data = await res.json();
        if (data && data.cues && typeof data.cues === 'object') {
          Object.assign(this.cueStore, data.cues);
        }
      }
    } catch (_) {}
  }

  _saveDeckStateToCueStore(deckId) {
    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    if (!deck.buffer || !deck.trackMeta) return;
    const key = this._getTrackStorageKey(deck.trackMeta);
    if (!key) return;

    const entry = {
      bpm: deck.analysis ? deck.analysis.bpm : null,
      firstBeat: deck.analysis ? deck.analysis.firstBeat : 0,
      cuePoint: deck.cuePoint,
      hotCues: deck.hotCues.map((hc) => (hc ? { ...hc } : null)),
      loopStart: deck.loopEnd > deck.loopStart ? deck.loopStart : null,
      loopEnd: deck.loopEnd > deck.loopStart ? deck.loopEnd : null,
      updatedAt: Date.now(),
    };
    this.cueStore[key] = entry;

    // Debounce localStorage + server disk writes (250ms) so rapid Hot Cue / Beatgrid taps never spam I/O
    clearTimeout(this._cueSaveTimers[deckId]);
    this._cueSaveTimers[deckId] = setTimeout(() => {
      try {
        localStorage.setItem('mixdeck_cue_store_v1', JSON.stringify(this.cueStore));
      } catch (_) {}

      fetch('/api/cues/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, data: entry }),
      }).catch(() => {});
    }, 250);
  }

  async _preloadStarterDecks() {
    try {
      const trackA = this.library.getTrackById('demo-midnight-pulse');
      const trackB = this.library.getTrackById('demo-bassline-rush');
      if (trackA) await this.loadTrackToDeck(trackA, 'A', { silent: true });
      if (trackB) await this.loadTrackToDeck(trackB, 'B', { silent: true });
      this.showToast('2 pistes Studio prêtes sur Platines A & B — Appuyez sur PLAY (Q / J) !');
    } catch (err) {
      console.error('Erreur préchargement démo:', err);
    }
  }

  showToast(msg, durationMs = 3000) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('visible');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, durationMs);
  }

  // ==================== TRACK LOADING ====================

  async _enqueueTrackAnalysis(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    const queuedIds = new Set(this._analysisQueue.map((t) => t.id));
    let pushed = 0;
    for (const item of items) {
      if (!item || queuedIds.has(item.id)) continue;
      if (!item.file && !item.url) continue;
      if (item.bpm && item.key && item.key !== '—') continue;
      item._analyzing = true;
      this._analysisQueue.push(item);
      queuedIds.add(item.id);
      pushed++;
    }
    if (pushed === 0) return;
    this.library.renderList();
    if (this._analysisRunning) return;

    this._analysisRunning = true;
    let doneCount = 0;
    try {
      while (this._analysisQueue.length > 0) {
        const track = this._analysisQueue.shift();
        try {
          await this._analyzeTrackMetadata(track);
          doneCount++;
        } catch (err) {
          console.warn('[MixDeck pre-analyze skipped]', track.title, err);
        } finally {
          track._analyzing = false;
          this.library.renderList();
        }
        // Yield to UI & audio thread between tracks so playback stays 100% fluid
        await new Promise((r) => setTimeout(r, 25));
      }
      if (doneCount > 0) {
        this.showToast(`✓ Analyse terminée : ${doneCount} piste(s) (BPM & tonalité prêts)`);
      }
    } finally {
      this._analysisRunning = false;
    }
  }

  async _analyzeTrackMetadata(trackItem) {
    let arrBuf = null;
    if (trackItem.file) {
      arrBuf = await trackItem.file.arrayBuffer();
    } else if (trackItem.url) {
      const res = await fetch(trackItem.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      arrBuf = await res.arrayBuffer();
    } else {
      return;
    }

    const wantId3AndKey = !this.features || this.features.isEnabled('autoKeyAndId3');

    // 1. Extract embedded ID3/FLAC tags immediately (Title, Artist, Genre, BPM, Key, Artwork)
    if (wantId3AndKey) {
      const id3Meta = Id3Parser.parse(arrBuf);
      if (id3Meta) {
        if (id3Meta.title && (trackItem.source === 'upload' || trackItem.source === 'server' || trackItem.source === 'usb')) {
          trackItem.title = id3Meta.title;
        }
        if (id3Meta.artist && (!trackItem.artist || trackItem.artist === 'Fichier importé' || trackItem.artist === 'Dossier ./tracks')) {
          trackItem.artist = id3Meta.artist;
        }
        if (id3Meta.genre && (!trackItem.genre || ['MP3', 'FLAC', 'Local', 'AUDIO'].includes(trackItem.genre))) {
          trackItem.genre = id3Meta.genre;
        }
        if (id3Meta.bpm && !trackItem.bpm) trackItem.bpm = id3Meta.bpm;
        if (id3Meta.key && (!trackItem.key || trackItem.key === '—')) trackItem.key = id3Meta.key;
        if (id3Meta.artworkUrl) {
          if (!trackItem.artworkUrl) {
            trackItem.artworkUrl = id3Meta.artworkUrl;
          } else if (id3Meta.artworkUrl !== trackItem.artworkUrl && id3Meta.artworkUrl.startsWith('blob:')) {
            try { URL.revokeObjectURL(id3Meta.artworkUrl); } catch (_) {}
          }
        }
      }
    }

    // 2. Decode & run fast metadata analysis (BPM, firstBeat, musical key, duration) if still missing
    const needBpm = !trackItem.bpm || trackItem.bpm <= 0;
    const needKey = wantId3AndKey && (!trackItem.key || trackItem.key === '—');
    const needDur = !trackItem.duration || trackItem.duration <= 0;
    if (needBpm || needKey || needDur) {
      const audioBuffer = await this._decodeAudioBuffer(arrBuf.slice(0));
      const meta = TrackAnalyzer.analyzeMetadata(audioBuffer, {
        knownBpm: trackItem.bpm || 0,
        knownFirstBeat: typeof trackItem.firstBeat === 'number' ? trackItem.firstBeat : undefined,
        knownKey: trackItem.key && trackItem.key !== '—' ? trackItem.key : '',
        detectKey: needKey,
      });
      if (meta.bpm && needBpm) trackItem.bpm = meta.bpm;
      if (typeof meta.firstBeat === 'number') trackItem.firstBeat = meta.firstBeat;
      if (meta.detectedKey && needKey) trackItem.key = meta.detectedKey;
      if (meta.duration && needDur) trackItem.duration = meta.duration;
    }

    // Invalidate search index so newly computed BPM & key are immediately searchable
    trackItem._searchHay = '';
    this.library.cacheTrackAnalysis(trackItem, {
      bpm: trackItem.bpm,
      key: trackItem.key,
      firstBeat: trackItem.firstBeat,
      duration: trackItem.duration,
    });
  }

  applyAutoGainToDeck(deckId, enabled) {
    const deckMap = { A: this.engine.deckA, B: this.engine.deckB, C: this.engine.deckC, D: this.engine.deckD };
    const deck = deckMap[deckId];
    if (!deck) return;
    const norm = enabled && Number.isFinite(deck._autoGainNorm) ? deck._autoGainNorm : 0.5;
    const knob = this.knobs?.[`${deckId.toLowerCase()}-trim`];
    if (knob) {
      knob.setValue(norm, true);
    } else {
      deck.setTrim(norm);
    }
  }

  async _decodeAudioBuffer(arrayBuffer) {
    if (AiffDecoder.isAiffArrayBuffer(arrayBuffer)) {
      return AiffDecoder.decode(this.engine.ctx, arrayBuffer);
    }
    return this.engine.ctx.decodeAudioData(arrayBuffer);
  }

  _cacheDeckDom(p) {
    const playBtn = document.getElementById(`${p}-play`);
    return {
      playBtn,
      playIcon: playBtn.querySelector('.play-icon'),
      time: document.getElementById(`${p}-time`),
      remain: document.getElementById(`${p}-remain`),
      barbeat: document.getElementById(`${p}-barbeat`),
      bpm: document.getElementById(`${p}-bpm`),
      pitchVal: document.getElementById(`${p}-pitch-val`),
      syncBtn: document.getElementById(`${p}-sync`),
    };
  }

  _cacheMiniDeckDom(p) {
    return {
      playBtn: document.getElementById(`${p}-play`),
      title: document.getElementById(`${p}-title`),
      bpm: document.getElementById(`${p}-bpm`),
      time: document.getElementById(`${p}-time`),
      loopBtn: document.getElementById(`${p}-loop4`),
      lowKillBtn: document.getElementById(`${p}-lowkill`),
      pflBtn: document.getElementById(`${p}-pfl`),
      progressFill: document.getElementById(`${p}-progress-fill`),
      progressTrack: document.getElementById(`${p}-progress-track`),
      fader: document.getElementById(`${p}-fader`),
    };
  }

  _escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  _setText(el, val) {
    if (!el || el._lastText === val) return;
    el._lastText = val;
    el.textContent = val;
  }

  _toggleClass(el, cls, active) {
    if (!el) return;
    const key = `_cls_${cls}`;
    if (el[key] === active) return;
    el[key] = active;
    el.classList.toggle(cls, active);
  }

  async _previewLibraryTrack(trackItem) {
    this.engine.resume();
    if (this.library.previewingTrackId === trackItem.id || this.engine._previewTrackId === trackItem.id) {
      this._previewSeq++;
      this.engine.stopPreview();
      this.library.setPreviewingTrack(null);
      return;
    }

    const seq = ++this._previewSeq;
    this.library.setPreviewingTrack(trackItem.id);
    try {
      let audioBuffer;
      if (trackItem.source === 'demo') {
        audioBuffer = await DemoSynthesizer.renderTrack(trackItem.demoId, this.engine.ctx);
      } else if (trackItem.file) {
        const arrBuf = await trackItem.file.arrayBuffer();
        audioBuffer = await this._decodeAudioBuffer(arrBuf.slice(0));
      } else if (trackItem.url) {
        const res = await fetch(trackItem.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const arrBuf = await res.arrayBuffer();
        audioBuffer = await this._decodeAudioBuffer(arrBuf.slice(0));
      } else {
        throw new Error('Source audio indisponible');
      }
      if (this._previewSeq !== seq) return;
      this.engine.playPreview(trackItem.id, audioBuffer, () => {
        if (this._previewSeq === seq) this.library.setPreviewingTrack(null);
      });
    } catch (err) {
      if (this._previewSeq === seq) {
        this.library.setPreviewingTrack(null);
        this.showToast(`Pré-écoute impossible pour "${trackItem.title}"`);
      }
    }
  }

  async _loadTrackToMiniDeck(trackItem, deckId, opts = {}) {
    const seq = ++this._loadSeq[deckId];
    if (this._loadAbort[deckId]) {
      try { this._loadAbort[deckId].abort(); } catch (_) {}
    }
    const abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this._loadAbort[deckId] = abortCtrl;

    const deck = deckId === 'C' ? this.engine.deckC : this.engine.deckD;
    const dom = this._dom[deckId];
    if (dom?.title) dom.title.textContent = `Chargement : ${trackItem.title}…`;

    try {
      let audioBuffer;
      const hints = {};
      if (trackItem.bpm) hints.knownBpm = Number(trackItem.bpm);
      if (typeof trackItem.firstBeat === 'number') hints.knownFirstBeat = trackItem.firstBeat;

      if (trackItem.source === 'demo') {
        audioBuffer = await DemoSynthesizer.renderTrack(trackItem.demoId, this.engine.ctx);
        hints.knownBpm = trackItem.bpm;
        hints.knownFirstBeat = 0;
      } else if (trackItem.file) {
        const arrBuf = await trackItem.file.arrayBuffer();
        audioBuffer = await this._decodeAudioBuffer(arrBuf.slice(0));
      } else if (trackItem.url) {
        const fetchOpts = abortCtrl ? { signal: abortCtrl.signal } : undefined;
        const res = await fetch(trackItem.url, fetchOpts);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const arrBuf = await res.arrayBuffer();
        audioBuffer = await this._decodeAudioBuffer(arrBuf.slice(0));
      } else {
        throw new Error('Source audio non supportée');
      }

      if (this._loadSeq[deckId] !== seq) return;
      const analysis = TrackAnalyzer.analyze(audioBuffer, hints);
      deck.loadTrack(audioBuffer, analysis, {
        id: trackItem.id,
        title: trackItem.title,
        artist: trackItem.artist,
        key: trackItem.key || '—',
        genre: trackItem.genre,
      });

      deck._autoGainNorm = Number.isFinite(analysis.autoGainNorm) ? analysis.autoGainNorm : 0.5;
      deck._autoGainDb = Number.isFinite(analysis.autoGainDb) ? analysis.autoGainDb : 0;
      this.applyAutoGainToDeck(deckId, !this.features || this.features.isEnabled('autoGain'));

      if (dom?.title) dom.title.textContent = `${trackItem.title} — ${trackItem.artist}`;
      if (dom?.bpm) dom.bpm.textContent = analysis.bpm.toFixed(1);
      if (dom?.loopBtn) dom.loopBtn.classList.remove('active');
      this.library.setLoadedTrack(deckId, trackItem.id);
      if (!opts.silent) {
        this.showToast(`Mini-Platine ${deckId} : ${trackItem.title} (${analysis.bpm.toFixed(1)} BPM)`);
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (this._loadSeq[deckId] !== seq) return;
      if (dom?.title) dom.title.textContent = `Mini-Platine ${deckId} — Erreur de chargement`;
      this.showToast(`Impossible de charger "${trackItem.title}" sur ${deckId}`);
    }
  }

  async loadTrackToDeck(trackItem, deckId, opts = {}) {
    if (deckId === 'C' || deckId === 'D') {
      return this._loadTrackToMiniDeck(trackItem, deckId, opts);
    }
    const seq = ++this._loadSeq[deckId];
    if (this._loadAbort[deckId]) {
      try { this._loadAbort[deckId].abort(); } catch (_) {}
    }
    const abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this._loadAbort[deckId] = abortCtrl;

    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    const prefix = deckId.toLowerCase();
    const titleEl = document.getElementById(`${prefix}-title`);
    const artistEl = document.getElementById(`${prefix}-artist`);

    titleEl.textContent = `Chargement : ${trackItem.title}…`;
    artistEl.textContent = 'Analyse audio & détection BPM en cours…';

    try {
      let audioBuffer;
      let id3Meta = null;
      const savedEntry = this.cueStore[this._getTrackStorageKey(trackItem)] || null;
      const hints = {};
      if (savedEntry && savedEntry.bpm) hints.knownBpm = Number(savedEntry.bpm);
      else if (trackItem.bpm) hints.knownBpm = Number(trackItem.bpm);

      if (savedEntry && typeof savedEntry.firstBeat === 'number') hints.knownFirstBeat = savedEntry.firstBeat;
      else if (typeof trackItem.firstBeat === 'number') hints.knownFirstBeat = trackItem.firstBeat;

      const wantId3AndKey = !this.features || this.features.isEnabled('autoKeyAndId3');

      if (trackItem.source === 'demo') {
        audioBuffer = await DemoSynthesizer.renderTrack(trackItem.demoId, this.engine.ctx);
        if (!savedEntry) {
          hints.knownBpm = trackItem.bpm;
          hints.knownFirstBeat = 0;
        }
      } else if (trackItem.file) {
        const arrBuf = await trackItem.file.arrayBuffer();
        if (wantId3AndKey) id3Meta = Id3Parser.parse(arrBuf);
        audioBuffer = await this._decodeAudioBuffer(arrBuf.slice(0));
      } else if (trackItem.url) {
        const fetchOpts = abortCtrl ? { signal: abortCtrl.signal } : undefined;
        const res = await fetch(trackItem.url, fetchOpts);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const arrBuf = await res.arrayBuffer();
        if (wantId3AndKey) id3Meta = Id3Parser.parse(arrBuf);
        audioBuffer = await this._decodeAudioBuffer(arrBuf.slice(0));
      } else {
        throw new Error('Source audio non supportée ou fichier introuvable');
      }

      // Abort silently if a newer track load was requested on this deck while fetching/decoding
      if (this._loadSeq[deckId] !== seq) return;

      // Apply parsed ID3/FLAC tags (Title, Artist, Genre, BPM, Key, Album Artwork) when available
      if (id3Meta) {
        if (id3Meta.title && (trackItem.source === 'upload' || trackItem.source === 'server' || trackItem.source === 'usb')) {
          trackItem.title = id3Meta.title;
        }
        if (id3Meta.artist && (!trackItem.artist || trackItem.artist === 'Fichier importé' || trackItem.artist === 'Dossier ./tracks')) {
          trackItem.artist = id3Meta.artist;
        }
        if (id3Meta.genre && (!trackItem.genre || ['MP3', 'FLAC', 'Local', 'AUDIO'].includes(trackItem.genre))) {
          trackItem.genre = id3Meta.genre;
        }
        if (id3Meta.bpm && !hints.knownBpm) hints.knownBpm = id3Meta.bpm;
        if (id3Meta.key && (!trackItem.key || trackItem.key === '—')) trackItem.key = id3Meta.key;
        if (id3Meta.artworkUrl) {
          if (!trackItem.artworkUrl) {
            trackItem.artworkUrl = id3Meta.artworkUrl;
          } else if (id3Meta.artworkUrl !== trackItem.artworkUrl && id3Meta.artworkUrl.startsWith('blob:')) {
            // Reuse existing artworkUrl so a second deck loading the same track never breaks Deck A's cover!
            try { URL.revokeObjectURL(id3Meta.artworkUrl); } catch (_) {}
          }
        }
      }

      hints.detectKey = wantId3AndKey;
      hints.knownKey = trackItem.key && trackItem.key !== '—' ? trackItem.key : '';

      const analysis = TrackAnalyzer.analyze(audioBuffer, hints);
      if (wantId3AndKey && (!trackItem.key || trackItem.key === '—') && analysis.detectedKey) {
        trackItem.key = analysis.detectedKey;
      }
      trackItem.energyScore = analysis.energyScore;
      this.library.cacheTrackAnalysis(trackItem, {
        bpm: analysis.bpm,
        key: trackItem.key,
        firstBeat: analysis.firstBeat,
        duration: audioBuffer.duration,
      });

      const jog = deckId === 'A' ? this.jogA : this.jogB;
      jog.setArtworkUrl(wantId3AndKey ? (trackItem.artworkUrl || null) : null);
      const savedHasCues = savedEntry && Array.isArray(savedEntry.hotCues) && savedEntry.hotCues.some(Boolean);
      const savedLoops = (savedEntry && savedEntry.loopEnd > savedEntry.loopStart)
        ? [{ time: savedEntry.loopStart, end: savedEntry.loopEnd }]
        : (trackItem.loops || []);

      const presetCues = {
        hotCues: savedHasCues ? savedEntry.hotCues : (trackItem.hotCues || []),
        memoryCues: trackItem.memoryCues || [],
        cuePoint: (savedEntry && typeof savedEntry.cuePoint === 'number') ? savedEntry.cuePoint : undefined,
        loops: savedLoops,
      };

      deck.loadTrack(audioBuffer, analysis, {
        id: trackItem.id,
        title: trackItem.title,
        artist: trackItem.artist,
        key: trackItem.key || '—',
        genre: trackItem.genre,
      }, presetCues);

      deck._autoGainNorm = Number.isFinite(analysis.autoGainNorm) ? analysis.autoGainNorm : 0.5;
      deck._autoGainDb = Number.isFinite(analysis.autoGainDb) ? analysis.autoGainDb : 0;
      this.applyAutoGainToDeck(deckId, !this.features || this.features.isEnabled('autoGain'));

      // Reset Setlist accumulator for this deck
      this._playAccum[deckId] = { trackId: trackItem.id, sec: 0, logged: false };

      // Reset pitch slider UI visually to current deck pitch
      this._syncPitchUI(deckId);
      this._updateHotCuePadsUI(deckId, { skipSave: true });
      this._updateLoopButtonsUI(deckId);
      this._updateStemsUI(deckId);

      // Silently check if AI Stems are already cached on disk for this track -> auto-upgrade!
      this._tryAutoLoadCachedAiStems(deckId, trackItem);

      titleEl.textContent = trackItem.title;
      artistEl.textContent = `${trackItem.artist} · ${trackItem.genre || 'Audio'}`;
      document.getElementById(`${prefix}-key`).textContent = CamelotHelper.formatDisplay(trackItem.key || '—');

      this.library.updateTrackMetadata(trackItem.id, {
        title: trackItem.title,
        artist: trackItem.artist,
        genre: trackItem.genre,
        key: trackItem.key || '—',
        energyScore: analysis.energyScore,
        bpm: analysis.bpm,
        firstBeat: analysis.firstBeat,
        duration: analysis.duration,
        hotCues: deck.hotCues.map((hc) => (hc ? { ...hc } : null)),
      });
      this.library.setLoadedTrack(deckId, trackItem.id);
      this.engine.syncFxTempo();

      if (!opts.silent) {
        const hcCount = deck.hotCues.filter(Boolean).length;
        const cueInfo = hcCount > 0 ? ` · ${hcCount} Hot Cue(s) restaurés` : '';
        this.showToast(`Platine ${deckId} : ${trackItem.title} (${analysis.bpm.toFixed(1)} BPM${cueInfo})`);
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (this._loadSeq[deckId] !== seq) return;
      console.error(err);
      titleEl.textContent = 'Erreur de chargement';
      artistEl.textContent = 'Format audio non reconnu ou fichier inaccessible';
      this.showToast(`Impossible de charger "${trackItem.title}"`);
    }
  }

  // ==================== KNOBS ====================

  _initKnobs() {
    this.knobs = {};

    const makeChannelKnobs = (deckId, deck, accent) => {
      const p = deckId.toLowerCase();
      this.knobs[`${p}-trim`] = new KnobControl(document.getElementById(`knob-${p}-trim`), {
        min: 0, max: 1, defaultValue: 0.5, initialValue: 0.5, bipolar: false,
        size: 38, accent: '#e2e8f0', label: 'TRIM',
        onChange: (v) => deck.setTrim(v),
      });

      for (const [band, lbl] of [['high', 'HIGH'], ['mid', 'MID'], ['low', 'LOW']]) {
        this.knobs[`${p}-${band}`] = new KnobControl(document.getElementById(`knob-${p}-${band}`), {
          min: -1, max: 1, defaultValue: 0, initialValue: 0, bipolar: true,
          size: 40, accent, accentNeg: '#ffab00', label: lbl,
          onChange: (v) => deck.setEq(band, v),
        });
      }

      this.knobs[`${p}-filter`] = new KnobControl(document.getElementById(`knob-${p}-filter`), {
        min: -1, max: 1, defaultValue: 0, initialValue: 0, bipolar: true,
        size: 44, accent: '#00e5ff', accentNeg: '#ff5252', label: 'FILTER',
        onChange: (v) => deck.setFilter(v),
      });
    };

    makeChannelKnobs('A', this.engine.deckA, '#00e5ff');
    makeChannelKnobs('B', this.engine.deckB, '#ff7043');

    // Center & FX Knobs
    this.knobs.master = new KnobControl(document.getElementById('knob-master'), {
      min: 0, max: 1, defaultValue: 0.85, initialValue: 0.85, bipolar: false,
      size: 44, accent: '#00e676', label: 'VOL',
      onChange: (v) => this.engine.setMasterVolume(v),
    });

    this.knobs.cueMix = new KnobControl(document.getElementById('knob-cue-mix'), {
      min: 0, max: 1, defaultValue: 0.5, initialValue: 0.5, bipolar: false,
      size: 36, accent: '#ffab00', label: 'CUE/MST',
      onChange: (v) => this.engine.setCueMix(v),
    });

    this.knobs.cueVol = new KnobControl(document.getElementById('knob-cue-vol'), {
      min: 0, max: 1, defaultValue: 0.85, initialValue: 0.85, bipolar: false,
      size: 36, accent: '#ffab00', label: 'LEVEL',
      onChange: (v) => this.engine.setCueVolume(v),
    });

    this.knobs.fxLevel = new KnobControl(document.getElementById('knob-fx-level'), {
      min: 0, max: 1, defaultValue: 0.45, initialValue: 0.45, bipolar: false,
      size: 38, accent: '#b388ff', label: 'DEPTH',
      onChange: (v) => this.engine.setFxParams({ level: v }),
    });
  }

  // ==================== DECK CONTROLS ====================

  _bindDeck(deckId, deck, otherDeck, jog) {
    const p = deckId.toLowerCase();

    // Play / Pause
    const playBtn = document.getElementById(`${p}-play`);
    playBtn.addEventListener('click', () => {
      this.engine.resume();
      deck.togglePlay();
    });

    // Cue (press & hold CDJ behavior)
    const cueBtn = document.getElementById(`${p}-cue`);
    cueBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.engine.resume();
      cueBtn.classList.add('active');
      deck.cueDown();
    });
    const releaseCue = () => {
      cueBtn.classList.remove('active');
      deck.cueUp();
    };
    cueBtn.addEventListener('pointerup', releaseCue);
    cueBtn.addEventListener('pointerleave', releaseCue);

    // Sync
    const syncBtn = document.getElementById(`${p}-sync`);
    syncBtn.addEventListener('click', () => {
      if (this.blindMode) return;
      deck.syncTo(otherDeck, true);
      this._syncPitchUI(deckId);
      this.engine.syncFxTempo();
      this.showToast(`Platine ${deckId} synchronisée sur ${otherDeck.getEffectiveBpm().toFixed(1)} BPM`);
    });

    // Pitch Fader
    const pitchSlider = document.getElementById(`${p}-pitch`);
    pitchSlider.addEventListener('input', () => {
      deck.setPitchPercent(parseFloat(pitchSlider.value));
      this.engine.syncFxTempo();
    });
    pitchSlider.addEventListener('dblclick', () => {
      deck.setPitchPercent(0);
      this._syncPitchUI(deckId);
      this.engine.syncFxTempo();
    });

    // Pitch Range Cycle (±8%, ±16%, ±50%)
    const rangeBtn = document.getElementById(`${p}-pitch-range`);
    rangeBtn.addEventListener('click', () => {
      const next = deck.pitchRange === 8 ? 16 : deck.pitchRange === 16 ? 50 : 8;
      deck.setPitchRange(next);
      this._syncPitchUI(deckId);
    });

    // Pitch Reset 0%
    document.getElementById(`${p}-pitch-reset`).addEventListener('click', () => {
      deck.setPitchPercent(0);
      this._syncPitchUI(deckId);
      this.engine.syncFxTempo();
    });

    // Pitch Bend - / + buttons
    const bindNudge = (elId, offset) => {
      const btn = document.getElementById(elId);
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.classList.add('active');
        deck.setNudge(offset);
      });
      const stop = () => {
        btn.classList.remove('active');
        deck.setNudge(0);
      };
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointerleave', stop);
    };
    bindNudge(`${p}-nudge-minus`, -0.045);
    bindNudge(`${p}-nudge-plus`, +0.045);

    // Vinyl / Brake / Reverse buttons
    const vinylBtn = document.getElementById(`${p}-vinyl-btn`);
    vinylBtn.addEventListener('click', () => {
      const next = !jog.vinylMode;
      jog.setVinylMode(next);
      vinylBtn.classList.toggle('active', next);
    });

    const brakeBtn = document.getElementById(`${p}-brake-btn`);
    brakeBtn.addEventListener('click', () => {
      deck.vinylBrake = !deck.vinylBrake;
      brakeBtn.classList.toggle('active', deck.vinylBrake);
    });

    const revBtn = document.getElementById(`${p}-rev-btn`);
    revBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      revBtn.classList.add('active');
      deck.setReverseHold(true);
    });
    const stopRev = () => {
      revBtn.classList.remove('active');
      deck.setReverseHold(false);
    };
    revBtn.addEventListener('pointerup', stopRev);
    revBtn.addEventListener('pointerleave', stopRev);

    // BPM Half / Double / Tap
    document.getElementById(`${p}-bpm-half`).addEventListener('click', () => {
      deck.halfBpm();
      this.engine.syncFxTempo();
      this._saveDeckStateToCueStore(deckId);
    });
    document.getElementById(`${p}-bpm-double`).addEventListener('click', () => {
      deck.doubleBpm();
      this.engine.syncFxTempo();
      this._saveDeckStateToCueStore(deckId);
    });
    document.getElementById(`${p}-bpm-tap`).addEventListener('click', () => {
      const bpm = deck.tapBpm();
      if (bpm) {
        this.engine.syncFxTempo();
        this._saveDeckStateToCueStore(deckId);
      }
    });

    // Quantize (Q), Master Tempo / Key Lock (MT) & Slip Mode toggles
    const quantBtn = document.getElementById(`${p}-quant-btn`);
    quantBtn.addEventListener('click', () => {
      deck.setQuantize(!deck.quantize);
      quantBtn.classList.toggle('active', deck.quantize);
    });

    const keyLockBtn = document.getElementById(`${p}-keylock-btn`);
    if (keyLockBtn) {
      keyLockBtn.addEventListener('click', () => {
        const next = !deck.keyLock;
        deck.setKeyLock(next);
        keyLockBtn.classList.toggle('active', next);
        this.showToast(`Platine ${deckId} : Master Tempo / Key Lock ${next ? 'activé (tonalité verrouillée)' : 'désactivé'}`);
      });
    }

    const slipBtn = document.getElementById(`${p}-slip-btn`);
    slipBtn.addEventListener('click', () => {
      deck.setSlipMode(!deck.slipMode);
      slipBtn.classList.toggle('active', deck.slipMode);
      if (deck.slipMode) {
        this.showToast(`Platine ${deckId} : Slip Mode activé (scratch, REV et boucles gardent la piste calée)`);
      }
    });

    // Beat Jump buttons (-16, -4, -1, +1, +4, +16)
    document.querySelectorAll(`.jump-group[data-deck="${deckId}"] .jump-btn`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const beats = parseFloat(btn.dataset.jump);
        deck.beatJump(beats);
      });
    });

    // Beatgrid Shift (◄ -10ms, 1 = set downbeat here, ► +10ms)
    document.getElementById(`${p}-grid-left`).addEventListener('click', () => {
      deck.shiftBeatgrid(-0.01);
      this._academyGridShifted = true;
      this._saveDeckStateToCueStore(deckId);
    });
    document.getElementById(`${p}-grid-right`).addEventListener('click', () => {
      deck.shiftBeatgrid(0.01);
      this._academyGridShifted = true;
      this._saveDeckStateToCueStore(deckId);
    });
    document.getElementById(`${p}-grid-set`).addEventListener('click', () => {
      deck.setBeatgridHere();
      this._academyGridShifted = true;
      this._saveDeckStateToCueStore(deckId);
      this.showToast(`Platine ${deckId} : Beatgrid recalée sur la tête de lecture`);
    });

    // Hybrid Stems Pads (Click = Mute/Unmute, Right-Click or Shift+Click = Solo)
    document.querySelectorAll(`.stems-pads[data-deck="${deckId}"] .stem-btn`).forEach((btn) => {
      const stemName = btn.dataset.stem;
      btn.addEventListener('click', (e) => {
        if (e.shiftKey) deck.soloStem(stemName);
        else deck.toggleStem(stemName);
        this._updateStemsUI(deckId);
      });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        deck.soloStem(stemName);
        this._updateStemsUI(deckId);
      });
    });

    // AI Stems Trigger / Toggle button
    document.getElementById(`${p}-stems-ai-btn`).addEventListener('click', () => {
      this._handleStemsAiClick(deckId);
    });

    // Auto-Loop & Loop Roll buttons
    const rollToggleBtn = document.getElementById(`${p}-loop-roll-btn`);
    if (rollToggleBtn) {
      rollToggleBtn.addEventListener('click', () => {
        this._loopRollMode[deckId] = !this._loopRollMode[deckId];
        rollToggleBtn.classList.toggle('active', this._loopRollMode[deckId]);
        this.showToast(
          this._loopRollMode[deckId]
            ? `Platine ${deckId} : Mode Loop Roll actif (maintenez un bouton ¼–8 puis relâchez)`
            : `Platine ${deckId} : Mode Auto-Loop standard`
        );
      });
    }

    document.querySelectorAll(`.loop-beats-group[data-deck="${deckId}"] .loop-btn`).forEach((btn) => {
      const beats = parseFloat(btn.dataset.beats);
      btn.addEventListener('pointerdown', (e) => {
        if (this._loopRollMode[deckId] || e.shiftKey) {
          e.preventDefault();
          deck.startLoopRoll(beats);
          btn.classList.add('active');
          this._updateLoopButtonsUI(deckId);
        }
      });
      const releaseRoll = () => {
        if (deck._loopRollActive) {
          deck.endLoopRoll();
          this._updateLoopButtonsUI(deckId);
        }
      };
      btn.addEventListener('pointerup', releaseRoll);
      btn.addEventListener('pointerleave', releaseRoll);
      btn.addEventListener('click', (e) => {
        if (this._loopRollMode[deckId] || e.shiftKey) return;
        deck.setAutoLoop(beats);
        this._updateLoopButtonsUI(deckId);
      });
    });

    // Auto-Cue button (sets 4 intelligent structural Hot Cues: INTRO / DROP / BREAK / OUTRO)
    const autoCueBtn = document.getElementById(`${p}-autocue-btn`);
    if (autoCueBtn) {
      autoCueBtn.addEventListener('click', () => {
        const n = deck.applyAutoCues();
        if (n > 0) {
          this._updateHotCuePadsUI(deckId);
          this.showToast(`Platine ${deckId} : ${n} Auto-Cues posés (INTRO / DROP / BREAK / OUTRO) !`);
        } else {
          this.showToast(`Chargez une piste sur la Platine ${deckId} pour générer les Auto-Cues.`);
        }
      });
    }

    document.getElementById(`${p}-loop-in`).addEventListener('click', () => {
      deck.setLoopIn();
      this._updateLoopButtonsUI(deckId);
    });
    document.getElementById(`${p}-loop-out`).addEventListener('click', () => {
      deck.setLoopOut();
      this._updateLoopButtonsUI(deckId);
    });
    document.getElementById(`${p}-loop-reloop`).addEventListener('click', () => {
      deck.toggleReloop();
      this._updateLoopButtonsUI(deckId);
    });
    document.getElementById(`${p}-loop-half`).addEventListener('click', () => {
      deck.halveLoop();
      this._updateLoopButtonsUI(deckId);
    });
    document.getElementById(`${p}-loop-double`).addEventListener('click', () => {
      deck.doubleLoop();
      this._updateLoopButtonsUI(deckId);
    });

    // Pitch Play Toggle (turns 8 Hot Cue pads into 8 musical semitone notes)
    const pitchPlayBtn = document.getElementById(`${p}-pitchplay-btn`);
    if (pitchPlayBtn) {
      pitchPlayBtn.addEventListener('click', () => {
        const next = !deck.pitchPlayMode;
        this.setPitchPlayMode(deckId, next);
        this.showToast(
          next
            ? `Platine ${deckId} : Mode Pitch Play actif (jouez les pads 1–8 comme un clavier musical !)`
            : `Platine ${deckId} : Retour en mode Hot Cues standard`
        );
      });
    }

    // 8 Hot Cue Pads (or Pitch Play musical pads when active)
    const pads = document.querySelectorAll(`#${p}-hotcues .hotcue-pad`);
    pads.forEach((pad) => {
      const idx = parseInt(pad.dataset.index, 10);
      pad.addEventListener('click', (e) => {
        this.engine.resume();
        if (deck.pitchPlayMode) {
          deck.triggerPitchPlay(PITCH_PLAY_SEMITONES[idx] ?? 0);
          return;
        }
        if (e.shiftKey) {
          deck.clearHotCue(idx);
        } else {
          deck.triggerHotCue(idx);
        }
        this._updateHotCuePadsUI(deckId);
      });
      pad.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (deck.pitchPlayMode) return;
        deck.clearHotCue(idx);
        this._updateHotCuePadsUI(deckId);
      });
    });
  }

  setPitchPlayMode(deckId, enabled) {
    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    const p = deckId.toLowerCase();
    deck.setPitchPlayMode(Boolean(enabled));
    document.getElementById(`${p}-pitchplay-btn`)?.classList.toggle('active', deck.pitchPlayMode);
    document.getElementById(`${p}-hotcues`)?.classList.toggle('pitchplay-active', deck.pitchPlayMode);
    this._updateHotCuePadsUI(deckId, { skipSave: true });
  }

  _bindMiniDeck(deckId, deck) {
    const p = deckId.toLowerCase();
    const playBtn = document.getElementById(`${p}-play`);
    const cueBtn = document.getElementById(`${p}-cue`);
    const syncBtn = document.getElementById(`${p}-sync`);
    const loopBtn = document.getElementById(`${p}-loop4`);
    const lowKillBtn = document.getElementById(`${p}-lowkill`);
    const pflBtn = document.getElementById(`${p}-pfl`);
    const fader = document.getElementById(`${p}-fader`);
    const trackEl = document.getElementById(`${p}-progress-track`);

    playBtn?.addEventListener('click', () => {
      this.engine.resume();
      deck.togglePlay();
    });
    cueBtn?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.engine.resume();
      cueBtn.classList.add('active');
      deck.cueDown();
    });
    const relCue = () => {
      cueBtn?.classList.remove('active');
      deck.cueUp();
    };
    cueBtn?.addEventListener('pointerup', relCue);
    cueBtn?.addEventListener('pointerleave', relCue);

    syncBtn?.addEventListener('click', () => {
      if (this.blindMode) return;
      const master = this.engine.deckA.isPlaying ? this.engine.deckA
        : (this.engine.deckB.isPlaying ? this.engine.deckB : (this.engine.deckA.buffer ? this.engine.deckA : this.engine.deckB));
      if (!master || !master.buffer) return;
      deck.syncTo(master, true);
      this.showToast(`Mini-Platine ${deckId} synchronisée sur ${master.getEffectiveBpm().toFixed(1)} BPM`);
    });

    loopBtn?.addEventListener('click', () => {
      deck.setAutoLoop(4);
      loopBtn.classList.toggle('active', deck.loopActive);
    });

    lowKillBtn?.addEventListener('click', () => {
      const next = !deck.eqKills.low;
      deck.setEqKill('low', next);
      lowKillBtn.classList.toggle('active', next);
    });

    pflBtn?.addEventListener('click', () => {
      const next = !deck.pflActive;
      this.engine.setDeckPfl(deckId, next);
      pflBtn.classList.toggle('active', next);
    });

    fader?.addEventListener('input', () => {
      deck.setChannelFader(parseFloat(fader.value));
    });

    trackEl?.addEventListener('click', (e) => {
      if (!deck.buffer || !deck.duration) return;
      const rect = trackEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      deck.seek(ratio * deck.duration);
    });
  }

  _syncPitchUI(deckId) {
    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    const p = deckId.toLowerCase();
    const slider = document.getElementById(`${p}-pitch`);
    slider.min = -deck.pitchRange;
    slider.max = deck.pitchRange;
    slider.value = deck.pitchPercent;
    document.getElementById(`${p}-pitch-range`).textContent = `±${deck.pitchRange}%`;
  }

  _updateLoopButtonsUI(deckId) {
    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    const p = deckId.toLowerCase();
    document.querySelectorAll(`.loop-beats-group[data-deck="${deckId}"] .loop-btn`).forEach((btn) => {
      const beats = parseFloat(btn.dataset.beats);
      btn.classList.toggle('active', deck.loopActive && Math.abs(deck.loopBeats - beats) < 0.001);
    });
    const reloopBtn = document.getElementById(`${p}-loop-reloop`);
    reloopBtn.classList.toggle('active', deck.loopActive);
    reloopBtn.textContent = deck.loopActive ? 'EXIT' : 'RELOOP';
  }

  _persistDeckCuesToLibrary(deckId) {
    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    if (!deck.trackMeta || !deck.trackMeta.id) return;
    this.library.updateTrackMetadata(deck.trackMeta.id, {
      hotCues: deck.hotCues.map((hc) => (hc ? { ...hc } : null)),
      cuePoint: deck.cuePoint,
      loopStart: deck.loopEnd > deck.loopStart ? deck.loopStart : null,
      loopEnd: deck.loopEnd > deck.loopStart ? deck.loopEnd : null,
    });
  }

  _updateHotCuePadsUI(deckId, opts = {}) {
    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    const p = deckId.toLowerCase();
    const pads = document.querySelectorAll(`#${p}-hotcues .hotcue-pad`);
    pads.forEach((pad, idx) => {
      const span = pad.querySelector('span');
      const small = pad.querySelector('small');
      if (deck.pitchPlayMode) {
        const semi = PITCH_PLAY_SEMITONES[idx] ?? 0;
        pad.classList.remove('set');
        pad.classList.toggle('pitch-root', semi === 0);
        pad.style.background = '';
        pad.style.boxShadow = '';
        if (span) span.textContent = PITCH_PLAY_LABELS[idx] || `${semi}st`;
        if (small) small.textContent = semi === 0 ? 'ORIGINAL' : `${semi > 0 ? '+' : ''}${semi}`;
        pad.title = `Pitch Play (${semi > 0 ? '+' : ''}${semi} demi-tons)`;
        return;
      }

      pad.classList.remove('pitch-root');
      if (span) span.textContent = String(idx + 1);
      const hc = deck.hotCues[idx];
      if (hc) {
        pad.classList.add('set');
        pad.style.background = hc.color;
        pad.style.boxShadow = `0 0 10px ${hc.color}66`;
        pad.title = hc.name ? `${hc.name} (${this._formatMinSec(hc.time)})` : `Hot Cue ${idx + 1}`;
        small.textContent = hc.end ? `⟳${this._formatMinSec(hc.time)}` : this._formatMinSec(hc.time);
      } else {
        pad.classList.remove('set');
        pad.style.background = '';
        pad.style.boxShadow = '';
        pad.title = `Poser Hot Cue ${idx + 1}`;
        small.textContent = '--:--';
      }
    });
    if (!deck.pitchPlayMode) {
      this._persistDeckCuesToLibrary(deckId);
      if (!opts.skipSave) {
        this._saveDeckStateToCueStore(deckId);
      }
    }
  }

  // ==================== HYBRID STEMS UI & AI SEPARATION ====================

  _updateStemsUI(deckId) {
    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    const p = deckId.toLowerCase();
    document.querySelectorAll(`.stems-pads[data-deck="${deckId}"] .stem-btn`).forEach((btn) => {
      btn.classList.toggle('active', Boolean(deck.stemEnabled[btn.dataset.stem]));
    });

    const badge = document.getElementById(`${p}-stems-badge`);
    const aiBtn = document.getElementById(`${p}-stems-ai-btn`);
    if (deck.stemMode === 'ai' && deck.aiStems) {
      badge.textContent = 'IA ✓';
      badge.className = 'stems-mode-badge ai';
      aiBtn.classList.add('active');
      aiBtn.textContent = '✨ IA';
    } else {
      badge.textContent = 'DSP';
      badge.className = 'stems-mode-badge dsp';
      aiBtn.classList.remove('active');
      if (!aiBtn.classList.contains('loading')) {
        aiBtn.textContent = deck.aiStems ? '✨ IA' : '✨ IA';
      }
    }
  }

  _bindStemsAiModal() {
    const modal = document.getElementById('stems-ai-modal');
    const closeBtn = document.getElementById('btn-close-stems-ai');
    const recheckBtn = document.getElementById('btn-recheck-stems-ai');

    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });

    recheckBtn.addEventListener('click', async () => {
      try {
        const res = await fetch('/api/stems/status?refresh=1');
        const st = await res.json();
        if (st.available) {
          modal.classList.add('hidden');
          this.showToast(`✓ Demucs IA détecté (${st.device.toUpperCase()}) ! Cliquez sur ✨ IA sur une platine.`);
        } else {
          this.showToast('Demucs non encore détecté — exécutez la commande ci-dessus puis réessayez.');
        }
      } catch (_) {
        this.showToast('Serveur local requis pour les Stems IA.');
      }
    });
  }

  async _tryAutoLoadCachedAiStems(deckId, trackItem) {
    const key = this._getTrackStorageKey(trackItem);
    if (!key) return;
    try {
      const res = await fetch(`/api/stems/cached?key=${encodeURIComponent(key)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.cached && data.stems) {
        await this._downloadAndAttachAiStems(deckId, trackItem.id, data.stems, true);
      }
    } catch (_) {}
  }

  async _downloadAndAttachAiStems(deckId, expectedTrackId, stemsUrls, silent = false) {
    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    if (!deck.trackMeta || deck.trackMeta.id !== expectedTrackId) return;

    const names = ['vocals', 'drums', 'bass', 'other'];
    const buffers = {};
    for (const name of names) {
      const res = await fetch(stemsUrls[name]);
      if (!res.ok) throw new Error(`Stem ${name} introuvable`);
      const arr = await res.arrayBuffer();
      buffers[name] = await this.engine.ctx.decodeAudioData(arr);
    }

    // Re-check user didn't swap tracks while downloading
    if (!deck.trackMeta || deck.trackMeta.id !== expectedTrackId) return;
    deck.loadAiStems(buffers);
    this._updateStemsUI(deckId);
    if (!silent) {
      this.showToast(`Platine ${deckId} : 4 Stems IA (Vocals / Drums / Bass / Inst) chargés !`);
    }
  }

  _audioBufferToWavBlob(audioBuffer) {
    const numCh = Math.min(2, audioBuffer.numberOfChannels);
    const sr = audioBuffer.sampleRate;
    const len = audioBuffer.length;
    const bytesPerSample = 2;
    const blockAlign = numCh * bytesPerSample;
    const dataSize = len * blockAlign;
    const buf = new ArrayBuffer(44 + dataSize);
    const dv = new DataView(buf);

    const writeStr = (off, str) => {
      for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    dv.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, numCh, true);
    dv.setUint32(24, sr, true);
    dv.setUint32(28, sr * blockAlign, true);
    dv.setUint16(32, blockAlign, true);
    dv.setUint16(34, 16, true);
    writeStr(36, 'data');
    dv.setUint32(40, dataSize, true);

    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = numCh > 1 ? audioBuffer.getChannelData(1) : ch0;
    let p = 44;
    for (let i = 0; i < len; i++) {
      const s0 = Math.max(-1, Math.min(1, ch0[i]));
      dv.setInt16(p, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
      p += 2;
      if (numCh > 1) {
        const s1 = Math.max(-1, Math.min(1, ch1[i]));
        dv.setInt16(p, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
        p += 2;
      }
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  async _handleStemsAiClick(deckId) {
    const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
    const p = deckId.toLowerCase();
    const aiBtn = document.getElementById(`${p}-stems-ai-btn`);

    if (!deck.buffer || !deck.trackMeta) {
      this.showToast(`Chargez d'abord une piste sur la Platine ${deckId}.`);
      return;
    }

    // If AI stems are already loaded on this deck, toggle smoothly between AI and DSP!
    if (deck.aiStems) {
      const nextMode = deck.stemMode === 'ai' ? 'dsp' : 'ai';
      deck.setStemMode(nextMode);
      this._updateStemsUI(deckId);
      this.showToast(`Platine ${deckId} : mode Stems ${nextMode === 'ai' ? 'IA (Demucs)' : 'DSP temps réel'}`);
      return;
    }

    if (aiBtn.classList.contains('loading')) return;

    // 1. Check Demucs availability & cache first
    try {
      const key = this._getTrackStorageKey(deck.trackMeta);
      const cacheRes = await fetch(`/api/stems/cached?key=${encodeURIComponent(key)}`);
      const cacheData = await cacheRes.json();
      if (cacheData.cached && cacheData.stems) {
        aiBtn.classList.add('loading');
        aiBtn.textContent = '⏳ IA…';
        await this._downloadAndAttachAiStems(deckId, deck.trackMeta.id, cacheData.stems);
        aiBtn.classList.remove('loading');
        this._updateStemsUI(deckId);
        return;
      }

      const stRes = await fetch('/api/stems/status');
      const st = await stRes.json();
      if (!st.available) {
        document.getElementById('stems-ai-modal').classList.remove('hidden');
        return;
      }

      // 2. Upload WAV payload of current AudioBuffer to local Demucs worker
      aiBtn.classList.add('loading');
      aiBtn.textContent = '⏳ IA…';
      const expectedTrackId = deck.trackMeta.id;
      this.showToast(`Séparation Stems IA démarrée pour "${deck.trackMeta.title}" (${st.device.toUpperCase()})…`, 5000);

      const wavBlob = this._audioBufferToWavBlob(deck.buffer);
      const startRes = await fetch(`/api/stems/separate?key=${encodeURIComponent(key)}&ext=.wav`, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: wavBlob,
      });
      const job = await startRes.json();

      if (job.status === 'ready' && job.stems) {
        await this._downloadAndAttachAiStems(deckId, expectedTrackId, job.stems);
        aiBtn.classList.remove('loading');
        this._updateStemsUI(deckId);
        return;
      }
      if (job.status === 'unavailable' || job.error) {
        aiBtn.classList.remove('loading');
        aiBtn.textContent = '✨ IA';
        this.showToast(job.error || 'Demucs indisponible');
        return;
      }

      // 3. Poll job status every 2 seconds until ready
      const poll = async () => {
        try {
          const jr = await fetch(`/api/stems/job/${job.job_id}`);
          const jd = await jr.json();
          if (jd.status === 'ready' && jd.stems) {
            await this._downloadAndAttachAiStems(deckId, expectedTrackId, jd.stems);
            aiBtn.classList.remove('loading');
            this._updateStemsUI(deckId);
            return;
          }
          if (jd.status === 'error') {
            aiBtn.classList.remove('loading');
            aiBtn.textContent = '✨ IA';
            this.showToast(`Erreur Stems IA : ${jd.error || 'échec Demucs'}`, 5000);
            return;
          }
          setTimeout(poll, 2000);
        } catch (_) {
          aiBtn.classList.remove('loading');
          aiBtn.textContent = '✨ IA';
        }
      };
      setTimeout(poll, 2000);
    } catch (err) {
      aiBtn.classList.remove('loading');
      aiBtn.textContent = '✨ IA';
      document.getElementById('stems-ai-modal').classList.remove('hidden');
    }
  }

  // ==================== MIXER & FX ====================

  _bindMixer() {
    // Channel Faders
    const faderA = document.getElementById('a-fader');
    const faderB = document.getElementById('b-fader');
    faderA.addEventListener('input', () => this.engine.deckA.setChannelFader(parseFloat(faderA.value)));
    faderB.addEventListener('input', () => this.engine.deckB.setChannelFader(parseFloat(faderB.value)));

    // EQ Kill buttons
    document.querySelectorAll('.kill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deck = btn.dataset.deck === 'A' ? this.engine.deckA : this.engine.deckB;
        const band = btn.dataset.band;
        const next = !deck.eqKills[band];
        deck.setEqKill(band, next);
        btn.classList.toggle('active', next);
      });
    });

    // Headphone PFL Cue buttons
    const pflA = document.getElementById('a-pfl');
    const pflB = document.getElementById('b-pfl');
    pflA.addEventListener('click', () => {
      const next = !this.engine.deckA.pflActive;
      this.engine.setDeckPfl('A', next);
      pflA.classList.toggle('active', next);
    });
    pflB.addEventListener('click', () => {
      const next = !this.engine.deckB.pflActive;
      this.engine.setDeckPfl('B', next);
      pflB.classList.toggle('active', next);
    });

    // Split Mono button
    const splitBtn = document.getElementById('btn-split-mono');
    splitBtn.addEventListener('click', () => {
      const next = !this.engine.splitMono;
      this.engine.setSplitMono(next);
      splitBtn.classList.toggle('active', next);
      this.showToast(next ? 'Split Mono activé (Gauche = Master, Droite = Pré-écoute Casque)' : 'Sortie Stéréo normale');
    });

    // Crossfader (+ optional Smart Fader DDJ-FLX4 mode)
    const xf = document.getElementById('crossfader');
    xf.addEventListener('input', () => {
      const v = parseFloat(xf.value);
      this.engine.setCrossfader(v);
      if (this.smartFaderEnabled) this._applySmartFader(v);
    });
    xf.addEventListener('dblclick', () => {
      xf.value = 0;
      this.engine.setCrossfader(0);
      if (this.smartFaderEnabled) this._applySmartFader(0);
    });

    const smartBtn = document.getElementById('btn-smart-fader');
    this.setSmartFaderEnabled = (enabled, silent = false) => {
      this.smartFaderEnabled = Boolean(enabled);
      if (smartBtn) smartBtn.classList.toggle('active', this.smartFaderEnabled);
      if (!this.smartFaderEnabled) {
        this.knobs['a-low']?.setValue(0, true);
        this.knobs['b-low']?.setValue(0, true);
        this.knobs['a-filter']?.setValue(0, true);
        this.knobs['b-filter']?.setValue(0, true);
      }
      if (!silent) {
        this.showToast(
          this.smartFaderEnabled
            ? '✨ Smart Fader activé : glissez le Crossfader pour synchroniser BPM, Basses et Filtre automatiquement !'
            : 'Smart Fader désactivé'
        );
      }
    };
    if (smartBtn) {
      smartBtn.addEventListener('click', () => this.setSmartFaderEnabled(!this.smartFaderEnabled));
    }

    document.querySelectorAll('.xf-curves [data-curve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.xf-curves [data-curve]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.engine.setCrossfaderCurve(btn.dataset.curve);
      });
    });

    const xfRev = document.getElementById('xf-reverse');
    xfRev.addEventListener('click', () => {
      const next = !this.engine.crossfaderReverse;
      this.engine.setCrossfaderReverse(next);
      xfRev.classList.toggle('active', next);
    });

    // Beat FX Rack
    const fxType = document.getElementById('fx-type');
    fxType.addEventListener('change', () => {
      this.engine.setFxParams({ type: fxType.value });
    });

    document.querySelectorAll('.fx-target-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.fx-target-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.engine.setFxParams({ target: btn.dataset.target });
      });
    });

    document.querySelectorAll('.fx-beat-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.fx-beat-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.engine.setFxParams({ beats: parseFloat(btn.dataset.beats) });
      });
    });

    const fxOnBtn = document.getElementById('btn-fx-on');
    fxOnBtn.addEventListener('click', () => {
      this.engine.resume();
      const next = !this.engine.fxState.enabled;
      this.engine.setFxParams({ enabled: next });
      fxOnBtn.classList.toggle('active', next);
    });

    // Sound Color FX Mode Selector (Filter / Noise / Dub Echo / Sweep / Crush)
    const CFX_LABELS = { filter: 'FILTER', noise: 'NOISE', echo: 'ECHO', sweep: 'SWEEP', crush: 'CRUSH' };
    this.setColorFxMode = (mode, silent = false) => {
      const valid = CFX_LABELS[mode] ? mode : 'filter';
      this.engine.deckA.setColorFxMode(valid);
      this.engine.deckB.setColorFxMode(valid);
      this.knobs['a-filter']?.setLabel(CFX_LABELS[valid]);
      this.knobs['b-filter']?.setLabel(CFX_LABELS[valid]);
      document.querySelectorAll('.cfx-btn').forEach((b) => b.classList.toggle('active', b.dataset.cfx === valid));
      if (!silent) this.showToast(`Color FX : ${CFX_LABELS[valid]} sélectionné sur les 2 voies`);
    };
    document.querySelectorAll('.cfx-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.engine.resume();
        this.setColorFxMode(btn.dataset.cfx, false);
      });
    });

    // Live Microphone & Auto-Talkover Bar
    const micToggleBtn = document.getElementById('btn-mic-toggle');
    const micTalkBtn = document.getElementById('btn-mic-talkover');
    const micLevel = document.getElementById('mic-level');
    micToggleBtn?.addEventListener('click', async () => {
      this.engine.resume();
      if (!this.engine.micActive) {
        try {
          await this.engine.enableMic();
          micToggleBtn.classList.add('active');
          this.showToast('🎙️ Micro activé (Talkover baisse la musique quand vous parlez)');
        } catch (err) {
          this.showToast(`Impossible d'activer le micro : ${err.message || 'permission refusée'}`);
        }
      } else {
        this.engine.disableMic();
        micToggleBtn.classList.remove('active');
        this.showToast('🎙️ Micro coupé');
      }
    });
    micTalkBtn?.addEventListener('click', () => {
      const next = !this.engine.talkoverEnabled;
      this.engine.setTalkover(next);
      micTalkBtn.classList.toggle('active', next);
      this.showToast(next ? 'Talkover automatique activé (−11 dB)' : 'Talkover désactivé');
    });
    micLevel?.addEventListener('input', () => {
      this.engine.setMicGain(parseFloat(micLevel.value));
    });

    // 8 Customizable Sampler Pads (Left click = Play, Right click or Drag&Drop = Custom audio file!)
    const samplerFileInput = document.getElementById('sampler-file-input');
    let pendingSamplerPad = null;

    const loadSampleFileToPad = async (pad, file) => {
      try {
        const ab = await file.arrayBuffer();
        const audioBuf = await this._decodeAudioBuffer(ab);
        const shortName = file.name.replace(/\.[^.]+$/, '').slice(0, 7).toUpperCase();
        this.engine.sampler.loadCustomSample(pad.dataset.sample, audioBuf, shortName);
        if (!pad.dataset.defaultLabel) pad.dataset.defaultLabel = pad.textContent;
        pad.textContent = shortName;
        pad.classList.add('has-custom');
        this.showToast(`Pad Sampler personnalisé : "${file.name}" chargé ! (Shift+clic droit pour réinitialiser)`);
      } catch (err) {
        this.showToast(`Impossible de charger le sample "${file.name}"`);
      }
    };

    if (samplerFileInput) {
      samplerFileInput.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (f && pendingSamplerPad) {
          await loadSampleFileToPad(pendingSamplerPad, f);
        }
        samplerFileInput.value = '';
        pendingSamplerPad = null;
      });
    }

    document.querySelectorAll('.sample-pad').forEach((pad) => {
      pad.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        this.engine.resume();
        this.engine.sampler.trigger(pad.dataset.sample);
        pad.classList.add('flash');
        setTimeout(() => pad.classList.remove('flash'), 160);
      });
      pad.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (e.shiftKey && this.engine.sampler.hasCustomSample(pad.dataset.sample)) {
          this.engine.sampler.clearCustomSample(pad.dataset.sample);
          if (pad.dataset.defaultLabel) pad.textContent = pad.dataset.defaultLabel;
          pad.classList.remove('has-custom');
          this.showToast('Pad Sampler réinitialisé au son d\'origine.');
          return;
        }
        if (samplerFileInput) {
          pendingSamplerPad = pad;
          samplerFileInput.click();
        }
      });
      pad.addEventListener('dragover', (e) => { e.preventDefault(); pad.classList.add('drag-over'); });
      pad.addEventListener('dragleave', () => pad.classList.remove('drag-over'));
      pad.addEventListener('drop', async (e) => {
        e.preventDefault();
        pad.classList.remove('drag-over');
        const f = e.dataTransfer?.files?.[0];
        if (f) await loadSampleFileToPad(pad, f);
      });
    });
  }

  _applySmartFader(xfVal) {
    const t = (xfVal + 1) * 0.5; // 0 = full A, 1 = full B
    const dA = this.engine.deckA;
    const dB = this.engine.deckB;

    // 1. Smoothly blend BPM between Deck A and Deck B when both have tracks
    if (dA.baseBpm > 0 && dB.baseBpm > 0) {
      const targetBpm = dA.baseBpm * (1 - t) + dB.baseBpm * t;
      const pctA = ((targetBpm / dA.baseBpm) - 1) * 100;
      const pctB = ((targetBpm / dB.baseBpm) - 1) * 100;
      dA.setPitchPercent(pctA);
      dB.setPitchPercent(pctB);
      this._syncPitchUI('A');
      this._syncPitchUI('B');
      this.engine.syncFxTempo();
    }

    // 2. Smooth Bass Cut & HPF Sweep on the outgoing deck at the center of the crossfade
    const lowA = t > 0.15 ? -Math.min(1, (t - 0.15) / 0.55) : 0;
    const lowB = t < 0.85 ? -Math.min(1, (0.85 - t) / 0.55) : 0;
    const filtA = t > 0.25 && t < 0.96 ? Math.sin(((t - 0.25) / 0.71) * Math.PI) * 0.42 : 0;
    const filtB = t < 0.75 && t > 0.04 ? Math.sin(((0.75 - t) / 0.71) * Math.PI) * 0.42 : 0;

    this.knobs['a-low']?.setValue(lowA, true);
    this.knobs['b-low']?.setValue(lowB, true);
    this.knobs['a-filter']?.setValue(filtA, true);
    this.knobs['b-filter']?.setValue(filtB, true);
  }

  // ==================== TOPBAR & MODALS ====================

  _bindTopbarAndModals() {
    // Waveform zoom
    document.getElementById('btn-zoom-in').addEventListener('click', () => this.waveforms.setZoom(1));
    document.getElementById('btn-zoom-out').addEventListener('click', () => this.waveforms.setZoom(-1));

    // Blind Ear-Training Mode
    const blindBtn = document.getElementById('btn-blind-mode');
    const phaseBox = document.getElementById('phase-assistant');
    blindBtn.addEventListener('click', () => {
      this.blindMode = !this.blindMode;
      blindBtn.classList.toggle('active', this.blindMode);
      phaseBox.classList.toggle('blind-hidden', this.blindMode);
      document.getElementById('a-sync').disabled = this.blindMode;
      document.getElementById('b-sync').disabled = this.blindMode;
      this.showToast(
        this.blindMode
          ? 'Mode Aveugle activé : BPM, Beatgrid et SYNC masqués — Calez à l\'oreille !'
          : 'Mode Aveugle désactivé : aides visuelles réactivées'
      );
    });

    // Mix Recorder (Lossless WAV + Timestamped Tracklist when wavRecorder module is ON)
    const recBtn = document.getElementById('btn-record');
    const recLabel = document.getElementById('rec-label');
    recBtn.addEventListener('click', async () => {
      this.engine.resume();
      const useWav = !this.features || this.features.isEnabled('wavRecorder');
      if (!this.engine.isRecording) {
        const ok = this.engine.startRecording(useWav);
        if (!ok) {
          this.showToast('Enregistrement non supporté par ce navigateur.');
          return;
        }
        this.recStartTime = performance.now();
        this._recTracklist = [];
        // Log any track already audible at 00:00
        for (const [id, d] of [['A', this.engine.deckA], ['B', this.engine.deckB]]) {
          if (d.isPlaying && d.trackMeta) {
            this._recTracklist.push({
              stamp: '00:00',
              deck: id,
              title: d.trackMeta.title,
              artist: d.trackMeta.artist,
              bpm: d.getEffectiveBpm().toFixed(1),
              key: CamelotHelper.formatDisplay(d.trackMeta.key || '—'),
            });
          }
        }
        recBtn.classList.add('recording');
        this.showToast(`Enregistrement du mix Master démarré (${useWav && this.engine.workletReady ? 'WAV sans perte + Tracklist' : 'WebM'}) !`);
      } else {
        const result = await this.engine.stopRecording();
        recBtn.classList.remove('recording');
        recLabel.textContent = 'REC';
        if (result && result.blob && result.blob.size > 0) {
          const url = URL.createObjectURL(result.blob);
          const a = document.createElement('a');
          const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
          a.href = url;
          a.download = `MixDeck-Session-${stamp}.${result.ext}`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);

          if (useWav && this._recTracklist.length > 0) {
            const lines = [
              `MixDeck Studio — Tracklist horodatée (${stamp})`,
              '==============================================',
              ...this._recTracklist.map((t) => `${t.stamp}  [Platine ${t.deck}]  ${t.artist} - ${t.title} (${t.bpm} BPM · ${t.key})`),
            ];
            const txtBlob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
            const tUrl = URL.createObjectURL(txtBlob);
            const ta = document.createElement('a');
            ta.href = tUrl;
            ta.download = `MixDeck-Tracklist-${stamp}.txt`;
            setTimeout(() => { ta.click(); setTimeout(() => URL.revokeObjectURL(tUrl), 4000); }, 300);
          }
          this.showToast(`Mix enregistré en .${result.ext.toUpperCase()}${useWav && this._recTracklist.length ? ' + Tracklist horodatée' : ''} !`);
        }
      }
    });

    // Party Projector Visualizer Launcher (2nd screen / fullscreen beat-reactive visuals)
    const openPartyViz = () => {
      const win = window.open('visualizer.html', 'mixdeck-visualizer', 'width=1280,height=720');
      this._vizWin = win || null;
      this._vizActive = true;
      if (!win) {
        this.showToast('Autorisez les fenêtres popup pour ouvrir le Visualiseur sur un 2e écran / vidéoprojecteur.', 4500);
      } else {
        this.showToast('🎆 Visualiseur Soirée ouvert ! Glissez la fenêtre sur votre TV / vidéoprojecteur et appuyez sur F.');
      }
    };
    document.getElementById('btn-party-viz')?.addEventListener('click', openPartyViz);
    document.getElementById('btn-open-viz-from-opts')?.addEventListener('click', () => {
      document.getElementById('options-modal')?.classList.add('hidden');
      openPartyViz();
    });

    // Help Modal
    const modal = document.getElementById('help-modal');
    document.getElementById('btn-help').addEventListener('click', () => modal.classList.remove('hidden'));
    document.getElementById('btn-close-help').addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  }

  // ==================== DECK MODEL SWITCHER (MINIMAL -> PRO) ====================

  _bindDeckModelSwitcher() {
    const appEl = document.getElementById('app');
    const selectEl = document.getElementById('deck-model-select');
    if (!appEl || !selectEl) return;

    const MODEL_INFO = {
      minimal: '🎛️ Pioneer DDJ-200 : grands Jog Wheels, Play/Cue/Sync, Pitch, EQ 3 bandes & Crossfader',
      numark_partymix2: '🎉 Numark Party Mix MKII : rampe 3 LEDs Party Lights réactives au beat, plateaux chrome tactiles, EQ 2 bandes + Filtre & 4 Pads',
      serato_mix3: '💿 Numark Mixtrack 3 / Pro 3 (Serato) : Pitch Faders 100mm en miroir, 8 Pads (2×4), Filtre, Beat FX & Sampler',
      pioneer_rev1: '🎚️ Pioneer DDJ-REV1 (Battle) : Pitch Fader HORIZONTAL en haut façon platines vinyles, grand Jog Scratch, Stems & 8 Pads',
      hercules_500: '🟡 Hercules DJControl Inpulse 500 : finition métal doré, Pitch en miroir, Boucles, Stems, Filtre & 8 Pads (2×4)',
      roland_202: '🥁 Roland DJ-202 (Serato) : look AIRA vert/ambre, Sampler 8 pads TR-808/909 mis en avant, Stems & 8 Hot Cues',
      club: '🎧 Pioneer DDJ-FLX4 / 400 : 4 Hot Cues, Auto-Loop, Filtre Color FX, EQ Kill & Beat FX',
      pioneer_grv6: '🚀 AlphaTheta / Pioneer DDJ-GRV6 : Groove Circuit (Stems) au-dessus du Jog CDJ, CUE/PLAY ronds, Pitch à droite & 8 Pads',
      traktor_s4mk3: '🔥 Traktor Kontrol S4 MK3 : plateaux Haptic Drive à anneau LED RGB, écrans OLED, Mixer FX colorés, Stems & 8 Pads',
      pro: '⚡ Pioneer CDJ-3000 + DJM-900NXS2 : 100 % des contrôles club (Beatgrid Shift, Brake, Split Mono…)',
    };

    const HW_BADGES = {
      numark_partymix2: 'NUMARK · PARTY MIX MKII · 2-CH SERATO',
      traktor_s4mk3: 'TRAKTOR KONTROL S4 MK3 · HAPTIC DRIVE',
    };

    const hwBadgeEl = document.getElementById('hw-chassis-badge');

    // Built-in Numark Party Mix MKII 3-dome RGB Light Show mode cycler
    this._partyLightsMode = 'beat'; // 'beat' | 'party' | 'solid' | 'off'
    this._partyLightBar = document.getElementById('partymix-lightbar');
    this._partyDomes = [
      document.getElementById('pm-dome-1'),
      document.getElementById('pm-dome-2'),
      document.getElementById('pm-dome-3'),
    ];
    this._lastPartyLightMs = 0;
    const lightsBtn = document.getElementById('btn-partymix-lights');
    if (lightsBtn) {
      const modes = [
        { id: 'beat', label: '💡 LIGHTS : BEAT' },
        { id: 'party', label: '🌈 LIGHTS : PARTY' },
        { id: 'solid', label: '✨ LIGHTS : FIXE' },
        { id: 'off', label: '⭘ LIGHTS : OFF' },
      ];
      lightsBtn.addEventListener('click', () => {
        const idx = modes.findIndex((m) => m.id === this._partyLightsMode);
        const next = modes[(idx + 1) % modes.length];
        this._partyLightsMode = next.id;
        lightsBtn.textContent = next.label;
        lightsBtn.classList.toggle('active', next.id !== 'off');
        this._tickPartyMixLights(performance.now(), true);
      });
    }

    const applyModel = (model, silent = false) => {
      // Seamless migration for users who previously saved 'performance'
      const normalized = model === 'performance' ? 'traktor_s4mk3' : model;
      const valid = MODEL_INFO[normalized] ? normalized : 'club';
      this.currentDeckModel = valid;
      appEl.dataset.deckModel = valid;
      selectEl.value = valid;
      if (hwBadgeEl) {
        hwBadgeEl.textContent = HW_BADGES[valid] || '';
      }
      // Switch custom hardware Jog Wheel rendering (Haptic Drive S4 MK3 / Chrome Party Mix MKII / Default)
      const jogStyle = valid === 'traktor_s4mk3'
        ? 'traktor_s4mk3'
        : valid === 'numark_partymix2'
          ? 'numark_partymix2'
          : 'default';
      this.jogA.setVisualStyle(jogStyle);
      this.jogB.setVisualStyle(jogStyle);
      try {
        localStorage.setItem('mixdeck_deck_model_v1', valid);
      } catch (_) {}

      // Trigger smooth canvas resize on next frame for bigger/smaller jog wheels & waveforms
      requestAnimationFrame(() => {
        this.jogA._resize();
        this.jogB._resize();
        this.waveforms._lastStateSig = '';
        if (valid === 'numark_partymix2') {
          this._tickPartyMixLights(performance.now(), true);
        }
      });

      if (!silent) {
        this.showToast(MODEL_INFO[valid]);
      }
    };

    this.setDeckModel = applyModel;

    let saved = 'club';
    try {
      saved = localStorage.getItem('mixdeck_deck_model_v1') || 'club';
    } catch (_) {}
    applyModel(saved, true);

    selectEl.addEventListener('change', () => {
      applyModel(selectEl.value, false);
    });
  }

  // ==================== HARDWARE EXPORT CENTER MODAL ====================

  _bindHardwareExportModal() {
    const modal = document.getElementById('export-modal');
    const openBtn = document.getElementById('btn-export-hardware');
    const closeBtn = document.getElementById('btn-close-export');
    const statusBox = document.getElementById('export-status-banner');
    const targetCards = document.querySelectorAll('#export-target-grid .export-target-card');
    const scopeSel = document.getElementById('export-scope');
    const fmtSel = document.getElementById('export-audio-fmt');
    const plInput = document.getElementById('export-playlist-name');
    const usbSel = document.getElementById('export-usb-select');
    const usbPathInput = document.getElementById('export-usb-path');
    const zipBtn = document.getElementById('btn-export-pack-zip');
    const metaBtn = document.getElementById('btn-export-meta-only');
    const usbBtn = document.getElementById('btn-export-to-usb');

    if (!modal || !openBtn) return;

    let selectedTarget = 'pioneer_cdj';

    const setStatus = (msg, isError = false) => {
      statusBox.textContent = msg;
      statusBox.classList.remove('hidden', 'error', 'success');
      statusBox.classList.add(isError ? 'error' : 'success');
    };

    const selectTarget = (t) => {
      selectedTarget = t;
      targetCards.forEach((c) => c.classList.toggle('active', c.dataset.target === t));
    };

    targetCards.forEach((card) => {
      card.addEventListener('click', () => selectTarget(card.dataset.target));
    });

    const refreshUsbList = async () => {
      try {
        const res = await fetch('/api/usb-drives');
        const data = await res.json();
        usbSel.innerHTML = '<option value="">Choisir une clé USB branchée…</option>';
        for (const d of data.drives || []) {
          const opt = document.createElement('option');
          opt.value = d.path;
          opt.textContent = `💾 ${d.name} (${d.path})`;
          usbSel.appendChild(opt);
        }
      } catch (_) {}
    };

    usbSel.addEventListener('change', () => {
      if (usbSel.value) usbPathInput.value = usbSel.value;
    });

    openBtn.addEventListener('click', () => {
      const curModel = document.getElementById('app')?.dataset.deckModel || 'club';
      const defaultTarget = curModel === 'traktor_s4mk3'
        ? 'traktor'
        : ['numark_partymix2', 'serato_mix3', 'pioneer_rev1', 'roland_202'].includes(curModel)
          ? 'serato_denon'
          : curModel === 'hercules_500'
            ? 'virtualdj'
            : 'pioneer_cdj';
      selectTarget(defaultTarget);
      statusBox.classList.add('hidden');
      modal.classList.remove('hidden');
      refreshUsbList();
    });

    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });

    const arrayBufToBase64 = (buf) => {
      const bytes = new Uint8Array(buf);
      let bin = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return btoa(bin);
    };

    const collectTracksPayload = async (includeAudio) => {
      this._persistDeckCuesToLibrary('A');
      this._persistDeckCuesToLibrary('B');

      const scope = scopeSel.value;
      const deckIds = new Set([this.engine.deckA.trackMeta?.id, this.engine.deckB.trackMeta?.id].filter(Boolean));

      let picked = [];
      if (scope === 'decks') {
        picked = this.library.tracks.filter((t) => deckIds.has(t.id));
      } else if (scope === 'local_and_decks') {
        picked = this.library.tracks.filter((t) => t.source !== 'demo' || deckIds.has(t.id));
      } else {
        picked = [...this.library.tracks];
      }

      const payload = [];
      for (const t of picked) {
        const entry = {
          title: t.title,
          artist: t.artist,
          genre: t.genre,
          bpm: t.bpm || 120,
          firstBeat: t.firstBeat || 0,
          key: t.key && t.key !== '—' ? t.key : '',
          duration: t.duration || 0,
          abs_path: t.abs_path || '',
          filename: t.filename || `${t.title}.wav`,
          url: t.url || '',
          cuePoint: t.cuePoint || 0,
          hotCues: t.hotCues || [],
          loopStart: t.loopStart ?? null,
          loopEnd: t.loopEnd ?? null,
        };

        if (includeAudio && !t.url?.startsWith('/api/audio/') && !t.url?.startsWith('/tracks/')) {
          if (t.file) {
            const ab = await t.file.arrayBuffer();
            entry.audio_b64 = arrayBufToBase64(ab);
            const extMatch = t.file.name.match(/\.[^.]+$/);
            entry.audio_ext = extMatch ? extMatch[0].toLowerCase() : '.mp3';
          } else if (t.source === 'demo') {
            const audioBuf = await DemoSynthesizer.renderTrack(t.demoId, this.engine.ctx);
            const wavBlob = this._audioBufferToWavBlob(audioBuf);
            entry.audio_b64 = arrayBufToBase64(await wavBlob.arrayBuffer());
            entry.audio_ext = '.wav';
          }
        }
        payload.push(entry);
      }
      return payload;
    };

    const runExport = async (mode) => {
      const destPath = usbPathInput.value.trim();
      if (mode === 'usb_dir' && !destPath) {
        setStatus('Sélectionnez une clé USB branchée ou saisissez un chemin de dossier.', true);
        return;
      }

      setStatus(
        mode === 'metadata_only'
          ? 'Génération du fichier de métadonnées & Hot Cues…'
          : 'Préparation des pistes audio et de la base platine (conversion CDJ si demandée)…'
      );

      try {
        const tracks = await collectTracksPayload(mode !== 'metadata_only');
        if (tracks.length === 0) {
          setStatus('Aucune piste disponible pour cette sélection.', true);
          return;
        }

        const res = await fetch('/api/export/hardware', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            target: selectedTarget,
            mode,
            audio_format: fmtSel.value,
            playlist_name: plInput.value.trim() || 'MixDeck Soiree',
            dest_path: destPath,
            tracks,
          }),
        });

        if (mode === 'usb_dir') {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Échec écriture USB');
          setStatus(`✓ ${data.tracks_count} piste(s) (${data.files_written} fichiers) exportées directement vers ${data.dest_path} !`);
          this.showToast(`Export ${data.target_name} écrit sur la clé USB !`, 4000);
          return;
        }

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `HTTP ${res.status}`);
        }

        const blob = await res.blob();
        const cd = res.headers.get('Content-Disposition') || '';
        const fnMatch = cd.match(/filename="([^"]+)"/);
        const filename = fnMatch ? fnMatch[1] : `MixDeck-Export-${selectedTarget}.zip`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);

        setStatus(`✓ Export téléchargé : ${filename} (${tracks.length} pistes avec Hot Cues, BPM & Beatgrids) !`);
        this.showToast(`Export prêt : ${filename}`, 4000);
      } catch (err) {
        setStatus(`Erreur : ${err.message}`, true);
      }
    };

    zipBtn.addEventListener('click', () => runExport('zip'));
    metaBtn.addEventListener('click', () => runExport('metadata_only'));
    usbBtn.addEventListener('click', () => runExport('usb_dir'));
  }

  // ==================== USB & REKORDBOX MODAL ====================

  _bindUsbRekordboxModal() {
    const modal = document.getElementById('usb-modal');
    const openBtn = document.getElementById('btn-usb-rekordbox');
    const closeBtn = document.getElementById('btn-close-usb');
    const refreshBtn = document.getElementById('btn-refresh-usb');
    const drivesList = document.getElementById('usb-drives-list');
    const pathInput = document.getElementById('usb-manual-path');
    const scanPathBtn = document.getElementById('btn-scan-manual-path');
    const statusBox = document.getElementById('usb-scan-status');
    const browserFolderBtn = document.getElementById('btn-usb-browser-folder');
    const folderInput = document.getElementById('library-folder-input');
    const xmlInput = document.getElementById('rekordbox-xml-input');
    const importXmlBtn = document.getElementById('btn-import-rb-xml');
    const exportXmlBtn = document.getElementById('btn-export-rb-xml');

    const setStatus = (msg, isError = false) => {
      statusBox.textContent = msg;
      statusBox.classList.remove('hidden', 'error', 'success');
      statusBox.classList.add(isError ? 'error' : 'success');
    };

    const scanPath = async (targetPath) => {
      setStatus(`Scan de "${targetPath}" en cours (Rekordbox PDB / Plus / USBANLZ / audio)…`);
      try {
        const res = await fetch('/api/usb-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: targetPath }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Échec du scan');

        const { trackCount, playlistCount } = this.library.ingestServerUsbScan(data);
        const modeLabels = {
          rekordbox_pdb: 'Rekordbox Device Library (export.pdb + USBANLZ)',
          rekordbox_plus_sqlite: 'Rekordbox Device Library Plus (exportLibrary.db)',
          rekordbox_anlz: 'Rekordbox Device Library Plus / USBANLZ + Contents',
          folder_scan: 'Dossier audio / Clé USB',
        };
        const modeTxt = modeLabels[data.mode] || data.mode;
        const noteTxt = data.notes?.length ? ` — ${data.notes.join(' ')}` : '';
        setStatus(`✓ ${trackCount} piste(s) et ${playlistCount} playlist(s) chargées (${modeTxt})${noteTxt}`);
        this.showToast(`Clé USB / Rekordbox chargée : ${trackCount} pistes, ${playlistCount} playlists`);
      } catch (err) {
        setStatus(`Erreur : ${err.message}`, true);
      }
    };

    const refreshDrives = async () => {
      drivesList.innerHTML = '<div class="usb-empty">Recherche des clés USB montées…</div>';
      try {
        const res = await fetch('/api/usb-drives');
        const data = await res.json();
        const drives = data.drives || [];
        if (drives.length === 0) {
          drivesList.innerHTML = `
            <div class="usb-empty">
              Aucune clé USB détectée automatiquement dans <code>/media</code> ou <code>/run/media</code>.<br/>
              Branchez votre clé USB puis cliquez sur <strong>Actualiser</strong>, ou utilisez le sélecteur de dossier / chemin manuel ci-dessous.
            </div>`;
          return;
        }
        drivesList.innerHTML = '';
        for (const d of drives) {
          const card = document.createElement('div');
          card.className = 'usb-drive-card';
          const rbMap = {
            rekordbox_dual: '<span class="src-badge rb">REKORDBOX CDJ + PLUS</span>',
            rekordbox_pdb: '<span class="src-badge rb">REKORDBOX CDJ</span>',
            rekordbox_plus: '<span class="src-badge rb">REKORDBOX PLUS</span>',
            rekordbox_anlz: '<span class="src-badge rb">REKORDBOX ANLZ</span>',
            rekordbox_xml: '<span class="src-badge rb">REKORDBOX XML</span>',
            none: '<span class="src-badge usb">CLÉ USB AUDIO</span>',
          };
          card.innerHTML = `
            <div class="usb-drive-info">
              <div class="usb-drive-title">💾 ${this._escapeHtml(d.name)} ${rbMap[d.rekordbox_type] || ''}</div>
              <div class="usb-drive-path mono">${this._escapeHtml(d.path)}</div>
            </div>
            <button class="import-btn usb-load-btn">Charger cette clé</button>
          `;
          card.querySelector('.usb-load-btn').addEventListener('click', () => scanPath(d.path));
          drivesList.appendChild(card);
        }
      } catch (err) {
        drivesList.innerHTML = `<div class="usb-empty">Impossible d'interroger le serveur local (${this._escapeHtml(err.message)}).</div>`;
      }
    };

    openBtn.addEventListener('click', () => {
      modal.classList.remove('hidden');
      refreshDrives();
    });
    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
    refreshBtn.addEventListener('click', refreshDrives);

    scanPathBtn.addEventListener('click', () => {
      const p = pathInput.value.trim();
      if (p) scanPath(p);
    });
    pathInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && pathInput.value.trim()) scanPath(pathInput.value.trim());
    });

    browserFolderBtn.addEventListener('click', () => {
      folderInput.click();
      modal.classList.add('hidden');
    });

    importXmlBtn.addEventListener('click', () => xmlInput.click());
    xmlInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const xmlText = await file.text();
        const stats = await this.library.importRekordboxXmlText(xmlText);
        setStatus(`✓ rekordbox.xml importé : ${stats.total} piste(s) (${stats.playable} prêtes à jouer sur ce PC/USB), ${stats.playlists} playlist(s).`);
        this.showToast(`Rekordbox XML : ${stats.total} pistes & ${stats.playlists} playlists importées`);
      } catch (err) {
        setStatus(`Erreur XML : ${err.message}`, true);
      }
      xmlInput.value = '';
    });

    exportXmlBtn.addEventListener('click', async () => {
      try {
        // Persist latest state of both active decks first
        this._persistDeckCuesToLibrary('A');
        this._persistDeckCuesToLibrary('B');
        const tracks = this.library.getExportableTracks();
        if (tracks.length === 0) {
          setStatus('Importez des morceaux ou posez des Hot Cues avant d\'exporter vers rekordbox.xml.', true);
          return;
        }
        const res = await fetch('/api/rekordbox/export-xml', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tracks }),
        });
        if (!res.ok) throw new Error('Échec génération XML');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'mixdeck-rekordbox.xml';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setStatus(`✓ Fichier mixdeck-rekordbox.xml exporté (${tracks.length} pistes avec Hot Cues & Boucles) !`);
        this.showToast('mixdeck-rekordbox.xml téléchargé — prêt à réimporter dans Rekordbox !');
      } catch (err) {
        setStatus(`Erreur export XML : ${err.message}`, true);
      }
    });
  }

  // ==================== SOUNDCLOUD MODAL ====================

  _bindSoundCloudModal() {
    const modal = document.getElementById('sc-modal');
    const openBtn = document.getElementById('btn-soundcloud');
    const closeBtn = document.getElementById('btn-close-sc');
    const statusBox = document.getElementById('sc-status-banner');
    const connBadge = document.getElementById('sc-conn-badge');
    const redirectCode = document.getElementById('sc-redirect-uri');

    const clientIdInput = document.getElementById('sc-client-id');
    const clientSecretInput = document.getElementById('sc-client-secret');
    const saveCredsBtn = document.getElementById('btn-sc-save-creds');
    const oauthLoginBtn = document.getElementById('btn-sc-oauth-login');
    const loadLikesBtn = document.getElementById('btn-sc-load-likes');
    const disconnectBtn = document.getElementById('btn-sc-disconnect');

    const urlInput = document.getElementById('sc-url-input');
    const resolveBtn = document.getElementById('btn-sc-resolve');
    const searchInput = document.getElementById('sc-search-input');
    const searchBtn = document.getElementById('btn-sc-search');
    const resultsWrap = document.getElementById('sc-results-list');

    const setBanner = (msg, isError = false) => {
      statusBox.textContent = msg;
      statusBox.classList.remove('hidden', 'error', 'success');
      statusBox.classList.add(isError ? 'error' : 'success');
    };

    const refreshStatus = async () => {
      try {
        const res = await fetch('/api/soundcloud/status');
        const st = await res.json();
        if (redirectCode && st.redirect_uri) {
          redirectCode.textContent = st.redirect_uri;
        }
        if (st.user_connected && st.user) {
          connBadge.textContent = `● Connecté : ${st.user.username}`;
          connBadge.className = 'sc-conn-badge connected';
          oauthLoginBtn.classList.add('hidden');
          loadLikesBtn.classList.remove('hidden');
          disconnectBtn.classList.remove('hidden');
        } else if (st.configured) {
          connBadge.textContent = `● API prête (${st.client_id_preview})`;
          connBadge.className = 'sc-conn-badge ready';
          oauthLoginBtn.classList.remove('hidden');
          loadLikesBtn.classList.add('hidden');
          disconnectBtn.classList.remove('hidden');
        } else {
          connBadge.textContent = '○ Non configuré';
          connBadge.className = 'sc-conn-badge';
          oauthLoginBtn.classList.add('hidden');
          loadLikesBtn.classList.add('hidden');
          disconnectBtn.classList.add('hidden');
        }
      } catch (_) {
        connBadge.textContent = '○ Serveur local requis';
        connBadge.className = 'sc-conn-badge';
      }
    };

    const renderSearchResults = (tracks) => {
      if (!tracks || tracks.length === 0) {
        resultsWrap.innerHTML = '<div class="usb-empty">Aucun résultat lisible en streaming API pour cette recherche.</div>';
        return;
      }
      resultsWrap.innerHTML = '';
      for (const tr of tracks) {
        const row = document.createElement('div');
        row.className = 'sc-result-row';
        const durTxt = tr.duration ? this._formatMinSec(tr.duration) : '--:--';
        const bpmTxt = tr.bpm ? `${Number(tr.bpm).toFixed(0)} BPM` : 'BPM auto';
        const previewTag = tr.access === 'preview' ? '<span class="src-badge aiff">30s</span>' : '';

        row.innerHTML = `
          <div class="sc-result-info">
            <div class="sc-result-title">${this._escapeHtml(tr.title)} ${previewTag}</div>
            <div class="sc-result-meta">${this._escapeHtml(tr.artist)} · ${this._escapeHtml(tr.genre)} · <span class="mono">${bpmTxt}</span> · <span class="mono">${durTxt}</span></div>
          </div>
          <div class="sc-result-actions">
            <button class="btn-load-deck deck-a" data-deck="A">Platine A</button>
            <button class="btn-load-deck deck-b" data-deck="B">Platine B</button>
            <button class="micro-btn btn-add-crate" title="Ajouter au Bac à Disques">+ Bac</button>
          </div>
        `;

        row.querySelectorAll('.btn-load-deck').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.library.ingestSoundCloudData({ tracks: [tr], playlists: [] }, false);
            modal.classList.add('hidden');
            this.loadTrackToDeck(tr, btn.dataset.deck);
          });
        });

        row.querySelector('.btn-add-crate').addEventListener('click', (e) => {
          this.library.ingestSoundCloudData({ tracks: [tr], playlists: [] }, true);
          e.currentTarget.textContent = '✓ Ajouté';
          e.currentTarget.disabled = true;
        });

        resultsWrap.appendChild(row);
      }
    };

    openBtn.addEventListener('click', () => {
      modal.classList.remove('hidden');
      refreshStatus();
    });
    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });

    // Save API credentials & validate via OAuth 2.1 client_credentials
    saveCredsBtn.addEventListener('click', async () => {
      const cid = clientIdInput.value.trim();
      const csec = clientSecretInput.value.trim();
      if (!cid || !csec) {
        setBanner('Veuillez renseigner votre Client ID et votre Client Secret SoundCloud.', true);
        return;
      }
      setBanner('Validation des identifiants OAuth 2.1 auprès de SoundCloud…');
      try {
        const res = await fetch('/api/soundcloud/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client_id: cid, client_secret: csec }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Échec authentification');
        clientSecretInput.value = '';
        setBanner('✓ API SoundCloud connectée ! Vous pouvez rechercher, coller un lien ou connecter votre compte.');
        refreshStatus();
      } catch (err) {
        setBanner(err.message, true);
      }
    });

    // OAuth 2.1 + PKCE User Login popup
    oauthLoginBtn.addEventListener('click', async () => {
      try {
        const res = await fetch('/api/soundcloud/auth-url', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Impossible de lancer OAuth');
        window.open(data.url, 'mixdeck-sc-oauth', 'width=520,height=680');
        setBanner('Fenêtre de connexion SoundCloud ouverte — autorisez l\'accès puis revenez ici.');
      } catch (err) {
        setBanner(err.message, true);
      }
    });

    window.addEventListener('message', (e) => {
      if (e.origin !== window.location.origin) return;
      if (e.data && e.data.type === 'mixdeck-soundcloud-oauth') {
        setBanner(String(e.data.message || (e.data.ok ? 'Connecté à SoundCloud !' : 'Erreur OAuth')), !e.data.ok);
        refreshStatus();
      }
    });

    // Load User Likes & Playlists
    loadLikesBtn.addEventListener('click', async () => {
      setBanner('Chargement de vos Likes et Playlists SoundCloud…');
      try {
        const res = await fetch('/api/soundcloud/my-library');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erreur chargement bibliothèque');
        const stats = this.library.ingestSoundCloudData(data, true);
        setBanner(`✓ ${stats.totalReturned} piste(s) et ${stats.playlistCount} playlist(s) SoundCloud ajoutées au Bac à Disques !`);
        this.showToast(`SoundCloud : ${stats.totalReturned} pistes chargées dans le Bac`);
      } catch (err) {
        setBanner(err.message, true);
      }
    });

    // Disconnect
    disconnectBtn.addEventListener('click', async () => {
      await fetch('/api/soundcloud/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clear_all: false }),
      });
      setBanner('Compte SoundCloud déconnecté.');
      refreshStatus();
    });

    // Resolve SoundCloud URL
    const doResolve = async () => {
      const url = urlInput.value.trim();
      if (!url) return;
      setBanner('Résolution du lien SoundCloud…');
      try {
        const res = await fetch('/api/soundcloud/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Lien introuvable');
        const stats = this.library.ingestSoundCloudData(data, true);
        renderSearchResults(data.tracks || []);
        setBanner(`✓ ${stats.totalReturned} piste(s) résolue(s) et prête(s) en streaming (sans téléchargement disque) !`);
      } catch (err) {
        setBanner(err.message, true);
      }
    };
    resolveBtn.addEventListener('click', doResolve);
    urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doResolve(); });

    // Search SoundCloud
    const doSearch = async () => {
      const q = searchInput.value.trim();
      if (!q) return;
      setBanner(`Recherche SoundCloud : "${q}"…`);
      try {
        const res = await fetch(`/api/soundcloud/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erreur recherche');
        renderSearchResults(data.tracks || []);
        setBanner(`✓ ${(data.tracks || []).length} résultat(s) trouvé(s) sur SoundCloud.`);
      } catch (err) {
        setBanner(err.message, true);
      }
    };
    searchBtn.addEventListener('click', doSearch);
    searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
  }

  // ==================== AUDIUS FREE STREAMING MODAL ====================

  _bindAudiusModal() {
    const modal = document.getElementById('audius-modal');
    const openBtn = document.getElementById('btn-audius');
    const closeBtn = document.getElementById('btn-close-audius');
    const statusBox = document.getElementById('audius-status-banner');
    const searchInput = document.getElementById('audius-search-input');
    const searchBtn = document.getElementById('btn-audius-search');
    const urlInput = document.getElementById('audius-url-input');
    const resolveBtn = document.getElementById('btn-audius-resolve');
    const resultsWrap = document.getElementById('audius-results-list');
    const genreBtns = document.querySelectorAll('#audius-genres .lib-filter-btn');

    let activeGenre = 'Electronic';
    let loadedInitial = false;

    const setBanner = (msg, isError = false) => {
      statusBox.textContent = msg;
      statusBox.classList.remove('hidden', 'error', 'success');
      statusBox.classList.add(isError ? 'error' : 'success');
    };

    const renderResults = (tracks) => {
      if (!tracks || tracks.length === 0) {
        resultsWrap.innerHTML = '<div class="usb-empty">Aucune piste trouvée sur Audius.</div>';
        return;
      }
      resultsWrap.innerHTML = '';
      for (const tr of tracks) {
        const row = document.createElement('div');
        row.className = 'sc-result-row';
        const durTxt = tr.duration ? this._formatMinSec(tr.duration) : '--:--';
        const bpmTxt = tr.bpm ? `${Number(tr.bpm).toFixed(0)} BPM` : 'BPM auto';
        const safeTitle = this._escapeHtml(tr.title || '');
        const safeArtist = this._escapeHtml(tr.artist || '');
        const safeGenre = this._escapeHtml(tr.genre || 'Electronic');

        row.innerHTML = `
          <div class="sc-result-info">
            <div class="sc-result-title">${safeTitle}</div>
            <div class="sc-result-meta">${safeArtist} · ${safeGenre} · <span class="mono">${bpmTxt}</span> · <span class="mono">${durTxt}</span></div>
          </div>
          <div class="sc-result-actions">
            <button class="btn-load-deck deck-a" data-deck="A">Platine A</button>
            <button class="btn-load-deck deck-b" data-deck="B">Platine B</button>
            <button class="micro-btn btn-add-crate" title="Ajouter au Bac à Disques">+ Bac</button>
          </div>
        `;

        row.querySelectorAll('.btn-load-deck').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.library.ingestAudiusData({ tracks: [tr], playlists: [] }, false);
            modal.classList.add('hidden');
            this.loadTrackToDeck(tr, btn.dataset.deck);
          });
        });

        row.querySelector('.btn-add-crate').addEventListener('click', (e) => {
          this.library.ingestAudiusData({ tracks: [tr], playlists: [] }, true);
          e.currentTarget.textContent = '✓ Ajouté';
          e.currentTarget.disabled = true;
        });

        resultsWrap.appendChild(row);
      }
    };

    const loadTrending = async (genre) => {
      resultsWrap.innerHTML = '<div class="usb-empty">Chargement des tendances Audius…</div>';
      try {
        const res = await fetch(`/api/audius/trending?genre=${encodeURIComponent(genre)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erreur Audius');
        renderResults(data.tracks || []);
        statusBox.classList.add('hidden');
      } catch (err) {
        resultsWrap.innerHTML = '';
        setBanner(err.message, true);
      }
    };

    openBtn.addEventListener('click', () => {
      modal.classList.remove('hidden');
      if (!loadedInitial) {
        loadedInitial = true;
        loadTrending(activeGenre);
      }
    });
    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });

    genreBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        genreBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        activeGenre = btn.dataset.genre;
        loadTrending(activeGenre);
      });
    });

    const doSearch = async () => {
      const q = searchInput.value.trim();
      if (!q) return loadTrending(activeGenre);
      setBanner(`Recherche sur Audius : "${q}"…`);
      try {
        const res = await fetch(`/api/audius/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erreur recherche Audius');
        renderResults(data.tracks || []);
        setBanner(`✓ ${(data.tracks || []).length} piste(s) trouvée(s) sur Audius.`);
      } catch (err) {
        setBanner(err.message, true);
      }
    };
    searchBtn.addEventListener('click', doSearch);
    searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });

    const doResolve = async () => {
      const url = urlInput.value.trim();
      if (!url) return;
      setBanner('Résolution du lien Audius…');
      try {
        const res = await fetch('/api/audius/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Lien Audius introuvable');
        const stats = this.library.ingestAudiusData(data, true);
        renderResults(data.tracks || []);
        setBanner(`✓ ${stats.totalReturned} piste(s) Audius prête(s) en streaming (sans téléchargement disque) !`);
      } catch (err) {
        setBanner(err.message, true);
      }
    };
    resolveBtn.addEventListener('click', doResolve);
    urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doResolve(); });
  }

  // ==================== SETLIST HISTORY MODAL ====================

  _bindSetlistModal() {
    const modal = document.getElementById('setlist-modal');
    const openBtn = document.getElementById('btn-setlist');
    const closeBtn = document.getElementById('btn-close-setlist');
    const copyBtn = document.getElementById('btn-copy-setlist');
    const exportBtn = document.getElementById('btn-export-setlist');
    const clearBtn = document.getElementById('btn-clear-setlist');

    openBtn.addEventListener('click', () => {
      this._renderSetlist();
      modal.classList.remove('hidden');
    });
    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });

    const formatSetlistText = () => {
      if (this.setlist.length === 0) return 'Aucune piste jouée pour le moment.';
      return this.setlist
        .map((e, i) => `${String(i + 1).padStart(2, '0')}. [${e.time}] (Platine ${e.deck}) ${e.artist} - ${e.title} [${e.bpm} BPM | ${e.key}]`)
        .join('\n');
    };

    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(formatSetlistText());
        this.showToast('Setlist copiée dans le presse-papiers !');
      } catch (_) {
        this.showToast('Impossible de copier automatiquement.');
      }
    });

    exportBtn.addEventListener('click', () => {
      const blob = new Blob([formatSetlistText() + '\n'], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      a.href = url;
      a.download = `MixDeck-Setlist-${stamp}.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    });

    clearBtn.addEventListener('click', () => {
      this.setlist = [];
      document.getElementById('setlist-count').textContent = '0';
      this._renderSetlist();
    });
  }

  _renderSetlist() {
    const list = document.getElementById('setlist-list');
    if (!list) return;
    if (this.setlist.length === 0) {
      list.innerHTML = '<div class="usb-empty">Aucune piste enregistrée pour le moment. Lancez un morceau plus de 5 secondes pour qu\'il apparaisse ici !</div>';
      return;
    }
    list.innerHTML = '';
    this.setlist.forEach((item, i) => {
      const row = document.createElement('div');
      row.className = 'sc-result-row';
      row.innerHTML = `
        <div class="sc-result-info">
          <div class="sc-result-title">
            <span class="mono" style="color:var(--text-muted)">#${String(i + 1).padStart(2, '0')}</span>
            <span class="src-badge ${item.deck === 'A' ? 'usb' : 'rb'}">${this._escapeHtml(item.deck)}</span>
            ${this._escapeHtml(item.title)}
          </div>
          <div class="sc-result-meta">${this._escapeHtml(item.artist)} · <span class="mono">${this._escapeHtml(item.bpm)} BPM</span> · <span class="mono">${this._escapeHtml(item.key)}</span> · <span class="mono">${this._escapeHtml(item.time)}</span></div>
        </div>
      `;
      list.appendChild(row);
    });
  }

  _tickSetlist(dtSec) {
    for (const deckId of ['A', 'B']) {
      const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
      const acc = this._playAccum[deckId];
      if (!deck.isPlaying || !deck.trackMeta) continue;
      if (acc.trackId !== deck.trackMeta.id) {
        acc.trackId = deck.trackMeta.id;
        acc.sec = 0;
        acc.logged = false;
      }
      if (!acc.logged) {
        acc.sec += dtSec;
        if (acc.sec >= 5.0) {
          acc.logged = true;
          const nowStr = new Date().toTimeString().slice(0, 8);
          const entry = {
            time: nowStr,
            deck: deckId,
            title: deck.trackMeta.title,
            artist: deck.trackMeta.artist,
            bpm: deck.getEffectiveBpm().toFixed(1),
            key: CamelotHelper.formatDisplay(deck.trackMeta.key || '—'),
          };
          this.setlist.push(entry);
          document.getElementById('setlist-count').textContent = String(this.setlist.length);
          if (this.engine.isRecording) {
            const relSec = Math.max(0, (performance.now() - this.recStartTime) / 1000);
            this._recTracklist.push({ ...entry, stamp: this._formatMinSec(relSec) });
          }
        }
      }
    }
  }

  // ==================== AUTO-MIX ENGINE ====================

  _bindAutoMix() {
    const btn = document.getElementById('btn-automix');
    btn.addEventListener('click', () => {
      this.engine.resume();
      this.autoMixEnabled = !this.autoMixEnabled;
      btn.classList.toggle('active', this.autoMixEnabled);
      if (!this.autoMixEnabled) {
        this.autoMixTransition = null;
        this.showToast('Auto-Mix désactivé');
        return;
      }
      this.showToast('Auto-Mix activé : enchaînement automatique avec synchro BPM & fondu');
      // If neither deck is playing, kick off Deck A smoothly
      if (!this.engine.deckA.isPlaying && !this.engine.deckB.isPlaying && this.engine.deckA.buffer) {
        const xf = document.getElementById('crossfader');
        xf.value = -1;
        this.engine.setCrossfader(-1);
        this.engine.deckA.play();
      }
    });
  }

  async _tickAutoMix() {
    if (!this.autoMixEnabled) return;

    // 1. Animate active crossfade transition
    if (this.autoMixTransition) {
      const tr = this.autoMixTransition;
      const prog = Math.min(1, (performance.now() - tr.startMs) / tr.durationMs);
      const val = tr.fromXf + (tr.toXf - tr.fromXf) * prog;
      const xf = document.getElementById('crossfader');
      xf.value = val.toFixed(3);
      this.engine.setCrossfader(val);

      if (prog >= 1) {
        const oldDeck = tr.fromDeck === 'A' ? this.engine.deckA : this.engine.deckB;
        oldDeck.pause();
        this.autoMixTransition = null;
      }
      return;
    }

    if (this.autoMixBusy) return;

    // 2. Check active deck remaining time (trigger transition 10s before track end)
    const dA = this.engine.deckA;
    const dB = this.engine.deckB;
    let activeId = null;
    if (dA.isPlaying && !dB.isPlaying) activeId = 'A';
    else if (dB.isPlaying && !dA.isPlaying) activeId = 'B';
    else return;

    const activeDeck = activeId === 'A' ? dA : dB;
    const nextId = activeId === 'A' ? 'B' : 'A';
    const nextDeck = nextId === 'A' ? dA : dB;
    const remain = activeDeck.duration - activeDeck.getCurrentTime();

    if (remain > 10.0) return;

    this.autoMixBusy = true;
    try {
      // Load a fresh compatible track onto idle deck if empty or already finished
      const needsLoad = !nextDeck.buffer || (nextDeck.duration - nextDeck.getCurrentTime() < 15);
      if (needsLoad) {
        const exclude = new Set([activeDeck.trackMeta?.id, ...this._recentAutoMixIds.slice(-3)]);
        const candidate = this.library.pickNextAutoMixTrack(exclude, activeDeck.trackMeta?.key);
        if (candidate) {
          this._recentAutoMixIds.push(candidate.id);
          await this.loadTrackToDeck(candidate, nextId, { silent: true });
        }
      }

      if (nextDeck.buffer) {
        if (!this.blindMode) {
          nextDeck.syncTo(activeDeck, true);
          this._syncPitchUI(nextId);
        }
        nextDeck.seek(nextDeck.firstBeat || 0);
        nextDeck.play();

        this.autoMixTransition = {
          fromDeck: activeId,
          toDeck: nextId,
          startMs: performance.now(),
          durationMs: 7500,
          fromXf: this.engine.crossfader,
          toXf: nextId === 'A' ? -1 : 1,
        };
        this.showToast(`Auto-Mix → transition vers Platine ${nextId} (${nextDeck.trackMeta?.title || ''})`);
      }
    } finally {
      this.autoMixBusy = false;
    }
  }

  // ==================== DRAG & DROP ====================

  _bindDragAndDrop() {
    const setupDropTarget = (el, deckId) => {
      el.addEventListener('dragover', (e) => {
        e.preventDefault();
        el.classList.add('drag-over');
      });
      el.addEventListener('dragleave', (e) => {
        if (!el.contains(e.relatedTarget)) el.classList.remove('drag-over');
      });
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        el.classList.remove('drag-over');

        // 1. Internal drag from library crate
        const trackId = e.dataTransfer.getData('application/x-mixdeck-track');
        if (trackId) {
          const item = this.library.getTrackById(trackId);
          if (item && deckId) this.loadTrackToDeck(item, deckId);
          return;
        }

        // 2. OS Audio file or rekordbox.xml drop
        if (e.dataTransfer.files?.length) {
          const files = Array.from(e.dataTransfer.files);
          const xmlOnly = files.length === 1 && files[0].name.toLowerCase().endsWith('.xml');
          if (xmlOnly) {
            files[0].text().then((txt) => this.library.importRekordboxXmlText(txt))
              .then((st) => this.showToast(`Rekordbox XML : ${st.total} pistes & ${st.playlists} playlists`))
              .catch((err) => this.showToast(`Erreur XML : ${err.message}`));
            return;
          }
          // If dropping straight onto a deck, load added[0] (or existing track if duplicate) immediately and only queue the remaining new files
          this.library.addUserFiles(files, { skipAutoAnalyze: Boolean(deckId) }).then((added) => {
            const dups = this.library._lastImportDuplicates || 0;
            const targetTrack = added[0] || this.library.findExistingFileTrack(files[0]);
            if (deckId && targetTrack) {
              this.loadTrackToDeck(targetTrack, deckId);
              if (added.length > 1) {
                this._enqueueTrackAnalysis(added.slice(1));
              }
            } else if (added.length > 0 && dups > 0) {
              this.showToast(`${added.length} piste(s) ajoutée(s) (${dups} doublon(s) ignoré(s))`);
            } else if (added.length > 0) {
              this.showToast(`${added.length} piste(s) ajoutée(s) au Bac à Disques`);
            } else if (dups > 0) {
              this.showToast(`${dups === 1 ? 'Ce fichier est déjà' : `${dups} fichiers sont déjà`} dans le Bac à Disques`);
            }
          });
        }
      });
    };

    setupDropTarget(document.getElementById('deck-a'), 'A');
    setupDropTarget(document.getElementById('deck-b'), 'B');
    setupDropTarget(document.getElementById('deck-c'), 'C');
    setupDropTarget(document.getElementById('deck-d'), 'D');
    setupDropTarget(document.getElementById('library-section'), null);

    // Native desktop UX: prevent accidental file drops outside decks from navigating the WebView
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());
  }

  // ==================== KEYBOARD SHORTCUTS (AZERTY CUSTOMIZABLE) ====================

  _bindKeyboard() {
    const sampleNames = ['airhorn', 'riser', 'subdrop', 'laser'];

    this._triggerConsoleAction = (actionId, e, isUp) => {
      if (actionId.startsWith('deckA.')) {
        triggerDeckAction('A', actionId.slice(6), e || {}, isUp);
        return;
      }
      if (actionId.startsWith('deckB.')) {
        triggerDeckAction('B', actionId.slice(6), e || {}, isUp);
        return;
      }
      if (isUp) return;

      if (actionId === 'mixer.xf.left') {
        const xf = document.getElementById('crossfader');
        const next = Math.max(-1, parseFloat(xf.value) - 0.12);
        xf.value = next;
        this.engine.setCrossfader(next);
      } else if (actionId === 'mixer.xf.right') {
        const xf = document.getElementById('crossfader');
        const next = Math.min(1, parseFloat(xf.value) + 0.12);
        xf.value = next;
        this.engine.setCrossfader(next);
      } else if (actionId === 'mixer.xf.center') {
        const xf = document.getElementById('crossfader');
        xf.value = 0;
        this.engine.setCrossfader(0);
      } else if (actionId === 'mixer.fx.toggle') {
        this.engine.resume();
        const next = !this.engine.fxState.enabled;
        this.engine.setFxParams({ enabled: next });
        document.getElementById('btn-fx-on').classList.toggle('active', next);
      } else if (actionId === 'mixer.automix') {
        document.getElementById('btn-automix').click();
      } else if (actionId === 'mixer.blind') {
        document.getElementById('btn-blind-mode').click();
      } else if (actionId.startsWith('sampler.')) {
        const idx = parseInt(actionId.slice(8), 10);
        const name = sampleNames[idx];
        if (name) {
          this.engine.resume();
          this.engine.sampler.trigger(name);
          const pad = document.querySelector(`.sample-pad[data-sample="${name}"]`);
          if (pad) {
            pad.classList.add('flash');
            setTimeout(() => pad.classList.remove('flash'), 160);
          }
        }
      }
    };

    const triggerDeckAction = (deckId, sub, e, isUp) => {
      const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
      const other = deckId === 'A' ? this.engine.deckB : this.engine.deckA;
      const jog = deckId === 'A' ? this.jogA : this.jogB;
      const p = deckId.toLowerCase();

      if (isUp) {
        if (sub === 'cue') {
          document.getElementById(`${p}-cue`).classList.remove('active');
          deck.cueUp();
        } else if (sub === 'bend.minus') {
          deck.setNudge(0);
          document.getElementById(`${p}-nudge-minus`).classList.remove('active');
        } else if (sub === 'bend.plus') {
          deck.setNudge(0);
          document.getElementById(`${p}-nudge-plus`).classList.remove('active');
        } else if (sub === 'rev') {
          deck.setReverseHold(false);
          document.getElementById(`${p}-rev-btn`).classList.remove('active');
        }
        return;
      }

      // Key down actions
      if (sub === 'play') {
        this.engine.resume();
        deck.togglePlay();
      } else if (sub === 'cue') {
        this.engine.resume();
        document.getElementById(`${p}-cue`).classList.add('active');
        deck.cueDown();
      } else if (sub === 'sync') {
        if (this.blindMode) return;
        deck.syncTo(other, true);
        this._syncPitchUI(deckId);
        this.engine.syncFxTempo();
      } else if (sub === 'bend.minus') {
        deck.setNudge(-0.045);
        document.getElementById(`${p}-nudge-minus`).classList.add('active');
      } else if (sub === 'bend.plus') {
        deck.setNudge(0.045);
        document.getElementById(`${p}-nudge-plus`).classList.add('active');
      } else if (sub === 'pitch.minus') {
        deck.setPitchPercent(deck.pitchPercent - 0.25);
        this._syncPitchUI(deckId);
        this.engine.syncFxTempo();
      } else if (sub === 'pitch.plus') {
        deck.setPitchPercent(deck.pitchPercent + 0.25);
        this._syncPitchUI(deckId);
        this.engine.syncFxTempo();
      } else if (sub === 'pitch.reset') {
        deck.setPitchPercent(0);
        this._syncPitchUI(deckId);
        this.engine.syncFxTempo();
      } else if (sub === 'rev') {
        deck.setReverseHold(true);
        document.getElementById(`${p}-rev-btn`).classList.add('active');
      } else if (sub === 'vinyl') {
        const next = !jog.vinylMode;
        jog.setVinylMode(next);
        document.getElementById(`${p}-vinyl-btn`).classList.toggle('active', next);
      } else if (sub === 'brake') {
        deck.vinylBrake = !deck.vinylBrake;
        document.getElementById(`${p}-brake-btn`).classList.toggle('active', deck.vinylBrake);
      } else if (sub === 'quantize') {
        deck.setQuantize(!deck.quantize);
        document.getElementById(`${p}-quant-btn`).classList.toggle('active', deck.quantize);
      } else if (sub === 'slip') {
        deck.setSlipMode(!deck.slipMode);
        document.getElementById(`${p}-slip-btn`).classList.toggle('active', deck.slipMode);
      } else if (sub.startsWith('jump.')) {
        const beats = parseFloat(sub.slice(5));
        if (!Number.isNaN(beats)) deck.beatJump(beats);
      } else if (sub.startsWith('stem.')) {
        const stemName = sub.slice(5);
        if (e.shiftKey) deck.soloStem(stemName);
        else deck.toggleStem(stemName);
        this._updateStemsUI(deckId);
      } else if (sub === 'tap') {
        const bpm = deck.tapBpm();
        if (bpm) {
          this.engine.syncFxTempo();
          this._saveDeckStateToCueStore(deckId);
        }
      } else if (sub.startsWith('loop.')) {
        const lcmd = sub.slice(5);
        if (lcmd === 'in') deck.setLoopIn();
        else if (lcmd === 'out') deck.setLoopOut();
        else if (lcmd === 'exit') deck.toggleReloop();
        else if (lcmd === 'half') deck.halveLoop();
        else if (lcmd === 'double') deck.doubleLoop();
        else {
          const beats = parseFloat(lcmd);
          if (!Number.isNaN(beats)) deck.setAutoLoop(beats);
        }
        this._updateLoopButtonsUI(deckId);
      } else if (sub.startsWith('hotcue.')) {
        const idx = parseInt(sub.slice(7), 10);
        if (deck.pitchPlayMode) {
          deck.triggerPitchPlay(PITCH_PLAY_SEMITONES[idx] ?? 0);
        } else {
          if (e.shiftKey) deck.clearHotCue(idx);
          else deck.triggerHotCue(idx);
          this._updateHotCuePadsUI(deckId);
        }
      } else if (sub.startsWith('kill.')) {
        const band = sub.slice(5);
        const next = !deck.eqKills[band];
        deck.setEqKill(band, next);
        const btn = document.querySelector(`.kill-btn[data-deck="${deckId}"][data-band="${band}"]`);
        if (btn) btn.classList.toggle('active', next);
      } else if (sub === 'pfl') {
        const next = !deck.pflActive;
        this.engine.setDeckPfl(deckId, next);
        document.getElementById(`${p}-pfl`).classList.toggle('active', next);
      } else if (sub === 'fader.up' || sub === 'fader.down') {
        const slider = document.getElementById(`${p}-fader`);
        const delta = sub === 'fader.up' ? 0.06 : -0.06;
        const next = Math.max(0, Math.min(1, parseFloat(slider.value) + delta));
        slider.value = next.toFixed(2);
        deck.setChannelFader(next);
      }
    };

    this.keyManager = new KeyBindingManager(
      {
        onDown: (actionId, e) => this._triggerConsoleAction(actionId, e, false),
        onUp: (actionId, e) => this._triggerConsoleAction(actionId, e, true),
      },
      (msg) => this.showToast(msg)
    );
  }

  // ==================== USB-MIDI CONTROLLER SUPPORT ====================

  _bindMidi() {
    this._midiJogTouched = { A: false, B: false };
    this._midiJogTimers = { A: null, B: null };

    const centerDetent = (v, eps = 0.025) => (Math.abs(v) < eps ? 0 : v);

    this.midiManager = new MidiManager(
      {
        onButton: (actionId, pressed) => {
          this.engine.resume();

          // Special handling for Jog Wheel platter touch (Vinyl Scratch)
          if (actionId === 'deckA.jog.touch' || actionId === 'deckB.jog.touch') {
            const deckId = actionId.startsWith('deckA') ? 'A' : 'B';
            const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
            const jog = deckId === 'A' ? this.jogA : this.jogB;
            if (pressed && jog.vinylMode && deck.buffer) {
              this._midiJogTouched[deckId] = true;
              deck.startScratch();
            } else if (!pressed && this._midiJogTouched[deckId]) {
              this._midiJogTouched[deckId] = false;
              clearTimeout(this._midiJogTimers[deckId]);
              deck.endScratch();
            }
            return;
          }

          this._triggerConsoleAction(actionId, { shiftKey: false }, !pressed);
        },

        onCC: (actionId, norm01) => {
          this.engine.resume();
          const n = Math.max(0, Math.min(1, norm01));

          if (actionId.startsWith('deckA.') || actionId.startsWith('deckB.')) {
            const deckId = actionId.startsWith('deckA.') ? 'A' : 'B';
            const p = deckId.toLowerCase();
            const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
            const sub = actionId.slice(6);

            if (sub === 'fader') {
              const slider = document.getElementById(`${p}-fader`);
              if (slider) slider.value = n.toFixed(3);
              deck.setChannelFader(n);
            } else if (sub === 'pitch') {
              const pct = centerDetent((n * 2 - 1) * deck.pitchRange, 0.08);
              deck.setPitchPercent(pct);
              this._syncPitchUI(deckId);
              this.engine.syncFxTempo();
            } else if (sub === 'trim') {
              this.knobs[`${p}-trim`]?.setValue(n, true);
            } else if (sub === 'eq.high') {
              this.knobs[`${p}-high`]?.setValue(centerDetent(n * 2 - 1, 0.03), true);
            } else if (sub === 'eq.mid') {
              this.knobs[`${p}-mid`]?.setValue(centerDetent(n * 2 - 1, 0.03), true);
            } else if (sub === 'eq.low') {
              this.knobs[`${p}-low`]?.setValue(centerDetent(n * 2 - 1, 0.03), true);
            } else if (sub === 'filter') {
              this.knobs[`${p}-filter`]?.setValue(centerDetent(n * 2 - 1, 0.035), true);
            }
            return;
          }

          if (actionId === 'mixer.crossfader') {
            const v = centerDetent(n * 2 - 1, 0.02);
            const xf = document.getElementById('crossfader');
            if (xf) xf.value = v.toFixed(3);
            this.engine.setCrossfader(v);
          } else if (actionId === 'mixer.master') {
            this.knobs.master?.setValue(n, true);
          } else if (actionId === 'mixer.cueMix') {
            this.knobs.cueMix?.setValue(n, true);
          } else if (actionId === 'mixer.cueVol') {
            this.knobs.cueVol?.setValue(n, true);
          } else if (actionId === 'mixer.fx.level') {
            this.knobs.fxLevel?.setValue(n, true);
          }
        },

        onJog: (actionId, delta) => {
          const deckId = actionId.startsWith('deckA') ? 'A' : 'B';
          const deck = deckId === 'A' ? this.engine.deckA : this.engine.deckB;
          const jog = deckId === 'A' ? this.jogA : this.jogB;
          if (!deck.buffer) return;

          if (this._midiJogTouched[deckId] && jog.vinylMode) {
            const rate = Math.max(-4, Math.min(4, delta * 0.35));
            deck.updateScratch(rate);
            jog.angle += delta * 0.045;
            jog._lastDrawSig = '';
            clearTimeout(this._midiJogTimers[deckId]);
            this._midiJogTimers[deckId] = setTimeout(() => {
              if (this._midiJogTouched[deckId]) deck.updateScratch(0);
            }, 60);
          } else {
            const nudge = Math.max(-0.08, Math.min(0.08, delta * 0.012));
            deck.setNudge(nudge);
            clearTimeout(this._midiJogTimers[deckId]);
            this._midiJogTimers[deckId] = setTimeout(() => {
              deck.setNudge(0);
            }, 85);
          }
        },
      },
      (msg) => this.showToast(msg)
    );
  }

  _syncMidiLeds(nowMs) {
    if (!this.midiManager || !this.midiManager.ledFeedback || this.midiManager.connectedOutputs.length === 0) return;
    if (nowMs - this._lastMidiLedMs < 50) return; // Max 20 Hz LED refresh (smooth & low overhead)
    this._lastMidiLedMs = nowMs;

    const dA = this.engine.deckA;
    const dB = this.engine.deckB;
    const synced = !this.blindMode && dB.buffer && dA.buffer && Math.abs(dA.getEffectiveBpm() - dB.getEffectiveBpm()) < 0.15;

    const leds = this._midiLedBuf;
    leds['deckA.play'] = dA.isPlaying && !dA.cuePreviewing;
    leds['deckA.cue'] = dA.cuePreviewing || Boolean(dA.buffer && !dA.isPlaying);
    leds['deckA.sync'] = synced;
    leds['deckA.pfl'] = dA.pflActive;
    leds['deckA.loop.4'] = dA.loopActive && Math.abs(dA.loopBeats - 4) < 0.01;
    leds['deckA.loop.exit'] = dA.loopActive;
    leds['deckA.slip'] = dA.slipMode;
    leds['deckA.quantize'] = dA.quantize;
    leds['deckA.kill.low'] = dA.eqKills.low;
    leds['deckA.stem.vocals'] = dA.stemEnabled.vocals;
    leds['deckA.stem.drums'] = dA.stemEnabled.drums;
    leds['deckA.stem.bass'] = dA.stemEnabled.bass;
    leds['deckA.stem.other'] = dA.stemEnabled.other;

    leds['deckB.play'] = dB.isPlaying && !dB.cuePreviewing;
    leds['deckB.cue'] = dB.cuePreviewing || Boolean(dB.buffer && !dB.isPlaying);
    leds['deckB.sync'] = synced;
    leds['deckB.pfl'] = dB.pflActive;
    leds['deckB.loop.4'] = dB.loopActive && Math.abs(dB.loopBeats - 4) < 0.01;
    leds['deckB.loop.exit'] = dB.loopActive;
    leds['deckB.slip'] = dB.slipMode;
    leds['deckB.quantize'] = dB.quantize;
    leds['deckB.kill.low'] = dB.eqKills.low;
    leds['deckB.stem.vocals'] = dB.stemEnabled.vocals;
    leds['deckB.stem.drums'] = dB.stemEnabled.drums;
    leds['deckB.stem.bass'] = dB.stemEnabled.bass;
    leds['deckB.stem.other'] = dB.stemEnabled.other;

    leds['mixer.fx.toggle'] = this.engine.fxState.enabled;

    for (let i = 0; i < 8; i++) {
      leds[`deckA.hotcue.${i}`] = Boolean(dA.hotCues[i]);
      leds[`deckB.hotcue.${i}`] = Boolean(dB.hotCues[i]);
    }
    this.midiManager.syncLeds(leds);
  }

  // ==================== 60 FPS RENDER LOOP ====================

  _formatTimeDeci(sec) {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const rem = s - m * 60;
    const whole = Math.floor(rem);
    const deci = Math.floor((rem - whole) * 10);
    return `${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${deci}`;
  }

  _formatMinSec(sec) {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const whole = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}`;
  }

  _updateDeckReadouts(deckId, deck, otherDeck) {
    const d = this._dom[deckId];
    const isActuallyPlaying = deck.isPlaying && !deck.cuePreviewing;
    this._toggleClass(d.playBtn, 'playing', isActuallyPlaying);
    this._setText(d.playIcon, isActuallyPlaying ? '❚❚' : '▶');

    if (!deck.buffer) return;

    const cur = deck.getCurrentTime();
    const rem = Math.max(0, deck.duration - cur);

    this._setText(d.time, this._formatTimeDeci(cur));
    this._setText(d.remain, `-${this._formatMinSec(rem)}`);

    const { bar, beat } = deck.getBarBeat();
    this._setText(d.barbeat, this.blindMode ? '--.-' : `${bar}.${beat}`);
    this._setText(d.bpm, this.blindMode ? '---.-' : deck.getEffectiveBpm().toFixed(1));

    const sign = deck.pitchPercent >= 0 ? '+' : '';
    this._setText(d.pitchVal, `${sign}${deck.pitchPercent.toFixed(2)}%`);

    const isSynced = !this.blindMode && otherDeck.buffer && Math.abs(deck.getEffectiveBpm() - otherDeck.getEffectiveBpm()) < 0.15;
    this._toggleClass(d.syncBtn, 'synced', isSynced);
  }

  _updatePhaseMeter() {
    const ind = this._dom.phaseInd;
    const status = this._dom.phaseStatus;
    const dA = this.engine.deckA;
    const dB = this.engine.deckB;

    let left = '50%';
    let bg = '#64748b';
    let txt = 'EN ATTENTE';
    let txtColor = '#94a3b8';

    if (this.blindMode) {
      txt = 'MASQUÉ';
      txtColor = '#64748b';
    } else if (dA.isPlaying && dB.isPlaying && dA.baseBpm && dB.baseBpm) {
      let diff = dB.getBeatPhase() - dA.getBeatPhase();
      if (diff > 0.5) diff -= 1;
      if (diff < -0.5) diff += 1;

      left = `${(50 + diff * 80).toFixed(1)}%`;
      const absDiff = Math.abs(diff);
      if (absDiff < 0.06) {
        bg = '#00e676';
        txt = 'CALÉ ✓';
        txtColor = '#00e676';
      } else if (absDiff < 0.18) {
        bg = '#ffab00';
        txt = diff > 0 ? 'B AVANCE' : 'B RETARD';
        txtColor = '#ffab00';
      } else {
        bg = '#ff3b5c';
        txt = 'DÉCALÉ';
        txtColor = '#ff3b5c';
      }
    }

    if (ind._lastLeft !== left) { ind.style.left = left; ind._lastLeft = left; }
    if (ind._lastBg !== bg) { ind.style.background = bg; ind._lastBg = bg; }
    this._setText(status, txt);
    if (status._lastColor !== txtColor) { status.style.color = txtColor; status._lastColor = txtColor; }
  }

  _updateMiniDeckReadout(deckId, deck) {
    const dom = this._dom[deckId];
    if (!dom) return;
    const playing = deck.isPlaying && !deck.cuePreviewing;
    this._toggleClass(dom.playBtn, 'playing', playing);
    this._setText(dom.playBtn, playing ? '❚❚' : '▶');
    if (!deck.buffer) return;
    const cur = deck.getCurrentTime();
    this._setText(dom.time, this._formatMinSec(cur));
    this._setText(dom.bpm, this.blindMode ? '---.-' : deck.getEffectiveBpm().toFixed(1));
    if (dom.progressFill && deck.duration > 0) {
      const pct = `${Math.min(100, Math.max(0, (cur / deck.duration) * 100)).toFixed(1)}%`;
      if (dom.progressFill._lastPct !== pct) {
        dom.progressFill.style.width = pct;
        dom.progressFill._lastPct = pct;
      }
    }
  }

  _startLoop() {
    const tick = () => {
      try {
        const nowMs = performance.now();
        const dtSec = Math.min(0.2, Math.max(0, (nowMs - this._lastFrameMs) / 1000));
        this._lastFrameMs = nowMs;

        // Skip heavy Canvas & DOM repaints when tab is hidden in background (audio stays 100% live!)
        if (!document.hidden) {
          this.waveforms.draw(this.blindMode);
          this.jogA.draw(this.blindMode);
          this.jogB.draw(this.blindMode);

          this.vuA.update(this.engine.deckA.getMeterLevel());
          this.vuB.update(this.engine.deckB.getMeterLevel());
          const mLevels = this.engine.getMasterMeterLevels();
          this.vuMasterL.update(mLevels.left);
          this.vuMasterR.update(mLevels.right);

          this._updateDeckReadouts('A', this.engine.deckA, this.engine.deckB);
          this._updateDeckReadouts('B', this.engine.deckB, this.engine.deckA);
          if (this.features?.isEnabled('fourDecks')) {
            this._updateMiniDeckReadout('C', this.engine.deckC);
            this._updateMiniDeckReadout('D', this.engine.deckD);
          }
          this._updatePhaseMeter();
          this.mixGuide?.tick(nowMs);
          if (this.currentDeckModel === 'numark_partymix2') {
            this._tickPartyMixLights(nowMs, false);
          }

          if (this.engine.isRecording) {
            const elapsedSec = (nowMs - this.recStartTime) / 1000;
            this._setText(this._dom.recLabel, this._formatMinSec(elapsedSec));
          }
        }

        // Mic Auto-Talkover ducking (runs even when tab is unfocused)
        const micLvl = this.engine.tickTalkover(nowMs);
        this._toggleClass(this._dom.micLed, 'ducking', Boolean(this.engine._talkoverDucked || micLvl > 0.15));

        // Harmonic Reference Key (only call library update when active key string actually changes)
        const dA = this.engine.deckA;
        const dB = this.engine.deckB;
        let refKey = null;
        if (dA.isPlaying && !dB.isPlaying) refKey = dA.trackMeta?.key || null;
        else if (dB.isPlaying && !dA.isPlaying) refKey = dB.trackMeta?.key || null;
        else if (dA.isPlaying && dB.isPlaying) refKey = (this.engine.crossfader <= 0 ? dA.trackMeta?.key : dB.trackMeta?.key) || null;
        else refKey = dA.trackMeta?.key || dB.trackMeta?.key || null;

        if (refKey !== this._lastRefKey) {
          this._lastRefKey = refKey;
          this.library.setHarmonicReferenceKey(refKey);
        }

        // Setlist History, Auto-Mix, Mix Coach, Party Visualizer & Hardware MIDI LEDs
        this._tickSetlist(dtSec);
        this._tickAutoMix();
        this.mixCoach?.tick(nowMs);
        this._tickPartyVisualizer(nowMs);
        this._syncMidiLeds(nowMs);
      } catch (err) {
        const nowErr = performance.now();
        if (nowErr - this._lastLoopErrMs > 5000) {
          this._lastLoopErrMs = nowErr;
          console.error('[MixDeck loop guard]', err);
        }
      }

      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _tickPartyMixLights(nowMs, force = false) {
    if (!this._partyDomes || !this._partyLightBar) return;
    if (!force && nowMs - this._lastPartyLightMs < 55) return;
    this._lastPartyLightMs = nowMs;

    const mode = this._partyLightsMode || 'beat';
    if (mode === 'off') {
      for (const d of this._partyDomes) {
        if (!d) continue;
        d.style.setProperty('--dome-color', '#1e222c');
        d.style.setProperty('--dome-glow', '0');
      }
      this._partyLightBar.style.setProperty('--pm-ambient-op', '0');
      return;
    }

    const palette = ['#ff1744', '#00e676', '#00b0ff', '#ffea00', '#d500f9', '#ff6d00'];
    const playing = this.engine.deckA.isPlaying || this.engine.deckB.isPlaying;
    const spec = playing ? this.engine.getSpectrumBands() : { low: 0.25, mid: 0.22, high: 0.2, peak: 0.25 };

    if (mode === 'solid') {
      const fixedCols = ['#ff1744', '#00e676', '#00b0ff'];
      this._partyDomes.forEach((d, i) => {
        if (!d) return;
        d.style.setProperty('--dome-color', fixedCols[i]);
        d.style.setProperty('--dome-glow', '0.78');
      });
      this._partyLightBar.style.setProperty('--pm-ambient', 'rgba(0, 230, 118, 0.22)');
      this._partyLightBar.style.setProperty('--pm-ambient-op', '0.65');
      return;
    }

    // Beat-synced or Party-chase color stepping
    const activeDeck = this.engine.deckA.isPlaying ? this.engine.deckA : (this.engine.deckB.isPlaying ? this.engine.deckB : null);
    const beatIdx = activeDeck && activeDeck.baseBpm
      ? Math.floor((activeDeck.getCurrentTime() * activeDeck.getEffectiveBpm()) / 60)
      : Math.floor(nowMs / 480);

    const step = mode === 'party' ? Math.floor(nowMs / 260) : beatIdx;
    const bands = [spec.low, spec.mid, spec.high];

    this._partyDomes.forEach((d, i) => {
      if (!d) return;
      const col = palette[(step + i * 2) % palette.length];
      const energy = playing ? Math.min(1, 0.28 + bands[i] * 0.95) : (0.35 + 0.2 * Math.sin(nowMs / 500 + i * 2));
      d.style.setProperty('--dome-color', col);
      d.style.setProperty('--dome-glow', energy.toFixed(2));
    });

    const leadCol = palette[step % palette.length];
    this._partyLightBar.style.setProperty('--pm-ambient', `${leadCol}38`);
    this._partyLightBar.style.setProperty('--pm-ambient-op', (playing ? 0.45 + spec.peak * 0.55 : 0.35).toFixed(2));
  }

  _tickPartyVisualizer(nowMs) {
    if (!this._vizActive || !this._vizChannel) return;
    if (this._vizWin && this._vizWin.closed) {
      this._vizActive = false;
      this._vizWin = null;
      return;
    }
    if (nowMs - this._lastVizMs < 33) return; // ~30fps smooth telemetry
    this._lastVizMs = nowMs;

    const spec = this.engine.getSpectrumBands();
    const dA = this.engine.deckA;
    const dB = this.engine.deckB;
    let active = null;
    if (dA.isPlaying && !dB.isPlaying) active = dA;
    else if (dB.isPlaying && !dA.isPlaying) active = dB;
    else if (dA.isPlaying && dB.isPlaying) active = this.engine.crossfader <= 0 ? dA : dB;

    try {
      this._vizChannel.postMessage({
        low: spec.low,
        mid: spec.mid,
        high: spec.high,
        peak: spec.peak,
        playing: Boolean(active),
        bpm: active ? active.getEffectiveBpm() : 124,
        phase: active ? active.getBeatPhase() : 0,
        title: active?.trackMeta?.title || '',
        artist: active?.trackMeta?.artist || '',
      });
    } catch (_) {}
  }
}

window.addEventListener('unhandledrejection', (e) => {
  console.warn('[MixDeck promise]', e.reason);
});

window.addEventListener('DOMContentLoaded', () => {
  window.mixDeck = new MixDeckApp();
});

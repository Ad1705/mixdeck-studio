/**
 * DemoSynthesizer — Synthèse DSP PCM directe haute vitesse (<150ms par piste stéréo 44.1kHz)
 * Génère 12 morceaux variés de qualité club (Deep House, Techno, Nu-Disco, Melodic House,
 * Tech House, Afro House, Hip-Hop, Trap, Dance Pop, UK Garage, Hard Trance, Drum & Bass —
 * 40 mesures structurées en phrases de 8 mesures) sans dépendre d'aucun fichier externe.
 */

const NOTE_FREQ = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

export const DEMO_TRACKS = [
  {
    id: 'demo-midnight-pulse',
    title: 'Midnight Pulse',
    artist: 'MixDeck Studio',
    genre: 'Deep House',
    bpm: 124,
    key: 'Am',
    bars: 40,
    color: '#00e5ff',
    style: 'deep_house',
    rootMidi: 45, // A2
    chords: [
      [57, 60, 64, 67], // Am7
      [53, 57, 60, 64], // Fmaj7
      [55, 59, 62, 67], // G6
      [52, 55, 59, 64], // Em7
    ],
    bassPattern: [0, -1, 0, -1, -1, 0, 3, -1, 5, -1, 5, -1, 3, -1, 2, -1],
    arpNotes: [69, 72, 76, 79, 76, 72, 67, 72],
  },
  {
    id: 'demo-neon-warehouse',
    title: 'Neon Warehouse',
    artist: 'MixDeck Studio',
    genre: 'Peak Techno',
    bpm: 128,
    key: 'Fm',
    bars: 40,
    color: '#ff5252',
    style: 'techno',
    rootMidi: 41, // F2
    chords: [
      [53, 56, 60, 65], // Fm
      [53, 56, 60, 63], // Fm7
      [51, 55, 58, 63], // Eb
      [49, 53, 56, 60], // Db
    ],
    bassPattern: [0, 0, -1, 0, -1, 0, 0, -1, 0, -1, 3, -1, 0, 0, 7, -1],
    arpNotes: [65, 68, 72, 65, 70, 68, 65, 63],
  },
  {
    id: 'demo-solar-groove',
    title: 'Solar Groove',
    artist: 'MixDeck Studio',
    genre: 'Nu-Disco',
    bpm: 122,
    key: 'Dm',
    bars: 40,
    color: '#ffab40',
    style: 'disco',
    rootMidi: 38, // D2
    chords: [
      [62, 65, 69, 72], // Dm7
      [55, 59, 62, 65], // G7
      [60, 64, 67, 71], // Cmaj7
      [57, 60, 64, 67], // Am7
    ],
    bassPattern: [0, -1, 12, 0, -1, 10, -1, 7, 5, -1, 12, -1, 7, -1, 10, 12],
    arpNotes: [74, 77, 81, 77, 72, 76, 79, 76],
  },
  {
    id: 'demo-velvet-horizon',
    title: 'Velvet Horizon',
    artist: 'MixDeck Studio',
    genre: 'Melodic House',
    bpm: 124,
    key: 'Cm',
    bars: 40,
    color: '#b388ff',
    style: 'melodic',
    rootMidi: 36, // C2
    chords: [
      [60, 63, 67, 70], // Cm7
      [56, 60, 63, 67], // Abmaj7
      [58, 62, 65, 70], // Bb6
      [55, 58, 62, 67], // Gm7
    ],
    bassPattern: [0, -1, -1, 0, -1, -1, 0, -1, 7, -1, -1, 5, -1, 3, -1, 2],
    arpNotes: [72, 75, 79, 82, 79, 75, 74, 79],
  },
  {
    id: 'demo-bassline-rush',
    title: 'Bassline Rush',
    artist: 'MixDeck Studio',
    genre: 'Tech House',
    bpm: 126,
    key: 'Gm',
    bars: 40,
    color: '#69f0ae',
    style: 'tech_house',
    rootMidi: 43, // G2
    chords: [
      [55, 58, 62, 65], // Gm7
      [55, 58, 62, 67], // Gm
      [53, 57, 60, 65], // F
      [51, 55, 58, 62], // Ebmaj7
    ],
    bassPattern: [0, -1, 0, 3, -1, 0, -1, 5, 0, -1, 7, -1, 3, -1, 0, -1],
    arpNotes: [67, 70, 74, 70, 77, 74, 70, 67],
  },
  {
    id: 'demo-afro-sunset',
    title: 'Afro Sunset',
    artist: 'MixDeck Studio',
    genre: 'Afro House',
    bpm: 118,
    key: 'Em',
    bars: 40,
    color: '#ffd740',
    style: 'afro',
    rootMidi: 40, // E2
    chords: [
      [52, 55, 59, 62], // Em7
      [57, 60, 64, 67], // Am7
      [59, 62, 66, 69], // Bm7
      [52, 55, 59, 64], // Em
    ],
    bassPattern: [0, -1, -1, 0, -1, 0, -1, -1, 5, -1, -1, 3, -1, -1, 2, -1],
    arpNotes: [64, 67, 71, 74, 76, 74, 71, 67],
  },
  {
    id: 'demo-urban-bounce',
    title: 'Urban Bounce',
    artist: 'MixDeck Studio',
    genre: 'Hip-Hop',
    bpm: 96,
    key: 'Am',
    bars: 40,
    color: '#ff9e40',
    style: 'hiphop',
    rootMidi: 45, // A2 (8A)
    chords: [
      [57, 60, 64, 67], // Am7
      [55, 59, 62, 67], // G6
      [53, 57, 60, 64], // Fmaj7
      [52, 55, 59, 64], // Em7
    ],
    bassPattern: [0, -1, -1, -1, -1, -1, -1, 0, -1, -1, 3, -1, 5, -1, -1, -1],
    arpNotes: [69, 72, 76, 72, 67, 71, 74, 71],
  },
  {
    id: 'demo-trap-ignite',
    title: 'Trap Ignite',
    artist: 'MixDeck Studio',
    genre: 'Trap / Club',
    bpm: 140,
    key: 'Dm',
    bars: 40,
    color: '#ff4081',
    style: 'trap',
    rootMidi: 38, // D2 (7A)
    chords: [
      [62, 65, 69, 72], // Dm7
      [58, 62, 65, 69], // Bbmaj7
      [57, 60, 64, 69], // Am
      [60, 64, 67, 72], // C
    ],
    bassPattern: [0, -1, -1, -1, -1, -1, 0, -1, -1, -1, 3, -1, -1, 5, -1, -1],
    arpNotes: [74, 77, 81, 77, 74, 72, 74, 69],
  },
  {
    id: 'demo-starlight-pop',
    title: 'Starlight Pop',
    artist: 'MixDeck Studio',
    genre: 'Dance Pop',
    bpm: 120,
    key: 'C',
    bars: 40,
    color: '#38bdf8',
    style: 'pop',
    rootMidi: 48, // C3 (8B — relative majeure de Midnight Pulse 8A !)
    chords: [
      [60, 64, 67, 72], // C
      [55, 59, 62, 67], // G
      [57, 60, 64, 69], // Am
      [53, 57, 60, 65], // F
    ],
    bassPattern: [0, -1, 0, -1, 7, -1, 7, -1, 9, -1, 9, -1, 5, -1, 7, -1],
    arpNotes: [72, 76, 79, 84, 79, 76, 74, 79],
  },
  {
    id: 'demo-uk-garage',
    title: '2-Step Midnight',
    artist: 'MixDeck Studio',
    genre: 'UK Garage',
    bpm: 132,
    key: 'Gm',
    bars: 40,
    color: '#a78bfa',
    style: 'garage',
    rootMidi: 43, // G2 (6A — compatible Bassline Rush !)
    chords: [
      [55, 58, 62, 65], // Gm7
      [60, 63, 67, 70], // Cm7
      [53, 57, 60, 65], // F6
      [58, 62, 65, 69], // Bbmaj7
    ],
    bassPattern: [0, -1, -1, 3, -1, -1, 5, -1, -1, -1, 7, -1, 3, -1, 0, -1],
    arpNotes: [67, 70, 74, 77, 74, 70, 65, 70],
  },
  {
    id: 'demo-hyper-trance',
    title: 'Hyper Trance',
    artist: 'MixDeck Studio',
    genre: 'Hard Trance',
    bpm: 138,
    key: 'Em',
    bars: 40,
    color: '#f43f5e',
    style: 'trance',
    rootMidi: 40, // E2 (9A — compatible Afro Sunset & Midnight Pulse !)
    chords: [
      [64, 67, 71, 76], // Em
      [60, 64, 67, 72], // C
      [62, 66, 69, 74], // D
      [59, 62, 66, 71], // Bm
    ],
    bassPattern: [-1, 0, 0, 12, -1, 0, 0, 12, -1, 0, 0, 12, -1, 0, 7, 12],
    arpNotes: [76, 79, 83, 88, 83, 79, 78, 83],
  },
  {
    id: 'demo-liquid-rush',
    title: 'Liquid Rush',
    artist: 'MixDeck Studio',
    genre: 'Drum & Bass',
    bpm: 172,
    key: 'Cm',
    bars: 40,
    color: '#2dd4bf',
    style: 'dnb',
    rootMidi: 36, // C2 (5A — compatible Velvet Horizon !)
    chords: [
      [60, 63, 67, 70], // Cm7
      [56, 60, 63, 67], // Abmaj7
      [58, 62, 65, 70], // Bb6
      [55, 58, 62, 67], // Gm7
    ],
    bassPattern: [0, -1, -1, -1, -1, -1, 3, -1, -1, -1, 7, -1, -1, -1, 5, -1],
    arpNotes: [72, 75, 79, 84, 79, 75, 74, 79],
  },
];

const bufferCache = new Map();

export class DemoSynthesizer {
  /**
   * Génère (ou renvoie depuis le cache) l'AudioBuffer stéréo d'une piste démo en ~100ms.
   * @param {string} trackId
   * @param {AudioContext} [audioCtx]
   */
  static async renderTrack(trackId, audioCtx) {
    if (bufferCache.has(trackId)) {
      return bufferCache.get(trackId);
    }

    const spec = DEMO_TRACKS.find((t) => t.id === trackId);
    if (!spec) throw new Error(`Piste démo inconnue : ${trackId}`);

    const sr = 44100;
    const beatSec = 60 / spec.bpm;
    const stepSec = beatSec / 4; // 16th note
    const totalBeats = spec.bars * 4;
    const totalDuration = totalBeats * beatSec + 0.8;
    const totalSamples = Math.ceil(totalDuration * sr);

    const outL = new Float32Array(totalSamples);
    const outR = new Float32Array(totalSamples);
    const sendL = new Float32Array(totalSamples);
    const sendR = new Float32Array(totalSamples);

    // Pre-synthesize reusable drum one-shots (super fast!)
    const kickMono = DemoSynthesizer._makeKick(sr, spec.style);
    const clapMono = DemoSynthesizer._makeClap(sr, spec.style);
    const closedHat = DemoSynthesizer._makeHat(sr, false);
    const openHat = DemoSynthesizer._makeHat(sr, true);
    const crashCymbal = DemoSynthesizer._makeCrash(sr);
    const shakerPerc = DemoSynthesizer._makeShaker(sr);

    // Render all 40 bars
    for (let bar = 0; bar < spec.bars; bar++) {
      const isIntro = bar < 8;
      const isGroove = bar >= 8 && bar < 16;
      const isBreak = bar >= 16 && bar < 20;
      const isBuildup = bar >= 20 && bar < 24;
      const isDrop = bar >= 24 && bar < 32;
      const isOutro = bar >= 32;

      const barStart = bar * 4 * beatSec;
      const chord = spec.chords[bar % spec.chords.length];

      // 1. KICK (genre-authentic patterns: 4-on-the-floor, Boom-Bap, Trap 808, UK Garage 2-Step, DnB)
      if (!isBreak && !(isBuildup && bar === 23)) {
        const vol = isOutro && bar >= 38 ? 0.72 : 0.92;
        if (spec.style === 'hiphop') {
          for (const s of [0, 7, 10]) {
            DemoSynthesizer._mixMono(outL, outR, kickMono, Math.floor((barStart + s * stepSec) * sr), vol, 0);
          }
        } else if (spec.style === 'trap') {
          for (const s of [0, 6, 10]) {
            DemoSynthesizer._mixMono(outL, outR, kickMono, Math.floor((barStart + s * stepSec) * sr), vol * 0.96, 0);
          }
        } else if (spec.style === 'garage' || spec.style === 'dnb') {
          for (const s of [0, 10]) {
            DemoSynthesizer._mixMono(outL, outR, kickMono, Math.floor((barStart + s * stepSec) * sr), vol * 0.94, 0);
          }
        } else {
          for (let b = 0; b < 4; b++) {
            DemoSynthesizer._mixMono(outL, outR, kickMono, Math.floor((barStart + b * beatSec) * sr), vol, 0);
          }
        }
      }

      // 2. CLAP / SNARE (beats 2 & 4, or halftime beat 3 for Trap)
      if (!isBreak && !(isIntro && bar < 4)) {
        const snareBeats = spec.style === 'trap' ? [2] : [1, 3];
        const snareVol = spec.style === 'dnb' || spec.style === 'hiphop' ? 0.72 : 0.56;
        for (const b of snareBeats) {
          DemoSynthesizer._mixMono(outL, outR, clapMono, Math.floor((barStart + b * beatSec) * sr), snareVol, 0.05);
        }
      }

      // 3. BUILD-UP SNARE ROLL + RISER (bars 20..23)
      if (isBuildup) {
        const subDiv = bar === 20 ? 1 : bar === 21 ? 2 : bar === 22 ? 4 : 8;
        const count = 4 * subDiv;
        for (let i = 0; i < count; i++) {
          const t = barStart + (i / subDiv) * beatSec;
          const intensity = 0.2 + 0.52 * ((bar - 20 + i / count) / 4);
          DemoSynthesizer._mixMono(outL, outR, clapMono, Math.floor(t * sr), intensity, (i % 2 === 0 ? -0.15 : 0.15));
        }
        if (bar === 20) {
          DemoSynthesizer._addRiser(outL, outR, sr, Math.floor(barStart * sr), Math.floor(16 * beatSec * sr));
        }
      }

      // 4. HI-HATS & PERCUSSION
      for (let s = 0; s < 16; s++) {
        const pos = Math.floor((barStart + s * stepSec) * sr);
        if (spec.style === 'trap' && !isBreak && !(isIntro && bar < 2)) {
          DemoSynthesizer._mixMono(outL, outR, closedHat, pos, s % 2 === 0 ? 0.22 : 0.14, s % 2 ? -0.18 : 0.18);
          if (bar % 2 === 1 && s >= 12) {
            DemoSynthesizer._mixMono(outL, outR, closedHat, pos + Math.floor(stepSec * 0.5 * sr), 0.16, 0.12);
          }
        } else if (spec.style === 'dnb' && !isBreak) {
          DemoSynthesizer._mixMono(outL, outR, s % 4 === 2 ? openHat : closedHat, pos, s % 2 === 0 ? 0.24 : 0.15, (s % 2 ? -0.15 : 0.15));
        } else if (spec.style === 'garage' && !isBreak) {
          if (s === 2 || s === 6 || s === 10 || s === 14) {
            DemoSynthesizer._mixMono(outL, outR, openHat, pos, 0.28, -0.14);
          } else if (s === 3 || s === 7 || s === 11 || s === 15) {
            DemoSynthesizer._mixMono(outL, outR, shakerPerc, pos, 0.20, 0.22);
          }
        } else if (s % 4 === 2 && !isBreak) {
          const vol = isDrop ? 0.34 : isGroove ? 0.28 : 0.22;
          DemoSynthesizer._mixMono(outL, outR, openHat, pos, vol, -0.12);
        } else if (s % 2 === 1 && !isBreak && !(isIntro && bar < 2)) {
          DemoSynthesizer._mixMono(outL, outR, closedHat, pos, 0.16, 0.16);
        } else if (spec.style === 'afro' && (s === 3 || s === 6 || s === 11 || s === 14)) {
          DemoSynthesizer._mixMono(outL, outR, shakerPerc, pos, 0.18, s % 2 ? -0.25 : 0.25);
        }
      }

      // 5. BASSLINE
      if ((isIntro && bar >= 4) || isGroove || isDrop || (isOutro && bar < 36)) {
        const bassVol = isDrop ? 0.42 : isGroove ? 0.36 : 0.26;
        const durSamples = Math.floor(stepSec * 1.45 * sr);
        for (let s = 0; s < 16; s++) {
          const semitone = spec.bassPattern[s];
          if (semitone >= 0) {
            const pos = Math.floor((barStart + s * stepSec) * sr);
            const freq = NOTE_FREQ(spec.rootMidi + semitone);
            DemoSynthesizer._addBassNote(outL, outR, sr, pos, durSamples, freq, spec.style, bassVol);
          }
        }
      }

      // 6. CHORDS / PADS
      if (isGroove || isBreak || isBuildup || isDrop) {
        if (spec.style === 'disco' || spec.style === 'tech_house' || spec.style === 'pop' || spec.style === 'garage') {
          const stabDur = Math.floor(stepSec * 2.1 * sr);
          const stabSteps = spec.style === 'pop' ? [0, 4, 8, 12] : [0, 6, 10, 14];
          for (const s of stabSteps) {
            const pos = Math.floor((barStart + s * stepSec) * sr);
            DemoSynthesizer._addChord(outL, outR, sendL, sendR, sr, pos, stabDur, chord, 0.14, true);
          }
        } else {
          const padDur = Math.floor(4 * beatSec * sr);
          const padVol = isBreak ? 0.16 : isDrop ? 0.15 : 0.12;
          DemoSynthesizer._addChord(outL, outR, sendL, sendR, sr, Math.floor(barStart * sr), padDur, chord, padVol, false);
        }
      }

      // 7. LEAD ARPEGGIO (Drop + end of Groove)
      if (isDrop || (isGroove && bar >= 14)) {
        const pluckDur = Math.floor(stepSec * 1.65 * sr);
        const vol = isDrop ? 0.15 : 0.09;
        for (let s = 0; s < 16; s += 2) {
          const note = spec.arpNotes[(s / 2 + bar) % spec.arpNotes.length];
          const pos = Math.floor((barStart + s * stepSec) * sr);
          const pan = ((s / 2) % 2 === 0 ? -0.25 : 0.25);
          DemoSynthesizer._addPluck(outL, outR, sendL, sendR, sr, pos, pluckDur, NOTE_FREQ(note), vol, pan);
        }
      }

      // 8. CRASH CYMBAL on phrase drops
      if (bar === 8 || bar === 24 || bar === 32) {
        DemoSynthesizer._mixMono(outL, outR, crashCymbal, Math.floor(barStart * sr), 0.24, 0);
      }
    }

    // Apply ping-pong stereo delay on melodic send bus & mix into master with soft club limiter
    const delaySamplesL = Math.floor(beatSec * 0.75 * sr);
    const delaySamplesR = Math.floor(beatSec * 0.5 * sr);
    for (let i = 0; i < totalSamples; i++) {
      if (i >= delaySamplesL) sendL[i] += sendR[i - delaySamplesL] * 0.36;
      if (i >= delaySamplesR) sendR[i] += sendL[i - delaySamplesR] * 0.32;

      // Soft tanh saturation for warm club loudness & zero clipping
      outL[i] = Math.tanh((outL[i] + sendL[i] * 0.28) * 1.05) * 0.92;
      outR[i] = Math.tanh((outR[i] + sendR[i] * 0.28) * 1.05) * 0.92;
    }

    // Wrap into AudioBuffer
    const ctx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const audioBuf = ctx.createBuffer(2, totalSamples, sr);
    audioBuf.copyToChannel(outL, 0);
    audioBuf.copyToChannel(outR, 1);

    bufferCache.set(trackId, audioBuf);
    return audioBuf;
  }

  static _mixMono(outL, outR, src, offset, gain, pan) {
    const gL = gain * Math.min(1, 1 - pan);
    const gR = gain * Math.min(1, 1 + pan);
    const end = Math.min(outL.length, offset + src.length);
    for (let i = Math.max(0, offset); i < end; i++) {
      const s = src[i - offset];
      outL[i] += s * gL;
      outR[i] += s * gR;
    }
  }

  static _makeKick(sr, style) {
    const is808 = style === 'trap' || style === 'hiphop';
    const len = Math.floor(sr * (is808 ? 0.48 : 0.34));
    const buf = new Float32Array(len);
    const fStart = (style === 'techno' || style === 'trance') ? 175 : style === 'dnb' ? 185 : style === 'afro' ? 132 : 152;
    const fEnd = is808 ? 41 : (style === 'techno' || style === 'trance') ? 43 : 47;
    let phase = 0;

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const freq = fEnd + (fStart - fEnd) * Math.exp(-t * (is808 ? 32 : 42));
      phase += (2 * Math.PI * freq) / sr;
      const decay = is808 ? 5.2 : (style === 'techno' || style === 'trance') ? 8.5 : style === 'dnb' ? 13.5 : 10.5;
      const env = Math.exp(-t * decay);
      const click = t < 0.012 ? Math.sin(2 * Math.PI * 1200 * t) * (1 - t / 0.012) * 0.3 : 0;
      buf[i] = Math.tanh((Math.sin(phase) * env + click) * 1.45) * 0.85;
    }
    return buf;
  }

  static _makeClap(sr, style) {
    const len = Math.floor(sr * 0.18);
    const buf = new Float32Array(len);
    let lp = 0, hp = 0, prev = 0;
    const alphaLp = style === 'techno' ? 0.35 : 0.28;
    const alphaHp = 0.88;

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      hp = alphaHp * (hp + n - prev);
      prev = n;
      lp += alphaLp * (hp - lp);
      // Multi-burst clap envelope
      const burst = (t < 0.012 || (t > 0.016 && t < 0.028)) ? 1.0 : 0.85;
      const env = Math.exp(-t * 24) * burst;
      buf[i] = lp * env * 1.8;
    }
    return buf;
  }

  static _makeHat(sr, isOpen) {
    const dur = isOpen ? 0.21 : 0.045;
    const len = Math.floor(sr * dur);
    const buf = new Float32Array(len);
    let hp = 0, prev = 0;
    const decay = isOpen ? 16 : 75;

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      hp = 0.65 * (hp + n - prev);
      prev = n;
      buf[i] = hp * Math.exp(-t * decay);
    }
    return buf;
  }

  static _makeShaker(sr) {
    const len = Math.floor(sr * 0.06);
    const buf = new Float32Array(len);
    let hp = 0, prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      hp = 0.78 * (hp + n - prev);
      prev = n;
      const env = Math.sin((i / len) * Math.PI) * Math.exp(-t * 25);
      buf[i] = hp * env;
    }
    return buf;
  }

  static _makeCrash(sr) {
    const len = Math.floor(sr * 1.4);
    const buf = new Float32Array(len);
    let hp = 0, prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      hp = 0.72 * (hp + n - prev);
      prev = n;
      buf[i] = hp * Math.exp(-t * 2.8);
    }
    return buf;
  }

  static _addRiser(outL, outR, sr, offset, len) {
    const end = Math.min(outL.length, offset + len);
    let bp = 0, lp = 0;
    for (let i = offset; i < end; i++) {
      const progress = (i - offset) / len;
      const n = Math.random() * 2 - 1;
      const cutoff = 0.03 + progress * progress * 0.45;
      lp += cutoff * (n - lp);
      bp += (cutoff * 0.5) * (lp - bp);
      const val = (lp - bp) * (progress * progress) * 0.55;
      outL[i] += val;
      outR[i] += val;
    }
  }

  static _addBassNote(outL, outR, sr, offset, len, freq, style, volume) {
    const end = Math.min(outL.length, offset + len);
    const inc = freq / sr;
    const subInc = (freq * 0.5) / sr;
    let ph = 0, subPh = 0, lp = 0;
    const isSoft = style === 'deep_house' || style === 'afro';

    for (let i = offset; i < end; i++) {
      const idx = i - offset;
      const t = idx / sr;
      const prog = idx / len;
      ph = (ph + inc) % 1;
      subPh = (subPh + subInc) % 1;

      const osc = isSoft ? (4 * Math.abs(ph - 0.5) - 1) : (2 * ph - 1);
      const sub = Math.sin(subPh * Math.PI * 2);
      const raw = osc * 0.65 + sub * 0.55;

      // Decaying lowpass filter envelope
      const alpha = 0.04 + (style === 'techno' ? 0.24 : 0.16) * Math.exp(-t * 10);
      lp += alpha * (raw - lp);

      const attack = idx < 220 ? idx / 220 : 1;
      const env = attack * Math.pow(1 - prog, 1.3);
      const val = lp * env * volume;
      outL[i] += val;
      outR[i] += val;
    }
  }

  static _addChord(outL, outR, sendL, sendR, sr, offset, len, midiNotes, volume, isStab) {
    const end = Math.min(outL.length, offset + len);
    const freqs = midiNotes.map(NOTE_FREQ);
    const phasesL = new Float64Array(freqs.length);
    const phasesR = new Float64Array(freqs.length);
    let lpL = 0, lpR = 0;
    const invN = 1 / freqs.length;

    for (let i = offset; i < end; i++) {
      const idx = i - offset;
      const prog = idx / len;

      let sumL = 0, sumR = 0;
      for (let n = 0; n < freqs.length; n++) {
        phasesL[n] = (phasesL[n] + (freqs[n] * 0.997) / sr) % 1;
        phasesR[n] = (phasesR[n] + (freqs[n] * 1.003) / sr) % 1;
        sumL += 2 * phasesL[n] - 1;
        sumR += 2 * phasesR[n] - 1;
      }
      sumL *= invN;
      sumR *= invN;

      const alpha = isStab
        ? 0.05 + 0.30 * Math.exp(-prog * 5.5)
        : 0.07 + 0.12 * Math.sin(prog * Math.PI);

      lpL += alpha * (sumL - lpL);
      lpR += alpha * (sumR - lpR);

      let env;
      if (isStab) {
        env = (idx < 250 ? idx / 250 : 1) * Math.exp(-prog * 3.8);
      } else {
        const atk = idx < 4000 ? idx / 4000 : 1;
        const rel = prog > 0.85 ? (1 - prog) / 0.15 : 1;
        env = atk * rel;
      }

      const vL = lpL * env * volume;
      const vR = lpR * env * volume;
      outL[i] += vL;
      outR[i] += vR;
      sendL[i] += vL;
      sendR[i] += vR;
    }
  }

  static _addPluck(outL, outR, sendL, sendR, sr, offset, len, freq, volume, pan) {
    const end = Math.min(outL.length, offset + len);
    const inc = freq / sr;
    let ph = 0, lp = 0;
    const gL = volume * (1 - Math.max(0, pan));
    const gR = volume * (1 + Math.min(0, pan));

    for (let i = offset; i < end; i++) {
      const idx = i - offset;
      const prog = idx / len;
      ph = (ph + inc) % 1;
      const raw = (2 * ph - 1) * 0.6 + Math.sin(ph * Math.PI * 2) * 0.4;
      const alpha = 0.06 + 0.38 * Math.exp(-prog * 6);
      lp += alpha * (raw - lp);

      const env = (idx < 180 ? idx / 180 : 1) * Math.exp(-prog * 4.2);
      const s = lp * env;
      outL[i] += s * gL;
      outR[i] += s * gR;
      sendL[i] += s * gL;
      sendR[i] += s * gR;
    }
  }
}

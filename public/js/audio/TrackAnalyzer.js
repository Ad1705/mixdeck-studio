/**
 * TrackAnalyzer — Analyse temps réel des pistes audio :
 * 1. Calcul de la forme d'onde 3 bandes (Graves / Médiums / Aigus) haute résolution + vue d'ensemble
 * 2. Détection automatique du BPM (autocorrélation sur enveloppe d'énergie)
 * 3. Détection de l'offset du premier temps (Beatgrid)
 */

export class TrackAnalyzer {
  /**
   * Analyse un AudioBuffer complet et retourne les données de waveform et le BPM.
   * @param {AudioBuffer} audioBuffer
   * @param {{ knownBpm?: number, knownFirstBeat?: number }} [hints]
   */
  static analyze(audioBuffer, hints = {}) {
    const sampleRate = audioBuffer.sampleRate;
    const length = audioBuffer.length;
    const duration = audioBuffer.duration;
    const numChannels = audioBuffer.numberOfChannels;

    // Mix down to mono Float32Array for analysis
    const mono = new Float32Array(length);
    if (numChannels === 1) {
      mono.set(audioBuffer.getChannelData(0));
    } else {
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = audioBuffer.getChannelData(1);
      for (let i = 0; i < length; i++) {
        mono[i] = (ch0[i] + ch1[i]) * 0.5;
      }
    }

    // 1. High-res 3-band scrolling waveform (~160 bins/sec for crisp zoom without excess RAM)
    const binsPerSec = 160;
    const detailBins = Math.max(160, Math.min(96000, Math.ceil(duration * binsPerSec)));
    const detail = TrackAnalyzer._compute3BandPeaks(mono, sampleRate, detailBins);

    // 2. Overview waveform (1200 bins across full track)
    const overviewBins = 1200;
    const overview = TrackAnalyzer._downsamplePeaks(detail, overviewBins);

    // 3. BPM & first beat detection
    let bpm = hints.knownBpm;
    let firstBeat = hints.knownFirstBeat;
    if (!bpm || bpm <= 0) {
      const detected = TrackAnalyzer._detectBpmAndPhase(mono, sampleRate);
      bpm = detected.bpm;
      if (firstBeat === undefined) {
        firstBeat = detected.firstBeat;
      }
    } else if (firstBeat === undefined) {
      firstBeat = 0;
    }

    // 4. Automatic Musical Key Detection (Krumhansl-Schmuckler Chromagram)
    let detectedKey = hints.knownKey || '';
    if ((!detectedKey || detectedKey === '—') && hints.detectKey !== false) {
      detectedKey = TrackAnalyzer._detectMusicalKey(mono, sampleRate);
    }

    // 5. Structural Phrase Detection (Intro / Drop / Break / Outro) & Energy Score (1..10)
    const { sections, energyScore } = TrackAnalyzer._detectStructureAndEnergy(overview, duration, bpm, firstBeat);

    // 6. Auto-Gain loudness calibration (75th-percentile active RMS -> target -11.5 dBFS)
    const autoGain = TrackAnalyzer._computeAutoGain(mono, sampleRate);

    return {
      duration,
      sampleRate,
      bpm: Math.round(bpm * 10) / 10,
      firstBeat,
      detectedKey,
      sections,
      energyScore,
      autoGainRatio: autoGain.ratio,
      autoGainNorm: autoGain.norm,
      autoGainDb: autoGain.db,
      detail,
      overview,
      binsPerSec: detailBins / Math.max(0.001, duration),
    };
  }

  /**
   * Calcule le gain automatique DJ (Auto-Gain) pour égaliser le volume perçu entre les pistes.
   * Mesure le RMS par blocs de 0,5 s (ignore le silence) et vise -11.5 dBFS (plafond -9 dB / +5.8 dB).
   */
  static _computeAutoGain(mono, sampleRate) {
    const blockLen = Math.max(1024, Math.floor(sampleRate * 0.5));
    const numBlocks = Math.floor(mono.length / blockLen);
    if (numBlocks < 1) {
      return { ratio: 1.0, norm: 0.5, db: 0 };
    }
    const blockRms = [];
    // Stride 4 for instant speed while remaining accurate across the whole track
    for (let b = 0; b < numBlocks; b++) {
      const start = b * blockLen;
      const end = start + blockLen;
      let sumSq = 0;
      let count = 0;
      for (let i = start; i < end; i += 4) {
        const s = mono[i];
        sumSq += s * s;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      if (rms > 0.015) blockRms.push(rms); // Ignore silent intros/outros
    }
    if (blockRms.length === 0) {
      return { ratio: 1.0, norm: 0.5, db: 0 };
    }
    blockRms.sort((a, b) => a - b);
    // 75th percentile matches main drop/chorus loudness (matches Rekordbox/Serato Auto-Gain feel)
    const refRms = blockRms[Math.min(blockRms.length - 1, Math.floor(blockRms.length * 0.75))];
    const targetRms = 0.266; // ~ -11.5 dBFS
    const ratio = Math.max(0.35, Math.min(1.95, targetRms / Math.max(0.01, refRms)));
    const db = Math.round(20 * Math.log10(ratio) * 10) / 10;
    return {
      ratio,
      norm: ratio / 2.0, // Maps cleanly to TRIM knob 0..1 (0.5 = unity 1.0)
      db,
    };
  }

  /**
   * Analyse légère et rapide des métadonnées (BPM, offset du 1er temps, tonalité, durée)
   * sans calculer la waveform 3 bandes. Idéal pour pré-analyser un lot de fichiers importés.
   * @param {AudioBuffer} audioBuffer
   * @param {{ knownBpm?: number, knownFirstBeat?: number, knownKey?: string, detectKey?: boolean }} [hints]
   */
  static analyzeMetadata(audioBuffer, hints = {}) {
    const sampleRate = audioBuffer.sampleRate;
    const length = audioBuffer.length;
    const duration = audioBuffer.duration;
    const numChannels = audioBuffer.numberOfChannels;

    let bpm = hints.knownBpm;
    let firstBeat = hints.knownFirstBeat;
    let detectedKey = hints.knownKey || '';
    const needBpm = !bpm || bpm <= 0;
    const needKey = (!detectedKey || detectedKey === '—') && hints.detectKey !== false;

    if (needBpm || needKey) {
      const mono = new Float32Array(length);
      if (numChannels === 1) {
        mono.set(audioBuffer.getChannelData(0));
      } else {
        const ch0 = audioBuffer.getChannelData(0);
        const ch1 = audioBuffer.getChannelData(1);
        for (let i = 0; i < length; i++) {
          mono[i] = (ch0[i] + ch1[i]) * 0.5;
        }
      }

      if (needBpm) {
        const detected = TrackAnalyzer._detectBpmAndPhase(mono, sampleRate);
        bpm = detected.bpm;
        if (firstBeat === undefined) firstBeat = detected.firstBeat;
      } else if (firstBeat === undefined) {
        firstBeat = 0;
      }

      if (needKey) {
        detectedKey = TrackAnalyzer._detectMusicalKey(mono, sampleRate);
      }
    } else if (firstBeat === undefined) {
      firstBeat = 0;
    }

    return {
      duration,
      bpm: bpm ? Math.round(bpm * 10) / 10 : null,
      firstBeat: Number.isFinite(firstBeat) ? firstBeat : 0,
      detectedKey,
    };
  }

  /**
   * Calcule les pics 3 bandes (Graves <250Hz, Médiums, Aigus >2800Hz) en une seule passe IIR.
   */
  static _compute3BandPeaks(mono, sampleRate, numBins) {
    const lowArr = new Uint8Array(numBins);
    const midArr = new Uint8Array(numBins);
    const highArr = new Uint8Array(numBins);
    const totalArr = new Uint8Array(numBins);

    const len = mono.length;
    const samplesPerBin = len / numBins;

    // 1st-order IIR filter coefficients
    const dt = 1 / sampleRate;
    const rcLow = 1 / (2 * Math.PI * 240);
    const alphaLow = dt / (rcLow + dt);

    const rcHigh = 1 / (2 * Math.PI * 2600);
    const alphaHigh = rcHigh / (rcHigh + dt);

    let lp = 0;
    let hp = 0;
    let prevX = 0;

    let maxLow = 0.001;
    let maxMid = 0.001;
    let maxHigh = 0.001;
    let maxTotal = 0.001;

    const rawLow = new Float32Array(numBins);
    const rawMid = new Float32Array(numBins);
    const rawHigh = new Float32Array(numBins);
    const rawTotal = new Float32Array(numBins);

    for (let b = 0; b < numBins; b++) {
      const start = Math.floor(b * samplesPerBin);
      const end = Math.min(len, Math.floor((b + 1) * samplesPerBin));
      let pLow = 0;
      let pMid = 0;
      let pHigh = 0;
      let pTot = 0;

      // Stride 2 if bin is large for extra speed while preserving transients
      const step = end - start > 512 ? 2 : 1;
      for (let i = start; i < end; i += step) {
        const x = mono[i];
        lp += alphaLow * (x - lp);
        hp = alphaHigh * (hp + x - prevX);
        prevX = x;
        const mid = x - lp - hp;

        const aL = Math.abs(lp);
        const aM = Math.abs(mid);
        const aH = Math.abs(hp);
        const aT = Math.abs(x);

        if (aL > pLow) pLow = aL;
        if (aM > pMid) pMid = aM;
        if (aH > pHigh) pHigh = aH;
        if (aT > pTot) pTot = aT;
      }

      rawLow[b] = pLow;
      rawMid[b] = pMid;
      rawHigh[b] = pHigh;
      rawTotal[b] = pTot;

      if (pLow > maxLow) maxLow = pLow;
      if (pMid > maxMid) maxMid = pMid;
      if (pHigh > maxHigh) maxHigh = pHigh;
      if (pTot > maxTotal) maxTotal = pTot;
    }

    // Normalize with slight compression curve so quiet parts stay legible
    const invL = 255 / maxLow;
    const invM = 255 / maxMid;
    const invH = 255 / maxHigh;
    const invT = 255 / maxTotal;

    for (let b = 0; b < numBins; b++) {
      lowArr[b] = Math.min(255, Math.round(rawLow[b] * invL));
      midArr[b] = Math.min(255, Math.round(rawMid[b] * invM));
      highArr[b] = Math.min(255, Math.round(rawHigh[b] * invH));
      totalArr[b] = Math.min(255, Math.round(rawTotal[b] * invT));
    }

    return { low: lowArr, mid: midArr, high: highArr, total: totalArr, length: numBins };
  }

  static _downsamplePeaks(detail, targetBins) {
    const srcLen = detail.length;
    const low = new Uint8Array(targetBins);
    const mid = new Uint8Array(targetBins);
    const high = new Uint8Array(targetBins);
    const total = new Uint8Array(targetBins);

    const ratio = srcLen / targetBins;
    for (let i = 0; i < targetBins; i++) {
      const s = Math.floor(i * ratio);
      const e = Math.min(srcLen, Math.max(s + 1, Math.floor((i + 1) * ratio)));
      let mL = 0, mM = 0, mH = 0, mT = 0;
      for (let j = s; j < e; j++) {
        if (detail.low[j] > mL) mL = detail.low[j];
        if (detail.mid[j] > mM) mM = detail.mid[j];
        if (detail.high[j] > mH) mH = detail.high[j];
        if (detail.total[j] > mT) mT = detail.total[j];
      }
      low[i] = mL;
      mid[i] = mM;
      high[i] = mH;
      total[i] = mT;
    }
    return { low, mid, high, total, length: targetBins };
  }

  /**
   * Détection BPM robuste via enveloppe d'énergie basse fréquence + autocorrélation.
   */
  static _detectBpmAndPhase(mono, sampleRate) {
    // Analyze up to 60 seconds from the middle/beginning of the track
    const maxSamples = Math.min(mono.length, sampleRate * 75);
    const startSample = mono.length > sampleRate * 90 ? Math.floor(sampleRate * 15) : 0;
    const endSample = Math.min(mono.length, startSample + maxSamples);
    const analyzeLen = endSample - startSample;

    if (analyzeLen < sampleRate * 3) {
      return { bpm: 120.0, firstBeat: 0 };
    }

    // Build onset energy envelope at envRate = 100 Hz (10ms frames)
    const envRate = 100;
    const hop = Math.max(1, Math.floor(sampleRate / envRate));
    const numFrames = Math.floor(analyzeLen / hop);
    const env = new Float32Array(numFrames);

    // Emphasize kick/bass transients with a simple 180Hz lowpass + fullband mix
    const dt = 1 / sampleRate;
    const rc = 1 / (2 * Math.PI * 180);
    const alpha = dt / (rc + dt);
    let lp = 0;

    for (let f = 0; f < numFrames; f++) {
      let sumSq = 0;
      const base = startSample + f * hop;
      for (let j = 0; j < hop; j += 2) {
        const s = mono[base + j];
        lp += alpha * (s - lp);
        const weighted = lp * 1.8 + s * 0.4;
        sumSq += weighted * weighted;
      }
      env[f] = Math.sqrt(sumSq / (hop * 0.5));
    }

    // Half-wave rectified onset strength function
    const onset = new Float32Array(numFrames);
    for (let f = 1; f < numFrames; f++) {
      const diff = env[f] - env[f - 1];
      onset[f] = diff > 0 ? diff : 0;
    }

    // Normalize onset
    let mean = 0;
    for (let f = 0; f < numFrames; f++) mean += onset[f];
    mean /= numFrames;
    if (mean < 1e-6) return { bpm: 120.0, firstBeat: 0 };
    for (let f = 0; f < numFrames; f++) {
      onset[f] = Math.max(0, onset[f] - mean * 0.5);
    }

    // Autocorrelation over BPM range 75..175
    const minLag = Math.floor((60 / 175) * envRate); // ~34 frames
    const maxLag = Math.ceil((60 / 75) * envRate);   // ~80 frames
    const scores = new Float32Array(maxLag + 2);

    let bestLag = Math.round((60 / 124) * envRate);
    let bestScore = -1;

    for (let lag = minLag; lag <= maxLag; lag++) {
      let corr = 0;
      const limit = numFrames - lag;
      for (let i = 0; i < limit; i++) {
        corr += onset[i] * onset[i + lag];
      }
      // Also reinforce harmonic at 2*lag (2 beats) to prefer true beat period
      if (lag * 2 < numFrames) {
        let corr2 = 0;
        const limit2 = numFrames - lag * 2;
        for (let i = 0; i < limit2; i++) {
          corr2 += onset[i] * onset[i + lag * 2];
        }
        corr += corr2 * 0.5;
      }
      // Gentle perceptual prior centered around 122 BPM
      const candidateBpm = (60 * envRate) / lag;
      const prior = 0.85 + 0.15 * Math.exp(-Math.pow((candidateBpm - 122) / 36, 2));
      const score = (corr / limit) * prior;
      scores[lag] = score;
      if (score > bestScore) {
        bestScore = score;
        bestLag = lag;
      }
    }

    // Parabolic interpolation around bestLag for sub-frame precision
    let refinedLag = bestLag;
    if (bestLag > minLag && bestLag < maxLag) {
      const y1 = scores[bestLag - 1];
      const y2 = scores[bestLag];
      const y3 = scores[bestLag + 1];
      const denom = y1 - 2 * y2 + y3;
      if (Math.abs(denom) > 1e-9) {
        const delta = 0.5 * (y1 - y3) / denom;
        if (Math.abs(delta) < 1) {
          refinedLag = bestLag + delta;
        }
      }
    }

    let bpm = (60 * envRate) / refinedLag;
    // Normalize into comfortable DJ range (80..165 BPM)
    while (bpm < 80) bpm *= 2;
    while (bpm > 168) bpm /= 2;

    // Estimate firstBeat phase offset using onset comb filter
    const beatFrames = (60 / bpm) * envRate;
    const steps = Math.max(10, Math.round(beatFrames));
    let bestPhase = 0;
    let bestPhaseScore = -1;

    for (let p = 0; p < steps; p++) {
      let s = 0;
      for (let idx = p; idx < numFrames; idx += beatFrames) {
        const fi = Math.round(idx);
        if (fi < numFrames) s += onset[fi];
      }
      if (s > bestPhaseScore) {
        bestPhaseScore = s;
        bestPhase = p;
      }
    }

    const absBeatTime = (startSample / sampleRate) + (bestPhase / envRate);
    const beatSec = 60 / bpm;
    const firstBeat = absBeatTime % beatSec;

    return {
      bpm: Math.round(bpm * 10) / 10,
      firstBeat: Number.isFinite(firstBeat) ? firstBeat : 0,
    };
  }

  /**
   * Détection automatique de la tonalité musicale (chromagramme Goertzel + profils Krumhansl-Schmuckler).
   * Retourne une tonalité standard ("Am", "Cm", "G", "F#m"...) directement compatible avec CamelotHelper.
   */
  static _detectMusicalKey(mono, sampleRate) {
    if (mono.length < sampleRate * 4) return '';

    const start = mono.length > sampleRate * 50 ? Math.floor(sampleRate * 12) : 0;
    const targetSr = 5512;
    const decim = Math.max(1, Math.floor(sampleRate / targetSr));
    const effSr = sampleRate / decim;
    const maxSamples = Math.min(mono.length - start, Math.floor(sampleRate * 35));
    const decLen = Math.floor(maxSamples / decim);
    if (decLen < 4096) return '';

    const dec = new Float32Array(decLen);
    for (let i = 0; i < decLen; i++) {
      dec[i] = mono[start + i * decim];
    }

    const chroma = new Float64Array(12);
    const frameSize = 1024;
    const maxFrames = Math.min(32, Math.floor(decLen / frameSize));
    if (maxFrames < 1) return '';
    const hop = Math.max(frameSize, Math.floor((decLen - frameSize) / Math.max(1, maxFrames - 1)));

    // Cache Goertzel coefficients by effective sample rate (zero redundant trig recomputation)
    const srKey = Math.round(effSr);
    if (!TrackAnalyzer._goertzelCache) TrackAnalyzer._goertzelCache = new Map();
    let coeffs = TrackAnalyzer._goertzelCache.get(srKey);
    if (!coeffs) {
      coeffs = new Float64Array(36);
      for (let s = 0; s < 36; s++) {
        const freq = 440 * Math.pow(2, (36 + s - 69) / 12);
        coeffs[s] = 2 * Math.cos((2 * Math.PI * freq) / effSr);
      }
      TrackAnalyzer._goertzelCache.set(srKey, coeffs);
    }

    for (let f = 0; f < maxFrames; f++) {
      const ofs = f * hop;
      if (ofs + frameSize > decLen) break;
      for (let s = 0; s < 36; s++) {
        const coeff = coeffs[s];
        let s1 = 0;
        let s2 = 0;
        for (let i = 0; i < frameSize; i += 2) {
          const v = dec[ofs + i] + coeff * s1 - s2;
          s2 = s1;
          s1 = v;
        }
        const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
        if (power > 0) chroma[s % 12] += Math.sqrt(power);
      }
    }

    const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
    const MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

    let meanC = 0;
    for (let i = 0; i < 12; i++) meanC += chroma[i];
    meanC /= 12;
    if (meanC < 1e-6) return '';

    const corr = (profile, shift) => {
      let meanP = 0;
      for (let i = 0; i < 12; i++) meanP += profile[i];
      meanP /= 12;
      let num = 0, dC = 0, dP = 0;
      for (let i = 0; i < 12; i++) {
        const dc = chroma[(i + shift) % 12] - meanC;
        const dp = profile[i] - meanP;
        num += dc * dp;
        dC += dc * dc;
        dP += dp * dp;
      }
      return num / Math.sqrt(Math.max(1e-12, dC * dP));
    };

    let bestKey = 'Am';
    let bestScore = -2;
    for (let k = 0; k < 12; k++) {
      const smaj = corr(MAJ, k);
      if (smaj > bestScore) {
        bestScore = smaj;
        bestKey = NAMES[k];
      }
      const smin = corr(MIN, k);
      if (smin > bestScore) {
        bestScore = smin;
        bestKey = `${NAMES[k]}m`;
      }
    }
    return bestKey;
  }

  /**
   * Détecte les 4 zones structurelles clés (INTRO / DROP / BREAK / OUTRO) et estime l'énergie (1..10).
   */
  static _detectStructureAndEnergy(overview, duration, bpm, firstBeat) {
    if (!overview || !overview.total || duration < 16) {
      return { sections: [], energyScore: 5 };
    }
    const bins = overview.length;
    const total = overview.total;
    const low = overview.low;
    const beatSec = 60 / Math.max(60, Math.min(200, bpm || 124));
    const snapBar = (sec) => {
      const barSec = beatSec * 4;
      const n = Math.max(0, Math.round((sec - firstBeat) / barSec));
      return Math.max(0, Math.min(duration - 1, firstBeat + n * barSec));
    };

    const segs = 32;
    const segE = new Float32Array(segs);
    let globalAvg = 0;
    for (let s = 0; s < segs; s++) {
      const a = Math.floor((s / segs) * bins);
      const b = Math.floor(((s + 1) / segs) * bins);
      let sum = 0;
      for (let i = a; i < b; i++) sum += total[i] * 0.65 + low[i] * 0.35;
      segE[s] = sum / Math.max(1, b - a);
      globalAvg += segE[s];
    }
    globalAvg /= segs;

    const introT = Math.max(0, firstBeat || 0);

    let dropSeg = 6;
    let bestDropScore = -1e9;
    for (let s = 3; s <= 20; s++) {
      const jump = segE[s] - segE[Math.max(0, s - 2)];
      const sc = segE[s] * 0.8 + jump * 1.1;
      if (sc > bestDropScore) {
        bestDropScore = sc;
        dropSeg = s;
      }
    }
    const dropT = snapBar((dropSeg / segs) * duration);

    let breakSeg = Math.min(25, dropSeg + 6);
    let lowest = 1e9;
    for (let s = Math.min(22, dropSeg + 3); s <= 26; s++) {
      if (segE[s] < lowest) {
        lowest = segE[s];
        breakSeg = s;
      }
    }
    let breakT = snapBar((breakSeg / segs) * duration);
    const outroT = snapBar(duration * 0.82);
    const minGap = beatSec * 4;
    if (breakT >= outroT - minGap) {
      breakT = snapBar((dropT + outroT) * 0.5);
    }
    if (breakT <= dropT + minGap && outroT > dropT + minGap * 2) {
      breakT = snapBar(dropT + minGap * 2);
    }

    const sections = [
      { label: 'INTRO', time: introT, end: Math.max(introT + 2, dropT), color: '#00e5ff' },
      { label: 'DROP', time: dropT, end: Math.max(dropT + 2, breakT), color: '#ff3b5c' },
      { label: 'BREAK', time: breakT, end: Math.max(breakT + 2, outroT), color: '#ffab00' },
      { label: 'OUTRO', time: outroT, end: duration, color: '#00e676' },
    ];

    const bpmNorm = Math.max(0, Math.min(1, ((bpm || 122) - 92) / 50));
    const densNorm = Math.max(0, Math.min(1, globalAvg / 185));
    const energyScore = Math.max(1, Math.min(10, Math.round(1 + (bpmNorm * 0.5 + densNorm * 0.5) * 9)));

    return { sections, energyScore };
  }
}

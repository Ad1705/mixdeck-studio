/**
 * WaveformRenderer — Rendu haute fluidité (60fps) sur Canvas 2D :
 * Optimisations zéro-perte de qualité :
 * - Cache offscreen par platine pour les Overview Waveforms (1 drawImage/frame au lieu de 1000+ fillRect)
 * - Table de couleurs pré-calculée (LUT 4096 entrées) pour supprimer les allocations de chaînes RGBA à 60fps
 * - Skip de redessin lorsque les deux platines sont immobiles (hors interaction)
 */

// Pre-computed 4-bit-per-channel color LUTs (4096 entries) for zero per-frame string allocation
const LUT_FUTURE = new Array(4096);
const LUT_PAST = new Array(4096);
(function buildColorLuts() {
  for (let l4 = 0; l4 < 16; l4++) {
    const l = (l4 << 4) | l4;
    for (let m4 = 0; m4 < 16; m4++) {
      const m = (m4 << 4) | m4;
      for (let h4 = 0; h4 < 16; h4++) {
        const h = (h4 << 4) | h4;
        const r = Math.min(255, Math.round(l * 1.15 + m * 0.35 + h * 0.2));
        const g = Math.min(255, Math.round(l * 0.28 + m * 0.92 + h * 0.75));
        const b = Math.min(255, Math.round(l * 0.18 + m * 0.45 + h * 1.15));
        const idx = (l4 << 8) | (m4 << 4) | h4;
        LUT_FUTURE[idx] = `rgba(${r},${g},${b},0.95)`;
        LUT_PAST[idx] = `rgba(${r},${g},${b},0.52)`;
      }
    }
  }
})();

export class WaveformRenderer {
  constructor(parallelCanvas, overviewCanvasA, overviewCanvasB, deckA, deckB) {
    this.parallelCanvas = parallelCanvas;
    this.pCtx = parallelCanvas.getContext('2d', { alpha: false });

    this.overviewA = overviewCanvasA;
    this.oCtxA = overviewCanvasA.getContext('2d', { alpha: false });

    this.overviewB = overviewCanvasB;
    this.oCtxB = overviewCanvasB.getContext('2d', { alpha: false });

    this.deckA = deckA;
    this.deckB = deckB;

    this.visibleSeconds = 8.0;
    this.showStructure = true;

    // Offscreen static overview caches (rebuilt only on track load or resize)
    this._ovCacheA = { canvas: document.createElement('canvas'), analysis: null, w: 0, h: 0 };
    this._ovCacheB = { canvas: document.createElement('canvas'), analysis: null, w: 0, h: 0 };
    this._lastStateSig = '';

    this._setupResize();
    this._bindInteractions();
  }

  setZoom(delta) {
    const factor = delta > 0 ? 0.8 : 1.25;
    this.visibleSeconds = Math.max(2.5, Math.min(20.0, this.visibleSeconds * factor));
    this._lastStateSig = '';
  }

  _resizeCanvas(canvas, ctx) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width || 600));
    const h = Math.max(36, Math.round(rect.height || 100));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this._lastStateSig = '';
    }
    return { w, h, dpr };
  }

  _setupResize() {
    this._pSize = this._resizeCanvas(this.parallelCanvas, this.pCtx);
    this._oSizeA = this._resizeCanvas(this.overviewA, this.oCtxA);
    this._oSizeB = this._resizeCanvas(this.overviewB, this.oCtxB);

    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        this._pSize = this._resizeCanvas(this.parallelCanvas, this.pCtx);
      }).observe(this.parallelCanvas);
      new ResizeObserver(() => {
        this._oSizeA = this._resizeCanvas(this.overviewA, this.oCtxA);
        this._ovCacheA.analysis = null;
      }).observe(this.overviewA);
      new ResizeObserver(() => {
        this._oSizeB = this._resizeCanvas(this.overviewB, this.oCtxB);
        this._ovCacheB.analysis = null;
      }).observe(this.overviewB);
    }
  }

  _bindInteractions() {
    const bindOverview = (canvas, deck) => {
      let dragging = false;
      const seekAt = (e) => {
        if (!deck.buffer) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width) return;
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        deck.seek(ratio * deck.duration);
        this._lastStateSig = '';
      };
      canvas.addEventListener('pointerdown', (e) => {
        dragging = true;
        seekAt(e);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
      const onMove = (e) => {
        if (dragging) seekAt(e);
      };
      const onUp = () => {
        dragging = false;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
    };

    bindOverview(this.overviewA, this.deckA);
    bindOverview(this.overviewB, this.deckB);

    this.parallelCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.setZoom(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });

    let scrubDeck = null;
    let lastX = 0;
    this.parallelCanvas.addEventListener('pointerdown', (e) => {
      const rect = this.parallelCanvas.getBoundingClientRect();
      const relY = e.clientY - rect.top;
      scrubDeck = relY < rect.height * 0.5 ? this.deckA : this.deckB;
      if (!scrubDeck.buffer) {
        scrubDeck = null;
        return;
      }
      lastX = e.clientX;
      window.addEventListener('pointermove', onParallelMove);
      window.addEventListener('pointerup', onParallelUp);
    });

    const onParallelMove = (e) => {
      if (!scrubDeck || !scrubDeck.buffer) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      const rect = this.parallelCanvas.getBoundingClientRect();
      if (!rect.width) return;
      const secPerPx = this.visibleSeconds / rect.width;
      scrubDeck.seek(scrubDeck.getCurrentTime() - dx * secPerPx);
      this._lastStateSig = '';
    };

    const onParallelUp = () => {
      scrubDeck = null;
      window.removeEventListener('pointermove', onParallelMove);
      window.removeEventListener('pointerup', onParallelUp);
    };
  }

  _buildStateSignature(blindMode) {
    const a = this.deckA;
    const b = this.deckB;
    const tA = a.buffer ? Math.round(a.getCurrentTime() * 120) : -1;
    const tB = b.buffer ? Math.round(b.getCurrentTime() * 120) : -1;
    let hcHash = 0;
    for (let i = 0; i < 8; i++) {
      const ca = a.hotCues[i];
      const cb = b.hotCues[i];
      if (ca) hcHash = ((hcHash * 31) + ((i + 1) * 10000 + Math.round(ca.time * 10))) | 0;
      if (cb) hcHash = ((hcHash * 37) + ((i + 9) * 10000 + Math.round(cb.time * 10))) | 0;
    }
    return `${blindMode}|${this.visibleSeconds.toFixed(2)}|${tA}|${a.firstBeat}|${a.loopActive}:${a.loopStart}:${a.loopEnd}|${a.cuePoint}|${a.isSlipRunning()}|${tB}|${b.firstBeat}|${b.loopActive}:${b.loopStart}:${b.loopEnd}|${b.cuePoint}|${b.isSlipRunning()}|${hcHash}`;
  }

  draw(blindMode = false) {
    // Skip redundant repaints when both decks are idle and nothing changed
    if (!this.deckA.isPlaying && !this.deckB.isPlaying) {
      const sig = this._buildStateSignature(blindMode);
      if (sig === this._lastStateSig) return;
      this._lastStateSig = sig;
    } else {
      this._lastStateSig = '';
    }

    this._drawParallel(blindMode);
    this._drawOverview(this.oCtxA, this._oSizeA, this._ovCacheA, this.deckA, '#00e5ff');
    this._drawOverview(this.oCtxB, this._oSizeB, this._ovCacheB, this.deckB, '#ff7043');
  }

  _drawParallel(blindMode) {
    const ctx = this.pCtx;
    const { w, h } = this._pSize;
    const halfH = h / 2;

    ctx.fillStyle = '#080b12';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, halfH - 0.5, w, 1);

    this._drawScrollingLane(ctx, this.deckA, 0, halfH - 1, w, '#00e5ff', 'A', blindMode);
    this._drawScrollingLane(ctx, this.deckB, halfH + 1, halfH - 1, w, '#ff7043', 'B', blindMode);

    const centerX = Math.round(w * 0.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(centerX - 1, 0, 2, h);

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(centerX - 5, 0);
    ctx.lineTo(centerX + 5, 0);
    ctx.lineTo(centerX, 6);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(centerX - 5, h);
    ctx.lineTo(centerX + 5, h);
    ctx.lineTo(centerX, h - 6);
    ctx.closePath();
    ctx.fill();
  }

  _drawScrollingLane(ctx, deck, yTop, laneH, w, accent, label, blindMode) {
    const midY = yTop + laneH * 0.5;
    const centerX = w * 0.5;

    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.font = '800 11px "Inter", system-ui, sans-serif';
    ctx.fillText(label, 8, yTop + 14);
    ctx.globalAlpha = 1;

    if (!deck.buffer || !deck.analysis) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.font = '500 11px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Platine ${label} vide — Glissez un fichier audio ou choisissez une piste ci-dessous`, centerX, midY + 4);
      ctx.textAlign = 'left';
      return;
    }

    const curTime = deck.getCurrentTime();
    const { detail, binsPerSec, bpm, firstBeat } = deck.analysis;
    const effRate = Math.max(0.5, deck.pitchRatio);
    const trackSecPerPx = (this.visibleSeconds * effRate) / w;
    const startTime = curTime - centerX * trackSecPerPx;
    const endTime = curTime + (w - centerX) * trackSecPerPx;

    // 1. Active Loop Region highlight
    if (deck.loopActive && deck.loopEnd > deck.loopStart) {
      const lx1 = centerX + (deck.loopStart - curTime) / trackSecPerPx;
      const lx2 = centerX + (deck.loopEnd - curTime) / trackSecPerPx;
      const clampedX1 = Math.max(0, lx1);
      const clampedX2 = Math.min(w, lx2);
      if (clampedX2 > clampedX1) {
        ctx.fillStyle = 'rgba(0, 230, 118, 0.16)';
        ctx.fillRect(clampedX1, yTop, clampedX2 - clampedX1, laneH);
        ctx.fillStyle = '#00e676';
        ctx.fillRect(clampedX1, yTop, clampedX2 - clampedX1, 2);
      }
    }

    // 2. Beatgrid vertical markers
    if (!blindMode && bpm > 0) {
      const beatSec = 60 / bpm;
      const firstIdx = Math.floor((startTime - firstBeat) / beatSec);
      const lastIdx = Math.ceil((endTime - firstBeat) / beatSec);
      ctx.font = '600 9px "JetBrains Mono", monospace';

      for (let i = firstIdx; i <= lastIdx; i++) {
        const bt = firstBeat + i * beatSec;
        if (bt < 0 || bt > deck.duration) continue;
        const x = centerX + (bt - curTime) / trackSecPerPx;
        const isDownbeat = ((i % 4) + 4) % 4 === 0;
        ctx.fillStyle = isDownbeat ? 'rgba(255, 82, 82, 0.65)' : 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(Math.round(x), yTop, isDownbeat ? 1.5 : 1, laneH);

        if (isDownbeat && i >= 0) {
          const barNum = Math.floor(i / 4) + 1;
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.fillText(String(barNum), x + 3, yTop + 11);
        }
      }
    }

    // 3. 3-band spectral waveform bars (zero string allocation via LUT + deduplicated fillStyle!)
    const maxAmp = laneH * 0.44;
    const stepPx = 2;
    const barW = 1.7;
    const dLen = detail.length;
    const dTot = detail.total;
    const dLow = detail.low;
    const dMid = detail.mid;
    const dHigh = detail.high;
    const scaleAmp = maxAmp / 255;
    let lastStyle = '';

    for (let x = 0; x < w; x += stepPx) {
      const t = startTime + x * trackSecPerPx;
      if (t < 0 || t >= deck.duration) continue;
      const bin = (t * binsPerSec) | 0;
      if (bin < 0 || bin >= dLen) continue;

      const tot = dTot[bin];
      if (tot < 2) continue;

      const lutIdx = ((dLow[bin] >> 4) << 8) | ((dMid[bin] >> 4) << 4) | (dHigh[bin] >> 4);
      const barH = tot * scaleAmp;
      const h2 = barH < 2 ? 2 : barH;
      const style = x < centerX ? LUT_PAST[lutIdx] : LUT_FUTURE[lutIdx];
      if (style !== lastStyle) {
        ctx.fillStyle = style;
        lastStyle = style;
      }
      ctx.fillRect(x, midY - h2, barW, h2 * 2);
    }

    // 4. Main Cue Point marker
    if (deck.cuePoint >= startTime && deck.cuePoint <= endTime) {
      const cx = centerX + (deck.cuePoint - curTime) / trackSecPerPx;
      ctx.fillStyle = '#ff9100';
      ctx.fillRect(Math.round(cx), yTop, 1.5, laneH);
      ctx.beginPath();
      ctx.moveTo(cx, yTop);
      ctx.lineTo(cx + 8, yTop + 5);
      ctx.lineTo(cx, yTop + 10);
      ctx.closePath();
      ctx.fill();
    }

    // 5. Hot Cue markers
    for (let i = 0; i < deck.hotCues.length; i++) {
      const hc = deck.hotCues[i];
      if (!hc || hc.time < startTime || hc.time > endTime) continue;
      const hx = Math.round(centerX + (hc.time - curTime) / trackSecPerPx);
      ctx.fillStyle = hc.color;
      ctx.fillRect(hx, yTop, 2, laneH);

      ctx.fillRect(hx, yTop + laneH - 13, 12, 12);
      ctx.fillStyle = '#090b10';
      ctx.font = '800 9px "JetBrains Mono", monospace';
      ctx.fillText(String(i + 1), hx + 3, yTop + laneH - 4);
    }

    // 6. Slip Mode Ghost Playhead
    if (deck.isSlipRunning && deck.isSlipRunning()) {
      const slipT = deck.getSlipTime();
      if (slipT >= startTime && slipT <= endTime) {
        const sx = Math.round(centerX + (slipT - curTime) / trackSecPerPx);
        ctx.save();
        ctx.strokeStyle = '#ffeb3b';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(sx, yTop);
        ctx.lineTo(sx, yTop + laneH);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  _ensureOverviewCache(cache, size, deck) {
    const { w, h, dpr } = size;
    if (cache.analysis === deck.analysis && cache.w === w && cache.h === h && cache.showStructure === this.showStructure) {
      return;
    }
    cache.analysis = deck.analysis;
    cache.w = w;
    cache.h = h;
    cache.showStructure = this.showStructure;

    const c = cache.canvas;
    c.width = w * dpr;
    c.height = h * dpr;
    const octx = c.getContext('2d', { alpha: false });
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);

    octx.fillStyle = '#0a0e17';
    octx.fillRect(0, 0, w, h);

    if (!deck.analysis) {
      octx.fillStyle = 'rgba(255,255,255,0.12)';
      octx.fillRect(0, h / 2, w, 1);
      return;
    }

    const { overview } = deck.analysis;
    const midY = h * 0.5;
    const scaleAmp = (h * 0.44) / 255;
    const bins = overview.length;
    let lastStyle = '';

    for (let x = 0; x < w; x++) {
      const bin = Math.min(bins - 1, Math.floor((x / w) * bins));
      const barH = Math.max(1, overview.total[bin] * scaleAmp);
      const lutIdx = ((overview.low[bin] >> 4) << 8) | ((overview.mid[bin] >> 4) << 4) | (overview.high[bin] >> 4);
      const style = LUT_FUTURE[lutIdx];
      if (style !== lastStyle) {
        octx.fillStyle = style;
        lastStyle = style;
      }
      octx.fillRect(x, midY - barH, 1, barH * 2);
    }

    // Bake Auto-Structure phase strip (INTRO / DROP / BREAK / OUTRO) into static offscreen cache (zero 60fps fillText!)
    if (this.showStructure && deck.duration > 0 && Array.isArray(deck.analysis.sections) && deck.analysis.sections.length > 0) {
      octx.font = '800 8px "JetBrains Mono", monospace';
      for (const sec of deck.analysis.sections) {
        const sx = (sec.time / deck.duration) * w;
        const ex = (sec.end / deck.duration) * w;
        const sw = Math.max(2, ex - sx);
        octx.fillStyle = sec.color;
        octx.globalAlpha = 0.78;
        octx.fillRect(sx, 0, sw, 3);
        if (sw > 30) {
          octx.globalAlpha = 0.9;
          octx.fillText(sec.label, sx + 3, 11);
        }
      }
      octx.globalAlpha = 1;
    }
  }

  _drawOverview(ctx, size, cache, deck, accent) {
    const { w, h } = size;

    if (!deck.buffer || !deck.analysis) {
      ctx.fillStyle = '#0a0e17';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, h / 2, w, 1);
      return;
    }

    // 1. Blit pre-rendered static overview waveform in a single GPU drawImage call!
    this._ensureOverviewCache(cache, size, deck);
    ctx.drawImage(cache.canvas, 0, 0, w, h);

    const curTime = deck.getCurrentTime();
    const playX = (curTime / Math.max(0.01, deck.duration)) * w;

    // 2. Dim played portion cleanly
    if (playX > 0) {
      ctx.fillStyle = 'rgba(7, 10, 18, 0.52)';
      ctx.fillRect(0, 0, playX, h);
    }

    // 3. Active loop overlay
    if (deck.loopActive && deck.loopEnd > deck.loopStart) {
      const x1 = (deck.loopStart / deck.duration) * w;
      const x2 = (deck.loopEnd / deck.duration) * w;
      ctx.fillStyle = 'rgba(0, 230, 118, 0.25)';
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
    }

    // 4. Cue & Hot Cue pins (structure strip is pre-baked in offscreen overview cache!)
    const cueX = (deck.cuePoint / deck.duration) * w;
    ctx.fillStyle = '#ff9100';
    ctx.fillRect(Math.round(cueX), 0, 1.5, h);

    for (let i = 0; i < deck.hotCues.length; i++) {
      const hc = deck.hotCues[i];
      if (!hc) continue;
      const hx = (hc.time / deck.duration) * w;
      ctx.fillStyle = hc.color;
      ctx.fillRect(Math.round(hx), 0, 2, h);
    }

    // 5. Playhead & Slip ghost cursor
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(playX) - 1, 0, 2, h);

    if (deck.isSlipRunning && deck.isSlipRunning()) {
      const slipX = (deck.getSlipTime() / Math.max(0.01, deck.duration)) * w;
      ctx.fillStyle = '#ffeb3b';
      ctx.fillRect(Math.round(slipX) - 1, 0, 2, h);
    }

    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, playX, 2);
  }
}

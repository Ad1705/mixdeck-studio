/**
 * WaveformRenderer — Rendu haute fluidité (60fps) sur Canvas 2D :
 * 1. Dual Parallel Scrolling Waveforms (Platine A en haut, Platine B en bas)
 *    avec coloration spectrale 3 bandes (Rouge=Basses, Ambre/Vert=Médiums, Cyan=Aigus),
 *    Beatgrid (traits de mesure et temps), zone de boucle active, marqueurs Cue/Hot Cues.
 * 2. Overview Waveforms cliquables (needle drop) sur chaque platine.
 * 3. Indicateur de synchronisation de phase (Beatmatch Phase Meter) pour s'entraîner.
 */

export class WaveformRenderer {
  constructor(parallelCanvas, overviewCanvasA, overviewCanvasB, deckA, deckB) {
    this.parallelCanvas = parallelCanvas;
    this.pCtx = parallelCanvas.getContext('2d');

    this.overviewA = overviewCanvasA;
    this.oCtxA = overviewCanvasA.getContext('2d');

    this.overviewB = overviewCanvasB;
    this.oCtxB = overviewCanvasB.getContext('2d');

    this.deckA = deckA;
    this.deckB = deckB;

    // Zoom: how many seconds are visible across the full width of the parallel waveform
    this.visibleSeconds = 8.0;

    this._setupResize();
    this._bindInteractions();
  }

  setZoom(delta) {
    // delta > 0 zooms in (fewer seconds visible), delta < 0 zooms out
    const factor = delta > 0 ? 0.8 : 1.25;
    this.visibleSeconds = Math.max(2.5, Math.min(20.0, this.visibleSeconds * factor));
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
    }
    return { w, h };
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
      }).observe(this.overviewA);
      new ResizeObserver(() => {
        this._oSizeB = this._resizeCanvas(this.overviewB, this.oCtxB);
      }).observe(this.overviewB);
    }
  }

  _bindInteractions() {
    // Click/drag on overview waveforms to seek (Needle Drop)
    const bindOverview = (canvas, deck) => {
      let dragging = false;
      const seekAt = (e) => {
        if (!deck.buffer) return;
        const rect = canvas.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        deck.seek(ratio * deck.duration);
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

    // Wheel zoom on parallel waveform
    this.parallelCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.setZoom(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });

    // Drag on parallel waveform to scrub deck A (top half) or deck B (bottom half)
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
      const secPerPx = this.visibleSeconds / rect.width;
      scrubDeck.seek(scrubDeck.getCurrentTime() - dx * secPerPx);
    };

    const onParallelUp = () => {
      scrubDeck = null;
      window.removeEventListener('pointermove', onParallelMove);
      window.removeEventListener('pointerup', onParallelUp);
    };
  }

  /**
   * Calcule la couleur spectrale RGB 3 bandes pour un bin donné.
   */
  _bandColor(l, m, h, alpha = 1) {
    // Low -> warm red/coral, Mid -> amber/emerald, High -> bright cyan/white
    const r = Math.min(255, Math.round(l * 1.15 + m * 0.35 + h * 0.2));
    const g = Math.min(255, Math.round(l * 0.28 + m * 0.92 + h * 0.75));
    const b = Math.min(255, Math.round(l * 0.18 + m * 0.45 + h * 1.15));
    return `rgba(${r},${g},${b},${alpha})`;
  }

  draw(blindMode = false) {
    this._drawParallel(blindMode);
    this._drawOverview(this.oCtxA, this._oSizeA, this.deckA, '#00e5ff');
    this._drawOverview(this.oCtxB, this._oSizeB, this.deckB, '#ff7043');
  }

  _drawParallel(blindMode) {
    const ctx = this.pCtx;
    const { w, h } = this._pSize;
    const halfH = h / 2;

    ctx.fillStyle = '#080b12';
    ctx.fillRect(0, 0, w, h);

    // Subtle horizontal divider between Deck A and Deck B
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, halfH - 0.5, w, 1);

    // Draw Deck A (top lane) and Deck B (bottom lane)
    this._drawScrollingLane(ctx, this.deckA, 0, halfH - 1, w, '#00e5ff', 'A', blindMode);
    this._drawScrollingLane(ctx, this.deckB, halfH + 1, halfH - 1, w, '#ff7043', 'B', blindMode);

    // Center playhead line across both lanes
    const centerX = Math.round(w * 0.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(centerX - 1, 0, 2, h);

    // Small playhead triangle cap at top & bottom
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

    // Deck badge watermark on far left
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
    // Scale visible seconds by pitchRatio so beatgrids of synced tracks align visually!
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

    // 2. Beatgrid vertical markers (hidden in blind mode for ear-training challenge!)
    if (!blindMode && bpm > 0) {
      const beatSec = 60 / bpm;
      const firstIdx = Math.floor((startTime - firstBeat) / beatSec);
      const lastIdx = Math.ceil((endTime - firstBeat) / beatSec);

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
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.fillText(String(barNum), x + 3, yTop + 11);
        }
      }
    }

    // 3. 3-band spectral waveform bars (step 2px for ultra crisp + fast rendering)
    const maxAmp = laneH * 0.44;
    const stepPx = 2;
    for (let x = 0; x < w; x += stepPx) {
      const t = startTime + x * trackSecPerPx;
      if (t < 0 || t >= deck.duration) continue;
      const bin = Math.floor(t * binsPerSec);
      if (bin < 0 || bin >= detail.length) continue;

      const tot = detail.total[bin];
      if (tot < 2) continue;

      const l = detail.low[bin];
      const m = detail.mid[bin];
      const hi = detail.high[bin];

      const barH = Math.max(2, (tot / 255) * maxAmp);
      const isPast = x < centerX;
      ctx.fillStyle = this._bandColor(l, m, hi, isPast ? 0.55 : 0.95);
      ctx.fillRect(x, midY - barH, stepPx - 0.3, barH * 2);
    }

    // 4. Main Cue Point marker (orange triangle)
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

    // 5. Hot Cue markers (colored numbered flags)
    for (let i = 0; i < deck.hotCues.length; i++) {
      const hc = deck.hotCues[i];
      if (!hc || hc.time < startTime || hc.time > endTime) continue;
      const hx = centerX + (hc.time - curTime) / trackSecPerPx;
      ctx.fillStyle = hc.color;
      ctx.fillRect(Math.round(hx), yTop, 2, laneH);

      // Flag badge
      ctx.fillRect(Math.round(hx), yTop + laneH - 13, 12, 12);
      ctx.fillStyle = '#090b10';
      ctx.font = '800 9px "JetBrains Mono", monospace';
      ctx.fillText(String(i + 1), Math.round(hx) + 3, yTop + laneH - 4);
    }

    // 6. Slip Mode Ghost Playhead (shows background timeline position!)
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

  _drawOverview(ctx, size, deck, accent) {
    const { w, h } = size;
    ctx.fillStyle = '#0a0e17';
    ctx.fillRect(0, 0, w, h);

    if (!deck.buffer || !deck.analysis) {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, h / 2, w, 1);
      return;
    }

    const { overview } = deck.analysis;
    const curTime = deck.getCurrentTime();
    const playX = (curTime / Math.max(0.01, deck.duration)) * w;
    const midY = h * 0.5;
    const maxAmp = h * 0.44;

    // Draw full overview bars
    const bins = overview.length;
    for (let x = 0; x < w; x++) {
      const bin = Math.min(bins - 1, Math.floor((x / w) * bins));
      const tot = overview.total[bin];
      const barH = Math.max(1, (tot / 255) * maxAmp);
      const isPast = x <= playX;
      ctx.fillStyle = this._bandColor(
        overview.low[bin],
        overview.mid[bin],
        overview.high[bin],
        isPast ? 0.42 : 0.92
      );
      ctx.fillRect(x, midY - barH, 1, barH * 2);
    }

    // Active loop overlay
    if (deck.loopActive && deck.loopEnd > deck.loopStart) {
      const x1 = (deck.loopStart / deck.duration) * w;
      const x2 = (deck.loopEnd / deck.duration) * w;
      ctx.fillStyle = 'rgba(0, 230, 118, 0.25)';
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
    }

    // Cue marker
    const cueX = (deck.cuePoint / deck.duration) * w;
    ctx.fillStyle = '#ff9100';
    ctx.fillRect(Math.round(cueX), 0, 1.5, h);

    // Hot Cue pins
    for (let i = 0; i < deck.hotCues.length; i++) {
      const hc = deck.hotCues[i];
      if (!hc) continue;
      const hx = (hc.time / deck.duration) * w;
      ctx.fillStyle = hc.color;
      ctx.fillRect(Math.round(hx), 0, 2, h);
    }

    // Playhead cursor
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(playX) - 1, 0, 2, h);

    // Slip Mode ghost cursor on overview
    if (deck.isSlipRunning && deck.isSlipRunning()) {
      const slipX = (deck.getSlipTime() / Math.max(0.01, deck.duration)) * w;
      ctx.fillStyle = '#ffeb3b';
      ctx.fillRect(Math.round(slipX) - 1, 0, 2, h);
    }

    // Top accent border glow on played section
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, playX, 2);
  }
}

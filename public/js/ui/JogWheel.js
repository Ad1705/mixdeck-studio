/**
 * JogWheel — Plateau vinyle / CDJ interactif haute définition (Canvas 2D).
 * Optimisé :
 * - Surface statique du plateau (couronne, dégradés, micro-sillons, hub) pré-rendue en cache offscreen
 * - Skip automatique du redessin quand la platine est en pause et qu'aucun état n'a changé
 */

export class JogWheel {
  constructor(canvas, deckAudio, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.deck = deckAudio;
    this.accent = options.accent || '#00e5ff';
    this.deckLabel = options.deckLabel || 'A';
    this.vinylMode = true;

    this.angle = 0;
    this._mode = null; // 'scratch' | 'bend' | null
    this._lastPointerAngle = 0;
    this._lastTime = 0;
    this._smoothVel = 0;
    this._bendDecayTimer = null;

    this._baseCache = document.createElement('canvas');
    this._baseCacheSize = 0;
    this._lastDrawSig = '';
    this.artworkImg = null;
    this.showArtwork = true;
    this.visualStyle = 'default'; // 'default' | 'traktor_s4mk3' | 'numark_partymix2'

    this._resize();
    this._bindEvents();
  }

  setVisualStyle(style) {
    const next = ['traktor_s4mk3', 'numark_partymix2'].includes(style) ? style : 'default';
    if (this.visualStyle === next) return;
    this.visualStyle = next;
    this._rebuildStaticBase();
    this._lastDrawSig = '';
    this.draw();
  }

  setVinylMode(enabled) {
    this.vinylMode = Boolean(enabled);
    this._lastDrawSig = '';
  }

  setArtworkUrl(url) {
    if (!url) {
      this.artworkImg = null;
      this._lastDrawSig = '';
      return;
    }
    const img = new Image();
    img.onload = () => {
      this.artworkImg = img;
      this._lastDrawSig = '';
    };
    img.onerror = () => {
      this.artworkImg = null;
    };
    img.src = url;
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const size = Math.max(160, Math.round(rect.width || 210));
    if (this.size === size && this.dpr === dpr && this._baseCacheSize === size) {
      return;
    }
    this.canvas.width = size * dpr;
    this.canvas.height = size * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.size = size;
    this.dpr = dpr;
    this._rebuildStaticBase();
    this._lastDrawSig = '';
    this.draw();
  }

  _rebuildStaticBase() {
    const s = this.size || 210;
    const dpr = this.dpr || 1;
    const cx = s / 2;
    const cy = s / 2;
    const r = s / 2 - 4;

    this._baseCache.width = s * dpr;
    this._baseCache.height = s * dpr;
    this._baseCacheSize = s;
    const ctx = this._baseCache.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, s, s);

    // 1. Outer recessed shadow
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#07090d';
    ctx.fill();

    if (this.visualStyle === 'traktor_s4mk3') {
      // TRAKTOR KONTROL S4 MK3 — Recessed black LED trough + Machined aluminum Haptic Drive platter
      // Outer matte-black bezel housing the iconic RGB LED Ring
      const bezelGrad = ctx.createRadialGradient(cx, cy, r * 0.84, cx, cy, r);
      bezelGrad.addColorStop(0, '#07080b');
      bezelGrad.addColorStop(0.7, '#151820');
      bezelGrad.addColorStop(1, '#090b0f');
      ctx.beginPath();
      ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
      ctx.fillStyle = bezelGrad;
      ctx.fill();

      // Machined dark-gunmetal aluminum platter body (inset inside LED ring)
      const platterR = r * 0.82;
      const rimMetal = ctx.createRadialGradient(cx, cy, platterR * 0.84, cx, cy, platterR);
      rimMetal.addColorStop(0, '#1c2028');
      rimMetal.addColorStop(0.55, '#464e5e');
      rimMetal.addColorStop(0.85, '#2b313c');
      rimMetal.addColorStop(1, '#12151b');
      ctx.beginPath();
      ctx.arc(cx, cy, platterR, 0, Math.PI * 2);
      ctx.fillStyle = rimMetal;
      ctx.fill();

      // Spun dark brushed-aluminum top touch surface
      const topR = r * 0.72;
      const aluGrad = ctx.createLinearGradient(cx - topR, cy - topR, cx + topR, cy + topR);
      aluGrad.addColorStop(0, '#2a2f3a');
      aluGrad.addColorStop(0.28, '#161920');
      aluGrad.addColorStop(0.52, '#343b48');
      aluGrad.addColorStop(0.78, '#14171d');
      aluGrad.addColorStop(1, '#262b35');
      ctx.beginPath();
      ctx.arc(cx, cy, topR, 0, Math.PI * 2);
      ctx.fillStyle = aluGrad;
      ctx.fill();

      // Crisp chamfer highlight ring separating knurled rim from aluminum top plate
      ctx.beginPath();
      ctx.arc(cx, cy, topR, 0, Math.PI * 2);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
      ctx.stroke();

      // Fine lathe-turned concentric aluminum grooves
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 0.85;
      for (let gr = topR * 0.36; gr < topR * 0.96; gr += 4.2) {
        ctx.beginPath();
        ctx.arc(cx, cy, gr, 0, Math.PI * 2);
        ctx.stroke();
      }
      return;
    }

    if (this.visualStyle === 'numark_partymix2') {
      // NUMARK PARTY MIX MKII — Sculpted matte-black scalloped rim + Brushed silver capacitive platter
      const rimGrad = ctx.createRadialGradient(cx, cy, r * 0.74, cx, cy, r);
      rimGrad.addColorStop(0, '#121318');
      rimGrad.addColorStop(0.65, '#1f2128');
      rimGrad.addColorStop(1, '#0b0c10');
      ctx.beginPath();
      ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
      ctx.fillStyle = rimGrad;
      ctx.fill();

      // Iconic brushed metallic silver/chrome capacitive touch top plate
      const platterR = r * 0.74;
      const chromeGrad = ctx.createLinearGradient(cx - platterR, cy - platterR, cx + platterR, cy + platterR);
      chromeGrad.addColorStop(0, '#4f5766');
      chromeGrad.addColorStop(0.22, '#9ca6b8');
      chromeGrad.addColorStop(0.45, '#596170');
      chromeGrad.addColorStop(0.66, '#bac4d4');
      chromeGrad.addColorStop(0.85, '#4c5463');
      chromeGrad.addColorStop(1, '#7f899b');
      ctx.beginPath();
      ctx.arc(cx, cy, platterR, 0, Math.PI * 2);
      ctx.fillStyle = chromeGrad;
      ctx.fill();

      // Concentric brushed-metal CD/touch grooves on silver platter
      ctx.strokeStyle = 'rgba(15, 18, 26, 0.22)';
      ctx.lineWidth = 1;
      for (let gr = platterR * 0.44; gr < platterR * 0.96; gr += 4.6) {
        ctx.beginPath();
        ctx.arc(cx, cy, gr, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Crisp specular white metallic edge ring
      ctx.beginPath();
      ctx.arc(cx, cy, platterR, 0, Math.PI * 2);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.stroke();
      return;
    }

    // Default Pioneer / Club style
    // 2. Outer metallic jog rim
    const rimGrad = ctx.createRadialGradient(cx, cy, r * 0.78, cx, cy, r);
    rimGrad.addColorStop(0, '#1c2230');
    rimGrad.addColorStop(0.5, '#2b3344');
    rimGrad.addColorStop(1, '#141821');
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // 3. Inner vinyl platter surface + concentric grooves
    const platterR = r * 0.77;
    const vinylGrad = ctx.createRadialGradient(cx - platterR * 0.25, cy - platterR * 0.25, 6, cx, cy, platterR);
    vinylGrad.addColorStop(0, '#222733');
    vinylGrad.addColorStop(0.5, '#11141c');
    vinylGrad.addColorStop(1, '#090b10');
    ctx.beginPath();
    ctx.arc(cx, cy, platterR, 0, Math.PI * 2);
    ctx.fillStyle = vinylGrad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let gr = platterR * 0.44; gr < platterR * 0.94; gr += 5.5) {
      ctx.beginPath();
      ctx.arc(cx, cy, gr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  _pointerToAngle(e) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { angle: 0, dist: 99 };
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy) / (rect.width / 2);
    return { angle: Math.atan2(dy, dx), dist };
  }

  _bindEvents() {
    const onDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (!this.deck.buffer) return;
      e.preventDefault();

      const { angle, dist } = this._pointerToAngle(e);
      if (dist > 1.04) return;

      this._lastPointerAngle = angle;
      this._lastTime = performance.now();
      this._smoothVel = 0;

      if (this.vinylMode && dist < 0.78) {
        this._mode = 'scratch';
        this.deck.startScratch();
      } else {
        this._mode = 'bend';
      }

      this._lastDrawSig = '';
      this.canvas.classList.add('grabbing');
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    const onMove = (e) => {
      if (!this._mode) return;
      const now = performance.now();
      const dt = Math.max(4, now - this._lastTime) / 1000;
      const { angle } = this._pointerToAngle(e);

      let da = angle - this._lastPointerAngle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;

      this._lastPointerAngle = angle;
      this._lastTime = now;

      const normalRadPerSec = (33.333 / 60) * Math.PI * 2;

      if (this._mode === 'scratch') {
        const rate = (da / dt) / normalRadPerSec;
        this._smoothVel = this._smoothVel * 0.4 + rate * 0.6;
        this.deck.updateScratch(this._smoothVel);
        this.angle += da;
        this._lastDrawSig = '';
      } else if (this._mode === 'bend') {
        const nudge = Math.max(-0.08, Math.min(0.08, da * 0.45));
        this.deck.setNudge(nudge);
        clearTimeout(this._bendDecayTimer);
        this._bendDecayTimer = setTimeout(() => {
          if (this._mode === 'bend') this.deck.setNudge(0);
        }, 70);
      }
    };

    const onUp = () => {
      if (this._mode === 'scratch') {
        this.deck.endScratch();
      } else if (this._mode === 'bend') {
        this.deck.setNudge(0);
      }
      this._mode = null;
      this._lastDrawSig = '';
      this.canvas.classList.remove('grabbing');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    this.canvas.addEventListener('pointerdown', onDown);

    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this._resize()).observe(this.canvas);
    }
  }

  draw(blindMode = false) {
    const deck = this.deck;
    const hasBuf = Boolean(deck.buffer);
    const curT = hasBuf ? deck.getCurrentTime() : 0;

    if (hasBuf && this._mode !== 'scratch') {
      this.angle = (curT / 1.8) * Math.PI * 2;
    }

    const bpmStr = hasBuf ? (blindMode ? '---' : deck.getEffectiveBpm().toFixed(1)) : '';
    const hasArt = Boolean(this.showArtwork && this.artworkImg && this.artworkImg.complete && this.artworkImg.naturalWidth > 0);
    const endWarn = Boolean(hasBuf && deck.isPlaying && deck.duration > 30 && (deck.duration - curT) <= 20);
    const blinkPhase = endWarn ? Math.floor(performance.now() / 280) % 2 : 0;
    const sig = `${this.visualStyle}|${hasBuf}|${Math.round(this.angle * 100)}|${bpmStr}|${deck.isPlaying}|${deck.loopActive}:${deck.loopBeats}|${deck.reverseHold}|${this.vinylMode}|${this._mode}|${hasArt}|${blinkPhase}`;
    if (sig === this._lastDrawSig) return;
    this._lastDrawSig = sig;

    const ctx = this.ctx;
    const s = this.size || 210;
    const cx = s / 2;
    const cy = s / 2;
    const r = s / 2 - 4;
    const platterR = this.visualStyle === 'traktor_s4mk3'
      ? r * 0.72
      : this.visualStyle === 'numark_partymix2'
        ? r * 0.74
        : r * 0.77;

    ctx.clearRect(0, 0, s, s);

    // 1. Blit pre-rendered static rim + vinyl/aluminum surface (single drawImage!)
    ctx.drawImage(this._baseCache, 0, 0, s, s);

    if (this.visualStyle === 'traktor_s4mk3') {
      // === TRAKTOR KONTROL S4 MK3 — HAPTIC DRIVE MOTORIZED PLATTER + RGB LED RING ===
      const deckColor = this.deckLabel === 'A' ? '#00b4ff' : '#ff7a00';
      const ringColor = this._mode === 'scratch'
        ? '#ff3b5c'
        : endWarn && blinkPhase
          ? '#ff2a4b'
          : deck.loopActive
            ? '#00e676'
            : deckColor;

      // Iconic thick outer RGB LED Haptic Ring surrounding the entire aluminum wheel
      const outerLedR = r * 0.895;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, outerLedR, 0, Math.PI * 2);
      ctx.lineWidth = 6.2;
      ctx.strokeStyle = deck.isPlaying || this._mode ? ringColor : `${deckColor}55`;
      ctx.shadowColor = ringColor;
      ctx.shadowBlur = deck.isPlaying ? 14 : 6;
      ctx.stroke();
      ctx.restore();

      // Rotating crisp white LED segment on the RGB ring (exact S4 MK3 Turntable/Jog indicator!)
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, outerLedR, this.angle - Math.PI / 2 - 0.14, this.angle - Math.PI / 2 + 0.14);
      ctx.lineWidth = 6.6;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.restore();

      // Machined vertical knurling notches around the silver-gunmetal rim
      const knurlCount = 48;
      const knurlIn = r * 0.735;
      const knurlOut = r * 0.805;
      ctx.strokeStyle = this._mode === 'bend' ? ringColor : 'rgba(226, 232, 240, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < knurlCount; i++) {
        const a = (i / knurlCount) * Math.PI * 2 + this.angle;
        ctx.moveTo(cx + Math.cos(a) * knurlIn, cy + Math.sin(a) * knurlIn);
        ctx.lineTo(cx + Math.cos(a) * knurlOut, cy + Math.sin(a) * knurlOut);
      }
      ctx.stroke();

      // Sleek brushed-aluminum position marker line (subtle white/deck LED slit)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.angle);
      ctx.beginPath();
      ctx.moveTo(0, -platterR * 0.42);
      ctx.lineTo(0, -platterR * 0.94);
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#f8fafc';
      ctx.stroke();
      ctx.restore();

      // Compact matte-black Native Instruments center hub (real S4 MK3 OLED is above the jog)
      const hubR = platterR * 0.41;
      ctx.beginPath();
      ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
      ctx.fillStyle = '#090b0f';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = deck.isPlaying ? ringColor : 'rgba(255,255,255,0.22)';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (!hasBuf) {
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.font = '800 11px "Inter", system-ui, sans-serif';
        ctx.fillText(`DECK ${this.deckLabel}`, cx, cy - 5);
        ctx.font = '600 8px "Inter", system-ui, sans-serif';
        ctx.fillStyle = deckColor;
        ctx.fillText('HAPTIC', cx, cy + 8);
      } else {
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 13px "JetBrains Mono", monospace';
        ctx.fillText(bpmStr, cx, cy - 6);
        ctx.fillStyle = ringColor;
        ctx.font = '700 8px "Inter", system-ui, sans-serif';
        const status = this._mode === 'scratch'
          ? 'SCRATCH'
          : deck.loopActive
            ? `LOOP ${deck.loopBeats}`
            : this.vinylMode
              ? 'TT · HAPTIC'
              : 'JOG MODE';
        ctx.fillText(status, cx, cy + 8);
      }
      return;
    }

    if (this.visualStyle === 'numark_partymix2') {
      // === NUMARK PARTY MIX MKII — SCALLOPED RIM + CHROME TOUCH PLATTER + RED ACCENT ===
      const numScallops = 16;
      const scallopR = r * 0.87;
      for (let i = 0; i < numScallops; i++) {
        const a = (i / numScallops) * Math.PI * 2 + this.angle;
        const sx = cx + Math.cos(a) * scallopR;
        const sy = cy + Math.sin(a) * scallopR;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(3.2, r * 0.048), 0, Math.PI * 2);
        ctx.fillStyle = this._mode === 'bend' ? '#ff2244' : '#090a0e';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.stroke();
      }

      // Signature Numark Red / Cyan glowing perimeter LED ring around the chrome platter
      const ledR = r * 0.765;
      const ledCol = this._mode === 'scratch'
        ? '#ff1744'
        : deck.loopActive
          ? '#00e676'
          : deck.isPlaying
            ? (this.deckLabel === 'A' ? '#ff2244' : '#00e5ff')
            : 'rgba(229, 25, 55, 0.42)';
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, ledR, 0, Math.PI * 2);
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = ledCol;
      ctx.shadowColor = ledCol;
      ctx.shadowBlur = deck.isPlaying ? 10 : 3;
      ctx.stroke();
      ctx.restore();

      // Rotating crisp red/black scratch marker needle on the chrome platter
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.angle);
      ctx.beginPath();
      ctx.moveTo(0, -platterR * 0.44);
      ctx.lineTo(0, -platterR * 0.94);
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#e51937';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -platterR * 0.88, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();

      // Glossy piano-black Numark central cap with crimson ring
      const hubR = platterR * 0.44;
      const capGrad = ctx.createRadialGradient(cx - hubR * 0.3, cy - hubR * 0.3, 2, cx, cy, hubR);
      capGrad.addColorStop(0, '#272a33');
      capGrad.addColorStop(0.55, '#0f1015');
      capGrad.addColorStop(1, '#050608');
      ctx.beginPath();
      ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
      ctx.fillStyle = capGrad;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = deck.isPlaying ? '#e51937' : 'rgba(229, 25, 55, 0.55)';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (!hasBuf) {
        ctx.fillStyle = '#e51937';
        ctx.font = '800 10px "Inter", system-ui, sans-serif';
        ctx.fillText('NUMARK', cx, cy - 5);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = '600 8px "Inter", system-ui, sans-serif';
        ctx.fillText(`DECK ${this.deckLabel === 'A' ? '1' : '2'}`, cx, cy + 8);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 13px "JetBrains Mono", monospace';
        ctx.fillText(bpmStr, cx, cy - 6);
        ctx.fillStyle = '#ff4d6a';
        ctx.font = '700 8.5px "Inter", system-ui, sans-serif';
        ctx.fillText(this._mode === 'scratch' ? 'SCRATCH' : deck.loopActive ? `LOOP ${deck.loopBeats}` : 'TOUCH', cx, cy + 8);
      }
      return;
    }

    // 2. Rotating grip dimples (Default / Pioneer / Club style)
    const numDimples = 36;
    const dimpleR = r * 0.9;
    ctx.fillStyle = this._mode === 'bend' ? this.accent : 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    for (let i = 0; i < numDimples; i++) {
      const a = (i / numDimples) * Math.PI * 2 + this.angle;
      const dx = cx + Math.cos(a) * dimpleR;
      const dy = cy + Math.sin(a) * dimpleR;
      ctx.moveTo(dx + 1.5, dy);
      ctx.arc(dx, dy, 1.5, 0, Math.PI * 2);
    }
    ctx.fill();

    // 3. LED Ring + track progress arc
    const ledR = r * 0.805;
    ctx.beginPath();
    ctx.arc(cx, cy, ledR, 0, Math.PI * 2);
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = this._mode === 'scratch'
      ? '#ff3b5c'
      : deck.loopActive
        ? '#00e676'
        : deck.isPlaying
          ? this.accent
          : 'rgba(255,255,255,0.14)';
    ctx.stroke();

    if (hasBuf && deck.duration > 0) {
      const progress = curT / deck.duration;
      ctx.beginPath();
      ctx.arc(cx, cy, ledR, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.stroke();
    }

    // 4. Rotating platter needle marker
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.angle);

    ctx.beginPath();
    ctx.moveTo(0, -platterR * 0.42);
    ctx.lineTo(0, -platterR * 0.94);
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = this.accent;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -platterR * 0.88, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // 5. Center CDJ LCD Hub (with optional rotating Album Artwork from ID3/FLAC)
    const hubR = platterR * 0.42;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
    ctx.fillStyle = '#0d111a';
    ctx.fill();

    if (hasArt) {
      ctx.clip();
      ctx.translate(cx, cy);
      ctx.rotate(this.angle);
      ctx.drawImage(this.artworkImg, -hubR, -hubR, hubR * 2, hubR * 2);
      ctx.rotate(-this.angle);
      // Translucent dark veil so BPM stays crystal clear over bright album covers
      ctx.fillStyle = 'rgba(7, 10, 18, 0.58)';
      ctx.fillRect(-hubR, -hubR, hubR * 2, hubR * 2);
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = deck.isPlaying ? this.accent : 'rgba(255,255,255,0.2)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!hasBuf) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = '700 13px "Inter", system-ui, sans-serif';
      ctx.fillText(`PLATINE ${this.deckLabel}`, cx, cy - 6);
      ctx.font = '500 9px "Inter", system-ui, sans-serif';
      ctx.fillText('CHARGER PISTE', cx, cy + 10);
    } else {
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.fillText(bpmStr, cx, cy - 8);

      ctx.fillStyle = this.accent;
      ctx.font = '600 9px "Inter", system-ui, sans-serif';
      const status = this._mode === 'scratch'
        ? 'SCRATCH'
        : deck.loopActive
          ? `LOOP ${deck.loopBeats}B`
          : deck.reverseHold
            ? 'REVERSE'
            : this.vinylMode
              ? 'VINYL'
              : 'CDJ';
      ctx.fillText(status, cx, cy + 9);
    }
  }
}

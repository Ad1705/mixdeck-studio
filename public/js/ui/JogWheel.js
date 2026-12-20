/**
 * JogWheel — Plateau vinyle / CDJ interactif haute définition (Canvas 2D).
 * - Zone centrale (vinyle) en mode Vinyle : glisser pour scratcher (avant/arrière) ou caler un cue
 * - Couronne extérieure : glisser pour faire du Pitch Bend (accélérer/ralentir temporairement pour caler le tempo)
 * - Affichage LCD central : position de l'aiguille, anneau LED progressif, statut CUE/LOOP
 */

export class JogWheel {
  constructor(canvas, deckAudio, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.deck = deckAudio;
    this.accent = options.accent || '#00e5ff';
    this.deckLabel = options.deckLabel || 'A';
    this.vinylMode = true;

    this.angle = 0; // radians
    this._mode = null; // 'scratch' | 'bend' | null
    this._lastPointerAngle = 0;
    this._lastTime = 0;
    this._smoothVel = 0;
    this._bendDecayTimer = null;

    this._resize();
    this._bindEvents();
  }

  setVinylMode(enabled) {
    this.vinylMode = Boolean(enabled);
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const size = Math.max(160, Math.round(rect.width || 210));
    this.canvas.width = size * dpr;
    this.canvas.height = size * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.size = size;
  }

  _pointerToAngle(e) {
    const rect = this.canvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy) / (rect.width / 2); // 0..1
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

      // Inner platter (< 0.78 radius) with Vinyl Mode = SCRATCH; outer metallic ring = PITCH BEND
      if (this.vinylMode && dist < 0.78) {
        this._mode = 'scratch';
        this.deck.startScratch();
      } else {
        this._mode = 'bend';
      }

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

      // 33.3 RPM = ~3.49 rad/s => normal 1.0x speed
      const normalRadPerSec = (33.333 / 60) * Math.PI * 2;

      if (this._mode === 'scratch') {
        const rate = (da / dt) / normalRadPerSec;
        this._smoothVel = this._smoothVel * 0.4 + rate * 0.6;
        this.deck.updateScratch(this._smoothVel);
        this.angle += da;
      } else if (this._mode === 'bend') {
        // Outer ring pitch bend: push forward (+nudge) or drag back (-nudge)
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
      this.canvas.classList.remove('grabbing');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    this.canvas.addEventListener('pointerdown', onDown);

    // Resize observer for crisp responsive rendering
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this._resize()).observe(this.canvas);
    }
  }

  /**
   * Appelé à 60fps dans la boucle d'animation principale.
   */
  draw(blindMode = false) {
    const ctx = this.ctx;
    const s = this.size || 210;
    const cx = s / 2;
    const cy = s / 2;
    const r = s / 2 - 4;

    ctx.clearRect(0, 0, s, s);

    // Sync angle to track playback time (33 1/3 RPM = 1.8s per revolution)
    if (this.deck.buffer && this._mode !== 'scratch') {
      const t = this.deck.getCurrentTime();
      this.angle = (t / 1.8) * Math.PI * 2;
    }

    // 1. Outer recessed ring shadow
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#090b10';
    ctx.fill();

    // 2. Outer metallic jog rim (Pitch Bend zone)
    const rimGrad = ctx.createRadialGradient(cx, cy, r * 0.78, cx, cy, r);
    rimGrad.addColorStop(0, '#1c2230');
    rimGrad.addColorStop(0.5, '#2b3344');
    rimGrad.addColorStop(1, '#141821');
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Rim grip dimples rotating slightly with platter
    const numDimples = 36;
    const dimpleR = r * 0.9;
    for (let i = 0; i < numDimples; i++) {
      const a = (i / numDimples) * Math.PI * 2 + this.angle;
      const dx = cx + Math.cos(a) * dimpleR;
      const dy = cy + Math.sin(a) * dimpleR;
      ctx.beginPath();
      ctx.arc(dx, dy, 1.5, 0, Math.PI * 2);
      ctx.fillStyle = this._mode === 'bend' ? this.accent : 'rgba(255,255,255,0.22)';
      ctx.fill();
    }

    // 3. LED Ring around platter (glows when playing / scratching / looping)
    const ledR = r * 0.805;
    ctx.beginPath();
    ctx.arc(cx, cy, ledR, 0, Math.PI * 2);
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = this._mode === 'scratch'
      ? '#ff3b5c'
      : this.deck.loopActive
        ? '#00e676'
        : this.deck.isPlaying
          ? this.accent
          : 'rgba(255,255,255,0.14)';
    ctx.stroke();

    // Progress arc on LED ring
    if (this.deck.buffer && this.deck.duration > 0) {
      const progress = this.deck.getCurrentTime() / this.deck.duration;
      ctx.beginPath();
      ctx.arc(cx, cy, ledR, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.65;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 4. Inner Vinyl Platter surface
    const platterR = r * 0.77;
    const vinylGrad = ctx.createRadialGradient(cx - platterR * 0.25, cy - platterR * 0.25, 6, cx, cy, platterR);
    vinylGrad.addColorStop(0, '#222733');
    vinylGrad.addColorStop(0.5, '#11141c');
    vinylGrad.addColorStop(1, '#090b10');
    ctx.beginPath();
    ctx.arc(cx, cy, platterR, 0, Math.PI * 2);
    ctx.fillStyle = vinylGrad;
    ctx.fill();

    // Vinyl concentric micro-grooves
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let gr = platterR * 0.44; gr < platterR * 0.94; gr += 5.5) {
      ctx.beginPath();
      ctx.arc(cx, cy, gr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rotating vinyl specular sheen
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.angle);
    const sheen = ctx.createLinearGradient(-platterR, -platterR, platterR, platterR);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.05)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0.05)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.arc(0, 0, platterR, 0, Math.PI * 2);
    ctx.fillStyle = sheen;
    ctx.fill();

    // Rotating position marker line (like Serato / CDJ platter needle)
    ctx.beginPath();
    ctx.moveTo(0, -platterR * 0.42);
    ctx.lineTo(0, -platterR * 0.94);
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = this.accent;
    ctx.stroke();

    // Small white tip on needle
    ctx.beginPath();
    ctx.arc(0, -platterR * 0.88, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // 5. Center CDJ LCD Hub
    const hubR = platterR * 0.42;
    ctx.beginPath();
    ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
    ctx.fillStyle = '#0d111a';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = this.deck.isPlaying ? this.accent : 'rgba(255,255,255,0.2)';
    ctx.stroke();

    // Center LCD text
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!this.deck.buffer) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = '700 13px "Inter", system-ui, sans-serif';
      ctx.fillText(`PLATINE ${this.deckLabel}`, cx, cy - 6);
      ctx.font = '500 9px "Inter", system-ui, sans-serif';
      ctx.fillText('CHARGER PISTE', cx, cy + 10);
    } else {
      const bpmText = blindMode ? '---' : this.deck.getEffectiveBpm().toFixed(1);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.fillText(bpmText, cx, cy - 8);

      ctx.fillStyle = this.accent;
      ctx.font = '600 9px "Inter", system-ui, sans-serif';
      const status = this._mode === 'scratch'
        ? 'SCRATCH'
        : this.deck.loopActive
          ? `LOOP ${this.deck.loopBeats}B`
          : this.deck.reverseHold
            ? 'REVERSE'
            : this.vinylMode
              ? 'VINYL'
              : 'CDJ';
      ctx.fillText(status, cx, cy + 9);
    }
  }
}

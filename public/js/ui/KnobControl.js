/**
 * KnobControl — Potentiomètre rotatif style console DJ (Pioneer DJM).
 * - Glisser verticalement pour tourner (Shift pour réglage fin)
 * - Molette souris supportée
 * - Double-clic pour remettre à la valeur par défaut (cran central)
 * - Affichage d'un arc LED unipolaire ou bipolaire
 */

export class KnobControl {
  constructor(element, options = {}) {
    this.el = element;
    this.min = options.min ?? -1;
    this.max = options.max ?? 1;
    this.defaultValue = options.defaultValue ?? 0;
    this.value = options.initialValue ?? this.defaultValue;
    this.bipolar = options.bipolar ?? (this.min < 0 && this.max > 0);
    this.accent = options.accent || '#00e5ff';
    this.accentNeg = options.accentNeg || this.accent;
    this.size = options.size || 46;
    this.label = options.label || '';
    this.onChange = options.onChange || (() => {});

    this._dragging = false;
    this._startY = 0;
    this._startVal = this.value;

    this._render();
    this._bindEvents();
    this.updateVisual();
  }

  _render() {
    const s = this.size;
    const cx = s / 2;
    const cy = s / 2;
    const r = s / 2 - 4;

    this.el.classList.add('dj-knob-wrap');
    this.el.innerHTML = `
      <div class="dj-knob-body" style="width:${s}px;height:${s}px" title="${this.label} (Double-clic pour réinitialiser)">
        <svg class="dj-knob-svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
          <path class="knob-track" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="3" stroke-linecap="round"
                d="${this._arcPath(cx, cy, r, -135, 135)}"/>
          <path class="knob-arc" fill="none" stroke="${this.accent}" stroke-width="3.2" stroke-linecap="round" d=""/>
        </svg>
        <div class="dj-knob-cap">
          <div class="dj-knob-pointer"></div>
        </div>
      </div>
      ${this.label ? `<span class="dj-knob-label">${this.label}</span>` : ''}
    `;

    this._body = this.el.querySelector('.dj-knob-body');
    this._cap = this.el.querySelector('.dj-knob-cap');
    this._arc = this.el.querySelector('.knob-arc');
    this._labelEl = this.el.querySelector('.dj-knob-label');
    this._cx = cx;
    this._cy = cy;
    this._r = r;
  }

  setLabel(text) {
    this.label = text || '';
    if (this._labelEl) this._labelEl.textContent = this.label;
    if (this._body) this._body.title = `${this.label} (Double-clic pour réinitialiser)`;
  }

  _polarToCartesian(cx, cy, r, angleDeg) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  }

  _arcPath(cx, cy, r, startAngle, endAngle) {
    if (Math.abs(endAngle - startAngle) < 0.5) return '';
    const start = this._polarToCartesian(cx, cy, r, startAngle);
    const end = this._polarToCartesian(cx, cy, r, endAngle);
    const sweep = endAngle > startAngle ? 1 : 0;
    const largeArc = Math.abs(endAngle - startAngle) > 180 ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  }

  setValue(val, emit = false) {
    const clamped = Math.max(this.min, Math.min(this.max, val));
    if (Math.abs(clamped - this.value) < 1e-5 && !emit) return;
    this.value = clamped;
    this.updateVisual();
    if (emit) this.onChange(this.value);
  }

  updateVisual() {
    const norm = (this.value - this.min) / (this.max - this.min); // 0..1
    const angle = -135 + norm * 270;
    this._cap.style.transform = `rotate(${angle.toFixed(1)}deg)`;

    if (this.bipolar) {
      const zeroNorm = (0 - this.min) / (this.max - this.min);
      const zeroAngle = -135 + zeroNorm * 270;
      const color = this.value < 0 ? this.accentNeg : this.accent;
      this._arc.setAttribute('stroke', color);
      this._arc.setAttribute('d', this._arcPath(this._cx, this._cy, this._r, zeroAngle, angle));
    } else {
      this._arc.setAttribute('stroke', this.accent);
      this._arc.setAttribute('d', this._arcPath(this._cx, this._cy, this._r, -135, angle));
    }
  }

  _bindEvents() {
    const onDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      this._dragging = true;
      this._startY = e.clientY ?? e.touches?.[0]?.clientY ?? 0;
      this._startVal = this.value;
      this._body.classList.add('active');
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    const onMove = (e) => {
      if (!this._dragging) return;
      const y = e.clientY;
      const dy = this._startY - y;
      const sensitivity = e.shiftKey ? 420 : 140;
      const span = this.max - this.min;
      let next = this._startVal + (dy / sensitivity) * span;

      // Gentle magnetic center detent for bipolar knobs
      if (this.bipolar && Math.abs(next) < span * 0.025 && Math.abs(dy) > 2) {
        next = 0;
      }
      this.setValue(next, true);
    };

    const onUp = () => {
      this._dragging = false;
      this._body.classList.remove('active');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    this._body.addEventListener('pointerdown', onDown);

    this._body.addEventListener('dblclick', (e) => {
      e.preventDefault();
      this.setValue(this.defaultValue, true);
    });

    this._body.addEventListener('wheel', (e) => {
      e.preventDefault();
      const step = (this.max - this.min) * (e.shiftKey ? 0.015 : 0.05);
      const delta = e.deltaY < 0 ? step : -step;
      let next = this.value + delta;
      if (this.bipolar && Math.abs(next) < (this.max - this.min) * 0.02) next = 0;
      this.setValue(next, true);
    }, { passive: false });
  }
}

/**
 * VUMeter — VU-mètre LED segmenté temps réel avec maintien de crête (Peak Hold).
 * Optimisé : n'écrit dans le DOM que lorsque le nombre de LEDs actives ou la crête change.
 */
export class VUMeter {
  constructor(container, segments = 14) {
    this.container = container;
    this.segments = segments;
    this.peak = 0;
    this.peakHoldFrames = 0;
    this._leds = [];
    this._lastActive = -1;
    this._lastPeakIdx = -2;
    this._build();
  }

  _build() {
    this.container.classList.add('vu-meter');
    this.container.innerHTML = '';
    for (let i = this.segments - 1; i >= 0; i--) {
      const led = document.createElement('div');
      led.className = 'vu-led';
      const ratio = i / (this.segments - 1);
      if (ratio >= 0.86) led.dataset.zone = 'red';
      else if (ratio >= 0.64) led.dataset.zone = 'amber';
      else led.dataset.zone = 'green';
      this.container.appendChild(led);
      this._leds[i] = led;
    }
  }

  update(level) {
    const safeLevel = Number.isFinite(level) && level > 0 ? level : 0;
    const norm = Math.max(0, Math.min(1, Math.pow(safeLevel, 0.65)));
    if (norm >= this.peak) {
      this.peak = norm;
      this.peakHoldFrames = 24;
    } else if (this.peakHoldFrames > 0) {
      this.peakHoldFrames--;
    } else {
      this.peak = Math.max(0, this.peak - 0.025);
    }

    const activeCount = Math.round(norm * this.segments);
    const peakIndex = this.peak > 0.05
      ? Math.min(this.segments - 1, Math.round(this.peak * this.segments) - 1)
      : -1;

    // Fast path: zero DOM writes if LED state is identical to previous frame
    if (activeCount === this._lastActive && peakIndex === this._lastPeakIdx) {
      return;
    }
    this._lastActive = activeCount;
    this._lastPeakIdx = peakIndex;

    for (let i = 0; i < this.segments; i++) {
      const isLit = i < activeCount || i === peakIndex;
      this._leds[i].classList.toggle('lit', isLit);
    }
  }
}

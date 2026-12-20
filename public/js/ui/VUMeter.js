/**
 * VUMeter — VU-mètre LED segmenté temps réel avec maintien de crête (Peak Hold).
 */
export class VUMeter {
  constructor(container, segments = 14) {
    this.container = container;
    this.segments = segments;
    this.peak = 0;
    this.peakHoldFrames = 0;
    this._leds = [];
    this._build();
  }

  _build() {
    this.container.classList.add('vu-meter');
    this.container.innerHTML = '';
    // Top segment is index segments-1 (red clip), bottom is 0 (green)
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
    // Convert linear amplitude to perceptual meter ratio (0..1)
    const norm = Math.max(0, Math.min(1, Math.pow(level, 0.65)));
    if (norm >= this.peak) {
      this.peak = norm;
      this.peakHoldFrames = 24;
    } else if (this.peakHoldFrames > 0) {
      this.peakHoldFrames--;
    } else {
      this.peak = Math.max(0, this.peak - 0.025);
    }

    const activeCount = Math.round(norm * this.segments);
    const peakIndex = Math.min(this.segments - 1, Math.round(this.peak * this.segments) - 1);

    for (let i = 0; i < this.segments; i++) {
      const isLit = i < activeCount || (i === peakIndex && this.peak > 0.05);
      this._leds[i].classList.toggle('lit', isLit);
    }
  }
}

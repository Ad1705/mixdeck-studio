/**
 * MixCoach — Analyseur de Transitions en direct ("Note de Mix") + Jauge Ambiance Dancefloor.
 * Tourne à 4 Hz (coût CPU quasi nul) pour détecter :
 * - Conflits de double-basses (2 pistes audibles avec LOW > -0.35 non killés)
 * - Bass Swaps propres & transitions harmoniques Camelot en phase
 * - Blancs sonores (> 2.5s) et saturations Master (clipping)
 * Fournit un score en direct (0..100), des conseils actionnables et une jauge d'ambiance club.
 */

import { CamelotHelper } from '../audio/CamelotHelper.js';

export class MixCoach {
  constructor(app) {
    this.app = app;
    this.score = 100;
    this.crowdEnergy = 72; // 0..100
    this.hasStartedMixing = false;
    this.events = []; // { time, type: 'good'|'warn'|'bad', text, delta }
    this.stats = {
      cleanTransitions: 0,
      bassClashes: 0,
      silenceGaps: 0,
      clips: 0,
      harmonicMatches: 0,
    };

    this._lastTickMs = 0;
    this._clashAccum = 0;
    this._silenceAccum = 0;
    this._cleanMixAccum = 0;
    this._inTransition = false;
    this._lastAlertType = '';
    this._lastAlertMs = 0;

    this._badgeScoreEl = document.getElementById('coach-score-val');
    this._crowdFillEl = document.getElementById('crowd-meter-fill');
    this._crowdValEl = document.getElementById('crowd-meter-val');
    this._crowdStateEl = document.getElementById('crowd-meter-state');

    this._initModal();
  }

  _initModal() {
    this.modal = document.getElementById('coach-report-modal');
    const openBtn = document.getElementById('btn-mix-coach');
    const closeBtn = document.getElementById('btn-close-coach-report');
    const resetBtn = document.getElementById('btn-reset-coach');

    if (openBtn && this.modal) {
      openBtn.addEventListener('click', () => {
        this.renderReport();
        this.modal.classList.remove('hidden');
      });
    }
    if (closeBtn && this.modal) {
      closeBtn.addEventListener('click', () => this.modal.classList.add('hidden'));
    }
    if (this.modal) {
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.modal.classList.add('hidden');
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.reset();
        this.renderReport();
      });
    }
  }

  reset() {
    this.score = 100;
    this.crowdEnergy = 72;
    this.hasStartedMixing = false;
    this.events = [];
    this.stats = { cleanTransitions: 0, bassClashes: 0, silenceGaps: 0, clips: 0, harmonicMatches: 0 };
    this._clashAccum = 0;
    this._silenceAccum = 0;
    this._cleanMixAccum = 0;
    this._inTransition = false;
    this._updateHud();
  }

  _logEvent(type, text, delta) {
    const now = performance.now();
    if (this._lastAlertType === type && now - this._lastAlertMs < 4500) return;
    this._lastAlertType = type;
    this._lastAlertMs = now;
    const stamp = new Date().toTimeString().slice(0, 8);
    this.events.unshift({ time: stamp, type, text, delta });
    if (this.events.length > 40) this.events.pop();
  }

  tick(nowMs) {
    const coachOn = this.app.features?.isEnabled('mixCoach');
    const crowdOn = this.app.features?.isEnabled('crowdMeter');
    if (!coachOn && !crowdOn) return;
    if (nowMs - this._lastTickMs < 250) return; // 4 Hz
    const dt = Math.min(0.5, (nowMs - this._lastTickMs) / 1000);
    this._lastTickMs = nowMs;

    const dA = this.app.engine.deckA;
    const dB = this.app.engine.deckB;
    const audA = dA.isPlaying && !dA.cuePreviewing && (dA.channelFader * dA.crossfaderGainVal) > 0.28;
    const audB = dB.isPlaying && !dB.cuePreviewing && (dB.channelFader * dB.crossfaderGainVal) > 0.28;

    if (audA || audB) {
      this.hasStartedMixing = true;
      this._silenceAccum = 0;
    }

    if (!this.hasStartedMixing) {
      this._updateHud();
      return;
    }

    // 1. Silence gap detection
    if (!audA && !audB) {
      this._silenceAccum += dt;
      this.crowdEnergy = Math.max(10, this.crowdEnergy - dt * 4.5);
      if (this._silenceAccum >= 2.8) {
        this._silenceAccum = 0;
        this.stats.silenceGaps++;
        this.score = Math.max(20, this.score - 6);
        this._logEvent('bad', 'Blanc sonore détecté (> 2,5 s) — enchaînez avant la fin de la piste !', -6);
      }
      this._updateHud();
      return;
    }

    // 2. Master Clipping check
    const m = this.app.engine.getMasterMeterLevels();
    if (Math.max(m.left, m.right) > 1.08) {
      this.stats.clips++;
      this.score = Math.max(20, this.score - 2);
      this.crowdEnergy = Math.max(15, this.crowdEnergy - 1.5);
      this._logEvent('warn', 'Saturation Master (Zone Rouge) — baissez légèrement TRIM ou les faders.', -2);
    }

    // 3. Simultaneous mixing / Transition analysis
    if (audA && audB) {
      this._inTransition = true;
      const lowAOn = !dA.eqKills.low && dA.eqValues.low > -0.35 && dA.stemEnabled.bass;
      const lowBOn = !dB.eqKills.low && dB.eqValues.low > -0.35 && dB.stemEnabled.bass;

      const bpmDiff = Math.abs(dA.getEffectiveBpm() - dB.getEffectiveBpm());
      let phaseDiff = Math.abs(dB.getBeatPhase() - dA.getBeatPhase());
      if (phaseDiff > 0.5) phaseDiff = 1 - phaseDiff;

      if (lowAOn && lowBOn) {
        this._clashAccum += dt;
        this.crowdEnergy = Math.max(20, this.crowdEnergy - dt * 3.0);
        if (this._clashAccum >= 2.2) {
          this._clashAccum = 0;
          this.stats.bassClashes++;
          this.score = Math.max(20, this.score - 5);
          this._logEvent('warn', 'Conflit de double-basses (LOW A + B ensemble) — coupez une basse !', -5);
        }
      } else {
        this._clashAccum = Math.max(0, this._clashAccum - dt);
        if (bpmDiff <= 0.6 && phaseDiff <= 0.16) {
          this._cleanMixAccum += dt;
          this.crowdEnergy = Math.min(100, this.crowdEnergy + dt * 3.8);
          if (this._cleanMixAccum >= 3.0) {
            this._cleanMixAccum = 0;
            this.stats.cleanTransitions++;
            const harmonic = CamelotHelper.isCompatible(dA.trackMeta?.key, dB.trackMeta?.key);
            if (harmonic) this.stats.harmonicMatches++;
            const bonus = harmonic ? 4 : 2;
            this.score = Math.min(100, this.score + bonus);
            this._logEvent(
              'good',
              harmonic
                ? 'Superbe transition calée + harmonie Camelot + gestion des basses propre !'
                : 'Belle transition calée en phase sans conflit de basses !',
              bonus
            );
          }
        } else if (bpmDiff > 1.5) {
          this.crowdEnergy = Math.max(20, this.crowdEnergy - dt * 2.5);
        }
      }
    } else {
      // Single track playing nicely: gentle steady vibe
      this._inTransition = false;
      this._clashAccum = 0;
      this._cleanMixAccum = 0;
      this.crowdEnergy = Math.min(88, Math.max(45, this.crowdEnergy + dt * 0.4));
    }

    this._updateHud();
  }

  _updateHud() {
    const s = Math.round(this.score);
    if (this._badgeScoreEl && this._badgeScoreEl._last !== s) {
      this._badgeScoreEl._last = s;
      this._badgeScoreEl.textContent = `${s}`;
    }

    const c = Math.round(this.crowdEnergy);
    if (this._crowdFillEl && this._crowdFillEl._last !== c) {
      this._crowdFillEl._last = c;
      this._crowdFillEl.style.width = `${c}%`;
      const color = c >= 75 ? '#00e676' : c >= 45 ? '#ffab00' : '#ff3b5c';
      this._crowdFillEl.style.background = color;
      if (this._crowdValEl) this._crowdValEl.textContent = `${c}%`;
      if (this._crowdStateEl) {
        this._crowdStateEl.textContent = c >= 85 ? '🔥 EN FEU' : c >= 65 ? '⚡ DANSE' : c >= 40 ? '🎵 WARM-UP' : '❄️ FROID';
      }
    }
  }

  renderReport() {
    const body = document.getElementById('coach-report-body');
    if (!body) return;

    const s = Math.round(this.score);
    const grade = s >= 90 ? 'S — Prêt pour le club !' : s >= 75 ? 'A — Très bon set' : s >= 55 ? 'B — En progrès' : 'C — Continuez à pratiquer';
    const gradeColor = s >= 80 ? '#00e676' : s >= 60 ? '#ffab00' : '#ff3b5c';

    const tips = [];
    if (this.stats.bassClashes > 0) tips.push('Pensez à couper les graves (LOW ou bouton K) de la piste entrante avant de monter son fader.');
    if (this.stats.silenceGaps > 0) tips.push('Lancez la piste suivante sur l\'Outro (ou posez une boucle 4 temps) pour éviter tout blanc.');
    if (this.stats.clips > 0) tips.push('Gardez les VU-mètres Master dans le vert/ambre (évitez la zone rouge).');
    if (tips.length === 0) tips.push('Excellente propreté sonore ! Testez le Mode Aveugle (🎧) pour perfectionner votre calage à l\'oreille.');

    const logHtml = this.events.length === 0
      ? '<div class="usb-empty">Lancez deux pistes et faites une transition pour voir l\'analyse détaillée apparaître ici.</div>'
      : this.events.map((ev) => `
          <div class="coach-ev-row coach-ev-${ev.type}">
            <span class="mono">${ev.time}</span>
            <span>${ev.text}</span>
            <strong class="mono">${ev.delta > 0 ? `+${ev.delta}` : ev.delta}</strong>
          </div>
        `).join('');

    body.innerHTML = `
      <div class="coach-summary-grid">
        <div class="coach-kpi">
          <span class="readout-label">NOTE DU MIX</span>
          <strong class="mono" style="font-size:26px;color:${gradeColor}">${s}/100</strong>
          <span style="font-size:11px;color:${gradeColor}">${grade}</span>
        </div>
        <div class="coach-kpi">
          <span class="readout-label">TRANSITIONS PROPRES</span>
          <strong class="mono" style="color:#00e676">${this.stats.cleanTransitions}</strong>
          <span>dont ${this.stats.harmonicMatches} harmonique(s)</span>
        </div>
        <div class="coach-kpi">
          <span class="readout-label">DOUBLE-BASSES</span>
          <strong class="mono" style="color:${this.stats.bassClashes ? '#ffab00' : '#00e676'}">${this.stats.bassClashes}</strong>
          <span>conflits détectés</span>
        </div>
        <div class="coach-kpi">
          <span class="readout-label">BLANCS / CLIPS</span>
          <strong class="mono" style="color:${(this.stats.silenceGaps + this.stats.clips) ? '#ff3b5c' : '#00e676'}">${this.stats.silenceGaps} / ${this.stats.clips}</strong>
          <span>coupures / saturations</span>
        </div>
      </div>

      <div class="usb-panel">
        <h3>Conseils personnalisés pour votre prochaine soirée</h3>
        <ul class="dj-steps">${tips.map((t) => `<li>${t}</li>`).join('')}</ul>
      </div>

      <div class="usb-panel">
        <h3>Journal des transitions analysées</h3>
        <div class="sc-results-list">${logHtml}</div>
      </div>
    `;
  }
}

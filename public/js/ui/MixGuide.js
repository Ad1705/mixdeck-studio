/**
 * MixGuide — Assistant de Transition en direct sur la Waveform ("Mix Cue Guide").
 * Analyse les deux platines A & B à 5 Hz (coût CPU quasi nul) pour indiquer :
 * - Dans combien de mesures lancer la piste entrante (calé sur phrase de 8 mesures ou Outro)
 * - Si les BPM ou la phase sont à ajuster
 * - Quand couper les basses entrantes et effectuer le Bass Swap
 * Masqué automatiquement en Mode Aveugle ou si désactivé dans ⚙️ Options.
 */

import { CamelotHelper } from '../audio/CamelotHelper.js';

export class MixGuide {
  constructor(app) {
    this.app = app;
    this._barEl = document.getElementById('mix-guide-bar');
    this._iconEl = document.getElementById('mix-guide-icon');
    this._textEl = document.getElementById('mix-guide-text');
    this._pillEl = document.getElementById('mix-guide-pill');
    this._lastMs = 0;
    this._lastSig = '';
  }

  _render(tone, icon, text, pill) {
    if (!this._barEl) return;
    const sig = `${tone}|${text}|${pill}`;
    if (sig === this._lastSig) return;
    this._lastSig = sig;
    this._barEl.dataset.tone = tone;
    if (this._iconEl) this._iconEl.textContent = icon;
    if (this._textEl) this._textEl.textContent = text;
    if (this._pillEl) this._pillEl.textContent = pill;
  }

  tick(nowMs) {
    if (!this._barEl) return;
    if (!this.app.features?.isEnabled('mixCueGuide')) return;
    if (nowMs - this._lastMs < 200) return; // 5 Hz
    this._lastMs = nowMs;

    if (this.app.blindMode) {
      this._render('idle', '🎧', 'Mode Aveugle actif — Assistant masqué pour votre entraînement à l\'oreille.', 'AVEUGLE');
      return;
    }

    const dA = this.app.engine.deckA;
    const dB = this.app.engine.deckB;

    if (!dA.buffer && !dB.buffer) {
      this._render('idle', '🧭', 'Chargez deux pistes sur les Platines A & B pour activer l\'Assistant de Transition.', 'PRÊT');
      return;
    }

    const pA = dA.isPlaying && !dA.cuePreviewing;
    const pB = dB.isPlaying && !dB.cuePreviewing;

    // Neither playing
    if (!pA && !pB) {
      this._render('idle', '🧭', 'Lancez la Platine A (PLAY ou touche Q) puis préparez la Platine B (baissez LOW B avant de la lancer).', 'ÉTAPE 1');
      return;
    }

    // One deck playing -> guide cueing & phrase launch for incoming deck
    if (pA !== pB) {
      const lead = pA ? dA : dB;
      const inc = pA ? dB : dA;
      const leadId = pA ? 'A' : 'B';
      const incId = pA ? 'B' : 'A';

      if (!inc.buffer) {
        this._render('idle', '🧭', `Platine ${leadId} en lecture — Chargez votre prochain morceau sur la Platine ${incId} (les pistes en vert sont harmoniques ✓).`, 'CHARGER ' + incId);
        return;
      }

      const bb = lead.getBarBeat();
      const barsToPhrase = 9 - bb.phraseBar; // 1..8
      const bpmDiff = lead.getEffectiveBpm() - inc.getEffectiveBpm();
      const harm = CamelotHelper.isCompatible(lead.trackMeta?.key, inc.trackMeta?.key);
      const lowIncCut = inc.eqKills.low || inc.eqValues.low <= -0.35;

      if (Math.abs(bpmDiff) > 0.6) {
        const dir = bpmDiff > 0 ? 'accélérez' : 'ralentissez';
        this._render(
          'warn',
          '🎚️',
          `Calez ${incId} sur ${lead.getEffectiveBpm().toFixed(1)} BPM (${dir} le Pitch ${incId} ou cliquez SYNC ${incId}) avant d'entrer.`,
          `Δ ${Math.abs(bpmDiff).toFixed(1)} BPM`
        );
        return;
      }

      if (!lowIncCut) {
        this._render(
          'warn',
          '🎛️',
          `Coupez les basses de ${incId} (LOW ${incId} à gauche ou bouton K), puis lancez ${incId} dans ${barsToPhrase} mesure${barsToPhrase > 1 ? 's' : ''} (1er temps).`,
          `MES. ${bb.bar}.${bb.beat}`
        );
        return;
      }

      if (barsToPhrase <= 1) {
        this._render(
          'go',
          '🚀',
          `LANCEZ ${incId} MAINTENANT sur le 1er temps !${harm ? ' (Harmonie Camelot ✓)' : ''}`,
          'GO · 1ER TEMPS'
        );
      } else {
        this._render(
          'ready',
          '⏱️',
          `Platine ${incId} prête (basses coupées ✓${harm ? ', Camelot ✓' : ''}) — Lancez ${incId} dans ${barsToPhrase} mesures.`,
          `−${barsToPhrase} MES.`
        );
      }
      return;
    }

    // Both decks playing simultaneously -> guide phase alignment & Bass Swap!
    const bpmDiff = Math.abs(dA.getEffectiveBpm() - dB.getEffectiveBpm());
    let phaseDiff = Math.abs(dB.getBeatPhase() - dA.getBeatPhase());
    if (phaseDiff > 0.5) phaseDiff = 1 - phaseDiff;

    if (bpmDiff > 0.7) {
      this._render('warn', '🎚️', `BPM décalés de ${bpmDiff.toFixed(1)} BPM — Alignez le Pitch ou cliquez SYNC.`, 'CALAGE BPM');
      return;
    }
    if (phaseDiff > 0.16) {
      this._render('warn', '💿', 'Kicks légèrement décalés — Touchez la bordure du Jog Wheel (±BEND) pour recentrer PHASE A/B.', 'CALAGE PHASE');
      return;
    }

    const lowAOn = !dA.eqKills.low && dA.eqValues.low > -0.35 && dA.stemEnabled.bass;
    const lowBOn = !dB.eqKills.low && dB.eqValues.low > -0.35 && dB.stemEnabled.bass;
    const bb = dA.getBarBeat();
    const barsToPhrase = 9 - bb.phraseBar;

    if (lowAOn && lowBOn) {
      this._render('danger', '⚠️', 'Deux basses actives en même temps ! Coupez LOW A ou LOW B (bouton K) immédiatement.', 'DOUBLE BASS');
    } else if (barsToPhrase <= 1) {
      this._render('go', '🔁', 'BASS SWAP MAINTENANT sur le 1er temps ! Remettez la basse entrante et coupez la sortante.', 'BASS SWAP !');
    } else {
      this._render('good', '✅', `Transition parfaitement calée ! Préparez le Bass Swap dans ${barsToPhrase} mesures, puis sortez au Filtre ou au fader.`, `SWAP −${barsToPhrase} MES.`);
    }
  }
}

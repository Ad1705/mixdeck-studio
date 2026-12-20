/**
 * FeatureManager — Gestionnaire central des 12 modules optionnels de MixDeck Studio.
 * Chaque fonctionnalité peut être activée ou désactivée individuellement en 1 clic
 * (sauvegarde automatique dans localStorage, prise d'effet instantanée sans couper la musique).
 */

const STORAGE_KEY = 'mixdeck_features_v1';

export const FEATURE_CATALOG = [
  // Audio & Fonctions Club
  {
    id: 'keyLock',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Master Tempo / Key Lock (MT)',
    desc: 'Conserve la hauteur des voix et la tonalité lorsque vous modifiez le BPM avec le Pitch Fader.',
    defaultOn: true,
  },
  {
    id: 'dualAudioOut',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Double sortie audio (Master + Casque)',
    desc: 'Permet de router le Master vers vos enceintes et la pré-écoute CUE vers une 2e carte son USB en stéréo (Chrome / Edge).',
    defaultOn: true,
  },
  {
    id: 'autoKeyAndId3',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Détection Tonalité Camelot + Tags ID3 & Pochettes',
    desc: 'Détecte automatiquement la tonalité musicale des MP3/WAV, lit les tags ID3/FLAC et affiche la pochette sur le Jog Wheel.',
    defaultOn: true,
  },
  {
    id: 'customSamplerAndRoll',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Sampler 8 Pads personnalisable & Loop Roll',
    desc: 'Étend le Sampler à 8 pads (glisser-déposer vos propres sons) et ajoute le mode Loop Roll (boucle temporaire en Slip Mode).',
    defaultOn: true,
  },
  {
    id: 'smartFader',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Smart Fader (type Pioneer DDJ-FLX4)',
    desc: 'Affiche le bouton SMART sur le Crossfader : synchronise automatiquement les BPM, coupe les basses et ajoute un filtre au fondu.',
    defaultOn: false,
  },

  // Coaching & Préparation
  {
    id: 'mixCoach',
    cat: 'Coaching & Préparation de Soirée',
    title: 'Analyseur de Transitions ("Note de Mix")',
    desc: 'Analyse vos transitions en direct (conflits de basses, calage, harmonie Camelot, blancs) avec bilan détaillé en fin de session.',
    defaultOn: true,
  },
  {
    id: 'autoCues',
    cat: 'Coaching & Préparation de Soirée',
    title: 'Auto-Cues & Détection de structure (Intro/Drop/Break/Outro)',
    desc: 'Colorie les zones d\'énergie sur la waveform d\'ensemble et ajoute le bouton ⚡ Auto-Cue pour poser 4 repères intelligents.',
    defaultOn: true,
  },
  {
    id: 'setPlanner',
    cat: 'Coaching & Préparation de Soirée',
    title: 'Planificateur de Set & Courbe d\'Énergie',
    desc: 'Ajoute l\'outil 📈 Planifier Set dans le bac à disques pour bâtir une montée en énergie cohérente (BPM + Camelot).',
    defaultOn: true,
  },
  {
    id: 'crowdMeter',
    cat: 'Coaching & Préparation de Soirée',
    title: 'Jauge "Ambiance Dancefloor" (mode jeu)',
    desc: 'Affiche une jauge d\'énergie du public qui réagit en temps réel à la propreté de vos transitions et Bass Swaps.',
    defaultOn: false,
  },

  // Ergonomie Soirée & Visuels
  {
    id: 'wavRecorder',
    cat: 'Ergonomie Soirée & Partage',
    title: 'Enregistrement Master en .WAV + Tracklist horodaté',
    desc: 'Enregistre le mix sans perte en .wav (au lieu de .webm) et génère automatiquement la tracklist horodatée (00:00…).',
    defaultOn: true,
  },
  {
    id: 'nightMode',
    cat: 'Ergonomie Soirée & Partage',
    title: 'Mode Nuit / Soirée (anti-éblouissement club)',
    desc: 'Palette sombre chaleureuse à faible luminosité conçue pour mixer dans le noir complet sans se fatiguer les yeux.',
    defaultOn: false,
  },
  {
    id: 'partyVisualizer',
    cat: 'Ergonomie Soirée & Partage',
    title: 'Visualiseur Soirée Vidéoprojecteur (réactif au beat)',
    desc: 'Ajoute le bouton 🎆 Visuels pour ouvrir une fenêtre plein écran / 2e écran synchronisée aux kicks, basses et titres joués.',
    defaultOn: true,
  },
];

export class FeatureManager {
  constructor(app) {
    this.app = app;
    this.state = {};
    this._load();
    this._initModalUI();
    this.applyAll(true);
  }

  _getDefaults() {
    const out = {};
    for (const f of FEATURE_CATALOG) out[f.id] = f.defaultOn;
    return out;
  }

  _load() {
    const defs = this._getDefaults();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      this.state = saved && typeof saved === 'object' ? { ...defs, ...saved } : defs;
    } catch (_) {
      this.state = defs;
    }
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (_) {}
  }

  isEnabled(id) {
    return Boolean(this.state[id]);
  }

  setEnabled(id, enabled, silent = false) {
    if (!(id in this.state)) return;
    this.state[id] = Boolean(enabled);
    this._save();
    this.applyAll(silent);
    this.renderToggles();
  }

  applyAll(silent = false) {
    const appEl = document.getElementById('app');
    if (appEl) {
      for (const f of FEATURE_CATALOG) {
        appEl.setAttribute(`data-feat-${f.id.toLowerCase()}`, this.state[f.id] ? 'on' : 'off');
      }
    }

    // Mode Nuit / Soirée
    document.body.classList.toggle('club-night-mode', this.isEnabled('nightMode'));

    // Auto-Cues / Structure overlay on overview waveforms
    if (this.app.waveforms) {
      this.app.waveforms.showStructure = this.isEnabled('autoCues');
      this.app.waveforms._lastStateSig = '';
    }

    // Album Artwork on Jog Wheels
    const showArt = this.isEnabled('autoKeyAndId3');
    if (this.app.jogA) {
      this.app.jogA.showArtwork = showArt;
      this.app.jogA._lastDrawSig = '';
    }
    if (this.app.jogB) {
      this.app.jogB.showArtwork = showArt;
      this.app.jogB._lastDrawSig = '';
    }

    // If Key Lock module disabled, turn off active keylock on both decks
    if (!this.isEnabled('keyLock')) {
      this.app.engine.deckA.setKeyLock(false);
      this.app.engine.deckB.setKeyLock(false);
      document.getElementById('a-keylock-btn')?.classList.remove('active');
      document.getElementById('b-keylock-btn')?.classList.remove('active');
    }

    // If Smart Fader module disabled, turn off active Smart Fader
    if (!this.isEnabled('smartFader') && this.app.smartFaderEnabled) {
      this.app.setSmartFaderEnabled?.(false, true);
    }

    // If Dual Audio Output disabled, revert cue routing to standard
    if (!this.isEnabled('dualAudioOut') && this.app.engine.dualCueActive) {
      this.app.engine.setCueOutputDevice('').catch(() => {});
    }

    // Toggle Dual Audio panel visibility inside options modal
    const dualPanel = document.getElementById('dual-audio-panel');
    if (dualPanel) {
      dualPanel.classList.toggle('hidden', !this.isEnabled('dualAudioOut'));
    }

    if (!silent) {
      this.app.showToast('Préférences des modules mises à jour');
    }
  }

  _initModalUI() {
    this.modal = document.getElementById('options-modal');
    if (!this.modal) return;

    const openBtn = document.getElementById('btn-options');
    const closeBtn = document.getElementById('btn-close-options');
    const allOnBtn = document.getElementById('btn-features-all-on');
    const resetBtn = document.getElementById('btn-features-reset');
    const fullscreenBtn = document.getElementById('btn-toggle-fullscreen');
    const nightQuickBtn = document.getElementById('btn-toggle-night-quick');
    const refreshAudioBtn = document.getElementById('btn-refresh-audio-outs');
    const masterOutSel = document.getElementById('audio-out-master');
    const cueOutSel = document.getElementById('audio-out-cue');

    this._listEl = document.getElementById('features-toggle-list');
    this._audioStatusEl = document.getElementById('dual-audio-status');

    if (openBtn) {
      openBtn.addEventListener('click', () => {
        this.modal.classList.remove('hidden');
        this.renderToggles();
        this.refreshAudioOutputs(false);
      });
    }

    const close = () => this.modal.classList.add('hidden');
    if (closeBtn) closeBtn.addEventListener('click', close);
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) close();
    });

    if (allOnBtn) {
      allOnBtn.addEventListener('click', () => {
        for (const f of FEATURE_CATALOG) this.state[f.id] = true;
        this._save();
        this.applyAll(true);
        this.renderToggles();
        this.app.showToast('Tous les 12 modules ont été activés !');
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.state = this._getDefaults();
        this._save();
        this.applyAll(true);
        this.renderToggles();
        this.app.showToast('Options réinitialisées par défaut.');
      });
    }

    if (fullscreenBtn) {
      fullscreenBtn.addEventListener('click', () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
      });
    }

    if (nightQuickBtn) {
      nightQuickBtn.addEventListener('click', () => {
        this.setEnabled('nightMode', !this.isEnabled('nightMode'), true);
        this.app.showToast(this.isEnabled('nightMode') ? '🌙 Mode Nuit Club activé' : '☀️ Mode Studio standard rétabli');
      });
    }

    if (refreshAudioBtn) {
      refreshAudioBtn.addEventListener('click', () => this.refreshAudioOutputs(true));
    }

    if (masterOutSel) {
      masterOutSel.addEventListener('change', async () => {
        try {
          const ok = await this.app.engine.setMasterOutputDevice(masterOutSel.value);
          this._setAudioStatus(ok ? '✓ Sortie Master mise à jour !' : 'setSinkId non supporté par ce navigateur (utilisez Chrome / Edge).');
        } catch (err) {
          this._setAudioStatus(`Erreur sortie Master : ${err.message}`);
        }
      });
    }

    if (cueOutSel) {
      cueOutSel.addEventListener('change', async () => {
        try {
          const ok = await this.app.engine.setCueOutputDevice(cueOutSel.value);
          this._setAudioStatus(
            ok
              ? (cueOutSel.value ? '✓ Pré-écoute Casque (CUE) routée en stéréo séparée !' : 'Sortie Casque repassée en mode standard.')
              : 'Double sortie non supportée par ce navigateur (utilisez Chrome / Edge ou SPLIT MONO).'
          );
        } catch (err) {
          this._setAudioStatus(`Erreur sortie Casque : ${err.message}`);
        }
      });
    }
  }

  _setAudioStatus(msg) {
    if (this._audioStatusEl) this._audioStatusEl.textContent = msg;
  }

  async refreshAudioOutputs(requestPerm = false) {
    const masterSel = document.getElementById('audio-out-master');
    const cueSel = document.getElementById('audio-out-cue');
    if (!masterSel || !cueSel) return;

    const supportsSink = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
    if (!supportsSink || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      this._setAudioStatus('Double sortie audio disponible sur Chrome / Edge / Brave (utilisez le bouton SPLIT dans le mixer sur Firefox).');
      return;
    }

    try {
      if (requestPerm && navigator.mediaDevices.getUserMedia) {
        // Optional permission prompt unlocks full hardware labels on Chrome
        try {
          const s = await navigator.mediaDevices.getUserMedia({ audio: true });
          s.getTracks().forEach((t) => t.stop());
        } catch (_) {}
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outs = devices.filter((d) => d.kind === 'audiooutput');

      masterSel.innerHTML = '<option value="">Sortie système par défaut</option>';
      cueSel.innerHTML = '<option value="">Désactivée (mixée / Split Mono)</option>';
      outs.forEach((d, idx) => {
        const lbl = d.label || `Périphérique audio ${idx + 1}`;
        const o1 = document.createElement('option');
        o1.value = d.deviceId;
        o1.textContent = lbl;
        if (d.deviceId === this.app.engine.masterSinkId) o1.selected = true;
        masterSel.appendChild(o1);

        const o2 = document.createElement('option');
        o2.value = d.deviceId;
        o2.textContent = lbl;
        if (d.deviceId === this.app.engine.cueSinkId) o2.selected = true;
        cueSel.appendChild(o2);
      });

      this._setAudioStatus(`${outs.length} sortie(s) audio détectée(s). Sélectionnez une 2e carte son USB pour le casque !`);
    } catch (err) {
      this._setAudioStatus(`Impossible de lister les périphériques : ${err.message}`);
    }
  }

  renderToggles() {
    if (!this._listEl) return;
    const byCat = new Map();
    for (const f of FEATURE_CATALOG) {
      if (!byCat.has(f.cat)) byCat.set(f.cat, []);
      byCat.get(f.cat).push(f);
    }

    this._listEl.innerHTML = '';
    for (const [cat, items] of byCat.entries()) {
      const sec = document.createElement('div');
      sec.className = 'keys-cat-block';
      sec.innerHTML = `<div class="keys-cat-title">${cat}</div>`;
      const grid = document.createElement('div');
      grid.className = 'features-grid';

      for (const f of items) {
        const on = this.isEnabled(f.id);
        const card = document.createElement('label');
        card.className = `feature-toggle-card ${on ? 'is-on' : ''}`;
        card.innerHTML = `
          <div class="feature-toggle-head">
            <span class="feature-toggle-title">${f.title}</span>
            <input type="checkbox" class="feature-switch-input" data-feat="${f.id}" ${on ? 'checked' : ''} />
            <span class="feature-switch-pill">${on ? 'ON' : 'OFF'}</span>
          </div>
          <p class="feature-toggle-desc">${f.desc}</p>
        `;
        card.querySelector('input').addEventListener('change', (e) => {
          this.setEnabled(f.id, e.target.checked, true);
          this.app.showToast(`${f.title} : ${e.target.checked ? 'Activé' : 'Désactivé'}`);
        });
        grid.appendChild(card);
      }

      sec.appendChild(grid);
      this._listEl.appendChild(sec);
    }
  }
}

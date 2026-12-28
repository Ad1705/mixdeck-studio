/**
 * FeatureManager — Gestionnaire central des 12 modules optionnels de MixDeck Studio.
 * Chaque fonctionnalité peut être activée ou désactivée individuellement en 1 clic
 * (sauvegarde automatique dans localStorage, prise d'effet instantanée sans couper la musique).
 */

const STORAGE_KEY = 'mixdeck_features_v1';

export const FEATURE_CATALOG = [
  // Audio & Fonctions Club
  {
    id: 'autoGain',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Auto-Gain (égalisation automatique du volume)',
    desc: 'Ajuste automatiquement le potentiomètre TRIM de chaque platine au chargement pour garder le même niveau sonore entre tous vos morceaux.',
    defaultOn: true,
  },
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
  {
    id: 'colorFxModes',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Color FX sélectionnables (Filter / Noise / Echo / Sweep / Crush)',
    desc: 'Ajoute le sélecteur Color FX DJM sur la table de mixage pour transformer le potentiomètre FILTER en Noise, Dub Echo, Sweep ou Crush.',
    defaultOn: true,
  },
  {
    id: 'micTalkover',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Entrée Micro & Talkover automatique',
    desc: 'Affiche la section 🎙️ MIC dans le mixer avec Talkover (baisse automatiquement la musique de −11 dB quand vous parlez).',
    defaultOn: false,
  },
  {
    id: 'pitchPlay',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Mode Pitch Play (Pads mélodiques)',
    desc: 'Ajoute le bouton 🎹 PITCH sur les Hot Cues pour jouer un repère à 8 hauteurs musicales différentes comme un clavier.',
    defaultOn: true,
  },
  {
    id: 'fourDecks',
    cat: 'Audio & Fonctions DJ Club',
    title: 'Mode 4 Platines (Mini-Platines C & D dépliables)',
    desc: 'Déplie deux platines supplémentaires C & D sous la console pour superposer des boucles de batterie ou des Acapellas.',
    defaultOn: false,
  },

  // Coaching & Préparation
  {
    id: 'mixCueGuide',
    cat: 'Coaching & Préparation de Soirée',
    title: 'Assistant de Transition sur la Waveform (Mix Cue Guide)',
    desc: 'Affiche en direct le compte à rebours des mesures et le moment idéal pour lancer la piste B et faire le Bass Swap.',
    defaultOn: true,
  },
  {
    id: 'libraryPreviewAndTags',
    cat: 'Coaching & Préparation de Soirée',
    title: 'Pré-écoute rapide (Preview) + Étoiles ★ & Tags perso',
    desc: 'Permet d\'écouter un morceau dans la liste avant de le charger et de classer vos sons par étoiles (1–5 ★) et tags soirée.',
    defaultOn: true,
  },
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

    // Auto-Gain live toggle: apply calibrated TRIM or reset smoothly to unity (0.5 = 0 dB)
    const autoGainOn = this.isEnabled('autoGain');
    if (this.app.applyAutoGainToDeck) {
      this.app.applyAutoGainToDeck('A', autoGainOn);
      this.app.applyAutoGainToDeck('B', autoGainOn);
      this.app.applyAutoGainToDeck('C', autoGainOn);
      this.app.applyAutoGainToDeck('D', autoGainOn);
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

    // If Mic Talkover disabled, turn off active microphone cleanly
    if (!this.isEnabled('micTalkover') && this.app.engine.micActive) {
      this.app.engine.disableMic();
      document.getElementById('btn-mic-toggle')?.classList.remove('active');
    }

    // If Color FX modes disabled, revert both decks back to classic Filter
    if (!this.isEnabled('colorFxModes')) {
      this.app.setColorFxMode?.('filter', true);
    }

    // If Pitch Play disabled, turn off active pitch play mode on both decks
    if (!this.isEnabled('pitchPlay')) {
      this.app.setPitchPlayMode?.('A', false);
      this.app.setPitchPlayMode?.('B', false);
    }

    // If 4-Deck mode disabled, pause C & D cleanly
    if (!this.isEnabled('fourDecks')) {
      this.app.engine.deckC?.pause();
      this.app.engine.deckD?.pause();
    }
    this.app.library?.renderList();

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
    const rebindAudioBtn = document.getElementById('btn-rebind-audio');
    const refreshAudioBtn = document.getElementById('btn-refresh-audio-outs');

    if (rebindAudioBtn) {
      rebindAudioBtn.addEventListener('click', async () => {
        const ok = await this.app.engine.refreshAudioOutput();
        this.app.showToast(
          ok
            ? '🔊 Sortie audio reconnectée (casque Bluetooth / sortie système par défaut) !'
            : 'Cliquez sur PLAY pour réveiller la sortie audio.'
        );
      });
    }
    const masterOutSel = document.getElementById('audio-out-master');
    const cueOutSel = document.getElementById('audio-out-cue');
    const exportProfBtn = document.getElementById('btn-profile-export');
    const importProfBtn = document.getElementById('btn-profile-import');
    const importProfInput = document.getElementById('profile-import-input');

    if (exportProfBtn) {
      exportProfBtn.addEventListener('click', () => this.exportProfileJson());
    }
    if (importProfBtn && importProfInput) {
      importProfBtn.addEventListener('click', () => importProfInput.click());
      importProfInput.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (f) await this.importProfileJson(f);
        importProfInput.value = '';
      });
    }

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
        this.app.showToast(`Tous les ${FEATURE_CATALOG.length} modules ont été activés !`);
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

  exportProfileJson() {
    const PROFILE_KEYS = [
      'mixdeck_deck_model_v1',
      'mixdeck_features_v1',
      'mixdeck_keybindings_azerty_v1',
      'mixdeck_show_keybadges_v1',
      'mixdeck_midi_config_v1',
      'mixdeck_cue_store_v1',
      'mixdeck_track_meta_v1',
      'mixdeck_lib_sort_v1',
      'mixdeck_academy_progress_v1',
    ];
    const data = {};
    for (const k of PROFILE_KEYS) {
      try {
        const v = localStorage.getItem(k);
        if (v !== null) data[k] = v;
      } catch (_) {}
    }
    const payload = {
      app: 'MixDeck Studio',
      version: 1,
      exportedAt: new Date().toISOString(),
      storage: data,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `MixDeck-Profil-${stamp}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    this.app.showToast('✓ Profil complet exporté (.json : raccourcis, MIDI, options, Hot Cues, étoiles & tags) !');
  }

  async importProfileJson(file) {
    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('Fichier de profil trop volumineux (> 5 Mo)');
      }
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      if (!parsed || parsed.app !== 'MixDeck Studio' || !parsed.storage || typeof parsed.storage !== 'object') {
        throw new Error('Fichier de profil MixDeck Studio invalide');
      }
      const ALLOWED_KEYS = new Set([
        'mixdeck_deck_model_v1',
        'mixdeck_features_v1',
        'mixdeck_keybindings_azerty_v1',
        'mixdeck_show_keybadges_v1',
        'mixdeck_midi_config_v1',
        'mixdeck_cue_store_v1',
        'mixdeck_track_meta_v1',
        'mixdeck_lib_sort_v1',
        'mixdeck_academy_progress_v1',
      ]);
      const JSON_KEYS = new Set([
        'mixdeck_features_v1',
        'mixdeck_keybindings_azerty_v1',
        'mixdeck_midi_config_v1',
        'mixdeck_cue_store_v1',
        'mixdeck_track_meta_v1',
        'mixdeck_lib_sort_v1',
        'mixdeck_academy_progress_v1',
      ]);
      let count = 0;
      for (const [k, v] of Object.entries(parsed.storage)) {
        if (!ALLOWED_KEYS.has(k) || typeof v !== 'string' || v.length > 2 * 1024 * 1024) continue;
        if (JSON_KEYS.has(k)) {
          // Validate JSON syntax before persisting so corrupt profiles cannot break the app
          JSON.parse(v);
        }
        localStorage.setItem(k, v);
        count++;
      }
      // Reload live managers cleanly
      this._load();
      this.applyAll(true);
      this.renderToggles();
      this.app.keyManager?._load();
      this.app.keyManager?._rebuildReverseMap();
      this.app.keyManager?.syncDomBadges();
      this.app.midiManager?._loadConfig();
      this.app.midiManager?._rebuildLookup();
      this.app.library?._loadUserMeta?.();
      this.app.library?._loadSortPref?.();
      this.app.library?._syncSortUI?.();
      this.app.library?.renderList();
      const savedModel = localStorage.getItem('mixdeck_deck_model_v1');
      if (savedModel && this.app.setDeckModel) this.app.setDeckModel(savedModel, true);
      this.app.showToast(`✓ Profil importé avec succès (${count} sections restaurées) !`);
    } catch (err) {
      this.app.showToast(`Erreur import profil : ${err.message}`);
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

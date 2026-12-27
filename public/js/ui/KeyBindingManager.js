/**
 * KeyBindingManager — Gestionnaire complet de raccourcis clavier personnalisables
 * configuré par défaut pour un clavier français AZERTY (ISO FR).
 *
 * - Utilise KeyboardEvent.code (insensible à Shift/CapsLock/accents) avec affichage des touches AZERTY
 * - Permet de remapper n'importe quel bouton en 1 clic (mode capture + gestion des conflits)
 * - Sauvegarde automatique dans localStorage
 * - Affiche en option les badges de raccourcis directement sur chaque bouton de la console DJ !
 */

const STORAGE_KEY = 'mixdeck_keybindings_azerty_v1';
const BADGES_KEY = 'mixdeck_show_keybadges_v1';

// Correspondance KeyboardEvent.code -> étiquette visuelle sur clavier français AZERTY
export const AZERTY_LABELS = {
  Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Digit5: '5',
  Digit6: '6', Digit7: '7', Digit8: '8', Digit9: '9', Digit0: '0',
  Minus: ')', Equal: '=',
  KeyQ: 'A', KeyW: 'Z', KeyE: 'E', KeyR: 'R', KeyT: 'T',
  KeyY: 'Y', KeyU: 'U', KeyI: 'I', KeyO: 'O', KeyP: 'P',
  BracketLeft: '^', BracketRight: '$',
  KeyA: 'Q', KeyS: 'S', KeyD: 'D', KeyF: 'F', KeyG: 'G',
  KeyH: 'H', KeyJ: 'J', KeyK: 'K', KeyL: 'L', Semicolon: 'M',
  Quote: 'ù', Backslash: '*',
  IntlBackslash: '<',
  KeyZ: 'W', KeyX: 'X', KeyC: 'C', KeyV: 'V', KeyB: 'B', KeyN: 'N',
  KeyM: ',', Comma: ';', Period: ':', Slash: '!',
  Space: 'Espace', Tab: 'Tab', Enter: 'Entrée', Backspace: 'Retour',
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
  F1: 'F1', F2: 'F2', F3: 'F3', F4: 'F4', F5: 'F5', F6: 'F6',
  F7: 'F7', F8: 'F8', F9: 'F9', F10: 'F10', F11: 'F11', F12: 'F12',
  Numpad0: 'Pav0', Numpad1: 'Pav1', Numpad2: 'Pav2', Numpad3: 'Pav3',
  Numpad4: 'Pav4', Numpad5: 'Pav5', Numpad6: 'Pav6', Numpad7: 'Pav7',
  Numpad8: 'Pav8', Numpad9: 'Pav9',
  NumpadAdd: 'Pav+', NumpadSubtract: 'Pav−', NumpadMultiply: 'Pav*', NumpadDivide: 'Pav/',
  NumpadDecimal: 'Pav.', NumpadEnter: 'Pav↵',
  Backquote: '²', Insert: 'Inser', Delete: 'Suppr', Home: 'Début', End: 'Fin',
  PageUp: 'Pg↑', PageDown: 'Pg↓',
};

export function formatCodeAzerty(code) {
  if (!code) return '—';
  if (AZERTY_LABELS[code]) return AZERTY_LABELS[code];
  return code.replace(/^Key/, '').replace(/^Digit/, '');
}

/**
 * Catalogue complet des actions de la console DJ (Platine A, Platine B, Table de Mixage).
 * Configuration par défaut optimisée pour un clavier français AZERTY :
 * - Main gauche : Platine A (A Z E R T / Q S D F G / W X C V / 1 2 3 4 / F1–F8)
 * - Main droite : Platine B (Y U I O P / H J K L M / B N , ; / 7 8 9 0 / Pavé num / F9–F12)
 * - Centre / Flèches : Crossfader, Beat FX (Espace), Sampler (5 6 ) =)
 */
export const KEY_ACTIONS = [
  // ==================== PLATINE A ====================
  { id: 'deckA.play', group: 'A', cat: 'Transport', label: 'Play / Pause A', defaultCode: 'KeyA', selector: '#a-play' },
  { id: 'deckA.cue', group: 'A', cat: 'Transport', label: 'CUE A (maintenir)', defaultCode: 'KeyS', hold: true, selector: '#a-cue' },
  { id: 'deckA.sync', group: 'A', cat: 'Transport', label: 'SYNC A (Tempo & Phase)', defaultCode: 'KeyD', selector: '#a-sync' },

  { id: 'deckA.bend.minus', group: 'A', cat: 'Tempo & Pitch', label: 'Pitch Bend − A', defaultCode: 'KeyZ', hold: true, selector: '#a-nudge-minus' },
  { id: 'deckA.bend.plus', group: 'A', cat: 'Tempo & Pitch', label: 'Pitch Bend + A', defaultCode: 'KeyX', hold: true, selector: '#a-nudge-plus' },
  { id: 'deckA.pitch.minus', group: 'A', cat: 'Tempo & Pitch', label: 'Ralentir Pitch A (−0.25%)', defaultCode: 'KeyF', repeat: true },
  { id: 'deckA.pitch.plus', group: 'A', cat: 'Tempo & Pitch', label: 'Accélérer Pitch A (+0.25%)', defaultCode: 'KeyG', repeat: true },
  { id: 'deckA.pitch.reset', group: 'A', cat: 'Tempo & Pitch', label: 'Reset Pitch 0% A', defaultCode: 'KeyC', selector: '#a-pitch-reset' },
  { id: 'deckA.rev', group: 'A', cat: 'Modes Plateau', label: 'Reverse / Censor A (maintenir)', defaultCode: 'KeyV', hold: true, selector: '#a-rev-btn' },
  { id: 'deckA.vinyl', group: 'A', cat: 'Modes Plateau', label: 'Mode Vinyle ON/OFF A', defaultCode: null, selector: '#a-vinyl-btn' },
  { id: 'deckA.brake', group: 'A', cat: 'Modes Plateau', label: 'Frein Vinyle (Brake) A', defaultCode: null, selector: '#a-brake-btn' },
  { id: 'deckA.quantize', group: 'A', cat: 'Modes Plateau', label: 'Quantize (Q) ON/OFF A', defaultCode: null, selector: '#a-quant-btn' },
  { id: 'deckA.slip', group: 'A', cat: 'Modes Plateau', label: 'Slip Mode ON/OFF A', defaultCode: null, selector: '#a-slip-btn' },
  { id: 'deckA.tap', group: 'A', cat: 'Tempo & Pitch', label: 'TAP BPM A', defaultCode: null, selector: '#a-bpm-tap' },

  { id: 'deckA.jump.-4', group: 'A', cat: 'Beat Jump', label: 'Beat Jump −4 temps A', defaultCode: null, selector: '.jump-group[data-deck="A"] .jump-btn[data-jump="-4"]' },
  { id: 'deckA.jump.-1', group: 'A', cat: 'Beat Jump', label: 'Beat Jump −1 temps A', defaultCode: null, selector: '.jump-group[data-deck="A"] .jump-btn[data-jump="-1"]' },
  { id: 'deckA.jump.+1', group: 'A', cat: 'Beat Jump', label: 'Beat Jump +1 temps A', defaultCode: null, selector: '.jump-group[data-deck="A"] .jump-btn[data-jump="1"]' },
  { id: 'deckA.jump.+4', group: 'A', cat: 'Beat Jump', label: 'Beat Jump +4 temps A', defaultCode: null, selector: '.jump-group[data-deck="A"] .jump-btn[data-jump="4"]' },

  { id: 'deckA.stem.vocals', group: 'A', cat: 'Stems (VOC/DRM/BAS/INS)', label: 'Stem Voix (VOC) A', defaultCode: null, selector: '.stems-pads[data-deck="A"] .stem-btn[data-stem="vocals"]' },
  { id: 'deckA.stem.drums', group: 'A', cat: 'Stems (VOC/DRM/BAS/INS)', label: 'Stem Batterie (DRM) A', defaultCode: null, selector: '.stems-pads[data-deck="A"] .stem-btn[data-stem="drums"]' },
  { id: 'deckA.stem.bass', group: 'A', cat: 'Stems (VOC/DRM/BAS/INS)', label: 'Stem Basse (BAS) A', defaultCode: null, selector: '.stems-pads[data-deck="A"] .stem-btn[data-stem="bass"]' },
  { id: 'deckA.stem.other', group: 'A', cat: 'Stems (VOC/DRM/BAS/INS)', label: 'Stem Instruments (INS) A', defaultCode: null, selector: '.stems-pads[data-deck="A"] .stem-btn[data-stem="other"]' },

  { id: 'deckA.loop.4', group: 'A', cat: 'Boucles', label: 'Auto-Loop 4 temps A', defaultCode: 'KeyQ', selector: '.loop-beats-group[data-deck="A"] .loop-btn[data-beats="4"]' },
  { id: 'deckA.loop.in', group: 'A', cat: 'Boucles', label: 'Loop IN A', defaultCode: 'KeyW', selector: '#a-loop-in' },
  { id: 'deckA.loop.out', group: 'A', cat: 'Boucles', label: 'Loop OUT A', defaultCode: 'KeyE', selector: '#a-loop-out' },
  { id: 'deckA.loop.half', group: 'A', cat: 'Boucles', label: 'Diviser Boucle (÷2) A', defaultCode: 'KeyR', selector: '#a-loop-half' },
  { id: 'deckA.loop.double', group: 'A', cat: 'Boucles', label: 'Doubler Boucle (×2) A', defaultCode: 'KeyT', selector: '#a-loop-double' },
  { id: 'deckA.loop.exit', group: 'A', cat: 'Boucles', label: 'Quitter / Reloop A', defaultCode: null, selector: '#a-loop-reloop' },
  { id: 'deckA.loop.1', group: 'A', cat: 'Boucles', label: 'Auto-Loop 1 temps A', defaultCode: null, selector: '.loop-beats-group[data-deck="A"] .loop-btn[data-beats="1"]' },
  { id: 'deckA.loop.2', group: 'A', cat: 'Boucles', label: 'Auto-Loop 2 temps A', defaultCode: null, selector: '.loop-beats-group[data-deck="A"] .loop-btn[data-beats="2"]' },
  { id: 'deckA.loop.8', group: 'A', cat: 'Boucles', label: 'Auto-Loop 8 temps A', defaultCode: null, selector: '.loop-beats-group[data-deck="A"] .loop-btn[data-beats="8"]' },

  { id: 'deckA.hotcue.0', group: 'A', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 1 A', defaultCode: 'Digit1', selector: '#a-hotcues .hotcue-pad[data-index="0"]' },
  { id: 'deckA.hotcue.1', group: 'A', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 2 A', defaultCode: 'Digit2', selector: '#a-hotcues .hotcue-pad[data-index="1"]' },
  { id: 'deckA.hotcue.2', group: 'A', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 3 A', defaultCode: 'Digit3', selector: '#a-hotcues .hotcue-pad[data-index="2"]' },
  { id: 'deckA.hotcue.3', group: 'A', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 4 A', defaultCode: 'Digit4', selector: '#a-hotcues .hotcue-pad[data-index="3"]' },
  { id: 'deckA.hotcue.4', group: 'A', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 5 A', defaultCode: 'F1', selector: '#a-hotcues .hotcue-pad[data-index="4"]' },
  { id: 'deckA.hotcue.5', group: 'A', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 6 A', defaultCode: 'F2', selector: '#a-hotcues .hotcue-pad[data-index="5"]' },
  { id: 'deckA.hotcue.6', group: 'A', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 7 A', defaultCode: 'F3', selector: '#a-hotcues .hotcue-pad[data-index="6"]' },
  { id: 'deckA.hotcue.7', group: 'A', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 8 A', defaultCode: 'F4', selector: '#a-hotcues .hotcue-pad[data-index="7"]' },

  { id: 'deckA.kill.low', group: 'A', cat: 'Canal A (Mixer)', label: 'Kill Basses (LOW) A', defaultCode: 'F5', selector: '.kill-btn[data-deck="A"][data-band="low"]' },
  { id: 'deckA.kill.mid', group: 'A', cat: 'Canal A (Mixer)', label: 'Kill Médiums (MID) A', defaultCode: 'F6', selector: '.kill-btn[data-deck="A"][data-band="mid"]' },
  { id: 'deckA.kill.high', group: 'A', cat: 'Canal A (Mixer)', label: 'Kill Aigus (HIGH) A', defaultCode: 'F7', selector: '.kill-btn[data-deck="A"][data-band="high"]' },
  { id: 'deckA.pfl', group: 'A', cat: 'Canal A (Mixer)', label: 'Pré-écoute Casque (CUE) A', defaultCode: 'F8', selector: '#a-pfl' },
  { id: 'deckA.fader.up', group: 'A', cat: 'Canal A (Mixer)', label: 'Monter Fader Volume A', defaultCode: null, repeat: true },
  { id: 'deckA.fader.down', group: 'A', cat: 'Canal A (Mixer)', label: 'Baisser Fader Volume A', defaultCode: null, repeat: true },

  // ==================== PLATINE B ====================
  { id: 'deckB.play', group: 'B', cat: 'Transport', label: 'Play / Pause B', defaultCode: 'KeyJ', selector: '#b-play' },
  { id: 'deckB.cue', group: 'B', cat: 'Transport', label: 'CUE B (maintenir)', defaultCode: 'KeyK', hold: true, selector: '#b-cue' },
  { id: 'deckB.sync', group: 'B', cat: 'Transport', label: 'SYNC B (Tempo & Phase)', defaultCode: 'KeyL', selector: '#b-sync' },

  { id: 'deckB.bend.minus', group: 'B', cat: 'Tempo & Pitch', label: 'Pitch Bend − B', defaultCode: 'KeyB', hold: true, selector: '#b-nudge-minus' },
  { id: 'deckB.bend.plus', group: 'B', cat: 'Tempo & Pitch', label: 'Pitch Bend + B', defaultCode: 'KeyN', hold: true, selector: '#b-nudge-plus' },
  { id: 'deckB.pitch.minus', group: 'B', cat: 'Tempo & Pitch', label: 'Ralentir Pitch B (−0.25%)', defaultCode: 'KeyH', repeat: true },
  { id: 'deckB.pitch.plus', group: 'B', cat: 'Tempo & Pitch', label: 'Accélérer Pitch B (+0.25%)', defaultCode: 'Semicolon', repeat: true },
  { id: 'deckB.pitch.reset', group: 'B', cat: 'Tempo & Pitch', label: 'Reset Pitch 0% B', defaultCode: 'KeyM', selector: '#b-pitch-reset' },
  { id: 'deckB.rev', group: 'B', cat: 'Modes Plateau', label: 'Reverse / Censor B (maintenir)', defaultCode: 'Comma', hold: true, selector: '#b-rev-btn' },
  { id: 'deckB.vinyl', group: 'B', cat: 'Modes Plateau', label: 'Mode Vinyle ON/OFF B', defaultCode: null, selector: '#b-vinyl-btn' },
  { id: 'deckB.brake', group: 'B', cat: 'Modes Plateau', label: 'Frein Vinyle (Brake) B', defaultCode: null, selector: '#b-brake-btn' },
  { id: 'deckB.quantize', group: 'B', cat: 'Modes Plateau', label: 'Quantize (Q) ON/OFF B', defaultCode: null, selector: '#b-quant-btn' },
  { id: 'deckB.slip', group: 'B', cat: 'Modes Plateau', label: 'Slip Mode ON/OFF B', defaultCode: null, selector: '#b-slip-btn' },
  { id: 'deckB.tap', group: 'B', cat: 'Tempo & Pitch', label: 'TAP BPM B', defaultCode: null, selector: '#b-bpm-tap' },

  { id: 'deckB.jump.-4', group: 'B', cat: 'Beat Jump', label: 'Beat Jump −4 temps B', defaultCode: null, selector: '.jump-group[data-deck="B"] .jump-btn[data-jump="-4"]' },
  { id: 'deckB.jump.-1', group: 'B', cat: 'Beat Jump', label: 'Beat Jump −1 temps B', defaultCode: null, selector: '.jump-group[data-deck="B"] .jump-btn[data-jump="-1"]' },
  { id: 'deckB.jump.+1', group: 'B', cat: 'Beat Jump', label: 'Beat Jump +1 temps B', defaultCode: null, selector: '.jump-group[data-deck="B"] .jump-btn[data-jump="1"]' },
  { id: 'deckB.jump.+4', group: 'B', cat: 'Beat Jump', label: 'Beat Jump +4 temps B', defaultCode: null, selector: '.jump-group[data-deck="B"] .jump-btn[data-jump="4"]' },

  { id: 'deckB.stem.vocals', group: 'B', cat: 'Stems (VOC/DRM/BAS/INS)', label: 'Stem Voix (VOC) B', defaultCode: null, selector: '.stems-pads[data-deck="B"] .stem-btn[data-stem="vocals"]' },
  { id: 'deckB.stem.drums', group: 'B', cat: 'Stems (VOC/DRM/BAS/INS)', label: 'Stem Batterie (DRM) B', defaultCode: null, selector: '.stems-pads[data-deck="B"] .stem-btn[data-stem="drums"]' },
  { id: 'deckB.stem.bass', group: 'B', cat: 'Stems (VOC/DRM/BAS/INS)', label: 'Stem Basse (BAS) B', defaultCode: null, selector: '.stems-pads[data-deck="B"] .stem-btn[data-stem="bass"]' },
  { id: 'deckB.stem.other', group: 'B', cat: 'Stems (VOC/DRM/BAS/INS)', label: 'Stem Instruments (INS) B', defaultCode: null, selector: '.stems-pads[data-deck="B"] .stem-btn[data-stem="other"]' },

  { id: 'deckB.loop.4', group: 'B', cat: 'Boucles', label: 'Auto-Loop 4 temps B', defaultCode: 'KeyY', selector: '.loop-beats-group[data-deck="B"] .loop-btn[data-beats="4"]' },
  { id: 'deckB.loop.in', group: 'B', cat: 'Boucles', label: 'Loop IN B', defaultCode: 'KeyU', selector: '#b-loop-in' },
  { id: 'deckB.loop.out', group: 'B', cat: 'Boucles', label: 'Loop OUT B', defaultCode: 'KeyI', selector: '#b-loop-out' },
  { id: 'deckB.loop.half', group: 'B', cat: 'Boucles', label: 'Diviser Boucle (÷2) B', defaultCode: 'KeyO', selector: '#b-loop-half' },
  { id: 'deckB.loop.double', group: 'B', cat: 'Boucles', label: 'Doubler Boucle (×2) B', defaultCode: 'KeyP', selector: '#b-loop-double' },
  { id: 'deckB.loop.exit', group: 'B', cat: 'Boucles', label: 'Quitter / Reloop B', defaultCode: null, selector: '#b-loop-reloop' },
  { id: 'deckB.loop.1', group: 'B', cat: 'Boucles', label: 'Auto-Loop 1 temps B', defaultCode: null, selector: '.loop-beats-group[data-deck="B"] .loop-btn[data-beats="1"]' },
  { id: 'deckB.loop.2', group: 'B', cat: 'Boucles', label: 'Auto-Loop 2 temps B', defaultCode: null, selector: '.loop-beats-group[data-deck="B"] .loop-btn[data-beats="2"]' },
  { id: 'deckB.loop.8', group: 'B', cat: 'Boucles', label: 'Auto-Loop 8 temps B', defaultCode: null, selector: '.loop-beats-group[data-deck="B"] .loop-btn[data-beats="8"]' },

  { id: 'deckB.hotcue.0', group: 'B', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 1 B', defaultCode: 'Digit7', selector: '#b-hotcues .hotcue-pad[data-index="0"]' },
  { id: 'deckB.hotcue.1', group: 'B', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 2 B', defaultCode: 'Digit8', selector: '#b-hotcues .hotcue-pad[data-index="1"]' },
  { id: 'deckB.hotcue.2', group: 'B', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 3 B', defaultCode: 'Digit9', selector: '#b-hotcues .hotcue-pad[data-index="2"]' },
  { id: 'deckB.hotcue.3', group: 'B', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 4 B', defaultCode: 'Digit0', selector: '#b-hotcues .hotcue-pad[data-index="3"]' },
  { id: 'deckB.hotcue.4', group: 'B', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 5 B', defaultCode: 'Numpad1', selector: '#b-hotcues .hotcue-pad[data-index="4"]' },
  { id: 'deckB.hotcue.5', group: 'B', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 6 B', defaultCode: 'Numpad2', selector: '#b-hotcues .hotcue-pad[data-index="5"]' },
  { id: 'deckB.hotcue.6', group: 'B', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 7 B', defaultCode: 'Numpad3', selector: '#b-hotcues .hotcue-pad[data-index="6"]' },
  { id: 'deckB.hotcue.7', group: 'B', cat: 'Hot Cues (Shift = effacer)', label: 'Hot Cue 8 B', defaultCode: 'Numpad4', selector: '#b-hotcues .hotcue-pad[data-index="7"]' },

  { id: 'deckB.kill.low', group: 'B', cat: 'Canal B (Mixer)', label: 'Kill Basses (LOW) B', defaultCode: 'F9', selector: '.kill-btn[data-deck="B"][data-band="low"]' },
  { id: 'deckB.kill.mid', group: 'B', cat: 'Canal B (Mixer)', label: 'Kill Médiums (MID) B', defaultCode: 'F10', selector: '.kill-btn[data-deck="B"][data-band="mid"]' },
  { id: 'deckB.kill.high', group: 'B', cat: 'Canal B (Mixer)', label: 'Kill Aigus (HIGH) B', defaultCode: 'F11', selector: '.kill-btn[data-deck="B"][data-band="high"]' },
  { id: 'deckB.pfl', group: 'B', cat: 'Canal B (Mixer)', label: 'Pré-écoute Casque (CUE) B', defaultCode: 'F12', selector: '#b-pfl' },
  { id: 'deckB.fader.up', group: 'B', cat: 'Canal B (Mixer)', label: 'Monter Fader Volume B', defaultCode: null, repeat: true },
  { id: 'deckB.fader.down', group: 'B', cat: 'Canal B (Mixer)', label: 'Baisser Fader Volume B', defaultCode: null, repeat: true },

  // ==================== MIXER, FX & SAMPLER ====================
  { id: 'mixer.xf.left', group: 'MIXER', cat: 'Crossfader', label: 'Crossfader vers A', defaultCode: 'ArrowLeft', repeat: true },
  { id: 'mixer.xf.right', group: 'MIXER', cat: 'Crossfader', label: 'Crossfader vers B', defaultCode: 'ArrowRight', repeat: true },
  { id: 'mixer.xf.center', group: 'MIXER', cat: 'Crossfader', label: 'Centrer le Crossfader', defaultCode: 'ArrowUp' },
  { id: 'mixer.fx.toggle', group: 'MIXER', cat: 'Beat FX', label: 'Beat FX ON / OFF', defaultCode: 'Space', selector: '#btn-fx-on' },
  { id: 'mixer.automix', group: 'MIXER', cat: 'Automations', label: 'Auto-Mix ON / OFF', defaultCode: null, selector: '#btn-automix' },
  { id: 'mixer.blind', group: 'MIXER', cat: 'Entraînement', label: 'Mode Aveugle ON / OFF', defaultCode: null, selector: '#btn-blind-mode' },

  { id: 'sampler.0', group: 'MIXER', cat: 'Sampler FX Pads', label: 'Sampler 1 (HORN)', defaultCode: 'Digit5', selector: '.sample-pad[data-sample="airhorn"]' },
  { id: 'sampler.1', group: 'MIXER', cat: 'Sampler FX Pads', label: 'Sampler 2 (RISER)', defaultCode: 'Digit6', selector: '.sample-pad[data-sample="riser"]' },
  { id: 'sampler.2', group: 'MIXER', cat: 'Sampler FX Pads', label: 'Sampler 3 (DROP)', defaultCode: 'Minus', selector: '.sample-pad[data-sample="subdrop"]' },
  { id: 'sampler.3', group: 'MIXER', cat: 'Sampler FX Pads', label: 'Sampler 4 (LASER)', defaultCode: 'Equal', selector: '.sample-pad[data-sample="laser"]' },
];

export class KeyBindingManager {
  constructor(handlers, onToast) {
    this.handlers = handlers; // { onDown: (actionId, event) => void, onUp: (actionId, event) => void }
    this.onToast = onToast || (() => {});

    this.bindings = {}; // actionId -> code | null
    this.codeToAction = new Map();
    this.capturingActionId = null;
    this.showBadges = false;
    this.activeTab = 'A';
    this.searchFilter = '';

    this._load();
    this._rebuildReverseMap();
    this._bindGlobalKeys();
    this._initModalUI();
    this.syncDomBadges();
  }

  _getDefaults() {
    const map = {};
    for (const act of KEY_ACTIONS) {
      map[act.id] = act.defaultCode || null;
    }
    return map;
  }

  _load() {
    const defaults = this._getDefaults();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      this.bindings = saved && typeof saved === 'object' ? { ...defaults, ...saved } : defaults;
    } catch (_) {
      this.bindings = defaults;
    }
    try {
      this.showBadges = localStorage.getItem(BADGES_KEY) === 'true';
    } catch (_) {
      this.showBadges = false;
    }
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.bindings));
      localStorage.setItem(BADGES_KEY, String(this.showBadges));
    } catch (_) {}
  }

  _rebuildReverseMap() {
    this.codeToAction.clear();
    for (const act of KEY_ACTIONS) {
      const code = this.bindings[act.id];
      if (code) {
        this.codeToAction.set(code, act);
      }
    }
  }

  setBinding(actionId, newCode) {
    let displaced = null;
    if (newCode) {
      for (const act of KEY_ACTIONS) {
        if (act.id !== actionId && this.bindings[act.id] === newCode) {
          this.bindings[act.id] = null;
          displaced = act.label;
        }
      }
    }
    this.bindings[actionId] = newCode || null;
    this._rebuildReverseMap();
    this._save();
    this.syncDomBadges();
    this.renderEditorList();

    if (displaced) {
      this.onToast(`Touche "${formatCodeAzerty(newCode)}" réassignée (retirée de "${displaced}")`);
    }
  }

  resetDefaults() {
    this.bindings = this._getDefaults();
    this._rebuildReverseMap();
    this._save();
    this.syncDomBadges();
    this.renderEditorList();
    this.onToast('Raccourcis clavier AZERTY réinitialisés par défaut !');
  }

  setShowBadges(enabled) {
    this.showBadges = Boolean(enabled);
    this._save();
    this.syncDomBadges();
  }

  /**
   * Met à jour les petits badges clavier sur les boutons de la console (si activé) et les infobulles.
   */
  syncDomBadges() {
    document.body.classList.toggle('show-key-badges', this.showBadges);
    for (const act of KEY_ACTIONS) {
      if (!act.selector) continue;
      const el = document.querySelector(act.selector);
      if (!el) continue;

      const code = this.bindings[act.id];
      const lbl = formatCodeAzerty(code);

      // Update or remove live corner badge
      let badge = el.querySelector(':scope > .key-hint-badge');
      if (code) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'key-hint-badge';
          el.classList.add('has-key-badge');
          el.appendChild(badge);
        }
        badge.textContent = lbl;
      } else if (badge) {
        badge.remove();
        el.classList.remove('has-key-badge');
      }
    }
  }

  _bindGlobalKeys() {
    window.addEventListener('keydown', (e) => {
      // 1. Capture mode inside Keybindings Editor
      if (this.capturingActionId) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          this.capturingActionId = null;
          this.renderEditorList();
          return;
        }
        if (['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) {
          return; // Ignore standalone modifier keys
        }
        const targetId = this.capturingActionId;
        this.capturingActionId = null;
        this.setBinding(targetId, e.code);
        return;
      }

      // 2. Ignore typing in text form fields (still allow bound F1–F12 DJ keys so F5 NEVER accidentally reloads!)
      const tag = e.target && e.target.tagName;
      const isTextField = tag === 'TEXTAREA'
        || tag === 'SELECT'
        || (tag === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(String(e.target.type || '').toLowerCase()));
      const isFnKey = /^F([1-9]|1[0-2])$/.test(e.code);

      if (isTextField && !isFnKey) {
        return;
      }

      // 3. Escape closes open modals (unless MIDI Learn is actively capturing)
      if (e.code === 'Escape') {
        if (document.querySelector('#midi-modal .capturing')) return;
        document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
        return;
      }

      // 4. Ignore Ctrl/Alt/Meta combos (preserve browser shortcuts like Ctrl+R, Ctrl+C, etc.)
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const action = this.codeToAction.get(e.code);
      if (!action) {
        // Still block accidental bare F5 refresh during a live mix (use Ctrl+R or Ctrl+Shift+R to reload)
        if (e.code === 'F5') e.preventDefault();
        return;
      }

      // ALWAYS prevent browser default BEFORE early repeat return (prevents F5 reload when held!)
      e.preventDefault();
      if (e.repeat && !action.repeat) return;

      this.handlers.onDown(action.id, e);
    }, { capture: true });

    window.addEventListener('keyup', (e) => {
      if (this.capturingActionId) return;
      const action = this.codeToAction.get(e.code);
      if (!action) return;

      // Prevent focused <button> activation on Space release & browser menu focus on F10 release
      const tag = e.target && e.target.tagName;
      const isTextField = tag === 'TEXTAREA'
        || tag === 'SELECT'
        || (tag === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(String(e.target.type || '').toLowerCase()));
      const isFnKey = /^F([1-9]|1[0-2])$/.test(e.code);
      if ((!isTextField || isFnKey) && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
      }

      if (!action.hold) return;
      this.handlers.onUp(action.id, e);
    }, { capture: true });
  }

  // ==================== MODAL UI (EDITEUR DE RACCOURCIS) ====================

  _initModalUI() {
    this.modal = document.getElementById('keys-modal');
    if (!this.modal) return;

    const openBtn = document.getElementById('btn-keybindings');
    const closeBtn = document.getElementById('btn-close-keys');
    const resetBtn = document.getElementById('btn-reset-keys');
    const badgesToggle = document.getElementById('toggle-key-badges');
    const searchInput = document.getElementById('keys-search');

    if (badgesToggle) {
      badgesToggle.checked = this.showBadges;
      badgesToggle.addEventListener('change', () => this.setShowBadges(badgesToggle.checked));
    }

    if (openBtn) {
      openBtn.addEventListener('click', () => {
        this.capturingActionId = null;
        this.modal.classList.remove('hidden');
        this.renderEditorList();
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.capturingActionId = null;
        this.modal.classList.add('hidden');
      });
    }

    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) {
        this.capturingActionId = null;
        this.modal.classList.add('hidden');
      }
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.capturingActionId = null;
        this.resetDefaults();
      });
    }

    this.modal.querySelectorAll('.keys-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modal.querySelectorAll('.keys-tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.activeTab = btn.dataset.tab;
        this.renderEditorList();
      });
    });

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchFilter = e.target.value.trim().toLowerCase();
        this.renderEditorList();
      });
    }

    this.listEl = document.getElementById('keys-editor-list');
  }

  renderEditorList() {
    if (!this.listEl) return;

    const filtered = KEY_ACTIONS.filter((act) => {
      if (this.activeTab !== 'ALL' && act.group !== this.activeTab) return false;
      if (this.searchFilter) {
        const keyLbl = formatCodeAzerty(this.bindings[act.id]).toLowerCase();
        const hay = `${act.label} ${act.cat} ${keyLbl}`.toLowerCase();
        if (!hay.includes(this.searchFilter)) return false;
      }
      return true;
    });

    // Group by category
    const byCat = new Map();
    for (const act of filtered) {
      if (!byCat.has(act.cat)) byCat.set(act.cat, []);
      byCat.get(act.cat).push(act);
    }

    this.listEl.innerHTML = '';
    if (byCat.size === 0) {
      this.listEl.innerHTML = '<div class="usb-empty">Aucune commande trouvée pour ce filtre.</div>';
      return;
    }

    for (const [catName, actions] of byCat.entries()) {
      const section = document.createElement('div');
      section.className = 'keys-cat-block';
      section.innerHTML = `<div class="keys-cat-title">${catName}</div>`;

      const grid = document.createElement('div');
      grid.className = 'keys-rows-grid';

      for (const act of actions) {
        const code = this.bindings[act.id];
        const isCapturing = this.capturingActionId === act.id;
        const row = document.createElement('div');
        row.className = `key-bind-row ${isCapturing ? 'capturing' : ''}`;
        row.innerHTML = `
          <span class="key-bind-label">${act.label}</span>
          <div class="key-bind-controls">
            <button class="key-cap-btn ${code ? 'assigned' : 'empty'} ${isCapturing ? 'listening' : ''}" data-action="${act.id}" title="Cliquez puis appuyez sur la touche souhaitée">
              ${isCapturing ? 'Appuyez sur une touche…' : formatCodeAzerty(code)}
            </button>
            ${code ? `<button class="key-clear-btn" data-action="${act.id}" title="Supprimer ce raccourci">✕</button>` : ''}
          </div>
        `;

        row.querySelector('.key-cap-btn').addEventListener('click', () => {
          this.capturingActionId = isCapturing ? null : act.id;
          this.renderEditorList();
        });

        const clearBtn = row.querySelector('.key-clear-btn');
        if (clearBtn) {
          clearBtn.addEventListener('click', () => {
            if (this.capturingActionId === act.id) this.capturingActionId = null;
            this.setBinding(act.id, null);
          });
        }

        grid.appendChild(row);
      }

      section.appendChild(grid);
      this.listEl.appendChild(section);
    }
  }
}

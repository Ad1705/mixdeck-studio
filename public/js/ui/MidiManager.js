/**
 * MidiManager — Contrôle matériel USB-MIDI en temps réel via l'API Web MIDI.
 *
 * Fonctionnalités :
 * - Détection Plug & Play des contrôleurs DJ USB-MIDI (Pioneer DDJ-200, DDJ-FLX4, DDJ-400,
 *   DDJ-1000, Hercules Inpulse, Numark, Akai, contrôleurs génériques...)
 * - Préréglages prêts à l'emploi : Pioneer DDJ-FLX4 / 400 / 1000, Pioneer DDJ-200, Personnalisé
 * - Support complet :
 *   • Boutons Note On/Off & CC (avec mode maintien pour CUE / REV / Jog Touch)
 *   • Faders & Potentiomètres 7-bit ET 14-bit Pioneer (MSB + LSB combinés pour une précision club)
 *   • Jog Wheels relatifs (64-centered : scratch en mode Vinyle ou pitch bend sur la bordure)
 * - MIDI Learn en 1 clic sur chaque commande + Moniteur MIDI en direct
 * - Retour LED matériel (Play, Cue, Sync, PFL, Boucles, Hot Cues, Beat FX) vers le contrôleur
 * - Persistance automatique dans localStorage
 */

const STORAGE_KEY = 'mixdeck_midi_config_v1';

export const MIDI_ACTIONS = [
  // ==================== PLATINE A ====================
  { id: 'deckA.play', group: 'A', cat: 'Transport', type: 'button', label: 'Play / Pause A', led: true },
  { id: 'deckA.cue', group: 'A', cat: 'Transport', type: 'button', hold: true, label: 'CUE A (maintenir)', led: true },
  { id: 'deckA.sync', group: 'A', cat: 'Transport', type: 'button', label: 'SYNC A (BPM & Phase)', led: true },
  { id: 'deckA.jog.touch', group: 'A', cat: 'Jog Wheel & Tempo', type: 'button', hold: true, label: 'Toucher Plateau (Vinyl) A' },
  { id: 'deckA.jog.turn', group: 'A', cat: 'Jog Wheel & Tempo', type: 'jog', label: 'Rotation Jog Wheel A' },
  { id: 'deckA.pitch', group: 'A', cat: 'Jog Wheel & Tempo', type: 'cc', label: 'Pitch Fader (Tempo) A' },
  { id: 'deckA.pitch.reset', group: 'A', cat: 'Jog Wheel & Tempo', type: 'button', label: 'Reset Pitch 0% A' },
  { id: 'deckA.bend.minus', group: 'A', cat: 'Jog Wheel & Tempo', type: 'button', hold: true, label: 'Pitch Bend − A' },
  { id: 'deckA.bend.plus', group: 'A', cat: 'Jog Wheel & Tempo', type: 'button', hold: true, label: 'Pitch Bend + A' },
  { id: 'deckA.vinyl', group: 'A', cat: 'Modes Plateau', type: 'button', label: 'Mode Vinyle ON/OFF A' },
  { id: 'deckA.slip', group: 'A', cat: 'Modes Plateau', type: 'button', label: 'Slip Mode A', led: true },
  { id: 'deckA.quantize', group: 'A', cat: 'Modes Plateau', type: 'button', label: 'Quantize (Q) A', led: true },
  { id: 'deckA.rev', group: 'A', cat: 'Modes Plateau', type: 'button', hold: true, label: 'Reverse / Censor A' },

  { id: 'deckA.loop.4', group: 'A', cat: 'Boucles & Beat Jump', type: 'button', label: 'Auto-Loop 4 temps A', led: true },
  { id: 'deckA.loop.in', group: 'A', cat: 'Boucles & Beat Jump', type: 'button', label: 'Loop IN A' },
  { id: 'deckA.loop.out', group: 'A', cat: 'Boucles & Beat Jump', type: 'button', label: 'Loop OUT A' },
  { id: 'deckA.loop.exit', group: 'A', cat: 'Boucles & Beat Jump', type: 'button', label: 'Reloop / Exit A', led: true },
  { id: 'deckA.loop.half', group: 'A', cat: 'Boucles & Beat Jump', type: 'button', label: 'Boucle ÷2 A' },
  { id: 'deckA.loop.double', group: 'A', cat: 'Boucles & Beat Jump', type: 'button', label: 'Boucle ×2 A' },
  { id: 'deckA.jump.-4', group: 'A', cat: 'Boucles & Beat Jump', type: 'button', label: 'Beat Jump −4 A' },
  { id: 'deckA.jump.+4', group: 'A', cat: 'Boucles & Beat Jump', type: 'button', label: 'Beat Jump +4 A' },

  { id: 'deckA.hotcue.0', group: 'A', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 1 A', led: true },
  { id: 'deckA.hotcue.1', group: 'A', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 2 A', led: true },
  { id: 'deckA.hotcue.2', group: 'A', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 3 A', led: true },
  { id: 'deckA.hotcue.3', group: 'A', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 4 A', led: true },
  { id: 'deckA.hotcue.4', group: 'A', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 5 A', led: true },
  { id: 'deckA.hotcue.5', group: 'A', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 6 A', led: true },
  { id: 'deckA.hotcue.6', group: 'A', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 7 A', led: true },
  { id: 'deckA.hotcue.7', group: 'A', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 8 A', led: true },

  { id: 'deckA.stem.vocals', group: 'A', cat: 'Stems (VOC/DRM/BAS/INS)', type: 'button', label: 'Stem Voix (VOC) A', led: true },
  { id: 'deckA.stem.drums', group: 'A', cat: 'Stems (VOC/DRM/BAS/INS)', type: 'button', label: 'Stem Batterie (DRM) A', led: true },
  { id: 'deckA.stem.bass', group: 'A', cat: 'Stems (VOC/DRM/BAS/INS)', type: 'button', label: 'Stem Basse (BAS) A', led: true },
  { id: 'deckA.stem.other', group: 'A', cat: 'Stems (VOC/DRM/BAS/INS)', type: 'button', label: 'Stem Instruments (INS) A', led: true },

  { id: 'deckA.fader', group: 'A', cat: 'Canal A (Mixer)', type: 'cc', label: 'Fader Volume Canal A' },
  { id: 'deckA.trim', group: 'A', cat: 'Canal A (Mixer)', type: 'cc', label: 'Gain / Trim A' },
  { id: 'deckA.eq.high', group: 'A', cat: 'Canal A (Mixer)', type: 'cc', label: 'EQ Aigus (HIGH) A' },
  { id: 'deckA.eq.mid', group: 'A', cat: 'Canal A (Mixer)', type: 'cc', label: 'EQ Médiums (MID) A' },
  { id: 'deckA.eq.low', group: 'A', cat: 'Canal A (Mixer)', type: 'cc', label: 'EQ Basses (LOW) A' },
  { id: 'deckA.filter', group: 'A', cat: 'Canal A (Mixer)', type: 'cc', label: 'Filtre Color FX A' },
  { id: 'deckA.pfl', group: 'A', cat: 'Canal A (Mixer)', type: 'button', label: 'Pré-écoute Casque (CUE) A', led: true },
  { id: 'deckA.kill.low', group: 'A', cat: 'Canal A (Mixer)', type: 'button', label: 'EQ Kill Basses A', led: true },

  // ==================== PLATINE B ====================
  { id: 'deckB.play', group: 'B', cat: 'Transport', type: 'button', label: 'Play / Pause B', led: true },
  { id: 'deckB.cue', group: 'B', cat: 'Transport', type: 'button', hold: true, label: 'CUE B (maintenir)', led: true },
  { id: 'deckB.sync', group: 'B', cat: 'Transport', type: 'button', label: 'SYNC B (BPM & Phase)', led: true },
  { id: 'deckB.jog.touch', group: 'B', cat: 'Jog Wheel & Tempo', type: 'button', hold: true, label: 'Toucher Plateau (Vinyl) B' },
  { id: 'deckB.jog.turn', group: 'B', cat: 'Jog Wheel & Tempo', type: 'jog', label: 'Rotation Jog Wheel B' },
  { id: 'deckB.pitch', group: 'B', cat: 'Jog Wheel & Tempo', type: 'cc', label: 'Pitch Fader (Tempo) B' },
  { id: 'deckB.pitch.reset', group: 'B', cat: 'Jog Wheel & Tempo', type: 'button', label: 'Reset Pitch 0% B' },
  { id: 'deckB.bend.minus', group: 'B', cat: 'Jog Wheel & Tempo', type: 'button', hold: true, label: 'Pitch Bend − B' },
  { id: 'deckB.bend.plus', group: 'B', cat: 'Jog Wheel & Tempo', type: 'button', hold: true, label: 'Pitch Bend + B' },
  { id: 'deckB.vinyl', group: 'B', cat: 'Modes Plateau', type: 'button', label: 'Mode Vinyle ON/OFF B' },
  { id: 'deckB.slip', group: 'B', cat: 'Modes Plateau', type: 'button', label: 'Slip Mode B', led: true },
  { id: 'deckB.quantize', group: 'B', cat: 'Modes Plateau', type: 'button', label: 'Quantize (Q) B', led: true },
  { id: 'deckB.rev', group: 'B', cat: 'Modes Plateau', type: 'button', hold: true, label: 'Reverse / Censor B' },

  { id: 'deckB.loop.4', group: 'B', cat: 'Boucles & Beat Jump', type: 'button', label: 'Auto-Loop 4 temps B', led: true },
  { id: 'deckB.loop.in', group: 'B', cat: 'Boucles & Beat Jump', type: 'button', label: 'Loop IN B' },
  { id: 'deckB.loop.out', group: 'B', cat: 'Boucles & Beat Jump', type: 'button', label: 'Loop OUT B' },
  { id: 'deckB.loop.exit', group: 'B', cat: 'Boucles & Beat Jump', type: 'button', label: 'Reloop / Exit B', led: true },
  { id: 'deckB.loop.half', group: 'B', cat: 'Boucles & Beat Jump', type: 'button', label: 'Boucle ÷2 B' },
  { id: 'deckB.loop.double', group: 'B', cat: 'Boucles & Beat Jump', type: 'button', label: 'Boucle ×2 B' },
  { id: 'deckB.jump.-4', group: 'B', cat: 'Boucles & Beat Jump', type: 'button', label: 'Beat Jump −4 B' },
  { id: 'deckB.jump.+4', group: 'B', cat: 'Boucles & Beat Jump', type: 'button', label: 'Beat Jump +4 B' },

  { id: 'deckB.hotcue.0', group: 'B', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 1 B', led: true },
  { id: 'deckB.hotcue.1', group: 'B', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 2 B', led: true },
  { id: 'deckB.hotcue.2', group: 'B', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 3 B', led: true },
  { id: 'deckB.hotcue.3', group: 'B', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 4 B', led: true },
  { id: 'deckB.hotcue.4', group: 'B', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 5 B', led: true },
  { id: 'deckB.hotcue.5', group: 'B', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 6 B', led: true },
  { id: 'deckB.hotcue.6', group: 'B', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 7 B', led: true },
  { id: 'deckB.hotcue.7', group: 'B', cat: 'Performance Pads (Hot Cues)', type: 'button', label: 'Hot Cue 8 B', led: true },

  { id: 'deckB.stem.vocals', group: 'B', cat: 'Stems (VOC/DRM/BAS/INS)', type: 'button', label: 'Stem Voix (VOC) B', led: true },
  { id: 'deckB.stem.drums', group: 'B', cat: 'Stems (VOC/DRM/BAS/INS)', type: 'button', label: 'Stem Batterie (DRM) B', led: true },
  { id: 'deckB.stem.bass', group: 'B', cat: 'Stems (VOC/DRM/BAS/INS)', type: 'button', label: 'Stem Basse (BAS) B', led: true },
  { id: 'deckB.stem.other', group: 'B', cat: 'Stems (VOC/DRM/BAS/INS)', type: 'button', label: 'Stem Instruments (INS) B', led: true },

  { id: 'deckB.fader', group: 'B', cat: 'Canal B (Mixer)', type: 'cc', label: 'Fader Volume Canal B' },
  { id: 'deckB.trim', group: 'B', cat: 'Canal B (Mixer)', type: 'cc', label: 'Gain / Trim B' },
  { id: 'deckB.eq.high', group: 'B', cat: 'Canal B (Mixer)', type: 'cc', label: 'EQ Aigus (HIGH) B' },
  { id: 'deckB.eq.mid', group: 'B', cat: 'Canal B (Mixer)', type: 'cc', label: 'EQ Médiums (MID) B' },
  { id: 'deckB.eq.low', group: 'B', cat: 'Canal B (Mixer)', type: 'cc', label: 'EQ Basses (LOW) B' },
  { id: 'deckB.filter', group: 'B', cat: 'Canal B (Mixer)', type: 'cc', label: 'Filtre Color FX B' },
  { id: 'deckB.pfl', group: 'B', cat: 'Canal B (Mixer)', type: 'button', label: 'Pré-écoute Casque (CUE) B', led: true },
  { id: 'deckB.kill.low', group: 'B', cat: 'Canal B (Mixer)', type: 'button', label: 'EQ Kill Basses B', led: true },

  // ==================== MIXER, FX & SAMPLER ====================
  { id: 'mixer.crossfader', group: 'MIXER', cat: 'Table de Mixage', type: 'cc', label: 'Crossfader A ↔ B' },
  { id: 'mixer.master', group: 'MIXER', cat: 'Table de Mixage', type: 'cc', label: 'Volume Master' },
  { id: 'mixer.cueMix', group: 'MIXER', cat: 'Casque', type: 'cc', label: 'Balance Casque (CUE / MST)' },
  { id: 'mixer.cueVol', group: 'MIXER', cat: 'Casque', type: 'cc', label: 'Volume Casque (LEVEL)' },
  { id: 'mixer.fx.level', group: 'MIXER', cat: 'Beat FX', type: 'cc', label: 'Beat FX Depth / Level' },
  { id: 'mixer.fx.toggle', group: 'MIXER', cat: 'Beat FX', type: 'button', label: 'Beat FX ON / OFF', led: true },
  { id: 'sampler.0', group: 'MIXER', cat: 'Sampler FX Pads', type: 'button', label: 'Sampler 1 (HORN)' },
  { id: 'sampler.1', group: 'MIXER', cat: 'Sampler FX Pads', type: 'button', label: 'Sampler 2 (RISER)' },
  { id: 'sampler.2', group: 'MIXER', cat: 'Sampler FX Pads', type: 'button', label: 'Sampler 3 (DROP)' },
  { id: 'sampler.3', group: 'MIXER', cat: 'Sampler FX Pads', type: 'button', label: 'Sampler 4 (LASER)' },
];

const ACTION_BY_ID = new Map(MIDI_ACTIONS.map((a) => [a.id, a]));

/**
 * Construit le mapping officiel Pioneer Rekordbox (DDJ-FLX4 / DDJ-400 / DDJ-1000).
 * Channels en 0-indexé : Ch 1 = 0, Ch 2 = 1, Ch 5 = 4 (Beat FX), Ch 7 = 6 (Mixer), Ch 8 = 7 (Pads A), Ch 10 = 9 (Pads B).
 */
function buildPioneerPreset(isDdj200 = false) {
  const m = {};
  const addDeck = (prefix, ch, padCh, filterCc) => {
    m[`${prefix}.play`] = { kind: 'note', ch, num: 0x0b };
    m[`${prefix}.cue`] = { kind: 'note', ch, num: 0x0c };
    m[`${prefix}.sync`] = { kind: 'note', ch, num: 0x58 };
    m[`${prefix}.pfl`] = { kind: 'note', ch, num: 0x54 };

    m[`${prefix}.jog.touch`] = { kind: 'note', ch, num: 0x36 };
    m[`${prefix}.jog.turn`] = { kind: 'cc', ch, num: 0x21, altNum: 0x22 };

    m[`${prefix}.pitch`] = { kind: 'cc', ch, num: 0x00, lsb: 0x20 };
    m[`${prefix}.eq.high`] = { kind: 'cc', ch, num: 0x07 };
    m[`${prefix}.eq.mid`] = { kind: 'cc', ch, num: 0x0b };
    m[`${prefix}.eq.low`] = { kind: 'cc', ch, num: 0x0f };
    m[`${prefix}.fader`] = { kind: 'cc', ch, num: 0x13, lsb: 0x33 };
    m[`${prefix}.filter`] = { kind: 'cc', ch: 6, num: filterCc };

    for (let i = 0; i < 8; i++) {
      m[`${prefix}.hotcue.${i}`] = { kind: 'note', ch: padCh, num: i };
    }

    if (!isDdj200) {
      m[`${prefix}.trim`] = { kind: 'cc', ch, num: 0x04 };
      m[`${prefix}.loop.in`] = { kind: 'note', ch, num: 0x10 };
      m[`${prefix}.loop.out`] = { kind: 'note', ch, num: 0x11 };
      m[`${prefix}.loop.half`] = { kind: 'note', ch, num: 0x12 };
      m[`${prefix}.loop.double`] = { kind: 'note', ch, num: 0x13 };
      m[`${prefix}.loop.4`] = { kind: 'note', ch, num: 0x14 };
      m[`${prefix}.loop.exit`] = { kind: 'note', ch, num: 0x4d };
    }
  };

  addDeck('deckA', 0, 7, 0x17);
  addDeck('deckB', 1, 9, 0x18);

  m['mixer.crossfader'] = { kind: 'cc', ch: 6, num: 0x1f, lsb: 0x3f };
  if (!isDdj200) {
    m['mixer.master'] = { kind: 'cc', ch: 6, num: 0x08 };
    m['mixer.cueMix'] = { kind: 'cc', ch: 6, num: 0x0c };
    m['mixer.cueVol'] = { kind: 'cc', ch: 6, num: 0x0d };
    m['mixer.fx.level'] = { kind: 'cc', ch: 4, num: 0x02 };
    m['mixer.fx.toggle'] = { kind: 'note', ch: 4, num: 0x47 };
  }
  return m;
}

/**
 * Construit le mapping USB-MIDI officiel pour la Numark Mixtrack 3 / Mixtrack Pro 3 (Serato).
 * - Deck A : Ch 1 (0) transport/mixer/jog + Ch 5 (4) Performance Pads
 * - Deck B : Ch 2 (1) transport/mixer/jog + Ch 6 (5) Performance Pads
 * - Jog Wheel : encodage relatif complément à 2 (twos : 1..63 = +, 127..65 = -)
 * - Pitch Fader 100mm : 14-bit CC 0x09 (MSB) + 0x29 (LSB)
 */
function buildNumarkMixtrack3Preset() {
  const m = {};
  const addDeck = (prefix, ch, padCh) => {
    m[`${prefix}.play`] = { kind: 'note', ch, num: 0x00 };
    m[`${prefix}.cue`] = { kind: 'note', ch, num: 0x01 };
    m[`${prefix}.sync`] = { kind: 'note', ch, num: 0x02 };
    m[`${prefix}.bend.minus`] = { kind: 'note', ch, num: 0x03 };
    m[`${prefix}.bend.plus`] = { kind: 'note', ch, num: 0x04 };
    m[`${prefix}.jog.touch`] = { kind: 'note', ch, num: 0x06 };
    m[`${prefix}.vinyl`] = { kind: 'note', ch, num: 0x07 };
    m[`${prefix}.pfl`] = { kind: 'note', ch, num: 0x1b };

    m[`${prefix}.jog.turn`] = { kind: 'cc', ch, num: 0x06, jogMode: 'twos' };
    m[`${prefix}.pitch`] = { kind: 'cc', ch, num: 0x09, lsb: 0x29 };
    m[`${prefix}.eq.high`] = { kind: 'cc', ch, num: 0x17 };
    m[`${prefix}.eq.mid`] = { kind: 'cc', ch, num: 0x18 };
    m[`${prefix}.eq.low`] = { kind: 'cc', ch, num: 0x19 };
    m[`${prefix}.filter`] = { kind: 'cc', ch, num: 0x1a };
    m[`${prefix}.fader`] = { kind: 'cc', ch, num: 0x1c };

    // 8 Performance Pads (Hot Cues 1..8 sur Mixtrack 3 / Pro 3)
    for (let i = 0; i < 8; i++) {
      m[`${prefix}.hotcue.${i}`] = { kind: 'note', ch: padCh, num: 0x14 + i };
    }
    // Loop section (Shift / Loop pads)
    m[`${prefix}.loop.in`] = { kind: 'note', ch: padCh, num: 0x20 };
    m[`${prefix}.loop.out`] = { kind: 'note', ch: padCh, num: 0x21 };
    m[`${prefix}.loop.exit`] = { kind: 'note', ch: padCh, num: 0x22 };
    m[`${prefix}.loop.4`] = { kind: 'note', ch: padCh, num: 0x23 };
  };

  addDeck('deckA', 0, 4);
  addDeck('deckB', 1, 5);

  // Global Mixer & Beat FX (Ch 1 & Ch 9)
  m['mixer.crossfader'] = { kind: 'cc', ch: 0, num: 0x08 };
  m['mixer.master'] = { kind: 'cc', ch: 0, num: 0x0a };
  m['mixer.cueMix'] = { kind: 'cc', ch: 0, num: 0x0b };
  m['mixer.cueVol'] = { kind: 'cc', ch: 0, num: 0x0c };
  m['mixer.fx.toggle'] = { kind: 'note', ch: 8, num: 0x00 };
  m['mixer.fx.level'] = { kind: 'cc', ch: 8, num: 0x08 };
  return m;
}

/**
 * Mapping USB-MIDI officiel Hercules DJControl Inpulse 500.
 * - Mixer global : Ch 1 (0)
 * - Platine A : Ch 2 (1) transport/mixer/jog + Ch 7 (6) 8 Pads
 * - Platine B : Ch 3 (2) transport/mixer/jog + Ch 8 (7) 8 Pads
 */
function buildHerculesInpulse500Preset() {
  const m = {};
  const addDeck = (prefix, ch, padCh) => {
    m[`${prefix}.vinyl`] = { kind: 'note', ch, num: 0x03 };
    m[`${prefix}.sync`] = { kind: 'note', ch, num: 0x05 };
    m[`${prefix}.cue`] = { kind: 'note', ch, num: 0x06 };
    m[`${prefix}.play`] = { kind: 'note', ch, num: 0x07 };
    m[`${prefix}.jog.touch`] = { kind: 'note', ch, num: 0x08 };
    m[`${prefix}.loop.in`] = { kind: 'note', ch, num: 0x09 };
    m[`${prefix}.loop.out`] = { kind: 'note', ch, num: 0x0a };
    m[`${prefix}.loop.exit`] = { kind: 'note', ch, num: 0x0b };
    m[`${prefix}.pfl`] = { kind: 'note', ch, num: 0x0c };

    m[`${prefix}.fader`] = { kind: 'cc', ch, num: 0x00 };
    m[`${prefix}.filter`] = { kind: 'cc', ch, num: 0x01 };
    m[`${prefix}.eq.low`] = { kind: 'cc', ch, num: 0x02 };
    m[`${prefix}.eq.mid`] = { kind: 'cc', ch, num: 0x03 };
    m[`${prefix}.eq.high`] = { kind: 'cc', ch, num: 0x04 };
    m[`${prefix}.trim`] = { kind: 'cc', ch, num: 0x05 };
    m[`${prefix}.pitch`] = { kind: 'cc', ch, num: 0x08 };
    m[`${prefix}.jog.turn`] = { kind: 'cc', ch, num: 0x0a, jogMode: 'twos' };

    for (let i = 0; i < 8; i++) {
      m[`${prefix}.hotcue.${i}`] = { kind: 'note', ch: padCh, num: i };
    }
  };

  addDeck('deckA', 1, 6);
  addDeck('deckB', 2, 7);

  m['mixer.crossfader'] = { kind: 'cc', ch: 0, num: 0x00 };
  m['mixer.master'] = { kind: 'cc', ch: 0, num: 0x03 };
  m['mixer.cueVol'] = { kind: 'cc', ch: 0, num: 0x04 };
  m['mixer.cueMix'] = { kind: 'cc', ch: 0, num: 0x05 };
  m['mixer.fx.toggle'] = { kind: 'note', ch: 0, num: 0x06 };
  m['mixer.fx.level'] = { kind: 'cc', ch: 0, num: 0x06 };
  return m;
}

/**
 * Mapping USB-MIDI Roland DJ-202 (Serato).
 * - Deck A : Ch 1 (0) + Ch 5 (4) 8 Pads
 * - Deck B : Ch 2 (1) + Ch 6 (5) 8 Pads
 * - Mixer : Ch 7 (6)
 */
function buildRolandDj202Preset() {
  const m = {};
  const addDeck = (prefix, ch, padCh) => {
    m[`${prefix}.play`] = { kind: 'note', ch, num: 0x00 };
    m[`${prefix}.cue`] = { kind: 'note', ch, num: 0x01 };
    m[`${prefix}.sync`] = { kind: 'note', ch, num: 0x02 };
    m[`${prefix}.pfl`] = { kind: 'note', ch, num: 0x04 };
    m[`${prefix}.jog.touch`] = { kind: 'note', ch, num: 0x06 };
    m[`${prefix}.loop.4`] = { kind: 'note', ch, num: 0x10 };
    m[`${prefix}.loop.in`] = { kind: 'note', ch, num: 0x11 };
    m[`${prefix}.loop.out`] = { kind: 'note', ch, num: 0x12 };
    m[`${prefix}.loop.exit`] = { kind: 'note', ch, num: 0x13 };

    m[`${prefix}.pitch`] = { kind: 'cc', ch, num: 0x09, lsb: 0x29 };
    m[`${prefix}.jog.turn`] = { kind: 'cc', ch, num: 0x06, jogMode: 'pioneer64' };
    m[`${prefix}.trim`] = { kind: 'cc', ch, num: 0x16 };
    m[`${prefix}.eq.high`] = { kind: 'cc', ch, num: 0x17 };
    m[`${prefix}.eq.mid`] = { kind: 'cc', ch, num: 0x18 };
    m[`${prefix}.eq.low`] = { kind: 'cc', ch, num: 0x19 };
    m[`${prefix}.filter`] = { kind: 'cc', ch, num: 0x1a };
    m[`${prefix}.fader`] = { kind: 'cc', ch, num: 0x1c };

    for (let i = 0; i < 8; i++) {
      m[`${prefix}.hotcue.${i}`] = { kind: 'note', ch: padCh, num: i };
    }
  };

  addDeck('deckA', 0, 4);
  addDeck('deckB', 1, 5);

  m['mixer.crossfader'] = { kind: 'cc', ch: 6, num: 0x08 };
  m['mixer.master'] = { kind: 'cc', ch: 6, num: 0x0a };
  m['mixer.cueMix'] = { kind: 'cc', ch: 6, num: 0x0b };
  m['mixer.cueVol'] = { kind: 'cc', ch: 6, num: 0x0c };
  m['mixer.fx.toggle'] = { kind: 'note', ch: 8, num: 0x00 };
  m['mixer.fx.level'] = { kind: 'cc', ch: 8, num: 0x02 };
  return m;
}

/**
 * Mapping USB-MIDI officiel Numark Party Mix / Party Mix MKII (Serato DJ Lite).
 * - Platine 1 (A) : Ch 1 (0) transport/jog/pitch/EQ(2-band)+Filter + Ch 5 (4) 4 Pads
 * - Platine 2 (B) : Ch 2 (1) transport/jog/pitch/EQ(2-band)+Filter + Ch 6 (5) 4 Pads
 * - Mixer global : Ch 16 (15) Crossfader & Master
 */
function buildNumarkPartyMix2Preset() {
  const m = {};
  const addDeck = (prefix, ch, padCh) => {
    m[`${prefix}.play`] = { kind: 'note', ch, num: 0x00 };
    m[`${prefix}.cue`] = { kind: 'note', ch, num: 0x01 };
    m[`${prefix}.sync`] = { kind: 'note', ch, num: 0x02 };
    m[`${prefix}.jog.touch`] = { kind: 'note', ch, num: 0x06 };
    m[`${prefix}.pfl`] = { kind: 'note', ch, num: 0x1b };

    m[`${prefix}.jog.turn`] = { kind: 'cc', ch, num: 0x06, jogMode: 'twos' };
    m[`${prefix}.pitch`] = { kind: 'cc', ch, num: 0x09 };
    m[`${prefix}.trim`] = { kind: 'cc', ch, num: 0x16 };
    m[`${prefix}.eq.high`] = { kind: 'cc', ch, num: 0x17 };
    m[`${prefix}.eq.low`] = { kind: 'cc', ch, num: 0x19 };
    m[`${prefix}.filter`] = { kind: 'cc', ch, num: 0x1a };
    m[`${prefix}.fader`] = { kind: 'cc', ch, num: 0x1c };

    // 4 Performance Pads (Cue / Loop / Sampler / Effect)
    for (let i = 0; i < 4; i++) {
      m[`${prefix}.hotcue.${i}`] = { kind: 'note', ch: padCh, num: 0x14 + i };
    }
    m[`${prefix}.loop.4`] = { kind: 'note', ch: padCh, num: 0x20 };
    m[`${prefix}.loop.exit`] = { kind: 'note', ch: padCh, num: 0x21 };
  };

  addDeck('deckA', 0, 4);
  addDeck('deckB', 1, 5);

  m['mixer.crossfader'] = { kind: 'cc', ch: 15, num: 0x08 };
  m['mixer.master'] = { kind: 'cc', ch: 15, num: 0x0a };
  m['mixer.cueVol'] = { kind: 'cc', ch: 15, num: 0x0c };
  return m;
}

/**
 * Mapping USB-MIDI Native Instruments Traktor Kontrol S4 MK3 (Mode MIDI).
 * - Deck A : Ch 1 (0) transport/jog/pitch/loops + Ch 5 (4) 8 RGB Pads
 * - Deck B : Ch 2 (1) transport/jog/pitch/loops + Ch 6 (5) 8 RGB Pads
 * - Mixer & Mixer FX : Ch 3 (2)
 */
function buildTraktorS4Mk3Preset() {
  const m = {};
  const addDeck = (prefix, ch, padCh) => {
    m[`${prefix}.play`] = { kind: 'note', ch, num: 0x00 };
    m[`${prefix}.cue`] = { kind: 'note', ch, num: 0x01 };
    m[`${prefix}.sync`] = { kind: 'note', ch, num: 0x02 };
    m[`${prefix}.vinyl`] = { kind: 'note', ch, num: 0x03 };
    m[`${prefix}.pfl`] = { kind: 'note', ch, num: 0x04 };
    m[`${prefix}.jog.touch`] = { kind: 'note', ch, num: 0x06 };
    m[`${prefix}.loop.4`] = { kind: 'note', ch, num: 0x10 };
    m[`${prefix}.loop.in`] = { kind: 'note', ch, num: 0x11 };
    m[`${prefix}.loop.out`] = { kind: 'note', ch, num: 0x12 };
    m[`${prefix}.loop.exit`] = { kind: 'note', ch, num: 0x13 };

    m[`${prefix}.jog.turn`] = { kind: 'cc', ch, num: 0x06, jogMode: 'twos' };
    m[`${prefix}.pitch`] = { kind: 'cc', ch, num: 0x09 };
    m[`${prefix}.trim`] = { kind: 'cc', ch, num: 0x10 };
    m[`${prefix}.eq.high`] = { kind: 'cc', ch, num: 0x11 };
    m[`${prefix}.eq.mid`] = { kind: 'cc', ch, num: 0x12 };
    m[`${prefix}.eq.low`] = { kind: 'cc', ch, num: 0x13 };
    m[`${prefix}.filter`] = { kind: 'cc', ch, num: 0x14 };
    m[`${prefix}.fader`] = { kind: 'cc', ch, num: 0x15 };

    for (let i = 0; i < 8; i++) {
      m[`${prefix}.hotcue.${i}`] = { kind: 'note', ch: padCh, num: i };
    }
  };

  addDeck('deckA', 0, 4);
  addDeck('deckB', 1, 5);

  m['mixer.crossfader'] = { kind: 'cc', ch: 2, num: 0x00 };
  m['mixer.master'] = { kind: 'cc', ch: 2, num: 0x01 };
  m['mixer.cueMix'] = { kind: 'cc', ch: 2, num: 0x02 };
  m['mixer.cueVol'] = { kind: 'cc', ch: 2, num: 0x03 };
  m['mixer.fx.toggle'] = { kind: 'note', ch: 2, num: 0x0a };
  m['mixer.fx.level'] = { kind: 'cc', ch: 2, num: 0x0a };
  return m;
}

export const MIDI_PRESETS = {
  pioneer_ddj_flx4: {
    name: 'Pioneer DDJ-FLX4 / 400 / GRV6 / REV1 / 1000',
    map: buildPioneerPreset(false),
  },
  pioneer_ddj_200: {
    name: 'Pioneer DDJ-200',
    map: buildPioneerPreset(true),
  },
  numark_partymix_2: {
    name: 'Numark Party Mix / Party Mix MKII (Serato)',
    map: buildNumarkPartyMix2Preset(),
  },
  numark_mixtrack_3: {
    name: 'Numark Mixtrack 3 / Pro 3 (Serato)',
    map: buildNumarkMixtrack3Preset(),
  },
  hercules_inpulse_500: {
    name: 'Hercules DJControl Inpulse 500',
    map: buildHerculesInpulse500Preset(),
  },
  roland_dj_202: {
    name: 'Roland DJ-202 (Serato)',
    map: buildRolandDj202Preset(),
  },
  traktor_s4_mk3: {
    name: 'Traktor Kontrol S4 MK3 (Mode MIDI)',
    map: buildTraktorS4Mk3Preset(),
  },
  custom: {
    name: 'Générique / Vide (MIDI Learn 1 clic)',
    map: {},
  },
};

export function formatMidiBinding(bind) {
  if (!bind) return '—';
  const ch = (bind.ch ?? 0) + 1;
  if (bind.kind === 'note') {
    return `CH${ch} · Note ${bind.num}`;
  }
  if (bind.kind === 'cc') {
    const extra = bind.lsb !== undefined ? ' 14b' : '';
    return `CH${ch} · CC ${bind.num}${extra}`;
  }
  return '—';
}

export class MidiManager {
  constructor(callbacks, onToast) {
    // callbacks: { onButton(actionId, pressed, velocity), onCC(actionId, norm01), onJog(actionId, delta) }
    this.callbacks = callbacks || {};
    this.onToast = onToast || (() => {});

    this.midiAccess = null;
    this.supported = typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
    this.connectedInputs = [];
    this.connectedOutputs = [];

    this.presetId = 'pioneer_ddj_flx4';
    this.mappings = {};
    this.invertPitch = false;
    this.ledFeedback = true;

    this.learningActionId = null;
    this.activeTab = 'A';
    this.searchFilter = '';
    this.lastMonitorText = 'En attente d\'un signal USB-MIDI…';

    // 14-bit MSB cache: "ch:cc" -> msb value (0..127)
    this._msbCache = new Map();
    // LED dirty-check cache: actionId -> boolean
    this._ledState = new Map();
    // Echo guard: ignore looped-back packets matching an LED we sent <80ms ago
    this._recentLedOut = new Map();
    this._lookupNote = new Map();
    this._lookupCC = new Map();
    this._lookupLsb = new Map();

    this._loadConfig();
    this._rebuildLookup();
    this._initModalUI();

    if (this.supported) {
      this.connect(true);
    } else {
      this._updateStatusUI();
    }
  }

  _loadConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        this.presetId = MIDI_PRESETS[saved.presetId] ? saved.presetId : 'pioneer_ddj_flx4';
        this.mappings = saved.mappings && typeof saved.mappings === 'object'
          ? saved.mappings
          : { ...MIDI_PRESETS[this.presetId].map };
        this.invertPitch = Boolean(saved.invertPitch);
        this.ledFeedback = saved.ledFeedback !== false;
        return;
      }
    } catch (_) {}
    this.presetId = 'pioneer_ddj_flx4';
    this.mappings = { ...MIDI_PRESETS.pioneer_ddj_flx4.map };
  }

  _saveConfig() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        presetId: this.presetId,
        mappings: this.mappings,
        invertPitch: this.invertPitch,
        ledFeedback: this.ledFeedback,
      }));
    } catch (_) {}
  }

  _rebuildLookup() {
    this._lookupNote.clear();
    this._lookupCC.clear();
    this._lookupLsb.clear();

    for (const [actionId, bind] of Object.entries(this.mappings)) {
      if (!bind) continue;
      if (bind.kind === 'note') {
        this._lookupNote.set(`${bind.ch}:${bind.num}`, actionId);
      } else if (bind.kind === 'cc') {
        this._lookupCC.set(`${bind.ch}:${bind.num}`, actionId);
        if (bind.altNum !== undefined) {
          this._lookupCC.set(`${bind.ch}:${bind.altNum}`, actionId);
        }
        if (bind.lsb !== undefined) {
          this._lookupLsb.set(`${bind.ch}:${bind.lsb}`, { actionId, msbCc: bind.num, ch: bind.ch });
        }
      }
    }
  }

  applyPreset(presetId, silent = false) {
    const preset = MIDI_PRESETS[presetId];
    if (!preset) return;
    this.presetId = presetId;
    this.mappings = {};
    for (const [k, v] of Object.entries(preset.map)) {
      this.mappings[k] = { ...v };
    }
    this._rebuildLookup();
    this._saveConfig();
    this._ledState.clear();
    this.renderEditorList();
    if (this._presetSelect) this._presetSelect.value = presetId;
    if (!silent) {
      this.onToast(`Profil MIDI chargé : ${preset.name}`);
    }
  }

  setMapping(actionId, bind) {
    if (bind) {
      // Remove any duplicate mapping on another action
      for (const [otherId, otherBind] of Object.entries(this.mappings)) {
        if (otherId !== actionId && otherBind && otherBind.kind === bind.kind && otherBind.ch === bind.ch && otherBind.num === bind.num) {
          delete this.mappings[otherId];
        }
      }
      this.mappings[actionId] = bind;
    } else {
      delete this.mappings[actionId];
    }
    this._rebuildLookup();
    this._saveConfig();
    this.renderEditorList();
  }

  async connect(silent = false) {
    if (!this.supported) {
      if (!silent) this.onToast('Web MIDI non supporté par ce navigateur (utilisez Chrome, Edge, Brave ou Firefox).');
      this._updateStatusUI();
      return false;
    }
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      this.midiAccess = access;
      access.onstatechange = (e) => {
        this._refreshPorts();
        const port = e.port;
        if (port && port.type === 'input') {
          if (port.state === 'connected') {
            this.onToast(`🎹 Contrôleur MIDI branché : ${port.name}`);
            this._maybeAutoSelectPreset(port.name);
          } else if (port.state === 'disconnected') {
            this.onToast(`🎹 Contrôleur MIDI débranché : ${port.name}`);
          }
        }
      };
      this._refreshPorts();
      if (!silent) {
        if (this.connectedInputs.length > 0) {
          this.onToast(`🎹 ${this.connectedInputs.length} contrôleur(s) MIDI prêt(s) : ${this.connectedInputs.map((i) => i.name).join(', ')}`);
        } else {
          this.onToast('Web MIDI prêt — branchez votre platine DJ en USB.');
        }
      }
      return true;
    } catch (err) {
      if (!silent) {
        this.onToast(`Accès MIDI refusé ou indisponible (${err.message || 'permission requise'}).`);
      }
      this._updateStatusUI();
      return false;
    }
  }

  _maybeAutoSelectPreset(deviceName) {
    const name = String(deviceName || '').toUpperCase();
    if ((name.includes('PARTY MIX') || name.includes('PARTYMIX')) && this.presetId !== 'numark_partymix_2') {
      this.applyPreset('numark_partymix_2', false);
    } else if ((name.includes('KONTROL S4') || name.includes('TRAKTOR')) && this.presetId !== 'traktor_s4_mk3') {
      this.applyPreset('traktor_s4_mk3', false);
    } else if ((name.includes('INPULSE') || name.includes('HERCULES')) && this.presetId !== 'hercules_inpulse_500') {
      this.applyPreset('hercules_inpulse_500', false);
    } else if ((name.includes('DJ-202') || name.includes('ROLAND')) && this.presetId !== 'roland_dj_202') {
      this.applyPreset('roland_dj_202', false);
    } else if ((name.includes('MIXTRACK') || name.includes('NUMARK')) && this.presetId !== 'numark_mixtrack_3') {
      this.applyPreset('numark_mixtrack_3', false);
    } else if (name.includes('DDJ-200') && this.presetId !== 'pioneer_ddj_200') {
      this.applyPreset('pioneer_ddj_200', false);
    } else if ((name.includes('DDJ-FLX') || name.includes('DDJ-400') || name.includes('DDJ-GRV') || name.includes('DDJ-REV') || name.includes('DDJ-1000')) && this.presetId !== 'pioneer_ddj_flx4') {
      this.applyPreset('pioneer_ddj_flx4', false);
    }
  }

  _isIgnoredVirtualPort(port) {
    const name = String(port?.name || '');
    // Ignore Linux ALSA kernel loopback ("Midi Through Port-0") which echoes LED outputs back as button presses
    return /\bmidi\s*through\b|\bthrough\s*port\b/i.test(name);
  }

  _refreshPorts() {
    this.connectedInputs = [];
    this.connectedOutputs = [];
    if (!this.midiAccess) {
      this._updateStatusUI();
      return;
    }
    for (const input of this.midiAccess.inputs.values()) {
      if (this._isIgnoredVirtualPort(input)) {
        input.onmidimessage = null;
        continue;
      }
      if (input.state === 'connected') {
        this.connectedInputs.push(input);
        input.onmidimessage = (evt) => this._handleMidiMessage(evt, input.name);
      }
    }
    for (const output of this.midiAccess.outputs.values()) {
      if (this._isIgnoredVirtualPort(output)) continue;
      if (output.state === 'connected') {
        this.connectedOutputs.push(output);
      }
    }
    this._ledState.clear();
    this._updateStatusUI();
  }

  _handleMidiMessage(event, deviceName = '') {
    const data = event.data;
    if (!data || data.length < 2) return;
    const status = data[0];
    // Ignore MIDI clock / active sensing realtime spam (0xF8..0xFF)
    if (status >= 0xf8) return;

    const cmd = status & 0xf0;
    const ch = status & 0x0f;
    const d1 = data[1];
    const d2 = data.length > 2 ? data[2] : 0;

    // Echo guard: skip if this exact message was sent by our LED feedback <80ms ago
    const echoKey = `${status}:${d1}:${d2}`;
    const lastSent = this._recentLedOut.get(echoKey);
    if (lastSent && performance.now() - lastSent < 80) return;

    let kind = null;
    if (cmd === 0x90 || cmd === 0x80) kind = 'note';
    else if (cmd === 0xb0) kind = 'cc';
    else return;

    const isNoteOn = cmd === 0x90 && d2 > 0;
    const isNoteOff = cmd === 0x80 || (cmd === 0x90 && d2 === 0);

    // Live monitor display
    const monStr = kind === 'note'
      ? `CH ${ch + 1} · Note ${d1} ${isNoteOn ? `ON (${d2})` : 'OFF'}`
      : `CH ${ch + 1} · CC ${d1} = ${d2}`;
    this._updateMonitor(monStr, deviceName);

    // 1. MIDI Learn Capture Mode
    if (this.learningActionId) {
      const targetAct = ACTION_BY_ID.get(this.learningActionId);
      if (!targetAct) {
        this.learningActionId = null;
        return;
      }
      // For button learn, ignore Note Off / CC 0 release so we capture the press cleanly
      if (targetAct.type === 'button' && ((kind === 'note' && isNoteOff) || (kind === 'cc' && d2 === 0))) {
        return;
      }
      // For CC/Jog learn, require a CC message (ignore accidental button taps unless button)
      if ((targetAct.type === 'cc' || targetAct.type === 'jog') && kind !== 'cc') {
        return;
      }
      // Avoid capturing Pioneer LSB (32..63) immediately after MSB (0..31)
      if (targetAct.type === 'cc' && kind === 'cc' && d1 >= 32 && d1 <= 63 && this._msbCache.has(`${ch}:${d1 - 32}`)) {
        return;
      }

      const learned = { kind, ch, num: d1 };
      const actId = this.learningActionId;
      this.learningActionId = null;
      this.setMapping(actId, learned);
      this.onToast(`✓ MIDI appris : ${targetAct.label} → ${formatMidiBinding(learned)}`);
      return;
    }

    // 2. Dispatch Note messages
    if (kind === 'note') {
      const actionId = this._lookupNote.get(`${ch}:${d1}`);
      if (!actionId) return;
      const act = ACTION_BY_ID.get(actionId);
      if (!act) return;
      if (isNoteOn) {
        this.callbacks.onButton?.(actionId, true, d2);
      } else if (isNoteOff && act.hold) {
        this.callbacks.onButton?.(actionId, false, 0);
      }
      return;
    }

    // 3. Dispatch CC messages (7-bit, 14-bit Pioneer MSB+LSB, Relative Jog, or CC Button)
    if (kind === 'cc') {
      // Cache potential MSB (0..31)
      if (d1 < 32) {
        this._msbCache.set(`${ch}:${d1}`, d2);
      }

      // Check 14-bit LSB first
      const lsbEntry = this._lookupLsb.get(`${ch}:${d1}`);
      if (lsbEntry) {
        const msb = this._msbCache.get(`${ch}:${lsbEntry.msbCc}`) ?? 0;
        let norm = ((msb << 7) | d2) / 16383;
        if (this.invertPitch && lsbEntry.actionId.endsWith('.pitch')) {
          norm = 1 - norm;
        }
        this.callbacks.onCC?.(lsbEntry.actionId, norm);
        return;
      }

      const actionId = this._lookupCC.get(`${ch}:${d1}`);
      if (!actionId) return;
      const act = ACTION_BY_ID.get(actionId);
      if (!act) return;

      if (act.type === 'jog') {
        const bind = this.mappings[actionId];
        // Support both Numark Two's Complement (1..63 = +, 127..65 = -) and Pioneer 64-centered (>64 = +, <64 = -)
        let delta;
        if (bind && bind.jogMode === 'twos') {
          delta = d2 < 64 ? d2 : d2 - 128;
        } else {
          delta = d2 - 64;
        }
        if (delta !== 0) {
          this.callbacks.onJog?.(actionId, delta);
        }
      } else if (act.type === 'button') {
        const pressed = d2 >= 64;
        if (pressed || act.hold) {
          this.callbacks.onButton?.(actionId, pressed, d2);
        }
      } else {
        // Standard 7-bit CC (also fires immediately if controller doesn't send LSB)
        let norm = d2 / 127;
        if (this.invertPitch && actionId.endsWith('.pitch')) {
          norm = 1 - norm;
        }
        this.callbacks.onCC?.(actionId, norm);
      }
    }
  }

  /**
   * Met à jour les LEDs matérielles du contrôleur (Play, Cue, Sync, PFL, Boucles, Hot Cues, FX).
   * Dirty-checked : n'envoie des octets MIDI QUE lorsqu'un état change réellement.
   */
  syncLeds(stateMap) {
    if (!this.ledFeedback || this.connectedOutputs.length === 0) return;

    for (const [actionId, isLit] of Object.entries(stateMap)) {
      const lit = Boolean(isLit);
      if (this._ledState.get(actionId) === lit) continue;
      this._ledState.set(actionId, lit);

      const bind = this.mappings[actionId];
      if (!bind || bind.kind !== 'note') continue;

      const status = 0x90 | (bind.ch & 0x0f);
      const val = lit ? 0x7f : 0x00;
      const msg = [status, bind.num & 0x7f, val];
      this._recentLedOut.set(`${status}:${bind.num & 0x7f}:${val}`, performance.now());
      for (const out of this.connectedOutputs) {
        try {
          out.send(msg);
        } catch (_) {}
      }
    }
  }

  // ==================== MODAL UI ====================

  _initModalUI() {
    this.modal = document.getElementById('midi-modal');
    if (!this.modal) return;

    this._openBtn = document.getElementById('btn-midi');
    this._statusBadge = document.getElementById('midi-conn-badge');
    this._devicesList = document.getElementById('midi-devices-list');
    this._monitorEl = document.getElementById('midi-monitor-val');
    this._monitorLed = document.getElementById('midi-monitor-led');
    this._presetSelect = document.getElementById('midi-preset-select');
    this._listEl = document.getElementById('midi-editor-list');

    const closeBtn = document.getElementById('btn-close-midi');
    const refreshBtn = document.getElementById('btn-midi-refresh');
    const resetBtn = document.getElementById('btn-midi-reset');
    const invertPitchChk = document.getElementById('toggle-midi-invert-pitch');
    const ledChk = document.getElementById('toggle-midi-leds');
    const searchInput = document.getElementById('midi-search');

    if (this._presetSelect) {
      this._presetSelect.value = this.presetId;
      this._presetSelect.addEventListener('change', () => {
        this.learningActionId = null;
        this.applyPreset(this._presetSelect.value, false);
      });
    }

    if (invertPitchChk) {
      invertPitchChk.checked = this.invertPitch;
      invertPitchChk.addEventListener('change', () => {
        this.invertPitch = invertPitchChk.checked;
        this._saveConfig();
      });
    }

    if (ledChk) {
      ledChk.checked = this.ledFeedback;
      ledChk.addEventListener('change', () => {
        this.ledFeedback = ledChk.checked;
        this._saveConfig();
      });
    }

    if (this._openBtn) {
      this._openBtn.addEventListener('click', () => {
        this.learningActionId = null;
        this.modal.classList.remove('hidden');
        this._updateStatusUI();
        this.renderEditorList();
      });
    }

    const close = () => {
      this.learningActionId = null;
      this.modal.classList.add('hidden');
    };
    if (closeBtn) closeBtn.addEventListener('click', close);
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) close();
    });

    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => this.connect(false));
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.learningActionId = null;
        this.applyPreset(this.presetId, false);
      });
    }

    this.modal.querySelectorAll('.midi-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modal.querySelectorAll('.midi-tab-btn').forEach((b) => b.classList.remove('active'));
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

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.learningActionId) {
        e.preventDefault();
        e.stopPropagation();
        this.learningActionId = null;
        this.renderEditorList();
      }
    }, { capture: true });
  }

  _updateMonitor(text, deviceName) {
    this.lastMonitorText = deviceName ? `${text}  (${deviceName})` : text;
    if (this._monitorEl) {
      this._monitorEl.textContent = this.lastMonitorText;
    }
    if (this._monitorLed) {
      this._monitorLed.classList.add('flash');
      clearTimeout(this._monLedTimer);
      this._monLedTimer = setTimeout(() => {
        this._monitorLed?.classList.remove('flash');
      }, 110);
    }
  }

  _updateStatusUI() {
    const count = this.connectedInputs.length;
    if (this._openBtn) {
      this._openBtn.classList.toggle('midi-connected', count > 0);
    }

    if (this._statusBadge) {
      if (!this.supported) {
        this._statusBadge.textContent = '○ Web MIDI non supporté (utilisez Chrome / Edge / Firefox)';
        this._statusBadge.className = 'sc-conn-badge';
      } else if (count > 0) {
        this._statusBadge.textContent = `● ${count} contrôleur(s) connecté(s)`;
        this._statusBadge.className = 'sc-conn-badge connected';
      } else if (this.midiAccess) {
        this._statusBadge.textContent = '○ En attente d\'un contrôleur USB-MIDI';
        this._statusBadge.className = 'sc-conn-badge ready';
      } else {
        this._statusBadge.textContent = '○ Cliquez sur Scanner pour activer Web MIDI';
        this._statusBadge.className = 'sc-conn-badge';
      }
    }

    if (this._devicesList) {
      if (!this.supported) {
        this._devicesList.innerHTML = '<span class="midi-device-empty">Ce navigateur ne propose pas l\'API Web MIDI. Utilisez Chrome, Brave, Edge ou Firefox pour brancher une platine DJ USB.</span>';
      } else if (count === 0) {
        this._devicesList.innerHTML = '<span class="midi-device-empty">Aucun contrôleur USB-MIDI détecté pour l\'instant. Branchez votre Pioneer DDJ-200 / DDJ-FLX4 / DDJ-400 / Hercules / Numark en USB : la détection est automatique !</span>';
      } else {
        const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
          '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[c]));
        this._devicesList.innerHTML = this.connectedInputs.map((inp) => `
          <span class="midi-device-pill">🎹 ${esc(inp.name || 'Contrôleur MIDI')}${inp.manufacturer ? ` (${esc(inp.manufacturer)})` : ''}</span>
        `).join('');
      }
    }
  }

  renderEditorList() {
    if (!this._listEl) return;

    const filtered = MIDI_ACTIONS.filter((act) => {
      if (this.activeTab !== 'ALL' && act.group !== this.activeTab) return false;
      if (this.searchFilter) {
        const bindStr = formatMidiBinding(this.mappings[act.id]).toLowerCase();
        const hay = `${act.label} ${act.cat} ${act.type} ${bindStr}`.toLowerCase();
        if (!hay.includes(this.searchFilter)) return false;
      }
      return true;
    });

    const byCat = new Map();
    for (const act of filtered) {
      if (!byCat.has(act.cat)) byCat.set(act.cat, []);
      byCat.get(act.cat).push(act);
    }

    this._listEl.innerHTML = '';
    if (byCat.size === 0) {
      this._listEl.innerHTML = '<div class="usb-empty">Aucune commande MIDI trouvée pour ce filtre.</div>';
      return;
    }

    const typeTags = { button: 'BTN', cc: 'FADER', jog: 'JOG' };

    for (const [catName, actions] of byCat.entries()) {
      const section = document.createElement('div');
      section.className = 'keys-cat-block';
      section.innerHTML = `<div class="keys-cat-title">${catName}</div>`;

      const grid = document.createElement('div');
      grid.className = 'keys-rows-grid';

      for (const act of actions) {
        const bind = this.mappings[act.id];
        const isLearning = this.learningActionId === act.id;
        const row = document.createElement('div');
        row.className = `key-bind-row ${isLearning ? 'capturing' : ''}`;
        row.innerHTML = `
          <span class="key-bind-label">
            <span class="midi-type-tag midi-type-${act.type}">${typeTags[act.type] || 'MIDI'}</span>
            ${act.label}
          </span>
          <div class="key-bind-controls">
            <button class="key-cap-btn ${bind ? 'assigned' : 'empty'} ${isLearning ? 'listening' : ''}" data-action="${act.id}" title="MIDI Learn : cliquez puis actionnez le bouton, fader ou plateau sur votre contrôleur USB">
              ${isLearning ? 'Actionnez le contrôle…' : formatMidiBinding(bind)}
            </button>
            ${bind ? `<button class="key-clear-btn" data-action="${act.id}" title="Effacer ce mapping MIDI">✕</button>` : ''}
          </div>
        `;

        row.querySelector('.key-cap-btn').addEventListener('click', () => {
          this.learningActionId = isLearning ? null : act.id;
          this.renderEditorList();
        });

        const clearBtn = row.querySelector('.key-clear-btn');
        if (clearBtn) {
          clearBtn.addEventListener('click', () => {
            if (this.learningActionId === act.id) this.learningActionId = null;
            this.setMapping(act.id, null);
          });
        }

        grid.appendChild(row);
      }

      section.appendChild(grid);
      this._listEl.appendChild(section);
    }
  }
}

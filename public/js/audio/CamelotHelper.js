/**
 * CamelotHelper — Conversion des tonalités musicales vers la Roue de Camelot (1A–12A / 1B–12B)
 * et calcul de compatibilité harmonique pour des transitions DJ sans fausse note.
 */

const KEY_TO_CAMELOT = {
  // Minor keys (A)
  'abm': '1A', 'g#m': '1A', 'abmin': '1A', 'g#min': '1A',
  'ebm': '2A', 'd#m': '2A', 'ebmin': '2A', 'd#min': '2A',
  'bbm': '3A', 'a#m': '3A', 'bbmin': '3A', 'a#min': '3A',
  'fm': '4A', 'fmin': '4A',
  'cm': '5A', 'cmin': '5A',
  'gm': '6A', 'gmin': '6A',
  'dm': '7A', 'dmin': '7A',
  'am': '8A', 'amin': '8A',
  'em': '9A', 'emin': '9A',
  'bm': '10A', 'bmin': '10A',
  'f#m': '11A', 'gbm': '11A', 'f#min': '11A', 'gbmin': '11A',
  'dbm': '12A', 'c#m': '12A', 'dbmin': '12A', 'c#min': '12A',

  // Major keys (B)
  'b': '1B', 'bmaj': '1B', 'cb': '1B',
  'f#': '2B', 'gb': '2B', 'f#maj': '2B', 'gbmaj': '2B',
  'db': '3B', 'c#': '3B', 'dbmaj': '3B', 'c#maj': '3B',
  'ab': '4B', 'g#': '4B', 'abmaj': '4B', 'g#maj': '4B',
  'eb': '5B', 'd#': '5B', 'ebmaj': '5B', 'd#maj': '5B',
  'bb': '6B', 'a#': '6B', 'bbmaj': '6B', 'a#maj': '6B',
  'f': '7B', 'fmaj': '7B',
  'c': '8B', 'cmaj': '8B',
  'g': '9B', 'gmaj': '9B',
  'd': '10B', 'dmaj': '10B',
  'a': '11B', 'amaj': '11B',
  'e': '12B', 'emaj': '12B',
};

// Open Key (Traktor) -> Camelot conversion
const OPEN_KEY_TO_CAMELOT = {
  '1m': '8A', '2m': '9A', '3m': '10A', '4m': '11A', '5m': '12A', '6m': '1A',
  '7m': '2A', '8m': '3A', '9m': '4A', '10m': '5A', '11m': '6A', '12m': '7A',
  '1d': '8B', '2d': '9B', '3d': '10B', '4d': '11B', '5d': '12B', '6d': '1B',
  '7d': '2B', '8d': '3B', '9d': '4B', '10d': '5B', '11d': '6B', '12d': '7B',
};

// Couleurs distinctives de la Roue de Camelot (1..12)
const CAMELOT_COLORS = {
  1: '#00e5ff', 2: '#26c6da', 3: '#00e676', 4: '#69f0ae',
  5: '#c6ff00', 6: '#ffd740', 7: '#ffab40', 8: '#ff7043',
  9: '#ff5252', 10: '#ff4081', 11: '#e040fb', 12: '#7c4dff',
};

export class CamelotHelper {
  /**
   * Normalise n'importe quelle notation de tonalité (Am, 8A, C#m, 1m, F minor…) en code Camelot (ex: "8A").
   */
  static toCamelot(rawKey) {
    if (!rawKey || rawKey === '—' || rawKey === '-') return null;
    const cleaned = String(rawKey)
      .trim()
      .replace(/\s+minor$/i, 'm')
      .replace(/\s+major$/i, '')
      .replace(/\s+/g, '');

    // Already Camelot (e.g., "8A", "12B", "08A")
    const camMatch = cleaned.match(/^0?([1-9]|1[0-2])([ABab])$/);
    if (camMatch) {
      return `${parseInt(camMatch[1], 10)}${camMatch[2].toUpperCase()}`;
    }

    const lower = cleaned.toLowerCase();
    if (OPEN_KEY_TO_CAMELOT[lower]) return OPEN_KEY_TO_CAMELOT[lower];
    if (KEY_TO_CAMELOT[lower]) return KEY_TO_CAMELOT[lower];
    return null;
  }

  static parseCamelot(code) {
    const c = CamelotHelper.toCamelot(code);
    if (!c) return null;
    return {
      code: c,
      num: parseInt(c.slice(0, -1), 10),
      letter: c.slice(-1),
    };
  }

  static getColor(rawKey) {
    const parsed = CamelotHelper.parseCamelot(rawKey);
    return parsed ? (CAMELOT_COLORS[parsed.num] || '#94a3b8') : '#64748b';
  }

  /**
   * Évalue la compatibilité harmonique entre deux tonalités :
   * - 'exact' : même clé (8A -> 8A)
   * - 'adjacent' : ±1 sur la roue (8A -> 7A / 9A) ou relatif majeur/mineur (8A -> 8B)
   * - 'boost' : +2 énergie (8A -> 10A)
   * - null : non compatible / inconnue
   */
  static getCompatibility(keyA, keyB) {
    const a = CamelotHelper.parseCamelot(keyA);
    const b = CamelotHelper.parseCamelot(keyB);
    if (!a || !b) return null;

    if (a.num === b.num && a.letter === b.letter) return 'exact';
    if (a.num === b.num && a.letter !== b.letter) return 'adjacent';

    const diff = ((b.num - a.num) + 12) % 12;
    if (a.letter === b.letter && (diff === 1 || diff === 11)) return 'adjacent';
    if (a.letter === b.letter && diff === 2) return 'boost';
    return null;
  }

  static isCompatible(keyA, keyB) {
    const comp = CamelotHelper.getCompatibility(keyA, keyB);
    return comp === 'exact' || comp === 'adjacent';
  }

  static formatDisplay(rawKey) {
    if (!rawKey || rawKey === '—') return '—';
    const cam = CamelotHelper.toCamelot(rawKey);
    if (!cam) return rawKey;
    if (rawKey.toUpperCase() === cam) return cam;
    return `${rawKey} · ${cam}`;
  }
}

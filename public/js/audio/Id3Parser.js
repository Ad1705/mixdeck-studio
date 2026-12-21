/**
 * Id3Parser — Extracteur léger (zéro dépendance) des métadonnées audio :
 * - MP3 ID3v2.3 / ID3v2.4 : Titre (TIT2), Artiste (TPE1), Genre (TCON), BPM (TBPM), Tonalité (TKEY), Pochette (APIC)
 * - FLAC Vorbis Comments & Metadata Block Picture
 */

const ID3_GENRES = [
  'Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop',
  'Jazz', 'Metal', 'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae',
  'Rock', 'Techno', 'Industrial', 'Alternative', 'Ska', 'Death Metal', 'Pranks',
  'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk', 'Fusion',
  'Trance', 'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip',
  'Gospel', 'Noise', 'AlternRock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative',
  'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic', 'Darkwave',
  'Techno-Industrial', 'Electronic', 'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock',
  'Comedy', 'Cult', 'Gangsta', 'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle',
  'Native American', 'Cabaret', 'New Wave', 'Psychedelic', 'Rave', 'Showtunes',
  'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical',
  'Rock & Roll', 'Hard Rock', 'Folk', 'Folk-Rock', 'National Folk', 'Swing',
  'Fast Fusion', 'Bebob', 'Latin', 'Revival', 'Celtic', 'Bluegrass', 'Avantgarde',
  'Gothic Rock', 'Progressive Rock', 'Psychedelic Rock', 'Symphonic Rock', 'Slow Rock',
  'Big Band', 'Chorus', 'Easy Listening', 'Acoustic', 'Humour', 'Speech', 'Chanson',
  'Opera', 'Chamber Music', 'Sonata', 'Symphony', 'Booty Bass', 'Primus', 'Porn Groove',
  'Satire', 'Slow Jam', 'Club', 'Tango', 'Samba', 'Folklore', 'Ballad', 'Power Ballad',
  'Rhythmic Soul', 'Freestyle', 'Duet', 'Punk Rock', 'Drum Solo', 'Acapella',
  'Euro-House', 'Dance Hall', 'Goa', 'Drum & Bass', 'Club-House', 'Hardcore', 'Terror',
  'Indie', 'BritPop', 'Negerpunk', 'Polsk Punk', 'Beat', 'Christian Gangsta Rap',
  'Heavy Metal', 'Black Metal', 'Crossover', 'Contemporary Christian', 'Christian Rock',
  'Merengue', 'Salsa', 'Thrash Metal', 'Anime', 'JPop', 'Synthpop',
];

function decodeText(bytes, encoding) {
  if (!bytes || bytes.length === 0) return '';
  try {
    if (encoding === 0) {
      return new TextDecoder('iso-8859-1').decode(bytes).replace(/\0+$/g, '').trim();
    }
    if (encoding === 1) {
      if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(bytes.subarray(2)).replace(/\0+$/g, '').trim();
      }
      if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(bytes.subarray(2)).replace(/\0+$/g, '').trim();
      }
      return new TextDecoder('utf-16le').decode(bytes).replace(/\0+$/g, '').trim();
    }
    if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(bytes).replace(/\0+$/g, '').trim();
    }
    return new TextDecoder('utf-8').decode(bytes).replace(/\0+$/g, '').trim();
  } catch (_) {
    return '';
  }
}

function readSyncSafe32(bytes, offset) {
  return ((bytes[offset] & 0x7f) << 21)
    | ((bytes[offset + 1] & 0x7f) << 14)
    | ((bytes[offset + 2] & 0x7f) << 7)
    | (bytes[offset + 3] & 0x7f);
}

function readUint32BE(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function readUint32LE(bytes, offset) {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

const ALLOWED_IMG_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
const MAX_ARTWORK_BYTES = 5 * 1024 * 1024;

function safeImgMime(raw) {
  const m = String(raw || '').trim().toLowerCase();
  if (m === 'image/jpg') return 'image/jpeg';
  return ALLOWED_IMG_MIMES.has(m) ? m : 'image/jpeg';
}

export class Id3Parser {
  /**
   * Extrait { title, artist, genre, bpm, key, artworkUrl } depuis un ArrayBuffer MP3 ou FLAC.
   */
  static parse(arrayBuffer) {
    const out = { title: '', artist: '', genre: '', bpm: null, key: '', artworkUrl: null };
    if (!arrayBuffer || arrayBuffer.byteLength < 16) return out;
    const bytes = new Uint8Array(arrayBuffer);

    // 1. MP3 ID3v2 header ("ID3")
    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      Id3Parser._parseId3v2(bytes, out);
    } else if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
      // 2. FLAC ("fLaC")
      Id3Parser._parseFlac(bytes, out);
    }

    // Normalize numeric ID3 genre like "(18)" -> "Techno"
    if (out.genre) {
      const m = out.genre.match(/^\(?(\d+)\)?$/);
      if (m) {
        const gIdx = parseInt(m[1], 10);
        if (ID3_GENRES[gIdx]) out.genre = ID3_GENRES[gIdx];
      }
    }
    return out;
  }

  static _parseId3v2(bytes, out) {
    const verMajor = bytes[3];
    if (verMajor < 3 || verMajor > 4) return;
    const flags = bytes[5];
    const tagSize = readSyncSafe32(bytes, 6);
    const end = Math.min(bytes.length, 10 + tagSize);

    let pos = 10;
    if (flags & 0x40) {
      // Skip extended header
      const extSize = verMajor === 4 ? readSyncSafe32(bytes, pos) : readUint32BE(bytes, pos);
      pos += Math.max(4, extSize);
    }

    while (pos + 10 <= end) {
      if (bytes[pos] === 0) break;
      const frameId = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

      const frameSize = verMajor === 4 ? readSyncSafe32(bytes, pos + 4) : readUint32BE(bytes, pos + 4);
      pos += 10;
      if (frameSize <= 0 || pos + frameSize > end) break;

      const payload = bytes.subarray(pos, pos + frameSize);
      pos += frameSize;

      if (frameId === 'TIT2') {
        out.title = decodeText(payload.subarray(1), payload[0]);
      } else if (frameId === 'TPE1') {
        out.artist = decodeText(payload.subarray(1), payload[0]);
      } else if (frameId === 'TCON') {
        out.genre = decodeText(payload.subarray(1), payload[0]);
      } else if (frameId === 'TBPM') {
        const val = parseFloat(decodeText(payload.subarray(1), payload[0]).replace(',', '.'));
        if (Number.isFinite(val) && val >= 50 && val <= 240) out.bpm = val;
      } else if (frameId === 'TKEY') {
        out.key = decodeText(payload.subarray(1), payload[0]);
      } else if (frameId === 'APIC' && !out.artworkUrl && payload.length > 12) {
        const enc = payload[0];
        let p = 1;
        while (p < payload.length && payload[p] !== 0) p++;
        const mime = decodeText(payload.subarray(1, p), 0) || 'image/jpeg';
        p += 2; // null byte + picture type
        if (enc === 1 || enc === 2) {
          while (p + 1 < payload.length && !(payload[p] === 0 && payload[p + 1] === 0)) p += 2;
          p += 2;
        } else {
          while (p < payload.length && payload[p] !== 0) p++;
          p += 1;
        }
        if (p < payload.length - 16 && (payload.length - p) <= MAX_ARTWORK_BYTES) {
          const imgBytes = payload.slice(p);
          try {
            out.artworkUrl = URL.createObjectURL(new Blob([imgBytes], { type: safeImgMime(mime) }));
          } catch (_) {}
        }
      }
    }
  }

  static _parseFlac(bytes, out) {
    let pos = 4;
    const len = bytes.length;
    while (pos + 4 <= len) {
      const hdr = bytes[pos];
      const isLast = Boolean(hdr & 0x80);
      const btype = hdr & 0x7f;
      const bsize = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
      pos += 4;
      if (pos + bsize > len) break;

      if (btype === 4) {
        // Vorbis comment block
        let p = pos;
        const vendLen = readUint32LE(bytes, p);
        p += 4 + vendLen;
        if (p + 4 <= pos + bsize) {
          const count = readUint32LE(bytes, p);
          p += 4;
          const dec = new TextDecoder('utf-8');
          for (let i = 0; i < count && p + 4 <= pos + bsize; i++) {
            const clen = readUint32LE(bytes, p);
            p += 4;
            if (p + clen > pos + bsize) break;
            const entry = dec.decode(bytes.subarray(p, p + clen));
            p += clen;
            const eq = entry.indexOf('=');
            if (eq > 0) {
              const k = entry.slice(0, eq).toUpperCase();
              const v = entry.slice(eq + 1).trim();
              if (k === 'TITLE') out.title = v;
              else if (k === 'ARTIST') out.artist = v;
              else if (k === 'GENRE') out.genre = v;
              else if (k === 'BPM') {
                const bv = parseFloat(v.replace(',', '.'));
                if (Number.isFinite(bv) && bv >= 50 && bv <= 240) out.bpm = bv;
              } else if (k === 'INITIALKEY' || k === 'KEY') out.key = v;
            }
          }
        }
      } else if (btype === 6 && !out.artworkUrl) {
        // FLAC PICTURE block (strict bounds & MIME check)
        const blockEnd = pos + bsize;
        let p = pos + 4; // skip picture type
        if (p + 4 <= blockEnd) {
          const mimeLen = readUint32BE(bytes, p);
          p += 4;
          if (mimeLen <= 128 && p + mimeLen + 4 <= blockEnd) {
            const mime = new TextDecoder('ascii').decode(bytes.subarray(p, p + mimeLen)) || 'image/jpeg';
            p += mimeLen;
            const descLen = readUint32BE(bytes, p);
            p += 4 + descLen + 16; // skip description + width, height, depth, colors
            if (descLen <= 65536 && p + 4 <= blockEnd) {
              const dataLen = readUint32BE(bytes, p);
              p += 4;
              if (dataLen > 16 && dataLen <= MAX_ARTWORK_BYTES && p + dataLen <= blockEnd) {
                try {
                  out.artworkUrl = URL.createObjectURL(new Blob([bytes.slice(p, p + dataLen)], { type: safeImgMime(mime) }));
                } catch (_) {}
              }
            }
          }
        }
      }

      pos += bsize;
      if (isLast) break;
    }
  }
}

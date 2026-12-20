/**
 * AiffDecoder — Décodeur AIFF / AIFF-C pur JavaScript pour le navigateur.
 * Permet d'importer des fichiers .aiff / .aif (format standard Rekordbox/CDJ)
 * même par glisser-déposer ou via le sélecteur de fichiers navigateur.
 */

export class AiffDecoder {
  static isAiffArrayBuffer(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 12) return false;
    const view = new Uint8Array(arrayBuffer, 0, 12);
    const form = String.fromCharCode(view[0], view[1], view[2], view[3]);
    const type = String.fromCharCode(view[8], view[9], view[10], view[11]);
    return form === 'FORM' && (type === 'AIFF' || type === 'AIFC');
  }

  static _parseIeee80(dv, offset) {
    let expon = dv.getUint16(offset, false);
    const hiMant = dv.getUint32(offset + 2, false);
    const loMant = dv.getUint32(offset + 6, false);
    const sign = (expon & 0x8000) ? -1 : 1;
    expon &= 0x7fff;
    if (expon === 0 && hiMant === 0 && loMant === 0) return 0;
    if (expon === 0x7fff) return 44100;
    expon -= 16383;
    return sign * (hiMant * Math.pow(2, expon - 31) + loMant * Math.pow(2, expon - 63));
  }

  static decode(audioCtx, arrayBuffer) {
    const dv = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    const formType = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);

    let pos = 12;
    const total = arrayBuffer.byteLength;

    let numChannels = 0;
    let sampleSize = 16;
    let sampleRate = 44100;
    let compType = 'NONE';
    let ssndOffset = -1;
    let ssndLen = 0;

    while (pos + 8 <= total) {
      const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      const size = dv.getUint32(pos + 4, false);
      const start = pos + 8;

      if (id === 'COMM' && start + 18 <= total) {
        numChannels = dv.getInt16(start, false);
        sampleSize = dv.getInt16(start + 6, false);
        sampleRate = Math.round(AiffDecoder._parseIeee80(dv, start + 8)) || 44100;
        if (formType === 'AIFC' && start + 22 <= total) {
          compType = String.fromCharCode(bytes[start + 18], bytes[start + 19], bytes[start + 20], bytes[start + 21]);
        }
      } else if (id === 'SSND' && start + 8 <= total) {
        const innerOffset = dv.getUint32(start, false);
        ssndOffset = start + 8 + innerOffset;
        ssndLen = Math.max(0, Math.min(total - ssndOffset, size - 8 - innerOffset));
      }

      pos = start + size + (size & 1);
    }

    if (!numChannels || ssndOffset < 0 || ssndLen <= 0) {
      throw new Error('Fichier AIFF invalide ou incomplet');
    }

    const bytesPerSample = Math.ceil(sampleSize / 8);
    const frameSize = numChannels * bytesPerSample;
    const numFrames = Math.floor(ssndLen / frameSize);
    const littleEndian = compType === 'sowt';
    const isFloat32 = compType === 'fl32' || compType === 'FL32';

    const audioBuf = audioCtx.createBuffer(numChannels, numFrames, sampleRate);
    const channels = [];
    for (let c = 0; c < numChannels; c++) {
      channels.push(audioBuf.getChannelData(c));
    }

    let p = ssndOffset;
    if (isFloat32) {
      for (let i = 0; i < numFrames; i++) {
        for (let c = 0; c < numChannels; c++) {
          channels[c][i] = dv.getFloat32(p, false);
          p += 4;
        }
      }
    } else if (bytesPerSample === 2) {
      const inv = 1 / 32768;
      for (let i = 0; i < numFrames; i++) {
        for (let c = 0; c < numChannels; c++) {
          channels[c][i] = dv.getInt16(p, littleEndian) * inv;
          p += 2;
        }
      }
    } else if (bytesPerSample === 3) {
      const inv = 1 / 8388608;
      for (let i = 0; i < numFrames; i++) {
        for (let c = 0; c < numChannels; c++) {
          let val;
          if (littleEndian) {
            val = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16);
          } else {
            val = (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2];
          }
          if (val & 0x800000) val |= ~0xffffff;
          channels[c][i] = val * inv;
          p += 3;
        }
      }
    } else if (bytesPerSample === 1) {
      const inv = 1 / 128;
      for (let i = 0; i < numFrames; i++) {
        for (let c = 0; c < numChannels; c++) {
          channels[c][i] = dv.getInt8(p) * inv;
          p += 1;
        }
      }
    } else if (bytesPerSample === 4) {
      const inv = 1 / 2147483648;
      for (let i = 0; i < numFrames; i++) {
        for (let c = 0; c < numChannels; c++) {
          channels[c][i] = dv.getInt32(p, littleEndian) * inv;
          p += 4;
        }
      }
    } else {
      throw new Error(`Profondeur AIFF non supportée : ${sampleSize} bits`);
    }

    return audioBuf;
  }
}

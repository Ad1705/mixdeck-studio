"""
aiff_converter.py — Convertisseur AIFF / AIFF-C vers WAV (PCM) en Python pur (zéro dépendance).
Prend en charge les fichiers AIFF standard (PCM big-endian 8/16/24/32 bits) et AIFF-C ('NONE', 'sowt', 'twos', 'fl32'),
très fréquents sur les clés USB Rekordbox / CDJ.
"""

import io
import math
import struct
from pathlib import Path


def _parse_ieee80(data: bytes) -> float:
    """Décode un flottant étendu IEEE 754 80-bit big-endian (utilisé pour le sample rate AIFF)."""
    if len(data) != 10:
        return 44100.0
    expon, hi_mant, lo_mant = struct.unpack(">HII", data)
    sign = -1.0 if (expon & 0x8000) else 1.0
    expon &= 0x7FFF
    if expon == 0 and hi_mant == 0 and lo_mant == 0:
        return 0.0
    if expon == 0x7FFF:
        return 44100.0
    expon -= 16383
    val = hi_mant * (2.0 ** (expon - 31)) + lo_mant * (2.0 ** (expon - 63))
    return sign * val


def aiff_bytes_to_wav_bytes(data: bytes) -> bytes:
    """
    Convertit un fichier AIFF/AIFF-C brut (bytes) en WAV PCM compatible tous navigateurs Web Audio.
    """
    if len(data) < 12 or data[0:4] != b"FORM":
        raise ValueError("Fichier AIFF invalide (en-tête FORM manquant)")

    form_type = data[8:12]
    if form_type not in (b"AIFF", b"AIFC"):
        raise ValueError(f"Type FORM non supporté : {form_type!r}")

    pos = 12
    total_len = len(data)

    num_channels = None
    num_sample_frames = None
    sample_size = None
    sample_rate = 44100
    comp_type = b"NONE"
    ssnd_data = None

    while pos + 8 <= total_len:
        chunk_id = data[pos : pos + 4]
        chunk_size = struct.unpack(">I", data[pos + 4 : pos + 8])[0]
        chunk_start = pos + 8
        chunk_end = min(total_len, chunk_start + chunk_size)

        if chunk_id == b"COMM" and chunk_end - chunk_start >= 18:
            num_channels, num_sample_frames, sample_size = struct.unpack(
                ">hIh", data[chunk_start : chunk_start + 8]
            )
            sample_rate = int(round(_parse_ieee80(data[chunk_start + 8 : chunk_start + 18])))
            if form_type == b"AIFC" and chunk_end - chunk_start >= 22:
                comp_type = data[chunk_start + 18 : chunk_start + 22]

        elif chunk_id == b"SSND" and chunk_end - chunk_start >= 8:
            offset, _block_size = struct.unpack(">II", data[chunk_start : chunk_start + 8])
            if chunk_start + 8 + offset <= chunk_end:
                ssnd_data = data[chunk_start + 8 + offset : chunk_end]

        # Chunks are padded to even byte boundaries (guard against malformed zero/overflow size)
        next_pos = chunk_start + chunk_size + (chunk_size & 1)
        if next_pos <= pos:
            break
        pos = next_pos

    if num_channels is None or sample_size is None or ssnd_data is None:
        raise ValueError("Chunks COMM ou SSND manquants dans le fichier AIFF")
    if num_channels <= 0 or num_channels > 8:
        raise ValueError(f"Nombre de canaux AIFF invalide : {num_channels}")
    if sample_size < 8 or sample_size > 32:
        raise ValueError(f"Profondeur de bits AIFF invalide : {sample_size}")

    if sample_rate < 8000 or sample_rate > 384000:
        sample_rate = 44100

    bytes_per_sample = (sample_size + 7) // 8
    wav_format = 1  # PCM
    out_bits = sample_size

    # Convert audio sample endianness / encoding to WAV little-endian
    if comp_type == b"sowt":
        # Already little-endian signed PCM
        pcm_out = ssnd_data
    elif comp_type in (b"fl32", b"FL32"):
        # 32-bit IEEE float big-endian -> little-endian WAV float (format 3)
        wav_format = 3
        out_bits = 32
        count = len(ssnd_data) // 4
        floats = struct.unpack(f">{count}f", ssnd_data[: count * 4])
        pcm_out = struct.pack(f"<{count}f", *floats)
    elif comp_type in (b"NONE", b"twos", b"raw "):
        if bytes_per_sample == 1:
            # AIFF 8-bit is signed; WAV 8-bit is unsigned (+128)
            pcm_out = bytes((b + 128) & 0xFF for b in ssnd_data)
        elif bytes_per_sample == 2:
            # 16-bit big-endian -> little-endian (fast slice byte-swap)
            n = (len(ssnd_data) // 2) * 2
            buf = bytearray(n)
            buf[0::2] = ssnd_data[1:n:2]
            buf[1::2] = ssnd_data[0:n:2]
            pcm_out = bytes(buf)
        elif bytes_per_sample == 3:
            # 24-bit big-endian -> little-endian (fast slice byte-swap)
            n = (len(ssnd_data) // 3) * 3
            buf = bytearray(n)
            buf[0::3] = ssnd_data[2:n:3]
            buf[1::3] = ssnd_data[1:n:3]
            buf[2::3] = ssnd_data[0:n:3]
            pcm_out = bytes(buf)
        elif bytes_per_sample == 4:
            # 32-bit big-endian -> little-endian
            n = (len(ssnd_data) // 4) * 4
            buf = bytearray(n)
            buf[0::4] = ssnd_data[3:n:4]
            buf[1::4] = ssnd_data[2:n:4]
            buf[2::4] = ssnd_data[1:n:4]
            buf[3::4] = ssnd_data[0:n:4]
            pcm_out = bytes(buf)
        else:
            raise ValueError(f"Profondeur de bits AIFF non supportée : {sample_size}")
    else:
        raise ValueError(f"Compression AIFF-C non supportée : {comp_type!r}")

    out_bytes_per_sample = (out_bits + 7) // 8
    block_align = num_channels * out_bytes_per_sample
    byte_rate = sample_rate * block_align
    data_size = len(pcm_out)

    # Build standard RIFF/WAVE file
    out = io.BytesIO()
    out.write(b"RIFF")
    out.write(struct.pack("<I", 36 + data_size))
    out.write(b"WAVE")
    out.write(b"fmt ")
    out.write(
        struct.pack(
            "<IHHIIHH",
            16,
            wav_format,
            num_channels,
            sample_rate,
            byte_rate,
            block_align,
            out_bits,
        )
    )
    out.write(b"data")
    out.write(struct.pack("<I", data_size))
    out.write(pcm_out)
    return out.getvalue()


def aiff_file_to_wav_bytes(path: Path) -> bytes:
    return aiff_bytes_to_wav_bytes(path.read_bytes())

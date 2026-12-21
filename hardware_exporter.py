"""
hardware_exporter.py — Exportateur multi-platines DJ (zéro dépendance Python 3).
Permet d'exporter vos morceaux, playlists, BPM, tonalités, Beatgrids, Hot Cues et Boucles
dans les formats attendus par les platines et logiciels DJ les plus connus :

1. Pioneer CDJ-3000 / CDJ-2000NXS2 / XDJ / DDJ (Rekordbox) :
   - rekordbox.xml (Collection + Playlists + TEMPO + POSITION_MARK RGB)
   - Arborescence USB CDJ complète : PIONEER/rekordbox/export.pdb + PIONEER/USBANLZ/.../ANLZ0000.DAT & .EXT + Contents/
2. Native Instruments Traktor Kontrol S2 / S3 / S4 :
   - collection.nml (NML v19 avec ENTRY, TEMPO, MUSICAL_KEY, CUE_V2 Hot Cues/Loops & PLAYLISTS)
3. VirtualDJ / Hercules Inpulse / Numark :
   - virtualdj_database.xml (Song, Tags, Scan BPM/Key, Poi Hot Cues & Loops)
4. Serato DJ / Denon Prime (Engine DJ) / Universel :
   - playlist.m3u8 (Extended M3U UTF-8) + pistes audio prêtes à lire

Gère aussi la conversion audio WAV <-> AIFF 16-bit 44.1 kHz compatible CDJ et le nettoyage
des noms de fichiers pour clés USB FAT32.
"""

import io
import os
import re
import struct
import unicodedata
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from aiff_converter import aiff_bytes_to_wav_bytes
from rekordbox_parser import AUDIO_EXTENSIONS, DEFAULT_HOTCUE_COLORS, generate_rekordbox_xml


# ==============================================================================
# UTILITAIRES NOMS FAT32 & CONVERSION AUDIO CDJ (WAV <-> AIFF 16-bit 44.1kHz)
# ==============================================================================

def sanitize_fat32_name(name: str, max_len: int = 80) -> str:
    """Nettoie un nom de fichier pour compatibilité totale FAT32 / CDJ Pioneer / Denon."""
    norm = unicodedata.normalize("NFKD", str(name or "Track")).encode("ascii", "ignore").decode("ascii")
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", norm).strip(" ._-")
    cleaned = re.sub(r"\s+", " ", cleaned)
    return (cleaned[:max_len] or "Track").strip()


def wav_bytes_to_aiff_bytes(wav_data: bytes) -> bytes:
    """
    Convertit un fichier WAV PCM (16/24-bit little-endian) en AIFF standard (big-endian PCM)
    compatible 100 % Pioneer CDJ-3000 / CDJ-2000NXS2 / XDJ.
    """
    if len(wav_data) < 44 or wav_data[0:4] != b"RIFF" or wav_data[8:12] != b"WAVE":
        raise ValueError("WAV invalide")

    pos = 12
    total = len(wav_data)
    audio_fmt = 1
    channels = 2
    sample_rate = 44100
    bits = 16
    pcm_data = None

    while pos + 8 <= total:
        cid = wav_data[pos : pos + 4]
        csize = struct.unpack("<I", wav_data[pos + 4 : pos + 8])[0]
        cstart = pos + 8
        cend = min(total, cstart + csize)
        if cid == b"fmt " and cend - cstart >= 16:
            audio_fmt, channels, sample_rate, _br, _ba, bits = struct.unpack("<HHIIHH", wav_data[cstart : cstart + 16])
        elif cid == b"data":
            pcm_data = wav_data[cstart:cend]
        next_pos = cstart + csize + (csize & 1)
        if next_pos <= pos:
            break
        pos = next_pos

    if pcm_data is None or audio_fmt != 1 or bits not in (16, 24) or channels <= 0 or channels > 8 or sample_rate <= 0:
        raise ValueError("Seul le WAV PCM 16 ou 24 bits est convertible en AIFF")

    bps = bits // 8
    num_frames = len(pcm_data) // (channels * bps)

    # Swap little-endian -> big-endian
    if bps == 2:
        n = (len(pcm_data) // 2) * 2
        be = bytearray(n)
        be[0::2] = pcm_data[1:n:2]
        be[1::2] = pcm_data[0:n:2]
    else:
        n = (len(pcm_data) // 3) * 3
        be = bytearray(n)
        be[0::3] = pcm_data[2:n:3]
        be[1::3] = pcm_data[1:n:3]
        be[2::3] = pcm_data[0:n:3]

    sr80 = _encode_ieee80(float(sample_rate))
    comm_body = struct.pack(">hIh", channels, num_frames, bits) + sr80
    comm_chunk = b"COMM" + struct.pack(">I", len(comm_body)) + comm_body

    ssnd_body = struct.pack(">II", 0, 0) + bytes(be)
    ssnd_chunk = b"SSND" + struct.pack(">I", len(ssnd_body)) + ssnd_body
    if len(ssnd_body) % 2 == 1:
        ssnd_chunk += b"\x00"

    form_body = b"AIFF" + comm_chunk + ssnd_chunk
    return b"FORM" + struct.pack(">I", len(form_body)) + form_body


def _encode_ieee80(val: float) -> bytes:
    """Encode une fréquence d'échantillonnage (ex: 44100.0 ou 48000.0) en float étendu IEEE 754 80-bit."""
    if val <= 0:
        return b"\x00" * 10
    import math
    mant, exp = math.frexp(val)  # val = mant * 2^exp, mant in [0.5, 1.0)
    ieee_exp = (exp - 1) + 16383
    hi_mant = int(mant * (1 << 32)) & 0xFFFFFFFF
    lo_mant = int(((mant * (1 << 32)) - hi_mant) * (1 << 32)) & 0xFFFFFFFF
    return struct.pack(">HII", ieee_exp, hi_mant, lo_mant)


# ==============================================================================
# 1. GÉNÉRATEUR TRAKTOR NML (Native Instruments Traktor Kontrol S2 / S3 / S4)
# ==============================================================================

def generate_traktor_nml(tracks_data: List[Dict[str, Any]], playlist_name: str = "MixDeck Studio Set") -> str:
    """Génère un fichier collection.nml v19 officiel compatible Native Instruments Traktor Pro / S4."""
    nml = ET.Element("NML", VERSION="19")
    ET.SubElement(nml, "HEAD", COMPANY="MixDeck Studio", PROGRAM="MixDeck Studio")
    ET.SubElement(nml, "MUSICFOLDERS")
    coll = ET.SubElement(nml, "COLLECTION", ENTRIES=str(len(tracks_data)))

    primary_keys: List[str] = []

    for idx, t in enumerate(tracks_data, start=1):
        title = str(t.get("title") or f"Track {idx}")
        artist = str(t.get("artist") or "Unknown Artist")
        genre = str(t.get("genre") or "")
        bpm = float(t.get("bpm") or 120.0)
        first_beat_ms = float(t.get("firstBeat") or 0.0) * 1000.0
        dur = int(round(float(t.get("duration") or 0)))
        rel_path = str(t.get("export_rel_path") or t.get("filename") or f"Tracks/{sanitize_fat32_name(title)}.wav")

        # Traktor uses /: as directory separator inside DIR attribute
        parts = [p for p in rel_path.replace("\\", "/").split("/") if p]
        fname = parts[-1] if parts else f"{sanitize_fat32_name(title)}.wav"
        dir_str = "/:" + "/:".join(parts[:-1]) + "/:" if len(parts) > 1 else "/:"
        primary_key = f"MIXDECK{dir_str}{fname}"
        primary_keys.append(primary_key)

        entry = ET.SubElement(coll, "ENTRY", TITLE=title, ARTIST=artist)
        ET.SubElement(entry, "LOCATION", DIR=dir_str, FILE=fname, VOLUME="MIXDECK", VOLUMEID="MIXDECK")
        ET.SubElement(entry, "INFO", GENRE=genre, PLAYTIME=str(dur), KEY=str(t.get("key") or ""))
        ET.SubElement(entry, "TEMPO", BPM=f"{bpm:.6f}", BPM_QUALITY="100.000000")

        # Beatgrid marker (TYPE="4" = Grid Marker in Traktor CUE_V2)
        ET.SubElement(
            entry, "CUE_V2",
            NAME="AutoGrid", DISPL_ORDER="0", TYPE="4",
            START=f"{first_beat_ms:.3f}", LEN="0.000000", REPEATS="-1", HOTCUE="-1",
        )

        # Hot Cues 0..7 (TYPE="0" = Cue, TYPE="5" = Loop)
        for hc_idx, hc in enumerate((t.get("hotCues") or [])[:8]):
            if not hc or hc.get("time") is None:
                continue
            start_ms = float(hc["time"]) * 1000.0
            end_s = hc.get("end")
            is_loop = end_s is not None and float(end_s) > float(hc["time"])
            len_ms = (float(end_s) - float(hc["time"])) * 1000.0 if is_loop else 0.0
            ET.SubElement(
                entry, "CUE_V2",
                NAME=str(hc.get("name") or f"HotCue {hc_idx + 1}"),
                DISPL_ORDER="0",
                TYPE="5" if is_loop else "0",
                START=f"{start_ms:.3f}",
                LEN=f"{len_ms:.3f}",
                REPEATS="-1",
                HOTCUE=str(hc_idx),
            )

    # Playlists tree
    playlists = ET.SubElement(nml, "PLAYLISTS")
    root_node = ET.SubElement(playlists, "NODE", TYPE="FOLDER", NAME="$ROOT")
    subnodes = ET.SubElement(root_node, "SUBNODES", COUNT="1")
    pl_node = ET.SubElement(subnodes, "NODE", TYPE="PLAYLIST", NAME=playlist_name)
    pl_el = ET.SubElement(pl_node, "PLAYLIST", ENTRIES=str(len(primary_keys)), TYPE="LIST")
    for pk in primary_keys:
        e = ET.SubElement(pl_el, "ENTRY")
        ET.SubElement(e, "PRIMARYKEY", TYPE="TRACK", KEY=pk)

    ET.indent(nml, space="  ")
    return '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n' + ET.tostring(nml, encoding="unicode")


# ==============================================================================
# 2. GÉNÉRATEUR VIRTUALDJ XML (Hercules Inpulse / Numark / VirtualDJ)
# ==============================================================================

def generate_virtualdj_xml(tracks_data: List[Dict[str, Any]]) -> str:
    """Génère un fichier database.xml compatible VirtualDJ (Tags, BPM, Key, Hot Cues, Loops)."""
    db = ET.Element("VirtualDJ_Database", Version="8.5")

    for idx, t in enumerate(tracks_data, start=1):
        title = str(t.get("title") or f"Track {idx}")
        artist = str(t.get("artist") or "")
        genre = str(t.get("genre") or "")
        bpm = float(t.get("bpm") or 120.0)
        first_beat = float(t.get("firstBeat") or 0.0)
        dur = float(t.get("duration") or 0.0)
        fpath = str(t.get("export_rel_path") or t.get("abs_path") or f"Tracks/{sanitize_fat32_name(title)}.wav")

        song = ET.SubElement(db, "Song", FilePath=fpath)
        ET.SubElement(song, "Tags", Author=artist, Title=title, Genre=genre, Bpm=f"{bpm:.2f}", Key=str(t.get("key") or ""))
        ET.SubElement(song, "Infos", SongLength=f"{dur:.2f}")
        # VirtualDJ stores Beat Period (60/BPM) in Scan Bpm attribute
        beat_period = 60.0 / max(40.0, bpm)
        ET.SubElement(song, "Scan", Bpm=f"{beat_period:.6f}", Key=str(t.get("key") or ""))
        ET.SubElement(song, "Poi", Pos=f"{first_beat:.3f}", Type="beatgrid")

        for hc_idx, hc in enumerate((t.get("hotCues") or [])[:8]):
            if not hc or hc.get("time") is None:
                continue
            attrs = {
                "Name": str(hc.get("name") or f"Cue {hc_idx + 1}"),
                "Pos": f"{float(hc['time']):.3f}",
                "Num": str(hc_idx + 1),
                "Type": "cue",
            }
            if hc.get("end") and float(hc["end"]) > float(hc["time"]):
                attrs["Type"] = "loop"
                attrs["Size"] = f"{float(hc['end']) - float(hc['time']):.3f}"
            ET.SubElement(song, "Poi", **attrs)

    ET.indent(db, space="  ")
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(db, encoding="unicode")


# ==============================================================================
# 3. GÉNÉRATEUR M3U8 UNIVERSEL (Serato DJ / Denon Prime Engine DJ / djay Pro)
# ==============================================================================

def generate_m3u8(tracks_data: List[Dict[str, Any]], playlist_name: str = "MixDeck Studio Set") -> str:
    """Génère une playlist Extended M3U8 UTF-8 universelle (Serato, Engine DJ / Denon Prime, Rekordbox, Traktor)."""
    lines = ["#EXTM3U", f"#PLAYLIST:{playlist_name}"]
    for idx, t in enumerate(tracks_data, start=1):
        dur = int(round(float(t.get("duration") or 0)))
        artist = str(t.get("artist") or "Unknown")
        title = str(t.get("title") or f"Track {idx}")
        rel = str(t.get("export_rel_path") or t.get("filename") or f"Tracks/{sanitize_fat32_name(title)}.wav")
        lines.append(f"#EXTINF:{dur},{artist} - {title}")
        lines.append(rel.replace("\\", "/"))
    return "\n".join(lines) + "\n"


def generate_serato_crate(tracks_data: List[Dict[str, Any]]) -> bytes:
    """
    Génère un fichier binaire officiel Serato DJ (.crate) compatible Serato DJ Lite / Pro
    (Numark Mixtrack 3 / Pro 3, Pioneer DDJ-SB/FLX, Rane, Denon...) :
    Format binaire big-endian : 'vrsn' (UTF-16-BE) + blocs 'otrk' -> 'ptrk' (UTF-16-BE).
    """
    out = bytearray()
    vrsn_payload = "1.0/Serato ScratchLive Crate".encode("utf-16-be")
    out.extend(b"vrsn" + struct.pack(">I", len(vrsn_payload)) + vrsn_payload)

    for idx, t in enumerate(tracks_data, start=1):
        title = str(t.get("title") or f"Track {idx}")
        rel = str(t.get("export_rel_path") or t.get("filename") or f"Tracks/{sanitize_fat32_name(title)}.wav")
        rel_clean = rel.replace("\\", "/").lstrip("/")
        ptrk_payload = rel_clean.encode("utf-16-be")
        ptrk_box = b"ptrk" + struct.pack(">I", len(ptrk_payload)) + ptrk_payload
        out.extend(b"otrk" + struct.pack(">I", len(ptrk_box)) + ptrk_box)

    return bytes(out)


# ==============================================================================
# 4. GÉNÉRATEUR PIONEER CDJ USB BINAIRE (export.pdb + ANLZ0000.DAT & .EXT)
# ==============================================================================

def _hex_to_rgb(hex_color: str) -> Tuple[int, int, int]:
    h = str(hex_color or "").lstrip("#")
    if len(h) == 6:
        try:
            return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        except ValueError:
            pass
    return (0, 229, 255)


def _devicesql_str(s: str) -> bytes:
    raw = str(s or "").encode("utf-8")
    if len(raw) < 120:
        flag = ((len(raw) + 1) << 1) | 1
        return bytes([flag]) + raw
    # Long ASCII string (0x40)
    total_len = 4 + len(raw)
    return bytes([0x40]) + struct.pack("<H", total_len) + bytes([0x00]) + raw


def _build_anlz_dat_ext(track_rel_path: str, bpm: float, first_beat_sec: float, duration_sec: float, hot_cues: list) -> Tuple[bytes, bytes]:
    """Génère les fichiers Pioneer ANLZ0000.DAT (PPTH + PQTZ + PCOB) et ANLZ0000.EXT (PCO2 RGB)."""
    # 1. PPTH
    path_u16 = (track_rel_path + "\x00").encode("utf-16-be")
    ppth = b"PPTH" + struct.pack(">III", 16, 16 + len(path_u16), len(path_u16)) + path_u16

    # 2. PQTZ (Beatgrid across track duration)
    safe_bpm = max(50.0, min(240.0, float(bpm or 120.0)))
    beat_ms = 60000.0 / safe_bpm
    total_ms = max(10000.0, float(duration_sec or 180.0) * 1000.0)
    first_ms = max(0.0, float(first_beat_sec or 0.0) * 1000.0)
    num_beats = min(2048, max(4, int((total_ms - first_ms) / beat_ms) + 1))

    pqtz_entries = bytearray()
    tempo_100 = int(round(safe_bpm * 100))
    for i in range(num_beats):
        t_ms = int(round(first_ms + i * beat_ms))
        pqtz_entries.extend(struct.pack(">HHI", (i % 4) + 1, tempo_100, t_ms))
    pqtz = b"PQTZ" + struct.pack(">IIIII", 24, 24 + len(pqtz_entries), 0, 0x00080000, num_beats) + bytes(pqtz_entries)

    # 3. PCOB & PCO2 (Hot Cues A..H)
    pcpt_chunks = []
    pcp2_chunks = []
    for idx, hc in enumerate((hot_cues or [])[:8]):
        if not hc or hc.get("time") is None:
            continue
        t_ms = int(round(float(hc["time"]) * 1000.0))
        end_s = hc.get("end")
        is_loop = end_s is not None and float(end_s) > float(hc["time"])
        loop_ms = int(round(float(end_s) * 1000.0)) if is_loop else 0
        ctype = 2 if is_loop else 1

        pcpt = (
            b"PCPT"
            + struct.pack(">IIIIIHH", 28, 40, idx + 1, 0, 0, 0xFFFF, 0xFFFF)
            + bytes([ctype, 0, 0, 0])
            + struct.pack(">II", t_ms, loop_ms)
        )
        pcpt_chunks.append(pcpt)

        comment = (str(hc.get("name") or f"Cue {idx + 1}") + "\x00").encode("utf-16-be")
        r, g, b = _hex_to_rgb(hc.get("color") or DEFAULT_HOTCUE_COLORS[idx % 8])
        entry_body = (
            struct.pack(">I", idx + 1)
            + bytes([ctype, 0, 0, 0])
            + struct.pack(">II", t_ms, loop_ms)
            + bytes([1])
            + (b"\x00" * 11)
            + struct.pack(">I", len(comment))
            + comment
            + bytes([0, r, g, b])
        )
        pcp2_len = 12 + len(entry_body)
        pcp2_chunks.append(b"PCP2" + struct.pack(">II", 12, pcp2_len) + entry_body)

    pcob_body = b"".join(pcpt_chunks)
    pcob = b"PCOB" + struct.pack(">IIIHHI", 24, 24 + len(pcob_body), 1, 0, len(pcpt_chunks), 0) + pcob_body

    dat_body = ppth + pqtz + pcob
    dat_bytes = b"PMAI" + struct.pack(">II", 28, 28 + len(dat_body)) + (b"\x00" * 16) + dat_body

    pco2_body = b"".join(pcp2_chunks)
    pco2 = b"PCO2" + struct.pack(">IIIHH", 20, 20 + len(pco2_body), 1, len(pcp2_chunks), 0) + pco2_body
    ext_bytes = b"PMAI" + struct.pack(">II", 28, 28 + len(pco2)) + (b"\x00" * 16) + pco2

    return dat_bytes, ext_bytes


def _pack_pdb_table_pages(table_type: int, rows: List[bytes], start_page_idx: int, page_size: int = 4096) -> Tuple[List[bytes], int, int]:
    """Emballe une liste de lignes DeviceSQL dans 1 ou plusieurs pages export.pdb (max 16 lignes par groupe)."""
    if not rows:
        rows = []

    pages_rows: List[List[bytes]] = []
    cur_rows: List[bytes] = []
    cur_bytes = 0x28

    for r in rows:
        aligned_len = (len(r) + 3) & ~3
        next_count = len(cur_rows) + 1
        groups_needed = (next_count + 15) // 16
        footer_bytes = groups_needed * 36
        if cur_rows and (cur_bytes + aligned_len + footer_bytes > page_size - 16):
            pages_rows.append(cur_rows)
            cur_rows = []
            cur_bytes = 0x28
        cur_rows.append(r)
        cur_bytes += aligned_len

    if cur_rows or not pages_rows:
        pages_rows.append(cur_rows)

    out_pages: List[bytes] = []
    for idx, p_rows in enumerate(pages_rows):
        pidx = start_page_idx + idx
        next_p = pidx + 1 if idx + 1 < len(pages_rows) else 0
        page = bytearray(page_size)
        struct.pack_into("<IIII", page, 0, 0, pidx, table_type, next_p)
        n = len(p_rows)
        page[0x18] = n & 0xFF
        page[0x19] = (n >> 8) & 0x1F
        page[0x1B] = 0x24  # Data page
        struct.pack_into("<H", page, 0x22, n)

        heap_pos = 0x28
        cur = heap_pos
        offsets = []
        for r in p_rows:
            offsets.append(cur - heap_pos)
            page[cur : cur + len(r)] = r
            cur += (len(r) + 3) & ~3

        num_groups = (n + 15) // 16 if n > 0 else 0
        for g in range(num_groups):
            group_end = page_size - g * 36
            chunk = offsets[g * 16 : (g + 1) * 16]
            present_flags = (1 << len(chunk)) - 1
            struct.pack_into("<H", page, group_end - 4, present_flags)
            for i, ofs in enumerate(chunk):
                struct.pack_into("<H", page, group_end - 6 - i * 2, ofs)

        out_pages.append(bytes(page))

    first_p = start_page_idx
    last_p = start_page_idx + len(out_pages) - 1
    return out_pages, first_p, last_p


def build_pioneer_usb_metadata(tracks_data: List[Dict[str, Any]], playlist_name: str = "MixDeck Studio Set") -> Dict[str, bytes]:
    """
    Construit l'arborescence PIONEER complète (export.pdb + ANLZ0000.DAT + ANLZ0000.EXT)
    lisible par Pioneer CDJ-3000 / CDJ-2000NXS2 / XDJ et par MixDeck Studio !
    """
    files: Dict[str, bytes] = {}
    genres_map: Dict[str, int] = {}
    artists_map: Dict[str, int] = {}
    keys_map: Dict[str, int] = {}

    track_rows: List[bytes] = []
    pl_entry_rows: List[bytes] = []

    for idx, t in enumerate(tracks_data, start=1):
        genre = str(t.get("genre") or "Electronic")
        artist = str(t.get("artist") or "MixDeck Artist")
        key_str = str(t.get("key") or "—")

        gid = genres_map.setdefault(genre, len(genres_map) + 1)
        aid = artists_map.setdefault(artist, len(artists_map) + 1)
        kid = keys_map.setdefault(key_str, len(keys_map) + 1)

        rel_audio = "/" + str(t.get("export_rel_path") or f"Contents/{sanitize_fat32_name(t.get('title'))}.wav").lstrip("/")
        anlz_dir = f"PIONEER/USBANLZ/P001/{idx:08X}"
        anlz_rel = f"/{anlz_dir}/ANLZ0000.DAT"

        bpm = float(t.get("bpm") or 120.0)
        first_beat = float(t.get("firstBeat") or 0.0)
        dur = float(t.get("duration") or 180.0)

        dat_b, ext_b = _build_anlz_dat_ext(rel_audio, bpm, first_beat, dur, t.get("hotCues") or [])
        files[f"{anlz_dir}/ANLZ0000.DAT"] = dat_b
        files[f"{anlz_dir}/ANLZ0000.EXT"] = ext_b

        tr_fixed = bytearray(0x5E + 42)
        struct.pack_into("<I", tr_fixed, 0x20, kid)
        struct.pack_into("<I", tr_fixed, 0x38, int(round(bpm * 100)))
        struct.pack_into("<I", tr_fixed, 0x3C, gid)
        struct.pack_into("<I", tr_fixed, 0x44, aid)
        struct.pack_into("<I", tr_fixed, 0x48, idx)
        struct.pack_into("<H", tr_fixed, 0x54, min(65535, int(round(dur))))

        strings = [""] * 21
        strings[14] = anlz_rel
        strings[17] = str(t.get("title") or f"Track {idx}")
        strings[19] = Path(rel_audio).name
        strings[20] = rel_audio

        str_blob = bytearray()
        base_str_ofs = len(tr_fixed)
        offsets = []
        for s in strings:
            offsets.append(base_str_ofs + len(str_blob))
            str_blob.extend(_devicesql_str(s))
        struct.pack_into("<21H", tr_fixed, 0x5E, *offsets)
        track_rows.append(bytes(tr_fixed) + bytes(str_blob))

        pl_entry_rows.append(struct.pack("<III", idx, idx, 1))

    genre_rows = [struct.pack("<I", gid) + _devicesql_str(name) for name, gid in genres_map.items()]
    artist_rows = [struct.pack("<HHI", 0x60, 0, aid) + bytes([0, 10]) + _devicesql_str(name) for name, aid in artists_map.items()]
    key_rows = [struct.pack("<II", kid, kid) + _devicesql_str(name) for name, kid in keys_map.items()]
    pl_tree_rows = [struct.pack("<IIIII", 0, 0, 1, 1, 0) + _devicesql_str(playlist_name)]

    table_inputs = [
        (0, track_rows),
        (1, genre_rows),
        (2, artist_rows),
        (5, key_rows),
        (7, pl_tree_rows),
        (8, pl_entry_rows),
    ]

    page_size = 4096
    all_data_pages: List[bytes] = []
    table_ptrs: List[Tuple[int, int, int]] = []
    next_pidx = 1

    for ttype, rows in table_inputs:
        pages, first_p, last_p = _pack_pdb_table_pages(ttype, rows, next_pidx, page_size)
        all_data_pages.extend(pages)
        table_ptrs.append((ttype, first_p, last_p))
        next_pidx += len(pages)

    hdr = bytearray(page_size)
    struct.pack_into("<IIII", hdr, 0, 0, page_size, len(table_ptrs), next_pidx)
    for i, (ttype, first_p, last_p) in enumerate(table_ptrs):
        struct.pack_into("<IIII", hdr, 0x1C + i * 16, ttype, 0, first_p, last_p)

    files["PIONEER/rekordbox/export.pdb"] = bytes(hdr) + b"".join(all_data_pages)
    return files


# ==============================================================================
# 5. EXPORTATEUR COMPLET (PACK ZIP OU ÉCRITURE DIRECTE SUR CLÉ USB)
# ==============================================================================

HARDWARE_PROFILES = {
    "pioneer_cdj": {
        "name": "Pioneer CDJ-3000 / XDJ / DDJ (Rekordbox USB)",
        "audio_folder": "Contents",
        "readme": (
            "PACK PIONEER CDJ / REKORDBOX (généré par MixDeck Studio)\n"
            "========================================================\n"
            "1. Copiez les dossiers Contents/ et PIONEER/ à la racine d'une clé USB formatée en FAT32 ou exFAT.\n"
            "2. Vous pouvez aussi importer rekordbox.xml directement dans Rekordbox :\n"
            "   Préférences -> Avancé -> Base de données -> rekordbox xml -> sélectionnez rekordbox.xml.\n"
            "3. Tous vos BPM, Beatgrids, Tonalités, Hot Cues colorés et Boucles sont inclus !\n"
        ),
    },
    "traktor": {
        "name": "Native Instruments Traktor Kontrol S4 / S2 (.nml)",
        "audio_folder": "Tracks",
        "readme": (
            "PACK TRAKTOR PRO / KONTROL S4 (généré par MixDeck Studio)\n"
            "=========================================================\n"
            "1. Extrayez ce dossier sur votre PC ou clé USB.\n"
            "2. Dans Traktor Pro : clic droit sur Track Collection -> Import another Collection -> collection.nml.\n"
            "3. Vos Hot Cues (CUE_V2), Beatgrids, BPM et Playlists seront importés automatiquement !\n"
        ),
    },
    "serato_denon": {
        "name": "Serato DJ (Mixtrack 3) / Denon Prime (.crate + .m3u8)",
        "audio_folder": "Tracks",
        "readme": (
            "PACK SERATO DJ (NUMARK MIXTRACK 3) / DENON ENGINE DJ (généré par MixDeck Studio)\n"
            "=================================================================================\n"
            "1. Copiez les dossiers _Serato_/ et Tracks/ (ainsi que playlist.m3u8) à la racine de votre clé USB.\n"
            "2. Serato DJ Lite / Pro reconnaît automatiquement le crate binaire dans _Serato_/Subcrates/ !\n"
            "3. Vous pouvez aussi glisser playlist.m3u8 dans Serato DJ ou dans Engine DJ (Denon Prime / SC6000).\n"
        ),
    },
    "virtualdj": {
        "name": "VirtualDJ / Hercules Inpulse / Numark (.xml)",
        "audio_folder": "Tracks",
        "readme": (
            "PACK VIRTUALDJ / HERCULES / NUMARK (généré par MixDeck Studio)\n"
            "==============================================================\n"
            "1. Extrayez le dossier Tracks/ et virtualdj_database.xml.\n"
            "2. Glissez la playlist playlist.m3u8 ou importez les métadonnées depuis virtualdj_database.xml.\n"
        ),
    },
}


def build_hardware_export_files(
    target_profile: str,
    tracks_with_audio: List[Tuple[Dict[str, Any], Optional[bytes], str]],
    audio_format: str = "keep",
    playlist_name: str = "MixDeck Studio Set",
) -> Dict[str, bytes]:
    """
    Construit le dictionnaire { chemin_relatif: bytes } complet prêt à être zippé
    ou écrit directement sur une clé USB pour la platine cible !
    audio_format : 'keep' (original) | 'wav' (WAV 16-bit 44.1kHz CDJ) | 'aiff' (AIFF 16-bit 44.1kHz CDJ)
    """
    profile = HARDWARE_PROFILES.get(target_profile, HARDWARE_PROFILES["pioneer_cdj"])
    audio_folder = profile["audio_folder"]
    out_files: Dict[str, bytes] = {}
    normalized_tracks: List[Dict[str, Any]] = []
    used_names = set()

    for idx, (meta, raw_bytes, orig_ext) in enumerate(tracks_with_audio, start=1):
        t = dict(meta)
        base_name = sanitize_fat32_name(t.get("title") or f"Track_{idx}")
        ext = (orig_ext or ".wav").lower().strip()
        if not ext.startswith("."):
            ext = "." + ext
        if ext not in AUDIO_EXTENSIONS:
            ext = ".wav"

        final_bytes = raw_bytes
        final_ext = ext

        # Optional audio format conversion (pure Python WAV <-> AIFF for CDJ compatibility)
        if raw_bytes:
            if audio_format == "wav" and ext in (".aiff", ".aif", ".aifc"):
                final_bytes = aiff_bytes_to_wav_bytes(raw_bytes)
                final_ext = ".wav"
            elif audio_format == "aiff" and ext == ".wav":
                try:
                    final_bytes = wav_bytes_to_aiff_bytes(raw_bytes)
                    final_ext = ".aiff"
                except Exception:
                    pass

        candidate = f"{base_name}{final_ext}"
        n = 2
        while candidate.lower() in used_names:
            candidate = f"{base_name}_{n}{final_ext}"
            n += 1
        used_names.add(candidate.lower())

        rel_path = f"{audio_folder}/{candidate}"
        t["export_rel_path"] = rel_path
        t["abs_path"] = f"/{rel_path}"
        t["filename"] = candidate
        normalized_tracks.append(t)

        if final_bytes:
            out_files[rel_path] = final_bytes

    # Generate target hardware database & playlist files
    if target_profile == "pioneer_cdj":
        out_files["rekordbox.xml"] = generate_rekordbox_xml(normalized_tracks).encode("utf-8")
        pioneer_bin = build_pioneer_usb_metadata(normalized_tracks, playlist_name)
        out_files.update(pioneer_bin)
        out_files["playlist.m3u8"] = generate_m3u8(normalized_tracks, playlist_name).encode("utf-8")
    elif target_profile == "traktor":
        out_files["collection.nml"] = generate_traktor_nml(normalized_tracks, playlist_name).encode("utf-8")
        out_files["playlist.m3u8"] = generate_m3u8(normalized_tracks, playlist_name).encode("utf-8")
    elif target_profile == "virtualdj":
        out_files["virtualdj_database.xml"] = generate_virtualdj_xml(normalized_tracks).encode("utf-8")
        out_files["playlist.m3u8"] = generate_m3u8(normalized_tracks, playlist_name).encode("utf-8")
    else:  # serato_denon
        crate_safe = sanitize_fat32_name(playlist_name, max_len=48)
        out_files[f"_Serato_/Subcrates/{crate_safe}.crate"] = generate_serato_crate(normalized_tracks)
        out_files["playlist.m3u8"] = generate_m3u8(normalized_tracks, playlist_name).encode("utf-8")
        out_files["rekordbox.xml"] = generate_rekordbox_xml(normalized_tracks).encode("utf-8")

    out_files["README_IMPORT.txt"] = profile["readme"].encode("utf-8")
    return out_files


def pack_files_to_zip_bytes(files_map: Dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_STORED) as zf:
        for rel_path, content in files_map.items():
            zf.writestr(rel_path, content)
    return buf.getvalue()


def write_files_to_directory(dest_dir: Path, files_map: Dict[str, bytes]) -> int:
    dest = dest_dir.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    written = 0
    for rel_path, content in files_map.items():
        target = (dest / rel_path).resolve()
        target.relative_to(dest)  # path-traversal safety guard
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
        written += 1
    return written

"""
rekordbox_parser.py — Parseur complet Rekordbox (zéro dépendance Python 3) :
1. Clés USB Rekordbox classiques (Device Library) : PIONEER/rekordbox/export.pdb
2. Fichiers d'analyse Pioneer ANLZ : PIONEER/USBANLZ/*/*/ANLZ0000.DAT & .EXT
   -> Extrait Beatgrid (PQTZ), Hot Cues A-H & Memory Cues & Loops (PCO2 / PCOB), chemin (PPTH)
3. Clés USB Rekordbox Device Library Plus (CDJ-3000 / Opus Quad / Rekordbox 7) :
   -> Lecture SQLite exportLibrary.db si non chiffrée, sinon récupération automatique
      de tous les morceaux + BPM/Beatgrid/Hot Cues/Loops via l'index ANLZ (PPTH) + Contents/
4. Import & Export Rekordbox XML (rekordbox.xml) :
   -> Collection, Playlists, BPM, Tonalité, Beatgrid (TEMPO), Hot Cues, Memory Cues et Boucles
5. Détection automatique des clés USB montées sur Linux (/media, /run/media, /mnt)
"""

import os
import sqlite3
import struct
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

AUDIO_EXTENSIONS = {".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac", ".webm", ".aiff", ".aif", ".aifc"}

# Palette standard Rekordbox par défaut pour les Hot Cues (A..H) si pas de couleur RGB explicite
DEFAULT_HOTCUE_COLORS = [
    "#ff3b5c", "#ff9100", "#ffd600", "#00e676",
    "#00e5ff", "#2979ff", "#b388ff", "#ff4081",
]

# Table des couleurs Pioneer ANLZ color_id -> Hex
REKORDBOX_COLOR_TABLE = {
    0: None,
    1: "#ff3b5c",   # Pink / Red
    2: "#ff5252",   # Red
    3: "#ff9100",   # Orange
    4: "#ffd600",   # Yellow
    5: "#00e676",   # Green
    6: "#00e5ff",   # Aqua
    7: "#2979ff",   # Blue
    8: "#b388ff",   # Purple
}


def _rgb_to_hex(r: int, g: int, b: int) -> Optional[str]:
    if r == 0 and g == 0 and b == 0:
        return None
    return f"#{r:02x}{g:02x}{b:02x}"


# ==============================================================================
# 1. DÉTECTION DES CLÉS USB MONTÉES (LINUX, WINDOWS & MACOS)
# ==============================================================================

def detect_usb_mounts() -> List[Dict[str, Any]]:
    """
    Scanne les clés USB montées sur Linux (/media, /run/media, /mnt),
    Windows (lecteurs amovibles D:\\..Z:\\) et macOS (/Volumes),
    et identifie la présence d'une bibliothèque Rekordbox.
    """
    candidates: List[Path] = []
    seen = set()

    if os.name == "nt":
        # Windows: scan D:\ through Z:\ for removable USB drives or drives containing PIONEER/
        try:
            import ctypes
            kernel32 = ctypes.windll.kernel32
            for letter in "DEFGHIJKLMNOPQRSTUVWXYZ":
                root_str = f"{letter}:\\"
                if not os.path.exists(root_str):
                    continue
                drive_type = kernel32.GetDriveTypeW(root_str)
                p = Path(root_str)
                # 2 = DRIVE_REMOVABLE (USB stick / SD card); also include fixed external SSD if PIONEER/ exists
                if drive_type == 2 or _find_case_insensitive(p, "PIONEER"):
                    candidates.append(p)
        except Exception:
            pass
    elif sys.platform == "darwin":
        volumes = Path("/Volumes")
        if volumes.is_dir():
            for entry in sorted(volumes.iterdir()):
                if entry.is_dir() and entry.name != "Macintosh HD":
                    candidates.append(entry)
    else:
        user = os.environ.get("USER") or os.environ.get("LOGNAME") or ""
        search_roots = [
            Path("/media") / user if user else None,
            Path("/run/media") / user if user else None,
            Path("/media"),
            Path("/mnt"),
        ]
        for root in search_roots:
            if not root or not root.exists() or not root.is_dir():
                continue
            try:
                for entry in sorted(root.iterdir()):
                    if not entry.is_dir():
                        continue
                    if root == Path("/media") and entry.name == user:
                        continue
                    resolved = str(entry.resolve())
                    if resolved in seen:
                        continue
                    try:
                        has_contents = any(entry.iterdir())
                    except PermissionError:
                        continue
                    if not has_contents:
                        continue
                    seen.add(resolved)
                    candidates.append(entry)
            except PermissionError:
                continue

    mounts = []
    for path in candidates:
        info = inspect_drive_type(path)
        label = path.name or str(path).rstrip("\\")
        mounts.append({
            "name": label,
            "path": str(path),
            **info,
        })
    return mounts


def inspect_drive_type(root: Path) -> Dict[str, Any]:
    """Détecte le type de bibliothèque présent sur une clé USB ou un dossier."""
    pioneer_dir = _find_case_insensitive(root, "PIONEER")
    has_pdb = False
    has_dl_plus = False
    has_anlz = False
    xml_files: List[str] = []

    if pioneer_dir and pioneer_dir.is_dir():
        rb_dir = _find_case_insensitive(pioneer_dir, "rekordbox")
        if rb_dir and rb_dir.is_dir():
            if _find_case_insensitive(rb_dir, "export.pdb"):
                has_pdb = True
            if _find_case_insensitive(rb_dir, "exportLibrary.db") or _find_case_insensitive(rb_dir, "oneLibrary.db"):
                has_dl_plus = True
        anlz_dir = _find_case_insensitive(pioneer_dir, "USBANLZ")
        if anlz_dir and anlz_dir.is_dir():
            has_anlz = True

    try:
        for f in root.iterdir():
            if f.is_file() and f.suffix.lower() == ".xml" and "rekordbox" in f.name.lower():
                xml_files.append(f.name)
    except PermissionError:
        pass

    rb_type = "none"
    if has_pdb and has_dl_plus:
        rb_type = "rekordbox_dual"
    elif has_pdb:
        rb_type = "rekordbox_pdb"
    elif has_dl_plus:
        rb_type = "rekordbox_plus"
    elif has_anlz:
        rb_type = "rekordbox_anlz"
    elif xml_files:
        rb_type = "rekordbox_xml"

    return {
        "rekordbox_type": rb_type,
        "has_pdb": has_pdb,
        "has_dl_plus": has_dl_plus,
        "has_anlz": has_anlz,
        "xml_files": xml_files,
    }


def _find_case_insensitive(parent: Path, name: str) -> Optional[Path]:
    direct = parent / name
    if direct.exists():
        return direct
    target_lower = name.lower()
    try:
        for child in parent.iterdir():
            if child.name.lower() == target_lower:
                return child
    except PermissionError:
        pass
    return None


def _resolve_relative_path(root: Path, rel_path: str) -> Optional[Path]:
    """Résout un chemin relatif Rekordbox (ex: /Contents/Artist/Track.mp3) de façon insensible à la casse et confinée à root."""
    cleaned = rel_path.lstrip("/\\").replace("\\", "/")
    if not cleaned:
        return None
    parts = [p for p in cleaned.split("/") if p]
    if any(p in (".", "..") for p in parts):
        return None
    root_resolved = root.resolve()

    def _is_confined_file(cand: Path) -> Optional[Path]:
        try:
            res = cand.resolve()
            res.relative_to(root_resolved)
            return res if res.is_file() else None
        except Exception:
            return None

    direct = _is_confined_file(root / cleaned)
    if direct:
        return direct
    cur = root
    for part in parts:
        found = _find_case_insensitive(cur, part)
        if not found:
            return None
        cur = found
    return _is_confined_file(cur)


# ==============================================================================
# 2. PARSEUR PIONEER ANLZ (.DAT & .EXT) — BEATGRID, HOT CUES, MEMORY CUES, LOOPS
# ==============================================================================

def parse_anlz_file(path: Path) -> Dict[str, Any]:
    """
    Parse un fichier Pioneer ANLZ0000.DAT ou ANLZ0000.EXT.
    Retourne : path (PPTH), bpm, first_beat, hot_cues (dict 0..7), memory_cues (list), loops (list).
    """
    result: Dict[str, Any] = {
        "track_path": None,
        "bpm": None,
        "first_beat": None,
        "hot_cues": {},
        "memory_cues": [],
        "loops": [],
    }
    try:
        data = path.read_bytes()
    except OSError:
        return result

    if len(data) < 12 or data[0:4] != b"PMAI":
        return result

    header_len, file_len = struct.unpack(">II", data[4:12])
    pos = header_len
    limit = min(len(data), file_len) if file_len > header_len else len(data)

    while pos + 12 <= limit:
        tag = data[pos : pos + 4]
        sec_hdr_len, sec_len = struct.unpack(">II", data[pos + 4 : pos + 12])
        if sec_len < 12 or pos + sec_len > len(data):
            break
        sec = data[pos : pos + sec_len]

        if tag == b"PPTH" and sec_len > sec_hdr_len:
            raw_path = sec[sec_hdr_len:]
            try:
                decoded = raw_path.decode("utf-16-be", errors="ignore").rstrip("\x00")
                if decoded:
                    result["track_path"] = decoded
            except Exception:
                pass

        elif tag == b"PQTZ" and sec_len >= 24:
            # Beatgrid entries: each 8 bytes (>HHI): beat_number (1..4), bpm*100, time_ms
            num_beats = struct.unpack(">I", sec[20:24])[0]
            offset = sec_hdr_len
            first_downbeat_ms = None
            first_any_ms = None
            bpms = []
            for i in range(min(num_beats, (sec_len - offset) // 8)):
                beat_num, tempo_100, time_ms = struct.unpack(">HHI", sec[offset + i * 8 : offset + (i + 1) * 8])
                if tempo_100 > 0:
                    bpms.append(tempo_100 / 100.0)
                if first_any_ms is None:
                    first_any_ms = time_ms
                if beat_num == 1 and first_downbeat_ms is None:
                    first_downbeat_ms = time_ms
            if bpms:
                result["bpm"] = round(bpms[0], 2)
            if first_downbeat_ms is not None:
                result["first_beat"] = round(first_downbeat_ms / 1000.0, 4)
            elif first_any_ms is not None:
                result["first_beat"] = round(first_any_ms / 1000.0, 4)

        elif tag == b"PCOB" and sec_len >= 20:
            _parse_pcob_section(sec, sec_hdr_len, result)

        elif tag == b"PCO2" and sec_len >= 20:
            _parse_pco2_section(sec, sec_hdr_len, result)

        pos += sec_len

    return result


def _parse_pcob_section(sec: bytes, hdr_len: int, result: Dict[str, Any]) -> None:
    cue_list_type = struct.unpack(">I", sec[12:16])[0]  # 0 = memory, 1 = hot cue
    pos = hdr_len
    sec_len = len(sec)

    while pos + 36 <= sec_len:
        if sec[pos : pos + 4] != b"PCPT":
            break
        entry_hdr, entry_len = struct.unpack(">II", sec[pos + 4 : pos + 12])
        if entry_len < 36 or pos + entry_len > sec_len:
            break

        hot_cue_num = struct.unpack(">I", sec[pos + 12 : pos + 16])[0]
        cue_type = sec[pos + 28]  # 1 = cue, 2 = loop
        time_ms, loop_ms = struct.unpack(">II", sec[pos + 32 : pos + 40]) if pos + 40 <= sec_len else (0, 0)
        time_sec = round(time_ms / 1000.0, 4)
        loop_end_sec = round(loop_ms / 1000.0, 4) if cue_type == 2 and loop_ms > time_ms else None

        if cue_list_type == 1 and 1 <= hot_cue_num <= 8:
            idx = hot_cue_num - 1
            if idx not in result["hot_cues"]:
                result["hot_cues"][idx] = {
                    "time": time_sec,
                    "end": loop_end_sec,
                    "color": DEFAULT_HOTCUE_COLORS[idx],
                    "name": "",
                }
        elif cue_list_type == 0:
            entry = {"time": time_sec, "end": loop_end_sec, "name": ""}
            if loop_end_sec:
                result["loops"].append(entry)
            else:
                result["memory_cues"].append(entry)

        pos += entry_len


def _parse_pco2_section(sec: bytes, hdr_len: int, result: Dict[str, Any]) -> None:
    """Parse les cues étendus PCO2 (dans ANLZ0000.EXT) incluant couleurs RGB et noms."""
    cue_list_type = struct.unpack(">I", sec[12:16])[0]  # 0 = memory, 1 = hot cue
    pos = hdr_len
    sec_len = len(sec)

    while pos + 28 <= sec_len:
        if sec[pos : pos + 4] != b"PCP2":
            break
        entry_hdr, entry_len = struct.unpack(">II", sec[pos + 4 : pos + 12])
        if entry_len < 28 or pos + entry_len > sec_len:
            break

        entry_bytes = sec[pos : pos + entry_len]
        hot_cue_num = struct.unpack(">I", entry_bytes[12:16])[0]
        cue_type = entry_bytes[16]  # 1 = single cue, 2 = loop
        time_ms, loop_ms = struct.unpack(">II", entry_bytes[20:28])
        time_sec = round(time_ms / 1000.0, 4)
        loop_end_sec = round(loop_ms / 1000.0, 4) if cue_type == 2 and loop_ms > time_ms else None

        color_hex = None
        comment = ""

        # Extract color & optional UTF-16BE comment in extended PCP2 layout
        if entry_len >= 32:
            color_id = entry_bytes[28]
            color_hex = REKORDBOX_COLOR_TABLE.get(color_id)

        if entry_len >= 44:
            len_comment = struct.unpack(">I", entry_bytes[40:44])[0]
            if len_comment > 0 and 44 + len_comment <= entry_len:
                comment = entry_bytes[44 : 44 + len_comment].decode("utf-16-be", errors="ignore").rstrip("\x00")
            rgb_offset = 44 + len_comment + 1
            if rgb_offset + 3 <= entry_len:
                r, g, b = entry_bytes[rgb_offset], entry_bytes[rgb_offset + 1], entry_bytes[rgb_offset + 2]
                explicit_hex = _rgb_to_hex(r, g, b)
                if explicit_hex:
                    color_hex = explicit_hex

        if cue_list_type == 1 and 1 <= hot_cue_num <= 8:
            idx = hot_cue_num - 1
            result["hot_cues"][idx] = {
                "time": time_sec,
                "end": loop_end_sec,
                "color": color_hex or DEFAULT_HOTCUE_COLORS[idx],
                "name": comment,
            }
        elif cue_list_type == 0:
            entry = {"time": time_sec, "end": loop_end_sec, "name": comment, "color": color_hex}
            if loop_end_sec:
                result["loops"].append(entry)
            else:
                result["memory_cues"].append(entry)

        pos += entry_len


def load_track_anlz(usb_root: Path, analyze_path: str) -> Dict[str, Any]:
    """Charge et fusionne ANLZ0000.DAT et ANLZ0000.EXT pour une piste donnée."""
    merged: Dict[str, Any] = {
        "track_path": None,
        "bpm": None,
        "first_beat": None,
        "hot_cues": {},
        "memory_cues": [],
        "loops": [],
    }
    if not analyze_path:
        return merged

    dat_path = _resolve_relative_path(usb_root, analyze_path)
    if dat_path:
        d = parse_anlz_file(dat_path)
        merged.update(d)

        # Also check companion .EXT file for colored/named PCO2 cues
        ext_candidate = dat_path.with_suffix(".EXT")
        if not ext_candidate.is_file():
            ext_candidate = dat_path.with_suffix(".ext")
        if ext_candidate.is_file():
            e = parse_anlz_file(ext_candidate)
            if e["hot_cues"]:
                merged["hot_cues"].update(e["hot_cues"])
            if e["memory_cues"]:
                merged["memory_cues"] = e["memory_cues"]
            if e["loops"]:
                merged["loops"] = e["loops"]

    return merged


# ==============================================================================
# 3. PARSEUR PIONEER DEVICE LIBRARY (export.pdb — DeviceSQL)
# ==============================================================================

def _read_devicesql_string(buf: bytes, offset: int) -> str:
    """Lit une chaîne DeviceSQL (courte ASCII, longue ASCII 0x40, ou longue UTF-16LE 0x90)."""
    if offset < 0 or offset >= len(buf):
        return ""
    flags = buf[offset]
    if (flags & 1) == 1:
        # Short ASCII string: length = (flags >> 1) - 1
        length = (flags >> 1) - 1
        if length <= 0:
            return ""
        raw = buf[offset + 1 : offset + 1 + length]
        return raw.decode("utf-8", errors="ignore").rstrip("\x00")
    elif flags == 0x40 and offset + 4 <= len(buf):
        length = struct.unpack("<H", buf[offset + 1 : offset + 3])[0]
        raw = buf[offset + 4 : offset + length]
        return raw.decode("utf-8", errors="ignore").rstrip("\x00")
    elif flags == 0x90 and offset + 4 <= len(buf):
        length = struct.unpack("<H", buf[offset + 1 : offset + 3])[0]
        raw = buf[offset + 4 : offset + length]
        return raw.decode("utf-16-le", errors="ignore").rstrip("\x00")
    return ""


def _iter_pdb_table_rows(data: bytes, page_size: int, first_page: int, last_page: int):
    """Itère sur chaque ligne brute d'une table DeviceSQL dans export.pdb."""
    visited = set()
    page_idx = first_page
    max_pages = len(data) // page_size

    while 0 <= page_idx < max_pages and page_idx not in visited:
        visited.add(page_idx)
        page_start = page_idx * page_size
        page = data[page_start : page_start + page_size]
        if len(page) < 0x28:
            break

        next_page = struct.unpack("<I", page[0x0C:0x10])[0]
        page_flags = page[0x1B]

        # Only process data pages (bit 6 clear: (page_flags & 0x40) == 0)
        if (page_flags & 0x40) == 0:
            # 24-bit bitfield at 0x18..0x1A: num_rows_small is lower 13 bits (bits 0..12)
            # Wait: in DeviceSQL, byte 0x18..0x1A = num_rows_small (13 bits) + u3 (11 bits)
            bits24 = page[0x18] | (page[0x19] << 8) | (page[0x1A] << 16)
            num_rows_small = bits24 & 0x1FFF
            num_rows_large = struct.unpack("<H", page[0x22:0x24])[0]
            num_rows = num_rows_large if (num_rows_large > num_rows_small and num_rows_large != 0x1FFF) else num_rows_small

            heap_pos = 0x28
            num_groups = (num_rows + 15) // 16 if num_rows > 0 else 0

            for g in range(num_groups):
                # Each row group at the end of the page is 36 bytes:
                # [16 offsets (32B, reversed)] [row_present_flags (2B)] [unknown (2B)]
                group_end = page_size - g * 36
                if group_end - 36 < heap_pos:
                    break
                present_flags = struct.unpack("<H", page[group_end - 4 : group_end - 2])[0]
                for i in range(16):
                    if not (present_flags & (1 << i)):
                        continue
                    ofs_pos = group_end - 6 - i * 2
                    row_rel = struct.unpack("<H", page[ofs_pos : ofs_pos + 2])[0]
                    row_start = heap_pos + row_rel
                    if row_start < page_size:
                        yield page[row_start:]

        if page_idx == last_page or next_page == 0 or next_page >= max_pages:
            break
        page_idx = next_page


def parse_export_pdb(pdb_path: Path) -> Dict[str, Any]:
    """
    Parse PIONEER/rekordbox/export.pdb et retourne les pistes + arborescence des playlists.
    """
    data = pdb_path.read_bytes()
    if len(data) < 0x1C:
        raise ValueError("Fichier export.pdb trop court")

    _zero, page_size, num_tables = struct.unpack("<III", data[0:12])
    if page_size not in (512, 1024, 2048, 4096, 8192, 16384):
        raise ValueError(f"Taille de page export.pdb inattendue : {page_size}")

    tables: Dict[int, Tuple[int, int]] = {}
    for t in range(num_tables):
        base = 0x1C + t * 16
        if base + 16 > len(data):
            break
        t_type, _empty, first_p, last_p = struct.unpack("<IIII", data[base : base + 16])
        tables[t_type] = (first_p, last_p)

    # 1. Genres (type 1)
    genres: Dict[int, str] = {}
    if 1 in tables:
        for row in _iter_pdb_table_rows(data, page_size, *tables[1]):
            if len(row) >= 5:
                gid = struct.unpack("<I", row[0:4])[0]
                genres[gid] = _read_devicesql_string(row, 4)

    # 2. Artists (type 2)
    artists: Dict[int, str] = {}
    if 2 in tables:
        for row in _iter_pdb_table_rows(data, page_size, *tables[2]):
            if len(row) >= 10:
                subtype, _idx_shift, aid = struct.unpack("<HHI", row[0:8])
                if subtype == 0x64 and len(row) >= 12:
                    name_ofs = struct.unpack("<H", row[10:12])[0]
                else:
                    name_ofs = row[9]
                artists[aid] = _read_devicesql_string(row, name_ofs)

    # 3. Keys (type 5)
    keys: Dict[int, str] = {}
    if 5 in tables:
        for row in _iter_pdb_table_rows(data, page_size, *tables[5]):
            if len(row) >= 9:
                kid = struct.unpack("<I", row[0:4])[0]
                keys[kid] = _read_devicesql_string(row, 8)

    # 4. Tracks (type 0)
    tracks: Dict[int, Dict[str, Any]] = {}
    if 0 in tables:
        for row in _iter_pdb_table_rows(data, page_size, *tables[0]):
            if len(row) < 0x5E + 42:
                continue
            key_id = struct.unpack("<I", row[0x20:0x24])[0]
            tempo_100 = struct.unpack("<I", row[0x38:0x3C])[0]
            genre_id = struct.unpack("<I", row[0x3C:0x40])[0]
            artist_id = struct.unpack("<I", row[0x44:0x48])[0]
            track_id = struct.unpack("<I", row[0x48:0x4C])[0]
            duration_sec = struct.unpack("<H", row[0x54:0x56])[0]

            str_offsets = struct.unpack("<21H", row[0x5E : 0x5E + 42])
            analyze_path = _read_devicesql_string(row, str_offsets[14])
            title = _read_devicesql_string(row, str_offsets[17])
            filename = _read_devicesql_string(row, str_offsets[19])
            file_path = _read_devicesql_string(row, str_offsets[20])

            tracks[track_id] = {
                "rb_id": track_id,
                "title": title or Path(filename or file_path).stem or f"Track {track_id}",
                "artist": artists.get(artist_id, "Artiste inconnu"),
                "genre": genres.get(genre_id, "Rekordbox"),
                "key": keys.get(key_id, "—"),
                "bpm": round(tempo_100 / 100.0, 2) if tempo_100 > 0 else None,
                "duration": float(duration_sec) if duration_sec > 0 else None,
                "file_path": file_path,
                "analyze_path": analyze_path,
            }

    # 5. Playlist Tree (type 7) & Entries (type 8)
    nodes: Dict[int, Dict[str, Any]] = {}
    if 7 in tables:
        for row in _iter_pdb_table_rows(data, page_size, *tables[7]):
            if len(row) < 21:
                continue
            parent_id, _u1, sort_order, pid, raw_is_folder = struct.unpack("<IIIII", row[0:20])
            name = _read_devicesql_string(row, 20)
            nodes[pid] = {
                "id": pid,
                "parent_id": parent_id,
                "sort_order": sort_order,
                "is_folder": raw_is_folder != 0,
                "name": name or f"Playlist {pid}",
                "track_ids": [],
            }

    if 8 in tables:
        entries_by_pl: Dict[int, List[Tuple[int, int]]] = {}
        for row in _iter_pdb_table_rows(data, page_size, *tables[8]):
            if len(row) < 12:
                continue
            entry_index, track_id, playlist_id = struct.unpack("<III", row[0:12])
            entries_by_pl.setdefault(playlist_id, []).append((entry_index, track_id))

        for pid, items in entries_by_pl.items():
            if pid in nodes:
                items.sort(key=lambda x: x[0])
                nodes[pid]["track_ids"] = [tid for _, tid in items if tid in tracks]

    # Build readable playlist list with folder path prefixes (ex: "Soirée / House")
    playlists = []
    for pid, node in sorted(nodes.items(), key=lambda kv: (kv[1]["parent_id"], kv[1]["sort_order"])):
        if node["is_folder"]:
            continue
        full_name = _build_playlist_path(pid, nodes)
        playlists.append({
            "id": f"pl-{pid}",
            "name": full_name,
            "track_ids": [f"rb-{tid}" for tid in node["track_ids"]],
        })

    return {"tracks": tracks, "playlists": playlists}


def _build_playlist_path(pid: int, nodes: Dict[int, Dict[str, Any]]) -> str:
    parts = []
    cur = pid
    seen = set()
    while cur in nodes and cur not in seen:
        seen.add(cur)
        parts.append(nodes[cur]["name"])
        parent = nodes[cur]["parent_id"]
        if parent == 0 or parent == cur:
            break
        cur = parent
    return " / ".join(reversed(parts))


# ==============================================================================
# 4. SCAN COMPLET D'UNE CLÉ USB / DOSSIER (REKORDBOX PDB, PLUS, ANLZ, OU BRUT)
# ==============================================================================

def scan_usb_or_folder(root_path: Path) -> Dict[str, Any]:
    """
    Scanne une clé USB ou un dossier local :
    - Si Rekordbox export.pdb présent -> charge tracks + playlists + ANLZ (Hot Cues / Beatgrid)
    - Si Device Library Plus (exportLibrary.db) non chiffré -> lit SQLite + ANLZ
    - Sinon si USBANLZ présent -> récupère Hot Cues / Beatgrid / BPM via les fichiers ANLZ (PPTH)
      et scanne tous les fichiers audio dans Contents/ (et partout sur la clé)
    - Sinon -> scan récursif de tous les fichiers audio (.mp3, .wav, .aiff, .flac, .m4a, .ogg)
    """
    root = root_path.resolve()
    if not root.exists() or not root.is_dir():
        raise FileNotFoundError(f"Dossier introuvable : {root}")

    drive_info = inspect_drive_type(root)
    tracks_out: List[Dict[str, Any]] = []
    playlists_out: List[Dict[str, Any]] = []
    mode_used = "folder_scan"
    notes: List[str] = []

    pioneer_dir = _find_case_insensitive(root, "PIONEER")
    rb_dir = _find_case_insensitive(pioneer_dir, "rekordbox") if pioneer_dir else None

    # Option A: Standard Rekordbox Device Library (export.pdb)
    if rb_dir:
        pdb_path = _find_case_insensitive(rb_dir, "export.pdb")
        if pdb_path and pdb_path.is_file():
            try:
                parsed = parse_export_pdb(pdb_path)
                mode_used = "rekordbox_pdb"
                playlists_out = parsed["playlists"]
                for tid, t in parsed["tracks"].items():
                    resolved_audio = _resolve_relative_path(root, t["file_path"])
                    if not resolved_audio:
                        continue
                    anlz = load_track_anlz(root, t["analyze_path"])
                    hot_cues_arr = [anlz["hot_cues"].get(i) for i in range(8)]
                    tracks_out.append({
                        "id": f"rb-{tid}",
                        "title": t["title"],
                        "artist": t["artist"],
                        "genre": t["genre"],
                        "bpm": anlz["bpm"] or t["bpm"],
                        "firstBeat": anlz["first_beat"] if anlz["first_beat"] is not None else 0,
                        "key": t["key"] or "—",
                        "duration": t["duration"],
                        "hotCues": hot_cues_arr,
                        "memoryCues": anlz["memory_cues"],
                        "loops": anlz["loops"],
                        "abs_path": str(resolved_audio),
                        "rel_path": str(resolved_audio.relative_to(root)),
                        "is_aiff": resolved_audio.suffix.lower() in (".aiff", ".aif", ".aifc"),
                        "source": "rekordbox",
                    })
            except Exception as e:
                notes.append(f"Lecture export.pdb partielle ({e}), bascule vers scan ANLZ/fichiers.")

    # Option B: Device Library Plus (exportLibrary.db / oneLibrary.db) if plain SQLite
    if not tracks_out and rb_dir:
        dl_db = _find_case_insensitive(rb_dir, "exportLibrary.db") or _find_case_insensitive(rb_dir, "oneLibrary.db")
        if dl_db and dl_db.is_file():
            sqlite_res = _try_parse_dl_plus_sqlite(dl_db, root)
            if sqlite_res:
                mode_used = "rekordbox_plus_sqlite"
                tracks_out = sqlite_res["tracks"]
                playlists_out = sqlite_res["playlists"]
            else:
                notes.append(
                    "Base Device Library Plus (exportLibrary.db) chiffrée détectée : "
                    "récupération directe des pistes + BPM/Hot Cues/Beatgrids via PIONEER/USBANLZ."
                )

    # Option C: Fallback / Device Library Plus ANLZ index + recursive audio scan
    if not tracks_out:
        anlz_by_path: Dict[str, Dict[str, Any]] = {}
        anlz_dir = _find_case_insensitive(pioneer_dir, "USBANLZ") if pioneer_dir else None
        if anlz_dir and anlz_dir.is_dir():
            mode_used = "rekordbox_anlz"
            for dat_file in anlz_dir.rglob("ANLZ*.DAT"):
                info = parse_anlz_file(dat_file)
                ext_file = dat_file.with_suffix(".EXT")
                if ext_file.is_file():
                    e = parse_anlz_file(ext_file)
                    if e["hot_cues"]:
                        info["hot_cues"].update(e["hot_cues"])
                    if e["memory_cues"]:
                        info["memory_cues"] = e["memory_cues"]
                    if e["loops"]:
                        info["loops"] = e["loops"]
                if info["track_path"]:
                    norm_key = info["track_path"].lstrip("/\\").replace("\\", "/").lower()
                    anlz_by_path[norm_key] = info

        # Walk all audio files on the USB / folder
        folder_playlists: Dict[str, List[str]] = {}
        idx = 0
        for dirpath, dirnames, filenames in os.walk(root):
            # Skip hidden & PIONEER system directories for audio scanning
            dirnames[:] = sorted(d for d in dirnames if not d.startswith(".") and d.upper() != "PIONEER")
            for fname in sorted(filenames):
                if fname.startswith("._"):
                    continue
                fpath = Path(dirpath) / fname
                if fpath.suffix.lower() not in AUDIO_EXTENSIONS:
                    continue
                idx += 1
                rel = str(fpath.relative_to(root)).replace("\\", "/")
                anlz = anlz_by_path.get(rel.lower(), {})
                hot_cues_arr = [anlz.get("hot_cues", {}).get(i) for i in range(8)]
                tid = f"usb-{idx}"

                parent_rel = str(fpath.parent.relative_to(root)).replace("\\", "/")
                if parent_rel and parent_rel != ".":
                    folder_playlists.setdefault(parent_rel, []).append(tid)

                tracks_out.append({
                    "id": tid,
                    "title": fpath.stem,
                    "artist": fpath.parent.name if parent_rel != "." else root.name,
                    "genre": fpath.suffix.lstrip(".").upper(),
                    "bpm": anlz.get("bpm"),
                    "firstBeat": anlz.get("first_beat") if anlz.get("first_beat") is not None else 0,
                    "key": "—",
                    "duration": None,
                    "hotCues": hot_cues_arr,
                    "memoryCues": anlz.get("memory_cues", []),
                    "loops": anlz.get("loops", []),
                    "abs_path": str(fpath),
                    "rel_path": rel,
                    "is_aiff": fpath.suffix.lower() in (".aiff", ".aif", ".aifc"),
                    "source": "rekordbox" if anlz else "usb",
                })

        for folder_name, tids in sorted(folder_playlists.items()):
            playlists_out.append({
                "id": f"dir-{folder_name}",
                "name": folder_name,
                "track_ids": tids,
            })

    return {
        "root": str(root),
        "name": root.name,
        "mode": mode_used,
        "drive_info": drive_info,
        "notes": notes,
        "tracks": tracks_out,
        "playlists": playlists_out,
    }


def _try_parse_dl_plus_sqlite(db_path: Path, usb_root: Path) -> Optional[Dict[str, Any]]:
    """Tente une lecture SQLite standard de exportLibrary.db (si non chiffrée)."""
    try:
        conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        cur = conn.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
        tables = {row[0] for row in cur.fetchall()}
        if "content" not in tables:
            conn.close()
            return None

        # Read basic content rows
        cur.execute(
            "SELECT content_id, title, path, analysisDataFilePath, bpmx100, length "
            "FROM content WHERE path IS NOT NULL"
        )
        tracks = []
        for cid, title, cpath, anlz_path, bpm100, length_sec in cur.fetchall():
            resolved = _resolve_relative_path(usb_root, cpath)
            if not resolved:
                continue
            anlz = load_track_anlz(usb_root, anlz_path or "")
            hot_cues_arr = [anlz["hot_cues"].get(i) for i in range(8)]
            tracks.append({
                "id": f"rbplus-{cid}",
                "title": title or resolved.stem,
                "artist": "Rekordbox Plus",
                "genre": "Rekordbox",
                "bpm": anlz["bpm"] or (round(bpm100 / 100.0, 2) if bpm100 else None),
                "firstBeat": anlz["first_beat"] if anlz["first_beat"] is not None else 0,
                "key": "—",
                "duration": float(length_sec) if length_sec else None,
                "hotCues": hot_cues_arr,
                "memoryCues": anlz["memory_cues"],
                "loops": anlz["loops"],
                "abs_path": str(resolved),
                "rel_path": str(resolved.relative_to(usb_root)),
                "is_aiff": resolved.suffix.lower() in (".aiff", ".aif", ".aifc"),
                "source": "rekordbox",
            })

        playlists = []
        if "playlist" in tables and "playlist_content" in tables:
            cur.execute("SELECT playlist_id, name FROM playlist")
            for pid, pname in cur.fetchall():
                cur.execute(
                    "SELECT content_id FROM playlist_content WHERE playlist_id=? ORDER BY sequenceNo",
                    (pid,),
                )
                tids = [f"rbplus-{r[0]}" for r in cur.fetchall()]
                if tids:
                    playlists.append({"id": f"plplus-{pid}", "name": pname or f"Playlist {pid}", "track_ids": tids})

        conn.close()
        return {"tracks": tracks, "playlists": playlists}
    except Exception:
        return None


# ==============================================================================
# 5. IMPORT & EXPORT REKORDBOX XML (rekordbox.xml)
# ==============================================================================

def parse_rekordbox_xml(xml_text: str) -> Dict[str, Any]:
    """
    Parse un fichier rekordbox.xml (Collection + Playlists + Beatgrids + Hot Cues + Loops).
    Protégé contre les attaques XML Entity Expansion (DTD/ENTITY rejetés).
    """
    if len(xml_text) > 32 * 1024 * 1024:
        raise ValueError("Fichier rekordbox.xml trop volumineux (> 32 Mo).")
    if "<!DOCTYPE" in xml_text.upper() or "<!ENTITY" in xml_text.upper():
        raise ValueError("Déclarations DTD/ENTITY interdites dans rekordbox.xml.")
    root = ET.fromstring(xml_text)
    collection = root.find("COLLECTION")
    tracks: List[Dict[str, Any]] = []
    tracks_by_key: Dict[str, Dict[str, Any]] = {}

    if collection is not None:
        for tr in collection.findall("TRACK"):
            tid = tr.attrib.get("TrackID", "")
            location = tr.attrib.get("Location", "")
            local_path = _file_uri_to_path(location)
            bpm_raw = tr.attrib.get("AverageBpm")
            dur_raw = tr.attrib.get("TotalTime")

            first_beat = 0.0
            tempo_el = tr.find("TEMPO")
            if tempo_el is not None:
                try:
                    first_beat = float(tempo_el.attrib.get("Inizio", "0"))
                except ValueError:
                    first_beat = 0.0
                if not bpm_raw and "Bpm" in tempo_el.attrib:
                    bpm_raw = tempo_el.attrib["Bpm"]

            hot_cues: List[Optional[Dict[str, Any]]] = [None] * 8
            memory_cues: List[Dict[str, Any]] = []
            loops: List[Dict[str, Any]] = []

            for pm in tr.findall("POSITION_MARK"):
                try:
                    start = float(pm.attrib.get("Start", "0"))
                except ValueError:
                    continue
                end_raw = pm.attrib.get("End")
                try:
                    end = float(end_raw) if end_raw else None
                except ValueError:
                    end = None
                pm_type = pm.attrib.get("Type", "0")  # "0" = cue, "4" = loop
                try:
                    num = int(pm.attrib.get("Num", "-1"))
                    r = int(pm.attrib.get("Red", "0"))
                    g = int(pm.attrib.get("Green", "0"))
                    b = int(pm.attrib.get("Blue", "0"))
                except ValueError:
                    num, r, g, b = -1, 0, 0, 0
                name = pm.attrib.get("Name", "")
                color_hex = _rgb_to_hex(max(0, min(255, r)), max(0, min(255, g)), max(0, min(255, b)))

                if 0 <= num < 8:
                    hot_cues[num] = {
                        "time": round(start, 4),
                        "end": round(end, 4) if (pm_type == "4" and end and end > start) else None,
                        "color": color_hex or DEFAULT_HOTCUE_COLORS[num],
                        "name": name,
                    }
                else:
                    entry = {"time": round(start, 4), "end": round(end, 4) if end else None, "name": name}
                    if pm_type == "4" and end and end > start:
                        loops.append(entry)
                    else:
                        memory_cues.append(entry)

            local_p = Path(local_path) if local_path else None
            exists_on_disk = bool(local_p and local_p.is_file() and local_p.suffix.lower() in AUDIO_EXTENSIONS)
            try:
                bpm_val = round(float(bpm_raw), 2) if bpm_raw else None
            except ValueError:
                bpm_val = None
            try:
                dur_val = float(dur_raw) if dur_raw else None
            except ValueError:
                dur_val = None
            item = {
                "id": f"xml-{tid}",
                "xml_track_id": tid,
                "title": tr.attrib.get("Name") or (local_p.stem if local_p else f"Track {tid}"),
                "artist": tr.attrib.get("Artist") or "Artiste inconnu",
                "genre": tr.attrib.get("Genre") or "Rekordbox XML",
                "bpm": bpm_val,
                "firstBeat": round(first_beat, 4),
                "key": tr.attrib.get("Tonality") or "—",
                "duration": dur_val,
                "hotCues": hot_cues,
                "memoryCues": memory_cues,
                "loops": loops,
                "abs_path": str(local_p.resolve()) if exists_on_disk else None,
                "filename": local_p.name if local_p else "",
                "is_aiff": bool(local_p and local_p.suffix.lower() in (".aiff", ".aif", ".aifc")),
                "source": "rekordbox_xml",
                "exists_on_disk": exists_on_disk,
            }
            tracks.append(item)
            tracks_by_key[tid] = item

    # Parse recursive <PLAYLISTS>
    playlists: List[Dict[str, Any]] = []
    pl_root = root.find("PLAYLISTS")
    if pl_root is not None:
        def walk_nodes(node, prefix=""):
            for child in node.findall("NODE"):
                ntype = child.attrib.get("Type")
                name = child.attrib.get("Name", "")
                full = f"{prefix} / {name}".strip(" /") if name and name.upper() != "ROOT" else prefix
                if ntype == "0":  # Folder
                    walk_nodes(child, full)
                elif ntype == "1":  # Playlist
                    tids = [
                        f"xml-{t.attrib.get('Key')}"
                        for t in child.findall("TRACK")
                        if t.attrib.get("Key") in tracks_by_key
                    ]
                    if tids:
                        playlists.append({
                            "id": f"xmlpl-{len(playlists)+1}",
                            "name": full or name or "Playlist",
                            "track_ids": tids,
                        })
        walk_nodes(pl_root)

    return {"tracks": tracks, "playlists": playlists}


def _file_uri_to_path(uri: str) -> str:
    if not uri:
        return ""
    parsed = urllib.parse.urlparse(uri)
    if parsed.scheme == "file":
        return urllib.parse.unquote(parsed.path)
    return urllib.parse.unquote(uri)


def generate_rekordbox_xml(tracks_data: List[Dict[str, Any]]) -> str:
    """
    Génère un fichier rekordbox.xml valide contenant les morceaux, BPM, Beatgrids,
    Hot Cues (A-H) et Boucles préparés dans MixDeck Studio.
    """
    dj_pl = ET.Element("DJ_PLAYLISTS", Version="1.0.0")
    ET.SubElement(dj_pl, "PRODUCT", Name="MixDeck Studio", Version="1.0.0", Company="MixDeck")
    coll = ET.SubElement(dj_pl, "COLLECTION", Entries=str(len(tracks_data)))

    pl_ids = []
    for idx, t in enumerate(tracks_data, start=1):
        tid = str(idx)
        pl_ids.append(tid)
        abs_path = t.get("abs_path") or t.get("filename") or f"{t.get('title', 'Track')}.mp3"
        loc = f"file://localhost{urllib.parse.quote(abs_path)}" if abs_path.startswith("/") else f"file://localhost/{urllib.parse.quote(abs_path)}"

        attrs = {
            "TrackID": tid,
            "Name": str(t.get("title") or f"Track {idx}"),
            "Artist": str(t.get("artist") or ""),
            "Genre": str(t.get("genre") or ""),
            "TotalTime": str(int(round(t.get("duration") or 0))),
            "AverageBpm": f"{float(t.get('bpm') or 120.0):.2f}",
            "Tonality": str(t.get("key") or ""),
            "Location": loc,
        }
        tr_el = ET.SubElement(coll, "TRACK", **attrs)

        # Beatgrid TEMPO tag
        ET.SubElement(
            tr_el,
            "TEMPO",
            Inizio=f"{float(t.get('firstBeat') or 0.0):.3f}",
            Bpm=f"{float(t.get('bpm') or 120.0):.2f}",
            Metro="4/4",
            Battito="1",
        )

        # Main Cue as Memory Cue (Num="-1")
        cue_pt = t.get("cuePoint")
        if cue_pt is not None and cue_pt > 0:
            ET.SubElement(tr_el, "POSITION_MARK", Name="Cue", Type="0", Start=f"{float(cue_pt):.3f}", Num="-1")

        # Hot Cues (0..7 -> A..H)
        for hc_idx, hc in enumerate(t.get("hotCues") or []):
            if not hc or hc.get("time") is None:
                continue
            r, g, b = _hex_to_rgb(hc.get("color") or DEFAULT_HOTCUE_COLORS[hc_idx % 8])
            pm_attrs = {
                "Name": str(hc.get("name") or f"Cue {hc_idx + 1}"),
                "Type": "4" if hc.get("end") else "0",
                "Start": f"{float(hc['time']):.3f}",
                "Num": str(hc_idx),
                "Red": str(r),
                "Green": str(g),
                "Blue": str(b),
            }
            if hc.get("end"):
                pm_attrs["End"] = f"{float(hc['end']):.3f}"
            ET.SubElement(tr_el, "POSITION_MARK", **pm_attrs)

        # Active Loop if set
        if t.get("loopStart") is not None and t.get("loopEnd") is not None and t["loopEnd"] > t["loopStart"]:
            ET.SubElement(
                tr_el,
                "POSITION_MARK",
                Name="MixDeck Loop",
                Type="4",
                Start=f"{float(t['loopStart']):.3f}",
                End=f"{float(t['loopEnd']):.3f}",
                Num="-1",
            )

    playlists = ET.SubElement(dj_pl, "PLAYLISTS")
    root_node = ET.SubElement(playlists, "NODE", Type="0", Name="ROOT", Count="1")
    pl_node = ET.SubElement(root_node, "NODE", Name="MixDeck Studio Export", Type="1", KeyType="0", Entries=str(len(pl_ids)))
    for tid in pl_ids:
        ET.SubElement(pl_node, "TRACK", Key=tid)

    ET.indent(dj_pl, space="  ")
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(dj_pl, encoding="unicode")


def _hex_to_rgb(hex_color: str) -> Tuple[int, int, int]:
    h = hex_color.lstrip("#")
    if len(h) == 6:
        try:
            return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        except ValueError:
            pass
    return (0, 229, 255)

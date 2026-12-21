"""
stems_engine.py — Moteur de séparation Stems IA local optionnel (Demucs htdemucs)
avec cache disque automatique (.mixdeck_stems_cache) et exécution asynchrone.

- Zéro dépendance obligatoire : fonctionne proprement même si Demucs n'est pas installé
  (MixDeck Studio bascule alors sur le mode Stems DSP temps réel).
- Si Demucs est installé (système, PATH ou venv local .venv-stems), sépare n'importe quel
  morceau en 4 pistes isolées haute qualité : vocals.wav, drums.wav, bass.wav, other.wav.
"""

import hashlib
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Dict, Optional

STEM_NAMES = ("vocals", "drums", "bass", "other")


class StemsEngine:
    def __init__(self, base_dir: Path):
        self.base_dir = base_dir
        self.cache_dir = base_dir / ".mixdeck_stems_cache"
        self._lock = threading.Lock()
        self._run_semaphore = threading.Semaphore(1)
        self._jobs: Dict[str, Dict[str, Any]] = {}
        self._demucs_cmd: Optional[list] = None
        self._has_cuda: bool = False
        self._checked = False

    def _detect_demucs(self, force: bool = False) -> None:
        if self._checked and not force:
            return
        self._checked = True
        self._demucs_cmd = None
        self._has_cuda = False

        # Candidate Python interpreters: project .venv-stems, home ~/.venv-stems, then current sys.executable
        py_candidates = []
        for root in (self.base_dir, Path.home()):
            for rel in ((".venv-stems", "bin", "python"), (".venv-stems", "Scripts", "python.exe")):
                cand = root.joinpath(*rel)
                if cand.is_file() and str(cand) not in py_candidates:
                    py_candidates.append(str(cand))
        if sys.executable not in py_candidates:
            py_candidates.append(sys.executable)

        for py in py_candidates:
            try:
                proc = subprocess.run(
                    [py, "-c", "import demucs.separate, torch; print('CUDA' if torch.cuda.is_available() else 'CPU')"],
                    capture_output=True,
                    text=True,
                    timeout=25,
                )
                if proc.returncode == 0:
                    self._demucs_cmd = [py, "-m", "demucs"]
                    self._has_cuda = "CUDA" in (proc.stdout or "")
                    return
            except Exception:
                continue

        # Fallback: check standalone `demucs` CLI on PATH
        cli = shutil.which("demucs")
        if cli:
            self._demucs_cmd = [cli]

    def get_status(self, refresh: bool = False) -> Dict[str, Any]:
        self._detect_demucs(force=refresh)
        return {
            "available": self._demucs_cmd is not None,
            "device": "cuda" if self._has_cuda else "cpu",
            "model": "htdemucs",
            "install_unix": "python3 -m venv ~/.venv-stems && ~/.venv-stems/bin/pip install demucs numpy",
            "install_win": "py -3 -m venv %USERPROFILE%\\.venv-stems && %USERPROFILE%\\.venv-stems\\Scripts\\pip install demucs numpy",
        }

    @staticmethod
    def sanitize_key(raw_key: str) -> str:
        return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()[:24]

    def get_cached_urls(self, raw_key: str) -> Optional[Dict[str, str]]:
        ckey = self.sanitize_key(raw_key)
        folder = self.cache_dir / ckey
        if not folder.is_dir():
            return None
        urls = {}
        for s in STEM_NAMES:
            f_wav = folder / f"{s}.wav"
            f_mp3 = folder / f"{s}.mp3"
            if f_wav.is_file() or f_mp3.is_file():
                urls[s] = f"/api/stems/audio/{ckey}/{s}"
            else:
                return None
        return urls

    def resolve_cached_stem_file(self, cache_key: str, stem_name: str) -> Optional[Path]:
        if not re.fullmatch(r"[0-9a-f]{24}", cache_key) or stem_name not in STEM_NAMES:
            return None
        folder = self.cache_dir / cache_key
        for ext in (".wav", ".mp3"):
            cand = folder / f"{stem_name}{ext}"
            if cand.is_file():
                return cand
        return None

    def start_separation(self, raw_key: str, audio_bytes: bytes, suffix: str = ".wav") -> Dict[str, Any]:
        # 1. Instant hit if already cached!
        cached = self.get_cached_urls(raw_key)
        if cached:
            return {"status": "ready", "cached": True, "stems": cached}

        if not audio_bytes or len(audio_bytes) < 64:
            return {"status": "error", "error": "Données audio vides ou invalides."}

        self._detect_demucs(force=True)
        if not self._demucs_cmd:
            return {
                "status": "unavailable",
                "error": "Demucs (Stems IA) n'est pas installé sur cet ordinateur. Le mode Stems DSP temps réel reste disponible.",
                **self.get_status(),
            }

        ckey = self.sanitize_key(raw_key)
        with self._lock:
            existing = self._jobs.get(ckey)
            if existing and existing["status"] in ("queued", "processing"):
                return dict(existing)

            job = {
                "job_id": ckey,
                "status": "queued",
                "message": "Préparation de l'analyse IA (htdemucs)…",
                "stems": None,
                "error": None,
                "started_at": time.time(),
            }
            self._jobs[ckey] = job

        thread = threading.Thread(
            target=self._run_demucs_job,
            args=(ckey, audio_bytes, suffix),
            daemon=True,
        )
        thread.start()
        return dict(job)

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            j = self._jobs.get(job_id)
            return dict(j) if j else None

    def _run_demucs_job(self, ckey: str, audio_bytes: bytes, suffix: str) -> None:
        tmp_dir = Path(tempfile.mkdtemp(prefix="mixdeck_stems_"))
        try:
            with self._run_semaphore:
                with self._lock:
                    self._jobs[ckey]["status"] = "processing"
                    self._jobs[ckey]["message"] = (
                        "Séparation IA en cours (GPU CUDA)…" if self._has_cuda
                        else "Séparation IA en cours sur CPU (~20 à 45 s)…"
                    )

                safe_ext = suffix if re.fullmatch(r"\.[A-Za-z0-9]{2,5}", suffix or "") else ".wav"
                in_file = tmp_dir / f"input{safe_ext}"
                in_file.write_bytes(audio_bytes)

                out_dir = tmp_dir / "out"
                out_dir.mkdir()

                cmd = [
                    *self._demucs_cmd,
                    "-n", "htdemucs",
                    "--out", str(out_dir),
                    str(in_file),
                ]
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=420)
                if proc.returncode != 0:
                    err_tail = (proc.stderr or proc.stdout or "Erreur Demucs")[-300:]
                    raise RuntimeError(err_tail.strip())

                # Demucs outputs to out/htdemucs/input/{vocals,drums,bass,other}.wav
                stem_src_dir = out_dir / "htdemucs" / "input"
                if not stem_src_dir.is_dir():
                    # Fallback search inside out_dir
                    found_voc = next(out_dir.rglob("vocals.wav"), None)
                    if not found_voc:
                        raise RuntimeError("Fichiers Stems introuvables après exécution de Demucs.")
                    stem_src_dir = found_voc.parent

                dest_dir = self.cache_dir / ckey
                dest_dir.mkdir(parents=True, exist_ok=True)
                urls = {}
                for s in STEM_NAMES:
                    src = stem_src_dir / f"{s}.wav"
                    if not src.is_file():
                        raise RuntimeError(f"Stem manquant : {s}.wav")
                    shutil.move(str(src), str(dest_dir / f"{s}.wav"))
                    urls[s] = f"/api/stems/audio/{ckey}/{s}"

                with self._lock:
                    self._jobs[ckey]["status"] = "ready"
                    self._jobs[ckey]["message"] = "Stems IA prêts (Vocals, Drums, Bass, Inst) !"
                    self._jobs[ckey]["stems"] = urls
        except Exception as e:
            with self._lock:
                self._jobs[ckey]["status"] = "error"
                self._jobs[ckey]["error"] = str(e)
        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)

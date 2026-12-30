/**
 * LibraryUI — Bac à disques (Crate) complet :
 * - 6 pistes électroniques Studio intégrées
 * - Pistes locales (dossier ./tracks)
 * - Clés USB détectées automatiquement & dossiers locaux (Rekordbox export.pdb, Device Library Plus / USBANLZ, audio brut)
 * - Import récursif de dossier / clé USB via navigateur (MP3, WAV, AIFF, FLAC, M4A, OGG)
 * - Import & Export Rekordbox XML (Playlists, BPM, Tonalités, Beatgrids, Hot Cues A-H, Memory Cues & Boucles)
 */

import { DEMO_TRACKS } from '../audio/DemoSynthesizer.js';
import { CamelotHelper } from '../audio/CamelotHelper.js';

const AUDIO_FILE_RE = /\.(mp3|wav|ogg|flac|m4a|aac|webm|aiff|aif|aifc)$/i;
const USER_META_STORAGE_KEY = 'mixdeck_track_meta_v1';
const SORT_STORAGE_KEY = 'mixdeck_lib_sort_v1';
const QUICK_TAGS = ['Warm-up', 'Banger', 'Chanté', 'Peak', 'Outro'];

export class LibraryUI {
  constructor(containerEl, onLoadTrack, onToast) {
    this.container = containerEl;
    this.onLoadTrack = onLoadTrack; // async (trackItem, deckId) => void
    this.onToast = onToast || (() => {});
    this.onPreviewTrack = null;
    this.onTracksAdded = null;

    this.tracks = [];
    this.playlists = []; // { id, name, track_ids: [] }
    this.filterText = '';
    this.filterSource = 'all'; // all | demo | audius | usb_rb | soundcloud | local
    this.harmonicOnly = false;
    this.referenceKey = null; // Camelot key of currently active playing deck
    this.selectedPlaylistId = 'all';
    this.sortBy = ''; // '' | 'title' | 'genre' | 'bpm' | 'key' | 'duration' | 'rating' | 'tag' | 'harmonic'
    this.sortDir = 'asc'; // 'asc' | 'desc'
    this.loadedOnDeck = { A: null, B: null, C: null, D: null };
    this.previewingTrackId = null;
    this.userMeta = {};
    this._renderLimit = 250;
    this._searchDebounce = null;
    this._trackMap = new Map();

    this._loadSortPref();
    this._loadUserMeta();
    this._initDemoTracks();
    this._setupUI();
    this.refreshLocalTracks();
  }

  _loadSortPref() {
    try {
      const saved = JSON.parse(localStorage.getItem(SORT_STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object' && typeof saved.sortBy === 'string') {
        this.sortBy = saved.sortBy;
        this.sortDir = saved.sortDir === 'desc' ? 'desc' : 'asc';
      }
    } catch (_) {}
  }

  _saveSortPref() {
    try {
      localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify({ sortBy: this.sortBy, sortDir: this.sortDir }));
    } catch (_) {}
  }

  setSort(sortBy, sortDir = 'asc') {
    this.sortBy = sortBy || '';
    this.sortDir = sortDir === 'desc' ? 'desc' : 'asc';
    this._saveSortPref();
    this._syncSortUI();
    this.renderList();
  }

  _syncSortUI() {
    const sel = this.container.querySelector('#library-sort-select');
    if (sel) {
      const val = this.sortBy ? `${this.sortBy}:${this.sortDir}` : '';
      if ([...sel.options].some((o) => o.value === val)) {
        sel.value = val;
      } else {
        sel.value = '';
      }
    }
    this.container.querySelectorAll('th.sortable-th').forEach((th) => {
      const active = this.sortBy === th.dataset.sort;
      th.classList.toggle('is-sorted', active);
      const ind = th.querySelector('.sort-ind');
      if (ind) ind.textContent = active ? (this.sortDir === 'asc' ? '▲' : '▼') : '';
    });
  }

  _compareTracks(a, b) {
    const dir = this.sortDir === 'desc' ? -1 : 1;
    const key = this.sortBy;

    if (key === 'bpm') {
      const va = Number(a.bpm);
      const vb = Number(b.bpm);
      const ha = Number.isFinite(va) && va > 0;
      const hb = Number.isFinite(vb) && vb > 0;
      if (!ha && !hb) return 0;
      if (!ha) return 1; // Always push unknown BPM to bottom
      if (!hb) return -1;
      if (va !== vb) return (va - vb) * dir;
    } else if (key === 'duration') {
      const va = Number(a.duration);
      const vb = Number(b.duration);
      const ha = Number.isFinite(va) && va > 0;
      const hb = Number.isFinite(vb) && vb > 0;
      if (!ha && !hb) return 0;
      if (!ha) return 1;
      if (!hb) return -1;
      if (va !== vb) return (va - vb) * dir;
    } else if (key === 'key') {
      const pa = CamelotHelper.parseCamelot(a.key);
      const pb = CamelotHelper.parseCamelot(b.key);
      if (!pa && !pb) return 0;
      if (!pa) return 1; // Unknown keys always at bottom
      if (!pb) return -1;
      const rankA = pa.num * 2 + (pa.letter === 'B' ? 1 : 0);
      const rankB = pb.num * 2 + (pb.letter === 'B' ? 1 : 0);
      if (rankA !== rankB) return (rankA - rankB) * dir;
    } else if (key === 'harmonic') {
      const rank = (t) => {
        if (!this.referenceKey) return 0;
        const c = CamelotHelper.getCompatibility(this.referenceKey, t.key);
        if (c === 'exact') return 3;
        if (c === 'adjacent') return 2;
        if (c === 'boost') return 1;
        return 0;
      };
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return (ra - rb) * dir;
    } else if (key === 'rating') {
      const ra = this._getTrackMeta(a).rating || 0;
      const rb = this._getTrackMeta(b).rating || 0;
      if (ra !== rb) return (ra - rb) * dir;
    } else if (key === 'tag') {
      const ta = this._getTrackMeta(a).tag || '';
      const tb = this._getTrackMeta(b).tag || '';
      if (!ta && !tb) return 0;
      if (!ta) return 1;
      if (!tb) return -1;
      const cmp = ta.localeCompare(tb, 'fr', { sensitivity: 'base' });
      if (cmp !== 0) return cmp * dir;
    } else if (key === 'genre') {
      const ga = String(a.genre || '').trim();
      const gb = String(b.genre || '').trim();
      if (!ga && !gb) return 0;
      if (!ga) return 1;
      if (!gb) return -1;
      const cmp = ga.localeCompare(gb, 'fr', { sensitivity: 'base' });
      if (cmp !== 0) return cmp * dir;
    } else if (key === 'title') {
      const cmp = String(a.title || '').localeCompare(String(b.title || ''), 'fr', { sensitivity: 'base' });
      if (cmp !== 0) return cmp * dir;
    }

    // Secondary tie-breaker: Title A→Z
    return String(a.title || '').localeCompare(String(b.title || ''), 'fr', { sensitivity: 'base' });
  }

  _loadUserMeta() {
    try {
      const saved = JSON.parse(localStorage.getItem(USER_META_STORAGE_KEY) || '{}');
      this.userMeta = saved && typeof saved === 'object' ? saved : {};
    } catch (_) {
      this.userMeta = {};
    }
  }

  _saveUserMeta() {
    try {
      localStorage.setItem(USER_META_STORAGE_KEY, JSON.stringify(this.userMeta));
    } catch (_) {}
  }

  _getMetaKey(track) {
    if (!track) return '';
    if (track.id && /^(demo-|rb-|aud-|sc-|server-)/.test(track.id)) return track.id;
    return `track:${String(track.title || '').trim().toLowerCase()}|${String(track.artist || '').trim().toLowerCase()}`;
  }

  _getTrackMeta(track) {
    const k = this._getMetaKey(track);
    return (k && this.userMeta[k]) ? this.userMeta[k] : { rating: 0, tag: '' };
  }

  _setTrackRating(track, stars) {
    const k = this._getMetaKey(track);
    if (!k) return;
    const cur = this.userMeta[k] ? { ...this.userMeta[k] } : { rating: 0, tag: '' };
    cur.rating = cur.rating === stars ? 0 : stars;
    this.userMeta[k] = cur;
    this._saveUserMeta();
    track._searchHay = '';
    this.renderList();
  }

  _cycleTrackTag(track) {
    const k = this._getMetaKey(track);
    if (!k) return;
    const cur = this.userMeta[k] ? { ...this.userMeta[k] } : { rating: 0, tag: '' };
    const idx = QUICK_TAGS.indexOf(cur.tag);
    cur.tag = idx === -1 ? QUICK_TAGS[0] : (idx + 1 < QUICK_TAGS.length ? QUICK_TAGS[idx + 1] : '');
    this.userMeta[k] = cur;
    this._saveUserMeta();
    track._searchHay = '';
    this.renderList();
    if (cur.tag) this.onToast(`"${track.title}" tagué #${cur.tag}`);
  }

  setPreviewHandler(fn) {
    this.onPreviewTrack = fn;
  }

  setOnTracksAdded(fn) {
    this.onTracksAdded = fn;
    // Also enqueue any already-loaded local ./tracks items missing BPM or key
    if (fn) {
      const pending = this.tracks.filter(
        (t) => t.source === 'server' && (!t.bpm || !t.key || t.key === '—')
      );
      if (pending.length > 0) fn(pending);
    }
  }

  cacheTrackAnalysis(track, { bpm, key, firstBeat, duration }) {
    if (!track) return;
    // Only cache user/local audio files — skip demo, Rekordbox, SoundCloud & Audius to avoid bloating localStorage
    if (!['server', 'upload', 'usb'].includes(track.source)) return;
    const k = this._getMetaKey(track);
    if (!k) return;
    const cur = this.userMeta[k] ? { ...this.userMeta[k] } : { rating: 0, tag: '' };
    if (bpm && bpm > 0) cur.bpm = bpm;
    if (key && key !== '—') cur.key = key;
    if (typeof firstBeat === 'number' && Number.isFinite(firstBeat)) cur.firstBeat = firstBeat;
    if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) cur.duration = duration;
    this.userMeta[k] = cur;
    this._saveUserMeta();
  }

  setPreviewingTrack(trackId) {
    if (this.previewingTrackId === trackId) return;
    this.previewingTrackId = trackId || null;
    this.renderList();
  }

  _initDemoTracks() {
    for (const demo of DEMO_TRACKS) {
      const dur = (demo.bars * 4 * 60) / demo.bpm;
      this.tracks.push({
        id: demo.id,
        title: demo.title,
        artist: demo.artist,
        genre: demo.genre,
        bpm: demo.bpm,
        firstBeat: 0,
        key: demo.key,
        duration: dur,
        hotCues: new Array(8).fill(null),
        memoryCues: [],
        loops: [],
        source: 'demo',
        demoId: demo.id,
      });
    }
  }

  async refreshLocalTracks() {
    try {
      const res = await fetch('/api/local-tracks');
      if (!res.ok) return;
      const data = await res.json();
      this.tracks = this.tracks.filter((t) => t.source !== 'server');
      for (const item of data.tracks || []) {
        const track = {
          id: `server-${item.filename}`,
          title: item.name,
          artist: 'Dossier ./tracks',
          genre: item.is_aiff ? 'AIFF' : 'Local',
          bpm: null,
          firstBeat: 0,
          key: '—',
          duration: null,
          hotCues: new Array(8).fill(null),
          memoryCues: [],
          loops: [],
          is_aiff: Boolean(item.is_aiff),
          source: 'server',
          url: item.url,
          filename: item.filename,
        };
        const cached = this.userMeta[track.id];
        if (cached) {
          if (cached.bpm) track.bpm = cached.bpm;
          if (cached.key) track.key = cached.key;
          if (typeof cached.firstBeat === 'number') track.firstBeat = cached.firstBeat;
          if (typeof cached.duration === 'number') track.duration = cached.duration;
        }
        this.tracks.push(track);
      }
      this.renderList();
      if (this.onTracksAdded) {
        const pending = this.tracks.filter(
          (t) => t.source === 'server' && (!t.bpm || !t.key || t.key === '—')
        );
        if (pending.length > 0) this.onTracksAdded(pending);
      }
    } catch (_) {
      // Ignore if offline
    }
  }

  /**
   * Retrouve une piste déjà présente dans le bac correspondant au même fichier audio (nom + taille).
   */
  findExistingFileTrack(file) {
    if (!file || !file.name) return null;
    const fname = file.name.toLowerCase();
    return this.tracks.find((t) => {
      if (!t || !t.filename) return false;
      if (t.filename.toLowerCase() !== fname) return false;
      if (t.file && typeof file.size === 'number' && typeof t.file.size === 'number') {
        return t.file.size === file.size;
      }
      return t.source === 'server';
    }) || null;
  }

  /**
   * Ajoute une liste de fichiers importés via sélecteur ou glisser-déposer (y compris .aiff et dossier récursif).
   * Ignore automatiquement les doublons déjà présents dans le bac à disques.
   */
  async addUserFiles(fileList, opts = {}) {
    const files = Array.from(fileList || []);
    const xmlFile = files.find((f) => f.name.toLowerCase().endsWith('.xml') && f.name.toLowerCase().includes('rekordbox'));

    const added = [];
    let duplicates = 0;
    const folderMap = new Map();
    const filesByName = new Map();

    for (const file of files) {
      if (file.name.startsWith('._')) continue;
      if (!file.type.startsWith('audio/') && !AUDIO_FILE_RE.test(file.name)) {
        continue;
      }
      const relPath = file.webkitRelativePath || '';
      const folderName = relPath.includes('/') ? relPath.split('/').slice(0, -1).join(' / ') : '';

      // Skip if this exact file is already in the library (or already added earlier in this batch)
      const existing = this.findExistingFileTrack(file);
      if (existing) {
        duplicates++;
        filesByName.set(file.name.toLowerCase(), existing);
        if (folderName) {
          if (!folderMap.has(folderName)) folderMap.set(folderName, []);
          if (!folderMap.get(folderName).includes(existing.id)) {
            folderMap.get(folderName).push(existing.id);
          }
        }
        continue;
      }

      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const isAiff = /\.(aiff|aif|aifc)$/i.test(file.name);

      const item = {
        id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: cleanName,
        artist: folderName || 'Fichier importé',
        genre: (file.name.split('.').pop() || 'AUDIO').toUpperCase(),
        bpm: null,
        firstBeat: 0,
        key: '—',
        duration: null,
        hotCues: new Array(8).fill(null),
        memoryCues: [],
        loops: [],
        is_aiff: isAiff,
        source: relPath ? 'usb' : 'upload',
        filename: file.name,
        file,
      };
      // Restore cached BPM/key/duration if this exact file was analyzed in a previous session
      const cached = this.userMeta[this._getMetaKey(item)];
      if (cached) {
        if (cached.bpm) item.bpm = cached.bpm;
        if (cached.key) item.key = cached.key;
        if (typeof cached.firstBeat === 'number') item.firstBeat = cached.firstBeat;
        if (typeof cached.duration === 'number') item.duration = cached.duration;
      }
      this.tracks.unshift(item);
      added.push(item);
      filesByName.set(file.name.toLowerCase(), item);

      if (folderName) {
        if (!folderMap.has(folderName)) folderMap.set(folderName, []);
        folderMap.get(folderName).push(item.id);
      }
    }

    this._lastImportDuplicates = duplicates;

    // Create folder playlists if user imported a directory / USB via browser picker
    for (const [folder, tids] of folderMap.entries()) {
      const plId = `browser-dir-${folder}`;
      this.playlists = this.playlists.filter((p) => p.id !== plId);
      this.playlists.push({ id: plId, name: `📁 ${folder}`, track_ids: tids });
    }

    // If a rekordbox.xml was inside the selected USB folder, automatically match its cues/BPM/playlists!
    if (xmlFile) {
      try {
        const xmlText = await xmlFile.text();
        await this.importRekordboxXmlText(xmlText, filesByName);
      } catch (e) {
        console.warn('XML dans dossier ignoré:', e);
      }
    }

    this._renderPlaylistSelect();
    this.renderList();
    if (this.onTracksAdded && added.length > 0 && !opts.skipAutoAnalyze) {
      const needAnalysis = added.filter((t) => !t.bpm || !t.key || t.key === '—');
      if (needAnalysis.length > 0) this.onTracksAdded(needAnalysis);
    }
    return added;
  }

  /**
   * Charge le résultat d'un scan serveur /api/usb-scan (Clé USB Rekordbox ou dossier local).
   */
  ingestServerUsbScan(scanData) {
    // Remove previous tracks from the same root if re-scanning
    const prefixKey = scanData.root;
    this.tracks = this.tracks.filter((t) => t.usbRoot !== prefixKey);
    this.playlists = this.playlists.filter((p) => p.usbRoot !== prefixKey);

    const newTracks = (scanData.tracks || []).map((t) => ({
      ...t,
      usbRoot: prefixKey,
      hotCues: Array.isArray(t.hotCues) ? t.hotCues : new Array(8).fill(null),
      memoryCues: Array.isArray(t.memoryCues) ? t.memoryCues : [],
      loops: Array.isArray(t.loops) ? t.loops : [],
    }));

    // Prepend USB/Rekordbox tracks so they are immediately visible
    this.tracks = [...newTracks, ...this.tracks];

    const newPlaylists = (scanData.playlists || []).map((pl) => ({
      ...pl,
      name: `💿 ${pl.name}`,
      usbRoot: prefixKey,
    }));
    this.playlists = [...newPlaylists, ...this.playlists];

    // Switch filter to USB/Rekordbox automatically so user sees their tracks right away
    this.filterSource = 'usb_rb';
    this.selectedPlaylistId = 'all';
    this._syncFilterButtons();
    this._renderPlaylistSelect();
    this.renderList();

    return { trackCount: newTracks.length, playlistCount: newPlaylists.length };
  }

  /**
   * Ajoute des pistes et playlists issues de l'API officielle SoundCloud dans le Bac à Disques.
   */
  ingestSoundCloudData({ tracks = [], playlists = [] }, switchFilter = true) {
    const existingIds = new Set(this.tracks.map((t) => t.id));
    let addedCount = 0;

    for (const t of tracks) {
      if (existingIds.has(t.id)) continue;
      this.tracks.unshift({
        ...t,
        hotCues: Array.isArray(t.hotCues) ? t.hotCues : new Array(8).fill(null),
        memoryCues: Array.isArray(t.memoryCues) ? t.memoryCues : [],
        loops: Array.isArray(t.loops) ? t.loops : [],
      });
      existingIds.add(t.id);
      addedCount++;
    }

    for (const pl of playlists) {
      this.playlists = this.playlists.filter((p) => p.id !== pl.id);
      this.playlists.unshift({
        id: pl.id,
        name: `☁️ ${pl.name}`,
        track_ids: pl.track_ids || [],
      });
    }

    if (switchFilter) {
      this.filterSource = 'soundcloud';
      this.selectedPlaylistId = playlists.length === 1 ? playlists[0].id : 'all';
      this._syncFilterButtons();
    }
    this._renderPlaylistSelect();
    this.renderList();
    return { addedCount, totalReturned: tracks.length, playlistCount: playlists.length };
  }

  /**
   * Ajoute des pistes et playlists issues de l'API publique gratuite Audius dans le Bac à Disques.
   */
  ingestAudiusData({ tracks = [], playlists = [] }, switchFilter = true) {
    const existingIds = new Set(this.tracks.map((t) => t.id));
    let addedCount = 0;

    for (const t of tracks) {
      if (existingIds.has(t.id)) continue;
      this.tracks.unshift({
        ...t,
        hotCues: Array.isArray(t.hotCues) ? t.hotCues : new Array(8).fill(null),
        memoryCues: Array.isArray(t.memoryCues) ? t.memoryCues : [],
        loops: Array.isArray(t.loops) ? t.loops : [],
      });
      existingIds.add(t.id);
      addedCount++;
    }

    for (const pl of playlists) {
      this.playlists = this.playlists.filter((p) => p.id !== pl.id);
      this.playlists.unshift({
        id: pl.id,
        name: `🎵 ${pl.name}`,
        track_ids: pl.track_ids || [],
      });
    }

    if (switchFilter) {
      this.filterSource = 'audius';
      this.selectedPlaylistId = playlists.length === 1 ? playlists[0].id : 'all';
      this._syncFilterButtons();
    }
    this._renderPlaylistSelect();
    this.renderList();
    return { addedCount, totalReturned: tracks.length, playlistCount: playlists.length };
  }

  /**
   * Importe un fichier rekordbox.xml via /api/rekordbox/parse-xml.
   * Si filesByName est fourni (import navigateur), relie les fichiers audio correspondants.
   */
  async importRekordboxXmlText(xmlText, filesByName = null) {
    const res = await fetch('/api/rekordbox/parse-xml', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ xml: xmlText }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erreur lecture rekordbox.xml');

    // Remove previous XML import
    this.tracks = this.tracks.filter((t) => t.source !== 'rekordbox_xml');
    this.playlists = this.playlists.filter((p) => !p.id.startsWith('xmlpl-'));

    const idMap = new Map();
    const addedTracks = [];

    for (const t of data.tracks || []) {
      // If browser-uploaded files match by filename, attach metadata & cues directly to that playable track
      const matched = filesByName && t.filename ? filesByName.get(t.filename.toLowerCase()) : null;
      if (matched) {
        matched.title = t.title || matched.title;
        matched.artist = t.artist || matched.artist;
        matched.genre = t.genre || matched.genre;
        matched.bpm = t.bpm || matched.bpm;
        matched.firstBeat = t.firstBeat || 0;
        matched.key = t.key || matched.key;
        matched.duration = t.duration || matched.duration;
        matched.hotCues = t.hotCues || matched.hotCues;
        matched.memoryCues = t.memoryCues || [];
        matched.loops = t.loops || [];
        matched.source = 'rekordbox';
        idMap.set(t.id, matched.id);
      } else {
        addedTracks.push({
          ...t,
          hotCues: Array.isArray(t.hotCues) ? t.hotCues : new Array(8).fill(null),
          memoryCues: Array.isArray(t.memoryCues) ? t.memoryCues : [],
          loops: Array.isArray(t.loops) ? t.loops : [],
        });
        idMap.set(t.id, t.id);
      }
    }

    this.tracks = [...addedTracks, ...this.tracks];

    for (const pl of data.playlists || []) {
      const remappedIds = (pl.track_ids || []).map((id) => idMap.get(id) || id);
      this.playlists.push({
        id: pl.id,
        name: `📋 ${pl.name}`,
        track_ids: remappedIds,
      });
    }

    this.filterSource = 'usb_rb';
    this.selectedPlaylistId = 'all';
    this._syncFilterButtons();
    this._renderPlaylistSelect();
    this.renderList();

    return {
      total: (data.tracks || []).length,
      playable: (data.tracks || []).filter((t) => t.exists_on_disk || idMap.get(t.id) !== t.id).length,
      playlists: (data.playlists || []).length,
    };
  }

  /**
   * Retourne les pistes non-démo (ou ayant des cues/boucles) prêtes à être exportées en rekordbox.xml.
   */
  getExportableTracks() {
    const candidates = this.tracks.filter(
      (t) => t.source !== 'demo' || (t.hotCues && t.hotCues.some(Boolean))
    );
    return candidates.map((t) => ({
      title: t.title,
      artist: t.artist,
      genre: t.genre,
      bpm: t.bpm || 120,
      firstBeat: t.firstBeat || 0,
      key: t.key && t.key !== '—' ? t.key : '',
      duration: t.duration || 0,
      abs_path: t.abs_path || '',
      filename: t.filename || `${t.title}.mp3`,
      cuePoint: t.cuePoint || 0,
      hotCues: t.hotCues || [],
      loopStart: t.loopStart ?? null,
      loopEnd: t.loopEnd ?? null,
    }));
  }

  updateTrackMetadata(trackId, patch) {
    const item = this.tracks.find((t) => t.id === trackId);
    if (!item) return;
    Object.assign(item, patch);
    this.renderList();
  }

  setLoadedTrack(deckId, trackId) {
    this.loadedOnDeck[deckId] = trackId;
    this.renderList();
  }

  /**
   * Met à jour la tonalité de référence (platine active) pour le surlignage harmonique Camelot.
   */
  setHarmonicReferenceKey(rawKey) {
    const cam = CamelotHelper.toCamelot(rawKey);
    if (cam === this.referenceKey) return;
    this.referenceKey = cam;
    this.renderList();
  }

  /**
   * Sélectionne automatiquement la piste suivante pour l'Auto-Mix
   * (privilégie une piste compatible harmoniquement non jouée récemment).
   */
  pickNextAutoMixTrack(excludeIds = new Set(), refKey = null) {
    const visible = this._getFilteredTracks(false).filter((t) => {
      if (excludeIds.has(t.id)) return false;
      if (t.source === 'rekordbox_xml' && !t.url && !t.file) return false;
      return true;
    });
    if (visible.length === 0) {
      // Fallback to any track not currently loaded on the playing deck
      const any = this.tracks.filter((t) => !excludeIds.has(t.id) && (t.source === 'demo' || t.url || t.file));
      return any[0] || null;
    }
    if (refKey) {
      const harmonic = visible.find((t) => CamelotHelper.isCompatible(refKey, t.key));
      if (harmonic) return harmonic;
    }
    return visible[0];
  }

  _syncFilterButtons() {
    this.container.querySelectorAll('.lib-filter-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.filter === this.filterSource);
    });
  }

  _renderPlaylistSelect() {
    const sel = this.container.querySelector('#library-playlist-select');
    if (!sel) return;
    if (this.playlists.length === 0) {
      sel.classList.add('hidden');
      sel.innerHTML = '<option value="all">Toutes les playlists</option>';
      return;
    }
    sel.classList.remove('hidden');
    sel.innerHTML = '<option value="all">Toutes les playlists (' + this.playlists.length + ')</option>';
    for (const pl of this.playlists) {
      const opt = document.createElement('option');
      opt.value = pl.id;
      opt.textContent = `${pl.name} (${pl.track_ids.length})`;
      if (pl.id === this.selectedPlaylistId) opt.selected = true;
      sel.appendChild(opt);
    }
  }

  _setupUI() {
    const searchInput = this.container.querySelector('#library-search');
    const sortSelect = this.container.querySelector('#library-sort-select');
    const filterBtns = this.container.querySelectorAll('.lib-filter-btn');
    const fileInput = this.container.querySelector('#library-file-input');
    const folderInput = this.container.querySelector('#library-folder-input');
    const importBtn = this.container.querySelector('#btn-import-files');
    const plSelect = this.container.querySelector('#library-playlist-select');

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        clearTimeout(this._searchDebounce);
        this._searchDebounce = setTimeout(() => {
          this.filterText = q;
          this._renderLimit = 250;
          this.renderList();
        }, 110);
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener('change', () => {
        const val = sortSelect.value;
        if (!val) {
          this.setSort('', 'asc');
        } else {
          const [col, dir] = val.split(':');
          this.setSort(col, dir || 'asc');
        }
      });
    }

    this.container.querySelectorAll('th.sortable-th').forEach((th) => {
      th.addEventListener('click', () => {
        const col = th.dataset.sort;
        if (!col) return;
        if (this.sortBy !== col) {
          this.setSort(col, 'asc');
        } else if (this.sortDir === 'asc') {
          this.setSort(col, 'desc');
        } else {
          this.setSort('', 'asc');
        }
      });
    });

    this._syncSortUI();

    filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filterSource = btn.dataset.filter;
        this._syncFilterButtons();
        this.renderList();
      });
    });

    const harmonicBtn = this.container.querySelector('#btn-filter-harmonic');
    if (harmonicBtn) {
      harmonicBtn.addEventListener('click', () => {
        this.harmonicOnly = !this.harmonicOnly;
        harmonicBtn.classList.toggle('active', this.harmonicOnly);
        this.renderList();
      });
    }

    if (plSelect) {
      plSelect.addEventListener('change', () => {
        this.selectedPlaylistId = plSelect.value;
        this.renderList();
      });
    }

    if (importBtn && fileInput) {
      importBtn.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', async (e) => {
        if (e.target.files?.length) {
          const added = await this.addUserFiles(e.target.files);
          const dups = this._lastImportDuplicates || 0;
          if (added.length > 0 && dups > 0) {
            this.onToast(`${added.length} piste(s) importée(s) (${dups} doublon(s) ignoré(s))`);
          } else if (added.length > 0) {
            this.onToast(`${added.length} piste(s) audio importée(s)`);
          } else if (dups > 0) {
            this.onToast(`${dups === 1 ? 'Ce fichier est déjà' : `${dups} fichiers sont déjà`} dans le Bac à Disques`);
          }
          fileInput.value = '';
        }
      });
    }

    if (folderInput) {
      folderInput.addEventListener('change', async (e) => {
        if (e.target.files?.length) {
          const added = await this.addUserFiles(e.target.files);
          const dups = this._lastImportDuplicates || 0;
          this.filterSource = 'usb_rb';
          this._syncFilterButtons();
          this.renderList();
          if (dups > 0 && added.length > 0) {
            this.onToast(`${added.length} piste(s) importée(s) (${dups} doublon(s) ignoré(s))`);
          } else if (added.length > 0) {
            this.onToast(`${added.length} piste(s) importée(s) depuis le dossier / clé USB`);
          } else if (dups > 0) {
            this.onToast(`${dups} doublon(s) ignoré(s) — fichiers déjà présents`);
          }
          folderInput.value = '';
        }
      });
    }

    this.tbody = this.container.querySelector('#library-tbody');
    if (this.tbody) {
      // Single delegated click & dragstart listeners (zero per-row listener allocation on render!)
      this.tbody.addEventListener('click', (e) => {
        const tr = e.target.closest('tr[data-track-id]');
        const track = tr && tr.dataset.trackId ? this.getTrackById(tr.dataset.trackId) : null;
        if (!track) return;

        const prevBtn = e.target.closest('.btn-preview-track');
        if (prevBtn) {
          this.onPreviewTrack?.(track);
          return;
        }
        const starBtn = e.target.closest('.star-btn');
        if (starBtn) {
          this._setTrackRating(track, parseInt(starBtn.dataset.star, 10));
          return;
        }
        const tagBtn = e.target.closest('.tag-pill-btn');
        if (tagBtn) {
          this._cycleTrackTag(track);
          return;
        }
        const btn = e.target.closest('.btn-load-deck');
        if (btn) {
          this.onLoadTrack(track, btn.dataset.deck);
        }
      });
      this.tbody.addEventListener('dragstart', (e) => {
        const tr = e.target.closest('tr[data-track-id]');
        if (tr && tr.dataset.trackId) {
          e.dataTransfer.setData('application/x-mixdeck-track', tr.dataset.trackId);
        }
      });
    }
    this.renderList();
  }

  _formatTime(sec) {
    if (!sec || !Number.isFinite(sec)) return '--:--';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  _getFilteredTracks(applyHarmonic = true) {
    let allowedIds = null;
    if (this.selectedPlaylistId !== 'all') {
      const pl = this.playlists.find((p) => p.id === this.selectedPlaylistId);
      if (pl) allowedIds = new Set(pl.track_ids);
    }

    const list = this.tracks.filter((t) => {
      if (allowedIds && !allowedIds.has(t.id)) return false;
      if (this.filterSource === 'demo' && t.source !== 'demo') return false;
      if (this.filterSource === 'audius' && t.source !== 'audius') return false;
      if (this.filterSource === 'usb_rb' && !['usb', 'rekordbox', 'rekordbox_xml'].includes(t.source)) return false;
      if (this.filterSource === 'soundcloud' && t.source !== 'soundcloud') return false;
      if (this.filterSource === 'local' && !['server', 'upload'].includes(t.source)) return false;
      if (applyHarmonic && this.harmonicOnly && this.referenceKey) {
        if (!CamelotHelper.isCompatible(this.referenceKey, t.key)) return false;
      }
      if (this.filterText) {
        const meta = this._getTrackMeta(t);
        const sig = `${t.title}|${t.bpm}|${t.key}|${meta.tag}|${meta.rating}`;
        if (!t._searchHay || t._searchKeySig !== sig) {
          const cam = CamelotHelper.toCamelot(t.key) || '';
          t._searchHay = `${t.title} ${t.artist} ${t.genre} ${t.bpm || ''} ${t.key || ''} ${cam} ${meta.tag || ''}`.toLowerCase();
          t._searchKeySig = sig;
        }
        if (!t._searchHay.includes(this.filterText)) return false;
      }
      return true;
    });

    if (this.sortBy) {
      list.sort((a, b) => this._compareTracks(a, b));
    }
    return list;
  }

  renderList() {
    if (!this.tbody) return;

    // Keep O(1) track lookup index in sync
    this._trackMap.clear();
    for (let i = 0; i < this.tracks.length; i++) {
      this._trackMap.set(this.tracks[i].id, this.tracks[i]);
    }

    const filtered = this._getFilteredTracks(true);

    if (filtered.length === 0) {
      this.tbody.innerHTML = `
        <tr>
          <td colspan="6" class="lib-empty">
            Aucune piste dans cette vue. Cliquez sur <strong>🔌 USB / Rekordbox</strong> pour scanner une clé USB ou <strong>+ Fichiers</strong> pour importer vos morceaux.
          </td>
        </tr>
      `;
      return;
    }

    this.tbody.innerHTML = '';
    const frag = document.createDocumentFragment();
    const visibleTracks = filtered.slice(0, this._renderLimit);

    for (const track of visibleTracks) {
      const tr = document.createElement('tr');
      tr.draggable = true;
      tr.dataset.trackId = track.id;
      const isA = this.loadedOnDeck.A === track.id;
      const isB = this.loadedOnDeck.B === track.id;
      const isC = this.loadedOnDeck.C === track.id;
      const isD = this.loadedOnDeck.D === track.id;
      if (isA || isB || isC || isD) tr.classList.add('loaded-row');

      let badge = '<span class="src-badge local">LOCAL</span>';
      if (track.source === 'demo') badge = '<span class="src-badge demo">STUDIO</span>';
      else if (track.source === 'rekordbox' || track.source === 'rekordbox_xml') badge = '<span class="src-badge rb">REKORDBOX</span>';
      else if (track.source === 'usb') badge = '<span class="src-badge usb">USB</span>';
      else if (track.source === 'audius') badge = '<span class="src-badge audius">AUDIUS</span>';
      else if (track.source === 'soundcloud') badge = '<span class="src-badge sc">SOUNDCLOUD</span>';

      const aiffTag = track.is_aiff ? '<span class="src-badge aiff">AIFF</span>' : '';
      const previewTag = track.source === 'soundcloud' && track.access === 'preview'
        ? '<span class="src-badge aiff" title="Extrait 30s autorisé par l\'artiste via API SoundCloud">30s</span>'
        : '';

      // Show tiny colored dots for Rekordbox/MixDeck Hot Cues present on this track (strict CSS hex validation)
      const safeHex = (col, fb = '#00e5ff') => (/^#[0-9a-fA-F]{3,8}$/.test(String(col || '')) ? col : fb);
      const cueDots = (track.hotCues || [])
        .filter(Boolean)
        .map((c) => `<span class="cue-mini-dot" style="background:${safeHex(c.color)}" title="${this._escape(c.name || 'Hot Cue')}"></span>`)
        .join('');

      const unplayable = track.source === 'rekordbox_xml' && !track.url && !track.file;
      const isPrev = this.previewingTrackId === track.id;
      const meta = this._getTrackMeta(track);
      const starsHtml = [1, 2, 3, 4, 5]
        .map((n) => `<button type="button" class="star-btn ${n <= meta.rating ? 'filled' : ''}" data-star="${n}" title="Noter ${n}/5 étoiles">★</button>`)
        .join('');
      const tagHtml = `<button type="button" class="tag-pill-btn ${meta.tag ? 'has-tag' : ''}" title="Cliquer pour changer le tag soirée (Warm-up / Banger / Chanté / Peak / Outro)">${meta.tag ? `#${this._escape(meta.tag)}` : '+ Tag'}</button>`;
      const prevBtnHtml = unplayable
        ? ''
        : `<button type="button" class="btn-preview-track ${isPrev ? 'is-previewing' : ''}" title="${isPrev ? 'Arrêter la pré-écoute' : 'Pré-écoute rapide (14s sans couper les platines)'}">${isPrev ? '■' : '▶'}</button>`;

      // Camelot wheel key pill + harmonic compatibility highlight
      const cam = CamelotHelper.toCamelot(track.key);
      const camColor = CamelotHelper.getColor(track.key);
      const compat = this.referenceKey ? CamelotHelper.getCompatibility(this.referenceKey, track.key) : null;
      if (compat === 'exact' || compat === 'adjacent') {
        tr.classList.add('harmonic-match-row');
      }
      const keyCellHtml = cam
        ? `<span class="camelot-pill" style="border-color:${camColor};color:${camColor}" title="Tonalité ${this._escape(track.key)} (Camelot ${cam})">${cam}</span>`
          + (compat === 'exact' || compat === 'adjacent' ? `<span class="harmonic-ok" title="Mix harmonique compatible avec ${this.referenceKey}">✓</span>` : '')
        : this._escape(track.key || '—');

      tr.innerHTML = `
        <td class="col-title">
          ${prevBtnHtml}${badge}${aiffTag}${previewTag}
          <span class="track-name">${this._escape(track.title)}</span>
          <span class="track-artist">${this._escape(track.artist)}</span>
          ${cueDots ? `<span class="cue-dots-wrap">${cueDots}</span>` : ''}
          <span class="track-meta-inline"><span class="track-stars">${starsHtml}</span>${tagHtml}</span>
        </td>
        <td class="col-genre">${this._escape(track.genre || '—')}</td>
        <td class="col-bpm mono">${track.bpm ? Number(track.bpm).toFixed(1) : (track._analyzing ? '<span title="Analyse BPM & tonalité en cours…">⏳</span>' : 'Auto')}</td>
        <td class="col-key mono">${track._analyzing && (!track.key || track.key === '—') ? '<span title="Détection de tonalité…">…</span>' : keyCellHtml}</td>
        <td class="col-dur mono">${this._formatTime(track.duration)}</td>
        <td class="col-actions">
          ${unplayable
            ? '<span class="missing-file-tag" title="Fichier introuvable au chemin indiqué dans le XML">Fichier absent</span>'
            : `<button class="btn-load-deck deck-a ${isA ? 'is-loaded' : ''}" data-deck="A" title="Charger sur la Platine A">${isA ? '● A' : 'Platine A'}</button>
               <button class="btn-load-deck deck-b ${isB ? 'is-loaded' : ''}" data-deck="B" title="Charger sur la Platine B">${isB ? '● B' : 'Platine B'}</button>
               <button class="btn-load-deck deck-cd deck-c ${isC ? 'is-loaded' : ''}" data-deck="C" title="Charger sur la Mini-Platine C">${isC ? '● C' : 'C'}</button>
               <button class="btn-load-deck deck-cd deck-d ${isD ? 'is-loaded' : ''}" data-deck="D" title="Charger sur la Mini-Platine D">${isD ? '● D' : 'D'}</button>`
          }
        </td>
      `;

      frag.appendChild(tr);
    }

    if (filtered.length > visibleTracks.length) {
      const moreTr = document.createElement('tr');
      const rem = filtered.length - visibleTracks.length;
      moreTr.innerHTML = `<td colspan="6" class="lib-empty"><button class="micro-btn" id="btn-lib-show-more">Afficher plus (+${Math.min(250, rem)} sur ${rem} restantes)</button></td>`;
      moreTr.querySelector('#btn-lib-show-more').addEventListener('click', () => {
        this._renderLimit += 250;
        this.renderList();
      });
      frag.appendChild(moreTr);
    }

    this.tbody.appendChild(frag);
  }

  getTrackById(id) {
    return this._trackMap.get(id) || this.tracks.find((t) => t.id === id);
  }

  _escape(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }
}

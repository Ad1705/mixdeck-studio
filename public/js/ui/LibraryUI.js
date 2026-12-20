/**
 * LibraryUI — Bac à disques (Crate) complet :
 * - 6 pistes électroniques Studio intégrées
 * - Pistes locales (dossier ./tracks)
 * - Clés USB détectées automatiquement & dossiers locaux (Rekordbox export.pdb, Device Library Plus / USBANLZ, audio brut)
 * - Import récursif de dossier / clé USB via navigateur (MP3, WAV, AIFF, FLAC, M4A, OGG)
 * - Import & Export Rekordbox XML (Playlists, BPM, Tonalités, Beatgrids, Hot Cues A-H, Memory Cues & Boucles)
 */

import { DEMO_TRACKS } from '../audio/DemoSynthesizer.js';

const AUDIO_FILE_RE = /\.(mp3|wav|ogg|flac|m4a|aac|webm|aiff|aif|aifc)$/i;

export class LibraryUI {
  constructor(containerEl, onLoadTrack, onToast) {
    this.container = containerEl;
    this.onLoadTrack = onLoadTrack; // async (trackItem, deckId) => void
    this.onToast = onToast || (() => {});

    this.tracks = [];
    this.playlists = []; // { id, name, track_ids: [] }
    this.filterText = '';
    this.filterSource = 'all'; // all | demo | usb_rb | local
    this.selectedPlaylistId = 'all';
    this.loadedOnDeck = { A: null, B: null };

    this._initDemoTracks();
    this._setupUI();
    this.refreshLocalTracks();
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
        this.tracks.push({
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
        });
      }
      this.renderList();
    } catch (_) {
      // Ignore if offline
    }
  }

  /**
   * Ajoute une liste de fichiers importés via sélecteur ou glisser-déposer (y compris .aiff et dossier récursif).
   */
  async addUserFiles(fileList) {
    const files = Array.from(fileList || []);
    const xmlFile = files.find((f) => f.name.toLowerCase().endsWith('.xml') && f.name.toLowerCase().includes('rekordbox'));

    const added = [];
    const folderMap = new Map();
    const filesByName = new Map();

    for (const file of files) {
      if (file.name.startsWith('._')) continue;
      if (!file.type.startsWith('audio/') && !AUDIO_FILE_RE.test(file.name)) {
        continue;
      }
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const relPath = file.webkitRelativePath || '';
      const folderName = relPath.includes('/') ? relPath.split('/').slice(0, -1).join(' / ') : '';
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
      this.tracks.unshift(item);
      added.push(item);
      filesByName.set(file.name.toLowerCase(), item);

      if (folderName) {
        if (!folderMap.has(folderName)) folderMap.set(folderName, []);
        folderMap.get(folderName).push(item.id);
      }
    }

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
    const filterBtns = this.container.querySelectorAll('.lib-filter-btn');
    const fileInput = this.container.querySelector('#library-file-input');
    const folderInput = this.container.querySelector('#library-folder-input');
    const importBtn = this.container.querySelector('#btn-import-files');
    const plSelect = this.container.querySelector('#library-playlist-select');

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.filterText = e.target.value.trim().toLowerCase();
        this.renderList();
      });
    }

    filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filterSource = btn.dataset.filter;
        this._syncFilterButtons();
        this.renderList();
      });
    });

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
          this.onToast(`${added.length} piste(s) audio importée(s)`);
          fileInput.value = '';
        }
      });
    }

    if (folderInput) {
      folderInput.addEventListener('change', async (e) => {
        if (e.target.files?.length) {
          const added = await this.addUserFiles(e.target.files);
          this.filterSource = 'usb_rb';
          this._syncFilterButtons();
          this.renderList();
          this.onToast(`${added.length} piste(s) importée(s) depuis le dossier / clé USB`);
          folderInput.value = '';
        }
      });
    }

    this.tbody = this.container.querySelector('#library-tbody');
    this.renderList();
  }

  _formatTime(sec) {
    if (!sec || !Number.isFinite(sec)) return '--:--';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  renderList() {
    if (!this.tbody) return;

    let allowedIds = null;
    if (this.selectedPlaylistId !== 'all') {
      const pl = this.playlists.find((p) => p.id === this.selectedPlaylistId);
      if (pl) allowedIds = new Set(pl.track_ids);
    }

    const filtered = this.tracks.filter((t) => {
      if (allowedIds && !allowedIds.has(t.id)) return false;
      if (this.filterSource === 'demo' && t.source !== 'demo') return false;
      if (this.filterSource === 'audius' && t.source !== 'audius') return false;
      if (this.filterSource === 'usb_rb' && !['usb', 'rekordbox', 'rekordbox_xml'].includes(t.source)) return false;
      if (this.filterSource === 'soundcloud' && t.source !== 'soundcloud') return false;
      if (this.filterSource === 'local' && !['server', 'upload'].includes(t.source)) return false;
      if (this.filterText) {
        const hay = `${t.title} ${t.artist} ${t.genre} ${t.bpm || ''} ${t.key || ''}`.toLowerCase();
        if (!hay.includes(this.filterText)) return false;
      }
      return true;
    });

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
    for (const track of filtered) {
      const tr = document.createElement('tr');
      tr.draggable = true;
      const isA = this.loadedOnDeck.A === track.id;
      const isB = this.loadedOnDeck.B === track.id;
      if (isA || isB) tr.classList.add('loaded-row');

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

      // Show tiny colored dots for Rekordbox/MixDeck Hot Cues present on this track
      const cueDots = (track.hotCues || [])
        .filter(Boolean)
        .map((c) => `<span class="cue-mini-dot" style="background:${c.color || '#00e5ff'}" title="${this._escape(c.name || 'Hot Cue')}"></span>`)
        .join('');

      const unplayable = track.source === 'rekordbox_xml' && !track.url && !track.file;

      tr.innerHTML = `
        <td class="col-title">
          ${badge}${aiffTag}${previewTag}
          <span class="track-name">${this._escape(track.title)}</span>
          <span class="track-artist">${this._escape(track.artist)}</span>
          ${cueDots ? `<span class="cue-dots-wrap">${cueDots}</span>` : ''}
        </td>
        <td class="col-genre">${this._escape(track.genre || '—')}</td>
        <td class="col-bpm mono">${track.bpm ? Number(track.bpm).toFixed(1) : 'Auto'}</td>
        <td class="col-key mono">${this._escape(track.key || '—')}</td>
        <td class="col-dur mono">${this._formatTime(track.duration)}</td>
        <td class="col-actions">
          ${unplayable
            ? '<span class="missing-file-tag" title="Fichier introuvable au chemin indiqué dans le XML">Fichier absent</span>'
            : `<button class="btn-load-deck deck-a ${isA ? 'is-loaded' : ''}" data-deck="A" title="Charger sur la Platine A">${isA ? '● A' : 'Platine A'}</button>
               <button class="btn-load-deck deck-b ${isB ? 'is-loaded' : ''}" data-deck="B" title="Charger sur la Platine B">${isB ? '● B' : 'Platine B'}</button>`
          }
        </td>
      `;

      tr.querySelectorAll('.btn-load-deck').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.onLoadTrack(track, btn.dataset.deck);
        });
      });

      tr.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('application/x-mixdeck-track', track.id);
      });

      this.tbody.appendChild(tr);
    }
  }

  getTrackById(id) {
    return this.tracks.find((t) => t.id === id);
  }

  _escape(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }
}

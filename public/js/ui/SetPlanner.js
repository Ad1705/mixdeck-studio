/**
 * SetPlanner — Planificateur de Set de Soirée & Courbe d'Énergie.
 * - Estime l'énergie (1..10) de chaque piste (BPM + genre/analyse)
 * - Dessine la courbe d'énergie du set (Warm-up -> Montée -> Peak Time -> Outro)
 * - Vérifie les sauts de BPM et la compatibilité harmonique Camelot entre chaque enchaînement
 * - Optimise l'ordre en 1 clic pour une progression fluide et harmonique
 */

import { CamelotHelper } from '../audio/CamelotHelper.js';

export class SetPlanner {
  constructor(app) {
    this.app = app;
    this.items = []; // { trackId, energy }
    this._initUI();
  }

  _initUI() {
    this.modal = document.getElementById('planner-modal');
    if (!this.modal) return;

    const openBtn = document.getElementById('btn-set-planner');
    const closeBtn = document.getElementById('btn-close-planner');
    const fillBtn = document.getElementById('btn-planner-fill');
    const optBtn = document.getElementById('btn-planner-optimize');
    const loadBtn = document.getElementById('btn-planner-load-ab');
    const clearBtn = document.getElementById('btn-planner-clear');

    this._canvas = document.getElementById('planner-energy-canvas');
    this._listEl = document.getElementById('planner-list');
    this._statsEl = document.getElementById('planner-stats');

    if (openBtn) {
      openBtn.addEventListener('click', () => {
        if (this.items.length === 0) this.fillFromLibrary();
        this.modal.classList.remove('hidden');
        this.render();
      });
    }

    const close = () => this.modal.classList.add('hidden');
    if (closeBtn) closeBtn.addEventListener('click', close);
    this.modal.addEventListener('click', (e) => { if (e.target === this.modal) close(); });

    if (fillBtn) fillBtn.addEventListener('click', () => { this.fillFromLibrary(); this.render(); });
    if (optBtn) optBtn.addEventListener('click', () => { this.optimizeOrder(); this.render(); });
    if (clearBtn) clearBtn.addEventListener('click', () => { this.items = []; this.render(); });
    if (loadBtn) {
      loadBtn.addEventListener('click', async () => {
        if (this.items.length >= 1) {
          const tA = this.app.library.getTrackById(this.items[0].trackId);
          if (tA) await this.app.loadTrackToDeck(tA, 'A');
        }
        if (this.items.length >= 2) {
          const tB = this.app.library.getTrackById(this.items[1].trackId);
          if (tB) await this.app.loadTrackToDeck(tB, 'B');
        }
        close();
        this.app.showToast('Les 2 premières pistes de votre set sont prêtes sur Platines A & B !');
      });
    }
  }

  estimateEnergy(track) {
    if (track.energyScore) return track.energyScore;
    const bpm = Number(track.bpm) || 122;
    const g = String(track.genre || '').toLowerCase();
    let e = Math.round(1 + Math.max(0, Math.min(1, (bpm - 95) / 45)) * 7);
    if (/techno|hard|dnb|drum|rave|electro/.test(g)) e += 2;
    else if (/tech house|house|club/.test(g)) e += 1;
    else if (/deep|chill|lofi|ambient|nu-disco/.test(g)) e -= 1;
    return Math.max(1, Math.min(10, e));
  }

  fillFromLibrary() {
    const visible = this.app.library._getFilteredTracks(false).slice(0, 20);
    this.items = visible.map((t) => ({ trackId: t.id, energy: this.estimateEnergy(t) }));
  }

  /**
   * Trie les pistes pour construire une courbe progressive Warm-up -> Peak Time
   * tout en maximisant les transitions harmoniques (Camelot) et en limitant les écarts de BPM.
   */
  optimizeOrder() {
    if (this.items.length < 3) return;
    const pool = this.items
      .map((it) => ({ ...it, track: this.app.library.getTrackById(it.trackId) }))
      .filter((x) => x.track);
    if (pool.length < 3) return;

    // Start with the lowest-energy warm-up track
    pool.sort((a, b) => a.energy - b.energy || (a.track.bpm || 120) - (b.track.bpm || 120));
    const ordered = [pool.shift()];

    while (pool.length > 0) {
      const prev = ordered[ordered.length - 1];
      const progress = ordered.length / (ordered.length + pool.length);
      // Target curve: warm-up -> peak at 75% -> slight cool-down at end
      const targetEnergy = progress < 0.78 ? 3 + progress * 8 : 9 - (progress - 0.78) * 14;

      let bestIdx = 0;
      let bestCost = 1e9;
      for (let i = 0; i < pool.length; i++) {
        const cand = pool[i];
        const bpmDiff = Math.abs((cand.track.bpm || 122) - (prev.track.bpm || 122));
        const eDiff = Math.abs(cand.energy - targetEnergy);
        const harm = CamelotHelper.isCompatible(prev.track.key, cand.track.key);
        const cost = bpmDiff * 0.45 + eDiff * 1.4 + (harm ? -2.8 : 1.5);
        if (cost < bestCost) {
          bestCost = cost;
          bestIdx = i;
        }
      }
      ordered.push(pool.splice(bestIdx, 1)[0]);
    }

    this.items = ordered.map(({ trackId, energy }) => ({ trackId, energy }));
    this.app.showToast('✨ Set optimisé : courbe d\'énergie progressive + transitions harmoniques Camelot !');
  }

  _escape(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  render() {
    if (!this._listEl || !this._canvas) return;
    const resolved = this.items
      .map((it, idx) => ({ ...it, idx, track: this.app.library.getTrackById(it.trackId) }))
      .filter((x) => x.track);

    this._drawCurve(resolved);

    let totalDur = 0;
    let harmonicLinks = 0;
    let bigBpmJumps = 0;
    for (let i = 0; i < resolved.length; i++) {
      totalDur += resolved[i].track.duration || 180;
      if (i > 0) {
        const prev = resolved[i - 1].track;
        const cur = resolved[i].track;
        if (CamelotHelper.isCompatible(prev.key, cur.key)) harmonicLinks++;
        if (Math.abs((cur.bpm || 120) - (prev.bpm || 120)) > 6) bigBpmJumps++;
      }
    }

    if (this._statsEl) {
      const mins = Math.round(totalDur / 60);
      const links = Math.max(0, resolved.length - 1);
      this._statsEl.textContent = `${resolved.length} pistes · ~${mins} min · ${harmonicLinks}/${links} transitions harmoniques · ${bigBpmJumps} saut(s) BPM > 6`;
    }

    if (resolved.length === 0) {
      this._listEl.innerHTML = '<div class="usb-empty">Cliquez sur "Importer du Bac à Disques" pour planifier votre set.</div>';
      return;
    }

    this._listEl.innerHTML = '';
    resolved.forEach((entry, i) => {
      const t = entry.track;
      const prev = i > 0 ? resolved[i - 1].track : null;
      let linkHtml = '';
      if (prev) {
        const harm = CamelotHelper.isCompatible(prev.key, t.key);
        const dBpm = ((t.bpm || 120) - (prev.bpm || 120)).toFixed(1);
        const sign = Number(dBpm) >= 0 ? '+' : '';
        linkHtml = `
          <span class="planner-link ${harm ? 'ok' : 'warn'}">
            ${harm ? '✓ Camelot' : '⚠ Clé'} · ${sign}${dBpm} BPM
          </span>`;
      }

      const row = document.createElement('div');
      row.className = 'sc-result-row';
      row.innerHTML = `
        <div class="sc-result-info">
          <div class="sc-result-title">
            <span class="mono accent-a">#${i + 1}</span>
            <span>${this._escape(t.title)}</span>
            <span class="track-artist">${this._escape(t.artist)}</span>
            ${linkHtml}
          </div>
          <div class="sc-result-meta mono">
            ${t.bpm ? Number(t.bpm).toFixed(1) : 'Auto'} BPM · ${this._escape(CamelotHelper.formatDisplay(t.key || '—'))} · Énergie ${entry.energy}/10
          </div>
        </div>
        <div class="sc-result-actions">
          <button class="micro-btn pl-up" title="Monter">▲</button>
          <button class="micro-btn pl-dn" title="Descendre">▼</button>
          <button class="micro-btn pl-del" title="Retirer">✕</button>
        </div>
      `;

      row.querySelector('.pl-up').addEventListener('click', () => {
        if (i === 0) return;
        [this.items[i - 1], this.items[i]] = [this.items[i], this.items[i - 1]];
        this.render();
      });
      row.querySelector('.pl-dn').addEventListener('click', () => {
        if (i >= this.items.length - 1) return;
        [this.items[i + 1], this.items[i]] = [this.items[i], this.items[i + 1]];
        this.render();
      });
      row.querySelector('.pl-del').addEventListener('click', () => {
        this.items.splice(i, 1);
        this.render();
      });

      this._listEl.appendChild(row);
    });
  }

  _drawCurve(resolved) {
    const canvas = this._canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(300, canvas.clientWidth || 640);
    const h = 110;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    // Subtle energy grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const y = (h / 4) * g;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(148,163,184,0.55)';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.fillText('PEAK (10)', 6, 13);
    ctx.fillText('WARM-UP (1)', 6, h - 6);

    if (resolved.length === 0) return;

    const padX = 28;
    const padY = 16;
    const spanX = w - padX * 2;
    const spanY = h - padY * 2;

    const pts = resolved.map((r, i) => ({
      x: padX + (resolved.length === 1 ? spanX / 2 : (i / (resolved.length - 1)) * spanX),
      y: padY + (1 - (r.energy - 1) / 9) * spanY,
      energy: r.energy,
    }));

    // Fill area under energy curve
    const grad = ctx.createLinearGradient(0, padY, 0, h);
    grad.addColorStop(0, 'rgba(0, 229, 255, 0.35)');
    grad.addColorStop(1, 'rgba(0, 229, 255, 0.02)');
    ctx.beginPath();
    ctx.moveTo(pts[0].x, h - padY + 4);
    pts.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.lineTo(pts[pts.length - 1].x, h - padY + 4);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Curve stroke
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Nodes
    pts.forEach((p, idx) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = p.energy >= 8 ? '#ff3b5c' : p.energy >= 5 ? '#ffab00' : '#00e676';
      ctx.fill();
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillText(String(idx + 1), p.x - 3, p.y - 7);
    });
  }
}

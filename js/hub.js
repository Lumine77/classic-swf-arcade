import { SERIES_LIST, GAMES_CATALOG } from './catalog.js?v=6';

const state = {
  series: 'all',
  status: 'all',
  query: '',
};

const lineageEl = document.getElementById('boxhead-lineage');
const tabsEl = document.getElementById('series-tabs');
const gridEl = document.getElementById('catalog-grid');
const emptyEl = document.getElementById('empty-state');
const searchInput = document.getElementById('game-search');

function renderLineage() {
  const boxheadGames = GAMES_CATALOG
    .filter((g) => g.series === 'boxhead')
    .sort((a, b) => a.order - b.order);

  lineageEl.innerHTML = boxheadGames
    .map(
      (g) => `
      <a class="lineage-item" href="${g.launchUrl}" id="lineage-${g.id}">
        <div class="lineage-item-top">
          <span class="lineage-ver">${g.zhTitle}</span>
          <span class="lineage-era">${g.engine.includes('Classic') ? '2.5D 经典' : '等距 Nightmare'}</span>
        </div>
        <span class="lineage-orig">${g.origTitle}</span>
      </a>`
    )
    .join('');
}

function renderTabs() {
  tabsEl.innerHTML = SERIES_LIST.map((s) => {
    const active = state.series === s.id ? 'active' : '';
    return `
      <button type="button" class="series-tab ${active}" data-series="${s.id}" role="tab" aria-selected="${state.series === s.id}">
        <span>${s.name}</span>
        <span class="tab-count">${s.count}</span>
      </button>`;
  }).join('');

  tabsEl.querySelectorAll('.series-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.series = btn.dataset.series;
      renderTabs();
      renderGrid();
    });
  });
}

function renderGrid() {
  const q = state.query.trim().toLowerCase();
  const filtered = GAMES_CATALOG.filter((g) => {
    if (state.series !== 'all' && g.series !== state.series) return false;
    if (state.status !== 'all' && g.status !== state.status) return false;
    if (q) {
      const hay = [
        g.zhTitle, g.origTitle, g.subtitle, g.engine, g.swfFile,
        ...(g.modes || []), ...(g.features || []),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    gridEl.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }
  emptyEl.classList.add('hidden');

  gridEl.innerHTML = filtered
    .map((g) => {
      const ready = g.status === 'ready';
      const thumbHtml = g.previewImg
        ? `<img src="${g.previewImg}" alt="${g.zhTitle} (${g.origTitle}) 原版地图预览" />`
        : `<div class="card-thumb-placeholder">
             <span class="placeholder-code">${g.zhTitle}</span>
             <span class="placeholder-swf">${g.swfFile}</span>
           </div>`;

      const featuresHtml = (g.features || []).length
        ? `<ul class="card-features">${g.features.map((f) => `<li>${f}</li>`).join('')}</ul>`
        : '';

      const actionHtml = ready
        ? `<a href="${g.launchUrl}" class="btn btn-primary card-play-btn" id="play-${g.id}">启动 1:1 原生版</a>`
        : `<div class="card-planned-note">排期批次 Batch ${g.batch} · SWF 已收录待反编译移植</div>`;

      return `
        <article class="game-card ${ready ? 'is-ready' : 'is-planned'}" data-game-id="${g.id}">
          <div class="card-thumb">
            ${thumbHtml}
            <span class="status-badge ${ready ? 'ready' : 'planned'}">${ready ? '100% PLAYABLE' : `BATCH ${g.batch}`}</span>
          </div>
          <div class="card-body">
            <div class="card-title-row">
              <h2 class="card-title">${g.zhTitle}</h2>
              <span class="card-players">${g.players}</span>
            </div>
            <div class="card-orig">${g.origTitle}</div>
            <p class="card-sub">${g.subtitle}</p>
            <div class="card-meta">
              <span class="meta-pill">${g.engine}</span>
              <span class="meta-pill">${g.resolution}</span>
              ${(g.modes || []).slice(0, 2).map((m) => `<span class="meta-pill">${m}</span>`).join('')}
            </div>
            ${featuresHtml}
            <div class="card-footer">${actionHtml}</div>
          </div>
        </article>`;
    })
    .join('');
}

document.querySelectorAll('.filter-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.status = btn.dataset.status;
    renderGrid();
  });
});

searchInput.addEventListener('input', () => {
  state.query = searchInput.value;
  renderGrid();
});

renderLineage();
renderTabs();
renderGrid();

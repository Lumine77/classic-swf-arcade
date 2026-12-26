// Menus for Bomber at War 1 (20 WWII missions, 8-slot hangar, 25 medals)
// and Bomber at War 2 (37 missions incl. 9 part-2 & Skirmish, 7 aircraft, rockets & flares).
// All sprites/backgrounds drawn onto <canvas> from eagerly preloaded images (zero late DOM fetches).

function paintCanvasBg(canvas, img, tint = 'rgba(12,16,13,0.42)') {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (img) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  else { ctx.fillStyle = '#18201a'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  if (tint) { ctx.fillStyle = tint; ctx.fillRect(0, 0, canvas.width, canvas.height); }
}

function drawSpriteContain(canvas, atlasImg, fr, pad = 6) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!atlasImg || !fr) return;
  const sc = Math.min((canvas.width - pad * 2) / fr.w, (canvas.height - pad * 2) / fr.h);
  const dw = fr.w * sc;
  const dh = fr.h * sc;
  ctx.drawImage(atlasImg, fr.x, fr.y, fr.w, fr.h, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
}

export function showLoading(overlay, isB2, pct, msg) {
  overlay.innerHTML = `
    <div class="bm-screen bm-loading">
      <div class="bm-logo">${isB2 ? 'BOMBER AT WAR 2' : 'BOMBER AT WAR'}<small>${isB2 ? '轰炸机战争 2 · 现代喷气战机' : '轰炸机战争 · 二战轰炸机'} · LOADING</small></div>
      <div class="bm-progress"><div class="bm-progress-fill" style="width:${Math.round(pct)}%"></div></div>
      <div style="font-size:12px;color:#c9cfbf;">${msg}</div>
    </div>`;
}

export function showTitle(overlay, isB2, uiImgs, stats, cbs) {
  overlay.innerHTML = `
    <canvas width="640" height="480" id="bm-title-bg" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
    <div class="bm-screen bm-title-screen">
      <div>
        <div class="bm-logo" style="text-align:left;font-size:28px;">
          ${isB2 ? 'BOMBER AT WAR 2' : 'BOMBER AT WAR'}
          <small>${isB2 ? 'LEVEL PACK · 37 MISSIONS · 7 AIRCRAFT' : 'WWII CAMPAIGN · 20 MISSIONS · BOBR GAMES'}</small>
        </div>
        <div class="bm-title-col">
          <button type="button" class="bm-btn primary" id="bm-go-map">▶ 任务地图 · MISSION MAP</button>
          <button type="button" class="bm-btn" id="bm-go-hangar">🔧 机库改装 · HANGAR</button>
          <button type="button" class="bm-btn" id="bm-go-medals">🏅 勋章陈列 · MEDALS (${stats.earned}/${stats.totalMedals})</button>
          <button type="button" class="bm-btn green" id="bm-quick-skirmish">⚡ 无尽遭遇战 · SKIRMISH</button>
        </div>
      </div>
      <div class="bm-title-stats">
        <div>军费 MONEY: <b>$${stats.money.toLocaleString()}</b></div>
        <div>积分 SCORE: <b>${stats.score.toLocaleString()}</b></div>
        <div>进度 MISSIONS: <b>${stats.cleared}/${stats.totalLevels}</b></div>
        <div>机库战机 PLANE: <b>${stats.planeName}</b></div>
        <div>剩余出击 LIVES: <b>${stats.lives}/${stats.maxLives}</b></div>
      </div>
    </div>`;
  paintCanvasBg(overlay.querySelector('#bm-title-bg'), uiImgs.menu, 'rgba(10,14,11,0.30)');
  overlay.querySelector('#bm-go-map').onclick = cbs.onMap;
  overlay.querySelector('#bm-go-hangar').onclick = cbs.onHangar;
  overlay.querySelector('#bm-go-medals').onclick = cbs.onMedals;
  overlay.querySelector('#bm-quick-skirmish').onclick = cbs.onSkirmish;
}

export function showMap(overlay, data, save, unlockAll, uiImgs, selectedId, onSelect, onLaunch, onHangar, onBack) {
  const isB2 = data.version === 'b2';
  const levels = data.levels;
  const sel = levels.find((l) => l.id === selectedId) || levels[0];
  const clearedSet = new Set(save.cleared || []);

  const isUnlocked = (lv) => {
    if (unlockAll) return true;
    if (clearedSet.has(lv.id)) return true;
    if (!isB2) {
      return lv.id <= 2 || clearedSet.has(lv.id - 1) || lv.id === 20;
    }
    if (lv.id <= 2 || lv.id === 37 || lv.id === 28) return true;
    if (lv.id >= 29 && lv.id <= 36) return clearedSet.has(Math.max(1, lv.id - 22)) || clearedSet.size >= 2;
    return clearedSet.has(lv.id - 1) || clearedSet.has(lv.id - 2);
  };

  const gridHtml = levels.map((lv) => {
    const done = clearedSet.has(lv.id);
    const open = isUnlocked(lv);
    const isSkir = (!isB2 && lv.id === 20) || (isB2 && lv.id === 28);
    const isBonus = isB2 && lv.id >= 29;
    const cls = ['bm-m-btn', done ? 'done' : '', lv.id === sel.id ? 'active' : '', isSkir ? 'skirmish' : '', isBonus ? 'bonus' : ''].filter(Boolean).join(' ');
    const badge = done ? '✓ ' : isSkir ? '∞ ' : isBonus ? '★ ' : '';
    return `<button type="button" class="${cls}" data-lid="${lv.id}" ${open ? '' : 'disabled'}>${badge}#${lv.label}<br><span style="font-weight:400;font-size:9px;opacity:0.85;">${lv.env}</span></button>`;
  }).join('');

  const targetCount = sel.entities.filter((e) => e.flag >= 100 && e.flag < 500).length;
  const allyCount = sel.entities.filter((e) => e.kind === 'Boeng' || e.kind === 'Wind_energy_A' || e.kind === 'Building_Camp' || e.flag >= 500).length;
  const envLabel = sel.env === 'Water' ? '海洋作战' : sel.env === 'Air' ? '高空拦截' : '陆地基地';

  overlay.innerHTML = `
    <canvas width="640" height="480" id="bm-map-bg" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
    <div class="bm-screen">
      <div class="bm-modal-panel">
        <div class="bm-head">
          <h2>作战地图 · ${isB2 ? '37 MISSIONS (含 9 附加关)' : '20 MISSIONS'}${unlockAll ? ' [全解锁]' : ''}</h2>
          <div style="display:flex;gap:6px;align-items:center;">
            <span class="bm-money-pill">$${save.money.toLocaleString()}</span>
            <button type="button" class="bm-btn sm" id="bm-map-hangar">机库</button>
            <button type="button" class="bm-btn sm" id="bm-map-back">← 主菜单</button>
          </div>
        </div>
        <div class="bm-map-body">
          <div class="bm-mission-grid bm-scrollbar">${gridHtml}</div>
          <div class="bm-briefing">
            <h3>#${sel.label} · ${sel.name}</h3>
            <div class="bm-meta-tags">
              <span class="bm-tag">${envLabel}</span>
              <span class="bm-tag">赏金 $${sel.reward.toLocaleString()}</span>
              <span class="bm-tag">难度 ${'★'.repeat(Math.min(5, Math.max(1, Math.ceil(sel.diff / 1.5))))}</span>
              ${targetCount ? `<span class="bm-tag warn">主目标 ×${targetCount}</span>` : `<span class="bm-tag">全歼敌军</span>`}
              ${allyCount ? `<span class="bm-tag" style="border-color:#5ec2ff;color:#9cdbff;">保护友军 ×${allyCount}</span>` : ''}
            </div>
            <p class="bm-scrollbar">${sel.desc || 'Destroy all hostile forces and return safely.'}</p>
            <button type="button" class="bm-btn primary" id="bm-launch" style="width:100%;">✈ 起飞出击 · LAUNCH</button>
          </div>
        </div>
      </div>
    </div>`;
  paintCanvasBg(overlay.querySelector('#bm-map-bg'), uiImgs.map, 'rgba(12,16,13,0.45)');
  overlay.querySelectorAll('.bm-m-btn').forEach((b) => { b.onclick = () => onSelect(parseInt(b.dataset.lid, 10)); });
  overlay.querySelector('#bm-launch').onclick = () => onLaunch(sel.id);
  overlay.querySelector('#bm-map-hangar').onclick = onHangar;
  overlay.querySelector('#bm-map-back').onclick = onBack;
}

export function getSlotDefs(isB2) {
  if (!isB2) {
    return [
      { key: 'gun', label: '主炮 GUN', type: 'gun', min: 13, max: 18 },
      { key: 'bomb1', label: '弹舱 1 BOMB', type: 'bomb', min: 2, max: 7 },
      { key: 'bomb2', label: '弹舱 2 BOMB', type: 'bomb', min: 2, max: 7 },
      { key: 'bomb3', label: '弹舱 3 BOMB', type: 'bomb', min: 2, max: 7 },
      { key: 'engine', label: '引擎 ENGINE', type: 'engine', min: 8, max: 12 },
      { key: 'autogun1', label: '炮塔 AUTO 1', type: 'auto', min: 19, max: 23 },
      { key: 'autogun2', label: '尾炮 AUTO 2', type: 'auto', min: 19, max: 23 },
      { key: 'armor', label: '装甲 ARMOR', type: 'armor', min: 24, max: 28 },
    ];
  }
  return [
    { key: 'gun', label: '主炮 CANNON', type: 'gun', min: 16, max: 27 },
    { key: 'bomb1', label: '弹舱 1 BOMB', type: 'bomb', min: 2, max: 9 },
    { key: 'bomb2', label: '弹舱 2 BOMB', type: 'bomb', min: 2, max: 9 },
    { key: 'rocket1', label: '火箭 1 RKT', type: 'rocket', min: 28, max: 37 },
    { key: 'rocket2', label: '火箭 2 RKT', type: 'rocket', min: 28, max: 37 },
    { key: 'engine', label: '引擎 JET', type: 'engine', min: 10, max: 15 },
    { key: 'flares', label: '干扰弹 FLARE', type: 'flares', min: 38, max: 42 },
    { key: 'armor', label: '装甲 ARMOR', type: 'armor', min: 43, max: 47 },
  ];
}

export function showHangar(overlay, data, save, unlockAll, uiImgs, atlasImg, activeSlotKey, calcWeight, cbs) {
  const isB2 = data.version === 'b2';
  const slots = getSlotDefs(isB2);
  const slot = slots.find((s) => s.key === activeSlotKey) || slots[0];
  const plane = data.aircraft.find((a) => a.id === save.planeId) || data.aircraft[0];
  const curW = calcWeight(save);
  const ownedPlanes = new Set(save.ownedPlanes || [1]);
  const wPct = Math.min(100, Math.round((curW / Math.max(1, plane.maxWeight)) * 100));

  const slotHtml = slots.map((s) => {
    const id = save.slots[s.key];
    const it = id ? data.items[id] : null;
    return `<button type="button" class="bm-slot-btn ${s.key === slot.key ? 'active' : ''}" data-slot="${s.key}">
      <b>${s.label}</b>
      <span>${it ? it.name : '— 空挂架 Empty —'}</span>
    </button>`;
  }).join('');

  const itemsList = Object.values(data.items).filter((it) => it.id >= slot.min && it.id <= slot.max);
  const shopHtml = itemsList.map((it) => {
    const eq = save.slots[slot.key] === it.id;
    const owned = (save.ownedItems || []).includes(it.id) || unlockAll;
    const statsStr = [
      it.aName && it.aVal ? `${it.aName}:${it.aVal}` : '',
      it.bName && it.bVal ? `${it.bName}:${it.bVal}` : '',
      it.cName && it.cVal ? `${it.cName}:${it.cVal}` : '',
    ].filter(Boolean).join(' · ');
    let btnHtml = '';
    if (eq) btnHtml = `<button type="button" class="bm-btn sm green" disabled>已装备</button>`;
    else if (owned) btnHtml = `<button type="button" class="bm-btn sm primary" data-equip="${it.id}">装备</button>`;
    else {
      const canBuy = save.money >= it.cost;
      btnHtml = `<button type="button" class="bm-btn sm primary" data-buy="${it.id}" ${canBuy ? '' : 'disabled'}>买 $${it.cost.toLocaleString()}</button>`;
    }
    return `<div class="bm-shop-item ${eq ? 'equipped' : ''}">
      <div><b>${it.name}</b><small>${statsStr || '升级挂件'}</small></div>
      <div style="display:flex;gap:4px;">${btnHtml}</div>
    </div>`;
  }).join('');

  const planeControls = isB2 ? `
    <div style="display:flex;gap:5px;align-items:center;justify-content:space-between;">
      <button type="button" class="bm-btn sm" id="bm-pl-prev">◀</button>
      <div style="text-align:center;font-size:11px;">
        <b style="color:#ffe08a;">${plane.id}/7 · ${plane.name}</b>
        <div style="font-size:9.5px;color:#b8c2b0;">${plane.role}</div>
      </div>
      <button type="button" class="bm-btn sm" id="bm-pl-next">▶</button>
    </div>
    ${!ownedPlanes.has(plane.id) && !unlockAll
      ? `<button type="button" class="bm-btn sm primary" id="bm-pl-buy" ${save.money >= plane.cost ? '' : 'disabled'}>购买战机 $${plane.cost.toLocaleString()}</button>`
      : ''}` : '';

  overlay.innerHTML = `
    <canvas width="640" height="480" id="bm-hg-bg" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
    <div class="bm-screen">
      <div class="bm-modal-panel">
        <div class="bm-head">
          <h2>机库改装 · HANGAR (${isB2 ? '7 架战机 + 8 挂架' : '8 槽位升级'})</h2>
          <div style="display:flex;gap:6px;align-items:center;">
            <span class="bm-money-pill">$${save.money.toLocaleString()}</span>
            <button type="button" class="bm-btn sm primary" id="bm-hg-map">作战地图</button>
            <button type="button" class="bm-btn sm" id="bm-hg-back">← 主菜单</button>
          </div>
        </div>
        <div class="bm-hangar-grid">
          <div class="bm-slots-panel">
            <div class="bm-plane-card">
              <canvas width="112" height="58" id="bm-hg-plane"></canvas>
              <div style="flex:1;" class="bm-stat-bars">
                <div class="bm-stat-row"><span>速度</span><div class="bm-bar-bg"><div class="bm-bar-fill" style="width:${Math.min(100, Math.round((plane.maxSpeed / (isB2 ? 2600 : 800)) * 100))}%"></div></div><span>${plane.maxSpeed}</span></div>
                <div class="bm-stat-row"><span>载重</span><div class="bm-bar-bg"><div class="bm-bar-fill ${wPct > 95 ? 'red' : 'amber'}" style="width:${wPct}%"></div></div><span>${curW}/${plane.maxWeight}</span></div>
                <div class="bm-stat-row"><span>装甲</span><div class="bm-bar-bg"><div class="bm-bar-fill" style="width:${Math.min(100, Math.round((plane.armor / 1400) * 100))}%"></div></div><span>${plane.armor}</span></div>
              </div>
            </div>
            ${planeControls}
            <div class="bm-slot-list bm-scrollbar">${slotHtml}</div>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;min-height:0;">
            <div style="font-size:11px;font-weight:800;color:#ffe08a;">当前槽位：${slot.label}（购买后自动装备）</div>
            <div class="bm-shop-list bm-scrollbar">${shopHtml}</div>
          </div>
        </div>
      </div>
    </div>`;
  paintCanvasBg(overlay.querySelector('#bm-hg-bg'), uiImgs.hangar, 'rgba(12,16,13,0.48)');
  drawSpriteContain(overlay.querySelector('#bm-hg-plane'), atlasImg, data.atlas.frames[plane.sprite]);

  overlay.querySelectorAll('.bm-slot-btn').forEach((b) => { b.onclick = () => cbs.onSlot(b.dataset.slot); });
  overlay.querySelectorAll('[data-buy]').forEach((b) => { b.onclick = () => cbs.onBuy(slot.key, parseInt(b.dataset.buy, 10)); });
  overlay.querySelectorAll('[data-equip]').forEach((b) => { b.onclick = () => cbs.onEquip(slot.key, parseInt(b.dataset.equip, 10)); });
  overlay.querySelector('#bm-hg-map').onclick = cbs.onMap;
  overlay.querySelector('#bm-hg-back').onclick = cbs.onBack;
  const pp = overlay.querySelector('#bm-pl-prev');
  const pn = overlay.querySelector('#bm-pl-next');
  const pb = overlay.querySelector('#bm-pl-buy');
  if (pp) pp.onclick = () => cbs.onCyclePlane(-1);
  if (pn) pn.onclick = () => cbs.onCyclePlane(1);
  if (pb) pb.onclick = () => cbs.onBuyPlane(plane.id);
}

export function showMedals(overlay, data, save, uiImgs, onBack) {
  const earned = new Set(save.medals || []);
  const cards = data.medals.map((m) => `
    <div class="bm-medal-card ${earned.has(m.id) ? 'earned' : ''}">
      <b>${earned.has(m.id) ? '🏅 ' : '○ '}${m.title}</b>
      <div style="color:#d2d6c8;font-size:9.5px;">${m.desc || `Target: ${m.target}`}</div>
      <div style="color:#85ed96;font-size:9.5px;margin-top:2px;">+$${m.bonus.toLocaleString()}</div>
    </div>`).join('');
  overlay.innerHTML = `
    <canvas width="640" height="480" id="bm-md-bg" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
    <div class="bm-screen">
      <div class="bm-modal-panel">
        <div class="bm-head">
          <h2>勋章陈列室 · MEDALS (${earned.size}/${data.medals.length})</h2>
          <button type="button" class="bm-btn sm" id="bm-md-back">← 主菜单</button>
        </div>
        <div class="bm-medal-grid bm-scrollbar">${cards}</div>
      </div>
    </div>`;
  paintCanvasBg(overlay.querySelector('#bm-md-bg'), uiImgs.menu, 'rgba(10,14,11,0.68)');
  overlay.querySelector('#bm-md-back').onclick = onBack;
}

export function showPause(overlay, onResume, onRestart, onQuit) {
  overlay.innerHTML = `
    <div class="bm-screen" style="background:rgba(10,14,11,0.65);">
      <div class="bm-dialog">
        <h2>⏸ PAUSED</h2>
        <div class="bm-dialog-row">
          <button type="button" class="bm-btn primary" id="bm-p-res">继续飞行</button>
          <button type="button" class="bm-btn" id="bm-p-rst">重玩本关</button>
          <button type="button" class="bm-btn danger" id="bm-p-quit">撤回地图</button>
        </div>
      </div>
    </div>`;
  overlay.querySelector('#bm-p-res').onclick = onResume;
  overlay.querySelector('#bm-p-rst').onclick = onRestart;
  overlay.querySelector('#bm-p-quit').onclick = onQuit;
}

export function showResult(overlay, win, title, summary, hasNext, cbs) {
  overlay.innerHTML = `
    <div class="bm-screen" style="background:rgba(10,14,11,0.72);">
      <div class="bm-dialog">
        <h2 style="color:${win ? '#86ef96' : '#f07163'};">${title}</h2>
        <div style="font-size:12.5px;line-height:1.65;color:#ece8db;">${summary}</div>
        <div class="bm-dialog-row">
          ${win && hasNext ? `<button type="button" class="bm-btn primary" id="bm-r-next">下一关 →</button>` : ''}
          <button type="button" class="bm-btn ${win ? '' : 'primary'}" id="bm-r-retry">再战一次</button>
          <button type="button" class="bm-btn" id="bm-r-hangar">前往机库</button>
          <button type="button" class="bm-btn" id="bm-r-map">作战地图</button>
        </div>
      </div>
    </div>`;
  const nx = overlay.querySelector('#bm-r-next');
  if (nx) nx.onclick = cbs.onNext;
  overlay.querySelector('#bm-r-retry').onclick = cbs.onRetry;
  overlay.querySelector('#bm-r-hangar').onclick = cbs.onHangar;
  overlay.querySelector('#bm-r-map').onclick = cbs.onMap;
}

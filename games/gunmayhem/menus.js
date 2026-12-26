/**
 * Gun Mayhem 1 / 2 / Redux UI overlays:
 * Main Menu (over authentic live demo arena), Campaign (with 2P Co-op & Redux Tutorial),
 * Custom Game (with Mirror Map & 13 金坷垃 weapon toggles), Challenges (GM2),
 * Weapon Library & Test Range, 4P Controls, Pause, and Match Results.
 */
import {
  DEFAULT_KEYS_GM1,
  DEFAULT_KEYS_GM2,
  DEFAULT_KEYS_GMR,
  PLAYER_COLORS,
  SHIRT_COLORS,
} from './entities.js';
import { getStarterWeapons } from './weapons.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function keyLabel(code) {
  if (!code) return '—';
  return code
    .replace(/^Arrow/, '')
    .replace(/^Key/, '')
    .replace(/^Digit/, '')
    .replace(/^Numpad/, 'NP ')
    .replace('BracketLeft', '[')
    .replace('BracketRight', ']')
    .replace('Backslash', '\\')
    .replace('Divide', '/')
    .replace('Multiply', '*')
    .replace('Subtract', '-')
    .replace('Decimal', '.');
}

export function createMenuUI(overlay, app) {
  let listeningBtn = null;
  const isReduxInit = app.version === 'redux';
  const defaultCrateIds = isReduxInit ? [20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32] : [];
  let coopEnabled = false;

  let customState = {
    mapId: isReduxInit ? 9 : app.version === '2' ? 5 : 12,
    mode: 1,
    lives: 5,
    pointsToWin: 5,
    crates: true,
    powerups: !isReduxInit,
    mirrorMap: false,
    enabledCrateGuns: new Set(defaultCrateIds),
    slots: [
      { active: 'human', name: 'P1', team: 1, color: PLAYER_COLORS[0], shirt: SHIRT_COLORS[0], hat: 2, gunId: 1, perk: isReduxInit ? 1 : 0, aiLevel: 'moderate' },
      { active: 'ai', name: 'Bot 2', team: 2, color: PLAYER_COLORS[1], shirt: SHIRT_COLORS[1], hat: 4, gunId: 2, perk: isReduxInit ? 1 : 0, aiLevel: 'moderate' },
      { active: 'off', name: 'Bot 3', team: 3, color: PLAYER_COLORS[2], shirt: SHIRT_COLORS[2], hat: 5, gunId: 3, perk: isReduxInit ? 1 : 0, aiLevel: 'easy' },
      { active: 'off', name: 'Bot 4', team: 4, color: PLAYER_COLORS[3], shirt: SHIRT_COLORS[3], hat: 3, gunId: 4, perk: isReduxInit ? 1 : 0, aiLevel: 'hard' },
    ],
  };

  function clear() {
    overlay.innerHTML = '';
    if (listeningBtn) {
      window.removeEventListener('keydown', listeningBtn.handler, true);
      listeningBtn = null;
    }
  }

  function showLoading(pct, text) {
    overlay.innerHTML = `
      <div class="gm-loading">
        <div class="gm-loading-title">${esc(app.data?.title || 'GUN MAYHEM')}</div>
        <div class="gm-load-bar"><div class="gm-load-fill" style="width:${Math.round(pct)}%"></div></div>
        <div class="gm-load-status">${esc(text)}</div>
      </div>
    `;
  }

  function showMainMenu() {
    clear();
    const d = app.data;
    const isRedux = d.version === 'redux';
    const isGM2 = d.version === '2';
    const badge = isRedux ? '混乱枪战之生死决斗 v1.01' : isGM2 ? 'MORE MAYHEM · 22 MAPS · 86 GUNS' : 'UPDATE 1 · 13 MAPS · 65 GUNS';
    const titleHtml = isRedux
      ? `GUN MAYHEM <span>REDUX</span>`
      : isGM2
        ? `GUN MAYHEM <span>2</span>`
        : `GUN <span>MAYHEM</span>`;
    const wepLabel = isRedux ? '军械图鉴 / 试枪' : isGM2 ? 'WEAPON LIBRARY' : 'GUN LIBRARY';
    const keysHint = isRedux
      ? 'P1: ←↑↓→ + Z(攻) / X(特技) / \\(丢) · P2: WASD + T/Y/U'
      : isGM2
        ? 'P1: ←↑↓→ + Z/X (或 [/]) · P2: WASD + T/Y'
        : 'P1: ←↑↓→ + [/] (或 Z/X) · P2: WASD + T/Y';

    overlay.innerHTML = `
      <div class="gm-menu-wrap">
        <div class="gm-hero">
          <div class="gm-badge">${esc(badge)}</div>
          <div class="gm-logo">${titleHtml}</div>
          <div class="gm-sub">${esc(d.zhTitle)} · ${d.maps.length} 张原版地图 · ${d.weapons.length} 把枪械 · ${d.campaigns.length} 关战役</div>
        </div>
        <nav class="gm-menu-btns">
          <button class="gm-btn primary" id="gm-btn-campaign">CAMPAIGN <small>${isRedux ? '单人战役 / 教程' : `战役模式 (${d.campaigns.length})`}</small></button>
          <button class="gm-btn" id="gm-btn-custom">CUSTOM GAME <small>${isRedux ? '多人/镜像/夺旗' : '自定义乱斗 (1P–4P)'}</small></button>
          ${isGM2 ? `<button class="gm-btn" id="gm-btn-challenges">CHALLENGES <small>靶标竞速 (${d.challenges.length})</small></button>` : ''}
          <button class="gm-btn" id="gm-btn-weapons">${esc(wepLabel)} <small>试枪靶场 (${d.weapons.length})</small></button>
          <button class="gm-btn" id="gm-btn-controls">CONTROLS <small>4P 键位设置</small></button>
        </nav>
        <div class="gm-menu-footer">
          <span>${esc(keysHint)}</span>
          <span>Live Arena Demo · 35 FPS Native HTML5</span>
        </div>
      </div>
    `;

    overlay.querySelector('#gm-btn-campaign').onclick = () => showCampaign();
    overlay.querySelector('#gm-btn-custom').onclick = () => showCustomGame();
    overlay.querySelector('#gm-btn-challenges')?.addEventListener('click', () => showChallenges());
    overlay.querySelector('#gm-btn-weapons').onclick = () => showWeaponLibrary('all');
    overlay.querySelector('#gm-btn-controls').onclick = () => showControls();
  }

  function showCampaign() {
    clear();
    const d = app.data;
    const isRedux = d.version === 'redux';
    const isGM2 = d.version === '2';
    const cleared = app.progress.cleared || [];
    const cards = d.campaigns.map((c) => {
      const m = d.maps.find((x) => x.id === c.map) || d.maps[0];
      const isDone = cleared.includes(c.id);
      const modeObj = d.modes.find((x) => x.id === c.mode);
      const coopBlocked = isGM2 && (c.id === 1 || c.id === 16);
      return `
        <div class="gm-stage-card ${isDone ? 'cleared' : ''}" data-cid="${c.id}">
          <img class="gm-stage-thumb" src="${esc(m.img)}" alt="${esc(c.title)}" />
          <div class="gm-stage-meta">
            <div class="gm-stage-title">${isDone ? '✓ ' : ''}${esc(c.title)}</div>
            <div class="gm-stage-sub">${esc(m.name.split(' (')[0])} · ${esc(modeObj?.name || '')} · ♥ ${c.lives >= 90 ? '∞' : c.lives}${coopBlocked ? ' (仅单人)' : ''}</div>
          </div>
        </div>
      `;
    }).join('');

    overlay.innerHTML = `
      <div class="gm-modal-backdrop">
        <div class="gm-panel">
          <div class="gm-panel-hd">
            <h2>CAMPAIGN — ${esc(d.zhTitle)} (${cleared.length}/${d.campaigns.length})</h2>
            <button class="gm-close" id="gm-back">← 返回主菜单</button>
          </div>
          <div class="gm-panel-body">
            <div class="gm-grid">${cards}</div>
          </div>
          <div class="gm-panel-ft">
            ${isRedux
              ? `<button class="gm-action-btn secondary" id="gm-btn-tutorial">新手教程 (TUTORIAL)</button>
                 <span style="font-size:11.5px;color:var(--gm-muted)">提示：按 Z 普攻，X 触发武器专属特殊技能</span>`
              : `<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
                   <input type="checkbox" id="gm-coop-toggle" ${coopEnabled ? 'checked' : ''} /> 2P 双人合作战役 (CO-OP · P2: WASD + T/Y)
                 </label>
                 <span style="font-size:11.5px;color:var(--gm-muted)">${isGM2 ? 'Stage 1 与 16 仅限单人' : '与 P2 组队迎战 AI'}</span>`}
          </div>
        </div>
      </div>
    `;
    overlay.querySelector('#gm-back').onclick = () => showMainMenu();
    const coopCb = overlay.querySelector('#gm-coop-toggle');
    if (coopCb) coopCb.onchange = () => (coopEnabled = coopCb.checked);
    const tutBtn = overlay.querySelector('#gm-btn-tutorial');
    if (tutBtn) {
      tutBtn.onclick = () => app.startCampaign({
        id: 0, title: '新手教程 (TUTORIAL)', map: 10, mode: 1, lives: 99, crates: true,
        enemies: [{ name: 'Training Bot', gun: 1, color: '#9ca3af', hat: 1, perk: 1, ai: 'easy' }],
      });
    }
    overlay.querySelectorAll('.gm-stage-card').forEach((el) => {
      el.onclick = () => {
        const cid = Number(el.dataset.cid);
        const c = d.campaigns.find((x) => x.id === cid);
        if (c) app.startCampaign(c, { coopPartner: !isRedux && coopEnabled && !(isGM2 && (c.id === 1 || c.id === 16)) });
      };
    });
  }

  function showChallenges() {
    clear();
    const d = app.data;
    const best = app.progress.challenges || {};
    const cards = d.challenges.map((ch) => {
      const m = d.maps.find((x) => x.id === ch.map) || d.maps[0];
      const bt = best[ch.id];
      const btStr = bt != null ? `最佳: ${bt.toFixed(1)}s` : '未挑战';
      return `
        <div class="gm-stage-card" data-chid="${ch.id}">
          <img class="gm-stage-thumb" src="${esc(m.img)}" alt="${esc(ch.title)}" />
          <div class="gm-stage-meta">
            <div class="gm-stage-title">${esc(ch.title)}</div>
            <div class="gm-stage-sub">${esc(m.name)} · ${btStr}</div>
            <div class="gm-medal-row">
              <span class="gm-medal-b">铜 ${ch.bronze}s</span>
              <span class="gm-medal-s">银 ${ch.silver}s</span>
              <span class="gm-medal-g">金 ${ch.gold}s</span>
            </div>
          </div>
        </div>
      `;
    }).join('');
    overlay.innerHTML = `
      <div class="gm-modal-backdrop">
        <div class="gm-panel">
          <div class="gm-panel-hd">
            <h2>CHALLENGES — 靶标竞速 (7)</h2>
            <button class="gm-close" id="gm-back">← 返回主菜单</button>
          </div>
          <div class="gm-panel-body">
            <div class="gm-grid">${cards}</div>
          </div>
        </div>
      </div>
    `;
    overlay.querySelector('#gm-back').onclick = () => showMainMenu();
    overlay.querySelectorAll('.gm-stage-card').forEach((el) => {
      el.onclick = () => {
        const ch = d.challenges.find((x) => x.id === Number(el.dataset.chid));
        if (ch) app.startChallenge(ch);
      };
    });
  }

  function showCustomGame() {
    clear();
    const d = app.data;
    const isRedux = d.version === 'redux';
    const starters = getStarterWeapons(d);
    const curMap = d.maps.find((m) => m.id === customState.mapId) || d.maps[0];
    const slotRows = customState.slots.map((s, idx) => `
      <div class="gm-slot" data-idx="${idx}">
        <div class="gm-slot-tag" style="background:${s.shirt}">P${idx + 1}</div>
        <select class="gm-ctrl-select" data-f="active">
          <option value="human" ${s.active === 'human' ? 'selected' : ''}>Human</option>
          <option value="ai" ${s.active === 'ai' ? 'selected' : ''}>AI (${s.aiLevel})</option>
          <option value="off" ${s.active === 'off' ? 'selected' : ''}>Off</option>
        </select>
        <select class="gm-ctrl-select" data-f="gunId">
          ${starters.map((w) => `<option value="${w.id}" ${s.gunId === w.id ? 'selected' : ''}>${esc(w.name.slice(0, 14))}</option>`).join('')}
        </select>
        <select class="gm-ctrl-select" data-f="perk">
          ${d.perks.map((pk) => `<option value="${pk.id}" ${s.perk === pk.id ? 'selected' : ''}>${esc(pk.name)}</option>`).join('')}
        </select>
      </div>
    `).join('');

    const crateWepToggles = isRedux ? `
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--gm-border)">
        <div style="font-size:11px;color:var(--gm-amber);margin-bottom:5px;font-weight:700">金坷垃武器开关 (13)</div>
        <div style="display:flex;flex-wrap:wrap;gap:5px">
          ${d.weapons.filter((w) => w.id >= 20).map((w) => `
            <label style="display:inline-flex;align-items:center;gap:4px;font-size:10.5px;background:rgba(255,255,255,0.06);padding:2px 6px;border-radius:3px;cursor:pointer">
              <input type="checkbox" class="gm-crate-wep" value="${w.id}" ${customState.enabledCrateGuns.has(w.id) ? 'checked' : ''} /> ${esc(w.name.replace('COMBAT ', '').replace('THROWING ', '').slice(0, 10))}
            </label>
          `).join('')}
        </div>
      </div>
    ` : '';

    overlay.innerHTML = `
      <div class="gm-modal-backdrop">
        <div class="gm-panel">
          <div class="gm-panel-hd">
            <h2>CUSTOM GAME — 自定义对战</h2>
            <button class="gm-close" id="gm-back">← 返回</button>
          </div>
          <div class="gm-panel-body">
            <div class="gm-custom-cols">
              <div class="gm-slot-list">
                ${slotRows}
                <div class="gm-opt-group" style="margin-top:6px">
                  <div class="gm-opt-row">
                    <label>游戏模式</label>
                    <select class="gm-ctrl-select" id="gm-mode" style="max-width:215px">
                      ${d.modes.map((m) => `<option value="${m.id}" ${customState.mode === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="gm-opt-row">
                    <label>生命数 / 夺旗目标</label>
                    <select class="gm-ctrl-select" id="gm-lives" style="max-width:120px">
                      ${[3, 5, 7, 10, 15].map((lv) => `<option value="${lv}" ${customState.lives === lv ? 'selected' : ''}>${lv}</option>`).join('')}
                    </select>
                  </div>
                  <div class="gm-check-row" style="flex-wrap:wrap">
                    <label><input type="checkbox" id="gm-crates" ${customState.crates ? 'checked' : ''} /> ${isRedux ? '金坷垃补给包' : '武器空投箱'}</label>
                    ${!isRedux ? `<label><input type="checkbox" id="gm-powerups" ${customState.powerups ? 'checked' : ''} /> 道具球</label>` : ''}
                    ${isRedux ? `<label><input type="checkbox" id="gm-mirror" ${customState.mirrorMap ? 'checked' : ''} /> 镜像地图 (Mirror)</label>` : ''}
                  </div>
                </div>
                ${crateWepToggles}
              </div>
              <div class="gm-opt-group">
                <img class="gm-map-preview" id="gm-map-img" src="${esc(curMap.img)}" alt="${esc(curMap.name)}" style="${customState.mirrorMap ? 'transform:scaleX(-1)' : ''}" />
                <div class="gm-opt-row">
                  <label>选择地图 (${d.maps.length})</label>
                  <select class="gm-ctrl-select" id="gm-map" style="max-width:210px">
                    ${d.maps.map((m) => `<option value="${m.id}" ${customState.mapId === m.id ? 'selected' : ''}>#${m.id} · ${esc(m.name)}</option>`).join('')}
                  </select>
                </div>
                <div style="font-size:11px;color:var(--gm-muted)">提示：P1 使用方向键 + ${isRedux ? 'Z(普攻) / X(特技) / \\(丢)' : d.version === '2' ? 'Z/X (或 [/])' : '[/] (或 Z/X)'}；P2 使用 WASD + ${isRedux ? 'T/Y/U' : 'T/Y'}。</div>
              </div>
            </div>
          </div>
          <div class="gm-panel-ft">
            <span style="font-size:11.5px;color:var(--gm-muted)">至少需开启 2 名参战角色</span>
            <button class="gm-action-btn" id="gm-start-custom">开始战斗 →</button>
          </div>
        </div>
      </div>
    `;

    overlay.querySelector('#gm-back').onclick = () => showMainMenu();
    overlay.querySelectorAll('.gm-slot').forEach((row) => {
      const idx = Number(row.dataset.idx);
      row.querySelectorAll('select').forEach((sel) => {
        sel.onchange = () => {
          const f = sel.dataset.f;
          customState.slots[idx][f] = f === 'active' ? sel.value : Number(sel.value);
        };
      });
    });
    const mapSel = overlay.querySelector('#gm-map');
    const mapImg = overlay.querySelector('#gm-map-img');
    mapSel.onchange = () => {
      customState.mapId = Number(mapSel.value);
      const mm = d.maps.find((m) => m.id === customState.mapId);
      if (mm) mapImg.src = mm.img;
    };
    const mirrorCb = overlay.querySelector('#gm-mirror');
    if (mirrorCb) {
      mirrorCb.onchange = () => {
        customState.mirrorMap = mirrorCb.checked;
        mapImg.style.transform = customState.mirrorMap ? 'scaleX(-1)' : '';
      };
    }
    overlay.querySelectorAll('.gm-crate-wep').forEach((cb) => {
      cb.onchange = () => {
        const id = Number(cb.value);
        if (cb.checked) customState.enabledCrateGuns.add(id);
        else customState.enabledCrateGuns.delete(id);
      };
    });
    overlay.querySelector('#gm-mode').onchange = (e) => (customState.mode = Number(e.target.value));
    overlay.querySelector('#gm-lives').onchange = (e) => {
      customState.lives = Number(e.target.value);
      customState.pointsToWin = Number(e.target.value);
    };
    overlay.querySelector('#gm-crates').onchange = (e) => (customState.crates = e.target.checked);
    const pu = overlay.querySelector('#gm-powerups');
    if (pu) pu.onchange = (e) => (customState.powerups = e.target.checked);

    overlay.querySelector('#gm-start-custom').onclick = () => {
      const activeSlots = customState.slots
        .map((s, i) => ({ ...s, id: i + 1, isAI: s.active === 'ai' }))
        .filter((s) => s.active !== 'off');
      if (activeSlots.length < 2) {
        activeSlots.push({ ...customState.slots[1], id: 2, active: 'ai', isAI: true });
      }
      if ((customState.mode === 3 && !isRedux) || (customState.mode === 2 && isRedux)) {
        activeSlots.forEach((s, i) => (s.team = i % 2 === 0 ? 1 : 2));
      }
      app.startCustomGame({
        mapId: customState.mapId,
        mode: customState.mode,
        lives: customState.lives,
        pointsToWin: customState.pointsToWin,
        crates: customState.crates,
        powerups: customState.powerups,
        mirrorMap: customState.mirrorMap,
        enabledCrateGuns: isRedux ? [...customState.enabledCrateGuns] : null,
        slots: activeSlots.map((s) => ({ ...s, lives: customState.lives })),
      });
    };
  }

  function showWeaponLibrary(cat) {
    clear();
    const d = app.data;
    const cats = ['all', ...new Set(d.weapons.map((w) => w.category))];
    const list = cat === 'all' ? d.weapons : d.weapons.filter((w) => w.category === cat);
    overlay.innerHTML = `
      <div class="gm-modal-backdrop">
        <div class="gm-panel">
          <div class="gm-panel-hd">
            <h2>${d.version === '1' ? 'GUN LIBRARY' : 'WEAPON LIBRARY'} — 军械库 (${d.weapons.length})</h2>
            <button class="gm-close" id="gm-back">← 返回主菜单</button>
          </div>
          <div class="gm-panel-body">
            <div class="gm-wep-cats">
              ${cats.map((c) => `<button class="gm-chip ${c === cat ? 'active' : ''}" data-cat="${c}">${c.toUpperCase()}</button>`).join('')}
            </div>
            <div class="gm-wep-grid">
              ${list.map((w) => `
                <div class="gm-wep-card" data-wid="${w.id}">
                  <div class="gm-wep-name">${esc(w.name)}</div>
                  <div class="gm-wep-stats">
                    <span>PWR ${w.firepower}</span><span>ROF ${w.rof}</span>
                    <span>AMMO ${w.bullets >= 900 ? '∞' : w.bullets}</span><span>WT ${w.weight}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="gm-panel-ft">
            <span style="font-size:11.5px;color:var(--gm-muted)">点击任意武器直接进入试枪靶场</span>
            <button class="gm-action-btn secondary" id="gm-close-ft">关闭</button>
          </div>
        </div>
      </div>
    `;
    overlay.querySelector('#gm-back').onclick = () => showMainMenu();
    overlay.querySelector('#gm-close-ft').onclick = () => showMainMenu();
    overlay.querySelectorAll('.gm-chip').forEach((el) => {
      el.onclick = () => showWeaponLibrary(el.dataset.cat);
    });
    overlay.querySelectorAll('.gm-wep-card').forEach((el) => {
      el.onclick = () => app.startTestRange(Number(el.dataset.wid));
    });
  }

  function showControls() {
    clear();
    const isRedux = app.data.version === 'redux';
    const actions = [
      ['up', '跳跃 (Up)'],
      ['left', '向左 (Left)'],
      ['down', '穿台/开箱 (Down)'],
      ['right', '向右 (Right)'],
      ['shoot', isRedux ? '普通攻击 (Z)' : '射击 (Shoot)'],
      ['nade', isRedux ? '特殊技能 (X)' : '手雷 (Grenade)'],
    ];
    if (isRedux) actions.push(['drop', '丢弃武器 (Drop)']);

    overlay.innerHTML = `
      <div class="gm-modal-backdrop">
        <div class="gm-panel">
          <div class="gm-panel-hd">
            <h2>CONTROLS — 4P 按键映射</h2>
            <button class="gm-close" id="gm-back">← 返回主菜单</button>
          </div>
          <div class="gm-panel-body">
            <div class="gm-keys-grid">
              ${app.keyBindings.map((kb, idx) => `
                <div class="gm-key-box">
                  <h4>PLAYER ${idx + 1}</h4>
                  ${actions.map(([k, lbl]) => `
                    <div class="gm-key-row">
                      <span>${lbl}</span>
                      <button class="gm-key-btn" data-p="${idx}" data-k="${k}">${esc(keyLabel(kb[k]))}</button>
                    </div>
                  `).join('')}
                </div>
              `).join('')}
            </div>
          </div>
          <div class="gm-panel-ft">
            <button class="gm-action-btn secondary" id="gm-reset-keys">恢复默认键位</button>
            <button class="gm-action-btn" id="gm-done-keys">保存并返回</button>
          </div>
        </div>
      </div>
    `;
    overlay.querySelector('#gm-back').onclick = () => showMainMenu();
    overlay.querySelector('#gm-done-keys').onclick = () => {
      app.saveKeys();
      showMainMenu();
    };
    overlay.querySelector('#gm-reset-keys').onclick = () => {
      app.keyBindings = structuredClone(isRedux ? DEFAULT_KEYS_GMR : app.version === '2' ? DEFAULT_KEYS_GM2 : DEFAULT_KEYS_GM1);
      app.saveKeys();
      showControls();
    };
    overlay.querySelectorAll('.gm-key-btn').forEach((btn) => {
      btn.onclick = () => {
        if (listeningBtn) {
          listeningBtn.btn.classList.remove('listening');
          window.removeEventListener('keydown', listeningBtn.handler, true);
        }
        btn.classList.add('listening');
        btn.textContent = '按下按键...';
        const handler = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const pIdx = Number(btn.dataset.p);
          const keyName = btn.dataset.k;
          app.keyBindings[pIdx][keyName] = ev.code;
          btn.textContent = keyLabel(ev.code);
          btn.classList.remove('listening');
          window.removeEventListener('keydown', handler, true);
          listeningBtn = null;
        };
        listeningBtn = { btn, handler };
        window.addEventListener('keydown', handler, true);
      };
    });
  }

  function showInGameHUD(world) {
    clear();
    const label = world.isTestRange
      ? `试枪靶场 · ${world.players[0]?.weapon?.name || ''}`
      : world.isChallenge
        ? `${world.challenge.title} · 剩余靶标`
        : world.campaign
          ? `${world.campaign.title} · ${world.map.name}`
          : `${world.data.modes.find((m) => m.id === world.mode)?.name || 'BATTLE'} · ${world.map.name}${world.mirrorMap ? ' [镜像]' : ''}`;
    overlay.innerHTML = `
      <div class="gm-top-hud">
        <div class="gm-hud-pill" id="gm-hud-status">${esc(label)}</div>
        <button class="gm-hud-btn" id="gm-pause-btn">⏸ 暂停 / 菜单</button>
      </div>
    `;
    overlay.querySelector('#gm-pause-btn').onclick = () => app.togglePause();
  }

  function updateInGameHUD(world) {
    const el = overlay.querySelector('#gm-hud-status');
    if (!el) return;
    if (world.isChallenge) {
      const left = world.targets.filter((t) => !t.dead).length;
      const secs = (world.elapsedFrames / 35).toFixed(1);
      el.textContent = `${world.challenge.title} · 靶标 ${world.targets.length - left}/${world.targets.length} · ${secs}s`;
    } else if (world.mode === 5 && !world.isRedux) {
      el.textContent = `WAVE ${world.zombieWave} · REMAINING: ${world.zombieRemaining}`;
    }
  }

  function showPause() {
    if (overlay.querySelector('#gm-pause-modal')) return;
    const div = document.createElement('div');
    div.className = 'gm-modal-backdrop';
    div.id = 'gm-pause-modal';
    div.innerHTML = `
      <div class="gm-result-card">
        <h2>GAME PAUSED</h2>
        <div class="gm-result-actions" style="margin-top:16px">
          <button class="gm-action-btn" id="gm-resume">继续战斗</button>
          <button class="gm-action-btn secondary" id="gm-restart">重新开始</button>
          <button class="gm-action-btn secondary" id="gm-quit">返回主菜单</button>
        </div>
      </div>
    `;
    overlay.appendChild(div);
    div.querySelector('#gm-resume').onclick = () => app.togglePause();
    div.querySelector('#gm-restart').onclick = () => app.restartMatch();
    div.querySelector('#gm-quit').onclick = () => app.returnToMenu();
  }

  function hidePause() {
    overlay.querySelector('#gm-pause-modal')?.remove();
  }

  function showResults(world) {
    clear();
    let heading = world.winner ? `${world.winner.name} WINS!` : 'MATCH OVER';
    let sub = '';
    if (world.isChallenge && world.challenge) {
      const secs = world.elapsedFrames / 35;
      const medal = secs <= world.challenge.gold ? 'GOLD 🥇' : secs <= world.challenge.silver ? 'SILVER 🥈' : secs <= world.challenge.bronze ? 'BRONZE 🥉' : 'COMPLETED';
      heading = `CHALLENGE CLEAR — ${medal}`;
      sub = `用时 ${secs.toFixed(2)}s (铜 ${world.challenge.bronze}s / 银 ${world.challenge.silver}s / 金 ${world.challenge.gold}s)`;
    } else if (world.campaign && world.winner && !world.winner.isAI) {
      heading = `STAGE CLEAR!`;
      sub = `${world.campaign.title} 胜利解锁`;
    } else if (world.winTeam != null) {
      heading = `TEAM ${world.winTeam} WINS!`;
    }

    const rows = world.players.filter((p) => !p.isZombie).map((p) => `
      <tr>
        <td style="color:${p.shirt};font-weight:700">${esc(p.name)}</td>
        <td>${p.kills}</td>
        <td>${p.deaths}</td>
        <td>${p.shotsFired}</td>
        <td>${world.isDomination ? p.flagsCaptured : p.lives}</td>
      </tr>
    `).join('');

    overlay.innerHTML = `
      <div class="gm-modal-backdrop">
        <div class="gm-result-card">
          <h2>${esc(heading)}</h2>
          ${sub ? `<p style="font-size:12.5px;color:var(--gm-muted);margin-bottom:8px">${esc(sub)}</p>` : ''}
          <table class="gm-result-table">
            <thead><tr><th>PLAYER</th><th>KO</th><th>FALLS</th><th>SHOTS</th><th>${world.isDomination ? 'FLAGS' : 'LIVES'}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="gm-result-actions">
            <button class="gm-action-btn" id="gm-res-retry">再来一局</button>
            <button class="gm-action-btn secondary" id="gm-res-menu">返回主菜单</button>
          </div>
        </div>
      </div>
    `;
    overlay.querySelector('#gm-res-retry').onclick = () => app.restartMatch();
    overlay.querySelector('#gm-res-menu').onclick = () => app.returnToMenu();
  }

  return {
    showLoading,
    showMainMenu,
    showCampaign,
    showChallenges,
    showCustomGame,
    showWeaponLibrary,
    showControls,
    showInGameHUD,
    updateInGameHUD,
    showPause,
    hidePause,
    showResults,
    clear,
  };
}

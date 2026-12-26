// Chaos Faction 2 (v6) authentic riveted-steel & fiery orange menus

export function showCf2Loading(overlay, pct, msg) {
  overlay.innerHTML = `
    <div class="cf-screen cf-loading">
      <div class="cf2-header" style="font-size:36px;">CHAOS <span>FACTION 2</span></div>
      <div class="cf-loading-bar"><div class="cf-loading-fill" style="width:${Math.round(pct)}%"></div></div>
      <div class="cf-loading-msg">${msg}</div>
    </div>`;
}

export function showCf2Main(overlay, progress, cbs) {
  overlay.innerHTML = `
    <div class="cf-screen cf2-title">
      <div class="cf2-header">CHAOS <span>FACTION 2</span></div>
      <div class="cf2-hub-row">
        <div class="cf2-steel-panel">
          <button type="button" class="cf2-btn start" id="cf2-start">&gt;&gt; START! &lt;&lt;</button>
          <button type="button" class="cf2-btn" id="cf2-editor">LEVEL EDITOR · 关卡编辑器</button>
          <button type="button" class="cf2-btn" id="cf2-settings">SETTINGS &amp; WEAPONS</button>
        </div>
        <div class="cf2-monitor">
          <div>
            <h3>GAME PROGRESS</h3>
            <div class="cf2-prog-row"><span>Campaign:</span><b>${progress.completed}/15</b></div>
            <div class="cf2-prog-row"><span>Survival Best:</span><b>${progress.survivalBest}</b></div>
            <div class="cf2-prog-row"><span>Achievements:</span><b>${progress.achCount}/20</b></div>
          </div>
          <button type="button" class="cf2-btn amber" style="font-size:13px;padding:7px;" id="cf2-ach">VIEW ACHIEVEMENTS</button>
        </div>
      </div>
      <div style="font-size:11px;color:#fff2d1;letter-spacing:0.08em;text-shadow:0 2px 4px #000;">
        © DISSOLUTE PRODUCTIONS · 15 ARENAS · 45 WEAPONS · 42 FIGHTERS · LEVEL EDITOR
      </div>
    </div>`;
  overlay.querySelector('#cf2-start').onclick = cbs.onStart;
  overlay.querySelector('#cf2-editor').onclick = cbs.onEditor;
  overlay.querySelector('#cf2-settings').onclick = cbs.onSettings;
  overlay.querySelector('#cf2-ach').onclick = cbs.onAchievements;
}

export function showCf2ModeSelect(overlay, cbs) {
  overlay.innerHTML = `
    <div class="cf-screen" style="background:rgba(12,14,20,0.82);gap:14px;">
      <div class="cf2-steel-panel" style="width:420px;align-items:stretch;">
        <h2 style="margin:0;text-align:center;color:#ffcb3b;">SELECT GAME MODE</h2>
        <button type="button" class="cf2-btn start" id="cf2-m-camp">CAMPAIGN (15 关战役 · 3 Zones)</button>
        <button type="button" class="cf2-btn amber" id="cf2-m-dm">DEATHMATCH (6P / 团队 / 夺马桶塞)</button>
        <button type="button" class="cf2-btn" id="cf2-m-surv">SURVIVAL (无尽生存挑战)</button>
        <button type="button" class="cf2-btn" id="cf2-m-back">← Back</button>
      </div>
    </div>`;
  overlay.querySelector('#cf2-m-camp').onclick = cbs.onCampaign;
  overlay.querySelector('#cf2-m-dm').onclick = cbs.onDeathmatch;
  overlay.querySelector('#cf2-m-surv').onclick = cbs.onSurvival;
  overlay.querySelector('#cf2-m-back').onclick = cbs.onBack;
}

export function showCf2Campaign(overlay, data, save, unlockAll, onPickLevel, onBack) {
  const renderZone = (z, title, levels) => {
    const cards = levels.map((lv) => {
      const ar = data.arenas[lv.level - 1];
      const done = Boolean(save.completed[lv.level]);
      const prevCleared = lv.level === 1 || save.completed[lv.level - 1];
      const locked = !unlockAll && !prevCleared && lv.level > 1 && lv.level % 5 === 0;
      const isBoss = lv.level % 5 === 0;
      return `<button type="button" class="cf2-lvl-card ${done ? 'done' : ''}" data-lv="${lv.level}" ${locked ? 'disabled' : ''}>
        <img src="${ar.img}" alt="${lv.name}" />
        <div>${isBoss ? '★ ' : ''}${lv.level}. ${lv.name}</div>
      </button>`;
    }).join('');
    return `<div style="margin-bottom:6px;"><div style="font-size:11px;color:#ffcb3b;font-weight:700;margin-bottom:3px;">${title}</div><div class="cf2-zone-grid">${cards}</div></div>`;
  };
  overlay.innerHTML = `
    <div class="cf2-modal">
      <div class="cf2-modal-head">
        <h2>CAMPAIGN — 15 ARENAS ${unlockAll ? '(全解锁已开启)' : ''}</h2>
        <button type="button" class="cf2-btn" style="font-size:12px;padding:4px 12px;" id="cf2-back">← Back</button>
      </div>
      ${renderZone(1, 'ZONE 1 · 城镇与角斗场', data.campaign.slice(0, 5))}
      ${renderZone(2, 'ZONE 2 · 古堡、太空与生化实验室', data.campaign.slice(5, 10))}
      ${renderZone(3, 'ZONE 3 · 熔岩、雪原与混沌之塔 Boss', data.campaign.slice(10, 15))}
    </div>`;
  overlay.querySelectorAll('.cf2-lvl-card').forEach((b) => {
    b.onclick = () => onPickLevel(parseInt(b.dataset.lv, 10));
  });
  overlay.querySelector('#cf2-back').onclick = onBack;
}

export function showCf2Deathmatch(overlay, data, dmCfg, customSlots, onStart, onEditChars, onBack) {
  const arenaOpts = data.arenas.map((a) => `<option value="${a.id}" ${String(dmCfg.arenaId) === String(a.id) ? 'selected' : ''}>${a.id}. ${a.name} (${a.shortName})</option>`).join('')
    + customSlots.filter((s) => s.changed).map((s, idx) => `<option value="custom:${idx}">CUSTOM: ${s.name}</option>`).join('');
  const slotsHtml = dmCfg.players.map((pl, i) => {
    const ch = data.chars[(pl.charId - 1)] || data.chars[0];
    return `<div class="cf2-slot">
      <div style="display:flex;justify-content:space-between;"><b>P${i + 1}: ${ch.name}</b><label><input type="checkbox" data-en="${i}" ${pl.enabled ? 'checked' : ''} ${i === 0 ? 'disabled' : ''}/></label></div>
      <div style="display:flex;gap:4px;align-items:center;">
        <select data-ai="${i}" style="font-size:10px;background:#262c38;color:#fff;border:1px solid #555;border-radius:3px;">
          <option value="0" ${!pl.isAI ? 'selected' : ''}>Human</option>
          <option value="1" ${pl.isAI && pl.aiLv === 1 ? 'selected' : ''}>AI Lv1</option>
          <option value="2" ${pl.isAI && pl.aiLv === 2 ? 'selected' : ''}>AI Lv2</option>
          <option value="3" ${pl.isAI && pl.aiLv === 3 ? 'selected' : ''}>AI Lv3</option>
        </select>
        <select data-tm="${i}" style="font-size:10px;background:#262c38;color:#fff;border:1px solid #555;border-radius:3px;">
          <option value="1" ${pl.team === 1 ? 'selected' : ''}>T1</option>
          <option value="2" ${pl.team === 2 ? 'selected' : ''}>T2</option>
          <option value="3" ${pl.team === 3 ? 'selected' : ''}>T3</option>
        </select>
      </div>
    </div>`;
  }).join('');

  overlay.innerHTML = `
    <div class="cf2-modal">
      <div class="cf2-modal-head">
        <h2>DEATHMATCH SETUP</h2>
        <div class="cf2-pill-row">
          <button type="button" class="cf2-btn amber" style="font-size:12px;padding:4px 10px;" id="cf2-edit-chars">EDIT PLAYER (42 角色)</button>
          <button type="button" class="cf2-btn" style="font-size:12px;padding:4px 12px;" id="cf2-back">← Back</button>
        </div>
      </div>
      <div class="cf2-pill-row" style="font-size:12px;">
        <label>场地: <select id="cf2-dm-arena">${arenaOpts}</select></label>
        <label>规则:
          <select id="cf2-dm-rule">
            <option value="lives" ${dmCfg.rule === 'lives' ? 'selected' : ''}>Last Standing (Lives x5)</option>
            <option value="kills" ${dmCfg.rule === 'kills' ? 'selected' : ''}>First to 5 Kills Wins</option>
            <option value="timed" ${dmCfg.rule === 'timed' ? 'selected' : ''}>Most Kills After 1:00</option>
            <option value="plunger" ${dmCfg.rule === 'plunger' ? 'selected' : ''}>Plunger Match (夺马桶塞 0:30)</option>
          </select>
        </label>
        <label><input type="checkbox" id="cf2-dm-team" ${dmCfg.teamMode ? 'checked' : ''}/> Play Teams</label>
      </div>
      <div class="cf2-pill-row" style="font-size:12px;">
        <label><input type="checkbox" id="cf2-dm-mirror" ${dmCfg.mirror ? 'checked' : ''}/> Mirror Arena</label>
        <label><input type="checkbox" id="cf2-dm-rage" ${dmCfg.rageMode ? 'checked' : ''}/> Rage Match</label>
        <label><input type="checkbox" id="cf2-dm-ammo" ${dmCfg.infAmmo ? 'checked' : ''}/> Unlimited Ammo</label>
        <label><input type="checkbox" id="cf2-dm-crates" ${dmCfg.crates ? 'checked' : ''}/> Crates On</label>
      </div>
      <div class="cf2-slot-row">${slotsHtml}</div>
      <button type="button" class="cf2-btn start" id="cf2-dm-go" style="margin-top:auto;">▶ FIGHT!</button>
    </div>`;

  overlay.querySelector('#cf2-back').onclick = onBack;
  overlay.querySelector('#cf2-edit-chars').onclick = onEditChars;
  overlay.querySelector('#cf2-dm-go').onclick = () => {
    dmCfg.arenaId = overlay.querySelector('#cf2-dm-arena').value;
    dmCfg.rule = overlay.querySelector('#cf2-dm-rule').value;
    dmCfg.teamMode = overlay.querySelector('#cf2-dm-team').checked;
    dmCfg.mirror = overlay.querySelector('#cf2-dm-mirror').checked;
    dmCfg.rageMode = overlay.querySelector('#cf2-dm-rage').checked;
    dmCfg.infAmmo = overlay.querySelector('#cf2-dm-ammo').checked;
    dmCfg.crates = overlay.querySelector('#cf2-dm-crates').checked;
    overlay.querySelectorAll('[data-en]').forEach((el) => { dmCfg.players[+el.dataset.en].enabled = el.checked; });
    overlay.querySelectorAll('[data-ai]').forEach((el) => {
      const v = +el.value;
      dmCfg.players[+el.dataset.ai].isAI = v > 0;
      dmCfg.players[+el.dataset.ai].aiLv = v || 2;
    });
    overlay.querySelectorAll('[data-tm]').forEach((el) => { dmCfg.players[+el.dataset.tm].team = +el.value; });
    onStart();
  };
}

export function showCf2CharEditor(overlay, data, charsImg, dmCfg, onBack) {
  const cHtml = data.chars.map((c) => `
    <button type="button" class="cf2-char-card ${dmCfg.players[0].charId === c.id ? 'sel' : ''}" data-cid="${c.id}">
      <canvas width="44" height="44" id="cf2-cc-${c.id}"></canvas>
      <div>${c.name}</div>
    </button>`).join('');
  overlay.innerHTML = `
    <div class="cf2-modal">
      <div class="cf2-modal-head">
        <h2>PLAYER EDITOR — P1 角色选择 (42 PRESETS)</h2>
        <button type="button" class="cf2-btn" style="font-size:12px;padding:4px 12px;" id="cf2-back">SAVE &amp; BACK</button>
      </div>
      <div class="cf2-char-grid">${cHtml}</div>
    </div>`;
  data.chars.forEach((c) => {
    const cv = overlay.querySelector(`#cf2-cc-${c.id}`);
    const fr = data.charsAtlas.frames[c.sprite];
    if (cv && fr && charsImg) {
      const x = cv.getContext('2d');
      const sc = Math.min(40 / fr.w, 40 / fr.h);
      x.drawImage(charsImg, fr.x, fr.y, fr.w, fr.h, (44 - fr.w * sc) / 2, (44 - fr.h * sc) / 2, fr.w * sc, fr.h * sc);
    }
  });
  overlay.querySelectorAll('.cf2-char-card').forEach((b) => {
    b.onclick = () => {
      dmCfg.players[0].charId = parseInt(b.dataset.cid, 10);
      overlay.querySelectorAll('.cf2-char-card').forEach((x) => x.classList.toggle('sel', x === b));
    };
  });
  overlay.querySelector('#cf2-back').onclick = onBack;
}

export function showCf2Settings(overlay, data, save, onBack) {
  const wHtml = data.weapons.map((w) => `
    <button type="button" class="cf2-wchip ${save.enabledWeapons[w.id] !== false ? 'on' : ''}" data-wid="${w.id}">
      <span>${save.enabledWeapons[w.id] !== false ? '✓' : '×'}</span> ${w.id}. ${w.name}
    </button>`).join('');
  overlay.innerHTML = `
    <div class="cf2-modal">
      <div class="cf2-modal-head">
        <h2>SETTINGS &amp; 45 WEAPONS TOGGLE</h2>
        <button type="button" class="cf2-btn" style="font-size:12px;padding:4px 12px;" id="cf2-back">← Back</button>
      </div>
      <div class="cf2-pill-row">
        <button type="button" class="cf2-btn amber" style="font-size:11px;padding:4px 10px;" id="cf2-w-all">全部开启</button>
        <button type="button" class="cf2-btn" style="font-size:11px;padding:4px 10px;" id="cf2-w-none">仅保留基础武器</button>
        <span style="font-size:11px;color:#cbd5e1;">P1: Arrows + Z/X/D · 2P可在Deathmatch切Human</span>
      </div>
      <div class="cf2-weapon-grid">${wHtml}</div>
    </div>`;
  overlay.querySelectorAll('.cf2-wchip').forEach((b) => {
    b.onclick = () => {
      const id = +b.dataset.wid;
      save.enabledWeapons[id] = save.enabledWeapons[id] === false;
      b.classList.toggle('on', save.enabledWeapons[id] !== false);
      b.querySelector('span').textContent = save.enabledWeapons[id] !== false ? '✓' : '×';
    };
  });
  overlay.querySelector('#cf2-w-all').onclick = () => { data.weapons.forEach((w) => { save.enabledWeapons[w.id] = true; }); showCf2Settings(overlay, data, save, onBack); };
  overlay.querySelector('#cf2-w-none').onclick = () => { data.weapons.forEach((w) => { save.enabledWeapons[w.id] = data.initWeapons.includes(w.id); }); showCf2Settings(overlay, data, save, onBack); };
  overlay.querySelector('#cf2-back').onclick = onBack;
}

export function showCf2Achievements(overlay, data, save, onBack) {
  const html = data.achievements.map((a) => `
    <div class="cf2-ach ${save.achievements[a.id] ? 'done' : ''}">
      <b>${save.achievements[a.id] ? '🏆 ' : '○ '}${a.title}</b> <span style="color:#ffcb3b;">(${a.pts} pts)</span>
      <div style="color:#b8c2d4;font-size:10px;">${a.desc}</div>
    </div>`).join('');
  overlay.innerHTML = `
    <div class="cf2-modal">
      <div class="cf2-modal-head">
        <h2>ACHIEVEMENTS (${Object.keys(save.achievements).length}/20)</h2>
        <button type="button" class="cf2-btn" style="font-size:12px;padding:4px 12px;" id="cf2-back">← Back</button>
      </div>
      <div class="cf2-ach-grid">${html}</div>
    </div>`;
  overlay.querySelector('#cf2-back').onclick = onBack;
}

export function showCf2Pause(overlay, onResume, onQuit) {
  overlay.innerHTML = `
    <div class="cf-screen" style="background:rgba(10,12,18,0.72);gap:12px;">
      <div class="cf2-steel-panel" style="width:280px;align-items:stretch;">
        <h2 style="margin:0;text-align:center;color:#ffcb3b;">PAUSED</h2>
        <button type="button" class="cf2-btn start" id="cf2-res">Resume</button>
        <button type="button" class="cf2-btn" id="cf2-quit">Quit to Menu</button>
      </div>
    </div>`;
  overlay.querySelector('#cf2-res').onclick = onResume;
  overlay.querySelector('#cf2-quit').onclick = onQuit;
}

export function showCf2End(overlay, title, subtitle, onReplay, onMenu) {
  overlay.innerHTML = `
    <div class="cf-screen" style="background:rgba(10,12,18,0.82);gap:12px;">
      <div class="cf2-steel-panel" style="width:380px;text-align:center;align-items:stretch;">
        <h2 style="margin:0;color:#ffcb3b;font-size:32px;">${title}</h2>
        <div style="font-size:14px;color:#e8eef6;">${subtitle}</div>
        <button type="button" class="cf2-btn start" id="cf2-again">▶ PLAY AGAIN</button>
        <button type="button" class="cf2-btn" id="cf2-home">Main Menu</button>
      </div>
    </div>`;
  overlay.querySelector('#cf2-again').onclick = onReplay;
  overlay.querySelector('#cf2-home').onclick = onMenu;
}

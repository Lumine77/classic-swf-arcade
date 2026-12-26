// Tank Squad (Minions) — Native HTML5 1:1 port of Paul Preece's AS2 tank MOBA/squad RTS.
const W = 700, H = 500;
const WORLD_W = 1400, WORLD_H = 1000;
const GRID_PX = 24;

class SoundBank {
  constructor(base) { this.base = base; this.buf = {}; this.muted = false; this.ctx = null; this.lastPlay = {}; }
  async loadAll(map) {
    const entries = Object.entries(map || {});
    await Promise.all(entries.map(async ([k, f]) => {
      try {
        const res = await fetch(`${this.base}/${f}?v=1`);
        if (res.ok) this.buf[k] = await res.arrayBuffer();
      } catch {}
    }));
  }
  play(key, vol = 0.45, throttle = 60) {
    if (this.muted || !this.buf[key]) return;
    const now = performance.now();
    if (this.lastPlay[key] && now - this.lastPlay[key] < throttle) return;
    this.lastPlay[key] = now;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.ctx.decodeAudioData(this.buf[key].slice(0), (b) => {
        const s = this.ctx.createBufferSource();
        const g = this.ctx.createGain();
        g.gain.value = vol;
        s.buffer = b;
        s.connect(g).connect(this.ctx.destination);
        s.start();
      }, () => {});
    } catch {}
  }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

export async function startTankSquad({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="ts-screen"><div class="ts-logo">TANK SQUAD<small>MINIONS · LOADING ASSETS...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/tanksquad_data.json?v=1').then((r) => r.json()),
    fetch('data/tanksquad_sounds.json?v=1').then((r) => r.json()),
  ]);
  await sound.loadAll(sndMap);

  const heroMap = Object.fromEntries(data.heroes.map((h) => [h.id, h]));
  let unlockAll = false;
  let state = 'menu'; // menu | play | pause | gameover
  let mode = '3v3'; // 3v3 | 1v1 | campaign
  let stageIdx = 0;
  let squadIds = ['shouty', 'splodge', 'doc'];
  let activeSlot = 0;
  let gold = 120;
  let waveTimer = 0;
  let elapsed = 0;
  let winner = null;
  let cam = { x: 0, y: 500 };
  let keys = {};
  let units = [];
  let shots = [];
  let fx = [];
  let craters = [];
  let pings = [];
  let stats = { kills: 0, deaths: 0, towers: 0 };

  const CAMPAIGN_STAGES = [
    { name: 'STAGE 1 · Skirmish Lane', enemies: ['shouty'], towers: 1, minionBonus: 0 },
    { name: 'STAGE 2 · Twin Guard', enemies: ['shouty', 'stinger'], towers: 2, minionBonus: 0.15 },
    { name: 'STAGE 3 · Iron Wall', enemies: ['splodge', 'basher', 'doc'], towers: 2, minionBonus: 0.3 },
    { name: 'STAGE 4 · Final Assault', enemies: ['dash', 'cutter', 'basher'], towers: 3, minionBonus: 0.45 },
  ];

  unlockBtn.onclick = () => {
    unlockAll = !unlockAll;
    unlockBtn.classList.toggle('active', unlockAll);
    unlockBtn.textContent = unlockAll ? '🔓 沙盒全开 (+999G)' : '🔒 经典进度';
    if (unlockAll && state === 'play') gold = Math.max(gold, 999);
    if (state === 'menu') renderMenu();
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  function makeHero(id, team, x, y, slot = 0) {
    const h = heroMap[id] || data.heroes[0];
    return {
      kind: 'hero', id: h.id, name: h.name, team, slot,
      x, y, vx: 0, vy: 0, ang: team === 0 ? -0.65 : 2.5, turAng: team === 0 ? -0.65 : 2.5,
      hp: h.hp, maxHp: h.hp, armor: h.armor, dmg: h.dmg, rate: h.rate,
      range: h.range * GRID_PX, vis: h.vis * GRID_PX, spd: h.spd * 2.25,
      color: team === 0 ? h.color : '#c43e2d', size: 12 + h.size * 2,
      skills: h.skills.map((sid) => ({ id: sid, cd: 0, lvl: 1 })),
      fireCd: 0, target: null, movePt: null, level: 1, xp: 0,
      respawn: 0, buffs: { nitro: 0, frenzy: 0, ap: 0, invis: 0, stun: 0, slow: 0, smoke: 0 },
      nanobots: h.skills.includes('nanobots'), sap: h.skills.includes('sap'),
    };
  }

  function makeTower(team, isBase, x, y) {
    const spec = isBase ? data.base : data.tower;
    return {
      kind: isBase ? 'base' : 'tower', name: isBase ? (team === 0 ? 'ALLIED BASE' : 'ENEMY BASE') : 'TOWER',
      team, x, y, turAng: team === 0 ? -0.65 : 2.5,
      hp: spec.hp, maxHp: spec.hp, armor: spec.armor, dmg: spec.dmg,
      range: spec.range * GRID_PX * 0.92, vis: spec.range * GRID_PX, rate: spec.rate,
      size: isBase ? 34 : 23, fireCd: 0, respawn: 0, buffs: { stun: 0, slow: 0, invis: 0 },
    };
  }

  function spawnWave(bonus = 0) {
    const types = [data.minions[0], data.minions[0], data.minions[1]];
    if (elapsed > 28) types.push(data.minions[2]);
    for (const team of [0, 1]) {
      const bx = team === 0 ? 185 : WORLD_W - 185;
      const by = team === 0 ? WORLD_H - 185 : 185;
      types.forEach((m, i) => {
        const off = (i - 1.2) * 26;
        units.push({
          kind: 'minion', id: m.id, name: m.name, team,
          x: bx + off * 0.7, y: by + off * 0.7,
          ang: team === 0 ? -0.65 : 2.5, turAng: team === 0 ? -0.65 : 2.5,
          hp: Math.round(m.hp * (1 + (team === 1 ? bonus : 0))),
          maxHp: Math.round(m.hp * (1 + (team === 1 ? bonus : 0))),
          armor: 1, dmg: m.dmg, rate: m.rate, range: m.range * GRID_PX * 0.9,
          vis: 190, spd: m.spd * 1.45, size: m.id === 'rocket' ? 10 : 8,
          fireCd: 0, respawn: 0, buffs: { stun: 0, slow: 0, invis: 0 },
        });
      });
    }
  }

  function startMatch() {
    state = 'play';
    overlay.innerHTML = '';
    units = []; shots = []; fx = []; craters = []; pings = [];
    elapsed = 0; waveTimer = 2.0; winner = null;
    gold = unlockAll ? 999 : 150;
    stats = { kills: 0, deaths: 0, towers: 0 };
    activeSlot = 0;

    // Bases
    units.push(makeTower(0, true, 125, WORLD_H - 125));
    units.push(makeTower(1, true, WORLD_W - 125, 125));

    // Towers along diagonal main lane
    const camp = CAMPAIGN_STAGES[stageIdx];
    const tCount = mode === '1v1' ? 1 : (mode === 'campaign' ? camp.towers : 2);
    const towerCoords = [[370, WORLD_H - 350], [560, WORLD_H - 530], [280, WORLD_H - 470]];
    for (let i = 0; i < Math.min(tCount, towerCoords.length); i++) {
      const [tx, ty] = towerCoords[i];
      units.push(makeTower(0, false, tx, ty));
      units.push(makeTower(1, false, WORLD_W - tx, WORLD_H - ty));
    }

    // Heroes
    const pIds = mode === '1v1' ? [squadIds[0]] : squadIds.slice(0, 3);
    pIds.forEach((id, i) => {
      units.push(makeHero(id, 0, 210 + i * 38, WORLD_H - 210 - i * 18, i));
    });
    const enemyPool = mode === '1v1'
      ? ['basher']
      : mode === 'campaign'
        ? camp.enemies
        : ['dash', 'basher', 'stinger'];
    enemyPool.forEach((id, i) => {
      units.push(makeHero(id, 1, WORLD_W - 210 - i * 38, 210 + i * 18, i));
    });

    spawnWave(mode === 'campaign' ? camp.minionBonus : 0);
    cam.x = 0; cam.y = WORLD_H - H;
    sound.play('click', 0.45);
  }

  function renderMenu() {
    state = 'menu';
    const selectedSet = new Set(squadIds);
    overlay.innerHTML = `
      <div class="ts-screen">
        <div class="ts-row" style="justify-content:space-between;">
          <div class="ts-logo">TANK SQUAD<small>MINIONS · 8 HEROES · LANE MOBA & SQUAD RTS</small></div>
          <div class="ts-modes">
            <button class="ts-chip ${mode === '3v3' ? 'active' : ''}" data-mode="3v3">3v3 小队战</button>
            <button class="ts-chip ${mode === '1v1' ? 'active' : ''}" data-mode="1v1">1v1 单线决斗</button>
            <button class="ts-chip ${mode === 'campaign' ? 'active' : ''}" data-mode="campaign">4 关战役</button>
          </div>
        </div>

        ${mode === 'campaign' ? `<div class="ts-modes">${CAMPAIGN_STAGES.map((st, i) =>
          `<button class="ts-chip ${stageIdx === i ? 'active' : ''}" data-stage="${i}">${st.name}</button>`).join('')}</div>` : ''}

        <div style="font-size:12px;color:#cbd3c7;font-weight:700;">
          选择出战英雄坦克（${mode === '1v1' ? '点击选 1 辆' : `已选 ${squadIds.length}/3 辆` }）：
          <span style="color:#e5b84b;">${squadIds.map((id) => heroMap[id].name).join(' · ')}</span>
        </div>

        <div class="ts-heroes">
          ${data.heroes.map((h) => `
            <div class="ts-hero-card ${selectedSet.has(h.id) ? 'selected' : ''}" data-hero="${h.id}">
              <div class="ts-hero-head">
                <span class="ts-swatch" style="background:${h.color};"></span>
                <span>${h.name}</span>
                <span style="margin-left:auto;font-size:10px;color:#e5b84b;">${h.role}</span>
              </div>
              <div class="ts-hero-meta">
                HP ${h.hp} · DMG ${h.dmg} · RNG ${h.range}<br/>
                技能: ${h.skills.map((s) => data.skills[s].name).join(' / ')}
              </div>
            </div>
          `).join('')}
        </div>

        <div class="ts-row" style="justify-content:space-between;">
          <span style="font-size:11px;color:#b4bfb5;">WASD 驾驶 · 左/右键指令 · 1/2/3 切车 · Q/W/E 技能 · 摧毁敌方基地取胜</span>
          <button class="ts-btn primary" id="ts-start-btn">▶ 部署出击 DEPLOY</button>
        </div>
      </div>`;

    overlay.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => {
      mode = b.dataset.mode;
      if (mode === '1v1') squadIds = [squadIds[0]];
      else if (squadIds.length < 3) squadIds = ['shouty', 'splodge', 'doc'];
      renderMenu();
    });
    overlay.querySelectorAll('[data-stage]').forEach((b) => b.onclick = () => {
      stageIdx = Number(b.dataset.stage); renderMenu();
    });
    overlay.querySelectorAll('[data-hero]').forEach((card) => card.onclick = () => {
      const id = card.dataset.hero;
      if (mode === '1v1') { squadIds = [id]; }
      else {
        const idx = squadIds.indexOf(id);
        if (idx >= 0 && squadIds.length > 1) squadIds.splice(idx, 1);
        else if (idx < 0) {
          if (squadIds.length >= 3) squadIds.shift();
          squadIds.push(id);
        }
      }
      sound.play('click', 0.35);
      renderMenu();
    });
    overlay.querySelector('#ts-start-btn').onclick = startMatch;
  }

  function renderPause() {
    overlay.innerHTML = `
      <div class="ts-modal-wrap"><div class="ts-card" style="text-align:center;">
        <h3>战术暂停 · PAUSED</h3>
        <p>击杀 ${stats.kills} · 阵亡 ${stats.deaths} · 推塔 ${stats.towers} · 金币 ${gold}</p>
        <div class="ts-row" style="justify-content:center;margin-top:6px;">
          <button class="ts-btn primary" id="ts-resume">继续战斗</button>
          <button class="ts-btn" id="ts-restart">重新开局</button>
          <button class="ts-btn" id="ts-to-menu">返回选车</button>
        </div>
      </div></div>`;
    overlay.querySelector('#ts-resume').onclick = () => { state = 'play'; overlay.innerHTML = ''; };
    overlay.querySelector('#ts-restart').onclick = startMatch;
    overlay.querySelector('#ts-to-menu').onclick = renderMenu;
  }

  function renderGameOver() {
    state = 'gameover';
    const win = winner === 0;
    sound.play(win ? 'bgm_end' : 'base_down', 0.45);
    overlay.innerHTML = `
      <div class="ts-modal-wrap"><div class="ts-card" style="text-align:center;border-color:${win ? '#4ec27a' : '#d9532f'};">
        <h3 style="color:${win ? '#6ce098' : '#f27866'};font-size:20px;">${win ? '🏆 战役胜利 VICTORY!' : '💥 基地失守 DEFEAT'}</h3>
        <p>击杀敌军: <b>${stats.kills}</b> · 阵亡: <b>${stats.deaths}</b> · 摧毁炮塔: <b>${stats.towers}</b></p>
        <div class="ts-row" style="justify-content:center;margin-top:8px;">
          ${win && mode === 'campaign' && stageIdx < CAMPAIGN_STAGES.length - 1 ? `<button class="ts-btn primary" id="ts-next">下一关卡</button>` : `<button class="ts-btn primary" id="ts-again">再来一局</button>`}
          <button class="ts-btn" id="ts-menu">返回主菜单</button>
        </div>
      </div></div>`;
    const nx = overlay.querySelector('#ts-next');
    if (nx) nx.onclick = () => { stageIdx++; startMatch(); };
    const ag = overlay.querySelector('#ts-again');
    if (ag) ag.onclick = startMatch;
    overlay.querySelector('#ts-menu').onclick = renderMenu;
  }

  function activeHero() {
    const alive = units.filter((u) => u.kind === 'hero' && u.team === 0 && u.respawn <= 0);
    return alive.find((u) => u.slot === activeSlot) || alive[0] || null;
  }

  function triggerSkill(u, idx) {
    const sk = u.skills[idx];
    if (!sk || sk.cd > 0) return;
    const def = data.skills[sk.id];
    if (!def) return;
    if (def.type === 'passive') {
      if (gold >= 80) {
        gold -= 80; sk.lvl++;
        if (sk.id === 'armor') u.armor += 2;
        if (sk.id === 'sight') { u.vis += 24; u.range += 18; }
        if (sk.id === 'heshells') u.dmg += 5;
        if (sk.id === 'exo') { u.armor += 2; u.spd += 0.2; }
        if (sk.id === 'engine') u.spd += 0.35;
        fx.push({ kind: 'ring', x: u.x, y: u.y, r: 28, col: '#e5b84b', life: 0.45, max: 0.45 });
        sound.play('upgrade', 0.45);
      }
      return;
    }
    sk.cd = def.cd;
    if (sk.id === 'nitro') { u.buffs.nitro = def.dur; sound.play('boost', 0.45); }
    else if (sk.id === 'frenzy') { u.buffs.frenzy = def.dur; sound.play('boost', 0.45); }
    else if (sk.id === 'apshells') { u.buffs.ap = def.dur; sound.play('boost', 0.45); }
    else if (sk.id === 'invis') { u.buffs.invis = def.dur; sound.play('click', 0.4); }
    else if (sk.id === 'smoke') { u.buffs.smoke = def.dur; fx.push({ kind: 'smoke', x: u.x, y: u.y, r: 78, col: '#c7cfc8', life: 3, max: 3 }); sound.play('smoke', 0.45); }
    else if (sk.id === 'emp') {
      fx.push({ kind: 'ring', x: u.x, y: u.y, r: 120, col: '#4fd2f2', life: 0.5, max: 0.5 });
      units.forEach((e) => { if (e.team !== u.team && e.respawn <= 0 && dist(u.x, u.y, e.x, e.y) < 120) e.buffs.stun = def.dur; });
      sound.play('emp', 0.5);
    } else if (sk.id === 'glue') {
      fx.push({ kind: 'ring', x: u.x, y: u.y, r: 110, col: '#95d44a', life: 0.8, max: 0.8 });
      units.forEach((e) => { if (e.team !== u.team && e.respawn <= 0 && dist(u.x, u.y, e.x, e.y) < 110) e.buffs.slow = def.dur; });
      sound.play('smoke', 0.4);
    } else if (sk.id === 'heal') {
      units.forEach((a) => { if (a.team === u.team && a.respawn <= 0 && dist(u.x, u.y, a.x, a.y) < 150) a.hp = Math.min(a.maxHp, a.hp + 70); });
      fx.push({ kind: 'ring', x: u.x, y: u.y, r: 130, col: '#4ee699', life: 0.55, max: 0.55 });
      sound.play('group_heal', 0.45);
    } else if (sk.id === 'teleport') {
      u.x = clamp(u.x + Math.cos(u.turAng) * 145, 45, WORLD_W - 45);
      u.y = clamp(u.y + Math.sin(u.turAng) * 145, 45, WORLD_H - 45);
      fx.push({ kind: 'ring', x: u.x, y: u.y, r: 42, col: '#5ed9ff', life: 0.4, max: 0.4 });
      sound.play('teleport', 0.45);
    } else if (sk.id === 'missile') {
      const e = findEnemy(u, 280);
      const ang = e ? Math.atan2(e.y - u.y, e.x - u.x) : u.turAng;
      shots.push({ team: u.team, x: u.x, y: u.y, vx: Math.cos(ang) * 7.5, vy: Math.sin(ang) * 7.5, dmg: 65, splash: 46, ap: true, life: 1.4, col: '#f2a43a', owner: u });
      sound.play('missile', 0.5);
    }
  }

  function findEnemy(u, maxR = u.range) {
    let best = null, bd = maxR;
    for (const e of units) {
      if (e.team === u.team || e.respawn > 0 || e.hp <= 0) continue;
      if (e.buffs.invis > 0 && dist(u.x, u.y, e.x, e.y) > 95) continue;
      const d = dist(u.x, u.y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  function damageUnit(target, raw, ap, owner) {
    const eff = Math.max(2, raw - (ap ? 0 : target.armor * 0.55));
    target.hp -= eff;
    if (owner && owner.sap && owner.hp > 0) owner.hp = Math.min(owner.maxHp, owner.hp + eff * 0.14);
    if (target.hp <= 0) {
      target.hp = 0;
      craters.push({ x: target.x, y: target.y, r: target.size * 0.85 });
      if (craters.length > 40) craters.shift();
      fx.push({ kind: 'boom', x: target.x, y: target.y, r: target.size * 1.9, col: '#ffae3b', life: 0.45, max: 0.45 });
      if (target.kind === 'base') {
        winner = target.team === 1 ? 0 : 1;
        renderGameOver();
        return;
      }
      if (target.kind === 'tower') {
        sound.play('tower_down', 0.55);
        if (target.team === 1) { stats.towers++; gold += 140; }
        units = units.filter((x) => x !== target);
      } else if (target.kind === 'minion') {
        if (target.team === 1) gold += 22;
        units = units.filter((x) => x !== target);
      } else {
        target.respawn = 6.5;
        if (target.team === 1) { stats.kills++; gold += 95; } else { stats.deaths++; }
        if (owner && owner.kind === 'hero') {
          owner.xp += 60;
          if (owner.xp >= 100 * owner.level) {
            owner.xp -= 100 * owner.level; owner.level++;
            owner.maxHp += 18; owner.hp = Math.min(owner.maxHp, owner.hp + 35); owner.dmg += 2.5;
            sound.play('level_up', 0.45);
          }
        }
        sound.play('unit_down', 0.45);
      }
    }
  }

  function step(dt) {
    if (state !== 'play') return;
    elapsed += dt;
    waveTimer -= dt;
    if (waveTimer <= 0) {
      waveTimer = 17;
      spawnWave(mode === 'campaign' ? CAMPAIGN_STAGES[stageIdx].minionBonus : 0);
    }

    const ctrl = activeHero();
    let dx = 0, dy = 0;
    if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
    if (ctrl && (dx || dy)) {
      const l = Math.hypot(dx, dy);
      ctrl.movePt = null;
      ctrl.x = clamp(ctrl.x + (dx / l) * ctrl.spd * 60 * dt * (ctrl.buffs.nitro > 0 ? 1.4 : 1) * (ctrl.buffs.slow > 0 ? 0.55 : 1), 35, WORLD_W - 35);
      ctrl.y = clamp(ctrl.y + (dy / l) * ctrl.spd * 60 * dt * (ctrl.buffs.nitro > 0 ? 1.4 : 1) * (ctrl.buffs.slow > 0 ? 0.55 : 1), 35, WORLD_H - 35);
      ctrl.ang = Math.atan2(dy, dx);
    }
    if (ctrl && keys['KeyB']) {
      if (dist(ctrl.x, ctrl.y, 125, WORLD_H - 125) < 170) ctrl.hp = Math.min(ctrl.maxHp, ctrl.hp + 40 * dt);
    }

    // Update units
    for (const u of units.slice()) {
      if (u.respawn > 0) {
        u.respawn -= dt;
        if (u.respawn <= 0) {
          u.hp = u.maxHp;
          u.x = u.team === 0 ? 195 : WORLD_W - 195;
          u.y = u.team === 0 ? WORLD_H - 195 : 195;
          u.movePt = null;
          sound.play('respawn', 0.35);
        }
        continue;
      }
      for (const bk of Object.keys(u.buffs)) if (u.buffs[bk] > 0) u.buffs[bk] = Math.max(0, u.buffs[bk] - dt);
      if (u.kind === 'hero') {
        for (const s of u.skills) if (s.cd > 0) s.cd = Math.max(0, s.cd - dt);
        if (u.nanobots) u.hp = Math.min(u.maxHp, u.hp + 3.2 * dt);
        // Passive base fountain heal
        const bx = u.team === 0 ? 125 : WORLD_W - 125;
        const by = u.team === 0 ? WORLD_H - 125 : 125;
        if (dist(u.x, u.y, bx, by) < 110) u.hp = Math.min(u.maxHp, u.hp + 20 * dt);
      }

      if (u.buffs.stun > 0) continue;
      const fireMult = u.buffs.frenzy > 0 ? 2.0 : 1.0;
      u.fireCd = Math.max(0, u.fireCd - dt * fireMult);

      const enemy = findEnemy(u, u.range);
      if (enemy) {
        u.turAng = Math.atan2(enemy.y - u.y, enemy.x - u.x);
        if (u.fireCd <= 0) {
          u.fireCd = Math.max(0.28, u.rate * 0.65);
          const dmg = u.dmg + (u.buffs.nitro > 0 ? 7 : 0);
          shots.push({
            team: u.team, x: u.x + Math.cos(u.turAng) * u.size, y: u.y + Math.sin(u.turAng) * u.size,
            vx: Math.cos(u.turAng) * 8.5, vy: Math.sin(u.turAng) * 8.5,
            dmg, splash: u.id === 'rocket' ? 28 : 0, ap: u.buffs.ap > 0,
            life: 0.9, col: u.team === 0 ? '#7ce2ff' : '#ff8c66', owner: u,
          });
          if (u === ctrl || u.kind !== 'minion') {
            sound.play(u.kind === 'tower' || u.kind === 'base' ? 'tower_cannon' : 'cannon1', 0.22, 120);
          }
        }
      }

      // Movement AI
      if (u.kind === 'hero' && u === ctrl && u.movePt && !dx && !dy) {
        const d = dist(u.x, u.y, u.movePt.x, u.movePt.y);
        if (d > 8) {
          const ang = Math.atan2(u.movePt.y - u.y, u.movePt.x - u.x);
          u.ang = ang;
          const sp = u.spd * 60 * dt * (u.buffs.nitro > 0 ? 1.4 : 1) * (u.buffs.slow > 0 ? 0.55 : 1);
          u.x += Math.cos(ang) * sp; u.y += Math.sin(ang) * sp;
        } else u.movePt = null;
      } else if ((u.kind === 'minion' || (u.kind === 'hero' && u !== ctrl)) && !enemy) {
        const goalX = u.team === 0 ? WORLD_W - 125 : 125;
        const goalY = u.team === 0 ? 125 : WORLD_H - 125;
        const ang = Math.atan2(goalY - u.y, goalX - u.x);
        u.ang = ang; u.turAng = ang;
        const sp = u.spd * 50 * dt * (u.buffs.slow > 0 ? 0.55 : 1);
        u.x = clamp(u.x + Math.cos(ang) * sp, 35, WORLD_W - 35);
        u.y = clamp(u.y + Math.sin(ang) * sp, 35, WORLD_H - 35);
        if (u.kind === 'hero' && u.team === 1 && u.hp < u.maxHp * 0.4) {
          // Enemy AI minor self-preservation
          const rx = WORLD_W - 125, ry = 125;
          const ra = Math.atan2(ry - u.y, rx - u.x);
          u.x += Math.cos(ra) * sp * 0.7; u.y += Math.sin(ra) * sp * 0.7;
        }
      }
    }

    // Shots
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.x += s.vx * 60 * dt; s.y += s.vy * 60 * dt; s.life -= dt;
      let hit = s.life <= 0;
      if (!hit) {
        for (const e of units) {
          if (e.team === s.team || e.respawn > 0 || e.hp <= 0) continue;
          if (dist(s.x, s.y, e.x, e.y) <= e.size + 4) {
            if (s.splash > 0) {
              fx.push({ kind: 'boom', x: s.x, y: s.y, r: s.splash, col: '#ffb84d', life: 0.35, max: 0.35 });
              units.slice().forEach((t) => {
                if (t.team !== s.team && t.respawn <= 0 && dist(s.x, s.y, t.x, t.y) <= s.splash + t.size) {
                  damageUnit(t, s.dmg, s.ap, s.owner);
                }
              });
              sound.play('explode', 0.32, 90);
            } else {
              damageUnit(e, s.dmg, s.ap, s.owner);
              fx.push({ kind: 'spark', x: s.x, y: s.y, r: 9, col: s.col, life: 0.16, max: 0.16 });
            }
            hit = true;
            break;
          }
        }
      }
      if (hit) shots.splice(i, 1);
    }

    fx.forEach((f) => { f.life -= dt; }); fx = fx.filter((f) => f.life > 0);
    pings.forEach((p) => { p.life -= dt; }); pings = pings.filter((p) => p.life > 0);

    // Smooth camera follows active hero
    if (ctrl) {
      const tx = clamp(ctrl.x - W / 2, 0, WORLD_W - W);
      const ty = clamp(ctrl.y - H / 2, 0, WORLD_H - H);
      cam.x += (tx - cam.x) * 0.14;
      cam.y += (ty - cam.y) * 0.14;
    }
  }

  function draw() {
    ctx.fillStyle = '#243125';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(-cam.x, -cam.y);

    // Tactical grid & terrain
    ctx.strokeStyle = 'rgba(130, 165, 130, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= WORLD_W; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD_H); ctx.stroke(); }
    for (let y = 0; y <= WORLD_H; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD_W, y); ctx.stroke(); }

    // Main diagonal road lane + side flanks
    ctx.strokeStyle = '#5c523b'; ctx.lineWidth = 150; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(125, WORLD_H - 125); ctx.lineTo(WORLD_W - 125, 125); ctx.stroke();
    ctx.strokeStyle = '#4a412f'; ctx.lineWidth = 122;
    ctx.beginPath(); ctx.moveTo(125, WORLD_H - 125); ctx.lineTo(WORLD_W - 125, 125); ctx.stroke();

    // Base pads
    for (const [bx, by, col] of [[125, WORLD_H - 125, 'rgba(65,135,200,0.28)'], [WORLD_W - 125, 125, 'rgba(205,72,58,0.28)']]) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(bx, by, 108, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col.replace('0.28', '0.65'); ctx.lineWidth = 2; ctx.stroke();
    }

    // Craters
    for (const c of craters) {
      ctx.fillStyle = 'rgba(22, 18, 12, 0.48)';
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of pings) {
      ctx.strokeStyle = `rgba(115, 224, 155, ${p.life})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 18 * (1 - p.life) + 4, 0, Math.PI * 2); ctx.stroke();
    }

    const ctrl = activeHero();
    // Draw units
    for (const u of units) {
      if (u.respawn > 0) continue;
      ctx.save();
      ctx.translate(u.x, u.y);
      if (u === ctrl) {
        ctx.strokeStyle = 'rgba(240, 200, 90, 0.25)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, 0, u.range, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#f0c259'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, u.size + 6, 0, Math.PI * 2); ctx.stroke();
      }
      if (u.buffs.invis > 0) ctx.globalAlpha = u.team === 0 ? 0.45 : 0.15;

      if (u.kind === 'base' || u.kind === 'tower') {
        const r = u.size;
        ctx.fillStyle = u.team === 0 ? '#2f4e73' : '#7a2f2a';
        ctx.strokeStyle = '#121814'; ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4 + Math.PI / 8;
          ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.rotate(u.turAng);
        ctx.fillStyle = '#191e21'; ctx.fillRect(0, -4, r + 9, 8);
        ctx.fillStyle = u.team === 0 ? '#5c91c9' : '#d95345';
        ctx.beginPath(); ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.rotate(u.ang);
        ctx.fillStyle = '#1d211e';
        ctx.fillRect(-u.size, -u.size * 0.85, u.size * 2, u.size * 1.7);
        ctx.fillStyle = u.kind === 'minion' ? (u.team === 0 ? '#4e8bc2' : '#c9503d') : u.color;
        ctx.strokeStyle = '#111412'; ctx.lineWidth = 1.6;
        ctx.fillRect(-u.size * 0.78, -u.size * 0.62, u.size * 1.56, u.size * 1.24);
        ctx.strokeRect(-u.size * 0.78, -u.size * 0.62, u.size * 1.56, u.size * 1.24);
        ctx.rotate(u.turAng - u.ang);
        ctx.fillStyle = '#171b18'; ctx.fillRect(0, -3, u.size + 8, 6);
        ctx.fillStyle = '#dde2d7'; ctx.fillRect(1, -1.6, u.size + 6, 3.2);
        ctx.fillStyle = u.kind === 'hero' ? '#f5efe0' : '#cfd5cc';
        ctx.beginPath(); ctx.arc(0, 0, u.size * 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();

      // Clean dynamic HP bar
      const bw = u.kind === 'base' ? 56 : (u.kind === 'tower' ? 38 : (u.kind === 'hero' ? 30 : 18));
      const by = u.y - u.size - 10;
      ctx.fillStyle = '#111'; ctx.fillRect(u.x - bw / 2 - 1, by - 1, bw + 2, 6);
      ctx.fillStyle = u.team === 0 ? '#46c770' : '#e05543';
      ctx.fillRect(u.x - bw / 2, by, bw * clamp(u.hp / u.maxHp, 0, 1), 4);
      if (u.kind === 'hero') {
        ctx.fillStyle = '#f2ede0'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(`${u.name} L${u.level}`, u.x, by - 3);
      }
      if (u.buffs.stun > 0) {
        ctx.strokeStyle = '#5ee6ff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(u.x, u.y, u.size + 3, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // Shots & FX
    for (const s of shots) {
      ctx.fillStyle = s.col;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.splash ? 5 : 3.2, 0, Math.PI * 2); ctx.fill();
    }
    for (const f of fx) {
      const a = f.life / f.max;
      if (f.kind === 'ring') {
        ctx.strokeStyle = f.col; ctx.globalAlpha = a; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1.2 - a * 0.6), 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = f.col; ctx.globalAlpha = a * 0.8;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1.25 - a * 0.4), 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();

    if (state === 'play' || state === 'pause') drawHUD(ctrl);
  }

  function drawHUD(ctrl) {
    // Top bar
    ctx.fillStyle = 'rgba(18, 24, 19, 0.88)';
    ctx.fillRect(0, 0, W, 30);
    ctx.strokeStyle = '#47574a'; ctx.strokeRect(0, 0, W, 30);
    ctx.fillStyle = '#e5b84b'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left';
    const mm = Math.floor(elapsed / 60), ss = String(Math.floor(elapsed % 60)).padStart(2, '0');
    ctx.fillText(`TIME ${mm}:${ss}   GOLD $${gold}   K/D ${stats.kills}/${stats.deaths}   TOWERS ${stats.towers}`, 12, 19);
    ctx.fillStyle = '#9fd1aa'; ctx.textAlign = 'right';
    ctx.fillText(`[Esc] 暂停 · WAVE ${Math.ceil(waveTimer)}s`, W - 12, 19);

    // Bottom Squad + Skill Panel
    ctx.fillStyle = 'rgba(18, 24, 19, 0.90)';
    ctx.fillRect(0, H - 62, W - 126, 62);
    ctx.strokeStyle = '#47574a'; ctx.strokeRect(0, H - 62, W - 126, 62);

    const pHeroes = units.filter((u) => u.kind === 'hero' && u.team === 0).sort((a, b) => a.slot - b.slot);
    pHeroes.forEach((h, i) => {
      const bx = 8 + i * 74;
      ctx.fillStyle = h === ctrl ? '#2d3b2f' : '#1b221c';
      ctx.fillRect(bx, H - 54, 68, 46);
      ctx.strokeStyle = h === ctrl ? '#e5b84b' : '#3e4c41';
      ctx.strokeRect(bx, H - 54, 68, 46);
      ctx.fillStyle = h.color; ctx.fillRect(bx + 5, H - 48, 8, 8);
      ctx.fillStyle = '#f0ebd9'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`[${i + 1}] ${h.name}`, bx + 16, H - 40);
      ctx.fillStyle = '#111'; ctx.fillRect(bx + 5, H - 30, 58, 7);
      ctx.fillStyle = '#46c770'; ctx.fillRect(bx + 5, H - 30, 58 * clamp(h.hp / h.maxHp, 0, 1), 7);
      ctx.fillStyle = '#b9c4ba'; ctx.font = '9px monospace';
      ctx.fillText(h.respawn > 0 ? `REV ${Math.ceil(h.respawn)}s` : `LV${h.level} HP${Math.ceil(h.hp)}`, bx + 5, H - 13);
    });

    if (ctrl) {
      const keyLbl = ['Q', 'F', 'E'];
      ctrl.skills.forEach((sk, idx) => {
        const def = data.skills[sk.id];
        const sx = 248 + idx * 106;
        ctx.fillStyle = sk.cd > 0 ? '#1b211c' : (def.type === 'passive' ? '#222b2f' : '#2e3824');
        ctx.fillRect(sx, H - 54, 98, 46);
        ctx.strokeStyle = sk.cd > 0 ? '#444e46' : '#c99b38';
        ctx.strokeRect(sx, H - 54, 98, 46);
        ctx.fillStyle = '#f2c761'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left';
        ctx.fillText(`[${keyLbl[idx]}] ${def.name}`, sx + 6, H - 37);
        ctx.fillStyle = '#cad3cb'; ctx.font = '10px monospace';
        ctx.fillText(def.type === 'passive' ? `L${sk.lvl} · UP $80` : (sk.cd > 0 ? `CD ${Math.ceil(sk.cd)}s` : 'READY'), sx + 6, H - 19);
      });
    }

    // Bottom-right MiniMap
    const mx = W - 118, my = H - 108, mw = 110, mh = 100;
    ctx.fillStyle = 'rgba(18, 25, 19, 0.92)'; ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = '#607363'; ctx.strokeRect(mx, my, mw, mh);
    ctx.strokeStyle = '#6d6247'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(mx + 8, my + mh - 8); ctx.lineTo(mx + mw - 8, my + 8); ctx.stroke();
    ctx.lineWidth = 1;
    for (const u of units) {
      if (u.respawn > 0) continue;
      const px = mx + (u.x / WORLD_W) * mw, py = my + (u.y / WORLD_H) * mh;
      ctx.fillStyle = u.team === 0 ? (u === ctrl ? '#f2c761' : '#4da6ff') : '#e65242';
      const s = u.kind === 'base' ? 6 : (u.kind === 'tower' ? 4 : (u.kind === 'hero' ? 3.5 : 2));
      ctx.fillRect(px - s / 2, py - s / 2, s, s);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.strokeRect(mx + (cam.x / WORLD_W) * mw, my + (cam.y / WORLD_H) * mh, (W / WORLD_W) * mw, (H / WORLD_H) * mh);
  }

  function handlePointer(e) {
    if (state !== 'play') return;
    const rect = canvas.getBoundingClientRect();
    const cx = (e.clientX - rect.left) * (W / rect.width);
    const cy = (e.clientY - rect.top) * (H / rect.height);
    // Minimap click pans/moves
    const mx = W - 118, my = H - 108;
    const wx = (cx >= mx && cx <= mx + 110 && cy >= my && cy <= my + 100)
      ? ((cx - mx) / 110) * WORLD_W
      : cx + cam.x;
    const wy = (cx >= mx && cx <= mx + 110 && cy >= my && cy <= my + 100)
      ? ((cy - my) / 100) * WORLD_H
      : cy + cam.y;
    const ctrl = activeHero();
    if (ctrl) {
      ctrl.movePt = { x: clamp(wx, 35, WORLD_W - 35), y: clamp(wy, 35, WORLD_H - 35) };
      pings.push({ x: ctrl.movePt.x, y: ctrl.movePt.y, life: 0.7 });
      sound.play('click', 0.25, 140);
    }
  }
  canvas.addEventListener('mousedown', (e) => { e.preventDefault(); handlePointer(e); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (state === 'play') {
      if (e.code === 'Digit1') activeSlot = 0;
      else if (e.code === 'Digit2') activeSlot = 1;
      else if (e.code === 'Digit3') activeSlot = 2;
      else if (e.code === 'KeyQ') { const h = activeHero(); if (h) triggerSkill(h, 0); }
      else if (e.code === 'KeyE') { const h = activeHero(); if (h) triggerSkill(h, 2); }
      else if (e.code === 'KeyF') { const h = activeHero(); if (h) triggerSkill(h, 1); }
      else if (e.code === 'Escape' || e.code === 'KeyP') { state = 'pause'; renderPause(); }
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) {
      state = 'play'; overlay.innerHTML = '';
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  // Loop
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
    draw();
    requestAnimationFrame(loop);
  }
  renderMenu();
  requestAnimationFrame(loop);
  return { getState: () => ({ state, mode, gold, stats, hero: activeHero()?.name }) };
}

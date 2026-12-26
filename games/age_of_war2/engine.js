import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 720, H = 480, FLOOR = 415;

const AGES = [
  { name: '原始时代', xpNeed: 180, col: '#a16207', turretCost: 110, turretDmg: 16, special: '天降陨石雨', units: [
    { name: '棒槌原始人', cost: 20, hp: 55, dmg: 12, rng: 26, spd: 58, col: '#d97706' },
    { name: '投石手', cost: 35, hp: 40, dmg: 11, rng: 125, spd: 54, col: '#eab308', ranged: true },
    { name: '恐龙骑士', cost: 90, hp: 165, dmg: 28, rng: 34, spd: 66, col: '#65a30d', big: true },
  ] },
  { name: '埃及古国', xpNeed: 480, col: '#ca8a04', turretCost: 220, turretDmg: 28, special: '太阳神烈焰', units: [
    { name: '阿努比斯卫士', cost: 45, hp: 115, dmg: 22, rng: 30, spd: 64, col: '#f59e0b' },
    { name: '沙漠弓箭手', cost: 70, hp: 82, dmg: 20, rng: 155, spd: 58, col: '#fde047', ranged: true },
    { name: '黄金战车', cost: 180, hp: 310, dmg: 46, rng: 38, spd: 72, col: '#ea580c', big: true },
  ] },
  { name: '中世纪王国', xpNeed: 1050, col: '#475569', turretCost: 420, turretDmg: 46, special: '箭雨齐射', units: [
    { name: '十字军剑士', cost: 90, hp: 220, dmg: 38, rng: 30, spd: 64, col: '#94a3b8' },
    { name: '长弓射手', cost: 130, hp: 150, dmg: 34, rng: 175, spd: 60, col: '#38bdf8', ranged: true },
    { name: '重装圣骑士', cost: 340, hp: 560, dmg: 76, rng: 40, spd: 74, col: '#e2e8f0', big: true },
  ] },
  { name: '现代战争', xpNeed: 2100, col: '#166534', turretCost: 750, turretDmg: 78, special: '轰炸机地毯轰炸', units: [
    { name: '特种步兵', cost: 170, hp: 380, dmg: 64, rng: 130, spd: 68, col: '#22c55e', ranged: true },
    { name: '狙击榴弹兵', cost: 260, hp: 310, dmg: 78, rng: 205, spd: 62, col: '#15803d', ranged: true },
    { name: '主战坦克', cost: 680, hp: 1100, dmg: 145, rng: 150, spd: 56, col: '#4d7c0f', ranged: true, big: true },
  ] },
  { name: '未来机甲', xpNeed: 999999, col: '#0284c7', turretCost: 1300, turretDmg: 135, special: '轨道离子激光', units: [
    { name: '脉冲陆战队员', cost: 320, hp: 680, dmg: 110, rng: 165, spd: 74, col: '#38bdf8', ranged: true },
    { name: '等离子炮手', cost: 480, hp: 560, dmg: 140, rng: 230, spd: 68, col: '#0ea5e9', ranged: true },
    { name: '泰坦超级机甲', cost: 1350, hp: 2300, dmg: 260, rng: 190, spd: 60, col: '#f59e0b', ranged: true, big: true },
  ] },
];

export async function startAgeOfWar2({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  wireLauncherChrome();
  const sfx = new SoundBank('assets/audio');
  try {
    const manifest = await (await fetch('data/sounds.json?v=1')).json();
    await sfx.loadAll(manifest);
  } catch {}
  audioBtn.onclick = () => {
    sfx.muted = !sfx.muted;
    audioBtn.textContent = sfx.muted ? '🔇 静音' : '🔊 音效开';
  };

  let state = 'title', diff = 1, richMode = false;
  let gold = 175, xp = 0, pAge = 0, eAge = 0, pBase = 600, pMax = 600, eBase = 600, eMax = 600;
  let pTurret = 0, eTurret = 0, pTurCd = 0, eTurCd = 0, specCd = 0, eSpawnT = 1.5, eAgeT = 0;
  let units = [], projs = [], particles = [];

  unlockBtn.onclick = () => {
    richMode = !richMode;
    if (richMode) { gold += 4000; xp += 3000; }
    unlockBtn.textContent = richMode ? '⚡ 无限金币经验' : '🔒 经典模式';
  };

  function startMatch(d) {
    diff = d; gold = richMode ? 4175 : 175; xp = richMode ? 3000 : 0;
    pAge = 0; eAge = 0; pBase = 600; pMax = 600; eBase = 600 + d * 150; eMax = eBase;
    pTurret = 0; eTurret = 0; specCd = 0; eSpawnT = 2.0; eAgeT = 0;
    units = []; projs = []; particles = [];
    overlay.innerHTML = ''; state = 'play';
    sfx.play('super', 0.45);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>AGE OF WAR 2 · 战争进化史 2</h2>
        <div class="ag-sub">原始 → 埃及 → 中世纪 → 现代 → 未来机甲 · 五大文明对推</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="aw-n">普通 NORMAL</button>
          <button class="ag-btn amber" id="aw-h">困难 HARD</button>
          <button class="ag-btn" id="aw-i">噩梦 IMPOSSIBLE</button>
        </div>
        <div class="ag-hint">点击上方操作栏或按 [1/2/3] 出兵 · [4] 建/升基地炮台 · [E] 文明进化 · [Space] 全屏时代绝招</div>
      </div>`;
    overlay.querySelector('#aw-n').onclick = () => startMatch(0);
    overlay.querySelector('#aw-h').onclick = () => startMatch(1);
    overlay.querySelector('#aw-i').onclick = () => startMatch(2);
  }

  function spawnUnit(team, ageIdx, slot) {
    const def = AGES[ageIdx].units[slot];
    if (team === 1) {
      if (gold < def.cost) return;
      gold -= def.cost; sfx.play('click', 0.35);
    }
    units.push({
      team, def, age: ageIdx, x: team === 1 ? 82 : W - 82,
      hp: def.hp * (team === 2 ? 1 + diff * 0.12 : 1),
      maxHp: def.hp * (team === 2 ? 1 + diff * 0.12 : 1),
      cd: 0,
    });
  }

  function buyTurret() {
    const cost = AGES[pAge].turretCost;
    if (gold >= cost && pTurret < pAge + 1) {
      gold -= cost; pTurret = pAge + 1; sfx.play('coin', 0.45);
    }
  }

  function evolveAge() {
    if (pAge < AGES.length - 1 && xp >= AGES[pAge].xpNeed) {
      pAge += 1; pMax += 400; pBase = Math.min(pMax, pBase + 400);
      sfx.play('win', 0.55);
      for (let i = 0; i < 24; i++) particles.push({ x: 55 + rand(-30, 30), y: FLOOR - rand(10, 90), vx: rand(-80, 80), vy: rand(-140, -20), life: 0.6, col: '#fde047', r: 4 });
    }
  }

  function castSpecial() {
    if (specCd > 0) return;
    specCd = 22;
    sfx.play('boom', 0.6);
    const dmg = 95 * (pAge + 1);
    for (let i = 0; i < 14; i++) {
      projs.push({ team: 1, x: 110 + i * 42, y: 20 - i * 18, vx: rand(-20, 20), vy: 430, dmg, splash: 55, col: '#f97316' });
    }
  }

  canvas.addEventListener('click', (e) => {
    if (state !== 'play') return;
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (W / r.width), my = (e.clientY - r.top) * (H / r.height);
    if (my > 8 && my < 64) {
      if (mx > 12 && mx < 126) spawnUnit(1, pAge, 0);
      else if (mx > 134 && mx < 248) spawnUnit(1, pAge, 1);
      else if (mx > 256 && mx < 370) spawnUnit(1, pAge, 2);
      else if (mx > 382 && mx < 484) buyTurret();
      else if (mx > 494 && mx < 596) evolveAge();
      else if (mx > 606 && mx < 708) castSpecial();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (state !== 'play') return;
    if (e.code === 'Digit1') spawnUnit(1, pAge, 0);
    if (e.code === 'Digit2') spawnUnit(1, pAge, 1);
    if (e.code === 'Digit3') spawnUnit(1, pAge, 2);
    if (e.code === 'Digit4') buyTurret();
    if (e.code === 'KeyE') evolveAge();
    if (e.code === 'Space') { e.preventDefault(); castSpecial(); }
    if (e.code === 'Escape') showTitle();
  });

  function step(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (state !== 'play') return;

    gold += (5 + pAge * 4) * dt;
    if (specCd > 0) specCd = Math.max(0, specCd - dt);
    eAgeT += dt;
    if (eAge < AGES.length - 1 && eAgeT > (38 - diff * 6)) {
      eAgeT = 0; eAge += 1; eMax += 400; eBase += 350; eTurret = eAge;
    }

    // Enemy spawner
    eSpawnT -= dt;
    if (eSpawnT <= 0) {
      eSpawnT = clamp(3.4 - diff * 0.55 - eAge * 0.15, 1.35, 3.4);
      const r = Math.random();
      spawnUnit(2, eAge, r < 0.5 ? 0 : r < 0.82 ? 1 : 2);
    }

    // Base turrets
    if (pTurret > 0) {
      pTurCd -= dt;
      const foe = units.find((u) => u.team === 2 && u.x < 340);
      if (pTurCd <= 0 && foe) {
        pTurCd = 1.05;
        projs.push({ team: 1, x: 64, y: FLOOR - 68, vx: 380, vy: (foe.x - 64) > 0 ? 90 : 0, dmg: AGES[pTurret - 1].turretDmg, col: '#fde047' });
      }
    }
    if (eTurret > 0) {
      eTurCd -= dt;
      const foe = units.find((u) => u.team === 1 && u.x > W - 340);
      if (eTurCd <= 0 && foe) {
        eTurCd = 1.15;
        projs.push({ team: 2, x: W - 64, y: FLOOR - 68, vx: -380, vy: 90, dmg: AGES[eTurret - 1].turretDmg, col: '#fb7185' });
      }
    }

    // Units combat & marching
    for (let i = units.length - 1; i >= 0; i--) {
      const u = units[i];
      if (u.hp <= 0) {
        if (u.team === 2) { gold += Math.round(u.def.cost * 1.25); xp += Math.round(u.def.cost * 1.45); }
        for (let k = 0; k < 6; k++) particles.push({ x: u.x, y: FLOOR - 20, vx: rand(-90, 90), vy: rand(-120, -20), life: 0.35, col: '#f97316', r: 3 });
        sfx.play('hit', 0.2, 70);
        units.splice(i, 1); continue;
      }
      if (u.cd > 0) u.cd -= dt;
      const dir = u.team === 1 ? 1 : -1;
      // Find closest foe in front
      let foe = null, bestDx = 9999;
      for (const o of units) {
        if (o.team === u.team || o.hp <= 0) continue;
        const dx = (o.x - u.x) * dir;
        if (dx >= -8 && dx < bestDx) { bestDx = dx; foe = o; }
      }
      const baseDx = u.team === 1 ? (W - 64) - u.x : u.x - 64;
      const targetBase = baseDx < bestDx && baseDx <= u.def.rng;
      if (foe && bestDx <= u.def.rng) {
        if (u.cd <= 0) {
          u.cd = 0.85;
          if (u.def.ranged) projs.push({ team: u.team, x: u.x + dir * 14, y: FLOOR - 22, vx: dir * 340, vy: 0, dmg: u.def.dmg, col: u.team === 1 ? '#fde047' : '#fb7185' });
          else foe.hp -= u.def.dmg;
        }
      } else if (targetBase) {
        if (u.cd <= 0) {
          u.cd = 0.9;
          if (u.team === 1) eBase -= u.def.dmg; else pBase -= u.def.dmg;
          sfx.play('hit', 0.22, 90);
        }
      } else {
        // Queue spacing behind friendly unit ahead
        const blockedAlly = units.some((a) => a !== u && a.team === u.team && (a.x - u.x) * dir > 0 && (a.x - u.x) * dir < 26);
        if (!blockedAlly) u.x += dir * u.def.spd * dt;
      }
    }

    // Projectiles
    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      pr.x += pr.vx * dt; pr.y += pr.vy * dt;
      let hit = pr.y >= FLOOR || pr.x < 10 || pr.x > W - 10;
      if (pr.splash && pr.y >= FLOOR - 6) {
        for (const u of units) if (u.team !== pr.team && Math.abs(u.x - pr.x) < pr.splash) u.hp -= pr.dmg;
        for (let k = 0; k < 6; k++) particles.push({ x: pr.x, y: FLOOR - 6, vx: rand(-90, 90), vy: rand(-140, -30), life: 0.35, col: '#f97316', r: 4 });
        hit = true;
      } else {
        for (const u of units) {
          if (u.team !== pr.team && Math.abs(u.x - pr.x) < 16 && pr.y > FLOOR - 46) { u.hp -= pr.dmg; hit = true; break; }
        }
      }
      if (hit) projs.splice(i, 1);
    }

    if (pBase <= 0 || eBase <= 0) {
      const won = eBase <= 0;
      state = 'over'; sfx.play(won ? 'win' : 'lose', 0.6);
      overlay.innerHTML = `<div class="ag-panel"><h2>${won ? '🏆 文明胜利 · 摧毁敌方基地!' : '基地陷落 · DEFEAT'}</h2><div class="ag-sub">我方时代：${AGES[pAge].name} vs 敌方：${AGES[eAge].name}</div><div class="ag-row"><button class="ag-btn primary" id="aw-re">再来一战</button><button class="ag-btn" id="aw-home">选择难度</button></div></div>`;
      overlay.querySelector('#aw-re').onclick = () => startMatch(diff);
      overlay.querySelector('#aw-home').onclick = showTitle;
    }
  }

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, FLOOR);
    sky.addColorStop(0, '#1e293b'); sky.addColorStop(1, '#574232');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, FLOOR);
    ctx.fillStyle = '#3b4a26'; ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = '#65a30d'; ctx.fillRect(0, FLOOR, W, 5);

    // Bases
    drawBase(12, AGES[pAge].col, pBase, pMax, pTurret, true);
    drawBase(W - 76, AGES[eAge].col, eBase, eMax, eTurret, false);

    // Units
    for (const u of units) {
      const h = u.def.big ? 38 : 26, w = u.def.big ? 24 : 14;
      ctx.fillStyle = u.def.col; ctx.fillRect(u.x - w / 2, FLOOR - h, w, h);
      ctx.strokeStyle = u.team === 1 ? '#38bdf8' : '#ef4444'; ctx.lineWidth = 2; ctx.strokeRect(u.x - w / 2, FLOOR - h, w, h);
      ctx.fillStyle = '#111'; ctx.fillRect(u.x - 14, FLOOR - h - 8, 28, 4);
      ctx.fillStyle = u.team === 1 ? '#22c55e' : '#ef4444';
      ctx.fillRect(u.x - 14, FLOOR - h - 8, 28 * clamp(u.hp / u.maxHp, 0, 1), 4);
    }

    for (const pr of projs) { ctx.fillStyle = pr.col; ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.splash ? 7 : 3.5, 0, Math.PI * 2); ctx.fill(); }
    for (const pt of particles) { ctx.fillStyle = pt.col; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill(); }

    // Top Command Bar
    ctx.fillStyle = 'rgba(18,14,10,0.9)'; ctx.fillRect(0, 0, W, 94);
    const age = AGES[pAge];
    age.units.forEach((u, i) => {
      const bx = 12 + i * 122, ok = gold >= u.cost;
      ctx.fillStyle = ok ? '#33281b' : '#1b1714'; ctx.fillRect(bx, 8, 114, 54);
      ctx.strokeStyle = ok ? '#fcd34d' : '#44403c'; ctx.strokeRect(bx, 8, 114, 54);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`[${i + 1}] ${u.name}`, bx + 57, 28);
      ctx.fillStyle = ok ? '#fde047' : '#9ca3af'; ctx.fillText(`$${u.cost}`, bx + 57, 48);
    });
    const canTur = pTurret < pAge + 1 && gold >= age.turretCost;
    drawTopBtn(382, 8, 102, 54, `[4] 炮塔`, pTurret >= pAge + 1 ? '已装满' : `$${age.turretCost}`, canTur);
    const canEvo = pAge < AGES.length - 1 && xp >= age.xpNeed;
    drawTopBtn(494, 8, 102, 54, `[E] 进化`, pAge >= 4 ? '终极时代' : `${xp}/${age.xpNeed}XP`, canEvo);
    drawTopBtn(606, 8, 102, 54, `[Space] 绝招`, specCd <= 0 ? age.special.slice(0, 5) : `${Math.ceil(specCd)}s`, specCd <= 0);

    ctx.fillStyle = '#fcd34d'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`💰 金币 ${Math.floor(gold)}   ✨ 经验 ${xp}   当前文明：${age.name} (敌方：${AGES[eAge].name})`, 14, 82);
  }

  function drawTopBtn(x, y, w, h, t1, t2, active) {
    ctx.fillStyle = active ? '#b45309' : '#1f1b17'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = active ? '#fcd34d' : '#44403c'; ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(t1, x + w / 2, y + 22);
    ctx.fillStyle = '#fde68a'; ctx.font = '10px sans-serif'; ctx.fillText(t2, x + w / 2, y + 42);
  }

  function drawBase(x, col, hp, maxHp, turret, isPlayer) {
    ctx.fillStyle = col; ctx.fillRect(x, FLOOR - 96, 64, 96);
    ctx.strokeStyle = isPlayer ? '#38bdf8' : '#ef4444'; ctx.lineWidth = 2; ctx.strokeRect(x, FLOOR - 96, 64, 96);
    if (turret > 0) {
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(isPlayer ? x + 48 : x - 12, FLOOR - 74, 28, 10);
    }
    ctx.fillStyle = '#111'; ctx.fillRect(x, FLOOR - 110, 64, 8);
    ctx.fillStyle = isPlayer ? '#22c55e' : '#ef4444'; ctx.fillRect(x, FLOOR - 110, 64 * clamp(hp / maxHp, 0, 1), 8);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, pAge, eAge, gold: Math.floor(gold), pBase, eBase }), showTitle };
}

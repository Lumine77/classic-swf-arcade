import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 600, H = 400, FLOOR = 338, WORLD_W = 1280;

const UNITS = [
  { id: 'miner', name: '矿工', cost: 100, hp: 50, dmg: 6, rng: 18, spd: 68, col: '#eab308' },
  { id: 'sword', name: '剑士', cost: 125, hp: 90, dmg: 18, rng: 24, spd: 92, col: '#38bdf8' },
  { id: 'arch', name: '弓箭手', cost: 250, hp: 65, dmg: 20, rng: 175, spd: 76, col: '#22c55e', ranged: true },
  { id: 'spear', name: '矛士', cost: 400, hp: 230, dmg: 30, rng: 34, spd: 70, col: '#f97316', shield: true },
  { id: 'giant', name: '巨人', cost: 900, hp: 620, dmg: 78, rng: 46, spd: 44, col: '#b45309', big: true },
];

const NATIONS = [
  { name: '第 1 关 · 伏击林地', enemyRate: 5.5, statueHp: 750, enemyPool: [1, 1, 2] },
  { name: '第 2 关 · 弓箭手帝国', enemyRate: 4.5, statueHp: 950, enemyPool: [1, 2, 2, 3] },
  { name: '第 3 关 · 斯巴达矛士团', enemyRate: 3.8, statueHp: 1250, enemyPool: [1, 2, 3, 3, 4] },
  { name: '第 4 关 · 混沌终极雕像', enemyRate: 3.2, statueHp: 1600, enemyPool: [1, 2, 3, 4] },
];

export async function startStickWar({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', nationIdx = 0, richMode = false, gold = 300, stance = 'defend', camX = 0;
  let pStatue = 1000, pMax = 1000, eStatue = 750, eMax = 750, eSpawnT = 2.5;
  let army = [], arrows = [], particles = [];
  const keys = {};

  unlockBtn.onclick = () => {
    richMode = !richMode;
    if (richMode) gold += 3000;
    unlockBtn.textContent = richMode ? '⚡ 无限金矿' : '🔒 经典模式';
  };

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (state !== 'play') return;
    if (e.code === 'Digit1') train(1, 0);
    if (e.code === 'Digit2') train(1, 1);
    if (e.code === 'Digit3') train(1, 2);
    if (e.code === 'Digit4') train(1, 3);
    if (e.code === 'Digit5') train(1, 4);
    if (e.code === 'KeyZ') { stance = 'garrison'; sfx.play('click', 0.35); }
    if (e.code === 'KeyX') { stance = 'defend'; sfx.play('click', 0.35); }
    if (e.code === 'KeyC') { stance = 'attack'; sfx.play('super', 0.35); }
    if (e.code === 'Escape') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function startNation(idx) {
    nationIdx = idx;
    const nat = NATIONS[idx];
    gold = richMode ? 3300 : 320; stance = 'defend'; camX = 0;
    pStatue = 1000; pMax = 1000; eStatue = nat.statueHp; eMax = nat.statueHp; eSpawnT = 3.0;
    army = []; arrows = []; particles = [];
    train(1, 0, true); train(1, 0, true); train(2, 0, true); train(2, 1, true);
    overlay.innerHTML = ''; state = 'play';
    sfx.play('super', 0.45);
  }

  function showTitle() {
    state = 'title';
    const btns = NATIONS.map((n, i) => `<button class="ag-btn ${i === nationIdx ? 'primary' : ''}" data-ni="${i}" style="font-size:11px;">${n.name}</button>`).join('');
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(520px,94%);">
        <h2>STICK WAR · 火柴人战争</h2>
        <div class="ag-sub">矿工采金经济 · 剑士/弓箭/矛士/巨人军团 · 三档战术阵型摧毁敌雕像</div>
        <div class="ag-grid" style="grid-template-columns:1fr 1fr;margin-bottom:10px;">${btns}</div>
        <div class="ag-row"><button class="ag-btn primary" id="sw-go">开始征战 PLAY</button></div>
        <div class="ag-hint">顶部按钮或 [1-5] 招募兵种 · [Z] 撤守 · [X] 防御 · [C] 全军总攻 · A/D 移动战场视角</div>
      </div>`;
    overlay.querySelectorAll('[data-ni]').forEach((b) => { b.onclick = () => { nationIdx = Number(b.dataset.ni); showTitle(); }; });
    overlay.querySelector('#sw-go').onclick = () => startNation(nationIdx);
  }

  function train(team, idx, free = false) {
    const def = UNITS[idx];
    if (team === 1 && !free) {
      if (gold < def.cost) return;
      if (army.filter((u) => u.team === 1).length >= 22) return;
      gold -= def.cost; sfx.play('coin', 0.35);
    }
    army.push({
      team, def, x: team === 1 ? 115 + rand(-10, 15) : WORLD_W - 115 + rand(-15, 10),
      hp: def.hp, maxHp: def.hp, cd: 0, mineT: 0, carry: 0,
    });
  }

  canvas.addEventListener('click', (e) => {
    if (state !== 'play') return;
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (W / r.width), my = (e.clientY - r.top) * (H / r.height);
    if (my >= 6 && my <= 46) {
      for (let i = 0; i < 5; i++) {
        const bx = 8 + i * 74;
        if (mx >= bx && mx <= bx + 70) { train(1, i); return; }
      }
      if (mx >= 394 && mx <= 456) { stance = 'garrison'; sfx.play('click', 0.35); return; }
      if (mx >= 462 && mx <= 524) { stance = 'defend'; sfx.play('click', 0.35); return; }
      if (mx >= 530 && mx <= 592) { stance = 'attack'; sfx.play('super', 0.35); return; }
    }
  });

  function step(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (state !== 'play') return;

    // Camera pan
    const pan = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (pan !== 0) camX = clamp(camX + pan * 360 * dt, 0, WORLD_W - W);
    else {
      // Auto-follow frontline slightly
      const pUnits = army.filter((u) => u.team === 1 && u.def.id !== 'miner');
      if (pUnits.length) {
        const front = Math.max(...pUnits.map((u) => u.x));
        camX += (clamp(front - W * 0.45, 0, WORLD_W - W) - camX) * Math.min(1, dt * 1.4);
      }
    }

    // Enemy AI recruitment
    const nat = NATIONS[nationIdx];
    eSpawnT -= dt;
    if (eSpawnT <= 0 && army.filter((u) => u.team === 2).length < 18) {
      eSpawnT = nat.enemyRate;
      const pick = nat.enemyPool[Math.floor(Math.random() * nat.enemyPool.length)];
      train(2, pick, true);
    }

    // Units logic
    for (let i = army.length - 1; i >= 0; i--) {
      const u = army[i];
      if (u.hp <= 0) {
        if (u.team === 2) gold += Math.round(u.def.cost * 0.35);
        for (let k = 0; k < 6; k++) particles.push({ x: u.x, y: FLOOR - 18, vx: rand(-80, 80), vy: rand(-110, -20), life: 0.35, col: '#ef4444' });
        army.splice(i, 1); continue;
      }
      if (u.cd > 0) u.cd -= dt;

      // Miners gather gold between mine & statue
      if (u.def.id === 'miner') {
        const mineX = u.team === 1 ? 235 : WORLD_W - 235;
        const baseX = u.team === 1 ? 95 : WORLD_W - 95;
        const retreat = u.team === 1 && stance === 'garrison';
        if (retreat) {
          if (Math.abs(u.x - baseX) > 6) u.x += Math.sign(baseX - u.x) * u.def.spd * dt;
        } else if (u.carry === 0) {
          if (Math.abs(u.x - mineX) > 10) u.x += Math.sign(mineX - u.x) * u.def.spd * dt;
          else { u.mineT += dt; if (u.mineT >= 2.2) { u.mineT = 0; u.carry = 35; } }
        } else {
          if (Math.abs(u.x - baseX) > 10) u.x += Math.sign(baseX - u.x) * u.def.spd * dt;
          else { if (u.team === 1) gold += u.carry; u.carry = 0; }
        }
        continue;
      }

      const dir = u.team === 1 ? 1 : -1;
      let foe = null, bestD = 9999;
      for (const o of army) {
        if (o.team === u.team || o.hp <= 0) continue;
        const d = Math.abs(o.x - u.x);
        if (d < bestD) { bestD = d; foe = o; }
      }
      const enemyStatueX = u.team === 1 ? WORLD_W - 72 : 72;
      const distStatue = Math.abs(enemyStatueX - u.x);

      if (u.team === 1 && stance === 'garrison') {
        if (u.x > 140) u.x -= u.def.spd * dt;
        continue;
      }
      const defendLine = 385;
      if (u.team === 1 && stance === 'defend' && (!foe || bestD > 210) && u.x > defendLine) {
        u.x -= u.def.spd * dt; continue;
      }

      if (foe && bestD <= u.def.rng) {
        if (u.cd <= 0) {
          u.cd = u.def.ranged ? 1.15 : 0.78;
          if (u.def.ranged) arrows.push({ team: u.team, x: u.x, y: FLOOR - 26, vx: Math.sign(foe.x - u.x) * 360, vy: -55, dmg: u.def.dmg });
          else { foe.hp -= u.def.dmg * (foe.def.shield ? 0.72 : 1); sfx.play('hit', 0.16, 90); }
        }
      } else if (distStatue <= u.def.rng + 18) {
        if (u.cd <= 0) {
          u.cd = 0.85;
          if (u.team === 1) eStatue -= u.def.dmg; else pStatue -= u.def.dmg;
          sfx.play('hit', 0.22, 90);
        }
      } else {
        if (u.team === 1 && stance === 'defend' && !foe && u.x >= defendLine - 15) continue;
        const targetX = foe && bestD < 260 ? foe.x : enemyStatueX;
        u.x += Math.sign(targetX - u.x) * u.def.spd * dt;
      }
    }

    // Arrows
    for (let i = arrows.length - 1; i >= 0; i--) {
      const a = arrows[i];
      a.vy += 170 * dt; a.x += a.vx * dt; a.y += a.vy * dt;
      let hit = a.y >= FLOOR;
      for (const u of army) {
        if (u.team !== a.team && Math.abs(u.x - a.x) < 14 && a.y > FLOOR - 42) { u.hp -= a.dmg; hit = true; break; }
      }
      if (!hit && a.team === 1 && a.x > WORLD_W - 88) { eStatue -= a.dmg * 0.7; hit = true; }
      if (!hit && a.team === 2 && a.x < 88) { pStatue -= a.dmg * 0.7; hit = true; }
      if (hit) arrows.splice(i, 1);
    }

    if (pStatue <= 0 || eStatue <= 0) {
      const won = eStatue <= 0;
      state = 'over'; sfx.play(won ? 'win' : 'lose', 0.6);
      overlay.innerHTML = `<div class="ag-panel"><h2>${won ? '🏆 雕像摧毁 · 秩序帝国胜利!' : '雕像崩塌 · 战败撤退'}</h2><div class="ag-sub">${NATIONS[nationIdx].name}</div><div class="ag-row">${won && nationIdx < NATIONS.length - 1 ? '<button class="ag-btn primary" id="sw-nxt">征服下一国</button>' : ''}<button class="ag-btn amber" id="sw-re">再战本关</button><button class="ag-btn" id="sw-home">选关</button></div></div>`;
      const nxt = overlay.querySelector('#sw-nxt');
      if (nxt) nxt.onclick = () => startNation(nationIdx + 1);
      overlay.querySelector('#sw-re').onclick = () => startNation(nationIdx);
      overlay.querySelector('#sw-home').onclick = showTitle;
    }
  }

  function draw() {
    const g = ctx.createLinearGradient(0, 0, 0, FLOOR);
    g.addColorStop(0, '#473a2c'); g.addColorStop(1, '#a68964');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, FLOOR);
    ctx.fillStyle = '#5c4a32'; ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = '#856b46'; ctx.fillRect(0, FLOOR, W, 4);

    // Gold veins
    [235, WORLD_W - 235].forEach((gx) => {
      const sx = gx - camX;
      ctx.fillStyle = '#78716c'; ctx.beginPath(); ctx.arc(sx, FLOOR - 10, 18, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#facc15'; ctx.fillRect(sx - 8, FLOOR - 16, 6, 6); ctx.fillRect(sx + 3, FLOOR - 12, 6, 6);
    });

    // Statues
    drawStatue(72 - camX, pStatue, pMax, '#38bdf8', '秩序雕像');
    drawStatue(WORLD_W - 72 - camX, eStatue, eMax, '#dc2626', '混沌雕像');

    // Stick army
    for (const u of army) {
      const sx = u.x - camX;
      if (sx < -30 || sx > W + 30) continue;
      const sc = u.def.big ? 1.75 : 1;
      ctx.save(); ctx.translate(sx, FLOOR); ctx.scale(sc, sc);
      ctx.strokeStyle = u.team === 1 ? '#111827' : '#7f1d1d'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(-5, 0); ctx.moveTo(0, -12); ctx.lineTo(5, 0); ctx.moveTo(0, -24); ctx.lineTo(0, -12); ctx.stroke();
      ctx.fillStyle = u.team === 1 ? u.def.col : '#dc2626';
      ctx.beginPath(); ctx.arc(0, -29, 5, 0, Math.PI * 2); ctx.fill();
      if (u.carry > 0) { ctx.fillStyle = '#facc15'; ctx.fillRect(-5, -24, 10, 8); }
      ctx.restore();
      ctx.fillStyle = '#111'; ctx.fillRect(sx - 10 * sc, FLOOR - 42 * sc, 20 * sc, 3);
      ctx.fillStyle = u.team === 1 ? '#22c55e' : '#ef4444'; ctx.fillRect(sx - 10 * sc, FLOOR - 42 * sc, 20 * sc * clamp(u.hp / u.maxHp, 0, 1), 3);
    }

    for (const a of arrows) { ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a.x - camX, a.y); ctx.lineTo(a.x - camX - Math.sign(a.vx) * 10, a.y - 3); ctx.stroke(); }
    for (const pt of particles) { ctx.fillStyle = pt.col; ctx.fillRect(pt.x - camX, pt.y, 3, 3); }

    // Top HUD
    ctx.fillStyle = 'rgba(18,15,12,0.92)'; ctx.fillRect(0, 0, W, 68);
    UNITS.forEach((u, i) => {
      const bx = 8 + i * 74, ok = gold >= u.cost;
      ctx.fillStyle = ok ? '#2f271c' : '#1b1714'; ctx.fillRect(bx, 6, 70, 40);
      ctx.strokeStyle = ok ? '#fde68a' : '#44403c'; ctx.strokeRect(bx, 6, 70, 40);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`[${i + 1}]${u.name}`, bx + 35, 22);
      ctx.fillStyle = ok ? '#fde047' : '#9ca3af'; ctx.fillText(`$${u.cost}`, bx + 35, 38);
    });
    [['garrison', '[Z]撤守', 394], ['defend', '[X]防御', 462], ['attack', '[C]总攻', 530]].forEach(([k, lbl, bx]) => {
      ctx.fillStyle = stance === k ? '#d97706' : '#26211c'; ctx.fillRect(bx, 6, 62, 40);
      ctx.strokeStyle = stance === k ? '#fde68a' : '#57534e'; ctx.strokeRect(bx, 6, 62, 40);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(lbl, bx + 31, 30);
    });
    ctx.fillStyle = '#fde68a'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`💰 黄金 ${Math.floor(gold)}   我军 ${army.filter((u) => u.team === 1).length}/22   ${NATIONS[nationIdx].name}`, 10, 62);
  }

  function drawStatue(sx, hp, maxHp, col, label) {
    if (sx < -60 || sx > W + 60) return;
    ctx.fillStyle = '#78716c'; ctx.fillRect(sx - 24, FLOOR - 84, 48, 84);
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(sx, FLOOR - 96, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111'; ctx.fillRect(sx - 30, FLOOR - 122, 60, 7);
    ctx.fillStyle = col; ctx.fillRect(sx - 30, FLOOR - 122, 60 * clamp(hp / maxHp, 0, 1), 7);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(label, sx, FLOOR - 128);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, nationIdx, gold: Math.floor(gold), stance }), showTitle };
}

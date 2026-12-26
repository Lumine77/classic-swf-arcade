import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 960, H = 640, COLS = 12, ROWS = 7, CELL = 72, OX = 48, OY = 64;

const TOWERS = [
  { id: 'bottle', name: '瓶子炮', cost: 100, dmg: 16, rof: 0.42, rng: 145, col: '#22c55e' },
  { id: 'poop', name: '便便减速', cost: 120, dmg: 11, rof: 0.65, rng: 138, col: '#b45309', slow: true },
  { id: 'fan', name: '穿透风扇', cost: 160, dmg: 22, rof: 0.72, rng: 165, col: '#38bdf8', pierce: true },
  { id: 'sun', name: '太阳花', cost: 180, dmg: 26, rof: 1.05, rng: 132, col: '#f97316', aoe: true },
];

const STAGES = [
  {
    name: '天际 01 · 云端牧场',
    path: [[1, 1], [1, 4], [5, 4], [5, 2], [9, 2], [9, 5], [10, 5]],
    props: [[3, 2, 120, 90], [3, 3, 120, 90], [7, 4, 160, 120], [7, 5, 160, 120], [2, 5, 110, 80], [8, 1, 140, 100]],
  },
  {
    name: '天际 02 · 彩虹回廊',
    path: [[0, 2], [4, 2], [4, 5], [7, 5], [7, 1], [11, 1], [11, 4]],
    props: [[2, 3, 140, 100], [2, 4, 140, 100], [5, 2, 160, 120], [9, 3, 180, 140], [9, 4, 180, 140], [6, 3, 150, 110]],
  },
];

export async function startCarrotTD({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', stageIdx = 0, gold = 450, carrotHp = 10, wave = 0, maxWaves = 10, speed = 1, richMode = false;
  let buildType = TOWERS[0], pathSet = new Set(), pathPts = [], towers = [], props = [], mobs = [], projs = [], rings = [];
  let focusProp = null, queue = [], spawnT = 0;

  unlockBtn.onclick = () => {
    richMode = !richMode;
    if (richMode) gold += 3000;
    unlockBtn.textContent = richMode ? '⚡ 无限萝卜币' : '🔒 经典模式';
  };

  const cellCenter = (c, r) => ({ x: OX + c * CELL + CELL / 2, y: OY + r * CELL + CELL / 2 });

  function startStage(idx) {
    stageIdx = idx; gold = richMode ? 3450 : 450; carrotHp = 10; wave = 0; speed = 1;
    towers = []; mobs = []; projs = []; rings = []; focusProp = null; queue = [];
    const st = STAGES[idx];
    pathSet = new Set(); pathPts = [];
    for (let i = 0; i < st.path.length; i++) {
      const [c, r] = st.path[i];
      pathPts.push(cellCenter(c, r));
      if (i > 0) {
        const [pc, pr] = st.path[i - 1];
        const dc = Math.sign(c - pc), dr = Math.sign(r - pr);
        let cc = pc, rr = pr;
        while (true) {
          pathSet.add(`${cc},${rr}`);
          if (cc === c && rr === r) break;
          cc += dc; rr += dr;
        }
      }
    }
    props = st.props.map(([c, r, hp, reward]) => ({ c, r, ...cellCenter(c, r), hp, maxHp: hp, reward }));
    overlay.innerHTML = ''; state = 'play';
    nextWave();
  }

  function nextWave() {
    if (wave >= maxWaves) return;
    wave += 1;
    const cnt = 6 + wave * 2;
    for (let i = 0; i < cnt; i++) {
      const boss = wave === maxWaves && i === cnt - 1;
      const fast = i % 3 === 1;
      queue.push({
        hp: Math.round((boss ? 680 : fast ? 52 : 85) * (1 + (wave - 1) * 0.25)),
        spd: boss ? 46 : fast ? 95 : 64,
        reward: boss ? 200 : 18,
        r: boss ? 24 : fast ? 13 : 16,
        col: boss ? '#ef4444' : fast ? '#38bdf8' : '#22c55e',
        delay: 0.72,
      });
    }
    sfx.play('click', 0.35);
  }

  function showTitle() {
    state = 'title';
    const btns = STAGES.map((s, i) => `<button class="ag-btn ${i === stageIdx ? 'primary' : ''}" data-si="${i}">${s.name}</button>`).join('');
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>CARROT FANTASY · 保卫萝卜</h2>
        <div class="ag-sub">萌系策略网格塔防 · 瓶子/便便减速/穿透风扇/太阳花 · 清理道具拿金萝卜</div>
        <div class="ag-row" style="margin-bottom:8px;">${btns}</div>
        <div class="ag-row"><button class="ag-btn primary" id="cr-go">开始保卫萝卜 PLAY</button></div>
        <div class="ag-hint">底部选塔点击草格建造 · 再次点击升级 Lv.3 · 点击云朵道具集火打爆赚金币 · Space 2×加速</div>
      </div>`;
    overlay.querySelectorAll('[data-si]').forEach((b) => { b.onclick = () => { stageIdx = Number(b.dataset.si); showTitle(); }; });
    overlay.querySelector('#cr-go').onclick = () => startStage(stageIdx);
  }

  canvas.addEventListener('click', (e) => {
    if (state !== 'play') return;
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (W / r.width), my = (e.clientY - r.top) * (H / r.height);

    // Bottom tower bar
    if (my >= H - 72) {
      TOWERS.forEach((t, i) => {
        const bx = 48 + i * 168;
        if (mx >= bx && mx <= bx + 156) { buildType = t; sfx.play('click', 0.35); }
      });
      if (mx >= W - 150) { speed = speed === 1 ? 2 : 1; sfx.play('click', 0.35); }
      return;
    }

    const col = Math.floor((mx - OX) / CELL), row = Math.floor((my - OY) / CELL);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return;

    // Click prop to mark focus target
    const pr = props.find((p) => p.c === col && p.r === row);
    if (pr) { focusProp = focusProp === pr ? null : pr; sfx.play('click', 0.35); return; }

    // Click existing tower to upgrade
    const ex = towers.find((t) => t.c === col && t.r === row);
    if (ex) {
      const uc = Math.round(ex.def.cost * (1 + ex.lvl * 0.6));
      if (ex.lvl < 3 && gold >= uc) { gold -= uc; ex.lvl += 1; sfx.play('win', 0.45); }
      return;
    }

    // Build on empty grass cell
    if (!pathSet.has(`${col},${row}`) && gold >= buildType.cost) {
      gold -= buildType.cost;
      towers.push({ def: buildType, c: col, r: row, ...cellCenter(col, row), lvl: 1, cd: 0, ang: 0 });
      sfx.play('coin', 0.45);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && state === 'play') { e.preventDefault(); speed = speed === 1 ? 2 : 1; }
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });

  function step(rawDt) {
    const dt = rawDt * speed;
    for (let i = rings.length - 1; i >= 0; i--) { rings[i].life -= dt; if (rings[i].life <= 0) rings.splice(i, 1); }
    if (state !== 'play') return;

    if (queue.length > 0) {
      spawnT -= dt;
      if (spawnT <= 0) {
        const nxt = queue.shift();
        mobs.push({ ...nxt, maxHp: nxt.hp, x: pathPts[0].x, y: pathPts[0].y, wp: 1, slowT: 0 });
        spawnT = queue[0]?.delay ?? 0;
      }
    }

    // Towers fire
    for (const t of towers) {
      t.cd -= dt;
      if (t.cd > 0) continue;
      const rng = t.def.rng + (t.lvl - 1) * 24;
      const dmg = t.def.dmg * (1 + (t.lvl - 1) * 0.6);
      let target = null;
      if (focusProp && focusProp.hp > 0 && dist(t.x, t.y, focusProp.x, focusProp.y) <= rng) target = focusProp;
      else target = mobs.filter((m) => m.hp > 0 && dist(t.x, t.y, m.x, m.y) <= rng).sort((a, b) => b.wp - a.wp)[0] || null;
      if (!target) continue;

      t.cd = t.def.rof * Math.pow(0.86, t.lvl - 1);
      t.ang = Math.atan2(target.y - t.y, target.x - t.x);
      if (t.def.aoe) {
        rings.push({ x: t.x, y: t.y, r: rng, col: '#f97316', life: 0.25 });
        for (const m of mobs) if (dist(t.x, t.y, m.x, m.y) <= rng) m.hp -= dmg;
        for (const p of props) if (dist(t.x, t.y, p.x, p.y) <= rng) p.hp -= dmg;
        sfx.play('boom', 0.2, 100);
      } else {
        projs.push({ x: t.x, y: t.y, vx: Math.cos(t.ang) * 460, vy: Math.sin(t.ang) * 460, dmg, slow: !!t.def.slow, pierce: !!t.def.pierce, col: t.def.col, life: 0.65, hitSet: new Set() });
        sfx.play('shoot', 0.18, 80);
      }
    }

    // Projectiles
    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      pr.life -= dt; pr.x += pr.vx * dt; pr.y += pr.vy * dt;
      for (const m of mobs) {
        if (m.hp <= 0 || pr.hitSet.has(m)) continue;
        if (dist(pr.x, pr.y, m.x, m.y) < m.r + 7) {
          m.hp -= pr.dmg;
          if (pr.slow) m.slowT = 2.5;
          pr.hitSet.add(m);
          if (!pr.pierce) { pr.life = 0; break; }
        }
      }
      if (pr.life > 0 && focusProp && focusProp.hp > 0 && dist(pr.x, pr.y, focusProp.x, focusProp.y) < 26) {
        focusProp.hp -= pr.dmg;
        if (!pr.pierce) pr.life = 0;
      }
      if (pr.life <= 0) projs.splice(i, 1);
    }

    // Props destruction
    for (let i = props.length - 1; i >= 0; i--) {
      if (props[i].hp <= 0) {
        gold += props[i].reward;
        if (focusProp === props[i]) focusProp = null;
        sfx.play('coin', 0.45);
        props.splice(i, 1);
      }
    }

    // Mobs walk
    for (let i = mobs.length - 1; i >= 0; i--) {
      const m = mobs[i];
      if (m.hp <= 0) { gold += m.reward; sfx.play('hit', 0.18, 70); mobs.splice(i, 1); continue; }
      if (m.slowT > 0) m.slowT -= dt;
      const spd = m.spd * (m.slowT > 0 ? 0.48 : 1);
      const wp = pathPts[m.wp];
      const d = dist(m.x, m.y, wp.x, wp.y);
      if (d <= spd * dt + 2) {
        m.wp += 1;
        if (m.wp >= pathPts.length) {
          carrotHp = Math.max(0, carrotHp - 1); mobs.splice(i, 1); sfx.play('lose', 0.45);
          if (carrotHp <= 0) {
            state = 'over';
            overlay.innerHTML = `<div class="ag-panel"><h2>萝卜被啃光啦 · GAME OVER</h2><div class="ag-sub">坚持至第 ${wave}/${maxWaves} 波怪物</div><div class="ag-row"><button class="ag-btn primary" id="cr-re">重新守卫</button><button class="ag-btn" id="cr-home">选关</button></div></div>`;
            overlay.querySelector('#cr-re').onclick = () => startStage(stageIdx);
            overlay.querySelector('#cr-home').onclick = showTitle;
            return;
          }
        }
      } else {
        m.x += ((wp.x - m.x) / d) * spd * dt;
        m.y += ((wp.y - m.y) / d) * spd * dt;
      }
    }

    if (queue.length === 0 && mobs.length === 0) {
      if (wave >= maxWaves) {
        state = 'win'; sfx.play('win', 0.6);
        const badge = carrotHp === 10 ? '🏆 完美金萝卜!' : '🥕 银萝卜通关!';
        overlay.innerHTML = `<div class="ag-panel"><h2>${badge}</h2><div class="ag-sub">${STAGES[stageIdx].name} · 萝卜剩余 ${carrotHp}/10 HP · 剩余道具 ${props.length}</div><div class="ag-row"><button class="ag-btn primary" id="cr-nxt">挑战下一关</button><button class="ag-btn" id="cr-home">返回选关</button></div></div>`;
        overlay.querySelector('#cr-nxt').onclick = () => startStage((stageIdx + 1) % STAGES.length);
        overlay.querySelector('#cr-home').onclick = showTitle;
      } else {
        nextWave();
      }
    }
  }

  function draw() {
    ctx.fillStyle = '#38bdf8'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#4ade80'; ctx.fillRect(OX - 8, OY - 8, COLS * CELL + 16, ROWS * CELL + 16);

    // Grid & Road
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = OX + c * CELL, y = OY + r * CELL;
        const isRoad = pathSet.has(`${c},${r}`);
        ctx.fillStyle = isRoad ? '#fde68a' : ((c + r) % 2 === 0 ? '#86efac' : '#6ee7b7');
        ctx.fillRect(x, y, CELL - 1, CELL - 1);
      }
    }

    // Carrot at final path point
    const end = pathPts[pathPts.length - 1];
    if (end) {
      ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.ellipse(end.x, end.y + 4, 18, 22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#16a34a'; ctx.beginPath(); ctx.ellipse(end.x, end.y - 18, 12, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`❤${carrotHp}`, end.x, end.y + 8);
    }

    // Obstacles / Props
    for (const p of props) {
      ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(p.x - 10, p.y, 14, 0, Math.PI * 2); ctx.arc(p.x + 10, p.y, 14, 0, Math.PI * 2); ctx.arc(p.x, p.y - 8, 15, 0, Math.PI * 2); ctx.fill();
      if (focusProp === p) { ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 3; ctx.strokeRect(p.x - 24, p.y - 24, 48, 48); }
      if (p.hp < p.maxHp) {
        ctx.fillStyle = '#111'; ctx.fillRect(p.x - 20, p.y - 28, 40, 5);
        ctx.fillStyle = '#eab308'; ctx.fillRect(p.x - 20, p.y - 28, 40 * clamp(p.hp / p.maxHp, 0, 1), 5);
      }
    }

    // Towers
    for (const t of towers) {
      ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(t.x, t.y, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.def.col; ctx.beginPath(); ctx.arc(t.x, t.y, 18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + Math.cos(t.ang) * 24, t.y + Math.sin(t.ang) * 24); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`★${t.lvl}`, t.x, t.y + 4);
    }

    // Mobs
    for (const m of mobs) {
      ctx.fillStyle = m.slowT > 0 ? '#7dd3fc' : m.col;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(m.x - 4, m.y - 3, 3, 0, Math.PI * 2); ctx.arc(m.x + 4, m.y - 3, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111'; ctx.fillRect(m.x - 16, m.y - m.r - 8, 32, 4);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(m.x - 16, m.y - m.r - 8, 32 * clamp(m.hp / m.maxHp, 0, 1), 4);
    }

    for (const pr of projs) { ctx.fillStyle = pr.col; ctx.beginPath(); ctx.arc(pr.x, pr.y, 5, 0, Math.PI * 2); ctx.fill(); }
    for (const rg of rings) { ctx.strokeStyle = rg.col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2); ctx.stroke(); }

    // Top bar
    ctx.fillStyle = 'rgba(15,29,36,0.88)'; ctx.fillRect(0, 0, W, 50);
    ctx.fillStyle = '#fde047'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`💰 ${gold}   波次 ${wave}/${maxWaves}   🥕 萝卜 ${carrotHp}/10`, 20, 32);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fed7aa'; ctx.fillText(STAGES[stageIdx].name, W - 20, 32);

    // Bottom tower selector
    ctx.fillStyle = 'rgba(15,29,36,0.92)'; ctx.fillRect(0, H - 72, W, 72);
    TOWERS.forEach((t, i) => {
      const bx = 48 + i * 168, sel = buildType === t;
      ctx.fillStyle = sel ? '#ea580c' : '#1e3a4a'; ctx.fillRect(bx, H - 62, 156, 52);
      ctx.strokeStyle = sel ? '#fed7aa' : '#38bdf8'; ctx.lineWidth = 2; ctx.strokeRect(bx, H - 62, 156, 52);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`${t.name} ($${t.cost})`, bx + 78, H - 31);
    });
    ctx.fillStyle = '#0284c7'; ctx.fillRect(W - 144, H - 62, 120, 52);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`速度 ${speed}×`, W - 84, H - 31);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, stageIdx, gold, carrotHp, wave }), showTitle };
}

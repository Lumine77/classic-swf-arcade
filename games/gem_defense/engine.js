import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 800, H = 600, MAP_W = 620;

const GEMS = [
  { id: 'crit', name: '暴击黄石', col: '#eab308', desc: '高倍率暴击' },
  { id: 'poison', name: '剧毒绿石', col: '#22c55e', desc: '持续中毒掉血' },
  { id: 'slow', name: '寒冰蓝石', col: '#38bdf8', desc: '减速敌军' },
  { id: 'splash', name: '烈焰橙石', col: '#f97316', desc: '范围溅射伤害' },
  { id: 'chain', name: '雷霆青石', col: '#14b8a6', desc: '多目标连锁电击' },
  { id: 'mana', name: '汲魔红石', col: '#ef4444', desc: '击中偷取魔力' },
];

const PATH = [
  { x: -20, y: 110 }, { x: 520, y: 110 }, { x: 520, y: 270 },
  { x: 110, y: 270 }, { x: 110, y: 460 }, { x: 540, y: 460 }, { x: 540, y: 580 },
];

export async function startGemDefense({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', mana = 480, maxMana = 1200, wave = 0, maxWaves = 12, speed = 1, richMode = false;
  let tool = 'tower', towers = [], mobs = [], bolts = [], queue = [], spawnT = 0;

  unlockBtn.onclick = () => {
    richMode = !richMode;
    if (richMode) { mana = 5000; maxMana = 9999; }
    unlockBtn.textContent = richMode ? '⚡ 无限魔力池' : '🔒 经典模式';
  };

  function startGame() {
    mana = richMode ? 5000 : 480; maxMana = richMode ? 9999 : 1200; wave = 0; speed = 1;
    tool = 'tower'; towers = []; mobs = []; bolts = []; queue = [];
    // Starter sockets
    towers.push({ x: 240, y: 188, gem: { grade: 1, traits: new Set(['crit']), col: '#eab308' }, cd: 0 });
    overlay.innerHTML = ''; state = 'play';
    nextWave();
  }

  function nextWave() {
    if (wave >= maxWaves) return;
    wave += 1;
    const cnt = 8 + wave * 3;
    for (let i = 0; i < cnt; i++) {
      const boss = wave % 4 === 0 && i === cnt - 1;
      queue.push({
        hp: Math.round((boss ? 540 : 62) * Math.pow(1.24, wave - 1)),
        spd: boss ? 38 : (i % 3 === 0 ? 78 : 56),
        r: boss ? 18 : 10,
        manaReward: boss ? 140 : 18,
        delay: 0.55,
      });
    }
    sfx.play('click', 0.35);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>GEMCRAFT · 宝石防御</h2>
        <div class="ag-sub">6 大元素宝石自由镶嵌与熔炼合成 · 魔力池既是资源也是生命！</div>
        <div class="ag-row"><button class="ag-btn primary" id="gd-go">启动守护法阵 PLAY</button></div>
        <div class="ag-hint">右侧点选「建塔」或「6种宝石」→ 点击地图空地建塔/镶嵌，点击已有宝石塔直接合成升阶！</div>
      </div>`;
    overlay.querySelector('#gd-go').onclick = startGame;
  }

  function onRoad(x, y) {
    for (let i = 0; i < PATH.length - 1; i++) {
      const a = PATH[i], b = PATH[i + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / l2, 0, 1);
      if (dist(x, y, a.x + t * dx, a.y + t * dy) < 28) return true;
    }
    return false;
  }

  canvas.addEventListener('click', (e) => {
    if (state !== 'play') return;
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (W / r.width), my = (e.clientY - r.top) * (H / r.height);

    if (mx >= MAP_W) {
      if (my >= 92 && my <= 134) { tool = 'tower'; sfx.play('click', 0.35); return; }
      GEMS.forEach((g, i) => {
        const y0 = 148 + i * 54;
        if (my >= y0 && my <= y0 + 46) { tool = g.id; sfx.play('click', 0.35); }
      });
      if (my >= 488 && my <= 530 && mana >= 250) { mana -= 250; maxMana += 500; sfx.play('win', 0.45); return; }
      if (my >= 542 && my <= 584) { speed = speed === 1 ? 2 : 1; sfx.play('click', 0.35); return; }
      return;
    }

    const hitTower = towers.find((t) => dist(t.x, t.y, mx, my) < 24);
    if (tool === 'tower') {
      if (!hitTower && !onRoad(mx, my) && mana >= 100) {
        mana -= 100; towers.push({ x: mx, y: my, gem: null, cd: 0 }); sfx.play('coin', 0.4);
      }
      return;
    }

    // Craft / merge gem onto clicked tower
    if (hitTower) {
      const gDef = GEMS.find((g) => g.id === tool);
      const cost = hitTower.gem ? 60 + hitTower.gem.grade * 45 : 60;
      if (mana < cost) return;
      mana -= cost;
      if (!hitTower.gem) {
        hitTower.gem = { grade: 1, traits: new Set([gDef.id]), col: gDef.col };
      } else {
        hitTower.gem.grade = Math.min(7, hitTower.gem.grade + 1);
        hitTower.gem.traits.add(gDef.id);
        hitTower.gem.col = gDef.col;
      }
      sfx.play('win', 0.45);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && state === 'play') { e.preventDefault(); speed = speed === 1 ? 2 : 1; }
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });

  function step(rawDt) {
    const dt = rawDt * speed;
    for (let i = bolts.length - 1; i >= 0; i--) { bolts[i].life -= dt; if (bolts[i].life <= 0) bolts.splice(i, 1); }
    if (state !== 'play') return;

    mana = Math.min(maxMana, mana + (6 + wave * 1.4) * dt);

    if (queue.length > 0) {
      spawnT -= dt;
      if (spawnT <= 0) {
        const nxt = queue.shift();
        mobs.push({ ...nxt, maxHp: nxt.hp, x: PATH[0].x, y: PATH[0].y, wp: 1, poison: 0, slowT: 0 });
        spawnT = queue[0]?.delay ?? 0;
      }
    }

    // Towers shoot
    for (const t of towers) {
      if (!t.gem) continue;
      t.cd -= dt;
      if (t.cd > 0) continue;
      const g = t.gem;
      const rng = 128 + g.grade * 18;
      const targets = mobs.filter((m) => m.hp > 0 && dist(t.x, t.y, m.x, m.y) <= rng);
      if (!targets.length) continue;
      const main = targets.sort((a, b) => b.wp - a.wp)[0];
      t.cd = clamp(0.68 - g.grade * 0.06, 0.22, 0.68);
      let dmg = 14 * Math.pow(1.62, g.grade - 1);
      if (g.traits.has('crit') && Math.random() < 0.32) dmg *= 2.4;

      const applyGem = (mob, scale = 1) => {
        mob.hp -= dmg * scale;
        if (g.traits.has('poison')) mob.poison = Math.max(mob.poison, 8 * g.grade);
        if (g.traits.has('slow')) mob.slowT = 2.4;
        if (g.traits.has('mana')) mana = Math.min(maxMana, mana + 2.5 * g.grade);
      };

      applyGem(main, 1);
      bolts.push({ x1: t.x, y1: t.y, x2: main.x, y2: main.y, col: g.col, life: 0.14 });
      if (g.traits.has('splash')) {
        for (const m of mobs) if (m !== main && dist(m.x, m.y, main.x, main.y) < 55) applyGem(m, 0.6);
      }
      if (g.traits.has('chain')) {
        let count = 0;
        for (const m of targets) if (m !== main && count < 2 + Math.floor(g.grade / 2)) {
          applyGem(m, 0.65); bolts.push({ x1: main.x, y1: main.y, x2: m.x, y2: m.y, col: '#14b8a6', life: 0.14 }); count += 1;
        }
      }
      sfx.play('shoot', 0.14, 90);
    }

    // Mobs
    for (let i = mobs.length - 1; i >= 0; i--) {
      const m = mobs[i];
      if (m.poison > 0) m.hp -= m.poison * dt;
      if (m.hp <= 0) { mana = Math.min(maxMana, mana + m.manaReward); mobs.splice(i, 1); continue; }
      if (m.slowT > 0) m.slowT -= dt;
      const spd = m.spd * (m.slowT > 0 ? 0.5 : 1);
      const wp = PATH[m.wp];
      const d = dist(m.x, m.y, wp.x, wp.y);
      if (d <= spd * dt + 2) {
        m.wp += 1;
        if (m.wp >= PATH.length) {
          mana -= m.r >= 16 ? 260 : 85;
          mobs.splice(i, 1); sfx.play('lose', 0.45);
          if (mana <= 0) {
            state = 'over';
            overlay.innerHTML = `<div class="ag-panel"><h2>魔力枯竭 · 法阵崩塌</h2><div class="ag-sub">守御至第 ${wave}/${maxWaves} 波魔物</div><div class="ag-row"><button class="ag-btn primary" id="gd-re">重新布阵</button></div></div>`;
            overlay.querySelector('#gd-re').onclick = startGame;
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
        overlay.innerHTML = `<div class="ag-panel"><h2>🏆 宝石圣殿守护胜利!</h2><div class="ag-sub">全部 ${maxWaves} 波魔物已被元素神石净化 · 剩余魔力 ${Math.floor(mana)}</div><div class="ag-row"><button class="ag-btn primary" id="gd-again">再次挑战</button></div></div>`;
        overlay.querySelector('#gd-again').onclick = startGame;
      } else {
        nextWave();
      }
    }
  }

  function draw() {
    ctx.fillStyle = '#1b2626'; ctx.fillRect(0, 0, MAP_W, H);
    ctx.strokeStyle = '#334141'; ctx.lineWidth = 42; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); PATH.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    ctx.strokeStyle = '#475555'; ctx.lineWidth = 34;
    ctx.beginPath(); PATH.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();

    // Orb at end
    const end = PATH[PATH.length - 1];
    ctx.fillStyle = '#0d9488'; ctx.beginPath(); ctx.arc(end.x, end.y - 16, 20, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5eead4'; ctx.lineWidth = 3; ctx.stroke();

    // Towers & Gems
    for (const t of towers) {
      ctx.fillStyle = '#2b3a3a'; ctx.fillRect(t.x - 18, t.y - 18, 36, 36);
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2; ctx.strokeRect(t.x - 18, t.y - 18, 36, 36);
      if (t.gem) {
        ctx.fillStyle = t.gem.col;
        ctx.beginPath(); ctx.moveTo(t.x, t.y - 14); ctx.lineTo(t.x + 12, t.y); ctx.lineTo(t.x, t.y + 14); ctx.lineTo(t.x - 12, t.y); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = '900 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`G${t.gem.grade}`, t.x, t.y + 4);
      }
    }

    for (const m of mobs) {
      ctx.fillStyle = m.slowT > 0 ? '#7dd3fc' : m.poison > 0 ? '#4ade80' : '#d97706';
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111'; ctx.fillRect(m.x - 14, m.y - m.r - 8, 28, 4);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(m.x - 14, m.y - m.r - 8, 28 * clamp(m.hp / m.maxHp, 0, 1), 4);
    }

    for (const b of bolts) {
      ctx.strokeStyle = b.col; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
    }

    // Right Sidebar
    ctx.fillStyle = '#121d1d'; ctx.fillRect(MAP_W, 0, W - MAP_W, H);
    ctx.strokeStyle = '#2b4c4c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(MAP_W, 0); ctx.lineTo(MAP_W, H); ctx.stroke();
    ctx.fillStyle = '#5eead4'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`💎 魔力 ${Math.floor(mana)}/${maxMana}`, MAP_W + 12, 30);
    ctx.fillStyle = '#fde68a'; ctx.fillText(`波次 ${wave}/${maxWaves}`, MAP_W + 12, 56);
    ctx.fillStyle = '#94a3b8'; ctx.font = '10px sans-serif'; ctx.fillText('点已有宝石塔可合成升阶!', MAP_W + 12, 78);

    // Build tower button
    ctx.fillStyle = tool === 'tower' ? '#0d9488' : '#1f3030'; ctx.fillRect(MAP_W + 10, 92, 160, 42);
    ctx.strokeStyle = '#5eead4'; ctx.strokeRect(MAP_W + 10, 92, 160, 42);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('建防御塔 (100魔)', MAP_W + 90, 118);

    // 6 Gems
    GEMS.forEach((g, i) => {
      const y = 148 + i * 54;
      ctx.fillStyle = tool === g.id ? '#0f766e' : '#1c2a2a'; ctx.fillRect(MAP_W + 10, y, 160, 46);
      ctx.strokeStyle = tool === g.id ? '#5eead4' : '#334e4e'; ctx.strokeRect(MAP_W + 10, y, 160, 46);
      ctx.fillStyle = g.col; ctx.beginPath(); ctx.arc(MAP_W + 28, y + 23, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(`${g.name} (60+魔)`, MAP_W + 44, y + 20);
      ctx.fillStyle = '#9ca3af'; ctx.font = '10px sans-serif'; ctx.fillText(g.desc, MAP_W + 44, y + 36);
    });

    ctx.fillStyle = mana >= 250 ? '#b45309' : '#262f2f'; ctx.fillRect(MAP_W + 10, 488, 160, 42);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('扩容魔力池 (250魔)', MAP_W + 90, 513);

    ctx.fillStyle = '#0284c7'; ctx.fillRect(MAP_W + 10, 542, 160, 42);
    ctx.fillStyle = '#fff'; ctx.fillText(`速度 ${speed}× [Space]`, MAP_W + 90, 567);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, mana: Math.floor(mana), wave, towers: towers.length }), showTitle };
}

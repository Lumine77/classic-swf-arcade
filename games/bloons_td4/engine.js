import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 640, H = 640, MAP_W = 500;

const BLOON_LAYERS = [
  null,
  { col: '#ef4444', spd: 62, r: 9, hp: 1 }, // 1 Red
  { col: '#3b82f6', spd: 76, r: 10, hp: 1 }, // 2 Blue
  { col: '#22c55e', spd: 92, r: 10, hp: 1 }, // 3 Green
  { col: '#eab308', spd: 118, r: 11, hp: 1 }, // 4 Yellow
  { col: '#ec4899', spd: 136, r: 11, hp: 1 }, // 5 Pink
  { col: '#1f2937', spd: 86, r: 12, hp: 2 }, // 6 Black
  { col: '#94a3b8', spd: 58, r: 13, hp: 3, lead: true }, // 7 Lead
  { col: '#b45309', spd: 82, r: 14, hp: 8 }, // 8 Ceramic
  { col: '#0284c7', spd: 34, r: 24, hp: 65, moab: true }, // 9 MOAB
];

const SHOP = [
  { id: 'dart', name: '飞镖猴', cost: 170, range: 105, rof: 0.72, dmg: 1, pierce: 2, col: '#b45309' },
  { id: 'tack', name: '图钉塔', cost: 280, range: 78, rof: 1.05, dmg: 1, radial: 8, col: '#ef4444' },
  { id: 'ice', name: '寒冰塔', cost: 340, range: 85, rof: 1.8, dmg: 1, freeze: true, col: '#38bdf8' },
  { id: 'bomb', name: '重型大炮', cost: 520, range: 118, rof: 1.45, dmg: 2, splash: 46, lead: true, col: '#334155' },
  { id: 'wizard', name: '烈焰法师', cost: 680, range: 128, rof: 0.85, dmg: 2, pierce: 4, lead: true, col: '#0ea5e9' },
  { id: 'super', name: '超人猴', cost: 2400, range: 165, rof: 0.09, dmg: 2, pierce: 3, lead: true, col: '#2563eb' },
];

const TRACKS = [
  { name: '海洋大道 OCEAN ROAD', bg: '#3e8042', path: [{ x: -15, y: 120 }, { x: 400, y: 120 }, { x: 400, y: 295 }, { x: 95, y: 295 }, { x: 95, y: 495 }, { x: 420, y: 495 }, { x: 420, y: 655 }] },
  { name: '猴子车道 MONKEY LANE', bg: '#4e8a3b', path: [{ x: 110, y: -15 }, { x: 110, y: 515 }, { x: 255, y: 515 }, { x: 255, y: 120 }, { x: 405, y: 120 }, { x: 405, y: 540 }, { x: 515, y: 540 }] },
];

export async function startBloonsTD4({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', trackIdx = 0, cash = 650, lives = 100, round = 0, maxRounds = 15, speed = 1, richMode = false;
  let towers = [], bloons = [], projs = [], pops = [], queue = [], spawnT = 0;
  let placing = null, selected = null, mouse = { x: 0, y: 0 };

  unlockBtn.onclick = () => {
    richMode = !richMode;
    if (richMode) cash += 5000;
    unlockBtn.textContent = richMode ? '⚡ 无限猴币' : '🔒 经典模式';
  };

  function startTrack(idx) {
    trackIdx = idx; cash = richMode ? 5650 : 650; lives = 100; round = 0; speed = 1;
    towers = []; bloons = []; projs = []; pops = []; queue = []; placing = null; selected = null;
    overlay.innerHTML = ''; state = 'play';
    nextRound();
  }

  function nextRound() {
    if (round >= maxRounds) return;
    round += 1;
    const n = 10 + round * 4;
    for (let i = 0; i < n; i++) {
      let layer = 1;
      if (round >= 2 && i % 2 === 0) layer = 2;
      if (round >= 4 && i % 3 === 0) layer = 3;
      if (round >= 6 && i % 3 === 1) layer = 4;
      if (round >= 8 && i % 4 === 0) layer = 5;
      if (round >= 10 && i % 5 === 0) layer = 6;
      if (round >= 11 && i % 6 === 0) layer = 7;
      if (round >= 13 && i % 7 === 0) layer = 8;
      queue.push({ layer, delay: clamp(0.45 - round * 0.02, 0.14, 0.45) });
    }
    if (round === maxRounds) queue.push({ layer: 9, delay: 0.8 });
    sfx.play('click', 0.4);
  }

  function showTitle() {
    state = 'title';
    const btns = TRACKS.map((t, i) => `<button class="ag-btn ${i === trackIdx ? 'primary' : ''}" data-ti="${i}">${t.name}</button>`).join('');
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>BLOONS TD 4 · 气球塔防 4</h2>
        <div class="ag-sub">Ninja Kiwi 经典 15 轮攻防 · 飞镖/图钉/寒冰/大炮/法师/超人猴 · 终局 MOAB 飞艇</div>
        <div class="ag-row" style="margin-bottom:8px;">${btns}</div>
        <div class="ag-row"><button class="ag-btn primary" id="btd-go">开始游戏 PLAY</button></div>
        <div class="ag-hint">右侧点选猴塔 → 左键放置草坪 · 点击已建猴塔升级/出售 · Space 切换 2× 加速</div>
      </div>`;
    overlay.querySelectorAll('[data-ti]').forEach((b) => { b.onclick = () => { trackIdx = Number(b.dataset.ti); showTitle(); }; });
    overlay.querySelector('#btd-go').onclick = () => startTrack(trackIdx);
  }

  function onRoad(x, y) {
    const path = TRACKS[trackIdx].path;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / l2, 0, 1);
      if (dist(x, y, a.x + t * dx, a.y + t * dy) < 28) return true;
    }
    return false;
  }

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (W / r.width);
    mouse.y = (e.clientY - r.top) * (H / r.height);
  });

  canvas.addEventListener('click', (e) => {
    if (state !== 'play') return;
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (W / r.width);
    const my = (e.clientY - r.top) * (H / r.height);

    // Sidebar clicks
    if (mx >= MAP_W) {
      // Shop buttons
      for (let i = 0; i < SHOP.length; i++) {
        const y0 = 96 + i * 56;
        if (my >= y0 && my <= y0 + 48) {
          if (cash >= SHOP[i].cost) { placing = SHOP[i]; selected = null; sfx.play('click', 0.35); }
          return;
        }
      }
      // Selected tower upgrade / sell
      if (selected) {
        const upgCost = Math.round(selected.def.cost * (0.75 + selected.lvl * 0.45));
        if (my >= 445 && my <= 485 && selected.lvl < 4 && cash >= upgCost) {
          cash -= upgCost; selected.lvl += 1; selected.spent += upgCost; sfx.play('win', 0.45); return;
        }
        if (my >= 492 && my <= 526) {
          cash += Math.round(selected.spent * 0.75);
          towers = towers.filter((t) => t !== selected); selected = null; sfx.play('click', 0.35); return;
        }
      }
      // Next round / Fast speed
      if (my >= 544 && my <= 582 && queue.length === 0 && bloons.length === 0 && round < maxRounds) { nextRound(); return; }
      if (my >= 590 && my <= 628) { speed = speed === 1 ? 2 : 1; sfx.play('click', 0.35); return; }
      return;
    }

    // Map click: place or select tower
    if (placing) {
      if (!onRoad(mx, my) && towers.every((t) => dist(t.x, t.y, mx, my) > 30) && cash >= placing.cost) {
        cash -= placing.cost;
        towers.push({ def: placing, x: mx, y: my, lvl: 1, cd: 0, spent: placing.cost, angle: 0 });
        placing = null; sfx.play('coin', 0.45);
      }
      return;
    }
    selected = towers.find((t) => dist(t.x, t.y, mx, my) < 20) || null;
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && state === 'play') { e.preventDefault(); speed = speed === 1 ? 2 : 1; }
    if (e.code === 'Escape') { placing = null; selected = null; }
  });

  function damageBloon(b, dmg, canLead) {
    const def = BLOON_LAYERS[b.layer];
    if (def.lead && !canLead) return;
    b.hp -= dmg;
    if (b.hp <= 0) {
      cash += b.layer >= 9 ? 45 : 3;
      pops.push({ x: b.x, y: b.y, col: def.col, life: 0.16 });
      sfx.play('hit', 0.15, 60);
      if (b.layer === 9) {
        // MOAB splits into 3 Ceramics
        for (let k = 0; k < 3; k++) {
          bloons.push({ layer: 8, hp: BLOON_LAYERS[8].hp, x: b.x + rand(-14, 14), y: b.y + rand(-14, 14), wp: b.wp, slowT: 0 });
        }
        b.layer = 0;
      } else {
        b.layer -= 1;
        if (b.layer > 0) b.hp = BLOON_LAYERS[b.layer].hp;
      }
    }
  }

  function step(rawDt) {
    const dt = rawDt * speed;
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].life -= dt; if (pops[i].life <= 0) pops.splice(i, 1); }
    if (state !== 'play') return;

    if (queue.length > 0) {
      spawnT -= dt;
      if (spawnT <= 0) {
        const nxt = queue.shift();
        const p0 = TRACKS[trackIdx].path[0];
        bloons.push({ layer: nxt.layer, hp: BLOON_LAYERS[nxt.layer].hp, x: p0.x, y: p0.y, wp: 1, slowT: 0 });
        spawnT = queue[0]?.delay ?? 0;
      }
    }

    // Towers attack
    for (const t of towers) {
      t.cd -= dt;
      if (t.cd > 0) continue;
      const rng = t.def.range + (t.lvl - 1) * 16;
      const inRange = bloons.filter((b) => b.layer > 0 && dist(t.x, t.y, b.x, b.y) <= rng);
      if (!inRange.length) continue;
      const tgt = inRange.reduce((a, b) => (b.wp > a.wp ? b : a));
      t.angle = Math.atan2(tgt.y - t.y, tgt.x - t.x);
      t.cd = t.def.rof * Math.pow(0.84, t.lvl - 1);
      const dmg = t.def.dmg + (t.lvl >= 3 ? 1 : 0);

      if (t.def.freeze) {
        for (const b of inRange) { b.slowT = 2.6; damageBloon(b, 1, true); }
        pops.push({ x: t.x, y: t.y, col: '#7dd3fc', life: 0.25, big: rng });
        sfx.play('click', 0.2, 120);
      } else if (t.def.radial) {
        const cnt = t.def.radial + (t.lvl - 1) * 2;
        for (let k = 0; k < cnt; k++) {
          const a = (k / cnt) * Math.PI * 2;
          projs.push({ x: t.x, y: t.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, dmg, pierce: 1, life: 0.24, lead: t.lvl >= 3, col: '#fca5a5' });
        }
        sfx.play('shoot', 0.16, 80);
      } else {
        projs.push({ x: t.x, y: t.y, vx: Math.cos(t.angle) * 460, vy: Math.sin(t.angle) * 460, dmg, pierce: (t.def.pierce || 1) + (t.lvl - 1), splash: t.def.splash || 0, lead: !!t.def.lead || t.lvl >= 3, life: 0.75, col: t.def.col, hitSet: new Set() });
        sfx.play(t.def.splash ? 'boom' : 'shoot', 0.18, 80);
      }
    }

    // Projectiles
    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      pr.life -= dt; pr.x += pr.vx * dt; pr.y += pr.vy * dt;
      for (const b of bloons) {
        if (b.layer <= 0 || (pr.hitSet && pr.hitSet.has(b))) continue;
        if (dist(pr.x, pr.y, b.x, b.y) < BLOON_LAYERS[b.layer].r + 6) {
          if (pr.splash > 0) {
            pops.push({ x: pr.x, y: pr.y, col: '#f97316', life: 0.2, big: pr.splash });
            for (const b2 of bloons) if (b2.layer > 0 && dist(pr.x, pr.y, b2.x, b2.y) <= pr.splash) damageBloon(b2, pr.dmg, true);
            pr.life = 0; break;
          } else {
            damageBloon(b, pr.dmg, pr.lead);
            if (pr.hitSet) pr.hitSet.add(b);
            pr.pierce -= 1;
            if (pr.pierce <= 0) { pr.life = 0; break; }
          }
        }
      }
      if (pr.life <= 0) projs.splice(i, 1);
    }

    // Bloons movement
    const path = TRACKS[trackIdx].path;
    for (let i = bloons.length - 1; i >= 0; i--) {
      const b = bloons[i];
      if (b.layer <= 0) { bloons.splice(i, 1); continue; }
      if (b.slowT > 0) b.slowT -= dt;
      const def = BLOON_LAYERS[b.layer];
      const spd = def.spd * (b.slowT > 0 ? 0.45 : 1);
      const wp = path[b.wp];
      const d = dist(b.x, b.y, wp.x, wp.y);
      if (d <= spd * dt + 2) {
        b.wp += 1;
        if (b.wp >= path.length) {
          lives = Math.max(0, lives - b.layer);
          bloons.splice(i, 1); sfx.play('lose', 0.35);
          if (lives <= 0) {
            state = 'over';
            overlay.innerHTML = `<div class="ag-panel"><h2>GAME OVER · 气球突破防线</h2><div class="ag-sub">坚守至 Round ${round}/${maxRounds}</div><div class="ag-row"><button class="ag-btn primary" id="btd-re">重新防守</button><button class="ag-btn" id="btd-home">更换赛道</button></div></div>`;
            overlay.querySelector('#btd-re').onclick = () => startTrack(trackIdx);
            overlay.querySelector('#btd-home').onclick = showTitle;
            return;
          }
        }
      } else {
        b.x += ((wp.x - b.x) / d) * spd * dt;
        b.y += ((wp.y - b.y) / d) * spd * dt;
      }
    }

    if (queue.length === 0 && bloons.length === 0) {
      cash += 85 + round * 12;
      if (round >= maxRounds) {
        state = 'win'; sfx.play('win', 0.6);
        overlay.innerHTML = `<div class="ag-panel"><h2>🏆 VICTORY · 击破 MOAB 飞艇!</h2><div class="ag-sub">全部 ${maxRounds} 波气球已肃清 · 剩余生命 ${lives}</div><div class="ag-row"><button class="ag-btn primary" id="btd-nxt">下一赛道</button><button class="ag-btn" id="btd-home">返回菜单</button></div></div>`;
        overlay.querySelector('#btd-nxt').onclick = () => startTrack((trackIdx + 1) % TRACKS.length);
        overlay.querySelector('#btd-home').onclick = showTitle;
      } else {
        nextRound();
      }
    }
  }

  function draw() {
    const tr = TRACKS[trackIdx];
    ctx.fillStyle = tr.bg; ctx.fillRect(0, 0, MAP_W, H);

    // Track road
    ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 38; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); tr.path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 30;
    ctx.beginPath(); tr.path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();

    // Towers
    for (const t of towers) {
      if (t === selected) {
        ctx.fillStyle = 'rgba(56,189,248,0.16)'; ctx.beginPath(); ctx.arc(t.x, t.y, t.def.range + (t.lvl - 1) * 16, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = t.def.col; ctx.beginPath(); ctx.arc(t.x, t.y, 15, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + Math.cos(t.angle) * 18, t.y + Math.sin(t.angle) * 18); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`L${t.lvl}`, t.x, t.y + 4);
    }

    // Placement ghost
    if (placing && mouse.x < MAP_W) {
      const ok = !onRoad(mouse.x, mouse.y) && towers.every((t) => dist(t.x, t.y, mouse.x, mouse.y) > 30);
      ctx.fillStyle = ok ? 'rgba(34,197,94,0.22)' : 'rgba(239,68,68,0.28)';
      ctx.beginPath(); ctx.arc(mouse.x, mouse.y, placing.range, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = placing.col; ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 14, 0, Math.PI * 2); ctx.fill();
    }

    // Bloons
    for (const b of bloons) {
      const def = BLOON_LAYERS[b.layer];
      ctx.fillStyle = b.slowT > 0 ? '#7dd3fc' : def.col;
      ctx.beginPath(); ctx.ellipse(b.x, b.y, def.r, def.r * 1.15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
      if (def.moab) { ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`MOAB ${b.hp}`, b.x, b.y + 4); }
    }

    for (const pr of projs) { ctx.fillStyle = pr.col; ctx.beginPath(); ctx.arc(pr.x, pr.y, 3.5, 0, Math.PI * 2); ctx.fill(); }
    for (const p of pops) {
      ctx.strokeStyle = p.col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.big || 10, 0, Math.PI * 2); ctx.stroke();
    }

    // Right Sidebar Shop
    ctx.fillStyle = '#18241d'; ctx.fillRect(MAP_W, 0, W - MAP_W, H);
    ctx.strokeStyle = '#2b4f41'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(MAP_W, 0); ctx.lineTo(MAP_W, H); ctx.stroke();
    ctx.fillStyle = '#fde047'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`💰 $${cash}`, MAP_W + 12, 28);
    ctx.fillStyle = '#fca5a5'; ctx.fillText(`❤ ${lives}`, MAP_W + 12, 52);
    ctx.fillStyle = '#7dd3fc'; ctx.fillText(`波次 ${round}/${maxRounds}`, MAP_W + 12, 76);

    SHOP.forEach((s, i) => {
      const y = 96 + i * 56, ok = cash >= s.cost;
      ctx.fillStyle = placing === s ? '#0284c7' : ok ? '#24382d' : '#1b221e';
      ctx.fillRect(MAP_W + 8, y, 124, 48);
      ctx.strokeStyle = placing === s ? '#7dd3fc' : '#3d5e4e'; ctx.strokeRect(MAP_W + 8, y, 124, 48);
      ctx.fillStyle = s.col; ctx.beginPath(); ctx.arc(MAP_W + 26, y + 24, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.fillText(s.name, MAP_W + 44, y + 20);
      ctx.fillStyle = ok ? '#fde047' : '#94a3b8'; ctx.fillText(`$${s.cost}`, MAP_W + 44, y + 37);
    });

    if (selected) {
      const uc = Math.round(selected.def.cost * (0.75 + selected.lvl * 0.45));
      ctx.fillStyle = selected.lvl < 4 && cash >= uc ? '#16a34a' : '#374151';
      ctx.fillRect(MAP_W + 8, 445, 124, 40);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(selected.lvl < 4 ? `升级 L${selected.lvl + 1} ($${uc})` : '已满级 MAX', MAP_W + 70, 469);
      ctx.fillStyle = '#b91c1c'; ctx.fillRect(MAP_W + 8, 492, 124, 34);
      ctx.fillStyle = '#fff'; ctx.fillText(`出售 +$${Math.round(selected.spent * 0.75)}`, MAP_W + 70, 513);
    }

    ctx.fillStyle = '#0284c7'; ctx.fillRect(MAP_W + 8, 590, 124, 38);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`速度 ${speed}× [Space]`, MAP_W + 70, 613);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, trackIdx, cash, lives, round }), showTitle };
}

import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 700, H = 600;

const TOWER_TYPES = {
  archer: { name: '弓箭塔', cost: 70, range: 145, dmg: 14, rof: 0.52, col: '#eab308', splash: 0, pierceArmor: false },
  barracks: { name: '皇家兵营', cost: 70, range: 110, dmg: 11, rof: 0.8, col: '#38bdf8', splash: 0, soldiers: true },
  mage: { name: '法师塔', cost: 100, range: 138, dmg: 30, rof: 1.05, col: '#0ea5e9', splash: 0, pierceArmor: true },
  artillery: { name: '矮人火炮', cost: 125, range: 132, dmg: 36, rof: 1.75, col: '#ea580c', splash: 54, pierceArmor: false },
};

const MAPS = [
  {
    name: '南港大道 SOUTHPORT', bg: '#3c6e37', road: '#c8ab7a',
    path: [{ x: -20, y: 170 }, { x: 185, y: 170 }, { x: 185, y: 420 }, { x: 470, y: 420 }, { x: 470, y: 215 }, { x: 720, y: 215 }],
    pads: [{ x: 115, y: 235 }, { x: 255, y: 210 }, { x: 255, y: 350 }, { x: 120, y: 420 }, { x: 345, y: 485 }, { x: 400, y: 350 }, { x: 540, y: 320 }, { x: 560, y: 150 }],
  },
  {
    name: '双河堡垒 TWIN RIVERS', bg: '#325d3b', road: '#baa078',
    path: [{ x: -20, y: 300 }, { x: 140, y: 300 }, { x: 240, y: 145 }, { x: 465, y: 145 }, { x: 550, y: 440 }, { x: 720, y: 440 }],
    pads: [{ x: 115, y: 225 }, { x: 235, y: 230 }, { x: 355, y: 210 }, { x: 485, y: 220 }, { x: 355, y: 80 }, { x: 475, y: 365 }, { x: 615, y: 365 }, { x: 220, y: 390 }],
  },
  {
    name: '黑暗要塞 CITADEL', bg: '#2e3b34', road: '#8c8376',
    path: [{ x: -20, y: 135 }, { x: 560, y: 135 }, { x: 560, y: 305 }, { x: 145, y: 305 }, { x: 145, y: 480 }, { x: 720, y: 480 }],
    pads: [{ x: 180, y: 205 }, { x: 345, y: 205 }, { x: 485, y: 215 }, { x: 270, y: 385 }, { x: 445, y: 385 }, { x: 630, y: 260 }, { x: 615, y: 410 }, { x: 80, y: 390 }],
  },
];

const ENEMY_TYPES = {
  goblin: { name: '哥布林', hp: 46, spd: 58, gold: 10, armor: 0, dmg: 6, r: 9, col: '#22c55e' },
  orc: { name: '兽人步兵', hp: 115, spd: 42, gold: 16, armor: 0.25, dmg: 12, r: 12, col: '#15803d' },
  wolf: { name: '座狼骑手', hp: 78, spd: 88, gold: 15, armor: 0, dmg: 10, r: 11, col: '#78716c' },
  knight: { name: '黑暗骑士', hp: 235, spd: 34, gold: 28, armor: 0.55, dmg: 18, r: 14, col: '#334155' },
  ogre: { name: '食人魔首领', hp: 560, spd: 26, gold: 80, armor: 0.2, dmg: 30, r: 19, col: '#b91c1c' },
};

export async function startKingdomRush({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', mapIdx = 0, gold = 240, lives = 20, wave = 0, maxWaves = 8, speed = 1, richMode = false;
  let pads = [], enemies = [], soldiers = [], projs = [], particles = [], spawnQueue = [], spawnT = 0;
  let selectedPad = null, spellMode = null, meteorCd = 0, reinfCd = 0, nextWaveT = 0;

  unlockBtn.onclick = () => {
    richMode = !richMode;
    if (richMode) gold += 2000;
    unlockBtn.textContent = richMode ? '⚡ 无限国库金币' : '🔒 经典模式';
  };

  function startMap(idx) {
    mapIdx = idx;
    gold = richMode ? 2240 : 240; lives = 20; wave = 0; speed = 1;
    selectedPad = null; spellMode = null; meteorCd = 0; reinfCd = 0;
    enemies = []; soldiers = []; projs = []; particles = []; spawnQueue = [];
    pads = MAPS[mapIdx].pads.map((p, i) => ({ id: i, x: p.x, y: p.y, tower: null }));
    overlay.innerHTML = '';
    state = 'play';
    launchNextWave();
    sfx.play('super', 0.45);
  }

  function launchNextWave() {
    if (wave >= maxWaves) return;
    wave += 1;
    const bonus = nextWaveT > 0 ? Math.round(nextWaveT * 3) : 0;
    gold += bonus;
    nextWaveT = 0;
    const count = 6 + wave * 3;
    for (let i = 0; i < count; i++) {
      let type = 'goblin';
      if (wave >= 2 && i % 3 === 0) type = 'orc';
      if (wave >= 3 && i % 4 === 1) type = 'wolf';
      if (wave >= 5 && i % 5 === 0) type = 'knight';
      if (wave >= 6 && i === count - 1) type = 'ogre';
      spawnQueue.push({ type, delay: i === 0 ? 0.1 : rand(0.55, 1.05) });
    }
    sfx.play('win', 0.35);
  }

  function showTitle() {
    state = 'title';
    const mapBtns = MAPS.map((m, i) => `<button class="ag-btn ${i === mapIdx ? 'primary' : ''}" data-mi="${i}" style="font-size:11px;">${m.name}</button>`).join('');
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(520px,94%);">
        <h2>KINGDOM RUSH · 皇家守卫军</h2>
        <div class="ag-sub">经典策略塔防 · 弓箭/兵营阻敌/法师破甲/火炮溅射 · 陨石火雨与援军</div>
        <div class="ag-row" style="margin-bottom:10px;">${mapBtns}</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="kr-go">开始防守战役 PLAY</button>
        </div>
        <div class="ag-hint">左键点击空地建塔/升级 · [1] 陨石火雨 · [2] 召唤农夫援军 · [Space] 切换 2× 倍速</div>
      </div>`;
    overlay.querySelectorAll('[data-mi]').forEach((b) => { b.onclick = () => { mapIdx = Number(b.dataset.mi); sfx.play('click', 0.35); showTitle(); }; });
    overlay.querySelector('#kr-go').onclick = () => startMap(mapIdx);
  }

  function nearestRoadPoint(x, y) {
    const path = MAPS[mapIdx].path;
    let best = { x, y }, bd = 9999;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / l2, 0, 1);
      const px = a.x + t * dx, py = a.y + t * dy;
      const d = dist(x, y, px, py);
      if (d < bd) { bd = d; best = { x: px, y: py }; }
    }
    return best;
  }

  function spawnBarracksSquad(pad) {
    const rp = nearestRoadPoint(pad.x, pad.y);
    for (let i = 0; i < 3; i++) {
      soldiers.push({
        padId: pad.id, x: rp.x + (i - 1) * 14, y: rp.y + (i % 2 ? -8 : 8),
        homeX: rp.x + (i - 1) * 14, homeY: rp.y + (i % 2 ? -8 : 8),
        hp: 75 * pad.tower.lvl, maxHp: 75 * pad.tower.lvl, dmg: 10 * pad.tower.lvl,
        cd: 0, respawnT: 0, temp: false, target: null,
      });
    }
  }

  function boom(x, y, col = '#f97316', n = 12) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(35, 175);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.18, 0.45), col, r: rand(2, 5) });
    }
  }

  canvas.addEventListener('click', (e) => {
    if (state !== 'play') return;
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (W / r.width);
    const my = (e.clientY - r.top) * (H / r.height);

    // Bottom HUD bar clicks (spells, next wave, speed)
    if (my > H - 56) {
      if (mx > 12 && mx < 130 && meteorCd <= 0) { spellMode = spellMode === 'meteor' ? null : 'meteor'; selectedPad = null; return; }
      if (mx > 140 && mx < 258 && reinfCd <= 0) { spellMode = spellMode === 'reinf' ? null : 'reinf'; selectedPad = null; return; }
      if (mx > W - 210 && mx < W - 108 && wave < maxWaves && spawnQueue.length === 0) { launchNextWave(); return; }
      if (mx > W - 98 && mx < W - 12) { speed = speed === 1 ? 2 : 1; sfx.play('click', 0.35); return; }
    }

    // Cast active spell
    if (spellMode === 'meteor') {
      meteorCd = 24; spellMode = null;
      boom(mx, my, '#f97316', 28); sfx.play('boom', 0.6);
      for (const en of enemies) if (dist(en.x, en.y, mx, my) < 92) en.hp -= 185;
      return;
    }
    if (spellMode === 'reinf') {
      reinfCd = 13; spellMode = null;
      for (let i = 0; i < 2; i++) {
        soldiers.push({ padId: -1, x: mx + (i ? 14 : -14), y: my, homeX: mx + (i ? 14 : -14), homeY: my, hp: 90, maxHp: 90, dmg: 14, cd: 0, respawnT: 0, temp: true, life: 16, target: null });
      }
      sfx.play('super', 0.45);
      return;
    }

    // Radial menu clicks on selected pad
    if (selectedPad) {
      const p = selectedPad;
      if (!p.tower) {
        const opts = [
          { k: 'archer', ox: -44, oy: -40 }, { k: 'barracks', ox: 44, oy: -40 },
          { k: 'mage', ox: -44, oy: 40 }, { k: 'artillery', ox: 44, oy: 40 },
        ];
        for (const o of opts) {
          if (dist(mx, my, p.x + o.ox, p.y + o.oy) < 26) {
            const def = TOWER_TYPES[o.k];
            if (gold >= def.cost) {
              gold -= def.cost;
              p.tower = { type: o.k, lvl: 1, cd: 0, spent: def.cost };
              if (o.k === 'barracks') spawnBarracksSquad(p);
              sfx.play('coin', 0.45);
            }
            selectedPad = null;
            return;
          }
        }
      } else {
        const upgCost = Math.round(TOWER_TYPES[p.tower.type].cost * (0.9 + p.tower.lvl * 0.45));
        if (p.tower.lvl < 3 && dist(mx, my, p.x, p.y - 46) < 26) {
          if (gold >= upgCost) {
            gold -= upgCost; p.tower.lvl += 1; p.tower.spent += upgCost;
            if (p.tower.type === 'barracks') {
              soldiers = soldiers.filter((s) => s.padId !== p.id);
              spawnBarracksSquad(p);
            }
            sfx.play('win', 0.45);
          }
          selectedPad = null; return;
        }
        if (dist(mx, my, p.x, p.y + 46) < 24) {
          gold += Math.round(p.tower.spent * 0.7);
          if (p.tower.type === 'barracks') soldiers = soldiers.filter((s) => s.padId !== p.id);
          p.tower = null; selectedPad = null; sfx.play('click', 0.4); return;
        }
      }
      selectedPad = null;
    }

    // Select build pad
    for (const p of pads) {
      if (dist(mx, my, p.x, p.y) < 26) { selectedPad = p; sfx.play('click', 0.35); return; }
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && state === 'play') { e.preventDefault(); speed = speed === 1 ? 2 : 1; }
    if (e.code === 'Digit1' && state === 'play' && meteorCd <= 0) spellMode = 'meteor';
    if (e.code === 'Digit2' && state === 'play' && reinfCd <= 0) spellMode = 'reinf';
    if (e.code === 'Escape') { spellMode = null; selectedPad = null; }
  });

  function step(rawDt) {
    const dt = rawDt * speed;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (state !== 'play') return;

    if (meteorCd > 0) meteorCd = Math.max(0, meteorCd - dt);
    if (reinfCd > 0) reinfCd = Math.max(0, reinfCd - dt);

    // Spawn queue
    if (spawnQueue.length > 0) {
      spawnT -= dt;
      if (spawnT <= 0) {
        const nxt = spawnQueue.shift();
        const def = ENEMY_TYPES[nxt.type];
        const path = MAPS[mapIdx].path;
        const scale = 1 + (wave - 1) * 0.16;
        enemies.push({
          def, x: path[0].x, y: path[0].y + rand(-10, 10), wp: 1,
          hp: Math.round(def.hp * scale), maxHp: Math.round(def.hp * scale),
          blockedBy: null, atkCd: 0.8,
        });
        spawnT = spawnQueue[0]?.delay ?? 0;
      }
    } else if (wave < maxWaves) {
      if (nextWaveT === 0) nextWaveT = 14;
      nextWaveT -= dt;
      if (nextWaveT <= 0) launchNextWave();
    }

    // Soldiers blocking & combat
    for (let i = soldiers.length - 1; i >= 0; i--) {
      const s = soldiers[i];
      if (s.temp) { s.life -= dt; if (s.life <= 0) { soldiers.splice(i, 1); continue; } }
      if (s.hp <= 0) {
        if (s.temp) { soldiers.splice(i, 1); continue; }
        s.respawnT -= dt;
        if (s.respawnT <= 0) { s.hp = s.maxHp; s.x = s.homeX; s.y = s.homeY; }
        continue;
      }
      if (s.cd > 0) s.cd -= dt;
      if (!s.target || s.target.hp <= 0 || dist(s.x, s.y, s.target.x, s.target.y) > 95) {
        s.target = enemies.find((e) => e.hp > 0 && (!e.blockedBy || e.blockedBy === s) && dist(s.homeX, s.homeY, e.x, e.y) < 75) || null;
        if (s.target) s.target.blockedBy = s;
      }
      if (s.target) {
        const d = dist(s.x, s.y, s.target.x, s.target.y);
        if (d > 16) { s.x += ((s.target.x - s.x) / d) * 72 * dt; s.y += ((s.target.y - s.y) / d) * 72 * dt; }
        else if (s.cd <= 0) { s.cd = 0.85; s.target.hp -= s.dmg; sfx.play('hit', 0.18, 90); }
      } else {
        const d = dist(s.x, s.y, s.homeX, s.homeY);
        if (d > 3) { s.x += ((s.homeX - s.x) / d) * 60 * dt; s.y += ((s.homeY - s.y) / d) * 60 * dt; }
      }
    }

    // Towers fire
    for (const p of pads) {
      if (!p.tower || p.tower.type === 'barracks') continue;
      const def = TOWER_TYPES[p.tower.type];
      p.tower.cd -= dt;
      if (p.tower.cd > 0) continue;
      const rng = def.range + (p.tower.lvl - 1) * 20;
      let tgt = null, bestWp = -1;
      for (const e of enemies) {
        if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= rng && e.wp > bestWp) { bestWp = e.wp; tgt = e; }
      }
      if (tgt) {
        p.tower.cd = def.rof * Math.pow(0.86, p.tower.lvl - 1);
        const dmg = def.dmg * (1 + (p.tower.lvl - 1) * 0.55);
        projs.push({ x: p.x, y: p.y - 14, tgt, tx: tgt.x, ty: tgt.y, spd: p.tower.type === 'artillery' ? 250 : 420, dmg, splash: def.splash, pierce: def.pierceArmor, col: def.col });
        sfx.play(p.tower.type === 'artillery' ? 'boom' : 'shoot', 0.22, 80);
      }
    }

    // Projectiles
    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      if (pr.tgt && pr.tgt.hp > 0) { pr.tx = pr.tgt.x; pr.ty = pr.tgt.y; }
      const d = dist(pr.x, pr.y, pr.tx, pr.ty);
      if (d <= pr.spd * dt + 6) {
        if (pr.splash > 0) {
          boom(pr.tx, pr.ty, '#f97316', 10);
          for (const e of enemies) if (dist(e.x, e.y, pr.tx, pr.ty) <= pr.splash) e.hp -= pr.dmg * (1 - e.def.armor * 0.5);
        } else if (pr.tgt && pr.tgt.hp > 0) {
          pr.tgt.hp -= pr.pierce ? pr.dmg : pr.dmg * (1 - pr.tgt.def.armor);
          boom(pr.tx, pr.ty, pr.col, 3);
        }
        projs.splice(i, 1);
      } else {
        pr.x += ((pr.tx - pr.x) / d) * pr.spd * dt;
        pr.y += ((pr.ty - pr.y) / d) * pr.spd * dt;
      }
    }

    // Enemies move
    const path = MAPS[mapIdx].path;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hp <= 0) {
        gold += e.def.gold;
        if (e.blockedBy) e.blockedBy.target = null;
        boom(e.x, e.y, e.def.col, 8); sfx.play('coin', 0.25, 80);
        enemies.splice(i, 1); continue;
      }
      if (e.blockedBy && e.blockedBy.hp > 0 && dist(e.x, e.y, e.blockedBy.x, e.blockedBy.y) < 24) {
        e.atkCd -= dt;
        if (e.atkCd <= 0) {
          e.atkCd = 0.95; e.blockedBy.hp -= e.def.dmg;
          if (e.blockedBy.hp <= 0) { e.blockedBy.respawnT = 8.0; e.blockedBy = null; }
        }
        continue;
      } else e.blockedBy = null;

      const wp = path[e.wp];
      const d = dist(e.x, e.y, wp.x, wp.y);
      if (d <= e.def.spd * dt + 2) {
        e.wp += 1;
        if (e.wp >= path.length) {
          lives = Math.max(0, lives - (e.def.r >= 18 ? 3 : 1));
          enemies.splice(i, 1); sfx.play('lose', 0.4);
          if (lives <= 0) {
            state = 'over';
            overlay.innerHTML = `<div class="ag-panel"><h2>DEFEAT · 王国失守</h2><div class="ag-sub">抵御至第 ${wave}/${maxWaves} 波敌军</div><div class="ag-row"><button class="ag-btn primary" id="kr-re">重守本关</button><button class="ag-btn" id="kr-home">更换地图</button></div></div>`;
            overlay.querySelector('#kr-re').onclick = () => startMap(mapIdx);
            overlay.querySelector('#kr-home').onclick = showTitle;
            return;
          }
        }
      } else {
        e.x += ((wp.x - e.x) / d) * e.def.spd * dt;
        e.y += ((wp.y - e.y) / d) * e.def.spd * dt;
      }
    }

    if (wave >= maxWaves && spawnQueue.length === 0 && enemies.length === 0) {
      state = 'win'; sfx.play('win', 0.6);
      const stars = lives >= 18 ? '★★★' : lives >= 10 ? '★★☆' : '★☆☆';
      overlay.innerHTML = `<div class="ag-panel"><h2>VICTORY · 守卫成功! ${stars}</h2><div class="ag-sub">剩余生命 ${lives}/20 · 成功击退全部 ${maxWaves} 波魔军！</div><div class="ag-row"><button class="ag-btn primary" id="kr-nxt">挑战下一张地图</button><button class="ag-btn" id="kr-home">返回菜单</button></div></div>`;
      overlay.querySelector('#kr-nxt').onclick = () => startMap((mapIdx + 1) % MAPS.length);
      overlay.querySelector('#kr-home').onclick = showTitle;
    }
  }

  function draw() {
    const m = MAPS[mapIdx];
    ctx.fillStyle = m.bg; ctx.fillRect(0, 0, W, H);

    // Winding dirt road
    ctx.strokeStyle = '#7c6343'; ctx.lineWidth = 48; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); m.path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    ctx.strokeStyle = m.road; ctx.lineWidth = 40;
    ctx.beginPath(); m.path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();

    // Build pads & towers
    for (const p of pads) {
      if (!p.tower) {
        ctx.fillStyle = '#5c462b'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 22, 14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#d4a359'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#fde68a'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('建塔', p.x, p.y + 4);
      } else {
        const def = TOWER_TYPES[p.tower.type];
        ctx.fillStyle = '#475569'; ctx.fillRect(p.x - 16, p.y - 20, 32, 26);
        ctx.fillStyle = def.col; ctx.fillRect(p.x - 18, p.y - 28, 36, 12);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(`Lv${p.tower.lvl}`, p.x, p.y - 4);
      }
    }

    // Soldiers
    for (const s of soldiers) {
      if (s.hp <= 0) continue;
      ctx.fillStyle = s.temp ? '#22c55e' : '#38bdf8';
      ctx.beginPath(); ctx.arc(s.x, s.y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    // Enemies
    for (const e of enemies) {
      ctx.fillStyle = e.def.col; ctx.beginPath(); ctx.arc(e.x, e.y, e.def.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#111'; ctx.fillRect(e.x - 12, e.y - e.def.r - 8, 24, 4);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(e.x - 12, e.y - e.def.r - 8, 24 * clamp(e.hp / e.maxHp, 0, 1), 4);
    }

    for (const pr of projs) { ctx.fillStyle = pr.col; ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.splash ? 5.5 : 3.5, 0, Math.PI * 2); ctx.fill(); }
    for (const pt of particles) { ctx.fillStyle = pt.col; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill(); }

    // Selected pad radial menu
    if (selectedPad) {
      const p = selectedPad;
      if (!p.tower) {
        ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 44, 0, Math.PI * 2); ctx.stroke();
        const opts = [
          { k: 'archer', ox: -44, oy: -40, lbl: '弓$70' }, { k: 'barracks', ox: 44, oy: -40, lbl: '兵$70' },
          { k: 'mage', ox: -44, oy: 40, lbl: '法$100' }, { k: 'artillery', ox: 44, oy: 40, lbl: '炮$125' },
        ];
        for (const o of opts) {
          const ok = gold >= TOWER_TYPES[o.k].cost;
          ctx.fillStyle = ok ? TOWER_TYPES[o.k].col : '#374151';
          ctx.beginPath(); ctx.arc(p.x + o.ox, p.y + o.oy, 23, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(o.lbl, p.x + o.ox, p.y + o.oy + 4);
        }
      } else {
        const def = TOWER_TYPES[p.tower.type];
        const rng = def.range + (p.tower.lvl - 1) * 20;
        ctx.strokeStyle = 'rgba(147,197,253,0.45)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, rng, 0, Math.PI * 2); ctx.stroke();
        if (p.tower.lvl < 3) {
          const uc = Math.round(def.cost * (0.9 + p.tower.lvl * 0.45));
          ctx.fillStyle = gold >= uc ? '#22c55e' : '#374151';
          ctx.beginPath(); ctx.arc(p.x, p.y - 46, 23, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`升$${uc}`, p.x, p.y - 42);
        }
        ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(p.x, p.y + 46, 20, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('拆卖', p.x, p.y + 50);
      }
    }

    // Top HUD
    ctx.fillStyle = 'rgba(16,20,18,0.86)'; ctx.fillRect(10, 8, 300, 32);
    ctx.strokeStyle = '#d4a359'; ctx.strokeRect(10, 8, 300, 32);
    ctx.fillStyle = '#fde68a'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`❤ ${lives}   💰 ${gold}   波次 ${wave}/${maxWaves}`, 20, 29);

    // Bottom Spell & Control Bar
    ctx.fillStyle = 'rgba(14,18,16,0.92)'; ctx.fillRect(0, H - 52, W, 52);
    drawBarBtn(12, H - 44, 118, 36, meteorCd <= 0 ? '[1] 天降火雨' : `火雨 ${Math.ceil(meteorCd)}s`, spellMode === 'meteor' ? '#ef4444' : '#b91c1c', meteorCd <= 0);
    drawBarBtn(140, H - 44, 118, 36, reinfCd <= 0 ? '[2] 召唤援军' : `援军 ${Math.ceil(reinfCd)}s`, spellMode === 'reinf' ? '#22c55e' : '#15803d', reinfCd <= 0);
    if (wave < maxWaves && spawnQueue.length === 0) drawBarBtn(W - 210, H - 44, 102, 36, '提前出兵 +$', '#ca8a04', true);
    drawBarBtn(W - 98, H - 44, 86, 36, `速度 ${speed}×`, '#2563eb', true);
  }

  function drawBarBtn(x, y, w, h, txt, col, active) {
    ctx.fillStyle = active ? col : '#374151'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(txt, x + w / 2, y + 22);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, mapIdx, gold, lives, wave }), showTitle };
}

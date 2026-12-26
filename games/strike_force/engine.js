import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 800, H = 600;

const CLASSES = [
  { id: 'medic', name: '医疗兵 MEDIC', hp: 135, spd: 230, col: '#22c55e', w1: { name: 'M4A1 步枪', dmg: 18, rof: 0.12, spd: 760, mag: 24, spread: 0.05, pellets: 1 }, w2: { name: '左轮手枪', dmg: 30, rof: 0.34, spd: 820, mag: 6, spread: 0.03, pellets: 1 }, streak: '全队纳米治疗' },
  { id: 'assassin', name: '刺客 ASSASSIN', hp: 105, spd: 265, col: '#38bdf8', w1: { name: 'M82 狙击枪', dmg: 68, rof: 0.72, spd: 1100, mag: 6, spread: 0.01, pellets: 1 }, w2: { name: '双持微冲', dmg: 13, rof: 0.08, spd: 720, mag: 28, spread: 0.11, pellets: 1 }, streak: '光学隐身暴击' },
  { id: 'commando', name: '突击兵 COMMANDO', hp: 150, spd: 222, col: '#ea580c', w1: { name: 'M249 机枪', dmg: 16, rof: 0.095, spd: 750, mag: 40, spread: 0.08, pellets: 1 }, w2: { name: 'RPG 火箭筒', dmg: 76, rof: 1.0, spd: 480, mag: 4, spread: 0.02, pellets: 1, boom: true }, streak: '精确导弹呼叫' },
  { id: 'tank', name: '重装坦克 TANK', hp: 210, spd: 192, col: '#eab308', w1: { name: 'SPAS 霰弹枪', dmg: 15, rof: 0.56, spd: 680, mag: 8, spread: 0.18, pellets: 5 }, w2: { name: '沙漠之鹰', dmg: 36, rof: 0.36, spd: 820, mag: 7, spread: 0.04, pellets: 1 }, streak: '铁壁反伤护盾' },
];

const MAPS = [
  { name: '秘密实验室 LAB', sky: '#182433', platCol: '#475569', plats: [{ x: 0, y: 540, w: 800, h: 60 }, { x: 80, y: 425, w: 210, h: 16 }, { x: 510, y: 425, w: 210, h: 16 }, { x: 270, y: 315, w: 260, h: 16 }, { x: 70, y: 210, w: 180, h: 16 }, { x: 550, y: 210, w: 180, h: 16 }] },
  { name: '高空货机 HIJACK', sky: '#243447', platCol: '#64748b', plats: [{ x: 0, y: 540, w: 800, h: 60 }, { x: 140, y: 430, w: 520, h: 16 }, { x: 40, y: 310, w: 220, h: 16 }, { x: 540, y: 310, w: 220, h: 16 }, { x: 280, y: 205, w: 240, h: 16 }] },
  { name: '核弹发射井 SILO', sky: '#1f1d24', platCol: '#57534e', plats: [{ x: 0, y: 540, w: 800, h: 60 }, { x: 60, y: 440, w: 180, h: 16 }, { x: 310, y: 440, w: 180, h: 16 }, { x: 560, y: 440, w: 180, h: 16 }, { x: 180, y: 330, w: 180, h: 16 }, { x: 440, y: 330, w: 180, h: 16 }, { x: 300, y: 220, w: 200, h: 16 }] },
];

export async function startStrikeForce({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', classIdx = 0, mapIdx = 0, mode = 'tdm', allUnlocked = false;
  let scoreBlue = 0, scoreRed = 0, targetKills = 15, xp = 0, rank = 1;
  let units = [], bullets = [], particles = [], pickups = [], killFeed = [];
  let mouse = { x: W / 2, y: H / 2, down: false };
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    allUnlocked = !allUnlocked;
    unlockBtn.textContent = allUnlocked ? '⚡ 满能神装' : '🔒 经典模式';
  };

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (W / r.width);
    mouse.y = (e.clientY - r.top) * (H / r.height);
  });
  canvas.addEventListener('mousedown', () => { mouse.down = true; });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function makeUnit(team, clsIdx, isPlayer, name) {
    const c = CLASSES[clsIdx % CLASSES.length];
    return {
      team, cls: c, isPlayer, name,
      x: team === 'blue' ? rand(70, 220) : rand(W - 220, W - 70),
      y: 260, vx: 0, vy: 0, onGround: false, dropT: 0,
      hp: c.hp, maxHp: c.hp, alive: true, respawnT: 0,
      slot: 0, ammo: [c.w1.mag, c.w2.mag], reloadT: 0, fireCd: 0,
      aim: team === 'blue' ? 0 : Math.PI,
      streak: allUnlocked && isPlayer ? 100 : 0, buffT: 0, aiT: 0, aiDir: 1,
    };
  }

  function startMatch() {
    scoreBlue = 0; scoreRed = 0;
    bullets = []; particles = []; pickups = []; killFeed = [];
    const teamSize = mode === 'ffa' ? 1 : 3;
    units = [makeUnit('blue', classIdx, true, 'HERO (YOU)')];
    for (let i = 1; i < teamSize; i++) units.push(makeUnit('blue', (classIdx + i) % 4, false, `ALLY-${i}`));
    for (let i = 0; i < (mode === 'ffa' ? 4 : 3); i++) units.push(makeUnit('red', i % 4, false, `GLOBEX-${i + 1}`));
    pickups = [
      { kind: 'hp', x: W / 2, y: 295, cd: 0 },
      { kind: 'ammo', x: 180, y: 405, cd: 0 },
      { kind: 'ammo', x: W - 180, y: 405, cd: 0 },
    ];
    overlay.innerHTML = '';
    state = 'play';
    sfx.play('super', 0.45);
  }

  function showTitle() {
    state = 'title';
    const clsBtns = CLASSES.map((c, i) => `
      <button class="ag-btn ${i === classIdx ? 'primary' : ''}" data-ci="${i}" style="font-size:11px;">
        ${c.name}<div style="font-size:10px;opacity:.8;">${c.w1.name} · ${c.streak}</div>
      </button>`).join('');
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(560px,94%);">
        <h2>STRIKE FORCE HEROES · 战火英雄</h2>
        <div class="ag-sub">4 大兵种战术平台枪战 · Lv.${rank} (XP ${xp}) · 率先击杀 ${targetKills} 人获胜</div>
        <div class="ag-grid" style="grid-template-columns:1fr 1fr;margin-bottom:10px;">${clsBtns}</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="sf-tdm">团队死斗 3v3 TDM</button>
          <button class="ag-btn amber" id="sf-ffa">孤胆生存 1v4</button>
          <button class="ag-btn" id="sf-map">地图: ${MAPS[mapIdx].name}</button>
        </div>
        <div class="ag-hint">A/D 移动 · W/Space 跳 · S 穿层 · 鼠标瞄准射击 · R 换弹 · Q 切枪 · E 释放连杀技</div>
      </div>`;
    overlay.querySelectorAll('[data-ci]').forEach((b) => {
      b.onclick = () => { classIdx = Number(b.dataset.ci); sfx.play('click', 0.35); showTitle(); };
    });
    overlay.querySelector('#sf-map').onclick = () => { mapIdx = (mapIdx + 1) % MAPS.length; sfx.play('click', 0.35); showTitle(); };
    overlay.querySelector('#sf-tdm').onclick = () => { mode = 'tdm'; targetKills = 15; startMatch(); };
    overlay.querySelector('#sf-ffa').onclick = () => { mode = 'ffa'; targetKills = 12; startMatch(); };
  }

  function fireWeapon(u) {
    const w = u.slot === 0 ? u.cls.w1 : u.cls.w2;
    if (u.fireCd > 0 || u.reloadT > 0) return;
    if (u.ammo[u.slot] <= 0) { u.reloadT = 1.1; return; }
    if (!(allUnlocked && u.isPlayer)) u.ammo[u.slot] -= 1;
    u.fireCd = w.rof;
    const mult = (u.buffT > 0 && u.cls.id === 'assassin') ? 1.85 : 1.0;
    for (let i = 0; i < w.pellets; i++) {
      const a = u.aim + rand(-w.spread, w.spread);
      bullets.push({
        owner: u, team: u.team, x: u.x + Math.cos(a) * 18, y: u.y - 18 + Math.sin(a) * 18,
        vx: Math.cos(a) * w.spd, vy: Math.sin(a) * w.spd,
        dmg: w.dmg * mult, boom: !!w.boom, life: 1.3, col: u.team === 'blue' ? '#fde047' : '#fb7185',
      });
    }
    sfx.play(w.boom ? 'boom' : 'shoot', u.isPlayer ? 0.38 : 0.16, 45);
    if (u.ammo[u.slot] <= 0) u.reloadT = 1.1;
  }

  function triggerKillstreak(u) {
    if (u.streak < 100 && !(allUnlocked && u.isPlayer)) return;
    u.streak = 0;
    u.buffT = 6.0;
    sfx.play('super', 0.55);
    if (u.cls.id === 'medic') {
      for (const a of units) if (a.team === u.team && a.alive) a.hp = a.maxHp;
      killFeed.unshift({ txt: `${u.name} 激活全队纳米治疗!`, t: 3.0, col: '#22c55e' });
    } else if (u.cls.id === 'commando') {
      for (let i = 0; i < 6; i++) {
        bullets.push({ owner: u, team: u.team, x: 100 + i * 120, y: 15, vx: rand(-30, 30), vy: 480, dmg: 85, boom: true, life: 1.6, col: '#f97316' });
      }
      killFeed.unshift({ txt: `${u.name} 呼叫精确导弹轰炸!`, t: 3.0, col: '#f97316' });
    } else {
      killFeed.unshift({ txt: `${u.name} 激活 ${u.cls.streak}!`, t: 3.0, col: '#38bdf8' });
    }
  }

  function burst(x, y, col, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(40, 220);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.16, 0.42), col, r: rand(2, 5) });
    }
  }

  function damageUnit(att, tgt, dmg, headshot) {
    if (!tgt.alive) return;
    if (tgt.buffT > 0 && tgt.cls.id === 'tank') dmg *= 0.4;
    const total = Math.round(dmg * (headshot ? 1.55 : 1));
    tgt.hp -= total;
    burst(tgt.x, tgt.y - 20, headshot ? '#fde047' : '#ef4444', headshot ? 10 : 5);
    if (tgt.hp <= 0) {
      tgt.alive = false;
      tgt.respawnT = 2.6;
      att.streak = Math.min(100, att.streak + 35);
      if (att.team === 'blue') scoreBlue += 1; else scoreRed += 1;
      if (att.isPlayer) { xp += headshot ? 45 : 30; if (xp >= rank * 120) { xp -= rank * 120; rank += 1; } }
      killFeed.unshift({ txt: `${att.name} ${headshot ? '爆头击杀' : '击杀'} ${tgt.name}`, t: 3.2, col: att.team === 'blue' ? '#38bdf8' : '#fb7185' });
      if (killFeed.length > 4) killFeed.pop();
      sfx.play('boom', 0.4);
    } else if (att.isPlayer || tgt.isPlayer) {
      sfx.play('hit', 0.3, 60);
    }
  }

  function step(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = killFeed.length - 1; i >= 0; i--) { killFeed[i].t -= dt; if (killFeed[i].t <= 0) killFeed.splice(i, 1); }

    if (state !== 'play') {
      for (const k in justPressed) delete justPressed[k];
      return;
    }

    const map = MAPS[mapIdx];

    for (const pk of pickups) if (pk.cd > 0) pk.cd -= dt;

    for (const u of units) {
      if (!u.alive) {
        u.respawnT -= dt;
        if (u.respawnT <= 0) {
          u.alive = true; u.hp = u.maxHp;
          u.x = u.team === 'blue' ? rand(60, 220) : rand(W - 220, W - 60);
          u.y = 180; u.vx = 0; u.vy = 0;
          u.ammo = [u.cls.w1.mag, u.cls.w2.mag]; u.reloadT = 0;
        }
        continue;
      }
      if (u.fireCd > 0) u.fireCd -= dt;
      if (u.buffT > 0) u.buffT -= dt;
      if (u.dropT > 0) u.dropT -= dt;
      if (u.reloadT > 0) {
        u.reloadT -= dt;
        if (u.reloadT <= 0) u.ammo[u.slot] = u.slot === 0 ? u.cls.w1.mag : u.cls.w2.mag;
      }

      let mx = 0, jmp = false, drop = false, shoot = false;
      if (u.isPlayer) {
        mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
        jmp = justPressed.KeyW || justPressed.Space || justPressed.ArrowUp;
        drop = keys.KeyS || keys.ArrowDown;
        u.aim = Math.atan2(mouse.y - (u.y - 18), mouse.x - u.x);
        shoot = mouse.down || keys.KeyJ;
        if (justPressed.KeyQ) u.slot = 1 - u.slot;
        if (justPressed.Digit1) u.slot = 0;
        if (justPressed.Digit2) u.slot = 1;
        if (justPressed.KeyR && u.reloadT <= 0) u.reloadT = 1.0;
        if (justPressed.KeyE) triggerKillstreak(u);
      } else {
        // AI unit
        u.aiT -= dt;
        const foes = units.filter((f) => f.alive && f.team !== u.team && !(f.buffT > 0 && f.cls.id === 'assassin'));
        let foe = null, bestD = 9999;
        for (const f of foes) { const d = dist(u.x, u.y, f.x, f.y); if (d < bestD) { bestD = d; foe = f; } }
        if (u.aiT <= 0) {
          u.aiT = rand(0.45, 1.1);
          u.aiDir = foe ? Math.sign(foe.x - u.x) || 1 : (Math.random() < 0.5 ? -1 : 1);
          if (foe && foe.y < u.y - 45 && u.onGround) jmp = true;
          else if (foe && foe.y > u.y + 70 && u.y < 520) drop = true;
          else if (Math.random() < 0.22 && u.onGround) jmp = true;
        }
        mx = bestD < 140 ? -u.aiDir * 0.5 : u.aiDir;
        if (foe) {
          u.aim = Math.atan2((foe.y - 18) - (u.y - 18), foe.x - u.x) + rand(-0.08, 0.08);
          if (bestD < 520) shoot = true;
        }
        if (u.streak >= 100) triggerKillstreak(u);
      }

      u.vx = mx * u.cls.spd;
      if (jmp && u.onGround) { u.vy = -495; u.onGround = false; if (u.isPlayer) sfx.play('jump', 0.25); }
      if (drop) u.dropT = 0.22;

      const prevY = u.y;
      u.vy += 1180 * dt;
      u.x = clamp(u.x + u.vx * dt, 18, W - 18);
      u.y += u.vy * dt;
      u.onGround = false;
      for (const pl of map.plats) {
        const isFloor = pl.y >= 535;
        if (!isFloor && u.dropT > 0) continue;
        if (u.vy >= 0 && u.x + 12 > pl.x && u.x - 12 < pl.x + pl.w && prevY <= pl.y + 4 && u.y >= pl.y) {
          u.y = pl.y; u.vy = 0; u.onGround = true; break;
        }
      }

      if (shoot) fireWeapon(u);

      for (const pk of pickups) {
        if (pk.cd <= 0 && dist(u.x, u.y - 16, pk.x, pk.y) < 28) {
          pk.cd = 10;
          if (pk.kind === 'hp') u.hp = Math.min(u.maxHp, u.hp + 60);
          else u.ammo = [u.cls.w1.mag, u.cls.w2.mag];
          if (u.isPlayer) sfx.play('coin', 0.4);
        }
      }
    }
    for (const k in justPressed) delete justPressed[k];

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt;
      let hit = b.x < 0 || b.x > W || b.y < 0 || b.y > 545;
      for (const u of units) {
        if (!u.alive || u.team === b.team) continue;
        if (Math.abs(b.x - u.x) < 15 && b.y > u.y - 40 && b.y < u.y) {
          const head = b.y < u.y - 26;
          if (b.boom) {
            burst(b.x, b.y, '#f97316', 18);
            for (const u2 of units) if (u2.alive && u2.team !== b.team && dist(b.x, b.y, u2.x, u2.y - 18) < 82) damageUnit(b.owner, u2, b.dmg, false);
          } else {
            damageUnit(b.owner, u, b.dmg, head);
          }
          hit = true; break;
        }
      }
      if (hit || b.life <= 0) {
        if (b.boom && b.y >= 540) {
          burst(b.x, 535, '#f97316', 16);
          for (const u2 of units) if (u2.alive && u2.team !== b.team && dist(b.x, 535, u2.x, u2.y - 18) < 82) damageUnit(b.owner, u2, b.dmg, false);
        }
        bullets.splice(i, 1);
      }
    }

    if (scoreBlue >= targetKills || scoreRed >= targetKills) {
      const won = scoreBlue >= targetKills;
      state = 'over';
      sfx.play(won ? 'win' : 'lose', 0.55);
      overlay.innerHTML = `<div class="ag-panel"><h2>${won ? 'VICTORY · 战役胜利!' : 'DEFEAT · 战败撤退'}</h2><div class="ag-sub">蓝队 ${scoreBlue} : ${scoreRed} 红队 · 军衔 Lv.${rank}</div><div class="ag-row"><button class="ag-btn primary" id="sf-re">再来一战</button><button class="ag-btn" id="sf-home">更换兵种</button></div></div>`;
      overlay.querySelector('#sf-re').onclick = startMatch;
      overlay.querySelector('#sf-home').onclick = showTitle;
    }
  }

  function draw() {
    const map = MAPS[mapIdx];
    ctx.fillStyle = map.sky;
    ctx.fillRect(0, 0, W, H);

    // Subtle steel grid background
    ctx.strokeStyle = 'rgba(255,255,255,0.04)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // Platforms
    for (const pl of map.plats) {
      ctx.fillStyle = map.platCol; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
      ctx.fillStyle = '#ea580c'; ctx.fillRect(pl.x, pl.y, pl.w, 3);
    }

    // Pickups
    for (const pk of pickups) {
      if (pk.cd > 0) continue;
      ctx.fillStyle = pk.kind === 'hp' ? '#22c55e' : '#eab308';
      ctx.fillRect(pk.x - 10, pk.y - 10, 20, 16);
      ctx.fillStyle = '#0f172a'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(pk.kind === 'hp' ? '+' : 'A', pk.x, pk.y + 2);
    }

    // Units
    for (const u of units) {
      if (!u.alive) continue;
      ctx.save();
      ctx.translate(u.x, u.y);
      if (u.buffT > 0 && u.cls.id === 'assassin') ctx.globalAlpha = 0.35;
      ctx.fillStyle = u.team === 'blue' ? '#2563eb' : '#dc2626';
      ctx.fillRect(-10, -30, 20, 22);
      ctx.fillStyle = u.cls.col;
      ctx.fillRect(-8, -42, 16, 13);
      // Gun barrel
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(Math.cos(u.aim) * 22, -20 + Math.sin(u.aim) * 22); ctx.stroke();
      ctx.restore();
      // HP bar
      ctx.fillStyle = '#111827'; ctx.fillRect(u.x - 16, u.y - 52, 32, 5);
      ctx.fillStyle = u.team === 'blue' ? '#38bdf8' : '#ef4444';
      ctx.fillRect(u.x - 16, u.y - 52, 32 * clamp(u.hp / u.maxHp, 0, 1), 5);
    }

    for (const b of bullets) {
      ctx.fillStyle = b.col;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.boom ? 5 : 3, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of particles) {
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }

    // Top score & bottom HUD
    ctx.fillStyle = 'rgba(12,16,22,0.86)'; ctx.fillRect(W / 2 - 120, 8, 240, 34);
    ctx.strokeStyle = '#3c4d5e'; ctx.strokeRect(W / 2 - 120, 8, 240, 34);
    ctx.fillStyle = '#38bdf8'; ctx.font = '900 18px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`BLUE ${scoreBlue}`, W / 2 - 58, 31);
    ctx.fillStyle = '#94a3b8'; ctx.fillText(`/${targetKills}/`, W / 2, 31);
    ctx.fillStyle = '#fb7185'; ctx.fillText(`${scoreRed} RED`, W / 2 + 58, 31);

    const hero = units[0];
    if (hero) {
      const w = hero.slot === 0 ? hero.cls.w1 : hero.cls.w2;
      ctx.fillStyle = 'rgba(12,16,22,0.88)'; ctx.fillRect(10, H - 52, 330, 42);
      ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`${hero.cls.name}  HP ${Math.max(0, Math.round(hero.hp))}/${hero.maxHp}  ${w.name} ${hero.reloadT > 0 ? '换弹中...' : `${hero.ammo[hero.slot]}/${w.mag}`}`, 18, H - 32);
      ctx.fillStyle = '#334155'; ctx.fillRect(18, H - 22, 180, 7);
      ctx.fillStyle = hero.streak >= 100 ? '#f59e0b' : '#38bdf8';
      ctx.fillRect(18, H - 22, 180 * clamp(hero.streak / 100, 0, 1), 7);
      ctx.fillStyle = '#fdba74'; ctx.font = 'bold 10px sans-serif';
      ctx.fillText(hero.streak >= 100 ? '[E] 连杀技就绪!' : `连杀能 ${Math.round(hero.streak)}%`, 206, H - 15);
    }

    // Kill feed
    killFeed.forEach((kf, idx) => {
      ctx.fillStyle = kf.col; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(kf.txt, W - 14, 24 + idx * 16);
    });

    // Crosshair
    if (state === 'play') {
      ctx.strokeStyle = '#fdba74'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 9, 0, Math.PI * 2);
      ctx.moveTo(mouse.x - 14, mouse.y); ctx.lineTo(mouse.x + 14, mouse.y);
      ctx.moveTo(mouse.x, mouse.y - 14); ctx.lineTo(mouse.x, mouse.y + 14); ctx.stroke();
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, mode, scoreBlue, scoreRed }), showTitle };
}

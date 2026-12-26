// Territory War (火柴人领军守城) — Native HTML5 turn-based stickman artillery combat.
const W = 650, H = 500;
const WATER_Y = 472;

class SoundBank {
  constructor(base) { this.base = base; this.buf = {}; this.muted = false; this.ctx = null; }
  async loadAll(map) {
    await Promise.all(Object.entries(map || {}).map(async ([k, f]) => {
      try {
        const res = await fetch(`${this.base}/${f}?v=1`);
        if (res.ok) this.buf[k] = await res.arrayBuffer();
      } catch {}
    }));
  }
  play(key, vol = 0.48) {
    if (this.muted || !this.buf[key]) return;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.ctx.decodeAudioData(this.buf[key].slice(0), (b) => {
        const s = this.ctx.createBufferSource();
        const g = this.ctx.createGain();
        g.gain.value = vol;
        s.buffer = b; s.connect(g).connect(this.ctx.destination); s.start();
      }, () => {});
    } catch {}
  }
}

const loadImg = (src) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export async function startStickCastle({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="sc-screen"><div class="sc-logo">TERRITORY WAR<small>火柴人领军守城 · LOADING...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/stickcastle_data.json?v=1').then((r) => r.json()),
    fetch('data/stickcastle_sounds.json?v=1').then((r) => r.json()),
  ]);

  const bgs = {}, terrains = {};
  await Promise.all([
    sound.loadAll(sndMap),
    ...data.maps.map((m) => loadImg(m.bg).then((im) => { bgs[m.id] = im; })),
    ...data.maps.map((m) => loadImg(m.terrain).then((im) => { terrains[m.id] = im; })),
  ]);

  // Offscreen destructible terrain canvas + pixel collision mask
  const tCanvas = document.createElement('canvas');
  tCanvas.width = W; tCanvas.height = H;
  const tCtx = tCanvas.getContext('2d', { willReadFrequently: true });
  let tData = null;

  let unlockAll = false;
  let state = 'menu'; // menu | play | pause | gameover
  let mode = 'campaign'; // campaign | challenge | custom
  let mapIdx = 0;
  let challengeIdx = 0;
  let vsCpu = true;
  let teamSize = 3;
  let teamNames = ['BLUE SQUAD', 'RED SQUAD'];

  let units = [];
  let rings = [];
  let projectiles = [];
  let particles = [];
  let turnTeam = 0;
  let turnIdx = [0, 0];
  let turnTimer = 25;
  let moveStamina = 100;
  let weapon = 'rifle'; // rifle | grenade | boot
  let wind = 0;
  let hasFired = false;
  let endTurnDelay = 0;
  let charging = false;
  let power = 0;
  let mouse = { x: W / 2, y: H / 2 };
  let keys = {};
  let winner = null;
  let stats = [{ dmg: 0, kills: 0, shots: 0, ringOuts: 0 }, { dmg: 0, kills: 0, shots: 0, ringOuts: 0 }];

  unlockBtn.onclick = () => {
    unlockAll = !unlockAll;
    unlockBtn.classList.toggle('active', unlockAll);
    unlockBtn.textContent = unlockAll ? '🔓 全关卡解锁' : '🔒 经典进度';
    if (state === 'menu') renderMenu();
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  function syncMask() {
    tData = tCtx.getImageData(0, 0, W, H).data;
  }
  function isSolid(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    if (ix < 0 || ix >= W || iy < 0) return false;
    if (iy >= H) return false;
    return tData[(iy * W + ix) * 4 + 3] > 90;
  }
  function carveCrater(x, y, r) {
    tCtx.save();
    tCtx.globalCompositeOperation = 'destination-out';
    tCtx.beginPath(); tCtx.arc(x, y, r, 0, Math.PI * 2); tCtx.fill();
    tCtx.restore();
    syncMask();
  }
  function findGroundY(x, startY = 80) {
    for (let y = startY; y < WATER_Y + 10; y++) {
      if (isSolid(x, y)) return y;
    }
    return 330;
  }

  function loadMap(mapId) {
    tCtx.clearRect(0, 0, W, H);
    const im = terrains[mapId];
    if (im) {
      tCtx.drawImage(im, 0, 0, W, H);
    } else {
      tCtx.fillStyle = '#3b6b33';
      tCtx.fillRect(60, 360, 230, 120);
      tCtx.fillRect(360, 360, 230, 120);
    }
    syncMask();
  }

  function makeUnit(team, x, name, hp = 100) {
    const gy = findGroundY(x, 60);
    return {
      team, x, y: gy - 14, vx: 0, vy: 0, hp, maxHp: hp,
      dir: team === 0 ? 1 : -1, name, alive: true, onGround: false, hitFlash: 0,
    };
  }

  function startMatch() {
    state = 'play';
    overlay.innerHTML = '';
    const map = mode === 'challenge'
      ? data.maps[data.challenges[challengeIdx].mapId - 1]
      : data.maps[mapIdx % data.maps.length];
    loadMap(map.id);
    units = []; rings = []; projectiles = []; particles = [];
    turnTeam = 0; turnIdx = [0, 0];
    turnTimer = mode === 'challenge' ? 60 : 25;
    moveStamina = 100; hasFired = false; endTurnDelay = 0; charging = false; power = 0;
    weapon = mode === 'challenge' && data.challenges[challengeIdx].type === 'grenade_rings' ? 'grenade'
      : mode === 'challenge' && data.challenges[challengeIdx].type === 'boot_ringout' ? 'boot' : 'rifle';
    wind = Math.round((Math.random() - 0.5) * 14);
    winner = null;
    stats = [{ dmg: 0, kills: 0, shots: 0, ringOuts: 0 }, { dmg: 0, kills: 0, shots: 0, ringOuts: 0 }];

    if (mode === 'challenge') {
      const ch = data.challenges[challengeIdx];
      units.push(makeUnit(0, 145, 'HERO', 100));
      if (ch.type === 'grenade_rings') {
        const pts = challengeIdx === 0
          ? [[280, 260], [410, 210], [520, 290]]
          : [[245, 220], [345, 165], [460, 240], [545, 195]];
        pts.forEach(([rx, ry]) => rings.push({ x: rx, y: ry, r: 22, hit: false }));
      } else if (ch.type === 'rifle_targets') {
        [290, 365, 435, 505, 560].forEach((x, i) => units.push(makeUnit(1, x, `TGT ${i + 1}`, 25)));
      } else {
        [250, 385, 515].forEach((x, i) => units.push(makeUnit(1, x, `GUARD ${i + 1}`, 60)));
      }
    } else {
      const n = mode === 'campaign' ? clamp(2 + Math.floor(mapIdx / 2), 2, 4) : teamSize;
      for (let i = 0; i < n; i++) {
        units.push(makeUnit(0, 110 + i * (150 / Math.max(1, n - 1)), `B${i + 1}`, 100));
        units.push(makeUnit(1, W - 110 - i * (150 / Math.max(1, n - 1)), `R${i + 1}`, 100));
      }
    }
    sound.play('addplayer', 0.45);
  }

  function currentUnit() {
    const alive = units.filter((u) => u.alive && u.team === turnTeam);
    if (!alive.length) return null;
    return alive[turnIdx[turnTeam] % alive.length];
  }

  function nextTurn() {
    if (mode === 'challenge') {
      hasFired = false; moveStamina = 100; turnTimer = 60;
      return;
    }
    turnIdx[turnTeam]++;
    turnTeam = 1 - turnTeam;
    turnTimer = 25; moveStamina = 100; hasFired = false; endTurnDelay = 0;
    charging = false; power = 0;
    wind = Math.round((Math.random() - 0.5) * 14);
    if (vsCpu && turnTeam === 1) {
      setTimeout(runCpuTurn, 650);
    }
  }

  function checkVictory() {
    if (state !== 'play') return;
    if (mode === 'challenge') {
      const ch = data.challenges[challengeIdx];
      if (ch.type === 'grenade_rings' && rings.every((r) => r.hit)) {
        winner = 0; sound.play('complete', 0.55); renderGameOver();
      } else if (ch.type !== 'grenade_rings' && units.filter((u) => u.team === 1 && u.alive).length === 0) {
        winner = 0; sound.play('complete', 0.55); renderGameOver();
      }
      return;
    }
    const a0 = units.filter((u) => u.team === 0 && u.alive).length;
    const a1 = units.filter((u) => u.team === 1 && u.alive).length;
    if (a0 === 0 || a1 === 0) {
      winner = a0 > 0 ? 0 : 1;
      sound.play('complete', 0.55);
      renderGameOver();
    }
  }

  function fireRifle(u, ang) {
    u.dir = Math.cos(ang) >= 0 ? 1 : -1;
    hasFired = true; endTurnDelay = 1.1;
    stats[u.team].shots++;
    sound.play('shot1', 0.5);
    const sx = u.x + Math.cos(ang) * 16, sy = u.y - 6 + Math.sin(ang) * 16;
    projectiles.push({ kind: 'bullet', team: u.team, x: sx, y: sy, vx: Math.cos(ang) * 16, vy: Math.sin(ang) * 16, life: 1.6 });
  }

  function fireGrenade(u, ang, pwr) {
    u.dir = Math.cos(ang) >= 0 ? 1 : -1;
    hasFired = true; endTurnDelay = 2.8;
    stats[u.team].shots++;
    sound.play('grenade', 0.45);
    const sp = 5.5 + (pwr / 100) * 11.5;
    projectiles.push({ kind: 'grenade', team: u.team, x: u.x, y: u.y - 10, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, fuse: 2.3 });
  }

  function useBoot(u) {
    hasFired = true; endTurnDelay = 0.9;
    stats[u.team].shots++;
    sound.play('kick', 0.5);
    units.forEach((e) => {
      if (e !== u && e.alive && Math.hypot(e.x - u.x, e.y - u.y) < 42) {
        const ang = Math.atan2(e.y - u.y - 12, e.x - u.x);
        e.vx = Math.cos(ang) * 11.5;
        e.vy = -7.5;
        e.hp = Math.max(0, e.hp - 15);
        e.hitFlash = 0.25;
        stats[u.team].dmg += 15;
        if (e.hp <= 0) { e.alive = false; stats[u.team].kills++; }
      }
    });
    for (let i = 0; i < 8; i++) particles.push({ x: u.x + u.dir * 16, y: u.y, vx: u.dir * (2 + Math.random() * 3), vy: (Math.random() - 0.5) * 4, life: 0.35, col: '#f5c35d' });
  }

  function explode(x, y, r, team) {
    carveCrater(x, y, r);
    sound.play('explosion', 0.58);
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 6;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2, life: 0.5 + Math.random() * 0.3, col: i % 2 ? '#ffae33' : '#d94828' });
    }
    units.forEach((e) => {
      if (!e.alive) return;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < r + 24) {
        const fall = 1 - d / (r + 32);
        const dmg = Math.round(48 * Math.max(0.25, fall));
        e.hp = Math.max(0, e.hp - dmg);
        e.hitFlash = 0.3;
        const a = Math.atan2(e.y - y - 10, e.x - x);
        e.vx += Math.cos(a) * 9 * fall;
        e.vy += Math.sin(a) * 9 * fall - 3.5;
        if (e.team !== team) stats[team].dmg += dmg;
        if (e.hp <= 0) { e.alive = false; if (e.team !== team) stats[team].kills++; }
      }
    });
  }

  function runCpuTurn() {
    if (state !== 'play' || turnTeam !== 1 || !vsCpu) return;
    const u = currentUnit();
    const target = units.filter((e) => e.alive && e.team === 0).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
    if (!u || !target) return;
    const d = Math.hypot(target.x - u.x, target.y - u.y);
    if (d < 36) { useBoot(u); }
    else if (Math.random() < 0.55) {
      const ang = Math.atan2(target.y - u.y + (Math.random() - 0.5) * 14, target.x - u.x);
      fireRifle(u, ang);
    } else {
      const dx = target.x - u.x;
      const ang = dx < 0 ? -Math.PI * 0.72 : -Math.PI * 0.28;
      fireGrenade(u, ang, clamp(Math.abs(dx) * 0.22, 35, 95));
    }
  }

  function renderMenu() {
    state = 'menu';
    overlay.innerHTML = `
      <div class="sc-screen">
        <div class="sc-row" style="justify-content:space-between;">
          <div class="sc-logo">TERRITORY WAR<small>火柴人领军守城 · TURN-BASED STICKMAN ARTILLERY</small></div>
          <div class="sc-modes">
            <button class="sc-chip ${mode === 'campaign' ? 'active' : ''}" data-mode="campaign">战役 (6 关)</button>
            <button class="sc-chip ${mode === 'challenge' ? 'active' : ''}" data-mode="challenge">挑战任务 (4)</button>
            <button class="sc-chip ${mode === 'custom' ? 'active' : ''}" data-mode="custom">自定义对战</button>
          </div>
        </div>

        ${mode === 'campaign' ? `
          <div class="sc-modes">
            ${data.maps.map((m, i) => `<button class="sc-chip ${mapIdx === i ? 'active' : ''}" data-map="${i}">${i + 1}. ${m.name}</button>`).join('')}
          </div>
          <div style="font-size:12px;color:#c9d8e6;">循序渐进击败 6 大可破坏地形关卡的红队火柴人军团（支持步枪、手雷炸坑与飞脚坠海）。</div>
        ` : mode === 'challenge' ? `
          <div class="sc-modes">
            ${data.challenges.map((c, i) => `<button class="sc-chip ${challengeIdx === i ? 'active' : ''}" data-ch="${i}">${c.name}</button>`).join('')}
          </div>
          <div style="background:rgba(24,36,48,0.9);border:1px solid #415870;border-radius:5px;padding:10px 14px;font-size:12px;color:#f3d285;">
            ${data.challenges[challengeIdx].brief}
          </div>
        ` : `
          <div class="sc-panel">
            <label class="sc-field">蓝队名称<input id="sc-t1" value="${teamNames[0]}" maxlength="14" /></label>
            <label class="sc-field">红队名称<input id="sc-t2" value="${teamNames[1]}" maxlength="14" /></label>
            <label class="sc-field">对手模式
              <select id="sc-vs"><option value="cpu" ${vsCpu ? 'selected' : ''}>1P vs CPU 电脑</option><option value="p2" ${!vsCpu ? 'selected' : ''}>1P vs 2P 同屏热座</option></select>
            </label>
            <label class="sc-field">每队人数
              <select id="sc-cnt">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${teamSize === n ? 'selected' : ''}>${n} 名火柴人</option>`).join('')}</select>
            </label>
          </div>
          <div class="sc-modes">${data.maps.map((m, i) => `<button class="sc-chip ${mapIdx === i ? 'active' : ''}" data-map="${i}">${m.name}</button>`).join('')}</div>
        `}

        <div class="sc-row" style="justify-content:space-between;">
          <span style="font-size:11px;color:#b2c4d4;">A/D 移动 · W 跳 · 1 步枪 · 2 手雷(蓄力) · 3 飞脚</span>
          <button class="sc-btn primary" id="sc-start-btn">▶ 开始战斗 PLAY</button>
        </div>
      </div>`;

    overlay.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { mode = b.dataset.mode; renderMenu(); });
    overlay.querySelectorAll('[data-map]').forEach((b) => b.onclick = () => { mapIdx = Number(b.dataset.map); renderMenu(); });
    overlay.querySelectorAll('[data-ch]').forEach((b) => b.onclick = () => { challengeIdx = Number(b.dataset.ch); renderMenu(); });
    overlay.querySelector('#sc-start-btn').onclick = () => {
      if (mode === 'custom') {
        teamNames = [overlay.querySelector('#sc-t1').value || 'BLUE SQUAD', overlay.querySelector('#sc-t2').value || 'RED SQUAD'];
        vsCpu = overlay.querySelector('#sc-vs').value === 'cpu';
        teamSize = Number(overlay.querySelector('#sc-cnt').value);
      } else { vsCpu = true; }
      startMatch();
    };
  }

  function renderPause() {
    overlay.innerHTML = `
      <div class="sc-modal-wrap"><div class="sc-card" style="text-align:center;">
        <h3>回合暂停 · PAUSED</h3>
        <div class="sc-row" style="justify-content:center;">
          <button class="sc-btn primary" id="sc-res">继续游戏</button>
          <button class="sc-btn" id="sc-rst">重开本局</button>
          <button class="sc-btn" id="sc-mn">返回主菜单</button>
        </div>
      </div></div>`;
    overlay.querySelector('#sc-res').onclick = () => { state = 'play'; overlay.innerHTML = ''; };
    overlay.querySelector('#sc-rst').onclick = startMatch;
    overlay.querySelector('#sc-mn').onclick = renderMenu;
  }

  function renderGameOver() {
    state = 'gameover';
    const title = winner === 0 ? `🏆 ${teamNames[0]} 胜利!` : `💥 ${teamNames[1]} 胜利!`;
    overlay.innerHTML = `
      <div class="sc-modal-wrap"><div class="sc-card" style="text-align:center;">
        <h3 style="font-size:20px;">${title}</h3>
        <p>${teamNames[0]}：伤害 ${stats[0].dmg} · 击倒 ${stats[0].kills} · 坠海 ${stats[0].ringOuts}</p>
        <p>${teamNames[1]}：伤害 ${stats[1].dmg} · 击倒 ${stats[1].kills} · 坠海 ${stats[1].ringOuts}</p>
        <div class="sc-row" style="justify-content:center;margin-top:6px;">
          <button class="sc-btn primary" id="sc-again">${mode === 'campaign' && winner === 0 && mapIdx < 5 ? '下一关卡' : '再来一局'}</button>
          <button class="sc-btn" id="sc-menu">返回主菜单</button>
        </div>
      </div></div>`;
    overlay.querySelector('#sc-again').onclick = () => {
      if (mode === 'campaign' && winner === 0 && mapIdx < 5) mapIdx++;
      startMatch();
    };
    overlay.querySelector('#sc-menu').onclick = renderMenu;
  }

  function step(dt) {
    if (state !== 'play') return;
    const act = currentUnit();
    if (hasFired) {
      endTurnDelay -= dt;
      if (endTurnDelay <= 0 && projectiles.length === 0) {
        checkVictory();
        if (state === 'play') nextTurn();
      }
    } else if (!(vsCpu && turnTeam === 1)) {
      turnTimer -= dt;
      if (turnTimer <= 0) nextTurn();
      if (act && moveStamina > 0) {
        let mv = 0;
        if (keys['KeyA'] || keys['ArrowLeft']) mv -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) mv += 1;
        if (mv) {
          act.dir = mv;
          const nx = clamp(act.x + mv * 1.9, 18, W - 18);
          if (!isSolid(nx, act.y + 4)) { act.x = nx; moveStamina = Math.max(0, moveStamina - 24 * dt); }
          else if (!isSolid(nx, act.y - 6)) { act.x = nx; act.y -= 6; moveStamina = Math.max(0, moveStamina - 28 * dt); }
        }
      }
      if (charging) {
        power = Math.min(100, power + 95 * dt);
      }
    }

    // Unit physics
    for (const u of units) {
      if (!u.alive) continue;
      u.hitFlash = Math.max(0, u.hitFlash - dt);
      u.vy += 15 * dt;
      u.x = clamp(u.x + u.vx * dt * 26, -20, W + 20);
      u.vx *= 0.9;
      const ny = u.y + u.vy * dt * 26;
      if (u.vy >= 0 && isSolid(u.x, ny + 14)) {
        u.vy = 0; u.onGround = true;
        while (isSolid(u.x, u.y + 13) && u.y > 10) u.y -= 1;
      } else {
        u.y = ny; u.onGround = false;
      }
      if (u.y > WATER_Y + 6 || u.x < -8 || u.x > W + 8) {
        u.alive = false;
        sound.play('splash', 0.55);
        stats[1 - u.team].ringOuts++;
        for (let i = 0; i < 14; i++) particles.push({ x: clamp(u.x, 12, W - 12), y: WATER_Y, vx: (Math.random() - 0.5) * 6, vy: -3 - Math.random() * 5, life: 0.6, col: '#9ad8ff' });
        checkVictory();
      }
    }

    // Projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      if (p.kind === 'bullet') {
        p.x += p.vx; p.y += p.vy; p.life -= dt;
        let remove = p.life <= 0 || p.x < 0 || p.x > W || p.y > H || isSolid(p.x, p.y);
        if (isSolid(p.x, p.y)) carveCrater(p.x, p.y, 6);
        for (const e of units) {
          if (!e.alive || e.team === p.team) continue;
          if (Math.hypot(e.x - p.x, (e.y - 4) - p.y) < 16) {
            e.hp = Math.max(0, e.hp - 25); e.vx += Math.sign(p.vx) * 6; e.vy -= 3; e.hitFlash = 0.25;
            stats[p.team].dmg += 25;
            if (e.hp <= 0) { e.alive = false; stats[p.team].kills++; }
            sound.play('shot2', 0.45);
            remove = true; break;
          }
        }
        if (remove) projectiles.splice(i, 1);
      } else {
        p.vx += (wind * 0.012);
        p.vy += 0.34;
        const nx = p.x + p.vx, ny = p.y + p.vy;
        if (isSolid(nx, p.y)) { p.vx *= -0.45; sound.play('tink', 0.25); } else p.x = nx;
        if (isSolid(p.x, ny)) { p.vy *= -0.48; p.vx *= 0.82; sound.play('tink', 0.25); } else p.y = ny;
        rings.forEach((r) => {
          if (!r.hit && Math.hypot(r.x - p.x, r.y - p.y) < r.r + 6) {
            r.hit = true; sound.play('ring', 0.55);
          }
        });
        p.fuse -= dt;
        if (p.fuse <= 0 || p.y > WATER_Y + 6) {
          if (p.y <= WATER_Y + 6) explode(p.x, p.y, 44, p.team);
          else sound.play('splash', 0.45);
          projectiles.splice(i, 1);
        }
      }
    }

    for (const pt of particles) { pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.16; pt.life -= dt; }
    particles = particles.filter((pt) => pt.life > 0);
  }

  function draw() {
    const map = mode === 'challenge'
      ? data.maps[data.challenges[challengeIdx].mapId - 1]
      : data.maps[mapIdx % data.maps.length];
    if (bgs[map.id]) ctx.drawImage(bgs[map.id], 0, 0, W, H);
    else { ctx.fillStyle = '#6da5d4'; ctx.fillRect(0, 0, W, H); }

    ctx.drawImage(tCanvas, 0, 0);

    // Animated water strip
    ctx.fillStyle = 'rgba(30, 108, 178, 0.72)';
    ctx.fillRect(0, WATER_Y, W, H - WATER_Y);

    // Rings (challenge)
    for (const r of rings) {
      ctx.strokeStyle = r.hit ? '#4ee699' : '#fff5c2';
      ctx.lineWidth = r.hit ? 3 : 4;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
    }

    const act = currentUnit();
    // Stickmen
    for (const u of units) {
      if (!u.alive) continue;
      ctx.save(); ctx.translate(u.x, u.y);
      const col = u.hitFlash > 0 ? '#ffffff' : '#121212';
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
      // Head + headband
      ctx.beginPath(); ctx.arc(0, -14, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = u.team === 0 ? '#2b82d9' : '#d9382b';
      ctx.fillRect(-7, -18, 14, 4);
      // Body & limbs
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(0, 6);
      ctx.moveTo(0, 6); ctx.lineTo(-6, 15); ctx.moveTo(0, 6); ctx.lineTo(6, 15);
      ctx.moveTo(0, -4); ctx.lineTo(u.dir * 12, -1); ctx.stroke();
      // Active arrow & HP bar
      if (u === act && state === 'play') {
        ctx.fillStyle = '#f5c35d';
        ctx.beginPath(); ctx.moveTo(0, -28); ctx.lineTo(-5, -35); ctx.lineTo(5, -35); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#111'; ctx.fillRect(-13, -25, 26, 4);
      ctx.fillStyle = u.team === 0 ? '#4ec2ff' : '#ff6b57';
      ctx.fillRect(-12, -24, 24 * clamp(u.hp / u.maxHp, 0, 1), 2);
      ctx.restore();
    }

    // Aim guide
    if (act && state === 'play' && !hasFired && !(vsCpu && turnTeam === 1)) {
      const ang = Math.atan2(mouse.y - (act.y - 6), mouse.x - act.x);
      ctx.strokeStyle = 'rgba(255, 232, 128, 0.8)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(act.x, act.y - 6);
      ctx.lineTo(act.x + Math.cos(ang) * 58, act.y - 6 + Math.sin(ang) * 58); ctx.stroke();
      ctx.setLineDash([]);
      if (charging) {
        ctx.fillStyle = '#111'; ctx.fillRect(act.x - 18, act.y - 44, 36, 6);
        ctx.fillStyle = '#f2a43a'; ctx.fillRect(act.x - 17, act.y - 43, 34 * (power / 100), 4);
      }
    }

    // Projectiles & particles
    for (const p of projectiles) {
      ctx.fillStyle = p.kind === 'grenade' ? '#2e4d23' : '#fff4b0';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.kind === 'grenade' ? 5 : 3, 0, Math.PI * 2); ctx.fill();
    }
    for (const pt of particles) {
      ctx.fillStyle = pt.col; ctx.globalAlpha = clamp(pt.life * 2, 0, 1);
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    }

    if (state === 'play' || state === 'pause') {
      ctx.fillStyle = 'rgba(18, 28, 38, 0.86)';
      ctx.fillRect(0, 0, W, 32);
      ctx.fillStyle = turnTeam === 0 ? '#6bb8ff' : '#ff8270';
      ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left';
      ctx.fillText(`TURN: ${teamNames[turnTeam]} · ${Math.ceil(turnTimer)}s   WIND: ${wind >= 0 ? '→' : '←'}${Math.abs(wind)}`, 12, 20);
      ctx.fillStyle = '#f5c35d'; ctx.textAlign = 'right';
      ctx.fillText(`[1] Rifle  [2] Grenade  [3] Boot  |  NOW: ${weapon.toUpperCase()}`, W - 12, 20);
    }
  }

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (W / r.width);
    mouse.y = (e.clientY - r.top) * (H / r.height);
  });
  canvas.addEventListener('mousedown', (e) => {
    if (state !== 'play' || hasFired || (vsCpu && turnTeam === 1)) return;
    const u = currentUnit(); if (!u) return;
    const ang = Math.atan2(mouse.y - (u.y - 6), mouse.x - u.x);
    if (weapon === 'rifle') fireRifle(u, ang);
    else if (weapon === 'boot') useBoot(u);
    else { charging = true; power = 20; }
  });
  window.addEventListener('mouseup', () => {
    if (!charging || state !== 'play') return;
    const u = currentUnit(); charging = false;
    if (u && weapon === 'grenade') fireGrenade(u, Math.atan2(mouse.y - (u.y - 6), mouse.x - u.x), power);
    power = 0;
  });
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (state === 'play') {
      if (e.code === 'Digit1') weapon = 'rifle';
      else if (e.code === 'Digit2') weapon = 'grenade';
      else if (e.code === 'Digit3') weapon = 'boot';
      else if ((e.code === 'KeyW' || e.code === 'ArrowUp') && !hasFired && !(vsCpu && turnTeam === 1)) {
        const u = currentUnit();
        if (u && u.onGround) { u.vy = -6.8; sound.play('jump', 0.35); }
      } else if (e.code === 'Space' && !hasFired && !(vsCpu && turnTeam === 1)) {
        e.preventDefault();
        const u = currentUnit(); if (!u) return;
        if (weapon === 'rifle') fireRifle(u, Math.atan2(mouse.y - (u.y - 6), mouse.x - u.x));
        else if (weapon === 'boot') useBoot(u);
        else if (!charging) { charging = true; power = 20; }
      } else if (e.code === 'Escape' || e.code === 'KeyP') { state = 'pause'; renderPause(); }
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) {
      state = 'play'; overlay.innerHTML = '';
    }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'Space' && charging && state === 'play') {
      const u = currentUnit(); charging = false;
      if (u && weapon === 'grenade') fireGrenade(u, Math.atan2(mouse.y - (u.y - 6), mouse.x - u.x), power);
      power = 0;
    }
  });

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    step(dt); draw(); requestAnimationFrame(loop);
  }
  renderMenu();
  requestAnimationFrame(loop);
  return { getState: () => ({ state, mode, weapon, turnTeam, wind }) };
}

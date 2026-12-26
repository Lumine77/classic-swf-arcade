// Commando Assault (士兵突袭) — Native HTML5 port of Miniclip's 3-mode tactical shooter.
const W = 680, H = 520;
const GROUND_Y = 372;

class SoundBank {
  constructor(base) { this.base = base; this.buf = {}; this.muted = false; this.ctx = null; this.last = {}; }
  async loadAll(map) {
    await Promise.all(Object.entries(map || {}).map(async ([k, f]) => {
      try {
        const res = await fetch(`${this.base}/${f}?v=1`);
        if (res.ok) this.buf[k] = await res.arrayBuffer();
      } catch {}
    }));
  }
  play(key, vol = 0.42, throttle = 65) {
    if (this.muted || !this.buf[key]) return;
    const now = performance.now();
    if (this.last[key] && now - this.last[key] < throttle) return;
    this.last[key] = now;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.ctx.decodeAudioData(this.buf[key].slice(0), (b) => {
        const s = this.ctx.createBufferSource();
        const g = this.ctx.createGain();
        g.gain.value = vol; s.buffer = b; s.connect(g).connect(this.ctx.destination); s.start();
      }, () => {});
    } catch {}
  }
}

const loadImg = (src) => new Promise((res) => {
  const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src;
});
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export async function startSoldierAssault({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="sa-screen"><div class="sa-logo">COMMANDO ASSAULT<small>士兵突袭 · LOADING ASSETS...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/soldierassault_data.json?v=1').then((r) => r.json()),
    fetch('data/soldierassault_sounds.json?v=1').then((r) => r.json()),
  ]);

  const bgs = {}, sprites = {};
  await Promise.all([
    sound.loadAll(sndMap),
    ...Object.entries(data.bgs || {}).map(([k, src]) => loadImg(src).then((im) => { bgs[k] = im; })),
    ...Object.entries(data.sprites || {}).map(([k, obj]) => loadImg(obj.src).then((im) => { sprites[k] = im; })),
  ]);

  const weaponsList = (data.weapons && data.weapons.length) ? data.weapons : [
    { name: 'M4 CARBINE', damage: 22, clip: 30, reload: 32, rof: 7, speed: 16 },
    { name: 'TRENCHGUN', damage: 45, clip: 8, reload: 40, rof: 18, speed: 14 },
    { name: 'ALXW30', damage: 35, clip: 24, reload: 38, rof: 12, speed: 16 },
  ];

  let unlockAll = false;
  let state = 'menu'; // menu | play | shop | pause | gameover
  let mode = 'assault'; // assault | wave | payload
  let levelIdx = 0;
  let equipped = [0, Math.min(1, weaponsList.length - 1), Math.min(2, weaponsList.length - 1)];
  let activeSlot = 0;
  let money = 450;
  let score = 0;
  let waveNum = 1;
  let waveRemaining = 10;
  let spawnCd = 0;
  let payloadX = 180;
  let payloadTimer = 120;
  let worldW = 1900;
  let camX = 0;
  let player = null;
  let allies = [], enemies = [], bullets = [], grenades = [], particles = [];
  let allyBaseHp = 1200, enemyBaseHp = 1200;
  let keys = {}, mouse = { x: 400, y: 300, down: false };
  let win = false;

  unlockBtn.onclick = () => {
    unlockAll = !unlockAll;
    unlockBtn.classList.toggle('active', unlockAll);
    unlockBtn.textContent = unlockAll ? '🔓 全武器+资金' : '🔒 经典进度';
    if (unlockAll) money = Math.max(money, 9999);
    if (state === 'menu') renderMenu();
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  function currentLevels() {
    return data.levels.filter((l) => l.mode === mode);
  }
  function activeLevel() {
    const ls = currentLevels();
    return ls[levelIdx % ls.length] || data.levels[0];
  }
  function curWeapon() {
    return weaponsList[equipped[activeSlot]] || weaponsList[0];
  }

  function startMission() {
    state = 'play';
    overlay.innerHTML = '';
    const lv = activeLevel();
    worldW = mode === 'wave' ? 1050 : 1850;
    allies = []; enemies = []; bullets = []; grenades = []; particles = [];
    camX = 0; spawnCd = 1.0;
    waveNum = 1; waveRemaining = 8;
    payloadX = 210; payloadTimer = 120;
    allyBaseHp = 1200; enemyBaseHp = lv.id === 'assault2' ? 1600 : 1200;
    money = unlockAll ? 9999 : Math.max(money, 400);
    score = 0; win = false;
    activeSlot = 0;
    const w0 = curWeapon();
    player = {
      x: 170, y: GROUND_Y, vx: 0, vy: 0, hp: 100, maxHp: 100, armor: 25,
      dir: 1, onGround: true, crouch: false,
      ammo: w0.clip || 24, maxClip: w0.clip || 24, reloadT: 0, fireCd: 0, gren: 5,
    };
    sound.play('ammo', 0.45);
  }

  function summonAlly(kind) {
    const costMap = { rifle: 120, heavy: 260, humvee: 480 };
    const cost = costMap[kind] || 120;
    if (money < cost) return;
    money -= cost;
    sound.play('buy', 0.45);
    if (kind === 'rifle') allies.push({ kind: 'rifle', x: Math.max(60, player.x - 100), y: GROUND_Y, hp: 160, maxHp: 160, dmg: 12, range: 260, cd: 0, spd: 2.1 });
    else if (kind === 'heavy') allies.push({ kind: 'heavy', x: Math.max(60, player.x - 100), y: GROUND_Y, hp: 380, maxHp: 380, dmg: 22, range: 240, cd: 0, spd: 1.5 });
    else allies.push({ kind: 'humvee', x: Math.max(60, player.x - 120), y: GROUND_Y, hp: 720, maxHp: 720, dmg: 38, range: 320, cd: 0, spd: 1.8 });
  }

  function spawnEnemy() {
    const bossChance = (mode === 'wave' && waveNum >= 2) || (mode !== 'wave' && enemies.length < 3 && Math.random() < 0.14);
    const ex = mode === 'wave' ? (Math.random() < 0.35 ? 30 : worldW - 30) : Math.min(worldW - 60, player.x + 420 + Math.random() * 140);
    if (bossChance && enemies.filter((e) => e.kind === 'boss').length === 0) {
      enemies.push({ kind: 'boss', x: ex, y: GROUND_Y, hp: 260 + waveNum * 60, maxHp: 260 + waveNum * 60, dmg: 16, range: 280, cd: 1.2, spd: 1.0 });
      sound.play('boss_alert', 0.45);
    } else if (Math.random() < 0.35) {
      enemies.push({ kind: 'heavy', x: ex, y: GROUND_Y, hp: 110 + waveNum * 18, maxHp: 110 + waveNum * 18, dmg: 10, range: 240, cd: 1.0, spd: 1.35 });
    } else {
      enemies.push({ kind: 'grunt', x: ex, y: GROUND_Y, hp: 52 + waveNum * 10, maxHp: 52 + waveNum * 10, dmg: 7, range: 220, cd: 0.9, spd: 1.75 });
    }
  }

  function renderMenu() {
    state = 'menu';
    const ls = currentLevels();
    if (levelIdx >= ls.length) levelIdx = 0;
    overlay.innerHTML = `
      <div class="sa-screen">
        <div class="sa-row" style="justify-content:space-between;">
          <div class="sa-logo">COMMANDO RUSH<small>士兵突袭 · 3 MODES · 6 XML LEVELS · ${weaponsList.length} WEAPONS</small></div>
          <div class="sa-row">
            <button class="sa-chip ${mode === 'assault' ? 'active' : ''}" data-mode="assault">突击 Assault</button>
            <button class="sa-chip ${mode === 'wave' ? 'active' : ''}" data-mode="wave">波次 Wave</button>
            <button class="sa-chip ${mode === 'payload' ? 'active' : ''}" data-mode="payload">护送 Payload</button>
          </div>
        </div>

        <div class="sa-row">
          ${ls.map((l, i) => `<button class="sa-chip ${levelIdx === i ? 'active' : ''}" data-lv="${i}">${i + 1}. ${l.name}</button>`).join('')}
          <span style="margin-left:auto;font-size:12px;color:#f2c65e;font-weight:700;">军费: $${money}</span>
        </div>

        <div>
          <div style="font-size:11px;color:#cbd4c7;margin-bottom:5px;font-weight:700;">
            武器库配装（点击切换槽位 [${activeSlot + 1}] — 当前：[1] ${weaponsList[equipped[0]]?.name} · [2] ${weaponsList[equipped[1]]?.name} · [3] ${weaponsList[equipped[2]]?.name}）：
          </div>
          <div class="sa-grid">
            ${weaponsList.slice(0, 12).map((w, idx) => `
              <div class="sa-item ${equipped.includes(idx) ? 'selected' : ''}" data-w="${idx}">
                <b>${w.name}</b>
                <span>DMG ${w.damage} · CLIP ${w.clip || '∞'} · ROF ${w.rof}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="sa-row" style="justify-content:space-between;">
          <span style="font-size:11px;color:#b2bfb0;">WASD 移动/跳 · 鼠标 360° 射击 · 1-3 切枪 · 4-6 招援军 · B 补给箱</span>
          <button class="sa-btn primary" id="sa-start-btn">▶ 开始行动 DEPLOY</button>
        </div>
      </div>`;

    overlay.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { mode = b.dataset.mode; levelIdx = 0; renderMenu(); });
    overlay.querySelectorAll('[data-lv]').forEach((b) => b.onclick = () => { levelIdx = Number(b.dataset.lv); renderMenu(); });
    overlay.querySelectorAll('[data-w]').forEach((c) => c.onclick = () => {
      const idx = Number(c.dataset.w);
      equipped[activeSlot] = idx;
      activeSlot = (activeSlot + 1) % 3;
      sound.play('buy', 0.35);
      renderMenu();
    });
    overlay.querySelector('#sa-start-btn').onclick = startMission;
  }

  function renderSupplyShop() {
    state = 'shop';
    overlay.innerHTML = `
      <div class="sa-modal-wrap"><div class="sa-card">
        <h3>战场补给箱 · SUPPLY CRATE ($${money})</h3>
        <button class="sa-btn" id="sa-buy-hp">❤ 满血急救 ($120)</button>
        <button class="sa-btn" id="sa-buy-arm">🛡 战术护甲 +50 ($160)</button>
        <button class="sa-btn" id="sa-buy-grn">💣 手雷 +4 ($100)</button>
        <button class="sa-btn" id="sa-buy-ally">🪖 召唤重甲兵 ($260)</button>
        <button class="sa-btn primary" id="sa-shop-close">返回战斗 [B / Esc]</button>
      </div></div>`;
    overlay.querySelector('#sa-buy-hp').onclick = () => { if (money >= 120) { money -= 120; player.hp = player.maxHp; sound.play('health', 0.45); renderSupplyShop(); } };
    overlay.querySelector('#sa-buy-arm').onclick = () => { if (money >= 160) { money -= 160; player.armor = Math.min(100, player.armor + 50); sound.play('buy', 0.45); renderSupplyShop(); } };
    overlay.querySelector('#sa-buy-grn').onclick = () => { if (money >= 100) { money -= 100; player.gren += 4; sound.play('ammo', 0.45); renderSupplyShop(); } };
    overlay.querySelector('#sa-buy-ally').onclick = () => { summonAlly('heavy'); renderSupplyShop(); };
    overlay.querySelector('#sa-shop-close').onclick = () => { state = 'play'; overlay.innerHTML = ''; };
  }

  function renderPause() {
    overlay.innerHTML = `
      <div class="sa-modal-wrap"><div class="sa-card" style="text-align:center;">
        <h3>任务暂停 · PAUSED</h3>
        <p>得分 ${score} · 军费 $${money}</p>
        <div class="sa-row" style="justify-content:center;">
          <button class="sa-btn primary" id="sa-res">继续</button>
          <button class="sa-btn" id="sa-rst">重开</button>
          <button class="sa-btn" id="sa-mn">返回菜单</button>
        </div>
      </div></div>`;
    overlay.querySelector('#sa-res').onclick = () => { state = 'play'; overlay.innerHTML = ''; };
    overlay.querySelector('#sa-rst').onclick = startMission;
    overlay.querySelector('#sa-mn').onclick = renderMenu;
  }

  function renderGameOver() {
    state = 'gameover';
    sound.play(win ? 'victory' : 'fail', 0.5);
    overlay.innerHTML = `
      <div class="sa-modal-wrap"><div class="sa-card" style="text-align:center;border-color:${win ? '#4ec27a' : '#d9532f'};">
        <h3 style="color:${win ? '#6ce098' : '#f27866'};font-size:20px;">${win ? '🏆 任务完成 MISSION COMPLETE' : '💥 行动失败 KIA'}</h3>
        <p>最终得分: <b>${score}</b> · 剩余军费: <b>$${money}</b></p>
        <div class="sa-row" style="justify-content:center;margin-top:6px;">
          <button class="sa-btn primary" id="sa-again">再来一次</button>
          <button class="sa-btn" id="sa-menu">返回菜单</button>
        </div>
      </div></div>`;
    overlay.querySelector('#sa-again').onclick = startMission;
    overlay.querySelector('#sa-menu').onclick = renderMenu;
  }

  function hurtPlayer(raw) {
    if (player.armor > 0) {
      const abs = Math.min(player.armor, raw * 0.6);
      player.armor -= abs; raw -= abs;
    }
    player.hp -= raw;
    sound.play('hurt', 0.35, 180);
    if (player.hp <= 0) { player.hp = 0; win = false; renderGameOver(); }
  }

  function step(dt) {
    if (state !== 'play') return;

    // Player movement
    let mv = 0;
    if (keys['KeyA'] || keys['ArrowLeft']) mv -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mv += 1;
    player.crouch = Boolean(keys['KeyS'] || keys['ArrowDown']);
    player.x = clamp(player.x + mv * (player.crouch ? 1.8 : 3.7) * 60 * dt, 30, worldW - 40);
    if (mv) player.dir = mv;
    else player.dir = (mouse.x + camX) >= player.x ? 1 : -1;

    player.vy += 17 * dt;
    player.y += player.vy * 60 * dt;
    if (player.y >= GROUND_Y) { player.y = GROUND_Y; player.vy = 0; player.onGround = true; }

    // Camera follows player
    const targetCam = clamp(player.x - W * 0.36, 0, Math.max(0, worldW - W));
    camX += (targetCam - camX) * 0.14;

    // Shooting & reload
    const w = curWeapon();
    player.fireCd = Math.max(0, player.fireCd - dt * 30);
    if (player.reloadT > 0) {
      player.reloadT -= dt * 30;
      if (player.reloadT <= 0) player.ammo = w.clip || 24;
    }
    if (mouse.down && player.fireCd <= 0 && player.reloadT <= 0) {
      if (player.ammo > 0 || !w.clip) {
        if (w.clip) player.ammo--;
        player.fireCd = Math.max(3, Math.min(20, w.rof || 8));
        const ang = Math.atan2(mouse.y - (player.y - 26), (mouse.x + camX) - player.x);
        const dmg = Math.min(85, Math.max(12, Math.round((w.damage || 22) * 0.45)));
        bullets.push({ team: 0, x: player.x + Math.cos(ang) * 18, y: player.y - 26 + Math.sin(ang) * 18, vx: Math.cos(ang) * 14, vy: Math.sin(ang) * 14, dmg, life: 1.0 });
        sound.play(dmg > 35 ? 'shotgun' : 'rifle', 0.3, 80);
        if (w.clip && player.ammo === 0) player.reloadT = w.reload || 32;
      }
    }

    // Spawner & modes
    spawnCd -= dt;
    if (spawnCd <= 0 && enemies.length < (mode === 'wave' ? 10 : 7)) {
      spawnEnemy();
      spawnCd = mode === 'wave' ? Math.max(1.2, 2.7 - waveNum * 0.25) : 2.9;
    }
    if (mode === 'payload') {
      payloadTimer -= dt;
      if (Math.abs(player.x - payloadX) < 120) payloadX += 32 * dt;
      if (payloadX >= worldW - 150) { win = true; score += 1000; renderGameOver(); return; }
      if (payloadTimer <= 0) { win = false; renderGameOver(); return; }
    }

    // Allies
    for (let i = allies.length - 1; i >= 0; i--) {
      const a = allies[i];
      const tgt = enemies.find((e) => Math.abs(e.x - a.x) < a.range);
      a.cd = Math.max(0, a.cd - dt);
      if (tgt) {
        if (a.cd <= 0) {
          a.cd = 0.65;
          bullets.push({ team: 0, x: a.x + 16, y: a.y - 22, vx: Math.sign(tgt.x - a.x) * 11, vy: 0, dmg: a.dmg, life: 0.9 });
          sound.play('smg', 0.18, 120);
        }
      } else {
        const goal = mode === 'payload' ? payloadX : (mode === 'wave' ? player.x + 40 : worldW - 120);
        if (Math.abs(goal - a.x) > 30) a.x += Math.sign(goal - a.x) * a.spd * 60 * dt;
      }
      if (a.hp <= 0) allies.splice(i, 1);
    }

    // Enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.cd = Math.max(0, e.cd - dt);
      let tgt = player;
      allies.forEach((a) => { if (Math.abs(a.x - e.x) < Math.abs(tgt.x - e.x)) tgt = a; });
      const dx = tgt.x - e.x;
      if (Math.abs(dx) < e.range) {
        if (e.cd <= 0) {
          e.cd = e.kind === 'boss' ? 0.95 : 1.3;
          bullets.push({ team: 1, x: e.x + Math.sign(dx) * 14, y: e.y - 24, vx: Math.sign(dx) * 8.5, vy: 0, dmg: e.dmg, life: 1.0 });
        }
      } else {
        e.x += Math.sign(dx) * e.spd * 60 * dt;
      }
      if (e.hp <= 0) {
        money += e.kind === 'boss' ? 200 : (e.kind === 'heavy' ? 75 : 40);
        score += e.kind === 'boss' ? 350 : 100;
        sound.play('kill', 0.35, 90);
        for (let k = 0; k < 10; k++) particles.push({ x: e.x, y: e.y - 20, vx: (Math.random() - 0.5) * 6, vy: -2 - Math.random() * 4, life: 0.4, col: '#f2a43a' });
        enemies.splice(i, 1);
        if (mode === 'wave') {
          waveRemaining--;
          if (waveRemaining <= 0) {
            waveNum++; waveRemaining = 8 + waveNum * 3; money += 180;
            if (waveNum > 5) { win = true; renderGameOver(); return; }
          }
        }
      }
    }

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx; b.y += b.vy; b.life -= dt;
      let hit = b.life <= 0 || b.y > GROUND_Y + 6;
      if (!hit && b.team === 0) {
        for (const e of enemies) {
          if (Math.abs(b.x - e.x) < (e.kind === 'boss' ? 28 : 16) && b.y > e.y - 48 && b.y < e.y + 4) {
            e.hp -= b.dmg; hit = true; break;
          }
        }
        if (!hit && mode === 'assault' && b.x >= worldW - 110) {
          enemyBaseHp -= b.dmg; hit = true;
          if (enemyBaseHp <= 0) { enemyBaseHp = 0; win = true; score += 1200; renderGameOver(); return; }
        }
      } else if (!hit && b.team === 1) {
        if (Math.abs(b.x - player.x) < 14 && b.y > player.y - (player.crouch ? 28 : 44)) {
          hurtPlayer(b.dmg); hit = true;
        } else {
          for (const a of allies) {
            if (Math.abs(b.x - a.x) < 18 && b.y > a.y - 44) { a.hp -= b.dmg; hit = true; break; }
          }
        }
      }
      if (hit) bullets.splice(i, 1);
    }

    // Grenades
    for (let i = grenades.length - 1; i >= 0; i--) {
      const g = grenades[i];
      g.x += g.vx; g.y += g.vy; g.vy += 0.38; g.fuse -= dt;
      if (g.y >= GROUND_Y) { g.y = GROUND_Y; g.vy *= -0.45; g.vx *= 0.72; }
      if (g.fuse <= 0) {
        sound.play('explosion', 0.55);
        enemies.forEach((e) => { if (Math.abs(e.x - g.x) < 110) e.hp -= 95; });
        if (mode === 'assault' && Math.abs(worldW - 95 - g.x) < 120) {
          enemyBaseHp -= 110;
          if (enemyBaseHp <= 0) { win = true; score += 1200; renderGameOver(); return; }
        }
        for (let k = 0; k < 20; k++) particles.push({ x: g.x, y: g.y - 10, vx: (Math.random() - 0.5) * 9, vy: -2 - Math.random() * 7, life: 0.5, col: k % 2 ? '#ffb838' : '#e04f26' });
        grenades.splice(i, 1);
      }
    }

    particles.forEach((p) => { p.x += p.vx; p.y += p.vy; p.vy += 0.2; p.life -= dt; });
    particles = particles.filter((p) => p.life > 0);
  }

  function drawUnit(x, y, bodyCol, helmCol, hp, maxHp, isBig = false, dir = 1) {
    const s = isBig ? 1.4 : 1;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 0, 14 * s, 4 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#252822'; ctx.fillRect(-7 * s, -16 * s, 5 * s, 16 * s); ctx.fillRect(2 * s, -16 * s, 5 * s, 16 * s);
    ctx.fillStyle = bodyCol; ctx.fillRect(-9 * s, -34 * s, 18 * s, 20 * s);
    ctx.fillStyle = '#e8c4a0'; ctx.beginPath(); ctx.arc(0, -40 * s, 7 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = helmCol; ctx.fillRect(-8 * s, -47 * s, 16 * s, 7 * s);
    ctx.fillStyle = '#181a18'; ctx.fillRect(dir > 0 ? 2 : -18 * s, -28 * s, 18 * s, 4 * s);
    if (hp < maxHp) {
      ctx.fillStyle = '#111'; ctx.fillRect(-16, -54 * s, 32, 4);
      ctx.fillStyle = '#e85842'; ctx.fillRect(-15, -53 * s, 30 * clamp(hp / maxHp, 0, 1), 2);
    }
    ctx.restore();
  }

  function draw() {
    const lv = activeLevel();
    const bg = bgs[lv.bg] || bgs.assault1;
    if (bg) {
      for (let bx = -(camX % bg.width); bx < W; bx += bg.width) ctx.drawImage(bg, bx, 0, bg.width, H);
    } else {
      ctx.fillStyle = '#2f3d2f'; ctx.fillRect(0, 0, W, H);
    }

    ctx.save(); ctx.translate(-camX, 0);

    // Base structures
    if (mode === 'assault') {
      if (sprites.base_ally) ctx.drawImage(sprites.base_ally, 10, GROUND_Y - 120, 120, 120);
      if (sprites.base_enemy) ctx.drawImage(sprites.base_enemy, worldW - 135, GROUND_Y - 128, 120, 128);
      ctx.fillStyle = '#111'; ctx.fillRect(worldW - 130, GROUND_Y - 144, 108, 10);
      ctx.fillStyle = '#e6513c'; ctx.fillRect(worldW - 128, GROUND_Y - 142, 104 * clamp(enemyBaseHp / 1200, 0, 1), 6);
    }

    // Payload bomb cart (clean top-left frame from 2x2 sheet!)
    if (mode === 'payload' && state !== 'menu') {
      const pc = sprites.payload_cart;
      if (pc) ctx.drawImage(pc, 0, 0, pc.width / 2, pc.height / 2, payloadX - 36, GROUND_Y - 52, 72, 52);
      else { ctx.fillStyle = '#c4722b'; ctx.fillRect(payloadX - 28, GROUND_Y - 38, 56, 38); }
      ctx.strokeStyle = player && Math.abs(player.x - payloadX) < 120 ? '#5ef29d' : '#f0b243';
      ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(payloadX, GROUND_Y - 22, 118, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }

    // Allies & Enemies
    allies.forEach((a) => {
      if (a.kind === 'humvee' && sprites.humvee) {
        const hv = sprites.humvee;
        ctx.drawImage(hv, 0, 0, hv.width / 2, hv.height / 2, a.x - 42, a.y - 54, 84, 54);
      } else drawUnit(a.x, a.y, '#4d7c49', '#2b4a29', a.hp, a.maxHp, a.kind === 'heavy', 1);
    });
    enemies.forEach((e) => drawUnit(e.x, e.y, e.kind === 'boss' ? '#7a2520' : '#9c4333', '#2e2b29', e.hp, e.maxHp, e.kind === 'boss', -1));

    // Player
    if (player) {
      drawUnit(player.x, player.y, '#3a6ea5', '#214366', player.hp, player.maxHp, false, player.dir);
    }

    // Bullets, grenades, particles
    bullets.forEach((b) => { ctx.fillStyle = b.team === 0 ? '#ffe785' : '#ff6b57'; ctx.fillRect(b.x - 4, b.y - 1.5, 8, 3); });
    grenades.forEach((g) => { ctx.fillStyle = '#2d4723'; ctx.beginPath(); ctx.arc(g.x, g.y - 4, 5, 0, Math.PI * 2); ctx.fill(); });
    particles.forEach((p) => { ctx.fillStyle = p.col; ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; });

    ctx.restore();

    if (state === 'play' || state === 'pause' || state === 'shop') {
      ctx.fillStyle = 'rgba(16, 20, 15, 0.88)';
      ctx.fillRect(0, 0, W, 38);
      ctx.fillStyle = '#111'; ctx.fillRect(10, 10, 120, 10);
      ctx.fillStyle = '#53cc77'; ctx.fillRect(10, 10, 120 * clamp(player.hp / player.maxHp, 0, 1), 10);
      ctx.fillStyle = '#4aa3df'; ctx.fillRect(10, 23, 120 * (player.armor / 100), 6);
      ctx.fillStyle = '#f5c663'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left';
      const w = curWeapon();
      ctx.fillText(`$${money}  ${w.name} [${player.reloadT > 0 ? 'RELOAD' : (w.clip ? player.ammo : '∞')}]  GRN:${player.gren}`, 142, 23);
      ctx.textAlign = 'right'; ctx.fillStyle = '#d7dfd4';
      const status = mode === 'wave' ? `WAVE ${waveNum}/5 · LEFT ${waveRemaining}`
        : mode === 'payload' ? `CART ${Math.round((payloadX / (worldW - 150)) * 100)}% · ${Math.ceil(payloadTimer)}s`
        : `HQ HP ${Math.max(0, enemyBaseHp)}`;
      ctx.fillText(status, W - 12, 23);

      // Bottom deploy bar
      ctx.fillStyle = 'rgba(16, 20, 15, 0.84)';
      ctx.fillRect(0, H - 30, W, 30);
      ctx.fillStyle = '#f2c65e'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
      ctx.fillText(`[1-3] 武器   [4] 突击兵 $120   [5] 重甲兵 $260   [6] 战车 $480   [B] 补给箱   [Space] 手雷`, W / 2, H - 11);
    }
  }

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (W / r.width);
    mouse.y = (e.clientY - r.top) * (H / r.height);
  });
  canvas.addEventListener('mousedown', () => { mouse.down = true; });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (state === 'play') {
      if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
        activeSlot = Number(e.code.slice(-1)) - 1;
        player.ammo = curWeapon().clip || 24; player.reloadT = 0;
      } else if (e.code === 'Digit4') summonAlly('rifle');
      else if (e.code === 'Digit5') summonAlly('heavy');
      else if (e.code === 'Digit6') summonAlly('humvee');
      else if (e.code === 'KeyB') renderSupplyShop();
      else if (e.code === 'KeyR' && curWeapon().clip) player.reloadT = curWeapon().reload || 32;
      else if ((e.code === 'KeyW' || e.code === 'ArrowUp') && player.onGround) { player.vy = -8.2; player.onGround = false; }
      else if ((e.code === 'Space' || e.code === 'KeyG') && player.gren > 0) {
        e.preventDefault(); player.gren--;
        const ang = Math.atan2(mouse.y - (player.y - 26), (mouse.x + camX) - player.x);
        grenades.push({ x: player.x, y: player.y - 26, vx: Math.cos(ang) * 9, vy: Math.sin(ang) * 9 - 2, fuse: 1.4 });
        sound.play('grenade', 0.4);
      } else if (e.code === 'Escape' || e.code === 'KeyP') { state = 'pause'; renderPause(); }
    } else if (state === 'shop' && (e.code === 'KeyB' || e.code === 'Escape')) {
      state = 'play'; overlay.innerHTML = '';
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) {
      state = 'play'; overlay.innerHTML = '';
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    step(dt); draw();
  }
  renderMenu();
  requestAnimationFrame(loop);
  return { getState: () => ({ state, mode, money, score, hp: player?.hp }) };
}

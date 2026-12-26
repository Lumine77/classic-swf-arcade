// Bunny Flags 2 — Native HTML5 top-down tactical CTF defense shooter.
const W = 800, H = 600;

class SoundBank {
  constructor(base) { this.base = base; this.buf = {}; this.muted = false; this.ctx = null; this.last = {}; }
  async loadAll(map) {
    await Promise.all(Object.entries(map || {}).map(async ([k, f]) => {
      try {
        const r = await fetch(`${this.base}/${f}?v=1`);
        if (r.ok) this.buf[k] = await r.arrayBuffer();
      } catch {}
    }));
  }
  play(key, vol = 0.42, throttle = 70) {
    if (this.muted || !this.buf[key]) return;
    const now = performance.now();
    if (this.last[key] && now - this.last[key] < throttle) return;
    this.last[key] = now;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.ctx.decodeAudioData(this.buf[key].slice(0), (b) => {
        const s = this.ctx.createBufferSource(); const g = this.ctx.createGain();
        g.gain.value = vol; s.buffer = b; s.connect(g).connect(this.ctx.destination); s.start();
      }, () => {});
    } catch {}
  }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

export async function startBunnyFlags2({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="bf-screen"><div class="bf-logo">BUNNY FLAGS 2<small>兔子旗飘扬 2 · LOADING...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/bunnyflags2_data.json?v=1').then((r) => r.json()),
    fetch('data/bunnyflags2_sounds.json?v=1').then((r) => r.json()),
  ]);
  await sound.loadAll(sndMap);

  let unlockAll = false;
  let state = 'menu'; // menu | play | pause | gameover
  let mode = 'campaign'; // campaign | riot
  let stageIdx = 0;
  let money = 220;
  let owned = new Set(['pistol', 'm16']);
  let weaponIdx = 0;
  let player = null;
  let flags = [], enemies = [], allies = [], turrets = [], traps = [], bullets = [], particles = [], medkits = [];
  let wave = 1, waveLeft = 8, spawnCd = 0, score = 0, xp = 0, level = 1, win = false;
  let keys = {}, mouse = { x: W / 2, y: H / 2, down: false };

  unlockBtn.onclick = () => {
    unlockAll = !unlockAll;
    unlockBtn.classList.toggle('active', unlockAll);
    unlockBtn.textContent = unlockAll ? '🔓 全武器+资金' : '🔒 经典进度';
    if (unlockAll) {
      money = Math.max(money, 5000);
      data.weapons.forEach((w) => owned.add(w.id));
    }
    if (state === 'menu') renderMenu();
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  const curStage = () => mode === 'riot' ? data.stages[5] : data.stages[stageIdx % 5];
  const ownedWeapons = () => data.weapons.filter((w) => owned.has(w.id));
  const curWeapon = () => ownedWeapons()[weaponIdx % ownedWeapons().length] || data.weapons[0];

  function startMatch() {
    state = 'play'; overlay.innerHTML = '';
    const st = curStage();
    money = unlockAll ? 5000 : Math.max(money, 260);
    score = 0; wave = 1; waveLeft = mode === 'riot' ? 12 : 7; spawnCd = 1.1; win = false;
    enemies = []; allies = []; turrets = []; traps = []; bullets = []; particles = []; medkits = [];
    flags = [];
    for (let i = 0; i < st.flags; i++) {
      const fx = 400 + (i - (st.flags - 1) / 2) * 140;
      const fy = 300 + (i % 2 === 0 ? -50 : 50);
      flags.push({ id: i, bx: fx, by: fy, x: fx, y: fy, carrier: null, lost: false });
    }
    player = { x: 400, y: 470, ang: -Math.PI / 2, hp: 100, maxHp: 100, ammo: curWeapon().clip, reloadT: 0, cd: 0 };
    sound.play('wave', 0.45);
  }

  function spawnEnemy() {
    const edge = Math.floor(Math.random() * 4);
    const sx = edge === 0 ? 24 : edge === 1 ? W - 24 : 80 + Math.random() * (W - 160);
    const sy = edge === 2 ? 24 : edge === 3 ? H - 24 : 80 + Math.random() * (H - 160);
    const isHeavy = wave >= 2 && Math.random() < 0.28;
    enemies.push({
      x: sx, y: sy, sx, sy, ang: 0,
      hp: (isHeavy ? 85 : 42) + wave * 12,
      maxHp: (isHeavy ? 85 : 42) + wave * 12,
      spd: isHeavy ? 1.15 : 1.7 + Math.min(0.8, wave * 0.08),
      freezeT: 0, heavy: isHeavy, flagId: null, shootCd: 1.5,
    });
  }

  function renderMenu() {
    state = 'menu';
    overlay.innerHTML = `
      <div class="bf-screen">
        <div class="bf-row" style="justify-content:space-between;">
          <div class="bf-logo">BUNNY FLAGS 2<small>兔子旗飘扬 2 · TOP-DOWN CTF DEFENSE SHOOTER</small></div>
          <div class="bf-row">
            <button class="bf-chip ${mode === 'campaign' ? 'active' : ''}" data-mode="campaign">战役 Campaign</button>
            <button class="bf-chip ${mode === 'riot' ? 'active' : ''}" data-mode="riot">暴走无尽 Riot Mode</button>
          </div>
        </div>

        ${mode === 'campaign' ? `
          <div class="bf-row">${data.stages.slice(0, 5).map((s, i) =>
            `<button class="bf-chip ${stageIdx === i ? 'active' : ''}" data-st="${i}">${i + 1}. ${s.name}</button>`).join('')}</div>
        ` : `<div style="font-size:12px;color:#f3c464;font-weight:700;">RIOT MODE：4 面红旗同时防守，无限强化敌军突袭！</div>`}

        <div>
          <div style="font-size:12px;color:#cbd4c7;margin-bottom:6px;font-weight:700;">武器军械库（军费：$${money}）</div>
          <div class="bf-grid">
            ${data.weapons.map((w) => `
              <div class="bf-card-opt ${owned.has(w.id) ? 'active' : ''}" data-buy="${w.id}">
                <b>${w.name}</b>
                DMG ${w.dmg} · CLIP ${w.clip}<br/>
                ${owned.has(w.id) ? '<span style="color:#6ee095;">已拥有</span>' : `<span style="color:#f5c663;">购买 $${w.cost}</span>`}
              </div>
            `).join('')}
          </div>
        </div>

        <div class="bf-row" style="justify-content:space-between;">
          <span style="font-size:11px;color:#b2bfb0;">WASD 移动 · 鼠标射击 · Q/E 切枪 · 1 兔兵 · 2 炮塔 · 3 地雷</span>
          <button class="bf-btn primary" id="bf-start-btn">▶ 守卫旗帜 DEPLOY</button>
        </div>
      </div>`;

    overlay.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { mode = b.dataset.mode; renderMenu(); });
    overlay.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => { stageIdx = Number(b.dataset.st); renderMenu(); });
    overlay.querySelectorAll('[data-buy]').forEach((c) => c.onclick = () => {
      const w = data.weapons.find((x) => x.id === c.dataset.buy);
      if (!owned.has(w.id) && money >= w.cost) {
        money -= w.cost; owned.add(w.id); sound.play('level_up', 0.45); renderMenu();
      }
    });
    overlay.querySelector('#bf-start-btn').onclick = startMatch;
  }

  function renderPause() {
    overlay.innerHTML = `<div class="bf-modal-wrap"><div class="bf-card" style="text-align:center;">
      <h3>防线暂停 · PAUSED</h3>
      <p>Wave ${wave} · Score ${score} · $${money}</p>
      <div class="bf-row" style="justify-content:center;">
        <button class="bf-btn primary" id="bf-res">继续</button>
        <button class="bf-btn" id="bf-rst">重开</button>
        <button class="bf-btn" id="bf-mn">返回菜单</button>
      </div></div></div>`;
    overlay.querySelector('#bf-res').onclick = () => { state = 'play'; overlay.innerHTML = ''; };
    overlay.querySelector('#bf-rst').onclick = startMatch;
    overlay.querySelector('#bf-mn').onclick = renderMenu;
  }

  function renderGameOver() {
    state = 'gameover';
    sound.play(win ? 'victory' : 'nuke', 0.5);
    overlay.innerHTML = `<div class="bf-modal-wrap"><div class="bf-card" style="text-align:center;border-color:${win ? '#4ec27a' : '#d94a38'};">
      <h3 style="color:${win ? '#6ce098' : '#f27866'};font-size:20px;">${win ? '🏆 阵地守卫成功！' : '🚩 旗帜全部失守'}</h3>
      <p>最终得分: <b>${score}</b> · 到达波次: <b>${wave}</b> · 等级: <b>Lv.${level}</b></p>
      <div class="bf-row" style="justify-content:center;">
        <button class="bf-btn primary" id="bf-again">再战一局</button>
        <button class="bf-btn" id="bf-menu">返回菜单</button>
      </div></div></div>`;
    overlay.querySelector('#bf-again').onclick = startMatch;
    overlay.querySelector('#bf-menu').onclick = renderMenu;
  }

  function step(dt) {
    if (state !== 'play') return;
    const st = curStage();
    let dx = 0, dy = 0;
    if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
    if (dx || dy) {
      const l = Math.hypot(dx, dy);
      const nx = clamp(player.x + (dx / l) * 215 * dt, 18, W - 18);
      const ny = clamp(player.y + (dy / l) * 215 * dt, 18, H - 18);
      const hitObs = st.obstacles.some(([ox, oy, ow, oh]) => nx > ox - 12 && nx < ox + ow + 12 && ny > oy - 12 && ny < oy + oh + 12);
      if (!hitObs) { player.x = nx; player.y = ny; }
    }
    player.ang = Math.atan2(mouse.y - player.y, mouse.x - player.x);

    // Return dropped flags
    flags.forEach((f) => {
      if (!f.lost && !f.carrier && (f.x !== f.bx || f.y !== f.by) && dist(player.x, player.y, f.x, f.y) < 30) {
        f.x = f.bx; f.y = f.by; score += 60; sound.play('flag', 0.45);
      }
    });
    // Medkits
    for (let i = medkits.length - 1; i >= 0; i--) {
      if (dist(player.x, player.y, medkits[i].x, medkits[i].y) < 26) {
        player.hp = Math.min(player.maxHp, player.hp + 35);
        sound.play('heal', 0.45); medkits.splice(i, 1);
      }
    }

    // Shoot
    const w = curWeapon();
    player.cd = Math.max(0, player.cd - dt);
    if (player.reloadT > 0) {
      player.reloadT -= dt;
      if (player.reloadT <= 0) player.ammo = w.clip;
    }
    if (mouse.down && player.cd <= 0 && player.reloadT <= 0) {
      if (player.ammo > 0) {
        player.ammo--; player.cd = w.rof;
        const a = player.ang + (Math.random() - 0.5) * w.spread;
        bullets.push({ team: 0, x: player.x + Math.cos(a) * 16, y: player.y + Math.sin(a) * 16, vx: Math.cos(a) * w.spd * 60, vy: Math.sin(a) * w.spd * 60, dmg: w.dmg, freeze: w.freeze, life: 1.1 });
        sound.play(w.id === 'sniper' ? 'sniper' : (w.id === 'mg' ? 'mg' : 'm16'), 0.25, 70);
        if (player.ammo === 0) player.reloadT = 0.85;
      }
    }

    // Spawner
    spawnCd -= dt;
    if (spawnCd <= 0 && enemies.length < 14 && waveLeft > 0) {
      spawnEnemy(); waveLeft--;
      spawnCd = Math.max(0.65, 2.2 - wave * 0.22);
    }
    if (waveLeft <= 0 && enemies.length === 0) {
      if (mode === 'campaign' && wave >= st.waves) { win = true; renderGameOver(); return; }
      wave++; waveLeft = (mode === 'riot' ? 12 : 7) + wave * 3;
      money += 140; sound.play('wave', 0.5);
    }

    // Support bunnies & Turrets
    for (const a of allies) {
      a.cd = Math.max(0, a.cd - dt);
      const tgt = enemies.sort((x, y) => dist(a.x, a.y, x.x, x.y) - dist(a.x, a.y, y.x, y.y))[0];
      if (tgt && dist(a.x, a.y, tgt.x, tgt.y) < 260 && a.cd <= 0) {
        a.cd = 0.45;
        const ang = Math.atan2(tgt.y - a.y, tgt.x - a.x);
        bullets.push({ team: 0, x: a.x, y: a.y, vx: Math.cos(ang) * 620, vy: Math.sin(ang) * 620, dmg: 16, life: 0.7 });
      }
    }
    for (const t of turrets) {
      t.cd = Math.max(0, t.cd - dt);
      const tgt = enemies.find((e) => dist(t.x, t.y, e.x, e.y) < 250);
      if (tgt) {
        t.ang = Math.atan2(tgt.y - t.y, tgt.x - t.x);
        if (t.cd <= 0) {
          t.cd = 0.28;
          bullets.push({ team: 0, x: t.x, y: t.y, vx: Math.cos(t.ang) * 680, vy: Math.sin(t.ang) * 680, dmg: 14, life: 0.65 });
        }
      }
    }

    // Enemies CTF AI
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.freezeT > 0) e.freezeT -= dt;
      const sp = e.spd * (e.freezeT > 0 ? 0.35 : 1) * 60 * dt;
      if (e.flagId !== null) {
        const f = flags[e.flagId];
        const ang = Math.atan2(e.sy - e.y, e.sx - e.x);
        e.ang = ang; e.x += Math.cos(ang) * sp * 0.85; e.y += Math.sin(ang) * sp * 0.85;
        f.x = e.x; f.y = e.y;
        if (dist(e.x, e.y, e.sx, e.sy) < 18) {
          f.lost = true; f.carrier = null; e.flagId = null;
          enemies.splice(i, 1);
          if (flags.every((fl) => fl.lost)) { win = false; renderGameOver(); return; }
          continue;
        }
      } else {
        const avail = flags.find((f) => !f.lost && !f.carrier);
        const tgt = avail || player;
        const ang = Math.atan2(tgt.y - e.y, tgt.x - e.x);
        e.ang = ang; e.x += Math.cos(ang) * sp; e.y += Math.sin(ang) * sp;
        if (avail && dist(e.x, e.y, avail.x, avail.y) < 18) {
          avail.carrier = e; e.flagId = avail.id; sound.play('flag', 0.4);
        }
      }
      // Traps
      for (let ti = traps.length - 1; ti >= 0; ti--) {
        if (dist(e.x, e.y, traps[ti].x, traps[ti].y) < 22) {
          e.hp -= 75; sound.play('mine', 0.5);
          for (let k = 0; k < 12; k++) particles.push({ x: traps[ti].x, y: traps[ti].y, vx: (Math.random() - 0.5) * 180, vy: (Math.random() - 0.5) * 180, life: 0.4, col: '#ffae33' });
          traps.splice(ti, 1);
        }
      }
      // Damage player on contact
      if (dist(e.x, e.y, player.x, player.y) < 22) {
        player.hp -= 24 * dt;
        if (player.hp <= 0) { win = false; renderGameOver(); return; }
      }
      if (e.hp <= 0) {
        if (e.flagId !== null) { flags[e.flagId].carrier = null; e.flagId = null; }
        money += e.heavy ? 65 : 35; score += e.heavy ? 120 : 60; xp += 25;
        if (Math.random() < 0.14) medkits.push({ x: e.x, y: e.y });
        if (xp >= level * 120) { xp -= level * 120; level++; player.maxHp += 15; player.hp = player.maxHp; sound.play('level_up', 0.45); }
        enemies.splice(i, 1);
      }
    }

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      let hit = b.life <= 0 || b.x < 0 || b.x > W || b.y < 0 || b.y > H;
      if (!hit && b.team === 0) {
        for (const e of enemies) {
          if (dist(b.x, b.y, e.x, e.y) < 18) {
            e.hp -= b.dmg; if (b.freeze) e.freezeT = 2.0; hit = true; break;
          }
        }
      }
      if (hit) bullets.splice(i, 1);
    }
    particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
    particles = particles.filter((p) => p.life > 0);
  }

  function drawBunny(x, y, ang, bodyCol, visorCol, hp = 1, maxHp = 1) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = bodyCol; ctx.strokeStyle = '#151c14'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(-4, -9, 6, 3.5, -0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-4, 9, 6, 3.5, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = visorCol; ctx.fillRect(3, -6, 6, 12);
    ctx.fillStyle = '#202422'; ctx.fillRect(9, 2, 13, 5);
    ctx.restore();
    if (hp < maxHp) {
      ctx.fillStyle = '#111'; ctx.fillRect(x - 14, y - 20, 28, 4);
      ctx.fillStyle = '#e85842'; ctx.fillRect(x - 13, y - 19, 26 * clamp(hp / maxHp, 0, 1), 2);
    }
  }

  function draw() {
    const st = curStage();
    ctx.fillStyle = st.bgCol; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    for (let x = 0; x <= W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    st.obstacles.forEach(([ox, oy, ow, oh]) => {
      ctx.fillStyle = st.accent; ctx.fillRect(ox, oy, ow, oh);
      ctx.strokeStyle = '#1a2018'; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, ow, oh);
    });

    // Flags
    flags.forEach((f) => {
      ctx.strokeStyle = 'rgba(255,230,120,0.4)'; ctx.beginPath(); ctx.arc(f.bx, f.by, 20, 0, Math.PI * 2); ctx.stroke();
      if (!f.lost) {
        ctx.strokeStyle = '#f2efe4'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(f.x, f.y + 8); ctx.lineTo(f.x, f.y - 22); ctx.stroke();
        ctx.fillStyle = '#d93d2f';
        ctx.beginPath(); ctx.moveTo(f.x, f.y - 22); ctx.lineTo(f.x + 20, f.y - 16); ctx.lineTo(f.x, f.y - 9); ctx.closePath(); ctx.fill();
      }
    });

    traps.forEach((t) => { ctx.fillStyle = '#d97828'; ctx.beginPath(); ctx.arc(t.x, t.y, 7, 0, Math.PI * 2); ctx.fill(); });
    medkits.forEach((m) => { ctx.fillStyle = '#f7f7f7'; ctx.fillRect(m.x - 8, m.y - 8, 16, 16); ctx.fillStyle = '#d93d2f'; ctx.fillRect(m.x - 2, m.y - 6, 4, 12); ctx.fillRect(m.x - 6, m.y - 2, 12, 4); });
    turrets.forEach((t) => {
      ctx.fillStyle = '#3c4a3e'; ctx.beginPath(); ctx.arc(t.x, t.y, 13, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.ang); ctx.fillStyle = '#e5b84b'; ctx.fillRect(0, -3, 18, 6); ctx.restore();
    });
    allies.forEach((a) => drawBunny(a.x, a.y, 0, '#78b85a', '#243a1f'));
    enemies.forEach((e) => drawBunny(e.x, e.y, e.ang, e.freezeT > 0 ? '#7cd8f5' : (e.heavy ? '#a6342a' : '#d95345'), '#241414', e.hp, e.maxHp));
    if (player) drawBunny(player.x, player.y, player.ang, '#f4f0e4', '#384d2c', player.hp, player.maxHp);

    bullets.forEach((b) => { ctx.fillStyle = b.freeze ? '#7ce6ff' : '#ffe278'; ctx.beginPath(); ctx.arc(b.x, b.y, 3, 0, Math.PI * 2); ctx.fill(); });
    particles.forEach((p) => { ctx.fillStyle = p.col; ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; });

    if (state === 'play' || state === 'pause') {
      ctx.fillStyle = 'rgba(16, 22, 15, 0.88)'; ctx.fillRect(0, 0, W, 34);
      ctx.fillStyle = '#111'; ctx.fillRect(10, 10, 120, 12);
      ctx.fillStyle = '#53cc77'; ctx.fillRect(10, 10, 120 * clamp(player.hp / player.maxHp, 0, 1), 12);
      ctx.fillStyle = '#f5c663'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left';
      const w = curWeapon();
      ctx.fillText(`LV${level}  $${money}  ${w.name} [${player.reloadT > 0 ? 'RLD' : player.ammo}]  FLAGS ${flags.filter((f) => !f.lost).length}/${flags.length}`, 142, 21);
      ctx.textAlign = 'right'; ctx.fillStyle = '#d7dfd4';
      ctx.fillText(`WAVE ${wave} · LEFT ${waveLeft + enemies.length} · SCORE ${score}`, W - 12, 21);

      ctx.fillStyle = 'rgba(16, 22, 15, 0.82)'; ctx.fillRect(0, H - 28, W, 28);
      ctx.fillStyle = '#f2c65e'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
      ctx.fillText(`[1] 支援兔兵 $120   [2] 机枪炮塔 $150   [3] 地雷陷阱 $80   [Q/E] 切换武器   [R] 装弹`, W / 2, H - 10);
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
      if (e.code === 'KeyQ') { weaponIdx = (weaponIdx + ownedWeapons().length - 1) % ownedWeapons().length; player.ammo = curWeapon().clip; }
      else if (e.code === 'KeyE') { weaponIdx = (weaponIdx + 1) % ownedWeapons().length; player.ammo = curWeapon().clip; }
      else if (e.code === 'KeyR') player.reloadT = 0.85;
      else if (e.code === 'Digit1' && money >= 120) { money -= 120; allies.push({ x: player.x + 18, y: player.y, cd: 0 }); sound.play('tower', 0.4); }
      else if (e.code === 'Digit2' && money >= 150) { money -= 150; turrets.push({ x: player.x, y: player.y, ang: 0, cd: 0 }); sound.play('tower', 0.45); }
      else if (e.code === 'Digit3' && money >= 80) { money -= 80; traps.push({ x: player.x, y: player.y }); sound.play('mine', 0.35); }
      else if (e.code === 'Escape' || e.code === 'KeyP') { state = 'pause'; renderPause(); }
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) {
      state = 'play'; overlay.innerHTML = '';
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  let last = performance.now();
  function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt); draw(); requestAnimationFrame(loop); }
  renderMenu();
  requestAnimationFrame(loop);
  return { getState: () => ({ state, mode, wave, score, money }) };
}

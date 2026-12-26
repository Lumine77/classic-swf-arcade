// 电人 2 (Electricman 2 HS) — Slow-motion bullet-time stickman tournament!
import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js';

const W = 640, H = 400;
const FLOOR_Y = 334;

export async function startElectricman2({ canvas, overlay, unlockBtn, audioBtn }) {
  wireLauncherChrome();
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  const sndMap = await fetch('data/sounds.json?v=1').then((r) => r.json()).catch(() => ({}));
  await sound.loadAll(sndMap);

  const ROUNDS = [
    { id: 1, name: 'ROUND 1 · Rookie Challengers', foes: 3, col: '#5282c9', hp: 55 },
    { id: 2, name: 'ROUND 2 · Street Brawlers', foes: 5, col: '#4ea85c', hp: 70 },
    { id: 3, name: 'ROUND 3 · Iron Guardians', foes: 6, col: '#c97b32', hp: 85 },
    { id: 4, name: 'ROUND 4 · Crimson Blades', foes: 8, col: '#cc3b33', hp: 95 },
    { id: 5, name: 'FINAL · Championship Showdown', foes: 10, col: '#d9a42f', hp: 115 },
  ];

  let infBattery = false;
  let state = 'menu'; // menu | play | pause | gameover
  let diff = 'normal'; // easy | normal | pro
  let roundIdx = 0;
  let player = null, foes = [], sparks = [], leftSpawn = 0, spawnT = 0, slowMo = 0, score = 0, win = false;
  let keys = {};

  unlockBtn.onclick = () => {
    infBattery = !infBattery;
    unlockBtn.classList.toggle('active', infBattery);
    unlockBtn.textContent = infBattery ? '⚡ 无限电量 ON' : '🔒 经典模式';
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  function spawnFoe() {
    const r = ROUNDS[roundIdx];
    const mult = diff === 'easy' ? 0.78 : (diff === 'pro' ? 1.28 : 1.0);
    const sx = Math.random() < 0.5 ? 24 : W - 24;
    foes.push({
      x: sx, y: FLOOR_Y, vx: 0, vy: 0, dir: sx < W / 2 ? 1 : -1,
      hp: Math.round(r.hp * mult), maxHp: Math.round(r.hp * mult),
      col: r.col, cd: rand(0.5, 1.2), hurtT: 0, atkT: 0,
    });
  }

  function startRound() {
    state = 'play'; overlay.innerHTML = '';
    const r = ROUNDS[roundIdx];
    foes = []; sparks = []; slowMo = 0; win = false;
    leftSpawn = r.foes; spawnT = 0.5;
    player = { x: W / 2, y: FLOOR_Y, vx: 0, vy: 0, dir: 1, hp: 100, maxHp: 100, bat: 100, act: '', actT: 0, dodgeT: 0, hurtT: 0 };
    spawnFoe(); leftSpawn--;
    sound.play('click', 0.4);
  }

  function renderMenu() {
    state = 'menu';
    overlay.innerHTML = `
      <div class="ag-screen">
        <div class="ag-row" style="justify-content:space-between;">
          <div class="ag-logo">ELECTRICMAN 2 HS<small>电人 2 · BULLET-TIME STICKMAN TOURNAMENT</small></div>
          <div class="ag-row">
            ${['easy', 'normal', 'pro'].map((d) => `<button class="ag-chip ${diff === d ? 'active' : ''}" data-d="${d}">${d.toUpperCase()}</button>`).join('')}
          </div>
        </div>
        <div class="ag-grid" style="--cols:2;">
          ${ROUNDS.map((r, i) => `
            <div class="ag-opt ${roundIdx === i ? 'active' : ''}" data-r="${i}">
              <b>${r.name}</b>
              对手数量：${r.foes} 名 · 基础血量 ${r.hp}
            </div>
          `).join('')}
        </div>
        <div class="ag-row" style="justify-content:space-between;">
          <span class="ag-sub">←/→ 移动 · ↓ 闪避 · A/S/D 普攻 · Q/W/E 慢动作电击大招</span>
          <button class="ag-btn primary" id="em-go">▶ 开始锦标赛 FIGHT</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { diff = b.dataset.d; renderMenu(); });
    overlay.querySelectorAll('[data-r]').forEach((c) => c.onclick = () => { roundIdx = Number(c.dataset.r); renderMenu(); });
    overlay.querySelector('#em-go').onclick = startRound;
  }

  function renderPause() {
    overlay.innerHTML = `<div class="ag-modal-wrap"><div class="ag-card" style="text-align:center;">
      <h3>锦标赛暂停 · PAUSED</h3>
      <div class="ag-row" style="justify-content:center;">
        <button class="ag-btn primary" id="em-res">继续</button>
        <button class="ag-btn" id="em-rst">重打本轮</button>
        <button class="ag-btn" id="em-mn">返回大厅</button>
      </div></div></div>`;
    overlay.querySelector('#em-res').onclick = () => { state = 'play'; overlay.innerHTML = ''; };
    overlay.querySelector('#em-rst').onclick = startRound;
    overlay.querySelector('#em-mn').onclick = renderMenu;
  }

  function renderEnd() {
    state = 'gameover';
    sound.play(win ? 'win' : 'lose', 0.5);
    overlay.innerHTML = `<div class="ag-modal-wrap"><div class="ag-card" style="text-align:center;">
      <h3 style="font-size:20px;">${win ? '⚡ 本轮完胜 ROUND CLEAR!' : '💥 挑战失败 KO'}</h3>
      <p>总分：<b>${score}</b></p>
      <div class="ag-row" style="justify-content:center;">
        ${win && roundIdx < ROUNDS.length - 1 ? `<button class="ag-btn primary" id="em-nx">下一轮锦标赛</button>` : `<button class="ag-btn primary" id="em-ag">再次挑战</button>`}
        <button class="ag-btn" id="em-mn">返回菜单</button>
      </div></div></div>`;
    const nx = overlay.querySelector('#em-nx');
    if (nx) nx.onclick = () => { roundIdx++; startRound(); };
    const ag = overlay.querySelector('#em-ag');
    if (ag) ag.onclick = startRound;
    overlay.querySelector('#em-mn').onclick = renderMenu;
  }

  function doMove(kind, isSlow) {
    if (player.actT > 0) return;
    if (isSlow) {
      if (player.bat < 28 && !infBattery) return;
      if (!infBattery) player.bat -= 28;
      slowMo = 0.65;
      sound.play('super', 0.5);
    } else {
      sound.play('hit', 0.35);
    }
    player.act = (isSlow ? 'slow_' : '') + kind;
    player.actT = isSlow ? 0.42 : 0.24;
    const reach = isSlow ? 95 : 58;
    const dmg = isSlow ? (kind === 'grab' ? 58 : 44) : (kind === 'grab' ? 28 : 20);
    foes.forEach((f) => {
      if (Math.abs(f.x - (player.x + player.dir * 26)) < reach && Math.abs(f.y - player.y) < 55) {
        f.hp -= dmg; f.hurtT = isSlow ? 0.55 : 0.25;
        f.vx = player.dir * (isSlow ? 13 : 6.5);
        f.vy = kind === 'grab' || isSlow ? -7.5 : -2.5;
        score += isSlow ? 90 : 35;
        for (let k = 0; k < (isSlow ? 14 : 6); k++) {
          sparks.push({ x: f.x, y: f.y - 36, vx: rand(-180, 180), vy: rand(-200, 40), life: 0.35, col: isSlow ? '#ffe07d' : '#fff' });
        }
      }
    });
  }

  function step(rawDt) {
    if (state !== 'play') return;
    const dt = slowMo > 0 ? rawDt * 0.35 : rawDt;
    slowMo = Math.max(0, slowMo - rawDt);
    player.actT = Math.max(0, player.actT - rawDt);
    player.dodgeT = Math.max(0, player.dodgeT - rawDt);
    player.hurtT = Math.max(0, player.hurtT - rawDt);
    player.bat = infBattery ? 100 : Math.min(100, player.bat + 14 * rawDt);

    let mv = 0;
    if (keys['ArrowLeft'] || keys['KeyJ']) mv -= 1;
    if (keys['ArrowRight'] || keys['KeyL']) mv += 1;
    if (mv && player.actT <= 0) { player.dir = mv; player.x = clamp(player.x + mv * 240 * rawDt, 30, W - 30); }
    player.x = clamp(player.x + player.vx * 60 * dt, 30, W - 30);
    player.vx *= 0.86;

    spawnT -= dt;
    if (spawnT <= 0 && leftSpawn > 0 && foes.length < 3) { spawnFoe(); leftSpawn--; spawnT = 1.4; }

    for (let i = foes.length - 1; i >= 0; i--) {
      const f = foes[i];
      f.hurtT = Math.max(0, f.hurtT - dt); f.cd = Math.max(0, f.cd - dt); f.atkT = Math.max(0, f.atkT - dt);
      f.x = clamp(f.x + f.vx * 60 * dt, 24, W - 24); f.vx *= 0.88;
      f.vy += 22 * dt; f.y = Math.min(FLOOR_Y, f.y + f.vy * 60 * dt);
      if (f.y >= FLOOR_Y) f.vy = 0;
      const dx = player.x - f.x;
      f.dir = dx >= 0 ? 1 : -1;
      if (f.hurtT <= 0 && f.y >= FLOOR_Y - 1) {
        if (Math.abs(dx) > 46) f.x += Math.sign(dx) * 115 * dt;
        else if (f.cd <= 0) {
          f.cd = diff === 'pro' ? 0.72 : 1.05; f.atkT = 0.22;
          if (player.dodgeT <= 0 && !infBattery && player.actT <= 0) {
            player.hp = Math.max(0, player.hp - 10); player.hurtT = 0.2;
            sound.play('hit', 0.35);
            if (player.hp <= 0) { win = false; renderEnd(); return; }
          }
        }
      }
      if (f.hp <= 0) { score += 150; sound.play('boom', 0.35); foes.splice(i, 1); }
    }
    if (leftSpawn <= 0 && foes.length === 0) { win = true; renderEnd(); return; }
    sparks.forEach((s) => { s.x += s.vx * dt; s.y += s.vy * dt; s.life -= rawDt; });
    sparks = sparks.filter((s) => s.life > 0);
  }

  function drawStick(x, y, dir, col, glow, pose = '') {
    ctx.save(); ctx.translate(x, y);
    if (glow) { ctx.shadowColor = '#ffe07d'; ctx.shadowBlur = 14; }
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, -52, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -43); ctx.lineTo(0, -20);
    if (pose.includes('kick')) {
      ctx.moveTo(0, -20); ctx.lineTo(-dir * 10, 0);
      ctx.moveTo(0, -20); ctx.lineTo(dir * 32, -26);
    } else {
      ctx.moveTo(0, -20); ctx.lineTo(-10, 0); ctx.moveTo(0, -20); ctx.lineTo(10, 0);
    }
    if (pose.includes('punch') || pose.includes('grab')) {
      ctx.moveTo(0, -36); ctx.lineTo(dir * 30, -36);
      ctx.moveTo(0, -36); ctx.lineTo(-dir * 10, -28);
    } else {
      ctx.moveTo(0, -36); ctx.lineTo(dir * 14, -26); ctx.moveTo(0, -36); ctx.lineTo(-dir * 12, -26);
    }
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = slowMo > 0 ? '#1b1d28' : '#262421';
    ctx.fillRect(0, 0, W, FLOOR_Y);
    ctx.fillStyle = '#3b3730'; ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);
    // Tournament spotlight
    const g = ctx.createRadialGradient(W / 2, 120, 20, W / 2, 220, 320);
    g.addColorStop(0, slowMo > 0 ? 'rgba(255,224,125,0.20)' : 'rgba(255,236,185,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    foes.forEach((f) => {
      drawStick(f.x, f.y, f.dir, f.col, false, f.atkT > 0 ? 'punch' : '');
      ctx.fillStyle = '#111'; ctx.fillRect(f.x - 16, f.y - 72, 32, 4);
      ctx.fillStyle = '#e85842'; ctx.fillRect(f.x - 15, f.y - 71, 30 * clamp(f.hp / f.maxHp, 0, 1), 2);
    });
    if (player) {
      drawStick(player.x, player.y, player.dir, player.dodgeT > 0 ? '#9be0ff' : '#ffe07d', true, player.act);
    }
    sparks.forEach((s) => { ctx.fillStyle = s.col; ctx.fillRect(s.x - 2, s.y - 2, 4, 4); });

    if (state === 'play' || state === 'pause') {
      ctx.fillStyle = 'rgba(16, 15, 12, 0.88)'; ctx.fillRect(0, 0, W, 38);
      ctx.fillStyle = '#111'; ctx.fillRect(10, 8, 130, 10);
      ctx.fillStyle = '#53cc77'; ctx.fillRect(10, 8, 130 * clamp(player.hp / player.maxHp, 0, 1), 10);
      ctx.fillStyle = '#111'; ctx.fillRect(10, 22, 130, 8);
      ctx.fillStyle = '#ffe07d'; ctx.fillRect(10, 22, 130 * (player.bat / 100), 8);
      ctx.fillStyle = '#f5f0e0'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left';
      ctx.fillText(`BATTERY ${Math.round(player.bat)}%  ${slowMo > 0 ? '⚡ BULLET-TIME!' : ''}`, 150, 24);
      ctx.textAlign = 'right'; ctx.fillStyle = '#ffe07d';
      ctx.fillText(`R${roundIdx + 1}/5  LEFT ${leftSpawn + foes.length}  SCORE ${score}`, W - 12, 24);
    }
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (state === 'play') {
      if (e.code === 'KeyA') doMove('punch', false);
      else if (e.code === 'KeyS') doMove('kick', false);
      else if (e.code === 'KeyD') doMove('grab', false);
      else if (e.code === 'KeyQ') doMove('punch', true);
      else if (e.code === 'KeyW') doMove('kick', true);
      else if (e.code === 'KeyE') doMove('grab', true);
      else if (e.code === 'ArrowDown' && player.dodgeT <= 0) { player.dodgeT = 0.42; player.vx = -player.dir * 8; sound.play('jump', 0.3); }
      else if (e.code === 'Escape' || e.code === 'KeyP') { state = 'pause'; renderPause(); }
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { state = 'play'; overlay.innerHTML = ''; }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  renderMenu();
  startLoop(step, draw);
  return { getState: () => ({ state, round: roundIdx + 1, score, slowMo }) };
}

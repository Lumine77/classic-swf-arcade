import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 640, H = 426, FLOOR = 368, NET_X = 320, NET_TOP = 266;

// Authentic opponents from Stick Badminton 2 decompiled SWF sliders
const OPPONENTS = [
  { name: 'TIMMY', cn: '新手蒂米', col: '#22c55e', speed: 175, react: 0.24, power: 0.82, hat: 'cap' },
  { name: 'JOE', cn: '热血乔伊', col: '#eab308', speed: 205, react: 0.19, power: 0.90, hat: 'band' },
  { name: 'HARRY', cn: '眼镜哈利', col: '#38bdf8', speed: 225, react: 0.16, power: 0.96, hat: 'glasses' },
  { name: 'NADIA', cn: '疾风娜迪亚', col: '#f472b6', speed: 255, react: 0.13, power: 1.02, hat: 'bow' },
  { name: 'PIRATE', cn: '独眼海盗', col: '#ef4444', speed: 262, react: 0.11, power: 1.08, hat: 'pirate' },
  { name: 'ROBOT', cn: '机甲铁臂', col: '#94a3b8', speed: 282, react: 0.08, power: 1.14, hat: 'robot' },
  { name: 'CHAMP', cn: '终极球王', col: '#f59e0b', speed: 305, react: 0.05, power: 1.22, hat: 'crown' },
];

export async function startStickBadminton({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', mode = 'tourney', oppIdx = 0, superSmash = false;
  let score1 = 0, score2 = 0, serveSide = 1, pauseT = 0, banner = '', bannerT = 0;
  let p1 = null, p2 = null, bird = null, sparks = [], confetti = [];
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    superSmash = !superSmash;
    unlockBtn.textContent = superSmash ? '⚡ 烈焰暴扣' : '🔒 经典模式';
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function makePlayer(side, opp) {
    return {
      side, x: side === 1 ? 150 : W - 150, y: FLOOR, vy: 0,
      swingT: 0, swingCd: 0, hitLock: 0,
      col: side === 1 ? '#38bdf8' : opp.col,
      hat: side === 1 ? 'band' : opp.hat,
      speed: side === 1 ? 268 : opp.speed,
      opp, aiThink: 0, aiTargetX: W - 150,
    };
  }

  function resetRally() {
    p1.x = 150; p1.y = FLOOR; p1.vy = 0;
    p2.x = W - 150; p2.y = FLOOR; p2.vy = 0;
    bird = {
      x: serveSide === 1 ? 175 : W - 175, y: 240,
      vx: 0, vy: 0, served: false, smash: false, trail: [],
    };
    pauseT = 0.45;
  }

  function startMatch() {
    const opp = mode === '2p' ? { name: 'PLAYER 2', cn: '2P 选手', col: '#f97316', speed: 268, react: 0, power: 1, hat: 'cap' } : OPPONENTS[oppIdx];
    score1 = 0; score2 = 0; serveSide = 1; sparks = []; confetti = [];
    p1 = makePlayer(1, opp);
    p2 = makePlayer(2, opp);
    resetRally();
    overlay.innerHTML = '';
    state = 'play';
    banner = mode === '2p' ? '2P VERSUS · 7分制' : `VS ${opp.name} (${opp.cn})`;
    bannerT = 1.4;
    sfx.play('click', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>STICK BADMINTON 2 · 火柴人羽毛球 2</h2>
        <div class="ag-sub">真实羽球空气阻力物理 · 7大球王锦标赛 · 双人同屏激战</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="sb-tourney">锦标赛 TOURNAMENT</button>
          <button class="ag-btn amber" id="sb-2p">双人对战 2P VERSUS</button>
          <button class="ag-btn" id="sb-quick">自选对手 (${OPPONENTS[oppIdx].cn})</button>
        </div>
        <div class="ag-hint">P1: A/D 移动 · W 起跳 · S/Space 挥拍扣杀 | P2: ←/→ 移动 · ↑ 起跳 · ↓/Enter 挥拍</div>
      </div>`;
    overlay.querySelector('#sb-tourney').onclick = () => { mode = 'tourney'; oppIdx = 0; startMatch(); };
    overlay.querySelector('#sb-2p').onclick = () => { mode = '2p'; startMatch(); };
    overlay.querySelector('#sb-quick').onclick = () => { oppIdx = (oppIdx + 1) % OPPONENTS.length; showTitle(); };
  }

  function addSparks(x, y, col, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(60, 220);
      sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.18, 0.4), col });
    }
  }

  function hitBird(pl) {
    const dir = pl.side === 1 ? 1 : -1;
    const rx = pl.x + dir * 24, ry = pl.y - 46;
    const d = Math.hypot(bird.x - rx, bird.y - ry);
    if (d > 58) return false;

    const airborne = pl.y < FLOOR - 16;
    const pow = (pl.side === 1 ? (superSmash ? 1.24 : 1.0) : pl.opp.power);
    if (airborne && bird.y < NET_TOP + 22) {
      // Jump smash!
      bird.vx = dir * rand(460, 560) * pow;
      bird.vy = rand(120, 210);
      bird.smash = true;
      sfx.play('boom', 0.45);
      addSparks(bird.x, bird.y, '#f97316', 14);
    } else if ((pl.side === 1 && keys.KeyD) || (pl.side === 2 && keys.ArrowLeft)) {
      // Net drop / drive
      bird.vx = dir * rand(285, 360) * pow;
      bird.vy = rand(-340, -260);
      bird.smash = false;
      sfx.play('hit', 0.4);
      addSparks(bird.x, bird.y, '#e2e8f0', 7);
    } else {
      // High clear lob
      bird.vx = dir * rand(320, 420) * pow;
      bird.vy = rand(-460, -370);
      bird.smash = false;
      sfx.play('hit', 0.4);
      addSparks(bird.x, bird.y, '#bae6fd', 7);
    }
    bird.served = true;
    pl.hitLock = 0.22;
    return true;
  }

  function scorePoint(winner) {
    if (winner === 1) score1 += 1; else score2 += 1;
    serveSide = winner;
    sfx.play(winner === 1 ? 'coin' : 'lose', 0.45);
    banner = winner === 1 ? 'P1 得分! POINT!' : `${p2.opp.name} 得分!`;
    bannerT = 0.9;
    if (score1 >= 7 || score2 >= 7) {
      const p1Won = score1 >= 7;
      for (let i = 0; i < 40; i++) confetti.push({ x: rand(60, W - 60), y: rand(20, 140), vx: rand(-60, 60), vy: rand(40, 140), col: ['#f59e0b', '#38bdf8', '#22c55e', '#f43f5e'][i % 4] });
      if (mode === 'tourney' && p1Won && oppIdx < OPPONENTS.length - 1) {
        state = 'stageClear';
        oppIdx += 1;
        overlay.innerHTML = `<div class="ag-panel"><h2>晋级下一轮! (${score1} : ${score2})</h2><div class="ag-sub">下一位对手：${OPPONENTS[oppIdx].name} (${OPPONENTS[oppIdx].cn})</div><div class="ag-row"><button class="ag-btn primary" id="sb-next">挑战下一位</button><button class="ag-btn" id="sb-menu">返回大厅</button></div></div>`;
        overlay.querySelector('#sb-next').onclick = startMatch;
        overlay.querySelector('#sb-menu').onclick = showTitle;
      } else {
        state = 'matchOver';
        const title = p1Won ? (mode === 'tourney' ? '🏆 锦标赛总冠军!' : 'P1 获胜!') : `${p2.opp.name} 获胜!`;
        overlay.innerHTML = `<div class="ag-panel"><h2>${title}</h2><div class="ag-sub">最终比分 ${score1} : ${score2}</div><div class="ag-row"><button class="ag-btn primary" id="sb-re">再赛一局</button><button class="ag-btn" id="sb-menu">返回主菜单</button></div></div>`;
        overlay.querySelector('#sb-re').onclick = startMatch;
        overlay.querySelector('#sb-menu').onclick = showTitle;
      }
      return;
    }
    resetRally();
  }

  function updatePlayer(pl, dt, inp) {
    if (pl.swingT > 0) pl.swingT -= dt;
    if (pl.swingCd > 0) pl.swingCd -= dt;
    if (pl.hitLock > 0) pl.hitLock -= dt;
    const mx = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
    const minX = pl.side === 1 ? 30 : NET_X + 24;
    const maxX = pl.side === 1 ? NET_X - 24 : W - 30;
    pl.x = clamp(pl.x + mx * pl.speed * dt, minX, maxX);
    if (inp.jmp && pl.y >= FLOOR - 1) {
      pl.vy = -445;
      sfx.play('jump', 0.3);
    }
    pl.vy += 1220 * dt;
    pl.y += pl.vy * dt;
    if (pl.y > FLOOR) { pl.y = FLOOR; pl.vy = 0; }

    if (inp.sw && pl.swingCd <= 0) {
      pl.swingT = 0.22;
      pl.swingCd = 0.26;
      if (pl.hitLock <= 0) hitBird(pl);
    } else if (pl.swingT > 0.08 && pl.hitLock <= 0) {
      hitBird(pl);
    }
  }

  function step(dt) {
    if (bannerT > 0) bannerT -= dt;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]; s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.life <= 0) sparks.splice(i, 1);
    }
    for (const c of confetti) { c.x += c.vx * dt; c.y += c.vy * dt; if (c.y > H) c.y = -10; }

    if (state !== 'play') {
      for (const k in justPressed) delete justPressed[k];
      return;
    }
    if (pauseT > 0) pauseT -= dt;

    const inp1 = { l: keys.KeyA, r: keys.KeyD, jmp: justPressed.KeyW, sw: justPressed.KeyS || justPressed.Space };
    let inp2;
    if (mode === '2p') {
      inp2 = { l: keys.ArrowLeft, r: keys.ArrowRight, jmp: justPressed.ArrowUp, sw: justPressed.ArrowDown || justPressed.Enter };
    } else {
      inp2 = { l: false, r: false, jmp: false, sw: false };
      p2.aiThink -= dt;
      if (p2.aiThink <= 0) {
        p2.aiThink = p2.opp.react;
        p2.aiTargetX = bird.x > NET_X - 40 ? clamp(bird.x + bird.vx * 0.22 + 12, NET_X + 34, W - 44) : W - 140;
      }
      if (p2.x < p2.aiTargetX - 10) inp2.r = true;
      else if (p2.x > p2.aiTargetX + 10) inp2.l = true;
      if (!bird.served && serveSide === 2 && pauseT <= 0) inp2.sw = true;
      else if (bird.x > NET_X && Math.hypot(bird.x - (p2.x - 24), bird.y - (p2.y - 46)) < 58) {
        if (bird.y < 235 && p2.y >= FLOOR - 1 && Math.random() < 0.45) inp2.jmp = true;
        inp2.sw = true;
      }
    }
    for (const k in justPressed) delete justPressed[k];

    updatePlayer(p1, dt, inp1);
    updatePlayer(p2, dt, inp2);

    if (bird.served) {
      // Authentic shuttlecock aerodynamic drag + gravity
      const drag = Math.pow(0.24, dt);
      bird.vx *= drag;
      bird.vy = bird.vy * Math.pow(0.55, dt) + 560 * dt;
      bird.x += bird.vx * dt;
      bird.y += bird.vy * dt;
      bird.trail.push({ x: bird.x, y: bird.y });
      if (bird.trail.length > 10) bird.trail.shift();

      if (bird.x < 12) { bird.x = 12; bird.vx = Math.abs(bird.vx) * 0.6; }
      if (bird.x > W - 12) { bird.x = W - 12; bird.vx = -Math.abs(bird.vx) * 0.6; }
      if (bird.y < 14) { bird.y = 14; bird.vy = Math.abs(bird.vy) * 0.5; }

      // Net collision
      if (Math.abs(bird.x - NET_X) < 9 && bird.y > NET_TOP - 4) {
        bird.vx = -bird.vx * 0.45;
        bird.x = bird.x < NET_X ? NET_X - 10 : NET_X + 10;
        sfx.play('click', 0.35);
      }

      if (bird.y >= FLOOR - 4) {
        scorePoint(bird.x < NET_X ? 2 : 1);
      }
    }
  }

  function drawStickman(pl) {
    const dir = pl.side === 1 ? 1 : -1;
    ctx.save();
    ctx.translate(pl.x, pl.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(0, 0, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = pl.col; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -24); ctx.lineTo(-10, -2);
    ctx.moveTo(0, -24); ctx.lineTo(10, -2);
    ctx.moveTo(0, -52); ctx.lineTo(0, -24);
    ctx.stroke();

    // Head
    ctx.fillStyle = '#0f172a'; ctx.strokeStyle = pl.col; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -63, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Hat / signature detail
    if (pl.hat === 'crown') {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-9, -79, 18, 6);
    } else if (pl.hat === 'band') {
      ctx.fillStyle = pl.col;
      ctx.fillRect(-11, -69, 22, 4);
    } else if (pl.hat === 'pirate') {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-11, -76, 22, 7);
    }

    // Racket arm
    const swAng = pl.swingT > 0 ? -0.2 : -1.55;
    const ax = Math.cos(swAng) * dir * 24, ay = -46 + Math.sin(swAng) * 24;
    ctx.strokeStyle = pl.col; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -46); ctx.lineTo(ax, ay); ctx.stroke();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.cos(swAng) * dir * 18, ay + Math.sin(swAng) * 18); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(ax + Math.cos(swAng) * dir * 25, ay + Math.sin(swAng) * 25, 8, 11, swAng * dir, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function draw() {
    // Gymnasium backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#162538'); bg.addColorStop(0.7, '#223850'); bg.addColorStop(1, '#0f1824');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // Crowd silhouettes
    ctx.fillStyle = 'rgba(10,16,24,0.55)';
    ctx.fillRect(0, 210, W, 158);
    for (let i = 0; i < 16; i++) {
      ctx.beginPath(); ctx.arc(24 + i * 40, 245 + (i % 2) * 14, 12, 0, Math.PI * 2); ctx.fill();
    }

    // Court floor
    ctx.fillStyle = '#1d6f52';
    ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(20, FLOOR + 2); ctx.lineTo(W - 20, FLOOR + 2); ctx.stroke();

    // Net
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(NET_X, NET_TOP); ctx.lineTo(NET_X, FLOOR); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5;
    for (let ny = NET_TOP + 12; ny < FLOOR; ny += 14) {
      ctx.beginPath(); ctx.moveTo(NET_X - 4, ny); ctx.lineTo(NET_X + 4, ny); ctx.stroke();
    }

    if (p1 && p2) {
      drawStickman(p1);
      drawStickman(p2);

      // Shuttlecock trail + shuttlecock
      for (let i = 0; i < bird.trail.length; i++) {
        ctx.fillStyle = bird.smash ? `rgba(249,115,22,${i / 14})` : `rgba(255,255,255,${i / 22})`;
        ctx.beginPath(); ctx.arc(bird.trail[i].x, bird.trail[i].y, 3 + i * 0.3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.save();
      ctx.translate(bird.x, bird.y);
      const ang = Math.atan2(bird.vy, bird.vx || 1);
      ctx.rotate(ang);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.moveTo(-12, -6); ctx.lineTo(0, 0); ctx.lineTo(-12, 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = bird.smash ? '#f97316' : '#ef4444';
      ctx.beginPath(); ctx.arc(3, 0, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      for (const s of sparks) {
        ctx.fillStyle = s.col;
        ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
      }

      // Scoreboard
      ctx.fillStyle = 'rgba(10,16,24,0.86)';
      ctx.fillRect(W / 2 - 140, 12, 280, 46);
      ctx.strokeStyle = '#38a3dc'; ctx.lineWidth = 2;
      ctx.strokeRect(W / 2 - 140, 12, 280, 46);
      ctx.fillStyle = '#38bdf8'; ctx.font = '900 22px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(score1), W / 2 - 48, 43);
      ctx.fillStyle = '#94a3b8'; ctx.fillText(':', W / 2, 42);
      ctx.fillStyle = p2.col; ctx.fillText(String(score2), W / 2 + 48, 43);
      ctx.fillStyle = '#cbd5e1'; ctx.font = 'bold 11px sans-serif';
      ctx.fillText('YOU', W / 2 - 96, 40);
      ctx.fillText(p2.opp.name, W / 2 + 96, 40);

      if (!bird.served && serveSide === 1) {
        ctx.fillStyle = '#fef08a'; ctx.font = 'bold 13px sans-serif';
        ctx.fillText('按 S 或 Space 发球!', 160, 195);
      }
    }

    for (const c of confetti) { ctx.fillStyle = c.col; ctx.fillRect(c.x, c.y, 6, 4); }
    if (bannerT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 120, W, 42);
      ctx.fillStyle = '#9de0ff'; ctx.font = '900 20px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(banner, W / 2, 148);
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, mode, score1, score2, oppIdx }), showTitle };
}

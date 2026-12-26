import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 420, H = 560;

export async function startDoodleJump({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', jetCheat = false, score = 0, best = 0;
  let doodle = null, plats = [], mobs = [], shots = [], highestY = 0;
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    jetCheat = !jetCheat;
    unlockBtn.textContent = jetCheat ? '🚀 弹簧防护模式' : '🔒 经典模式';
  };

  canvas.addEventListener('click', () => { if (state === 'play') shoot(); });
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function makePlat(y, forceSafe = false) {
    const r = Math.random();
    const kind = forceSafe ? 'green' : r < 0.62 ? 'green' : r < 0.80 ? 'blue' : r < 0.92 ? 'brown' : 'white';
    let item = null;
    if (kind === 'green' || kind === 'blue') {
      const ir = Math.random();
      if (ir < 0.14) item = 'spring';
      else if (ir < 0.18) item = 'propeller';
      else if (ir < 0.21) item = 'jetpack';
    }
    return { x: rand(12, W - 78), y, w: 66, h: 13, kind, vx: kind === 'blue' ? rand(65, 115) * (Math.random() < 0.5 ? 1 : -1) : 0, broken: false, item };
  }

  function startGame() {
    score = 0; highestY = 0; plats = []; mobs = []; shots = [];
    plats.push({ x: W / 2 - 40, y: H - 45, w: 80, h: 14, kind: 'green', vx: 0, broken: false, item: null });
    for (let y = H - 105; y > -200; y -= 58) plats.push(makePlat(y, y > H - 220));
    doodle = { x: W / 2, y: H - 80, vx: 0, vy: -520, facing: 1, boostT: 0, boostKind: '' };
    overlay.innerHTML = ''; state = 'play';
    sfx.play('jump', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>DOODLE JUMP v2.4 · 涂鸦跳跃</h2>
        <div class="ag-sub">经典方格纸手绘无限攀升 · 弹簧/竹蜻蜓/喷气背包 · 最高纪录 ${best}</div>
        <div class="ag-row"><button class="ag-btn primary" id="dj-play">开始跳跃 PLAY</button></div>
        <div class="ag-hint">A/D 或 ←/→ 左右穿屏移动 · Space / W / 点击发射鼻球击落怪物</div>
      </div>`;
    overlay.querySelector('#dj-play').onclick = startGame;
  }

  function shoot() {
    if (!doodle) return;
    shots.push({ x: doodle.x, y: doodle.y - 24, vy: -640 });
    sfx.play('shoot', 0.3);
  }

  function step(dt) {
    if (state !== 'play') { for (const k in justPressed) delete justPressed[k]; return; }

    const d = doodle;
    const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (mx !== 0) { d.facing = mx; d.vx = mx * 290; } else d.vx *= Math.pow(0.01, dt);
    if (justPressed.Space || justPressed.KeyW || justPressed.ArrowUp) shoot();
    for (const k in justPressed) delete justPressed[k];

    d.x += d.vx * dt;
    if (d.x < -16) d.x = W + 16;
    if (d.x > W + 16) d.x = -16;

    if (d.boostT > 0) {
      d.boostT -= dt;
      d.vy = d.boostKind === 'jetpack' ? -780 : -560;
    } else {
      d.vy += 1180 * dt;
    }
    const prevY = d.y;
    d.y += d.vy * dt;

    // Platform collisions (only when falling)
    if (d.vy > 0) {
      for (const pl of plats) {
        if (pl.broken) continue;
        if (d.x + 14 > pl.x && d.x - 14 < pl.x + pl.w && prevY <= pl.y + 4 && d.y >= pl.y) {
          if (pl.kind === 'brown') { pl.broken = true; sfx.play('hit', 0.35); continue; }
          if (pl.kind === 'white') pl.broken = true;
          if (pl.item === 'spring') { d.vy = -860; sfx.play('super', 0.45); }
          else if (pl.item === 'propeller') { d.boostT = 2.0; d.boostKind = 'propeller'; pl.item = null; sfx.play('win', 0.45); }
          else if (pl.item === 'jetpack') { d.boostT = 2.8; d.boostKind = 'jetpack'; pl.item = null; sfx.play('win', 0.5); }
          else { d.vy = -565; sfx.play('jump', 0.35); }
          break;
        }
      }
    }

    // Move platforms
    for (const pl of plats) {
      if (pl.vx !== 0) {
        pl.x += pl.vx * dt;
        if (pl.x < 8 || pl.x + pl.w > W - 8) pl.vx *= -1;
      }
    }

    // Camera scroll upwards
    if (d.y < H * 0.42) {
      const shift = H * 0.42 - d.y;
      d.y = H * 0.42;
      score += Math.round(shift * 0.5);
      best = Math.max(best, score);
      plats.forEach((p) => { p.y += shift; });
      mobs.forEach((m) => { m.y += shift; });
      shots.forEach((s) => { s.y += shift; });

      // Generate new platforms above
      let minY = Math.min(...plats.map((p) => p.y));
      while (minY > -40) {
        minY -= rand(54, clamp(68 + score * 0.004, 68, 92));
        const np = makePlat(minY);
        plats.push(np);
        if (score > 350 && Math.random() < 0.08 && np.kind === 'green') {
          mobs.push({ x: np.x + 30, y: minY - 18, vx: 55, alive: true, ufo: Math.random() < 0.3 });
        }
      }
      plats = plats.filter((p) => p.y < H + 40);
      mobs = mobs.filter((m) => m.alive && m.y < H + 40);
    }

    // Shots & Monsters
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; s.y += s.vy * dt;
      for (const m of mobs) {
        if (m.alive && Math.hypot(s.x - m.x, s.y - m.y) < 22) {
          m.alive = false; score += 150; shots.splice(i, 1); sfx.play('boom', 0.4); break;
        }
      }
      if (shots[i] && shots[i].y < -20) shots.splice(i, 1);
    }

    for (const m of mobs) {
      if (!m.alive) continue;
      m.x += m.vx * dt;
      if (m.x < 24 || m.x > W - 24) m.vx *= -1;
      if (d.boostT <= 0 && Math.hypot(d.x - m.x, (d.y - 16) - m.y) < 24) {
        if (d.vy > 0 && d.y < m.y + 4) { m.alive = false; d.vy = -620; score += 200; sfx.play('hit', 0.45); }
        else if (!jetCheat) { d.vy = 220; d.y = H + 100; }
      }
    }

    // Fall off screen
    if (d.y > H + 36) {
      if (jetCheat) { d.y = H - 20; d.vy = -780; sfx.play('super', 0.4); return; }
      state = 'over'; sfx.play('lose', 0.55);
      overlay.innerHTML = `<div class="ag-panel"><h2>GAME OVER · 跌落涂鸦本</h2><div class="ag-sub">本次高度 ${score} · 历史最高 ${best}</div><div class="ag-row"><button class="ag-btn primary" id="dj-re">再来一局</button><button class="ag-btn" id="dj-home">返回菜单</button></div></div>`;
      overlay.querySelector('#dj-re').onclick = startGame;
      overlay.querySelector('#dj-home').onclick = showTitle;
    }
  }

  function draw() {
    // Authentic Graph Paper Notebook background
    ctx.fillStyle = '#faf6ea'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(202, 168, 128, 0.38)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // Platforms
    for (const pl of plats) {
      if (pl.broken) continue;
      ctx.fillStyle = pl.kind === 'green' ? '#4ade80' : pl.kind === 'blue' ? '#38bdf8' : pl.kind === 'brown' ? '#a16207' : '#e2e8f0';
      ctx.beginPath(); ctx.roundRect(pl.x, pl.y, pl.w, pl.h, 5); ctx.fill();
      ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 1.5; ctx.stroke();
      if (pl.item === 'spring') {
        ctx.fillStyle = '#94a3b8'; ctx.fillRect(pl.x + 25, pl.y - 10, 16, 10);
        ctx.strokeStyle = '#1f2937'; ctx.strokeRect(pl.x + 25, pl.y - 10, 16, 10);
      } else if (pl.item === 'propeller') {
        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(pl.x + 33, pl.y - 7, 8, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#facc15'; ctx.fillRect(pl.x + 21, pl.y - 17, 24, 3);
      } else if (pl.item === 'jetpack') {
        ctx.fillStyle = '#f97316'; ctx.fillRect(pl.x + 26, pl.y - 18, 14, 18);
      }
    }

    // Monsters & UFOs
    for (const m of mobs) {
      if (!m.alive) continue;
      ctx.fillStyle = m.ufo ? '#0284c7' : '#dc2626';
      ctx.beginPath(); ctx.ellipse(m.x, m.y, 18, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.stroke();
      ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(m.x - 5, m.y - 2, 3, 0, Math.PI * 2); ctx.arc(m.x + 5, m.y - 2, 3, 0, Math.PI * 2); ctx.fill();
    }

    // Doodler
    if (doodle) {
      const d = doodle;
      ctx.save(); ctx.translate(d.x, d.y); ctx.scale(d.facing, 1);
      if (d.boostT > 0) {
        ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(0, 22); ctx.lineTo(8, 0); ctx.fill();
      }
      ctx.fillStyle = '#a3e635';
      ctx.beginPath(); ctx.arc(0, -18, 14, Math.PI, 0); ctx.lineTo(14, -4); ctx.lineTo(-14, -4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#22c55e'; ctx.fillRect(-13, -10, 26, 6);
      // Iconic snout
      ctx.fillStyle = '#a3e635'; ctx.fillRect(10, -21, 10, 6); ctx.strokeRect(10, -21, 10, 6);
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(4, -20, 2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    for (const s of shots) { ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(s.x, s.y, 4.5, 0, Math.PI * 2); ctx.fill(); }

    // Top paper header bar
    ctx.fillStyle = 'rgba(20, 34, 20, 0.84)'; ctx.fillRect(0, 0, W, 34);
    ctx.fillStyle = '#fef08a'; ctx.font = '900 15px monospace'; ctx.textAlign = 'left';
    ctx.fillText(`SCORE ${score}`, 12, 22);
    ctx.textAlign = 'right'; ctx.fillStyle = '#86efac'; ctx.fillText(`BEST ${best}`, W - 12, 22);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, score, best }), showTitle };
}

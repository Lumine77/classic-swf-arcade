import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 750, H = 500;
const TIERS = [
  { r: 10, col: '#fde047', pts: 15 },
  { r: 16, col: '#f97316', pts: 35 },
  { r: 24, col: '#22c55e', pts: 70 },
  { r: 34, col: '#ef4444', pts: 140 },
  { r: 46, col: '#64748b', pts: 280 },
];

export async function startBigFish({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', godMode = false, score = 0, lives = 3, eaten = 0, frenzy = 0, frenzyT = 0;
  let player = null, fishes = [], bubbles = Array.from({ length: 28 }, () => ({ x: rand(0, W), y: rand(0, H), r: rand(2, 5), s: rand(18, 42) })), pearls = [], pops = [];
  let spawnT = 0, mouse = { x: W / 2, y: H / 2, active: false };
  const keys = {};

  unlockBtn.onclick = () => {
    godMode = !godMode;
    unlockBtn.textContent = godMode ? '⚡ 深海巨无霸无敌' : '🔒 经典模式';
  };

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (W / r.width);
    mouse.y = (e.clientY - r.top) * (H / r.height);
    mouse.active = true;
  });
  canvas.addEventListener('mousedown', () => { if (state === 'play' && player && player.dashCd <= 0) { player.dashT = 0.22; player.dashCd = 0.7; sfx.play('jump', 0.3); } });
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true; mouse.active = false;
    if (e.code === 'Space' && state === 'play' && player && player.dashCd <= 0) { player.dashT = 0.22; player.dashCd = 0.7; sfx.play('jump', 0.3); }
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function startGame() {
    score = 0; lives = 3; eaten = 0; frenzy = 0; frenzyT = 0;
    fishes = []; pearls = []; pops = []; spawnT = 0.3;
    player = { x: W / 2, y: H / 2, facing: 1, tier: 1, r: 15, invuln: 2.0, dashT: 0, dashCd: 0 };
    for (let i = 0; i < 10; i++) spawnFish(true);
    overlay.innerHTML = ''; state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>FEEDING FRENZY · 大鱼吃小鱼</h2>
        <div class="ag-sub">5 阶食物链进化 · 狂热连吃倍率 · 珍珠贝壳彩蛋 · 躲避大白鲨</div>
        <div class="ag-row"><button class="ag-btn primary" id="bf-go">潜入珊瑚海 PLAY</button></div>
        <div class="ag-hint">鼠标移动（或 WASD）游泳 · 左键/Space 爆发冲刺 · 吃掉 45 条鱼成长为终极霸主！</div>
      </div>`;
    overlay.querySelector('#bf-go').onclick = startGame;
  }

  function spawnFish(initial = false) {
    const roll = Math.random();
    let t = 0;
    if (roll < 0.38) t = 0;
    else if (roll < 0.65) t = 1;
    else if (roll < 0.83) t = 2;
    else if (roll < 0.94) t = 3;
    else t = 4;
    if (initial && t > 2) t = 0;
    const def = TIERS[t];
    const fromLeft = Math.random() < 0.5;
    fishes.push({
      tier: t, r: def.r, col: def.col, pts: def.pts,
      x: initial ? rand(40, W - 40) : (fromLeft ? -def.r - 15 : W + def.r + 15),
      y: rand(54, H - 36),
      vx: (fromLeft ? 1 : -1) * rand(58, 128) * (1 - t * 0.08),
      vy: rand(-18, 18),
    });
  }

  function step(dt) {
    for (const b of bubbles) { b.y -= b.s * dt; if (b.y < -10) { b.y = H + 10; b.x = rand(0, W); } }
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].life -= dt; pops[i].y -= 28 * dt; if (pops[i].life <= 0) pops.splice(i, 1); }
    if (state !== 'play') return;

    const p = player;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.dashT > 0) p.dashT -= dt;
    if (p.dashCd > 0) p.dashCd -= dt;
    if (frenzyT > 0) { frenzyT -= dt; if (frenzyT <= 0) frenzy = 0; }

    const spd = p.dashT > 0 ? 440 : 255;
    if (mouse.active) {
      const dx = mouse.x - p.x, dy = mouse.y - p.y, d = Math.hypot(dx, dy);
      if (d > 4) {
        if (Math.abs(dx) > 4) p.facing = dx > 0 ? 1 : -1;
        const stepD = Math.min(d, spd * dt);
        p.x = clamp(p.x + (dx / d) * stepD, p.r, W - p.r);
        p.y = clamp(p.y + (dy / d) * stepD, 46 + p.r, H - p.r);
      }
    } else {
      const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      const my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
      if (mx !== 0) p.facing = mx;
      p.x = clamp(p.x + mx * spd * dt, p.r, W - p.r);
      p.y = clamp(p.y + my * spd * dt, 46 + p.r, H - p.r);
    }

    spawnT -= dt;
    if (spawnT <= 0 && fishes.length < 22) {
      spawnT = rand(0.45, 0.9);
      spawnFish(false);
      if (Math.random() < 0.08 && pearls.length < 2) pearls.push({ x: rand(80, W - 80), y: H - 24, life: 12 });
    }

    for (let i = pearls.length - 1; i >= 0; i--) {
      pearls[i].life -= dt;
      if (dist(p.x, p.y, pearls[i].x, pearls[i].y) < p.r + 14) {
        score += 300; pops.push({ x: pearls[i].x, y: pearls[i].y - 12, txt: '+300 珍珠!', col: '#fef08a', life: 0.9 });
        sfx.play('coin', 0.5); pearls.splice(i, 1);
      } else if (pearls[i].life <= 0) pearls.splice(i, 1);
    }

    // Fish AI & Eating
    for (let i = fishes.length - 1; i >= 0; i--) {
      const f = fishes[i];
      f.x += f.vx * dt; f.y = clamp(f.y + f.vy * dt, 52, H - 30);
      if (f.y <= 54 || f.y >= H - 32) f.vy *= -1;
      if (f.x < -80 || f.x > W + 80) { fishes.splice(i, 1); continue; }

      const d = dist(p.x, p.y, f.x, f.y);
      if (d < p.r + f.r * 0.78) {
        if (p.r >= f.r * 1.02 || godMode) {
          frenzy += 1; frenzyT = 2.6;
          const mult = frenzy >= 5 ? 2 : 1;
          score += f.pts * mult; eaten += 1;
          pops.push({ x: f.x, y: f.y - 10, txt: `+${f.pts * mult}${mult > 1 ? ' FRENZY!' : ''}`, col: '#7dd3fc', life: 0.7 });
          sfx.play('coin', 0.38, 60);
          fishes.splice(i, 1);
          // Grow through 5 tiers
          const newTier = eaten >= 45 ? 5 : eaten >= 30 ? 4 : eaten >= 18 ? 3 : eaten >= 8 ? 2 : 1;
          if (newTier > p.tier) {
            p.tier = newTier; p.r = 15 + (p.tier - 1) * 9;
            pops.push({ x: p.x, y: p.y - 28, txt: `进化 LV.${p.tier}!`, col: '#fde047', life: 1.1 });
            sfx.play('win', 0.5);
          }
          if (eaten >= 50) {
            state = 'win'; sfx.play('win', 0.6);
            overlay.innerHTML = `<div class="ag-panel"><h2>🏆 海洋霸主 · 食物链登顶!</h2><div class="ag-sub">吞噬 ${eaten} 条鱼 · 最终得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="bf-again">再游一局</button></div></div>`;
            overlay.querySelector('#bf-again').onclick = startGame;
            return;
          }
        } else if (p.invuln <= 0) {
          lives -= 1; p.invuln = 2.2; frenzy = 0; sfx.play('hit', 0.55);
          if (lives <= 0) {
            state = 'over'; sfx.play('lose', 0.55);
            overlay.innerHTML = `<div class="ag-panel"><h2>被大鱼吞掉了 · GAME OVER</h2><div class="ag-sub">吞噬 ${eaten} 条鱼 · 得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="bf-re">重新进化</button><button class="ag-btn" id="bf-home">返回菜单</button></div></div>`;
            overlay.querySelector('#bf-re').onclick = startGame;
            overlay.querySelector('#bf-home').onclick = showTitle;
            return;
          }
        }
      }
    }
  }

  function drawFish(x, y, r, col, dir, isPlayer = false) {
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.25, r * 0.85, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-r * 1.1, 0); ctx.lineTo(-r * 1.85, -r * 0.65); ctx.lineTo(-r * 1.85, r * 0.65); ctx.closePath(); ctx.fill();
    if (isPlayer) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(r * 0.55, -r * 0.2, Math.max(3, r * 0.22), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(r * 0.62, -r * 0.2, Math.max(1.5, r * 0.11), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function draw() {
    const sea = ctx.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, '#0284c7'); sea.addColorStop(0.65, '#0369a1'); sea.addColorStop(1, '#082f49');
    ctx.fillStyle = sea; ctx.fillRect(0, 0, W, H);
    // Sand & kelp
    ctx.fillStyle = '#a16207'; ctx.fillRect(0, H - 18, W, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (const b of bubbles) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }

    for (const pr of pearls) {
      ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(pr.x, pr.y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2; ctx.stroke();
    }
    for (const f of fishes) drawFish(f.x, f.y, f.r, f.col, f.vx >= 0 ? 1 : -1, false);

    if (player) {
      ctx.save();
      if (player.invuln > 0 && Math.floor(player.invuln * 14) % 2 === 0) ctx.globalAlpha = 0.45;
      drawFish(player.x, player.y, player.r, '#38bdf8', player.facing, true);
      ctx.restore();
    }
    for (const pop of pops) { ctx.fillStyle = pop.col; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(pop.txt, pop.x, pop.y); }

    // Top HUD
    ctx.fillStyle = 'rgba(7,25,38,0.85)'; ctx.fillRect(0, 0, W, 40);
    ctx.fillStyle = '#7dd3fc'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`SCORE ${score}   ❤ ${lives}   体型 Lv.${player ? player.tier : 1}/5`, 14, 25);
    // Growth progress bar
    ctx.fillStyle = '#1e293b'; ctx.fillRect(W - 230, 12, 160, 16);
    ctx.fillStyle = frenzy >= 5 ? '#f97316' : '#22c55e';
    ctx.fillRect(W - 230, 12, 160 * clamp(eaten / 50, 0, 1), 16);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`成长 ${eaten}/50`, W - 150, 24);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, score, eaten, tier: player?.tier }), showTitle };
}

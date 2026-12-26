import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 560, H = 520, WALL_L = 44, WALL_R = W - 44, CEIL = 58;

export async function startDown100({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', ironMan = false, floor = 0, bestFloor = 0, distScroll = 0;
  let guy = null, plats = [];
  const keys = {};

  unlockBtn.onclick = () => {
    ironMan = !ironMan;
    unlockBtn.textContent = ironMan ? '🛡️ 钢甲不死身' : '🔒 经典模式';
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function makePlat(y, forceNormal = false) {
    const r = Math.random();
    const kind = forceNormal ? 'normal' : r < 0.44 ? 'normal' : r < 0.60 ? 'spike' : r < 0.74 ? 'spring' : r < 0.87 ? (Math.random() < 0.5 ? 'left' : 'right') : 'fake';
    return { x: rand(WALL_L + 10, WALL_R - 108), y, w: 98, h: 14, kind, stepped: false, collapseT: 0 };
  }

  function startGame() {
    floor = 1; distScroll = 0; plats = [];
    plats.push({ x: W / 2 - 55, y: 260, w: 110, h: 14, kind: 'normal', stepped: true, collapseT: 0 });
    for (let y = 330; y < H + 60; y += 68) plats.push(makePlat(y, y < 400));
    guy = { x: W / 2, y: 242, vy: 0, hp: 12, maxHp: 12, hurtT: 0, standPlat: null };
    overlay.innerHTML = ''; state = 'play';
    sfx.play('click', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>是男人就下 100 层 · NS-SHAFT</h2>
        <div class="ag-sub">经典垂直下潜生存 · 5 种机关踏板 · 最深纪录：地下 ${bestFloor} 层</div>
        <div class="ag-row"><button class="ag-btn primary" id="d100-go">开始游戏 START</button></div>
        <div class="ag-hint">←/→ 或 A/D 左右移动 · 踩踏石板回血 · 躲避尖刺板与顶部钉板！</div>
      </div>`;
    overlay.querySelector('#d100-go').onclick = startGame;
  }

  function step(dt) {
    if (state !== 'play') return;
    const g = guy;
    if (g.hurtT > 0) g.hurtT -= dt;

    const scrollSpd = clamp(82 + floor * 1.4, 82, 205);
    distScroll += scrollSpd * dt;
    while (distScroll >= 68) {
      distScroll -= 68;
      floor += 1;
      bestFloor = Math.max(bestFloor, floor);
      plats.push(makePlat(H + 14));
      if (floor === 100) {
        sfx.play('win', 0.6);
      }
    }

    // Move platforms upward
    for (let i = plats.length - 1; i >= 0; i--) {
      const pl = plats[i];
      pl.y -= scrollSpd * dt;
      if (pl.collapseT > 0) {
        pl.collapseT -= dt;
        if (pl.collapseT <= 0) { plats.splice(i, 1); continue; }
      }
      if (pl.y < CEIL - 24) plats.splice(i, 1);
    }

    // Horizontal move
    const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    g.x = clamp(g.x + mx * 245 * dt, WALL_L + 12, WALL_R - 12);

    const prevY = g.y;
    g.vy += 980 * dt;
    g.y += g.vy * dt;
    g.standPlat = null;

    // Platform landing
    if (g.vy >= 0) {
      for (const pl of plats) {
        if (g.x + 10 > pl.x && g.x - 10 < pl.x + pl.w && prevY <= pl.y + 6 && g.y >= pl.y) {
          g.y = pl.y; g.vy = 0; g.standPlat = pl;
          if (pl.kind === 'spring') {
            g.vy = -345; sfx.play('jump', 0.4);
          } else if (pl.kind === 'spike') {
            if (!pl.stepped) {
              pl.stepped = true;
              if (!ironMan) g.hp = Math.max(0, g.hp - 4);
              g.hurtT = 0.4; sfx.play('hit', 0.5);
            }
          } else if (pl.kind === 'fake') {
            if (pl.collapseT === 0) { pl.collapseT = 0.24; sfx.play('click', 0.35); }
          } else {
            if (!pl.stepped) { pl.stepped = true; g.hp = Math.min(g.maxHp, g.hp + 1); sfx.play('coin', 0.25); }
            if (pl.kind === 'left') g.x = clamp(g.x - 95 * dt, WALL_L + 12, WALL_R - 12);
            if (pl.kind === 'right') g.x = clamp(g.x + 95 * dt, WALL_L + 12, WALL_R - 12);
          }
          break;
        }
      }
    }

    // Ceiling spike collision
    if (g.y - 26 <= CEIL) {
      g.y = CEIL + 28; g.vy = 90;
      if (g.hurtT <= 0) {
        if (!ironMan) g.hp = Math.max(0, g.hp - 4);
        g.hurtT = 0.45; sfx.play('hit', 0.5);
      }
    }

    // Death check
    if (g.y > H + 30 || g.hp <= 0) {
      if (ironMan && g.y > H + 30) { g.y = 140; g.vy = 0; return; }
      state = 'over'; sfx.play('lose', 0.55);
      overlay.innerHTML = `<div class="ag-panel"><h2>${floor >= 100 ? '🏆 真男人达成下潜 100+ 层!' : '挑战结束 · GAME OVER'}</h2><div class="ag-sub">本次抵达：地下 <b>${floor}</b> 层 · 最深纪录：${bestFloor} 层</div><div class="ag-row"><button class="ag-btn primary" id="d100-re">再下一百层</button><button class="ag-btn" id="d100-home">返回标题</button></div></div>`;
      overlay.querySelector('#d100-re').onclick = startGame;
      overlay.querySelector('#d100-home').onclick = showTitle;
    }
  }

  function draw() {
    ctx.fillStyle = '#0c1530'; ctx.fillRect(0, 0, W, H);
    // Shaft brick walls
    ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, WALL_L, H); ctx.fillRect(WALL_R, 0, W - WALL_R, H);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(WALL_L, CEIL); ctx.lineTo(WALL_L, H); ctx.moveTo(WALL_R, CEIL); ctx.lineTo(WALL_R, H); ctx.stroke();

    // Top ceiling spikes
    ctx.fillStyle = '#e2e8f0';
    for (let sx = WALL_L; sx < WALL_R; sx += 16) {
      ctx.beginPath(); ctx.moveTo(sx, CEIL - 12); ctx.lineTo(sx + 8, CEIL); ctx.lineTo(sx + 16, CEIL - 12); ctx.fill();
    }

    // Platforms
    for (const pl of plats) {
      if (pl.kind === 'normal') { ctx.fillStyle = '#64748b'; ctx.fillRect(pl.x, pl.y, pl.w, pl.h); ctx.fillStyle = '#94a3b8'; ctx.fillRect(pl.x, pl.y, pl.w, 4); }
      else if (pl.kind === 'spike') {
        ctx.fillStyle = '#7f1d1d'; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
        ctx.fillStyle = '#fca5a5';
        for (let sx = pl.x + 2; sx < pl.x + pl.w - 8; sx += 12) { ctx.beginPath(); ctx.moveTo(sx, pl.y); ctx.lineTo(sx + 6, pl.y - 8); ctx.lineTo(sx + 12, pl.y); ctx.fill(); }
      } else if (pl.kind === 'spring') {
        ctx.fillStyle = '#16a34a'; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
        ctx.fillStyle = '#86efac'; ctx.fillRect(pl.x + 12, pl.y - 4, pl.w - 24, 4);
      } else if (pl.kind === 'left' || pl.kind === 'right') {
        ctx.fillStyle = '#2563eb'; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
        ctx.fillStyle = '#fde047'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(pl.kind === 'left' ? '<<<' : '>>>', pl.x + pl.w / 2, pl.y + 11);
      } else if (pl.kind === 'fake') {
        ctx.fillStyle = pl.collapseT > 0 ? '#ef4444' : '#b45309'; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
      }
    }

    // Player character
    if (guy) {
      ctx.save();
      if (guy.hurtT > 0 && Math.floor(guy.hurtT * 18) % 2 === 0) ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(guy.x - 9, guy.y - 20, 18, 16);
      ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(guy.x, guy.y - 25, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(guy.x - 7, guy.y - 4, 5, 4); ctx.fillRect(guy.x + 2, guy.y - 4, 5, 4);
      ctx.restore();
    }

    // Top HUD
    ctx.fillStyle = '#090f24'; ctx.fillRect(0, 0, W, CEIL - 12);
    ctx.fillStyle = '#fca5a5'; ctx.font = '900 14px monospace'; ctx.textAlign = 'left';
    const hpBars = guy ? '|'.repeat(Math.max(0, guy.hp)) : '';
    ctx.fillText(`LIFE [${hpBars.padEnd(12, '.')}]`, 16, 30);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fde047';
    ctx.fillText(`地下 ${String(floor).padStart(3, '0')} 层 / 100`, W - 16, 30);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, floor, hp: guy?.hp }), showTitle };
}

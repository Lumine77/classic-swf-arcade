import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 800, H = 520, ROWS = 5, COLS = 9, CW = 76, CH = 84, OX = 84, OY = 84;

const CARDS = [
  { id: 'sun', name: '向日葵', cost: 50, cd: 5.5, hp: 70, col: '#eab308' },
  { id: 'pea', name: '豌豆射手', cost: 100, cd: 4.5, hp: 80, col: '#22c55e' },
  { id: 'wall', name: '坚果墙', cost: 50, cd: 12, hp: 460, col: '#b45309' },
  { id: 'snow', name: '寒冰射手', cost: 175, cd: 6.5, hp: 80, col: '#38bdf8' },
  { id: 'rep', name: '双发射手', cost: 200, cd: 7.5, hp: 85, col: '#15803d' },
  { id: 'cherry', name: '樱桃炸弹', cost: 150, cd: 18, hp: 999, col: '#dc2626' },
];

export async function startPvzFlash({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', stage = 1, sun = 150, endlessSun = false, selected = 0, shovel = false;
  let grid = [], zombies = [], peas = [], suns = [], mowers = [], booms = [];
  let cardCds = CARDS.map(() => 0), skySunT = 5, zSpawnT = 4, spawned = 0, totalZombies = 18, banner = '', bannerT = 0;

  unlockBtn.onclick = () => {
    endlessSun = !endlessSun;
    if (endlessSun) sun = 9900;
    unlockBtn.textContent = endlessSun ? '☀️ 无限阳光无CD' : '🔒 经典模式';
  };

  function startStage(st) {
    stage = st; sun = endlessSun ? 9900 : 150; selected = 0; shovel = false;
    grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    zombies = []; peas = []; suns = []; booms = [];
    mowers = Array.from({ length: ROWS }, (_, r) => ({ r, x: 42, active: false, used: false }));
    cardCds = CARDS.map(() => 0);
    skySunT = 4.5; zSpawnT = 3.5; spawned = 0; totalZombies = 14 + stage * 8;
    banner = `第 ${stage} 关 · 准备安放植物!`; bannerT = 1.6;
    overlay.innerHTML = ''; state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>PLANTS vs. ZOMBIES · 植物大战僵尸</h2>
        <div class="ag-sub">5×9 经典草坪塔防 · 6 大主力植物 · 路障/铁桶/橄榄球僵尸 · 除草机防线</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="pvz-go">开始冒险 STAGE 1</button>
          <button class="ag-btn amber" id="pvz-s3">直接挑战高难 STAGE 3</button>
        </div>
        <div class="ag-hint">点击天降阳光收集 · 点击顶部选卡再点击草坪种植 · 按 [1-6] 快速选卡 · [X] 铁铲</div>
      </div>`;
    overlay.querySelector('#pvz-go').onclick = () => startStage(1);
    overlay.querySelector('#pvz-s3').onclick = () => startStage(3);
  }

  function spawnZombie(forceRow = -1) {
    const r = forceRow >= 0 ? forceRow : Math.floor(Math.random() * ROWS);
    let kind = 'norm', hp = 110, spd = 21, col = '#6b7280';
    const roll = Math.random();
    if (stage >= 2 && roll < 0.25) { kind = 'bucket'; hp = 310; spd = 19; col = '#94a3b8'; }
    else if (roll < 0.58) { kind = 'cone'; hp = 200; spd = 21; col = '#f97316'; }
    else if (stage >= 3 && roll > 0.84) { kind = 'football'; hp = 390; spd = 34; col = '#dc2626'; }
    zombies.push({ kind, r, x: W + 24, y: OY + r * CH + CH / 2, hp, maxHp: hp, spd, col, slowT: 0, eatCd: 0 });
    spawned += 1;
  }

  canvas.addEventListener('click', (e) => {
    if (state !== 'play') return;
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (W / rect.width);
    const my = (e.clientY - rect.top) * (H / rect.height);

    // Collect sun first
    for (let i = suns.length - 1; i >= 0; i--) {
      if (dist(mx, my, suns[i].x, suns[i].y) < 30) {
        sun += 25; suns.splice(i, 1); sfx.play('coin', 0.45); return;
      }
    }

    // Seed bar clicks
    if (my < 72) {
      for (let i = 0; i < CARDS.length; i++) {
        const cx = 104 + i * 94;
        if (mx >= cx && mx <= cx + 86) { selected = i; shovel = false; sfx.play('click', 0.3); return; }
      }
      if (mx >= W - 110) { shovel = !shovel; sfx.play('click', 0.3); return; }
      return;
    }

    // Lawn grid click
    const c = Math.floor((mx - OX) / CW), r = Math.floor((my - OY) / CH);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;

    if (shovel) {
      if (grid[r][c]) { grid[r][c] = null; shovel = false; sfx.play('hit', 0.35); }
      return;
    }

    const card = CARDS[selected];
    if (grid[r][c] || (!endlessSun && (sun < card.cost || cardCds[selected] > 0))) return;
    if (!endlessSun) { sun -= card.cost; cardCds[selected] = card.cd; }

    if (card.id === 'cherry') {
      const px = OX + c * CW + CW / 2, py = OY + r * CH + CH / 2;
      booms.push({ x: px, y: py, life: 0.45 });
      sfx.play('boom', 0.6);
      for (const z of zombies) if (Math.abs(z.r - r) <= 1 && Math.abs(z.x - px) < 130) z.hp = 0;
      return;
    }

    grid[r][c] = { id: card.id, hp: card.hp, maxHp: card.hp, actT: card.id === 'sun' ? 4.5 : 0.8, col: card.col };
    sfx.play('coin', 0.35);
  });

  window.addEventListener('keydown', (e) => {
    if (state !== 'play') return;
    const n = Number(e.key);
    if (n >= 1 && n <= CARDS.length) { selected = n - 1; shovel = false; }
    if (e.code === 'KeyX') shovel = !shovel;
    if (e.code === 'Escape') showTitle();
  });

  function step(dt) {
    if (bannerT > 0) bannerT -= dt;
    for (let i = booms.length - 1; i >= 0; i--) { booms[i].life -= dt; if (booms[i].life <= 0) booms.splice(i, 1); }
    if (state !== 'play') return;

    for (let i = 0; i < cardCds.length; i++) if (cardCds[i] > 0) cardCds[i] = Math.max(0, cardCds[i] - dt);

    // Sky suns
    skySunT -= dt;
    if (skySunT <= 0) {
      skySunT = 7.5;
      suns.push({ x: rand(120, W - 80), y: 78, targetY: rand(150, H - 55), life: 10 });
    }
    for (let i = suns.length - 1; i >= 0; i--) {
      const s = suns[i]; s.life -= dt;
      if (s.y < s.targetY) s.y += 65 * dt;
      if (s.life <= 0) suns.splice(i, 1);
    }

    // Spawn zombies
    if (spawned < totalZombies) {
      zSpawnT -= dt;
      if (zSpawnT <= 0) {
        if (spawned === totalZombies - 5) {
          banner = '⚠️ 一大波僵尸正在接近!'; bannerT = 2.0; sfx.play('super', 0.5);
          for (let r = 0; r < ROWS; r++) spawnZombie(r);
          zSpawnT = 4.0;
        } else {
          spawnZombie();
          zSpawnT = clamp(5.2 - stage * 0.65 - (spawned / totalZombies) * 1.8, 1.5, 5.2);
        }
      }
    }

    // Plants tick
    for (let r = 0; r < ROWS; r++) {
      const laneHasZombie = zombies.some((z) => z.r === r && z.hp > 0 && z.x < W);
      for (let c = 0; c < COLS; c++) {
        const pl = grid[r][c];
        if (!pl) continue;
        const px = OX + c * CW + CW / 2, py = OY + r * CH + CH / 2;
        if (pl.id === 'sun') {
          pl.actT -= dt;
          if (pl.actT <= 0) { pl.actT = 11; suns.push({ x: px + rand(-12, 12), y: py - 10, targetY: py + 12, life: 10 }); }
        } else if ((pl.id === 'pea' || pl.id === 'snow' || pl.id === 'rep') && laneHasZombie) {
          pl.actT -= dt;
          if (pl.actT <= 0) {
            pl.actT = 1.45;
            peas.push({ r, x: px + 18, y: py - 8, vx: 310, dmg: 22, snow: pl.id === 'snow' });
            if (pl.id === 'rep') peas.push({ r, x: px + 2, y: py - 8, vx: 310, dmg: 22, snow: false });
            sfx.play('shoot', 0.18, 90);
          }
        }
      }
    }

    // Peas move & hit
    for (let i = peas.length - 1; i >= 0; i--) {
      const p = peas[i]; p.x += p.vx * dt;
      let hit = p.x > W + 15;
      for (const z of zombies) {
        if (z.r === p.r && z.hp > 0 && Math.abs(p.x - z.x) < 22) {
          z.hp -= p.dmg;
          if (p.snow) z.slowT = 4.0;
          hit = true; sfx.play('hit', 0.2, 80); break;
        }
      }
      if (hit) peas.splice(i, 1);
    }

    // Lawn mowers
    for (const mw of mowers) {
      if (mw.active) {
        mw.x += 420 * dt;
        for (const z of zombies) if (z.r === mw.r && Math.abs(z.x - mw.x) < 30) z.hp = 0;
        if (mw.x > W + 40) { mw.active = false; mw.used = true; }
      }
    }

    // Zombies move & eat
    for (let i = zombies.length - 1; i >= 0; i--) {
      const z = zombies[i];
      if (z.hp <= 0) { zombies.splice(i, 1); sfx.play('boom', 0.2, 90); continue; }
      if (z.slowT > 0) z.slowT -= dt;
      const col = Math.floor((z.x - 16 - OX) / CW);
      const plant = col >= 0 && col < COLS ? grid[z.r][col] : null;
      if (plant) {
        z.eatCd -= dt;
        if (z.eatCd <= 0) {
          z.eatCd = 0.55; plant.hp -= 16; sfx.play('click', 0.16, 120);
          if (plant.hp <= 0) grid[z.r][col] = null;
        }
      } else {
        z.x -= z.spd * (z.slowT > 0 ? 0.5 : 1) * dt;
      }
      if (z.x < OX - 6) {
        const mw = mowers[z.r];
        if (!mw.used && !mw.active) { mw.active = true; sfx.play('super', 0.45); }
        else if (mw.used && z.x < 16) {
          state = 'over'; sfx.play('lose', 0.6);
          overlay.innerHTML = `<div class="ag-panel"><h2>僵尸吃掉了你的脑子!</h2><div class="ag-sub">第 ${stage} 关失守 · 点击重新保卫家园！</div><div class="ag-row"><button class="ag-btn primary" id="pvz-re">重玩本关</button><button class="ag-btn" id="pvz-home">返回主菜单</button></div></div>`;
          overlay.querySelector('#pvz-re').onclick = () => startStage(stage);
          overlay.querySelector('#pvz-home').onclick = showTitle;
          return;
        }
      }
    }

    if (spawned >= totalZombies && zombies.length === 0) {
      state = 'win'; sfx.play('win', 0.6);
      overlay.innerHTML = `<div class="ag-panel"><h2>🏆 第 ${stage} 关守卫胜利!</h2><div class="ag-sub">所有僵尸已被击退，是否挑战更高难度的第 ${stage + 1} 关？</div><div class="ag-row"><button class="ag-btn primary" id="pvz-nxt">进入第 ${stage + 1} 关</button><button class="ag-btn" id="pvz-home">返回菜单</button></div></div>`;
      overlay.querySelector('#pvz-nxt').onclick = () => startStage(stage + 1);
      overlay.querySelector('#pvz-home').onclick = showTitle;
    }
  }

  function draw() {
    ctx.fillStyle = '#143118'; ctx.fillRect(0, 0, W, H);
    // 5x9 checkerboard lawn
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#4d9b41' : '#3d8534';
        ctx.fillRect(OX + c * CW, OY + r * CH, CW, CH);
      }
    }
    // House driveway left
    ctx.fillStyle = '#57534e'; ctx.fillRect(0, OY, OX, ROWS * CH);

    // Mowers
    for (const mw of mowers) {
      if (mw.used) continue;
      const my = OY + mw.r * CH + CH / 2;
      ctx.fillStyle = '#dc2626'; ctx.fillRect(mw.x - 16, my - 12, 32, 22);
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(mw.x - 10, my + 12, 6, 0, Math.PI * 2); ctx.arc(mw.x + 10, my + 12, 6, 0, Math.PI * 2); ctx.fill();
    }

    // Plants
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const pl = grid[r][c];
        if (!pl) continue;
        const px = OX + c * CW + CW / 2, py = OY + r * CH + CH / 2;
        ctx.fillStyle = pl.col;
        if (pl.id === 'wall') { ctx.beginPath(); ctx.ellipse(px, py + 4, 22, 26, 0, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.beginPath(); ctx.arc(px, py - 4, 19, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#166534'; ctx.fillRect(px - 4, py + 12, 8, 16); }
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(px + 6, py - 8, 3, 0, Math.PI * 2); ctx.fill();
        if (pl.hp < pl.maxHp) {
          ctx.fillStyle = '#111'; ctx.fillRect(px - 18, py - 30, 36, 4);
          ctx.fillStyle = '#22c55e'; ctx.fillRect(px - 18, py - 30, 36 * clamp(pl.hp / pl.maxHp, 0, 1), 4);
        }
      }
    }

    // Zombies
    for (const z of zombies) {
      ctx.fillStyle = z.slowT > 0 ? '#7dd3fc' : '#4b5563';
      ctx.fillRect(z.x - 12, z.y - 24, 24, 44);
      ctx.fillStyle = '#84cc16'; ctx.beginPath(); ctx.arc(z.x, z.y - 30, 11, 0, Math.PI * 2); ctx.fill();
      if (z.kind !== 'norm') { ctx.fillStyle = z.col; ctx.fillRect(z.x - 10, z.y - 44, 20, 11); }
      ctx.fillStyle = '#111'; ctx.fillRect(z.x - 16, z.y - 52, 32, 4);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(z.x - 16, z.y - 52, 32 * clamp(z.hp / z.maxHp, 0, 1), 4);
    }

    for (const p of peas) { ctx.fillStyle = p.snow ? '#38bdf8' : '#86efac'; ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fill(); }
    for (const b of booms) { ctx.fillStyle = `rgba(239,68,68,${b.life * 2})`; ctx.beginPath(); ctx.arc(b.x, b.y, 115, 0, Math.PI * 2); ctx.fill(); }

    // Suns
    for (const s of suns) {
      ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(s.x, s.y, 17, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#713f12'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('+25', s.x, s.y + 4);
    }

    // Top Seed Bank
    ctx.fillStyle = '#4a321e'; ctx.fillRect(0, 0, W, 74);
    ctx.fillStyle = '#fef3c7'; ctx.fillRect(10, 8, 84, 58);
    ctx.fillStyle = '#b45309'; ctx.font = '900 18px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`☀ ${sun}`, 52, 44);

    CARDS.forEach((c, i) => {
      const cx = 104 + i * 94, ok = (sun >= c.cost && cardCds[i] <= 0) || endlessSun;
      ctx.fillStyle = selected === i && !shovel ? '#ca8a04' : ok ? '#d6c3a5' : '#57534e';
      ctx.fillRect(cx, 8, 86, 58);
      ctx.strokeStyle = selected === i && !shovel ? '#fef08a' : '#292524'; ctx.lineWidth = 2; ctx.strokeRect(cx, 8, 86, 58);
      ctx.fillStyle = c.col; ctx.beginPath(); ctx.arc(cx + 43, 27, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1c1917'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`${c.name} ${c.cost}`, cx + 43, 56);
      if (cardCds[i] > 0 && !endlessSun) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(cx, 8, 86, 58 * (cardCds[i] / c.cd));
      }
    });

    // Shovel button
    ctx.fillStyle = shovel ? '#dc2626' : '#374151'; ctx.fillRect(W - 104, 12, 92, 48);
    ctx.strokeStyle = '#e2e8f0'; ctx.strokeRect(W - 104, 12, 92, 48);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(shovel ? '铁铲 [开]' : '[X] 铁铲', W - 58, 40);

    if (bannerT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(0, H / 2 - 26, W, 52);
      ctx.fillStyle = '#fca5a5'; ctx.font = '900 22px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(banner, W / 2, H / 2 + 8);
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, stage, sun, zombies: zombies.length }), showTitle };
}

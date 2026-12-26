import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 550, H = 400, TOP_Y = 74;

export async function startGoldMiner({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', twoP = false, superPower = false;
  let level = 1, money = 0, goal = 650, timeLeft = 60, dynamite = 1, strength = false, diamondPolish = false;
  let miners = [], items = [], booms = [], floats = [];

  unlockBtn.onclick = () => {
    superPower = !superPower;
    unlockBtn.textContent = superPower ? '⚡ 永久大力水+9炸药' : '🔒 经典模式';
    if (superPower) { strength = true; dynamite = 9; }
  };

  function makeMiner(x, num) {
    return { num, x, y: TOP_Y, ang: Math.PI / 2, dir: 1, state: 'swing', len: 24, grab: null };
  }

  function startLevel(lvl) {
    level = lvl;
    goal = 650 + (lvl - 1) * 550 + (twoP ? 250 * lvl : 0);
    timeLeft = 58;
    miners = twoP ? [makeMiner(195, 1), makeMiner(355, 2)] : [makeMiner(W / 2, 1)];
    items = []; booms = []; floats = [];
    const specs = [
      { kind: 'bigGold', r: 22, val: 500, wt: 4.2, col: '#eab308', n: 2 + (lvl % 2) },
      { kind: 'medGold', r: 14, val: 250, wt: 2.3, col: '#facc15', n: 3 },
      { kind: 'smGold', r: 9, val: 100, wt: 1.2, col: '#fde047', n: 3 },
      { kind: 'diamond', r: 8, val: diamondPolish ? 900 : 600, wt: 1.0, col: '#38bdf8', n: 1 + Math.min(3, Math.floor(lvl / 2)) },
      { kind: 'bag', r: 13, val: 0, wt: 1.6, col: '#d97706', n: 2 },
      { kind: 'rock', r: 18, val: 25, wt: 4.5, col: '#78716c', n: 3 + Math.min(4, lvl) },
      { kind: 'tnt', r: 14, val: 5, wt: 1.0, col: '#dc2626', n: lvl >= 2 ? 1 : 0 },
    ];
    for (const sp of specs) {
      for (let i = 0; i < sp.n; i++) {
        for (let tries = 0; tries < 25; tries++) {
          const x = rand(36, W - 36), y = rand(145, H - 30);
          if (items.every((it) => dist(it.x, it.y, x, y) > it.r + sp.r + 12)) {
            items.push({ ...sp, x, y, alive: true }); break;
          }
        }
      }
    }
    overlay.innerHTML = ''; state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>GOLD MINER 2P · 黄金矿工双人版</h2>
        <div class="ag-sub">经典摆动抓钩挖金块钻石 · 炸药桶连锁爆破 · 过关商店买大力水</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="gm-1p">单人挖矿 1 PLAYER</button>
          <button class="ag-btn amber" id="gm-2p">双人合作 2 PLAYERS</button>
        </div>
        <div class="ag-hint">1P: S / 鼠标放钩 · W 炸药 | 2P: ↓ 放钩 · ↑ 炸药</div>
      </div>`;
    overlay.querySelector('#gm-1p').onclick = () => { twoP = false; money = 0; dynamite = superPower ? 9 : 1; strength = superPower; diamondPolish = false; startLevel(1); };
    overlay.querySelector('#gm-2p').onclick = () => { twoP = true; money = 0; dynamite = superPower ? 9 : 2; strength = superPower; diamondPolish = false; startLevel(1); };
  }

  function showShop() {
    state = 'shop';
    strength = superPower; diamondPolish = false;
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>第 ${level} 关达标! · 矿工道具店 ($${money})</h2>
        <div class="ag-grid" style="grid-template-columns:1fr 1fr;">
          <button class="ag-btn amber" id="gs-tnt">炸药 +1 ($150) [现有${dynamite}]</button>
          <button class="ag-btn amber" id="gs-str">大力药水 ($220) ${strength ? '[已购]' : ''}</button>
          <button class="ag-btn amber" id="gs-dia">钻石抛光水 ($260) ${diamondPolish ? '[已购]' : ''}</button>
          <button class="ag-btn primary" id="gs-go">进入第 ${level + 1} 关 ▶</button>
        </div>
      </div>`;
    overlay.querySelector('#gs-tnt').onclick = () => { if (money >= 150) { money -= 150; dynamite += 1; sfx.play('coin', 0.45); showShop(); } };
    overlay.querySelector('#gs-str').onclick = () => { if (!strength && money >= 220) { money -= 220; strength = true; sfx.play('coin', 0.45); showShop(); } };
    overlay.querySelector('#gs-dia').onclick = () => { if (!diamondPolish && money >= 260) { money -= 260; diamondPolish = true; sfx.play('coin', 0.45); showShop(); } };
    overlay.querySelector('#gs-go').onclick = () => startLevel(level + 1);
  }

  function fireMiner(idx) {
    const m = miners[idx];
    if (m && m.state === 'swing') { m.state = 'extend'; sfx.play('shoot', 0.35); }
  }
  function useDynamite(idx) {
    const m = miners[idx];
    if (m && m.state === 'retract' && m.grab && dynamite > 0) {
      if (!superPower) dynamite -= 1;
      booms.push({ x: m.grab.x, y: m.grab.y, r: 42, life: 0.35 });
      m.grab.alive = false; m.grab = null; sfx.play('boom', 0.55);
    }
  }

  canvas.addEventListener('click', () => { if (state === 'play') fireMiner(0); });
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (state !== 'play') return;
    if (e.code === 'KeyS' || (!twoP && (e.code === 'ArrowDown' || e.code === 'Space'))) fireMiner(0);
    if (e.code === 'KeyW' || (!twoP && e.code === 'ArrowUp')) useDynamite(0);
    if (twoP && e.code === 'ArrowDown') fireMiner(1);
    if (twoP && e.code === 'ArrowUp') useDynamite(1);
    if (e.code === 'Escape') showTitle();
  });

  function step(dt) {
    for (let i = booms.length - 1; i >= 0; i--) { booms[i].life -= dt; if (booms[i].life <= 0) booms.splice(i, 1); }
    for (let i = floats.length - 1; i >= 0; i--) { floats[i].life -= dt; floats[i].y -= 34 * dt; if (floats[i].life <= 0) floats.splice(i, 1); }
    if (state !== 'play') return;

    timeLeft -= dt;
    if (timeLeft <= 0 || items.every((it) => !it.alive || it.kind === 'rock')) {
      if (money >= goal) { sfx.play('win', 0.6); showShop(); }
      else {
        state = 'over'; sfx.play('lose', 0.55);
        overlay.innerHTML = `<div class="ag-panel"><h2>未能达成目标 · GAME OVER</h2><div class="ag-sub">第 ${level} 关获得 $${money} / 目标 $${goal}</div><div class="ag-row"><button class="ag-btn primary" id="gm-re">重新开挖</button><button class="ag-btn" id="gm-home">返回标题</button></div></div>`;
        overlay.querySelector('#gm-re').onclick = () => { money = 0; startLevel(1); };
        overlay.querySelector('#gm-home').onclick = showTitle;
      }
      return;
    }

    for (const m of miners) {
      if (m.state === 'swing') {
        m.ang += m.dir * 1.45 * dt;
        if (m.ang > Math.PI - 0.25) { m.ang = Math.PI - 0.25; m.dir = -1; }
        if (m.ang < 0.25) { m.ang = 0.25; m.dir = 1; }
      } else if (m.state === 'extend') {
        m.len += 310 * dt;
        const hx = m.x + Math.cos(m.ang) * m.len, hy = m.y + Math.sin(m.ang) * m.len;
        if (hx < 8 || hx > W - 8 || hy > H - 8) { m.state = 'retract'; continue; }
        for (const it of items) {
          if (!it.alive) continue;
          if (dist(hx, hy, it.x, it.y) < it.r + 7) {
            if (it.kind === 'tnt') {
              it.alive = false;
              booms.push({ x: it.x, y: it.y, r: 78, life: 0.4 }); sfx.play('boom', 0.6);
              for (const it2 of items) if (it2.alive && dist(it.x, it.y, it2.x, it2.y) < 78) it2.alive = false;
              m.state = 'retract'; break;
            }
            m.grab = it; m.state = 'retract'; sfx.play('hit', 0.4); break;
          }
        }
      } else if (m.state === 'retract') {
        const pullSpd = m.grab ? (strength ? 245 : 295 / m.grab.wt) : 340;
        m.len -= pullSpd * dt;
        if (m.grab) {
          m.grab.x = m.x + Math.cos(m.ang) * (m.len + m.grab.r * 0.5);
          m.grab.y = m.y + Math.sin(m.ang) * (m.len + m.grab.r * 0.5);
        }
        if (m.len <= 24) {
          m.len = 24; m.state = 'swing';
          if (m.grab) {
            let val = m.grab.val;
            if (m.grab.kind === 'bag') val = Math.floor(rand(150, 650));
            money += val; m.grab.alive = false; m.grab = null;
            floats.push({ x: m.x, y: TOP_Y - 6, txt: `+$${val}`, col: '#fef08a', life: 0.9 });
            sfx.play('coin', 0.5);
          }
        }
      }
    }
  }

  function draw() {
    ctx.fillStyle = '#3d2c14'; ctx.fillRect(0, 0, W, TOP_Y);
    const soil = ctx.createLinearGradient(0, TOP_Y, 0, H);
    soil.addColorStop(0, '#593d1c'); soil.addColorStop(1, '#26180a');
    ctx.fillStyle = soil; ctx.fillRect(0, TOP_Y, W, H - TOP_Y);
    ctx.fillStyle = '#eab308'; ctx.fillRect(0, TOP_Y - 2, W, 3);

    // Underground items
    for (const it of items) {
      if (!it.alive) continue;
      ctx.fillStyle = it.col;
      if (it.kind === 'diamond') {
        ctx.beginPath(); ctx.moveTo(it.x, it.y - 9); ctx.lineTo(it.x + 9, it.y); ctx.lineTo(it.x, it.y + 9); ctx.lineTo(it.x - 9, it.y); ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2; ctx.stroke();
      if (it.kind === 'bag') { ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('?', it.x, it.y + 5); }
      if (it.kind === 'tnt') { ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('TNT', it.x, it.y + 4); }
    }

    // Miners & Hooks
    for (const m of miners) {
      ctx.fillStyle = m.num === 1 ? '#2563eb' : '#dc2626';
      ctx.fillRect(m.x - 14, TOP_Y - 26, 28, 22);
      ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(m.x, TOP_Y - 34, 9, 0, Math.PI * 2); ctx.fill();
      const hx = m.x + Math.cos(m.ang) * m.len, hy = m.y + Math.sin(m.ang) * m.len;
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(hx, hy, 7, m.ang - 1.1, m.ang + 1.1); ctx.stroke();
    }

    for (const b of booms) { ctx.fillStyle = `rgba(249,115,22,${b.life * 2})`; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }
    for (const f of floats) { ctx.fillStyle = f.col; ctx.font = '900 15px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(f.txt, f.x, f.y); }

    // Top HUD
    ctx.fillStyle = '#fef08a'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`💰 $${money} / 目标 $${goal}`, 12, 24);
    ctx.fillStyle = '#fca5a5'; ctx.fillText(`💣 炸药:${dynamite} ${strength ? '💪大力' : ''}`, 12, 48);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f8fafc';
    ctx.fillText(`第 ${level} 关   ⏰ ${Math.max(0, Math.ceil(timeLeft))}s`, W - 12, 24);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, level, money, goal }), showTitle };
}

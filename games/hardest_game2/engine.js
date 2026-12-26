import { SoundBank, clamp, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 700, H = 500, CS = 40;

const LEVELS = [
  {
    name: 'LEVEL 1 · 交叉穿梭阵',
    start: { x: 80, y: 260, w: 80, h: 160 },
    goal: { x: 540, y: 260, w: 80, h: 160 },
    play: [{ x: 160, y: 180, w: 380, h: 160 }],
    coins: [{ x: 350, y: 260 }],
    keys: [], gate: null,
    dots: [
      { kind: 'lin', x1: 200, y1: 200, x2: 500, y2: 200, spd: 2.1, ph: 0 },
      { kind: 'lin', x1: 500, y1: 240, x2: 200, y2: 240, spd: 2.1, ph: 0 },
      { kind: 'lin', x1: 200, y1: 280, x2: 500, y2: 280, spd: 2.1, ph: 0 },
      { kind: 'lin', x1: 500, y1: 320, x2: 200, y2: 320, spd: 2.1, ph: 0 },
    ],
  },
  {
    name: 'LEVEL 2 · 绿钥匙锁门',
    start: { x: 70, y: 260, w: 80, h: 160 },
    goal: { x: 560, y: 260, w: 80, h: 160 },
    play: [{ x: 150, y: 140, w: 410, h: 240 }],
    coins: [{ x: 260, y: 185 }, { x: 440, y: 335 }],
    keys: [{ x: 355, y: 170 }],
    gate: { x: 520, y: 180, w: 40, h: 160 },
    dots: [
      { kind: 'lin', x1: 210, y1: 160, x2: 210, y2: 360, spd: 2.4, ph: 0 },
      { kind: 'lin', x1: 280, y1: 360, x2: 280, y2: 160, spd: 2.4, ph: 0 },
      { kind: 'lin', x1: 355, y1: 160, x2: 355, y2: 360, spd: 2.4, ph: 0 },
      { kind: 'lin', x1: 430, y1: 360, x2: 430, y2: 160, spd: 2.4, ph: 0 },
      { kind: 'lin', x1: 495, y1: 160, x2: 495, y2: 360, spd: 2.4, ph: 0 },
    ],
  },
  {
    name: 'LEVEL 3 · 死亡风车阵',
    start: { x: 70, y: 260, w: 80, h: 120 },
    goal: { x: 550, y: 260, w: 80, h: 120 },
    play: [{ x: 150, y: 120, w: 400, h: 280 }],
    coins: [{ x: 350, y: 155 }, { x: 350, y: 365 }, { x: 240, y: 260 }, { x: 460, y: 260 }],
    keys: [], gate: null,
    dots: [
      ...[0, 1, 2, 3].flatMap((arm) => [44, 82, 120].map((rad) => ({ kind: 'orb', cx: 350, cy: 260, rad, spd: 1.75, ph: arm * Math.PI / 2 }))),
    ],
  },
  {
    name: 'LEVEL 4 · 双旋涡密室',
    start: { x: 60, y: 260, w: 80, h: 120 },
    goal: { x: 560, y: 260, w: 80, h: 120 },
    play: [{ x: 140, y: 130, w: 420, h: 260 }],
    coins: [{ x: 255, y: 260 }, { x: 445, y: 260 }],
    keys: [{ x: 350, y: 160 }],
    gate: { x: 520, y: 200, w: 40, h: 120 },
    dots: [
      ...[0, 1, 2, 3].flatMap((a) => [48, 86].map((r) => ({ kind: 'orb', cx: 255, cy: 260, rad: r, spd: 2.1, ph: a * Math.PI / 2 }))),
      ...[0, 1, 2, 3].flatMap((a) => [48, 86].map((r) => ({ kind: 'orb', cx: 445, cy: 260, rad: r, spd: -2.1, ph: a * Math.PI / 2 }))),
    ],
  },
  {
    name: 'LEVEL 5 · 极限走廊终战',
    start: { x: 60, y: 260, w: 80, h: 140 },
    goal: { x: 560, y: 260, w: 80, h: 140 },
    play: [{ x: 140, y: 140, w: 420, h: 240 }],
    coins: [{ x: 230, y: 180 }, { x: 350, y: 260 }, { x: 470, y: 340 }],
    keys: [{ x: 350, y: 355 }],
    gate: { x: 520, y: 190, w: 40, h: 140 },
    dots: [
      { kind: 'lin', x1: 185, y1: 165, x2: 185, y2: 355, spd: 3.0, ph: 0 },
      { kind: 'lin', x1: 245, y1: 355, x2: 245, y2: 165, spd: 3.0, ph: 0 },
      { kind: 'lin', x1: 305, y1: 165, x2: 305, y2: 355, spd: 3.0, ph: 0 },
      { kind: 'lin', x1: 395, y1: 355, x2: 395, y2: 165, spd: 3.0, ph: 0 },
      { kind: 'lin', x1: 455, y1: 165, x2: 455, y2: 355, spd: 3.0, ph: 0 },
      { kind: 'lin', x1: 165, y1: 260, x2: 505, y2: 260, spd: 2.2, ph: 0.5 },
    ],
  },
];

export async function startHardestGame2({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', lvlIdx = 0, deaths = 0, ghostMode = false, tNow = 0;
  let sq = { x: 100, y: 260, s: 20 }, coins = [], keysItem = [], gateOpen = false;
  const keys = {};

  unlockBtn.onclick = () => {
    ghostMode = !ghostMode;
    unlockBtn.textContent = ghostMode ? '👻 穿球幽灵模式' : '🔒 经典模式';
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function loadLevel(idx) {
    lvlIdx = idx;
    const lv = LEVELS[idx];
    sq = { x: lv.start.x + lv.start.w / 2, y: lv.start.y, s: 20 };
    coins = lv.coins.map((c) => ({ ...c, got: false }));
    keysItem = lv.keys.map((k) => ({ ...k, got: false }));
    gateOpen = lv.keys.length === 0;
    overlay.innerHTML = ''; state = 'play';
    sfx.play('click', 0.35);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>THE WORLD'S HARDEST GAME 2</h2>
        <div class="ag-sub">史上最难游戏 v2.0 · 零延迟精密微操 · 绿钥匙锁门 · 5 大魔鬼关卡</div>
        <div class="ag-row"><button class="ag-btn primary" id="whg-go">BEGIN · 开始挑战</button></div>
        <div class="ag-hint">WASD / 方向键移动红方块 · 收集全部金币与绿钥匙后进入右侧绿区通关！</div>
      </div>`;
    overlay.querySelector('#whg-go').onclick = () => { deaths = 0; loadLevel(0); };
  }

  function insideAllowed(x, y) {
    const lv = LEVELS[lvlIdx], hs = sq.s / 2;
    const rects = [
      { x: lv.start.x, y: lv.start.y - lv.start.h / 2, w: lv.start.w, h: lv.start.h },
      { x: lv.goal.x, y: lv.goal.y - lv.goal.h / 2, w: lv.goal.w, h: lv.goal.h },
      ...lv.play,
    ];
    if (lv.gate && !gateOpen) {
      if (x + hs > lv.gate.x && x - hs < lv.gate.x + lv.gate.w && y + hs > lv.gate.y && y - hs < lv.gate.y + lv.gate.h) return false;
    }
    const pts = [[x - hs, y - hs], [x + hs, y - hs], [x - hs, y + hs], [x + hs, y + hs]];
    return pts.every(([px, py]) => rects.some((r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h));
  }

  function getDotPos(d) {
    if (d.kind === 'lin') {
      const f = (Math.sin(tNow * d.spd + d.ph * Math.PI * 2) + 1) / 2;
      return { x: d.x1 + (d.x2 - d.x1) * f, y: d.y1 + (d.y2 - d.y1) * f };
    }
    const a = tNow * d.spd + d.ph;
    return { x: d.cx + Math.cos(a) * d.rad, y: d.cy + Math.sin(a) * d.rad };
  }

  function step(dt) {
    tNow += dt;
    if (state !== 'play') return;
    const lv = LEVELS[lvlIdx];
    const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    const spd = 165;
    if (mx !== 0) { const nx = sq.x + mx * spd * dt; if (insideAllowed(nx, sq.y)) sq.x = nx; }
    if (my !== 0) { const ny = sq.y + my * spd * dt; if (insideAllowed(sq.x, ny)) sq.y = ny; }

    for (const c of coins) if (!c.got && dist(sq.x, sq.y, c.x, c.y) < 16) { c.got = true; sfx.play('coin', 0.45); }
    for (const k of keysItem) {
      if (!k.got && dist(sq.x, sq.y, k.x, k.y) < 18) {
        k.got = true; sfx.play('win', 0.45);
        if (keysItem.every((kk) => kk.got)) gateOpen = true;
      }
    }

    if (!ghostMode) {
      for (const d of lv.dots) {
        const p = getDotPos(d);
        if (dist(sq.x, sq.y, p.x, p.y) < 15.5) {
          deaths += 1; sfx.play('hit', 0.5);
          loadLevel(lvlIdx);
          return;
        }
      }
    }

    // Check Goal zone
    if (coins.every((c) => c.got) && sq.x > lv.goal.x + 8 && Math.abs(sq.y - lv.goal.y) < lv.goal.h / 2) {
      sfx.play('win', 0.6);
      if (lvlIdx < LEVELS.length - 1) {
        loadLevel(lvlIdx + 1);
      } else {
        state = 'win';
        overlay.innerHTML = `<div class="ag-panel"><h2>🏆 通关世界上最难的游戏 2!</h2><div class="ag-sub">全部 ${LEVELS.length} 关征服完成 · 总死亡次数仅 <b>${deaths}</b> 次!</div><div class="ag-row"><button class="ag-btn primary" id="whg-again">挑战零死速通</button></div></div>`;
        overlay.querySelector('#whg-again').onclick = () => { deaths = 0; loadLevel(0); };
      }
    }
  }

  function draw() {
    const lv = LEVELS[lvlIdx];
    ctx.fillStyle = '#93c5fd'; ctx.fillRect(0, 0, W, H);

    // Checkerboard play area
    for (const r of lv.play) {
      for (let y = r.y; y < r.y + r.h; y += 20) {
        for (let x = r.x; x < r.x + r.w; x += 20) {
          ctx.fillStyle = ((x / 20 + y / 20) % 2 === 0) ? '#f8fafc' : '#e2e8f0';
          ctx.fillRect(x, y, 20, 20);
        }
      }
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.strokeRect(r.x, r.y, r.w, r.h);
    }

    // Start & Goal safe zones
    ctx.fillStyle = '#86efac';
    ctx.fillRect(lv.start.x, lv.start.y - lv.start.h / 2, lv.start.w, lv.start.h);
    ctx.fillRect(lv.goal.x, lv.goal.y - lv.goal.h / 2, lv.goal.w, lv.goal.h);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3;
    ctx.strokeRect(lv.start.x, lv.start.y - lv.start.h / 2, lv.start.w, lv.start.h);
    ctx.strokeRect(lv.goal.x, lv.goal.y - lv.goal.h / 2, lv.goal.w, lv.goal.h);

    // Green key gate (v2.0 signature!)
    if (lv.gate && !gateOpen) {
      ctx.fillStyle = '#16a34a'; ctx.fillRect(lv.gate.x, lv.gate.y, lv.gate.w, lv.gate.h);
      ctx.strokeStyle = '#052e16'; ctx.lineWidth = 3; ctx.strokeRect(lv.gate.x, lv.gate.y, lv.gate.w, lv.gate.h);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('LOCK', lv.gate.x + lv.gate.w / 2, lv.gate.y + lv.gate.h / 2 + 4);
    }

    // Coins & Green Keys
    for (const c of coins) {
      if (c.got) continue;
      ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(c.x, c.y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#713f12'; ctx.lineWidth = 2; ctx.stroke();
    }
    for (const k of keysItem) {
      if (k.got) continue;
      ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.arc(k.x, k.y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#052e16'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('K', k.x, k.y + 4);
    }

    // Blue patrolling dots
    for (const d of lv.dots) {
      const p = getDotPos(d);
      ctx.fillStyle = '#2563eb'; ctx.beginPath(); ctx.arc(p.x, p.y, 8.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2.5; ctx.stroke();
    }

    // Red Player Square
    ctx.fillStyle = '#dc2626'; ctx.fillRect(sq.x - sq.s / 2, sq.y - sq.s / 2, sq.s, sq.s);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2.5; ctx.strokeRect(sq.x - sq.s / 2, sq.y - sq.s / 2, sq.s, sq.s);

    // Classic black header bar
    ctx.fillStyle = '#09090b'; ctx.fillRect(0, 0, W, 38);
    ctx.fillStyle = '#fff'; ctx.font = '900 14px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(lv.name, 14, 24);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fca5a5';
    ctx.fillText(`DEATHS: ${deaths}   (${lvlIdx + 1}/${LEVELS.length})`, W - 14, 24);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, lvlIdx, deaths }), showTitle };
}

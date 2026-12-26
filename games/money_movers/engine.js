import { SoundBank, clamp, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 700, H = 525;

const LEVELS = [
  {
    name: '监狱 01 · 压力闸门',
    p1: { x: 65, y: 455 }, p2: { x: 118, y: 455 },
    exit: { x: 615, y: 405, w: 50, h: 66 },
    walls: [
      { x: 0, y: 470, w: 700, h: 55 }, { x: 0, y: 0, w: 20, h: 525 }, { x: 680, y: 0, w: 20, h: 525 }, { x: 0, y: 0, w: 700, h: 36 },
      { x: 180, y: 365, w: 180, h: 18 }, { x: 420, y: 295, w: 160, h: 18 },
    ],
    buttons: [{ x: 255, y: 357, w: 34, h: 8, id: 'g1' }],
    gates: [{ id: 'g1', x: 545, y: 370, w: 16, h: 100 }],
    boxes: [{ x: 310, y: 440 }],
    bags: [{ x: 245, y: 342 }, { x: 495, y: 272 }, { x: 450, y: 448 }],
    guards: [],
  },
  {
    name: '监狱 02 · 狱警巡逻区',
    p1: { x: 65, y: 455 }, p2: { x: 120, y: 455 },
    exit: { x: 615, y: 184, w: 50, h: 66 },
    walls: [
      { x: 0, y: 470, w: 700, h: 55 }, { x: 0, y: 0, w: 20, h: 525 }, { x: 680, y: 0, w: 20, h: 525 }, { x: 0, y: 0, w: 700, h: 36 },
      { x: 160, y: 360, w: 260, h: 18 }, { x: 460, y: 250, w: 220, h: 18 }, { x: 190, y: 250, w: 160, h: 18 },
    ],
    buttons: [{ x: 250, y: 242, w: 34, h: 8, id: 'g1' }],
    gates: [{ id: 'g1', x: 555, y: 150, w: 16, h: 100 }],
    boxes: [{ x: 210, y: 440 }, { x: 220, y: 332 }],
    bags: [{ x: 340, y: 448 }, { x: 310, y: 338 }, { x: 520, y: 226 }],
    guards: [{ x: 480, y: 455, minX: 330, maxX: 640, vx: 72 }],
  },
  {
    name: '监狱 03 · 激光金库大逃亡',
    p1: { x: 65, y: 455 }, p2: { x: 118, y: 455 },
    exit: { x: 615, y: 405, w: 50, h: 66 },
    walls: [
      { x: 0, y: 470, w: 700, h: 55 }, { x: 0, y: 0, w: 20, h: 525 }, { x: 680, y: 0, w: 20, h: 525 }, { x: 0, y: 0, w: 700, h: 36 },
      { x: 120, y: 370, w: 180, h: 18 }, { x: 370, y: 300, w: 210, h: 18 }, { x: 150, y: 210, w: 200, h: 18 },
    ],
    buttons: [{ x: 230, y: 202, w: 34, h: 8, id: 'g1' }, { x: 470, y: 292, w: 34, h: 8, id: 'g2' }],
    gates: [{ id: 'g1', x: 510, y: 370, w: 16, h: 100 }, { id: 'g2', x: 555, y: 370, w: 16, h: 100 }],
    boxes: [{ x: 260, y: 440 }, { x: 410, y: 272 }],
    bags: [{ x: 185, y: 186 }, { x: 525, y: 276 }, { x: 390, y: 448 }],
    guards: [{ x: 390, y: 455, minX: 280, maxX: 495, vx: 82 }],
  },
];

export async function startMoneyMovers({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', lvlIdx = 0, totalBags = 0, ghostGuard = false;
  let p1 = null, p2 = null, boxes = [], bags = [], guards = [], gateStates = {};
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    ghostGuard = !ghostGuard;
    unlockBtn.textContent = ghostGuard ? '⚡ 狱警无视模式' : '🔒 经典模式';
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'KeyR' && state === 'play') loadLevel(lvlIdx);
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function loadLevel(idx) {
    lvlIdx = idx;
    const lv = LEVELS[idx];
    p1 = { x: lv.p1.x, y: lv.p1.y, vx: 0, vy: 0, w: 20, h: 30, onGround: false, facing: 1, spd: 215, jmp: -495, col: '#f97316' };
    p2 = { x: lv.p2.x, y: lv.p2.y, vx: 0, vy: 0, w: 30, h: 44, onGround: false, facing: 1, spd: 162, jmp: -415, col: '#ea580c', holding: null };
    boxes = lv.boxes.map((b) => ({ x: b.x, y: b.y, vx: 0, vy: 0, w: 24, h: 24, held: false }));
    bags = lv.bags.map((b) => ({ ...b, got: false }));
    guards = lv.guards.map((g) => ({ ...g, stunT: 0 }));
    gateStates = {};
    overlay.innerHTML = ''; state = 'play';
    sfx.play('click', 0.35);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>MONEY MOVERS · 老爸儿子齐越狱</h2>
        <div class="ag-sub">双人同屏合作越狱解谜 · 敏捷小弟 + 力量大哥搬箱砸警踩开关</div>
        <div class="ag-row"><button class="ag-btn primary" id="mm-go">PLAY GAME · 开始越狱</button></div>
        <div class="ag-hint">小弟(矮): WASD 高跳 | 大哥(壮): 方向键移动 + ↓/Space 搬起/投掷木箱 · [R] 重置</div>
      </div>`;
    overlay.querySelector('#mm-go').onclick = () => { totalBags = 0; loadLevel(0); };
  }

  function rectOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function getSolids() {
    const lv = LEVELS[lvlIdx];
    const list = [...lv.walls];
    for (const g of lv.gates) if (!gateStates[g.id]) list.push(g);
    return list;
  }

  function moveBody(body, solids, dt) {
    body.x += body.vx * dt;
    for (const s of solids) {
      if (rectOverlap({ x: body.x - body.w / 2, y: body.y - body.h, w: body.w, h: body.h }, s)) {
        if (body.vx > 0) body.x = s.x - body.w / 2;
        else if (body.vx < 0) body.x = s.x + s.w + body.w / 2;
        body.vx = 0;
      }
    }
    body.vy += 1160 * dt;
    body.y += body.vy * dt;
    body.onGround = false;
    for (const s of solids) {
      if (rectOverlap({ x: body.x - body.w / 2, y: body.y - body.h, w: body.w, h: body.h }, s)) {
        if (body.vy > 0) { body.y = s.y; body.vy = 0; body.onGround = true; }
        else if (body.vy < 0) { body.y = s.y + s.h + body.h; body.vy = 0; }
      }
    }
  }

  function step(dt) {
    if (state !== 'play') { for (const k in justPressed) delete justPressed[k]; return; }
    const lv = LEVELS[lvlIdx];

    // Update button -> gate states
    const pressed = {};
    for (const btn of lv.buttons) {
      const boxOn = boxes.some((b) => !b.held && Math.abs(b.x - (btn.x + btn.w / 2)) < 26 && Math.abs(b.y - (btn.y + btn.h)) < 14);
      const pOn = [p1, p2].some((p) => Math.abs(p.x - (btn.x + btn.w / 2)) < 24 && Math.abs(p.y - (btn.y + btn.h)) < 14);
      if (boxOn || pOn) pressed[btn.id] = true;
    }
    gateStates = pressed;
    const solids = getSolids();

    // P1 Little Brother (WASD)
    const m1 = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    if (m1 !== 0) p1.facing = m1;
    p1.vx = m1 * p1.spd;
    if (justPressed.KeyW && p1.onGround) { p1.vy = p1.jmp; sfx.play('jump', 0.3); }
    // Can stand on P2's shoulders!
    const solidsP1 = [...solids, { x: p2.x - 16, y: p2.y - p2.h, w: 32, h: 10 }];
    moveBody(p1, solidsP1, dt);

    // P2 Big Brother (Arrows + Down/Space throw)
    const m2 = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
    if (m2 !== 0) p2.facing = m2;
    p2.vx = m2 * p2.spd;
    if (justPressed.ArrowUp && p2.onGround) { p2.vy = p2.jmp; sfx.play('jump', 0.3); }

    if (justPressed.ArrowDown || justPressed.Space) {
      if (p2.holding) {
        const b = p2.holding;
        b.held = false; b.vx = p2.facing * 310; b.vy = -210;
        p2.holding = null; sfx.play('shoot', 0.35);
      } else {
        const near = boxes.find((b) => !b.held && dist(b.x, b.y - 12, p2.x, p2.y - 20) < 42);
        if (near) { near.held = true; p2.holding = near; sfx.play('click', 0.35); }
      }
    }
    for (const k in justPressed) delete justPressed[k];
    moveBody(p2, solids, dt);

    // Boxes physics
    for (const b of boxes) {
      if (b.held) { b.x = p2.x; b.y = p2.y - p2.h - 2; b.vx = 0; b.vy = 0; }
      else {
        moveBody(b, solids, dt);
        if (b.onGround) b.vx *= Math.pow(0.005, dt);
      }
    }

    // Collect money bags
    for (const bg of bags) {
      if (!bg.got && [p1, p2].some((p) => dist(p.x, p.y - p.h / 2, bg.x, bg.y) < 26)) {
        bg.got = true; totalBags += 1; sfx.play('coin', 0.45);
      }
    }

    // Guards patrol & stun by thrown box
    for (const g of guards) {
      if (g.stunT > 0) { g.stunT -= dt; continue; }
      g.x += g.vx * dt;
      if (g.x < g.minX || g.x > g.maxX) g.vx *= -1;
      for (const b of boxes) {
        if (!b.held && Math.abs(b.vx) > 60 && dist(b.x, b.y - 12, g.x, g.y - 22) < 28) {
          g.stunT = 5.5; b.vx = 0; sfx.play('boom', 0.45);
        }
      }
      if (!ghostGuard && [p1, p2].some((p) => Math.abs(p.x - g.x) < 22 && Math.abs(p.y - g.y) < 34)) {
        sfx.play('lose', 0.5); loadLevel(lvlIdx); return;
      }
    }

    // Both brothers reach EXIT!
    const ex = lv.exit;
    const atExit = (p) => p.x > ex.x && p.x < ex.x + ex.w && p.y >= ex.y && p.y <= ex.y + ex.h + 12;
    if (atExit(p1) && atExit(p2)) {
      sfx.play('win', 0.6);
      const gotHere = bags.filter((b) => b.got).length;
      if (lvlIdx < LEVELS.length - 1) {
        state = 'clear';
        overlay.innerHTML = `<div class="ag-panel"><h2>${lv.name} 越狱成功!</h2><div class="ag-sub">本关钞票袋：${gotHere}/3</div><div class="ag-row"><button class="ag-btn primary" id="mm-nxt">潜入下一区</button></div></div>`;
        overlay.querySelector('#mm-nxt').onclick = () => loadLevel(lvlIdx + 1);
      } else {
        state = 'win';
        overlay.innerHTML = `<div class="ag-panel"><h2>🏆 兄弟齐心 · 越狱大成功!</h2><div class="ag-sub">全部 3 大监区成功逃脱 · 累计收集钞票袋 ${totalBags}/9</div><div class="ag-row"><button class="ag-btn primary" id="mm-again">再玩一次</button></div></div>`;
        overlay.querySelector('#mm-again').onclick = () => { totalBags = 0; loadLevel(0); };
      }
    }
  }

  function draw() {
    const lv = LEVELS[lvlIdx];
    ctx.fillStyle = '#1d293b'; ctx.fillRect(0, 0, W, H);
    // Brick pattern lines
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    for (let y = 36; y < H; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // Exit Door
    const ex = lv.exit;
    ctx.fillStyle = '#b91c1c'; ctx.fillRect(ex.x, ex.y, ex.w, ex.h);
    ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2; ctx.strokeRect(ex.x, ex.y, ex.w, ex.h);
    ctx.fillStyle = '#fde047'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('EXIT', ex.x + ex.w / 2, ex.y - 6);

    // Walls
    for (const w of lv.walls) {
      ctx.fillStyle = '#475569'; ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = '#64748b'; ctx.strokeRect(w.x, w.y, w.w, w.h);
    }

    // Buttons & Gates
    for (const btn of lv.buttons) {
      ctx.fillStyle = gateStates[btn.id] ? '#22c55e' : '#ef4444';
      ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
    }
    for (const g of lv.gates) {
      if (gateStates[g.id]) { ctx.strokeStyle = 'rgba(34,197,94,0.35)'; ctx.strokeRect(g.x, g.y, g.w, g.h); continue; }
      ctx.fillStyle = '#ef4444'; ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.fillStyle = '#fef08a'; ctx.fillRect(g.x + 5, g.y, 6, g.h);
    }

    // Money bags
    for (const bg of bags) {
      if (bg.got) continue;
      ctx.fillStyle = '#16a34a'; ctx.beginPath(); ctx.arc(bg.x, bg.y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('$', bg.x, bg.y + 4);
    }

    // Boxes
    for (const b of boxes) {
      ctx.fillStyle = '#a16207'; ctx.fillRect(b.x - b.w / 2, b.y - b.h, b.w, b.h);
      ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2; ctx.strokeRect(b.x - b.w / 2, b.y - b.h, b.w, b.h);
    }

    // Guards
    for (const g of guards) {
      ctx.fillStyle = g.stunT > 0 ? '#64748b' : '#2563eb';
      ctx.fillRect(g.x - 11, g.y - 36, 22, 34);
      ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(g.x, g.y - 42, 7, 0, Math.PI * 2); ctx.fill();
      if (g.stunT > 0) { ctx.fillStyle = '#fde047'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('晕!', g.x, g.y - 54); }
    }

    // Brothers
    for (const [p, tag] of [[p1, '小弟'], [p2, '大哥']]) {
      if (!p) continue;
      ctx.fillStyle = p.col; ctx.fillRect(p.x - p.w / 2, p.y - p.h + 10, p.w, p.h - 10);
      ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(p.x, p.y - p.h + 6, p.w * 0.34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(tag, p.x, p.y - p.h - 4);
    }

    // Top HUD
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, W, 34);
    ctx.fillStyle = '#fdba74'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${lv.name}   钞票袋 ${bags.filter((b) => b.got).length}/3`, 12, 22);
    ctx.textAlign = 'right'; ctx.fillStyle = '#94a3b8'; ctx.fillText('小弟:WASD | 大哥:方向键+↓搬箱 | [R]重置', W - 12, 22);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, lvlIdx, bags: bags.filter((b) => b.got).length }), showTitle };
}

import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 600, H = 400, T = 32;

const LEVELS = [
  {
    name: 'WORLD 1-1 · 蘑菇王国草原', sky: '#5c94fc', ground: '#c84c0c', brick: '#b84a18', len: 86,
    gaps: [[28, 30], [54, 56]],
    qblocks: [[10, 7, 'coin'], [15, 7, 'mush'], [17, 7, 'coin'], [16, 3, 'coin'], [37, 7, 'flower'], [50, 7, 'coin'], [64, 7, 'coin']],
    bricks: [[14, 7], [16, 7], [18, 7], [36, 7], [38, 7], [49, 7], [51, 7], [63, 7], [65, 7]],
    pipes: [[21, 2], [32, 3], [44, 3], [59, 2]],
    enemies: [[13, 'goomba'], [24, 'goomba'], [35, 'koopa'], [41, 'goomba'], [48, 'goomba'], [58, 'koopa'], [68, 'goomba'], [71, 'goomba']],
    flagX: 80,
  },
  {
    name: 'WORLD 1-2 · 地下砖石通道', sky: '#0b0e1c', ground: '#1d4ed8', brick: '#2563eb', len: 88,
    gaps: [[22, 24], [45, 48], [66, 68]],
    qblocks: [[8, 7, 'mush'], [14, 7, 'coin'], [30, 6, 'flower'], [40, 7, 'coin'], [55, 6, 'coin'], [72, 7, 'coin']],
    bricks: [[12, 7], [13, 7], [15, 7], [28, 6], [29, 6], [31, 6], [53, 6], [54, 6], [56, 6]],
    pipes: [[18, 2], [35, 3], [59, 3]],
    enemies: [[11, 'goomba'], [20, 'koopa'], [31, 'goomba'], [38, 'koopa'], [52, 'goomba'], [62, 'koopa'], [74, 'goomba']],
    flagX: 82,
  },
  {
    name: 'WORLD 1-3 · 城堡高空吊桥', sky: '#241422', ground: '#6b7280', brick: '#4b5563', len: 90,
    gaps: [[18, 21], [34, 37], [52, 55], [68, 70]],
    qblocks: [[9, 7, 'flower'], [26, 6, 'coin'], [43, 6, 'mush'], [60, 6, 'coin']],
    bricks: [[24, 6], [25, 6], [27, 6], [41, 6], [42, 6], [44, 6], [58, 6], [59, 6], [61, 6]],
    pipes: [[14, 2], [30, 2], [48, 3]],
    enemies: [[12, 'koopa'], [25, 'goomba'], [39, 'koopa'], [46, 'goomba'], [59, 'koopa'], [64, 'goomba'], [74, 'koopa']],
    flagX: 83,
  },
];

export async function startMarioClassic({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  wireLauncherChrome();
  const sfx = new SoundBank('assets/audio');
  audioBtn.onclick = () => {
    sfx.muted = !sfx.muted;
    audioBtn.textContent = sfx.muted ? '🔇 静音' : '🔊 音效开';
  };

  let state = 'title', lvlIdx = 0, score = 0, coins = 0, lives = 3, fireCheat = false;
  let camX = 0, timeLeft = 300, mario = null, solids = [], enemies = [], items = [], fireballs = [], pops = [];
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    fireCheat = !fireCheat;
    unlockBtn.textContent = fireCheat ? '🔥 永久火焰马里奥' : '🔒 经典模式';
    if (mario && fireCheat) { mario.power = 2; lives = Math.max(lives, 9); }
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function buildLevel(idx) {
    lvlIdx = idx; camX = 0; timeLeft = 300;
    const lv = LEVELS[idx];
    solids = []; enemies = []; items = []; fireballs = []; pops = [];
    const inGap = (tx) => lv.gaps.some(([a, b]) => tx >= a && tx <= b);
    for (let tx = 0; tx < lv.len; tx++) {
      if (!inGap(tx)) {
        solids.push({ x: tx * T, y: 11 * T, w: T, h: T * 2, kind: 'ground' });
      }
    }
    for (const [tx, ty, reward] of lv.qblocks) solids.push({ x: tx * T, y: ty * T, w: T, h: T, kind: 'q', reward, hit: false });
    for (const [tx, ty] of lv.bricks) solids.push({ x: tx * T, y: ty * T, w: T, h: T, kind: 'brick', broken: false });
    for (const [tx, hTiles] of lv.pipes) solids.push({ x: tx * T, y: (11 - hTiles) * T, w: T * 2, h: hTiles * T, kind: 'pipe' });
    // Staircase before flag
    for (let s = 0; s < 5; s++) {
      solids.push({ x: (lv.flagX - 8 + s) * T, y: (10 - s) * T, w: T, h: (s + 1) * T, kind: 'stair' });
    }
    for (const [tx, kind] of lv.enemies) {
      enemies.push({ kind, x: tx * T, y: 10 * T, vx: -58, vy: 0, alive: true, shell: false });
    }
    mario = { x: 64, y: 9 * T, vx: 0, vy: 0, facing: 1, onGround: false, power: fireCheat ? 2 : 0, invuln: 0, fireCd: 0 };
    overlay.innerHTML = '';
    state = 'play';
    sfx.play('win', 0.3);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>SUPER MARIO CLASSIC · 超级玛丽</h2>
        <div class="ag-sub">3 大经典关卡 · 问号蘑菇火焰花 · 板栗仔乌龟壳 · 旗杆冲刺</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="mr-go">START WORLD 1-1</button>
        </div>
        <div class="ag-hint">A/D 或 ←/→ 跑动 · W/Space 跳跃 · J/Shift 加速与发射火球</div>
      </div>`;
    overlay.querySelector('#mr-go').onclick = () => { score = 0; coins = 0; lives = fireCheat ? 9 : 3; buildLevel(0); };
  }

  function rectHit(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function hurtMario() {
    if (mario.invuln > 0) return;
    if (mario.power > 0 && !fireCheat) {
      mario.power = 0; mario.invuln = 2.0; sfx.play('hit', 0.45);
      return;
    }
    if (fireCheat) { mario.invuln = 1.2; return; }
    lives -= 1; sfx.play('lose', 0.5);
    if (lives <= 0) {
      state = 'over';
      overlay.innerHTML = `<div class="ag-panel"><h2>GAME OVER</h2><div class="ag-sub">得分 ${score} · 金币 ${coins}</div><div class="ag-row"><button class="ag-btn primary" id="mr-re">重新开始</button><button class="ag-btn" id="mr-home">返回标题</button></div></div>`;
      overlay.querySelector('#mr-re').onclick = () => { score = 0; coins = 0; lives = 3; buildLevel(0); };
      overlay.querySelector('#mr-home').onclick = showTitle;
    } else {
      buildLevel(lvlIdx);
    }
  }

  function step(dt) {
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].life -= dt; pops[i].y -= 42 * dt; if (pops[i].life <= 0) pops.splice(i, 1); }
    if (state !== 'play') { for (const k in justPressed) delete justPressed[k]; return; }

    const m = mario, lv = LEVELS[lvlIdx];
    timeLeft = Math.max(0, timeLeft - dt);
    if (m.invuln > 0) m.invuln -= dt;
    if (m.fireCd > 0) m.fireCd -= dt;

    const run = keys.KeyJ || keys.ShiftLeft || keys.ShiftRight;
    const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const maxV = run ? 255 : 185;
    if (mx !== 0) { m.facing = mx; m.vx = clamp(m.vx + mx * 980 * dt, -maxV, maxV); }
    else m.vx *= Math.pow(0.002, dt);

    const mh = m.power > 0 ? 44 : 28, mw = 22;
    if ((justPressed.KeyW || justPressed.Space || justPressed.ArrowUp) && m.onGround) {
      m.vy = -515; m.onGround = false; sfx.play('jump', 0.35);
    }
    if (!(keys.KeyW || keys.Space || keys.ArrowUp) && m.vy < -180) m.vy *= 0.85;

    if ((justPressed.KeyJ || justPressed.KeyF) && m.power === 2 && m.fireCd <= 0) {
      m.fireCd = 0.28;
      fireballs.push({ x: m.x + m.facing * 14, y: m.y - mh * 0.55, vx: m.facing * 320, vy: 60, life: 2.2 });
      sfx.play('shoot', 0.35);
    }
    for (const k in justPressed) delete justPressed[k];

    // Move X + horizontal collision
    m.x = Math.max(12, m.x + m.vx * dt);
    for (const s of solids) {
      if (s.broken) continue;
      if (rectHit({ x: m.x - mw / 2, y: m.y - mh, w: mw, h: mh }, s)) {
        if (m.vx > 0) m.x = s.x - mw / 2;
        else if (m.vx < 0) m.x = s.x + s.w + mw / 2;
        m.vx = 0;
      }
    }

    // Move Y + vertical collision
    m.vy += 1260 * dt;
    m.y += m.vy * dt;
    m.onGround = false;
    for (const s of solids) {
      if (s.broken) continue;
      if (rectHit({ x: m.x - mw / 2, y: m.y - mh, w: mw, h: mh }, s)) {
        if (m.vy > 0) { m.y = s.y; m.vy = 0; m.onGround = true; }
        else if (m.vy < 0) {
          m.y = s.y + s.h + mh; m.vy = 40;
          if (s.kind === 'q' && !s.hit) {
            s.hit = true;
            if (s.reward === 'coin') { coins += 1; score += 200; pops.push({ x: s.x + 16, y: s.y - 10, txt: '+200', col: '#fde047', life: 0.7 }); sfx.play('coin', 0.45); }
            else { items.push({ kind: s.reward, x: s.x + 16, y: s.y - 14, vx: s.reward === 'mush' ? 85 : 0, vy: -80 }); sfx.play('super', 0.4); }
          } else if (s.kind === 'brick' && m.power > 0) {
            s.broken = true; score += 50; sfx.play('boom', 0.35);
          } else { sfx.play('click', 0.3); }
        }
      }
    }

    if (m.y > H + 50) { hurtMario(); return; }
    camX = clamp(m.x - W * 0.4, 0, lv.len * T - W);

    // Items
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.vy += 800 * dt; it.x += it.vx * dt; it.y += it.vy * dt;
      for (const s of solids) {
        if (s.broken) continue;
        if (rectHit({ x: it.x - 10, y: it.y - 20, w: 20, h: 20 }, s)) {
          if (it.vy > 0 && it.y - 20 < s.y) { it.y = s.y; it.vy = 0; }
          else it.vx *= -1;
        }
      }
      if (Math.abs(it.x - m.x) < 22 && Math.abs(it.y - m.y) < 36) {
        m.power = it.kind === 'flower' ? 2 : Math.max(1, m.power);
        score += 1000; pops.push({ x: m.x, y: m.y - 52, txt: it.kind === 'flower' ? 'FIRE MARIO!' : 'SUPER MARIO!', col: '#fde047', life: 0.9 });
        sfx.play('win', 0.45);
        items.splice(i, 1);
      }
    }

    // Fireballs
    for (let i = fireballs.length - 1; i >= 0; i--) {
      const f = fireballs[i];
      f.life -= dt; f.vy += 900 * dt; f.x += f.vx * dt; f.y += f.vy * dt;
      for (const s of solids) {
        if (s.broken) continue;
        if (rectHit({ x: f.x - 5, y: f.y - 5, w: 10, h: 10 }, s)) {
          if (f.vy > 0 && f.y < s.y + 10) { f.y = s.y - 5; f.vy = -240; }
          else f.life = 0;
        }
      }
      for (const e of enemies) {
        if (e.alive && Math.abs(f.x - e.x) < 18 && Math.abs(f.y - (e.y - 14)) < 20) {
          e.alive = false; f.life = 0; score += 200; sfx.play('hit', 0.4); break;
        }
      }
      if (f.life <= 0) fireballs.splice(i, 1);
    }

    // Enemies
    for (const e of enemies) {
      if (!e.alive || e.x > camX + W + 140) continue;
      e.vy += 980 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
      for (const s of solids) {
        if (s.broken) continue;
        if (rectHit({ x: e.x - 12, y: e.y - 24, w: 24, h: 24 }, s)) {
          if (e.vy > 0 && e.y - 24 < s.y) { e.y = s.y; e.vy = 0; }
          else e.vx *= -1;
        }
      }
      if (e.y > H + 40) e.alive = false;

      if (Math.abs(e.x - m.x) < 22 && Math.abs((e.y - 12) - (m.y - mh / 2)) < mh / 2 + 12) {
        if (m.vy > 0 && m.y < e.y - 8) {
          m.vy = -340; score += 100; sfx.play('hit', 0.45);
          if (e.kind === 'koopa' && !e.shell) { e.shell = true; e.vx = m.facing * 240; }
          else e.alive = false;
        } else {
          hurtMario();
        }
      }
    }

    // Flagpole victory
    if (m.x >= lv.flagX * T) {
      score += 1000 + Math.round(timeLeft) * 10;
      sfx.play('win', 0.6);
      if (lvlIdx < LEVELS.length - 1) {
        state = 'clear';
        overlay.innerHTML = `<div class="ag-panel"><h2>${lv.name} CLEAR!</h2><div class="ag-sub">跃上终点旗杆 · 当前得分 ${score} · 金币 ${coins}</div><div class="ag-row"><button class="ag-btn primary" id="mr-nxt">下一关</button></div></div>`;
        overlay.querySelector('#mr-nxt').onclick = () => buildLevel(lvlIdx + 1);
      } else {
        state = 'win';
        overlay.innerHTML = `<div class="ag-panel"><h2>🏆 WORLD 1 全部通关!</h2><div class="ag-sub">最终得分 ${score} · 金币 ${coins}</div><div class="ag-row"><button class="ag-btn primary" id="mr-again">重新冒险</button><button class="ag-btn" id="mr-home">返回标题</button></div></div>`;
        overlay.querySelector('#mr-again').onclick = () => { score = 0; coins = 0; lives = 3; buildLevel(0); };
        overlay.querySelector('#mr-home').onclick = showTitle;
      }
    }
  }

  function draw() {
    const lv = LEVELS[lvlIdx];
    ctx.fillStyle = lv.sky; ctx.fillRect(0, 0, W, H);
    // Clouds
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let x = -((camX * 0.35) % 210); x < W + 60; x += 210) {
      ctx.beginPath(); ctx.arc(x + 40, 76, 18, 0, Math.PI * 2); ctx.arc(x + 58, 70, 22, 0, Math.PI * 2); ctx.arc(x + 76, 76, 18, 0, Math.PI * 2); ctx.fill();
    }

    for (const s of solids) {
      if (s.broken) continue;
      const sx = s.x - camX;
      if (sx + s.w < -10 || sx > W + 10) continue;
      if (s.kind === 'ground') { ctx.fillStyle = lv.ground; ctx.fillRect(sx, s.y, s.w, s.h); ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.strokeRect(sx, s.y, s.w, s.h); }
      else if (s.kind === 'q') {
        ctx.fillStyle = s.hit ? '#78716c' : '#eab308'; ctx.fillRect(sx, s.y, s.w, s.h);
        ctx.strokeStyle = '#1c1917'; ctx.strokeRect(sx, s.y, s.w, s.h);
        if (!s.hit) { ctx.fillStyle = '#fff'; ctx.font = '900 18px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('?', sx + 16, s.y + 23); }
      } else if (s.kind === 'brick' || s.kind === 'stair') {
        ctx.fillStyle = lv.brick; ctx.fillRect(sx, s.y, s.w, s.h);
        ctx.strokeStyle = '#1c1917'; ctx.strokeRect(sx, s.y, s.w, s.h);
      } else if (s.kind === 'pipe') {
        ctx.fillStyle = '#16a34a'; ctx.fillRect(sx + 4, s.y + 16, s.w - 8, s.h - 16);
        ctx.fillStyle = '#22c55e'; ctx.fillRect(sx, s.y, s.w, 18);
        ctx.strokeStyle = '#14532d'; ctx.strokeRect(sx, s.y, s.w, 18);
      }
    }

    // Flagpole & Castle
    const fx = lv.flagX * T - camX;
    if (fx < W + 120) {
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(fx, 110, 6, 11 * T - 110);
      ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.moveTo(fx, 118); ctx.lineTo(fx - 26, 132); ctx.lineTo(fx, 146); ctx.fill();
      ctx.fillStyle = '#9a3412'; ctx.fillRect(fx + 56, 232, 86, 120);
      ctx.fillStyle = '#1c1917'; ctx.fillRect(fx + 86, 300, 26, 52);
    }

    for (const it of items) {
      const sx = it.x - camX;
      ctx.fillStyle = it.kind === 'flower' ? '#f97316' : '#dc2626';
      ctx.beginPath(); ctx.arc(sx, it.y - 10, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(sx, it.y - 10, 4, 0, Math.PI * 2); ctx.fill();
    }

    for (const e of enemies) {
      if (!e.alive) continue;
      const sx = e.x - camX;
      if (sx < -30 || sx > W + 30) continue;
      if (e.kind === 'goomba') {
        ctx.fillStyle = '#92400e'; ctx.beginPath(); ctx.arc(sx, e.y - 12, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillRect(sx - 5, e.y - 15, 3, 4); ctx.fillRect(sx + 2, e.y - 15, 3, 4);
      } else {
        ctx.fillStyle = '#16a34a'; ctx.beginPath(); ctx.ellipse(sx, e.y - 11, 13, 10, 0, 0, Math.PI * 2); ctx.fill();
        if (!e.shell) { ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(sx + Math.sign(e.vx) * 10, e.y - 20, 6, 0, Math.PI * 2); ctx.fill(); }
      }
    }

    if (mario) {
      const sx = mario.x - camX, mh = mario.power > 0 ? 44 : 28;
      ctx.save();
      if (mario.invuln > 0 && Math.floor(mario.invuln * 14) % 2 === 0) ctx.globalAlpha = 0.45;
      ctx.fillStyle = mario.power === 2 ? '#f8fafc' : '#dc2626';
      ctx.fillRect(sx - 10, mario.y - mh, 20, mh * 0.55);
      ctx.fillStyle = mario.power === 2 ? '#dc2626' : '#2563eb';
      ctx.fillRect(sx - 10, mario.y - mh * 0.45, 20, mh * 0.45);
      ctx.fillStyle = '#fde2c4'; ctx.fillRect(sx - 7, mario.y - mh + 4, 14, 10);
      ctx.restore();
    }

    for (const f of fireballs) {
      ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.arc(f.x - camX, f.y, 5.5, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of pops) {
      ctx.fillStyle = p.col; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(p.txt, p.x - camX, p.y);
    }

    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, W, 30);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left';
    ctx.fillText(`MARIO ${score}   COIN x${coins}   LIVES x${lives}`, 12, 20);
    ctx.textAlign = 'right';
    ctx.fillText(`${lv.name.split(' ')[1]}   TIME ${Math.ceil(timeLeft)}`, W - 12, 20);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, lvlIdx, score, coins, lives }), showTitle };
}

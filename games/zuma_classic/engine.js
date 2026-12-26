import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 670, H = 520, R = 13, GAP = 26;
const COLORS = ['#ef4444', '#22c55e', '#38bdf8', '#eab308'];

function buildSpiralTrack(variant = 0) {
  const pts = [];
  const cx = W / 2, cy = H / 2 + 12;
  const steps = 420;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const turns = variant === 0 ? 2.45 : variant === 1 ? 2.8 : 2.15;
    const ang = t * Math.PI * 2 * turns - Math.PI * 0.6;
    const rx = (285 - t * 185) * (variant === 1 ? 0.95 : 1);
    const ry = (212 - t * 136) * (variant === 2 ? 0.9 + Math.sin(ang * 2) * 0.12 : 1);
    pts.push({ x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry });
  }
  // Arc-length table
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y));
  return { pts, cum, total: cum[cum.length - 1], cx, cy };
}

function sampleTrack(track, s) {
  const cs = clamp(s, 0, track.total);
  let lo = 0, hi = track.cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid] <= cs) lo = mid; else hi = mid;
  }
  const seg = track.cum[hi] - track.cum[lo] || 1;
  const f = (cs - track.cum[lo]) / seg;
  return {
    x: track.pts[lo].x + (track.pts[hi].x - track.pts[lo].x) * f,
    y: track.pts[lo].y + (track.pts[hi].y - track.pts[lo].y) * f,
  };
}

export async function startZuma({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', level = 0, slowCheat = false, score = 0, combo = 0, remainSpawn = 0;
  let track = buildSpiralTrack(0), chain = [], shots = [], pops = [];
  let frogAng = 0, curCol = 0, nextCol = 1, reverseT = 0, slowT = 0;

  unlockBtn.onclick = () => {
    slowCheat = !slowCheat;
    unlockBtn.textContent = slowCheat ? '🐢 龟速瞄准线' : '🔒 经典模式';
  };

  const pickColor = () => {
    const avail = new Set(chain.map((b) => b.c));
    const arr = avail.size ? [...avail] : [0, 1, 2, 3];
    return arr[Math.floor(Math.random() * arr.length)];
  };

  function startLevel(lvl) {
    level = lvl; track = buildSpiralTrack(lvl % 3);
    chain = []; shots = []; pops = []; combo = 0; reverseT = 0; slowT = 0;
    const totalBalls = 34 + lvl * 12;
    remainSpawn = totalBalls - 14;
    let lastC = Math.floor(Math.random() * COLORS.length);
    for (let i = 0; i < 14; i++) {
      if (Math.random() < 0.45) lastC = Math.floor(Math.random() * COLORS.length);
      chain.push({ s: (13 - i) * GAP, c: lastC, power: i === 6 ? 'bomb' : null });
    }
    curCol = pickColor(); nextCol = pickColor();
    overlay.innerHTML = ''; state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>ZUMA CLASSIC · 经典祖玛</h2>
        <div class="ag-sub">阿兹特克螺旋轨三消 · 磁力回吸连锁 Combo · 炸弹/减速符文球</div>
        <div class="ag-row"><button class="ag-btn primary" id="zm-go">进入神庙 LEVEL 1</button></div>
        <div class="ag-hint">鼠标瞄准 · 左键射球 · 右键 / Space 切换双色球 · 3 颗同色即爆破！</div>
      </div>`;
    overlay.querySelector('#zm-go').onclick = () => { score = 0; startLevel(0); };
  }

  function swapBalls() { const t = curCol; curCol = nextCol; nextCol = t; sfx.play('click', 0.35); }

  function shootBall() {
    if (state !== 'play') return;
    shots.push({
      x: track.cx + Math.cos(frogAng) * 26, y: track.cy + Math.sin(frogAng) * 26,
      vx: Math.cos(frogAng) * 620, vy: Math.sin(frogAng) * 620, c: curCol,
    });
    curCol = nextCol; nextCol = pickColor();
    sfx.play('shoot', 0.38);
  }

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (W / r.width), my = (e.clientY - r.top) * (H / r.height);
    frogAng = Math.atan2(my - track.cy, mx - track.cx);
  });
  canvas.addEventListener('mousedown', (e) => {
    if (state !== 'play') return;
    if (e.button === 2) swapBalls();
    else if (e.button === 0) shootBall();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && state === 'play') { e.preventDefault(); swapBalls(); }
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });

  function checkMatches(idx) {
    if (idx < 0 || idx >= chain.length) return;
    const col = chain[idx].c;
    let l = idx, r = idx;
    while (l > 0 && chain[l - 1].c === col) l--;
    while (r < chain.length - 1 && chain[r + 1].c === col) r++;
    const count = r - l + 1;
    if (count >= 3) {
      combo += 1;
      let extraBomb = false;
      for (let k = l; k <= r; k++) {
        const pt = sampleTrack(track, chain[k].s);
        pops.push({ x: pt.x, y: pt.y, col: COLORS[col], life: 0.35 });
        if (chain[k].power === 'bomb') extraBomb = true;
        if (chain[k].power === 'slow') slowT = 6.0;
        if (chain[k].power === 'rev') reverseT = 2.5;
      }
      chain.splice(l, count);
      score += count * 100 * combo;
      sfx.play(combo >= 2 ? 'super' : 'boom', 0.45);
      if (extraBomb && l < chain.length) {
        const bStart = Math.max(0, l - 2), bEnd = Math.min(chain.length - 1, l + 2);
        chain.splice(bStart, bEnd - bStart + 1);
        score += 400; sfx.play('boom', 0.6);
      }
      // Pull-back combo if matching colors now meet
      if (l > 0 && l < chain.length && chain[l - 1].c === chain[l].c) {
        reverseT = Math.max(reverseT, 0.35);
        checkMatches(l);
      }
    } else {
      combo = 0;
    }
  }

  function step(dt) {
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].life -= dt; if (pops[i].life <= 0) pops.splice(i, 1); }
    if (state !== 'play') return;

    if (slowT > 0) slowT -= dt;
    if (reverseT > 0) reverseT -= dt;

    // Advance chain from tail (index chain.length - 1 is closest to entrance s=0, index 0 is closest to skull!)
    const baseSpd = (36 + level * 7) * (slowCheat ? 0.55 : slowT > 0 ? 0.4 : 1);
    if (chain.length > 0) {
      const tail = chain[chain.length - 1];
      if (reverseT > 0) {
        for (const b of chain) b.s = Math.max(0, b.s - 95 * dt);
      } else {
        tail.s += baseSpd * dt;
        // Spawn new balls at entrance while remainSpawn > 0
        if (remainSpawn > 0 && tail.s >= GAP) {
          remainSpawn -= 1;
          const pow = remainSpawn % 11 === 0 ? ['bomb', 'slow', 'rev'][remainSpawn % 3] : null;
          const nc = Math.random() < 0.45 ? tail.c : Math.floor(Math.random() * COLORS.length);
          chain.push({ s: tail.s - GAP, c: nc, power: pow });
        }
        // Push forward contiguous segments
        for (let i = chain.length - 2; i >= 0; i--) {
          if (chain[i].s < chain[i + 1].s + GAP) chain[i].s = chain[i + 1].s + GAP;
        }
      }

      // Check skull loss
      if (chain[0].s >= track.total - 10) {
        state = 'over'; sfx.play('lose', 0.6);
        overlay.innerHTML = `<div class="ag-panel"><h2>彩珠滚入骷髅洞 · GAME OVER</h2><div class="ag-sub">第 ${level + 1} 关 · 得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="zm-re">重玩本关</button><button class="ag-btn" id="zm-home">返回神庙</button></div></div>`;
        overlay.querySelector('#zm-re').onclick = () => startLevel(level);
        overlay.querySelector('#zm-home').onclick = showTitle;
        return;
      }
    } else if (remainSpawn <= 0) {
      state = 'win'; sfx.play('win', 0.65); score += 1000;
      overlay.innerHTML = `<div class="ag-panel"><h2>🏆 第 ${level + 1} 关神庙通关!</h2><div class="ag-sub">当前总分 ${score} · 准备好挑战更快的螺旋轨道了吗？</div><div class="ag-row"><button class="ag-btn primary" id="zm-nxt">进入第 ${level + 2} 关</button><button class="ag-btn" id="zm-home">返回菜单</button></div></div>`;
      overlay.querySelector('#zm-nxt').onclick = () => startLevel(level + 1);
      overlay.querySelector('#zm-home').onclick = showTitle;
      return;
    }

    // Flying shot balls
    for (let i = shots.length - 1; i >= 0; i--) {
      const sh = shots[i];
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      if (sh.x < -20 || sh.x > W + 20 || sh.y < -20 || sh.y > H + 20) { shots.splice(i, 1); continue; }
      for (let j = 0; j < chain.length; j++) {
        const pt = sampleTrack(track, chain[j].s);
        if (dist(sh.x, sh.y, pt.x, pt.y) < R * 1.95) {
          const insIdx = j;
          const insS = chain[j].s;
          chain.splice(insIdx, 0, { s: insS, c: sh.c, power: null });
          // Nudge front balls forward to make room
          for (let k = insIdx; k > 0; k--) {
            if (chain[k - 1].s < chain[k].s + GAP) chain[k - 1].s = chain[k].s + GAP;
          }
          shots.splice(i, 1);
          sfx.play('click', 0.35);
          checkMatches(insIdx);
          break;
        }
      }
    }
  }

  function draw() {
    // Aztec temple stone backdrop
    ctx.fillStyle = '#1c1914'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#332d22'; ctx.lineWidth = 30; ctx.lineCap = 'round';
    ctx.beginPath(); track.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    ctx.strokeStyle = '#0f0d0a'; ctx.lineWidth = 22;
    ctx.beginPath(); track.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();

    // Skull hole at end
    const end = track.pts[track.pts.length - 1];
    ctx.fillStyle = '#ca8a04'; ctx.beginPath(); ctx.arc(end.x, end.y, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#09090b'; ctx.beginPath(); ctx.arc(end.x, end.y, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fef08a'; ctx.fillRect(end.x - 5, end.y - 4, 3, 4); ctx.fillRect(end.x + 2, end.y - 4, 3, 4);

    // Aim laser line in cheat mode
    if (slowCheat && state === 'play') {
      ctx.strokeStyle = 'rgba(253,224,71,0.4)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(track.cx, track.cy); ctx.lineTo(track.cx + Math.cos(frogAng) * 320, track.cy + Math.sin(frogAng) * 320); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Chain marbles
    for (const b of chain) {
      const p = sampleTrack(track, b.s);
      ctx.fillStyle = COLORS[b.c]; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(p.x - 4, p.y - 4, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.stroke();
      if (b.power) {
        ctx.fillStyle = '#fff'; ctx.font = '900 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(b.power === 'bomb' ? '炸' : b.power === 'slow' ? '缓' : '退', p.x, p.y + 4);
      }
    }

    // Center Stone Frog
    ctx.save(); ctx.translate(track.cx, track.cy); ctx.rotate(frogAng);
    ctx.fillStyle = '#57534e'; ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ca8a04'; ctx.lineWidth = 3; ctx.stroke();
    // Mouth current ball & back next ball
    ctx.fillStyle = COLORS[curCol]; ctx.beginPath(); ctx.arc(24, 0, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COLORS[nextCol]; ctx.beginPath(); ctx.arc(-14, 0, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    for (const sh of shots) { ctx.fillStyle = COLORS[sh.c]; ctx.beginPath(); ctx.arc(sh.x, sh.y, R, 0, Math.PI * 2); ctx.fill(); }
    for (const pop of pops) { ctx.strokeStyle = pop.col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(pop.x, pop.y, 18 * (1 - pop.life), 0, Math.PI * 2); ctx.stroke(); }

    // Top HUD
    ctx.fillStyle = 'rgba(18,16,10,0.88)'; ctx.fillRect(0, 0, W, 36);
    ctx.fillStyle = '#fde047'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`神庙 LEVEL ${level + 1}   SCORE ${score}   剩余珠数 ${chain.length + remainSpawn}`, 14, 23);
    ctx.textAlign = 'right'; ctx.fillStyle = '#a8a29e'; ctx.fillText('右键/Space 换球', W - 14, 23);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, level, score, chain: chain.length }), showTitle };
}

// 止 (Zhi: One Piece vs Naruto) — Native HTML5 18-fighter anime fighting game.
// Supports 1P Arcade Ladder, 1P vs 2P Local Versus, and Training Mode + anime cut-in ultimates.
const W = 640, H = 480;
const FLOOR_Y = 412;

class SoundBank {
  constructor(base) { this.base = base; this.buf = {}; this.muted = false; this.ctx = null; this.last = {}; }
  async loadAll(map) {
    await Promise.all(Object.entries(map || {}).map(async ([k, f]) => {
      try { const r = await fetch(`${this.base}/${f}?v=1`); if (r.ok) this.buf[k] = await r.arrayBuffer(); } catch {}
    }));
  }
  play(key, vol = 0.42, throttle = 75) {
    if (this.muted || !this.buf[key]) return;
    const now = performance.now();
    if (this.last[key] && now - this.last[key] < throttle) return;
    this.last[key] = now;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.ctx.decodeAudioData(this.buf[key].slice(0), (b) => {
        const s = this.ctx.createBufferSource(); const g = this.ctx.createGain();
        g.gain.value = vol; s.buffer = b; s.connect(g).connect(this.ctx.destination); s.start();
      }, () => {});
    } catch {}
  }
}

const loadImg = (src) => new Promise((res) => {
  const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src;
});
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export async function startZhi({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="zh-screen"><div class="zh-logo">止 · ONE PIECE vs NARUTO<small>LOADING 18 FIGHTERS...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/zhi_data.json?v=1').then((r) => r.json()),
    fetch('data/zhi_sounds.json?v=1').then((r) => r.json()),
  ]);

  const fImgs = {};
  await Promise.all([
    sound.loadAll(sndMap),
    ...data.roster.map((f) => f.img ? loadImg(f.img).then((im) => { fImgs[f.id] = im; }) : Promise.resolve()),
  ]);

  let infiniteRage = false;
  let state = 'menu'; // menu | fight | cutin | pause | roundend | matchover
  let mode = 'arcade'; // arcade | versus | training
  let stageIdx = 0;
  let p1Idx = 0, p2Idx = 10; // Luffy vs Sage Naruto!
  let pickTurn = 1;
  let roundNum = 1, wins = [0, 0], ladderIdx = 0;
  let timer = 99;
  let cutin = null;
  let banner = '';
  let fighters = [];
  let projs = [], fx = [];
  let keys = {};
  let shake = 0;

  unlockBtn.onclick = () => {
    infiniteRage = !infiniteRage;
    unlockBtn.classList.toggle('active', infiniteRage);
    unlockBtn.textContent = infiniteRage ? '🔥 无限气魄 ON' : '🔒 经典模式';
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  function makeFighter(slot, idx, x, dir, isCpu) {
    const r = data.roster[idx % data.roster.length];
    return {
      slot, r, x, y: FLOOR_Y, vx: 0, vy: 0, dir, isCpu,
      hp: r.hp * 2.2, maxHp: r.hp * 2.2,
      qi: (mode === 'training' || infiniteRage) ? 300 : 100,
      maxQi: 300,
      jumps: 0, combo: 0, atkT: 0, hurtT: 0, dashT: 0, projCd: 0, block: false,
      aiT: 0,
    };
  }

  function startRound() {
    state = 'fight'; overlay.innerHTML = '';
    projs = []; fx = []; cutin = null; timer = 99;
    banner = `ROUND ${roundNum} · FIGHT!`;
    setTimeout(() => { if (banner.includes('ROUND')) banner = ''; }, 1300);
    fighters = [
      makeFighter(0, p1Idx, 170, 1, false),
      makeFighter(1, p2Idx, 470, -1, mode !== 'versus'),
    ];
  }

  function startMatch() {
    roundNum = 1; wins = [0, 0];
    if (mode === 'arcade') {
      ladderIdx = 0;
      p2Idx = (p1Idx + 5) % data.roster.length;
    }
    startRound();
  }

  function renderMenu() {
    state = 'menu';
    overlay.innerHTML = `
      <div class="zh-screen">
        <div class="zh-row" style="justify-content:space-between;">
          <div class="zh-logo">止 · ONE PIECE vs NARUTO<small>18 FIGHTERS · FLASH-STEP · TUBISHA ULTIMATES</small></div>
          <div class="zh-row">
            <button class="zh-chip ${mode === 'arcade' ? 'active' : ''}" data-m="arcade">1P 街机闯关</button>
            <button class="zh-chip ${mode === 'versus' ? 'active' : ''}" data-m="versus">1P vs 2P 对战</button>
            <button class="zh-chip ${mode === 'training' ? 'active' : ''}" data-m="training">无限气训练</button>
          </div>
        </div>

        <div class="zh-roster">
          ${data.roster.map((r, i) => `
            <div class="zh-rcard ${r.side === 'OP' ? 'op' : 'nr'} ${p1Idx === i ? 'p1' : (p2Idx === i ? 'p2' : '')}" data-r="${i}">
              <canvas width="46" height="46" data-thumb="${r.id}"></canvas>
              <b>${r.zh}</b>
            </div>
          `).join('')}
        </div>

        <div class="zh-row" style="justify-content:space-between;">
          <div class="zh-row">
            <span style="font-size:11px;color:#4cc8f5;font-weight:700;">P1: ${data.roster[p1Idx].zh}</span>
            <span style="font-size:11px;color:#f2c14e;font-weight:700;">VS  P2: ${data.roster[p2Idx].zh}</span>
            <button class="zh-chip" id="zh-stage-btn">舞台: ${data.stages[stageIdx].name}</button>
          </div>
          <button class="zh-btn primary" id="zh-start-btn">▶ 开战 FIGHT</button>
        </div>
      </div>`;

    overlay.querySelectorAll('canvas[data-thumb]').forEach((cv) => {
      const f = data.roster.find((x) => x.id === cv.dataset.thumb);
      const im = fImgs[cv.dataset.thumb];
      const g = cv.getContext('2d');
      if (im) {
        const sc = Math.min(42 / im.width, 42 / im.height);
        g.drawImage(im, (46 - im.width * sc) / 2, (46 - im.height * sc) / 2, im.width * sc, im.height * sc);
      } else if (f) {
        g.fillStyle = f.color; g.beginPath(); g.arc(23, 23, 15, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillText(f.zh[0], 23, 27);
      }
    });

    overlay.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { mode = b.dataset.m; renderMenu(); });
    overlay.querySelectorAll('[data-r]').forEach((c) => c.onclick = () => {
      const i = Number(c.dataset.r);
      if (pickTurn === 1) { p1Idx = i; pickTurn = 2; } else { p2Idx = i; pickTurn = 1; }
      sound.play('dash', 0.35); renderMenu();
    });
    overlay.querySelector('#zh-stage-btn').onclick = () => { stageIdx = (stageIdx + 1) % data.stages.length; renderMenu(); };
    overlay.querySelector('#zh-start-btn').onclick = startMatch;
  }

  function renderPause() {
    overlay.innerHTML = `<div class="zh-modal-wrap"><div class="zh-card" style="text-align:center;">
      <h3>对决暂停 · PAUSED</h3>
      <div class="zh-row" style="justify-content:center;">
        <button class="zh-btn primary" id="zh-res">继续战斗</button>
        <button class="zh-btn" id="zh-rst">重开本局</button>
        <button class="zh-btn" id="zh-mn">返回选人</button>
      </div></div></div>`;
    overlay.querySelector('#zh-res').onclick = () => { state = 'fight'; overlay.innerHTML = ''; };
    overlay.querySelector('#zh-rst').onclick = startMatch;
    overlay.querySelector('#zh-mn').onclick = renderMenu;
  }

  function renderMatchOver(winSlot) {
    state = 'matchover';
    const wF = fighters[winSlot].r;
    overlay.innerHTML = `<div class="zh-modal-wrap"><div class="zh-card" style="text-align:center;">
      <h3 style="font-size:22px;">🏆 ${wF.zh} (${wF.en}) K.O. VICTORY!</h3>
      <p>比分 ${wins[0]} - ${wins[1]}</p>
      <div class="zh-row" style="justify-content:center;">
        ${mode === 'arcade' && winSlot === 0 && ladderIdx < 5 ? `<button class="zh-btn primary" id="zh-next">下一对手</button>` : `<button class="zh-btn primary" id="zh-again">再战一局</button>`}
        <button class="zh-btn" id="zh-menu">返回选人</button>
      </div></div></div>`;
    const nx = overlay.querySelector('#zh-next');
    if (nx) nx.onclick = () => { ladderIdx++; p2Idx = (p2Idx + 3) % data.roster.length; roundNum = 1; wins = [0, 0]; startRound(); };
    const ag = overlay.querySelector('#zh-again');
    if (ag) ag.onclick = startMatch;
    overlay.querySelector('#zh-menu').onclick = renderMenu;
  }

  function doMelee(f, foe) {
    if (f.atkT > 0 || f.hurtT > 0) return;
    f.atkT = 0.24; f.combo = (f.combo % 3) + 1;
    sound.play('hit1', 0.35);
    fx.push({ x: f.x + f.dir * 38, y: f.y - 42, r: 22, col: f.r.accent, life: 0.16 });
    if (Math.abs(foe.x - f.x) < 88 && Math.abs(foe.y - f.y) < 72) {
      const dmg = foe.block ? 4 : Math.round((f.r.atk * 0.14) * (f.combo === 3 ? 1.5 : 1));
      foe.hp = Math.max(0, foe.hp - dmg);
      foe.hurtT = foe.block ? 0.08 : 0.2;
      foe.vx = f.dir * (foe.block ? 2 : (f.combo === 3 ? 9 : 4.5));
      if (!foe.block && f.combo === 3) foe.vy = -5;
      f.qi = Math.min(f.maxQi, f.qi + 22);
      foe.qi = Math.min(foe.maxQi, foe.qi + 12);
      shake = foe.block ? 2 : 5;
      sound.play(foe.block ? 'block' : 'hit2', 0.42);
    }
  }

  function doProj(f) {
    if (f.projCd > 0 || f.hurtT > 0) return;
    f.projCd = 0.65;
    projs.push({ owner: f.slot, x: f.x + f.dir * 26, y: f.y - 42, vx: f.dir * 10.5, r: 12, dmg: Math.round(f.r.atk * 0.24), col: f.r.color, acc: f.r.accent, ult: false });
    sound.play('proj', 0.4);
  }

  function doDash(f, foe) {
    if (f.dashT > 0 || f.hurtT > 0) return;
    f.dashT = 0.55;
    fx.push({ x: f.x, y: f.y - 36, r: 30, col: '#e8f5ff', life: 0.22 });
    // Shunyi teleport behind opponent if close!
    f.x = clamp(Math.abs(foe.x - f.x) < 160 ? foe.x + f.dir * 52 : f.x + f.dir * 125, 36, W - 36);
    f.dir = foe.x >= f.x ? 1 : -1;
    sound.play('dash', 0.42);
  }

  function doSuper(f, foe, isUlt) {
    const cost = isUlt ? 300 : 100;
    if (f.qi < cost || state === 'cutin') return;
    if (!infiniteRage && mode !== 'training') f.qi -= cost;
    sound.play('super', 0.55);
    cutin = { f, isUlt, t: isUlt ? 0.95 : 0.48, foe };
    state = 'cutin';
  }

  function step(dt) {
    if (state === 'cutin' && cutin) {
      cutin.t -= dt;
      if (cutin.t <= 0) {
        const { f, foe, isUlt } = cutin;
        state = 'fight';
        projs.push({
          owner: f.slot, x: f.x + f.dir * 34, y: f.y - 44,
          vx: f.dir * 14, r: isUlt ? 36 : 22,
          dmg: isUlt ? Math.round(f.r.atk * 0.78) : Math.round(f.r.atk * 0.42),
          col: f.r.color, acc: f.r.accent, ult: isUlt,
        });
        if (isUlt && Math.abs(foe.x - f.x) < 260) {
          foe.hp = Math.max(0, foe.hp - 18); foe.hurtT = 0.4; shake = 10;
        }
        cutin = null;
      }
      return;
    }
    if (state !== 'fight') return;

    if (mode !== 'training') timer = Math.max(0, timer - dt);
    shake = Math.max(0, shake - 28 * dt);

    for (const f of fighters) {
      const foe = fighters[1 - f.slot];
      f.atkT = Math.max(0, f.atkT - dt);
      f.hurtT = Math.max(0, f.hurtT - dt);
      f.dashT = Math.max(0, f.dashT - dt);
      f.projCd = Math.max(0, f.projCd - dt);
      if (infiniteRage || mode === 'training') f.qi = f.maxQi;
      if (mode === 'training') f.hp = Math.min(f.maxHp, f.hp + 12 * dt);

      let mv = 0; f.block = false;
      if (!f.isCpu && f.slot === 0) {
        if (keys['KeyA']) mv -= 1;
        if (keys['KeyD']) mv += 1;
        f.block = Boolean(keys['KeyS']);
      } else if (!f.isCpu && f.slot === 1) {
        if (keys['ArrowLeft']) mv -= 1;
        if (keys['ArrowRight']) mv += 1;
        f.block = Boolean(keys['ArrowDown']);
      } else {
        f.aiT -= dt;
        const dx = foe.x - f.x;
        if (Math.abs(dx) > 74) mv = Math.sign(dx);
        if (f.aiT <= 0) {
          f.aiT = 0.35 + Math.random() * 0.45;
          if (Math.abs(dx) < 86 && Math.random() < 0.72) doMelee(f, foe);
          else if (Math.abs(dx) >= 120 && Math.random() < 0.5) doProj(f);
          else if (f.qi >= 100 && Math.random() < 0.25) doSuper(f, foe, f.qi >= 300);
          else if (Math.random() < 0.25) doDash(f, foe);
        }
      }
      if (f.hurtT <= 0 && !f.block) {
        if (mv) { f.vx = mv * 4.4 * f.r.spd; f.dir = mv; }
        else f.vx *= 0.75;
      } else f.vx *= 0.85;
      if (f.hurtT <= 0 && mv === 0) f.dir = foe.x >= f.x ? 1 : -1;

      f.x = clamp(f.x + f.vx, 34, W - 34);
      f.vy += 0.65; f.y += f.vy;
      if (f.y >= FLOOR_Y) { f.y = FLOOR_Y; f.vy = 0; f.jumps = 0; }
    }

    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i];
      p.x += p.vx;
      const foe = fighters[1 - p.owner];
      let hit = p.x < -40 || p.x > W + 40;
      if (!hit && Math.abs(p.x - foe.x) < p.r + 22 && Math.abs(p.y - (foe.y - 42)) < p.r + 40) {
        const dmg = foe.block && !p.ult ? Math.round(p.dmg * 0.3) : p.dmg;
        foe.hp = Math.max(0, foe.hp - dmg);
        foe.hurtT = p.ult ? 0.45 : 0.22;
        foe.vx = Math.sign(p.vx) * (p.ult ? 12 : 6);
        shake = p.ult ? 12 : 5;
        fx.push({ x: p.x, y: p.y, r: p.r * 1.8, col: p.acc, life: 0.28 });
        sound.play('hit2', 0.45);
        hit = true;
      }
      if (hit) projs.splice(i, 1);
    }

    fx.forEach((e) => { e.life -= dt; }); fx = fx.filter((e) => e.life > 0);

    // Check KO
    if (mode !== 'training' && (fighters[0].hp <= 0 || fighters[1].hp <= 0 || timer <= 0)) {
      const winSlot = fighters[0].hp >= fighters[1].hp ? 0 : 1;
      wins[winSlot]++;
      sound.play('ko', 0.55);
      state = 'roundend';
      banner = 'K.O.!';
      setTimeout(() => {
        if (wins[winSlot] >= 2) renderMatchOver(winSlot);
        else { roundNum++; startRound(); }
      }, 1250);
    }
  }

  function draw() {
    const st = data.stages[stageIdx];
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    const g = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    g.addColorStop(0, st.sky[0]); g.addColorStop(1, st.sky[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, FLOOR_Y);
    ctx.fillStyle = st.floor; ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, FLOOR_Y, W, 6);

    for (const f of fighters) {
      ctx.save(); ctx.translate(f.x, f.y);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(0, 2, 26, 7, 0, 0, Math.PI * 2); ctx.fill();
      if (f.dir < 0) ctx.scale(-1, 1);
      const im = fImgs[f.r.id];
      if (im) ctx.drawImage(im, -46, -96, 92, 96);
      else {
        ctx.fillStyle = f.r.color; ctx.fillRect(-20, -80, 40, 80);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(f.r.zh[0], 0, -34);
      }
      if (f.block) { ctx.strokeStyle = '#75d8ff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(10, -44, 42, -1.2, 1.2); ctx.stroke(); }
      ctx.restore();
    }

    projs.forEach((p) => {
      ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.acc; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.55, 0, Math.PI * 2); ctx.fill();
    });
    fx.forEach((e) => {
      ctx.strokeStyle = e.col; ctx.globalAlpha = Math.max(0, e.life * 4); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * (1.5 - e.life * 2), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    });
    ctx.restore();

    // Full-screen anime Tubisha cut-in!
    if (state === 'cutin' && cutin) {
      ctx.fillStyle = 'rgba(10, 12, 18, 0.78)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = cutin.f.r.color; ctx.fillRect(0, 140, W, 165);
      const im = fImgs[cutin.f.r.id];
      if (im) ctx.drawImage(im, 40, 120, 180, 190);
      ctx.fillStyle = '#fff8df'; ctx.font = '900 30px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(cutin.isUlt ? `奥义 · ${cutin.f.r.ult}` : `必杀 · ${cutin.f.r.skill}`, 235, 224);
      ctx.fillStyle = '#f2c14e'; ctx.font = 'bold 16px sans-serif';
      ctx.fillText(`${cutin.f.r.zh} (${cutin.f.r.en})`, 235, 258);
    }

    if (fighters.length === 2 && state !== 'menu') {
      // Top HP + Qi HUD
      for (const i of [0, 1]) {
        const f = fighters[i];
        const bx = i === 0 ? 16 : W - 266;
        ctx.fillStyle = '#14171c'; ctx.fillRect(bx - 2, 14, 254, 20);
        const pct = clamp(f.hp / f.maxHp, 0, 1);
        ctx.fillStyle = i === 0 ? '#4ec970' : '#e05543';
        if (i === 0) ctx.fillRect(bx + 250 * (1 - pct), 16, 250 * pct, 16);
        else ctx.fillRect(bx, 16, 250 * pct, 16);
        ctx.fillStyle = '#f6f2e4'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = i === 0 ? 'left' : 'right';
        ctx.fillText(`${f.r.zh} (${'●'.repeat(wins[i])}${'○'.repeat(Math.max(0, 2 - wins[i]))})`, i === 0 ? bx : bx + 250, 48);

        // Qi meter (3 bars)
        ctx.fillStyle = '#111'; ctx.fillRect(bx, H - 28, 220, 12);
        ctx.fillStyle = f.qi >= 300 ? '#ff6a24' : '#f2c14e';
        ctx.fillRect(bx, H - 28, 220 * (f.qi / f.maxQi), 12);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px monospace';
        ctx.fillText(`QI ${Math.floor(f.qi / 100)}/3`, i === 0 ? bx + 4 : bx + 216, H - 19);
      }
      ctx.fillStyle = '#14171c'; ctx.fillRect(W / 2 - 26, 10, 52, 34);
      ctx.strokeStyle = '#f2c14e'; ctx.strokeRect(W / 2 - 26, 10, 52, 34);
      ctx.fillStyle = '#f2c14e'; ctx.font = '900 20px monospace'; ctx.textAlign = 'center';
      ctx.fillText(mode === 'training' ? '∞' : String(Math.ceil(timer)).padStart(2, '0'), W / 2, 34);
    }

    if (banner) {
      ctx.fillStyle = '#f2c14e'; ctx.font = '900 38px sans-serif'; ctx.textAlign = 'center';
      ctx.strokeStyle = '#111'; ctx.lineWidth = 6; ctx.strokeText(banner, W / 2, 220); ctx.fillText(banner, W / 2, 220);
    }
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (state === 'fight') {
      const p1 = fighters[0], p2 = fighters[1];
      if (e.code === 'KeyK' && p1.jumps < 2) { p1.vy = -12.5; p1.jumps++; sound.play('jump', 0.3); }
      else if (e.code === 'KeyJ') doMelee(p1, p2);
      else if (e.code === 'KeyL') doDash(p1, p2);
      else if (e.code === 'KeyU') doProj(p1);
      else if (e.code === 'KeyI') doSuper(p1, p2, Boolean(keys['KeyW']));
      if (!p2.isCpu) {
        if ((e.code === 'Digit2' || e.code === 'Numpad2') && p2.jumps < 2) { p2.vy = -12.5; p2.jumps++; }
        else if (e.code === 'Digit1' || e.code === 'Numpad1') doMelee(p2, p1);
        else if (e.code === 'Digit3' || e.code === 'Numpad3') doDash(p2, p1);
        else if (e.code === 'Digit4' || e.code === 'Numpad4') doProj(p2);
        else if (e.code === 'Digit5' || e.code === 'Numpad5') doSuper(p2, p1, Boolean(keys['ArrowUp']));
      }
      if (e.code === 'Escape' || e.code === 'KeyP') { state = 'pause'; renderPause(); }
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) {
      state = 'fight'; overlay.innerHTML = '';
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    step(dt); draw();
  }
  renderMenu();
  requestAnimationFrame(loop);
  return { getState: () => ({ state, mode, p1: fighters[0]?.r.zh, p2: fighters[1]?.r.zh, wins }) };
}

// Crazy Penguin Catapult (企鹅弹射) — Native HTML5 2-phase catapult + diving strike game.
const W = 550, H = 500;

class SoundBank {
  constructor(base) { this.base = base; this.buf = {}; this.muted = false; this.ctx = null; }
  async loadAll(map) {
    await Promise.all(Object.entries(map || {}).map(async ([k, f]) => {
      try { const r = await fetch(`${this.base}/${f}?v=1`); if (r.ok) this.buf[k] = await r.arrayBuffer(); } catch {}
    }));
  }
  play(key, vol = 0.48) {
    if (this.muted || !this.buf[key]) return;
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

export async function startPenguin({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="pg-screen"><div class="pg-logo">CRAZY PENGUIN CATAPULT<small>LOADING...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/penguin_data.json?v=1').then((r) => r.json()),
    fetch('data/penguin_sounds.json?v=1').then((r) => r.json()),
  ]);
  await sound.loadAll(sndMap);

  let unlockAll = false;
  let state = 'menu'; // menu | catapult | diving | pause | gameover
  let stageIdx = 0;
  let upgrades = { fire: false, twins: false, bounce: false, extra: false };
  let stars = {};
  let squad = []; // { fire: bool }
  let leftToLaunch = 5;
  let ropeSwing = 0;
  let flying = null;
  let diveActive = null;
  let diveIdx = 0;
  let bears = [], blocks = [], particles = [], cages = [];
  let fireRing = null;
  let score = 0;
  let win = false;

  unlockBtn.onclick = () => {
    unlockAll = !unlockAll;
    unlockBtn.classList.toggle('active', unlockAll);
    unlockBtn.textContent = unlockAll ? '🔓 全强化+12关' : '🔒 经典进度';
    if (unlockAll) upgrades = { fire: true, twins: true, bounce: true, extra: true };
    if (state === 'menu') renderMenu();
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  const curStage = () => data.stages[stageIdx % data.stages.length];

  function startStage() {
    const st = curStage();
    state = 'catapult'; overlay.innerHTML = '';
    squad = []; flying = null; diveActive = null; diveIdx = 0; particles = []; score = 0;
    leftToLaunch = st.penguins + (upgrades.extra ? 2 : 0);
    ropeSwing = 0;
    fireRing = (st.fireRing || upgrades.fire) ? { x: 350, y: 210 + (stageIdx % 3) * 28, r: 34, hit: false } : null;
    cages = st.cages ? [{ x: 390, y: 120, r: 22, freed: false }] : [];
    // Prepare Phase 2 fort
    bears = []; blocks = [];
    for (let i = 0; i < st.bears; i++) {
      bears.push({ x: 95 + (i % 4) * 112 + (i > 3 ? 45 : 0), y: i < 4 ? 426 : 336, alive: true });
    }
    for (let i = 0; i < st.iceBlocks; i++) {
      blocks.push({ x: 65 + (i % 5) * 92, y: 382 - Math.floor(i / 5) * 52, w: 68, h: 36, hp: upgrades.fire ? 1 : 2 });
    }
    sound.play('swing', 0.4);
  }

  function enterDiving() {
    if (squad.length === 0) { win = false; renderGameOver(); return; }
    state = 'diving';
    diveIdx = 0;
    diveActive = { x: 20, y: 76, vx: 210, vy: 0, diving: false, bounces: 0, fire: squad[0].fire };
  }

  function launchCatapult() {
    if (flying || leftToLaunch <= 0) return;
    leftToLaunch--;
    const ang = -Math.PI * 0.34 + Math.sin(ropeSwing) * 0.32;
    const sp = 420;
    flying = { x: 105, y: 375, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, fire: upgrades.fire };
    sound.play('fly', 0.5);
  }

  function triggerDive() {
    if (!diveActive || diveActive.diving) return;
    diveActive.diving = true;
    diveActive.vx = 0;
    diveActive.vy = 390;
    sound.play('fall', 0.45);
  }

  function renderMenu() {
    state = 'menu';
    overlay.innerHTML = `
      <div class="pg-screen">
        <div class="pg-logo">CRAZY PENGUIN CATAPULT<small>Digital Chocolate · 12 ARCTIC STAGES · 2-PHASE ARCADE</small></div>
        <div class="pg-map-grid">
          ${data.stages.map((s, i) => `
            <div class="pg-node ${stageIdx === i ? 'active' : ''} ${s.boss ? 'boss' : ''}" data-st="${i}">
              #${s.id} ${s.boss ? 'BOSS' : 'STAGE'}<br/>
              <span style="color:#ffd45e;">${stars[s.id] ? '★'.repeat(stars[s.id]) : '☆'}</span> · ${s.bears}🐻
            </div>
          `).join('')}
        </div>
        <div class="pg-row" style="justify-content:space-between;">
          <div class="pg-row">
            <button class="pg-chip ${upgrades.fire ? 'active' : ''}" data-up="fire">🔥 Fire Ring</button>
            <button class="pg-chip ${upgrades.twins ? 'active' : ''}" data-up="twins">🐧 Twins</button>
            <button class="pg-chip ${upgrades.bounce ? 'active' : ''}" data-up="bounce">⚡ Bounce</button>
            <button class="pg-chip ${upgrades.extra ? 'active' : ''}" data-up="extra">+2 Penguins</button>
          </div>
          <button class="pg-btn primary" id="pg-start-btn">▶ 发射出发 PLAY</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-st]').forEach((n) => n.onclick = () => { stageIdx = Number(n.dataset.st); renderMenu(); });
    overlay.querySelectorAll('[data-up]').forEach((b) => b.onclick = () => { upgrades[b.dataset.up] = !upgrades[b.dataset.up]; renderMenu(); });
    overlay.querySelector('#pg-start-btn').onclick = startStage;
  }

  function renderPause() {
    overlay.innerHTML = `<div class="pg-modal-wrap"><div class="pg-card" style="text-align:center;">
      <h3>冰岛暂停 · PAUSED</h3>
      <div class="pg-row" style="justify-content:center;">
        <button class="pg-btn primary" id="pg-res">继续</button>
        <button class="pg-btn" id="pg-rst">重玩本关</button>
        <button class="pg-btn" id="pg-mn">返回地图</button>
      </div></div></div>`;
    overlay.querySelector('#pg-res').onclick = () => { state = diveActive ? 'diving' : 'catapult'; overlay.innerHTML = ''; };
    overlay.querySelector('#pg-rst').onclick = startStage;
    overlay.querySelector('#pg-mn').onclick = renderMenu;
  }

  function renderGameOver() {
    state = 'gameover';
    if (win) {
      const sCount = squad.length >= 3 ? 3 : (squad.length >= 1 ? 2 : 1);
      stars[curStage().id] = Math.max(stars[curStage().id] || 0, sCount);
      sound.play('win', 0.5);
    }
    overlay.innerHTML = `<div class="pg-modal-wrap"><div class="pg-card" style="text-align:center;">
      <h3 style="font-size:20px;">${win ? '🏆 击退北极熊!' : '❄️ 企鹅耗尽，再试一次!'}</h3>
      <p>得分：<b>${score}</b> · 过关企鹅：<b>${squad.length}</b></p>
      <div class="pg-row" style="justify-content:center;">
        ${win && stageIdx < 11 ? `<button class="pg-btn primary" id="pg-next">下一关</button>` : `<button class="pg-btn primary" id="pg-again">重新挑战</button>`}
        <button class="pg-btn" id="pg-menu">返回地图</button>
      </div></div></div>`;
    const nx = overlay.querySelector('#pg-next');
    if (nx) nx.onclick = () => { stageIdx++; startStage(); };
    const ag = overlay.querySelector('#pg-again');
    if (ag) ag.onclick = startStage;
    overlay.querySelector('#pg-menu').onclick = renderMenu;
  }

  function burst(x, y, col, n = 12) {
    for (let i = 0; i < n; i++) particles.push({ x, y, vx: (Math.random() - 0.5) * 240, vy: (Math.random() - 0.7) * 220, life: 0.45, col });
  }

  function step(dt) {
    const st = curStage();
    if (state === 'catapult') {
      ropeSwing += dt * 3.1;
      if (flying) {
        flying.x += flying.vx * dt;
        flying.y += flying.vy * dt;
        flying.vy += 320 * dt;
        if (fireRing && !fireRing.hit && Math.hypot(flying.x - fireRing.x, flying.y - fireRing.y) < fireRing.r) {
          fireRing.hit = true; flying.fire = true; score += 200; sound.play('firering', 0.5); burst(fireRing.x, fireRing.y, '#ff9f1c', 16);
        }
        cages.forEach((c) => {
          if (!c.freed && Math.hypot(flying.x - c.x, flying.y - c.y) < c.r + 12) {
            c.freed = true; squad.push({ fire: false }); score += 250; sound.play('cage', 0.5); burst(c.x, c.y, '#8ce0ff', 14);
          }
        });
        // Check ice cliff wall at x=470
        const gapTop = 180 - st.gapH / 2, gapBot = 180 + st.gapH / 2;
        if (flying.x >= 462 && flying.x <= 490 && (flying.y < gapTop || flying.y > gapBot)) {
          sound.play('hitwall', 0.5); burst(flying.x, flying.y, '#c8f0ff', 14); flying = null;
          if (leftToLaunch <= 0) enterDiving();
        } else if (flying.x > W + 15) {
          squad.push({ fire: flying.fire });
          if (upgrades.twins && squad.length < 10) squad.push({ fire: flying.fire });
          score += 150; flying = null;
          if (leftToLaunch <= 0) enterDiving();
        } else if (flying.y > H + 15) {
          flying = null;
          if (leftToLaunch <= 0) enterDiving();
        }
      }
    } else if (state === 'diving' && diveActive) {
      if (!diveActive.diving) {
        diveActive.x += diveActive.vx * dt;
        if (diveActive.x > W - 26 || diveActive.x < 26) diveActive.vx *= -1;
      } else {
        diveActive.x += diveActive.vx * dt;
        diveActive.y += diveActive.vy * dt;
        diveActive.vy += 420 * dt;
        for (let i = blocks.length - 1; i >= 0; i--) {
          const b = blocks[i];
          if (diveActive.x > b.x && diveActive.x < b.x + b.w && diveActive.y + 12 > b.y && diveActive.y - 12 < b.y + b.h) {
            b.hp -= diveActive.fire ? 2 : 1; score += 100;
            sound.play('explosion', 0.42); burst(b.x + b.w / 2, b.y + b.h / 2, '#d8f4ff', 10);
            if (b.hp <= 0) blocks.splice(i, 1);
            if (!diveActive.fire && diveActive.bounces < (upgrades.bounce ? 2 : 1)) {
              diveActive.bounces++; diveActive.vy = -260; diveActive.vx = (Math.random() - 0.5) * 140;
              sound.play('bounce', 0.4);
            }
          }
        }
        bears.forEach((b) => {
          if (b.alive && Math.hypot(diveActive.x - b.x, diveActive.y - b.y) < 32) {
            b.alive = false; score += 400; sound.play('bearhit', 0.55); burst(b.x, b.y, '#ffd45e', 18);
          }
        });
        if (bears.every((b) => !b.alive)) { win = true; renderGameOver(); return; }
        if (diveActive.y > H + 15) {
          diveIdx++;
          if (diveIdx >= squad.length) { win = false; renderGameOver(); return; }
          diveActive = { x: 30, y: 76, vx: 215, vy: 0, diving: false, bounces: 0, fire: squad[diveIdx].fire };
        }
      }
    }
    particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt; p.life -= dt; });
    particles = particles.filter((p) => p.life > 0);
  }

  function draw() {
    // Sunset Arctic sky
    const g = ctx.createLinearGradient(0, 0, 0, 220);
    g.addColorStop(0, '#ff9d2e'); g.addColorStop(1, '#ffe885');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 220);
    ctx.fillStyle = '#3899d1'; ctx.fillRect(0, 220, W, H - 220);

    const st = curStage();
    if (state === 'catapult' || (state === 'pause' && !diveActive)) {
      // Wall & gap
      const gapTop = 180 - st.gapH / 2, gapBot = 180 + st.gapH / 2;
      ctx.fillStyle = '#d4f1fc'; ctx.strokeStyle = '#6da9c9'; ctx.lineWidth = 3;
      ctx.fillRect(468, 0, 82, gapTop); ctx.strokeRect(468, 0, 82, gapTop);
      ctx.fillRect(468, gapBot, 82, H - gapBot); ctx.strokeRect(468, gapBot, 82, H - gapBot);

      if (fireRing) {
        ctx.strokeStyle = fireRing.hit ? '#ffd45e' : '#ff6a14'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.ellipse(fireRing.x, fireRing.y, 16, fireRing.r, 0, 0, Math.PI * 2); ctx.stroke();
      }
      cages.forEach((c) => {
        if (c.freed) return;
        ctx.strokeStyle = '#303c45'; ctx.lineWidth = 3;
        ctx.strokeRect(c.x - 16, c.y - 18, 32, 36);
        ctx.fillStyle = '#182026'; ctx.beginPath(); ctx.arc(c.x, c.y, 10, 0, Math.PI * 2); ctx.fill();
      });

      // Catapult & swing line
      const ang = -Math.PI * 0.34 + Math.sin(ropeSwing) * 0.32;
      ctx.strokeStyle = '#6e4724'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(105, 420); ctx.lineTo(105 + Math.cos(ang) * 58, 420 + Math.sin(ang) * 58); ctx.stroke();
      ctx.fillStyle = '#8a5d32'; ctx.fillRect(70, 420, 72, 22);
      if (!flying && leftToLaunch > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(105, 375); ctx.lineTo(105 + Math.cos(ang) * 90, 375 + Math.sin(ang) * 90); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#182026'; ctx.beginPath(); ctx.ellipse(105, 375, 13, 10, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (flying) {
        ctx.fillStyle = flying.fire ? '#ff7714' : '#182026';
        ctx.beginPath(); ctx.ellipse(flying.x, flying.y, 14, 10, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(flying.x, flying.y + 3, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(14,32,48,0.82)'; ctx.fillRect(0, 0, W, 32);
      ctx.fillStyle = '#ffd45e'; ctx.font = 'bold 12px monospace';
      ctx.fillText(`PHASE 1: CATAPULT   待发:${leftToLaunch}   已过墙:${squad.length}   [Space/Click] 发射`, 12, 20);
    } else {
      // Snow floor & fortress
      ctx.fillStyle = '#eef8fc'; ctx.fillRect(0, 452, W, 48);
      blocks.forEach((b) => {
        ctx.fillStyle = b.hp > 1 ? '#bfeaff' : '#e0f6ff'; ctx.strokeStyle = '#5c9fc2'; ctx.lineWidth = 2;
        ctx.fillRect(b.x, b.y, b.w, b.h); ctx.strokeRect(b.x, b.y, b.w, b.h);
      });
      bears.forEach((b) => {
        if (!b.alive) return;
        ctx.fillStyle = '#f8fcff'; ctx.strokeStyle = '#8fa9b8'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(b.x, b.y + 8, 17, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(b.x, b.y - 12, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#141a20'; ctx.fillRect(b.x - 5, b.y - 14, 3, 3); ctx.fillRect(b.x + 2, b.y - 14, 3, 3);
      });
      if (diveActive) {
        ctx.fillStyle = diveActive.fire ? '#ff6a14' : '#182026';
        ctx.beginPath(); ctx.ellipse(diveActive.x, diveActive.y, 13, diveActive.diving ? 16 : 10, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(diveActive.x, diveActive.y + 2, 7, 8, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(14,32,48,0.82)'; ctx.fillRect(0, 0, W, 32);
      ctx.fillStyle = '#a3f27e'; ctx.font = 'bold 12px monospace';
      ctx.fillText(`PHASE 2: DIVING   剩余企鹅:${squad.length - diveIdx}   北极熊:${bears.filter((b) => b.alive).length}   [Space/Click] 俯冲`, 12, 20);
    }

    particles.forEach((p) => { ctx.fillStyle = p.col; ctx.globalAlpha = Math.max(0, p.life * 2); ctx.fillRect(p.x - 3, p.y - 3, 6, 6); ctx.globalAlpha = 1; });
  }

  canvas.addEventListener('mousedown', () => {
    if (state === 'catapult') launchCatapult();
    else if (state === 'diving') triggerDive();
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (state === 'catapult') launchCatapult();
      else if (state === 'diving') triggerDive();
    } else if ((e.code === 'Escape' || e.code === 'KeyP') && (state === 'catapult' || state === 'diving')) {
      state = 'pause'; renderPause();
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) {
      state = diveActive ? 'diving' : 'catapult'; overlay.innerHTML = '';
    }
  });

  let last = performance.now();
  function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt); draw(); requestAnimationFrame(loop); }
  renderMenu();
  requestAnimationFrame(loop);
  return { getState: () => ({ state, stage: curStage().id, leftToLaunch, squad: squad.length, bearsAlive: bears.filter((b) => b.alive).length }) };
}

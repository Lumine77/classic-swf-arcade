// Test Subject Arena II (蓝色药水 3 第二部) — Native HTML5 1-4P pixel-art arena brawler.
// Uses all 8 authentic Nitrome fighters & 31 parsed XML RLE arena maps (with screen-wrap edges).
const W = 550, H = 550;

class SoundBank {
  constructor(base) { this.base = base; this.buf = {}; this.muted = false; this.ctx = null; this.last = {}; }
  async loadAll(map) {
    await Promise.all(Object.entries(map || {}).map(async ([k, f]) => {
      try {
        const r = await fetch(`${this.base}/${f}?v=1`);
        if (r.ok) this.buf[k] = await r.arrayBuffer();
      } catch {}
    }));
  }
  play(key, vol = 0.4, throttle = 65) {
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

export async function startBluePotion3({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="bp-screen"><div class="bp-logo">TEST SUBJECT ARENA II<small>蓝色药水 3 第二部 · LOADING...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/bp3_data.json?v=1').then((r) => r.json()),
    fetch('data/bp3_sounds.json?v=1').then((r) => r.json()),
  ]);

  const fImgs = {};
  await Promise.all([
    sound.loadAll(sndMap),
    ...data.fighters.map((f) => f.img ? loadImg(f.img).then((im) => { fImgs[f.id] = im; }) : Promise.resolve()),
  ]);

  let unlockAll = false;
  let state = 'menu'; // menu | play | pause | gameover
  let mode = '1p'; // 1p | 2p | brawl
  let levelIdx = 0;
  let p1Pick = 0, p2Pick = 1;
  let pickTurn = 1;
  let actors = [], bullets = [], particles = [];
  let keys = {};
  let winnerName = '';

  const themePalette = {
    lab: { bg: '#2b3328', solid: '#55614d', plat: '#8fa37f', wrap: '#49ccf5' },
    evil: { bg: '#302527', solid: '#634346', plat: '#a86a5e', wrap: '#f0a83a' },
    home: { bg: '#283630', solid: '#4b6b5d', plat: '#7eb59c', wrap: '#5ee3bd' },
    boss: { bg: '#24242b', solid: '#4f5461', plat: '#8590a6', wrap: '#f2c759' },
    city: { bg: '#262f36', solid: '#4d5d69', plat: '#8ca1b0', wrap: '#49ccf5' },
  };

  unlockBtn.onclick = () => {
    unlockAll = !unlockAll;
    unlockBtn.classList.toggle('active', unlockAll);
    unlockBtn.textContent = unlockAll ? '🔓 31 关全解锁' : '🔒 经典进度';
    if (state === 'menu') renderMenu();
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  const curLevel = () => data.levels[levelIdx % data.levels.length];

  function buildSolids(lv) {
    const gw = Math.min(lv.w || 36, 36), gh = Math.min(lv.h || 36, 36);
    const cw = W / gw, ch = H / gh;
    return (lv.cells || []).filter(([gx, gy]) => gx < gw && gy < gh).map(([gx, gy, k]) => ({
      x: gx * cw, y: gy * ch, w: cw + 0.5, h: ch + 0.5, k,
    }));
  }
  let solids = [];

  function spawnActor(slot, fIdx, x, y, isBot) {
    const f = data.fighters[fIdx % data.fighters.length];
    return {
      slot, f, x, y, vx: 0, vy: 0, dir: slot % 2 === 0 ? 1 : -1,
      hp: 100, maxHp: 100, lives: 3, onGround: false, cd: 0, hitFlash: 0, isBot, aiT: 0,
    };
  }

  function startMatch() {
    state = 'play'; overlay.innerHTML = '';
    const lv = curLevel();
    solids = buildSolids(lv);
    bullets = []; particles = [];
    actors = [
      spawnActor(0, p1Pick, 130, 140, false),
      spawnActor(1, p2Pick, 420, 140, mode !== '2p'),
    ];
    if (mode === 'brawl') {
      actors.push(spawnActor(2, (p1Pick + 2) % 8, 130, 320, true));
      actors.push(spawnActor(3, (p2Pick + 3) % 8, 420, 320, true));
    }
    sound.play('select', 0.45);
  }

  function renderMenu() {
    state = 'menu';
    overlay.innerHTML = `
      <div class="bp-screen">
        <div class="bp-row" style="justify-content:space-between;">
          <div class="bp-logo">TEST SUBJECT ARENA II<small>NITROME · 8 FIGHTERS · ${data.levels.length} XML ARENAS</small></div>
          <div class="bp-row">
            <button class="bp-chip ${mode === '1p' ? 'active' : ''}" data-m="1p">1P vs CPU</button>
            <button class="bp-chip ${mode === '2p' ? 'active' : ''}" data-m="2p">2P 同屏</button>
            <button class="bp-chip ${mode === 'brawl' ? 'active' : ''}" data-m="brawl">4 人大乱斗</button>
          </div>
        </div>

        <div class="bp-fighters">
          ${data.fighters.map((f, i) => `
            <div class="bp-fcard ${p1Pick === i ? 'p1' : (p2Pick === i ? 'p2' : '')}" data-f="${i}">
              <canvas width="48" height="48" data-thumb="${f.id}"></canvas>
              <b style="color:${f.color};">${f.name}</b>
              <div style="color:#9eb098;font-size:9px;">PWR ${f.power} · SPD ${f.speed}</div>
            </div>
          `).join('')}
        </div>

        <div class="bp-row" style="justify-content:space-between;">
          <div class="bp-row">
            <button class="bp-chip" id="bp-prev-lv">◀</button>
            <span style="font-size:12px;font-weight:700;color:#9be066;">${curLevel().name} (${curLevel().theme.toUpperCase()})</span>
            <button class="bp-chip" id="bp-next-lv">▶</button>
          </div>
          <button class="bp-btn primary" id="bp-start-btn">▶ ENTER ARENA</button>
        </div>
        <div style="font-size:10px;color:#9eb098;text-align:center;">
          点击选择 P1（蓝框）/ P2（橙框）角色 · 当前选定：${pickTurn === 1 ? 'P1' : 'P2'} · P1: WASD+Q/F · P2: 方向键+Enter
        </div>
      </div>`;

    // Render eagerly preloaded fighter sprites onto <canvas> (no late HTTP 403)
    overlay.querySelectorAll('canvas[data-thumb]').forEach((cv) => {
      const im = fImgs[cv.dataset.thumb];
      const g = cv.getContext('2d');
      g.imageSmoothingEnabled = false;
      if (im) {
        const sc = Math.min(44 / im.width, 44 / im.height);
        const w = im.width * sc, h = im.height * sc;
        g.drawImage(im, (48 - w) / 2, (48 - h) / 2, w, h);
      }
    });

    overlay.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { mode = b.dataset.m; renderMenu(); });
    overlay.querySelectorAll('[data-f]').forEach((c) => c.onclick = () => {
      const i = Number(c.dataset.f);
      if (pickTurn === 1) { p1Pick = i; pickTurn = 2; } else { p2Pick = i; pickTurn = 1; }
      sound.play('select', 0.35); renderMenu();
    });
    overlay.querySelector('#bp-prev-lv').onclick = () => { levelIdx = (levelIdx + data.levels.length - 1) % data.levels.length; renderMenu(); };
    overlay.querySelector('#bp-next-lv').onclick = () => { levelIdx = (levelIdx + 1) % data.levels.length; renderMenu(); };
    overlay.querySelector('#bp-start-btn').onclick = startMatch;
  }

  function renderPause() {
    overlay.innerHTML = `<div class="bp-modal-wrap"><div class="bp-card" style="text-align:center;">
      <h3>竞技暂停 · PAUSED</h3>
      <div class="bp-row" style="justify-content:center;">
        <button class="bp-btn primary" id="bp-res">继续</button>
        <button class="bp-btn" id="bp-rst">重开本场</button>
        <button class="bp-btn" id="bp-mn">返回选人</button>
      </div></div></div>`;
    overlay.querySelector('#bp-res').onclick = () => { state = 'play'; overlay.innerHTML = ''; };
    overlay.querySelector('#bp-rst').onclick = startMatch;
    overlay.querySelector('#bp-mn').onclick = renderMenu;
  }

  function renderGameOver() {
    state = 'gameover';
    sound.play('win', 0.5);
    overlay.innerHTML = `<div class="bp-modal-wrap"><div class="bp-card" style="text-align:center;">
      <h3 style="font-size:18px;">🏆 ${winnerName} WINS!</h3>
      <p>${curLevel().name} · 对战结束</p>
      <div class="bp-row" style="justify-content:center;">
        <button class="bp-btn primary" id="bp-again">再来一局</button>
        <button class="bp-btn" id="bp-menu">更换角色/地图</button>
      </div></div></div>`;
    overlay.querySelector('#bp-again').onclick = startMatch;
    overlay.querySelector('#bp-menu').onclick = renderMenu;
  }

  function fireBullet(a) {
    if (a.cd > 0 || a.lives <= 0) return;
    a.cd = Math.max(0.18, 0.44 - a.f.speed * 0.045);
    a.vx -= a.dir * 1.1; // signature Nitrome enzyme recoil!
    const spd = 8.5 + a.f.speed * 0.6;
    bullets.push({ owner: a.slot, col: a.f.color, x: a.x + a.dir * 14, y: a.y, vx: a.dir * spd, dmg: 12 + a.f.power * 3, life: 1.4 });
    sound.play('shoot', 0.3, 80);
  }

  function step(dt) {
    if (state !== 'play') return;
    for (const a of actors) {
      if (a.lives <= 0) continue;
      a.cd = Math.max(0, a.cd - dt);
      a.hitFlash = Math.max(0, a.hitFlash - dt);
      let mv = 0, jmp = false, sht = false;
      if (!a.isBot && a.slot === 0) {
        if (keys['KeyA']) mv -= 1;
        if (keys['KeyD']) mv += 1;
        if (keys['KeyW']) jmp = true;
        if (keys['KeyQ'] || keys['KeyF']) sht = true;
      } else if (!a.isBot && a.slot === 1) {
        if (keys['ArrowLeft']) mv -= 1;
        if (keys['ArrowRight']) mv += 1;
        if (keys['ArrowUp']) jmp = true;
        if (keys['Enter'] || keys['Slash']) sht = true;
      } else {
        a.aiT -= dt;
        const foe = actors.filter((o) => o !== a && o.lives > 0).sort((x, y) => Math.hypot(x.x - a.x, x.y - a.y) - Math.hypot(y.x - a.x, y.y - a.y))[0];
        if (foe) {
          if (Math.abs(foe.x - a.x) > 85) mv = Math.sign(foe.x - a.x);
          a.dir = Math.sign(foe.x - a.x) || 1;
          if (Math.abs(foe.y - a.y) < 34) sht = true;
          if (foe.y < a.y - 36 && a.onGround) jmp = true;
        }
      }
      if (mv) a.dir = mv;
      const spd = 2.6 + a.f.speed * 0.25;
      a.vx = a.vx * 0.72 + mv * spd * 0.28;
      if (jmp && a.onGround) { a.vy = -8.6; a.onGround = false; sound.play('jump', 0.25, 110); }
      a.vy = Math.min(10, a.vy + 0.42);

      // Horizontal + solid collisions + screen wrap!
      a.x += a.vx;
      if (a.x < 10) a.x = W - 12;
      if (a.x > W - 10) a.x = 12;
      for (const s of solids) {
        if (s.k !== 1) continue;
        if (a.x + 11 > s.x && a.x - 11 < s.x + s.w && a.y + 11 > s.y && a.y - 11 < s.y + s.h) {
          a.x = a.vx > 0 ? s.x - 11 : s.x + s.w + 11;
          a.vx = 0;
        }
      }
      // Vertical + platform landings + screen wrap
      a.y += a.vy;
      a.onGround = false;
      if (a.y < 10) a.y = H - 14;
      if (a.y > H - 10) a.y = 14;
      for (const s of solids) {
        if (s.k === 3) continue;
        if (a.x + 10 > s.x && a.x - 10 < s.x + s.w) {
          if (a.vy >= 0 && a.y + 12 > s.y && a.y - 4 < s.y + 6) {
            a.y = s.y - 12; a.vy = 0; a.onGround = true;
          } else if (s.k === 1 && a.vy < 0 && a.y - 12 < s.y + s.h && a.y > s.y) {
            a.y = s.y + s.h + 12; a.vy = 0;
          }
        }
      }
      if (sht) fireBullet(a);
    }

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx; b.life -= dt;
      if (b.x < 0) b.x = W;
      if (b.x > W) b.x = 0;
      let hit = b.life <= 0;
      if (!hit) {
        for (const s of solids) {
          if (s.k === 1 && b.x > s.x && b.x < s.x + s.w && b.y > s.y && b.y < s.y + s.h) { hit = true; break; }
        }
      }
      if (!hit) {
        for (const a of actors) {
          if (a.slot === b.owner || a.lives <= 0) continue;
          if (Math.hypot(a.x - b.x, a.y - b.y) < 15) {
            a.hp -= b.dmg; a.hitFlash = 0.16; a.vx += Math.sign(b.vx) * 4;
            sound.play('hit', 0.3, 80);
            for (let k = 0; k < 6; k++) particles.push({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 6, life: 0.3, col: b.col });
            if (a.hp <= 0) {
              a.lives--; sound.play('ko', 0.45);
              if (a.lives > 0) { a.hp = a.maxHp; a.x = 100 + Math.random() * 350; a.y = 90; }
            }
            hit = true; break;
          }
        }
      }
      if (hit) bullets.splice(i, 1);
    }

    particles.forEach((p) => { p.x += p.vx; p.y += p.vy; p.life -= dt; });
    particles = particles.filter((p) => p.life > 0);

    const alive = actors.filter((a) => a.lives > 0);
    if (alive.length <= 1) {
      winnerName = alive[0] ? `P${alive[0].slot + 1} ${alive[0].f.name}` : 'DRAW';
      renderGameOver();
    }
  }

  function draw() {
    const lv = curLevel();
    const pal = themePalette[lv.theme] || themePalette.lab;
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    for (let x = 0; x < W; x += 25) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 25) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    for (const s of solids) {
      ctx.fillStyle = s.k === 3 ? pal.wrap : (s.k === 2 ? pal.plat : pal.solid);
      ctx.fillRect(s.x, s.y, s.w, s.h);
      if (s.k === 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(s.x, s.y, s.w, 2);
      }
    }

    for (const a of actors) {
      if (a.lives <= 0) continue;
      ctx.save(); ctx.translate(a.x, a.y);
      if (a.dir < 0) ctx.scale(-1, 1);
      const im = fImgs[a.f.id];
      if (im) ctx.drawImage(im, -16, -16, 32, 32);
      else { ctx.fillStyle = a.f.color; ctx.fillRect(-10, -10, 20, 20); }
      ctx.restore();
      if (a.hitFlash > 0) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(a.x, a.y, 14, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#111'; ctx.fillRect(a.x - 14, a.y - 24, 28, 4);
      ctx.fillStyle = a.f.color; ctx.fillRect(a.x - 13, a.y - 23, 26 * clamp(a.hp / a.maxHp, 0, 1), 2);
    }

    bullets.forEach((b) => {
      ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, Math.PI * 2); ctx.fill();
    });
    particles.forEach((p) => {
      ctx.fillStyle = p.col; ctx.globalAlpha = clamp(p.life * 3, 0, 1); ctx.fillRect(p.x - 2, p.y - 2, 4, 4); ctx.globalAlpha = 1;
    });

    if (state === 'play' || state === 'pause') {
      ctx.fillStyle = 'rgba(16, 20, 14, 0.85)'; ctx.fillRect(0, 0, W, 30);
      actors.forEach((a, i) => {
        ctx.fillStyle = a.f.color; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left';
        ctx.fillText(`P${i + 1} ${a.f.name.slice(0, 6)} ♥${a.lives}`, 10 + i * 134, 19);
      });
    }
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (state === 'play' && (e.code === 'Escape' || e.code === 'KeyP')) { state = 'pause'; renderPause(); }
    else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { state = 'play'; overlay.innerHTML = ''; }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  let last = performance.now();
  function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt); draw(); requestAnimationFrame(loop); }
  renderMenu();
  requestAnimationFrame(loop);
  return { getState: () => ({ state, mode, level: curLevel().name, actors: actors.map((a) => ({ f: a.f.id, hp: a.hp, lives: a.lives })) }) };
}

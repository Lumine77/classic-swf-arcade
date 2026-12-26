import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 550, H = 400;

export async function startRaiden({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  wireLauncherChrome();
  const sfx = new SoundBank('assets/audio');
  audioBtn.onclick = () => {
    sfx.muted = !sfx.muted;
    audioBtn.textContent = sfx.muted ? '🔇 静音' : '🔊 音效开';
  };

  let state = 'title', maxPowerMode = false, level = 1, score = 0, killsInLvl = 0, bombFlash = 0;
  let ship = null, enemies = [], pBullets = [], eBullets = [], pickups = [], particles = [], boss = null;
  let spawnT = 0, stars = Array.from({ length: 65 }, () => ({ x: rand(0, W), y: rand(0, H), s: rand(30, 140), r: rand(1, 2.2) }));
  const keys = {}, justPressed = {};
  let mouseFollow = false, mx = W / 2, my = H - 65;

  unlockBtn.onclick = () => {
    maxPowerMode = !maxPowerMode;
    unlockBtn.textContent = maxPowerMode ? '⚡ 满级核弹机' : '🔒 经典模式';
    if (ship && maxPowerMode) { ship.power = 5; ship.bombs = 9; }
  };

  canvas.addEventListener('mousemove', (e) => {
    if (state !== 'play') return;
    const r = canvas.getBoundingClientRect();
    mx = (e.clientX - r.left) * (W / r.width);
    my = (e.clientY - r.top) * (H / r.height);
    mouseFollow = true;
  });
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    mouseFollow = false;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function startGame() {
    level = 1; score = 0; killsInLvl = 0; boss = null;
    enemies = []; pBullets = []; eBullets = []; pickups = []; particles = [];
    ship = { x: W / 2, y: H - 60, hp: 5, maxHp: 5, power: maxPowerMode ? 5 : 1, weapon: 'red', bombs: maxPowerMode ? 9 : 3, invuln: 1.5, fireCd: 0 };
    spawnT = 0.6;
    overlay.innerHTML = '';
    state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>RAIDEN FLASH · 雷电战机</h2>
        <div class="ag-sub">经典纵向弹幕射击 · 红散弹/蓝激光升级 · 全屏核弹清屏 · 星际战舰 BOSS</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="rd-go">PLAY IT · 起飞作战</button>
        </div>
        <div class="ag-hint">WASD / 方向键 / 鼠标操控战机自动连射 · Space / B 释放全屏核弹</div>
      </div>`;
    overlay.querySelector('#rd-go').onclick = startGame;
  }

  function boom(x, y, col = '#f97316', n = 10) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(40, 200);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.16, 0.42), col, r: rand(2, 5) });
    }
  }

  function triggerBomb() {
    if (!ship || ship.bombs <= 0) return;
    if (!maxPowerMode) ship.bombs -= 1;
    bombFlash = 0.55;
    eBullets = [];
    for (const e of enemies) e.hp -= 25;
    if (boss) boss.hp -= 35;
    sfx.play('boom', 0.6);
  }

  function step(dt) {
    for (const st of stars) { st.y += st.s * dt; if (st.y > H) { st.y = -4; st.x = rand(0, W); } }
    if (bombFlash > 0) bombFlash = Math.max(0, bombFlash - dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (state !== 'play') { for (const k in justPressed) delete justPressed[k]; return; }

    const s = ship;
    if (s.invuln > 0) s.invuln -= dt;
    if (s.fireCd > 0) s.fireCd -= dt;

    if (mouseFollow) {
      s.x = clamp(s.x + (mx - s.x) * Math.min(1, dt * 12), 18, W - 18);
      s.y = clamp(s.y + (my - s.y) * Math.min(1, dt * 12), 24, H - 22);
    } else {
      const dx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      const dy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
      s.x = clamp(s.x + dx * 290 * dt, 18, W - 18);
      s.y = clamp(s.y + dy * 290 * dt, 24, H - 22);
    }

    if (justPressed.Space || justPressed.KeyB) triggerBomb();
    for (const k in justPressed) delete justPressed[k];

    // Auto-fire
    if (s.fireCd <= 0) {
      s.fireCd = s.weapon === 'blue' ? 0.11 : 0.13;
      const pw = s.power;
      if (s.weapon === 'red') {
        const count = 1 + pw;
        for (let i = 0; i < count; i++) {
          const ang = -Math.PI / 2 + (i - (count - 1) / 2) * 0.13;
          pBullets.push({ x: s.x, y: s.y - 16, vx: Math.cos(ang) * 520, vy: Math.sin(ang) * 520, dmg: 1.5, col: '#fb7185', r: 3.5 });
        }
      } else {
        for (let i = 0; i < Math.min(4, pw); i++) {
          const ox = (i - (Math.min(4, pw) - 1) / 2) * 10;
          pBullets.push({ x: s.x + ox, y: s.y - 18, vx: 0, vy: -640, dmg: 2.1, col: '#38bdf8', r: 4 });
        }
      }
      sfx.play('shoot', 0.18, 90);
    }

    // Spawn waves or Boss
    if (!boss) {
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = clamp(0.95 - level * 0.1, 0.36, 0.95);
        const heavy = Math.random() < 0.25;
        enemies.push({
          x: rand(35, W - 35), y: -22, vx: rand(-40, 40), vy: heavy ? 70 : rand(105, 165),
          hp: (heavy ? 10 : 3) + level * 2, heavy, cd: rand(0.5, 1.3),
        });
      }
      if (killsInLvl >= 16 + level * 4) {
        boss = { x: W / 2, y: -50, targetY: 82, vx: 85 + level * 15, hp: 110 + level * 65, maxHp: 110 + level * 65, cd: 0.9, phase: 0 };
      }
    } else {
      if (boss.y < boss.targetY) boss.y += 65 * dt;
      else {
        boss.x += boss.vx * dt;
        if (boss.x < 75 || boss.x > W - 75) boss.vx *= -1;
        boss.cd -= dt;
        if (boss.cd <= 0) {
          boss.cd = clamp(0.85 - level * 0.08, 0.42, 0.85);
          boss.phase += 1;
          const n = 7 + level * 2;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + boss.phase * 0.25;
            eBullets.push({ x: boss.x, y: boss.y + 16, vx: Math.cos(a) * 165, vy: Math.sin(a) * 165, r: 4.5, col: '#f43f5e' });
          }
        }
      }
    }

    // Player bullets
    for (let i = pBullets.length - 1; i >= 0; i--) {
      const b = pBullets[i]; b.x += b.vx * dt; b.y += b.vy * dt;
      let hit = b.y < -20 || b.x < -20 || b.x > W + 20;
      for (const e of enemies) {
        if (Math.hypot(b.x - e.x, b.y - e.y) < (e.heavy ? 24 : 16)) { e.hp -= b.dmg; hit = true; boom(b.x, b.y, b.col, 3); break; }
      }
      if (!hit && boss && Math.abs(b.x - boss.x) < 58 && Math.abs(b.y - boss.y) < 32) {
        boss.hp -= b.dmg; hit = true; boom(b.x, b.y, '#fde047', 3);
      }
      if (hit) pBullets.splice(i, 1);
    }

    // Enemies update
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.x = clamp(e.x + e.vx * dt, 20, W - 20); e.y += e.vy * dt;
      e.cd -= dt;
      if (e.cd <= 0 && e.y > 20 && e.y < H - 80) {
        e.cd = e.heavy ? 1.0 : 1.5;
        const a = Math.atan2(s.y - e.y, s.x - e.x);
        eBullets.push({ x: e.x, y: e.y + 10, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185, r: 4, col: '#fb923c' });
      }
      if (e.hp <= 0) {
        score += e.heavy ? 300 : 100; killsInLvl += 1;
        boom(e.x, e.y, '#f97316', e.heavy ? 14 : 8); sfx.play('boom', 0.35, 70);
        if (Math.random() < (e.heavy ? 0.55 : 0.14)) {
          const kinds = ['R', 'B', 'H', 'X'];
          pickups.push({ x: e.x, y: e.y, kind: kinds[Math.floor(Math.random() * kinds.length)] });
        }
        enemies.splice(i, 1);
      } else if (e.y > H + 30) enemies.splice(i, 1);
    }

    // Boss defeat
    if (boss && boss.hp <= 0) {
      score += 2000 * level;
      boom(boss.x, boss.y, '#fde047', 30); sfx.play('win', 0.55);
      boss = null; level += 1; killsInLvl = 0; eBullets = [];
    }

    // Enemy bullets & pickups
    for (let i = eBullets.length - 1; i >= 0; i--) {
      const b = eBullets[i]; b.x += b.vx * dt; b.y += b.vy * dt;
      if (s.invuln <= 0 && Math.hypot(b.x - s.x, b.y - s.y) < 12) {
        s.hp -= 1; s.invuln = 1.4; s.power = Math.max(1, s.power - 1);
        boom(s.x, s.y, '#ef4444', 14); sfx.play('hit', 0.5);
        eBullets.splice(i, 1);
        if (s.hp <= 0) {
          state = 'over'; sfx.play('lose', 0.55);
          overlay.innerHTML = `<div class="ag-panel"><h2>GAME OVER · 战机坠毁</h2><div class="ag-sub">到达 Level ${level} · 最终得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="rd-re">再次出击</button><button class="ag-btn" id="rd-home">返回标题</button></div></div>`;
          overlay.querySelector('#rd-re').onclick = startGame;
          overlay.querySelector('#rd-home').onclick = showTitle;
          return;
        }
        continue;
      }
      if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) eBullets.splice(i, 1);
    }

    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i]; pk.y += 90 * dt;
      if (Math.hypot(pk.x - s.x, pk.y - s.y) < 24) {
        if (pk.kind === 'R') { s.weapon = 'red'; s.power = Math.min(5, s.power + 1); }
        else if (pk.kind === 'B') { s.weapon = 'blue'; s.power = Math.min(5, s.power + 1); }
        else if (pk.kind === 'H') s.hp = Math.min(s.maxHp, s.hp + 1);
        else s.bombs = Math.min(9, s.bombs + 1);
        score += 200; sfx.play('coin', 0.45);
        pickups.splice(i, 1);
      } else if (pk.y > H + 20) pickups.splice(i, 1);
    }
  }

  function draw() {
    ctx.fillStyle = '#070b14'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#cbd5e1';
    for (const st of stars) ctx.fillRect(st.x, st.y, st.r, st.r);

    for (const pk of pickups) {
      ctx.fillStyle = pk.kind === 'R' ? '#ef4444' : pk.kind === 'B' ? '#38bdf8' : pk.kind === 'H' ? '#22c55e' : '#eab308';
      ctx.beginPath(); ctx.arc(pk.x, pk.y, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '900 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(pk.kind, pk.x, pk.y + 4);
    }

    for (const e of enemies) {
      ctx.fillStyle = e.heavy ? '#b91c1c' : '#ea580c';
      ctx.beginPath(); ctx.moveTo(e.x, e.y + 14); ctx.lineTo(e.x - (e.heavy ? 22 : 13), e.y - 12); ctx.lineTo(e.x + (e.heavy ? 22 : 13), e.y - 12); ctx.closePath(); ctx.fill();
    }

    if (boss) {
      ctx.fillStyle = '#475569'; ctx.fillRect(boss.x - 58, boss.y - 24, 116, 44);
      ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(boss.x, boss.y, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111827'; ctx.fillRect(boss.x - 58, boss.y - 36, 116, 7);
      ctx.fillStyle = '#f97316'; ctx.fillRect(boss.x - 58, boss.y - 36, 116 * clamp(boss.hp / boss.maxHp, 0, 1), 7);
    }

    if (ship) {
      ctx.save();
      if (ship.invuln > 0 && Math.floor(ship.invuln * 14) % 2 === 0) ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.moveTo(ship.x, ship.y - 18); ctx.lineTo(ship.x - 16, ship.y + 14); ctx.lineTo(ship.x, ship.y + 7); ctx.lineTo(ship.x + 16, ship.y + 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = ship.weapon === 'red' ? '#ef4444' : '#38bdf8';
      ctx.fillRect(ship.x - 3, ship.y - 8, 6, 14);
      ctx.restore();
    }

    for (const b of pBullets) { ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }
    for (const b of eBullets) { ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }
    for (const p of particles) { ctx.fillStyle = p.col; ctx.fillRect(p.x - 2, p.y - 2, p.r, p.r); }
    if (bombFlash > 0) { ctx.fillStyle = `rgba(255,255,255,${bombFlash})`; ctx.fillRect(0, 0, W, H); }

    // Authentic Raiden Flash HUD
    if (ship) {
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left';
      ctx.fillText(`Blood: ${'|'.repeat(Math.max(0, ship.hp))}`, 10, 20);
      ctx.fillStyle = '#fde047'; ctx.fillText(`Power: ${'|'.repeat(ship.power)}  Bomb: ${ship.bombs}`, 10, 36);
      ctx.fillStyle = '#fb7185'; ctx.textAlign = 'right';
      ctx.fillText(`Score: ${score}  Level: ${level}`, W - 10, 20);
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, level, score, hp: ship?.hp }), showTitle };
}

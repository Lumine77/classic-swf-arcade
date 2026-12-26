import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 600, H = 450;

const STAGE_LEN = 2600;
const PLATFORMS = [
  { x: 0, y: 380, w: 720 },
  { x: 180, y: 290, w: 190 }, { x: 430, y: 230, w: 160 },
  // Bridge 1
  { x: 740, y: 360, w: 320, bridge: true },
  { x: 1080, y: 380, w: 560 },
  { x: 1180, y: 280, w: 180 }, { x: 1410, y: 220, w: 170 },
  // Bridge 2
  { x: 1660, y: 350, w: 260, bridge: true },
  { x: 1940, y: 380, w: 700 },
  { x: 2040, y: 285, w: 190 },
];

export async function startContra({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', twoP = false, thirtyLives = false;
  let camX = 0, score = 0, players = [], enemies = [], bullets = [], capsules = [], drops = [], particles = [], boss = null;
  let spawnTimer = 0, capsuleTimer = 0;
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    thirtyLives = !thirtyLives;
    unlockBtn.textContent = thirtyLives ? '⭐ 30命秘籍' : '🔒 3命经典';
    if (thirtyLives) players.forEach((p) => { p.lives = Math.max(p.lives, 30); });
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function makeHero(num, x) {
    return {
      num, x, y: 260, vx: 0, vy: 0, facing: 1, onGround: false, prone: false, dropT: 0,
      lives: thirtyLives ? 30 : 3, invuln: 2.0, weapon: 'R', fireCd: 0,
      col: num === 1 ? '#2563eb' : '#dc2626', band: num === 1 ? '#fca5a5' : '#93c5fd',
    };
  }

  function startGame(is2P) {
    twoP = is2P; camX = 0; score = 0;
    players = [makeHero(1, 90)];
    if (twoP) players.push(makeHero(2, 130));
    enemies = []; bullets = []; capsules = []; drops = []; particles = [];
    // Static bunkers & snipers
    for (let x = 360; x < 2150; x += 260) {
      enemies.push({ kind: 'turret', x, y: 368, hp: 3, cd: 1.5, active: false });
      enemies.push({ kind: 'sniper', x: x + 130, y: 280, hp: 1, cd: 1.2, active: false });
    }
    boss = { x: 2470, y: 240, hp: 85, maxHp: 85, t1Hp: 22, t2Hp: 22, cd: 1.1 };
    spawnTimer = 1.4; capsuleTimer = 4.0;
    overlay.innerHTML = '';
    state = 'play';
    sfx.play('win', 0.35);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>CONTRA · 魂斗罗双打经典版</h2>
        <div class="ag-sub">丛林大桥突击 · 八方向射击 · S/M/L/F 弹药飞囊 · 关底要塞核心</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="ct-1p">1 PLAYER 单人闯关</button>
          <button class="ag-btn amber" id="ct-2p">2 PLAYERS 双人并肩</button>
        </div>
        <div class="ag-hint">1P: WASD 移动瞄准 · J 射击 · K 跳跃 | 2P: 方向键 + 1 射击 + 2 跳跃</div>
      </div>`;
    overlay.querySelector('#ct-1p').onclick = () => startGame(false);
    overlay.querySelector('#ct-2p').onclick = () => startGame(true);
  }

  function boom(x, y, col = '#f97316', n = 10) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(40, 190);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.18, 0.45), col, r: rand(2, 5) });
    }
  }

  function killHero(p) {
    if (p.invuln > 0) return;
    p.lives -= 1;
    p.weapon = 'R';
    sfx.play('boom', 0.45);
    boom(p.x, p.y - 18, '#ef4444', 14);
    if (p.lives > 0) {
      p.x = Math.max(camX + 60, p.x - 40);
      p.y = 140; p.vy = 0; p.invuln = 2.4;
    }
  }

  function shootHero(p, ax, ay) {
    const rof = p.weapon === 'M' ? 0.1 : p.weapon === 'S' ? 0.2 : 0.16;
    if (p.fireCd > 0) return;
    p.fireCd = rof;
    const baseAng = Math.atan2(ay, ax);
    const sx = p.x + ax * 14, sy = p.y - (p.prone ? 10 : 24) + ay * 8;
    if (p.weapon === 'S') {
      [-0.28, -0.14, 0, 0.14, 0.28].forEach((off) => {
        const a = baseAng + off;
        bullets.push({ friendly: true, x: sx, y: sy, vx: Math.cos(a) * 480, vy: Math.sin(a) * 480, dmg: 1.2, r: 4.5, col: '#fca5a5', life: 1.2 });
      });
    } else if (p.weapon === 'L') {
      bullets.push({ friendly: true, x: sx, y: sy, vx: Math.cos(baseAng) * 620, vy: Math.sin(baseAng) * 620, dmg: 3.5, r: 5, col: '#38bdf8', life: 1.1, pierce: true });
    } else if (p.weapon === 'F') {
      bullets.push({ friendly: true, x: sx, y: sy, vx: Math.cos(baseAng) * 380, vy: Math.sin(baseAng) * 380, dmg: 2.4, r: 7, col: '#f97316', life: 1.4, wave: true, t: 0 });
    } else {
      bullets.push({ friendly: true, x: sx, y: sy, vx: Math.cos(baseAng) * 520, vy: Math.sin(baseAng) * 520, dmg: p.weapon === 'M' ? 1.5 : 1.1, r: 4, col: '#fef08a', life: 1.2 });
    }
    sfx.play('shoot', 0.32, 55);
  }

  function step(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (state !== 'play') {
      for (const k in justPressed) delete justPressed[k];
      return;
    }

    const alive = players.filter((p) => p.lives > 0);
    if (!alive.length) {
      state = 'over';
      sfx.play('lose', 0.55);
      overlay.innerHTML = `<div class="ag-panel"><h2>GAME OVER · 任务失败</h2><div class="ag-sub">总得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="ct-re">重新挑战</button><button class="ag-btn" id="ct-home">返回标题</button></div></div>`;
      overlay.querySelector('#ct-re').onclick = () => startGame(twoP);
      overlay.querySelector('#ct-home').onclick = showTitle;
      return;
    }

    for (const p of alive) {
      if (p.invuln > 0) p.invuln -= dt;
      if (p.fireCd > 0) p.fireCd -= dt;
      if (p.dropT > 0) p.dropT -= dt;

      const c = p.num === 1 ? {
        l: keys.KeyA, r: keys.KeyD, u: keys.KeyW, d: keys.KeyS,
        fire: keys.KeyJ, jmp: justPressed.KeyK || justPressed.Space,
      } : {
        l: keys.ArrowLeft, r: keys.ArrowRight, u: keys.ArrowUp, d: keys.ArrowDown,
        fire: keys.Digit1 || keys.Numpad1, jmp: justPressed.Digit2 || justPressed.Numpad2,
      };

      const mx = (c.r ? 1 : 0) - (c.l ? 1 : 0);
      if (mx !== 0) p.facing = mx;
      p.prone = c.d && p.onGround && mx === 0;
      p.vx = p.prone ? 0 : mx * 175;

      if (c.jmp && p.onGround) {
        if (c.d && p.y < 370) { p.dropT = 0.25; p.onGround = false; }
        else { p.vy = -445; p.onGround = false; sfx.play('jump', 0.3); }
      }

      const prevY = p.y;
      p.vy += 1120 * dt;
      p.x = clamp(p.x + p.vx * dt, camX + 16, Math.min(STAGE_LEN - 135, camX + W - 16));
      p.y += p.vy * dt;
      p.onGround = false;

      for (const pl of PLATFORMS) {
        if (p.dropT > 0 && pl.y < 375) continue;
        if (p.vy >= 0 && p.x + 8 > pl.x && p.x - 8 < pl.x + pl.w && prevY <= pl.y + 4 && p.y >= pl.y) {
          p.y = pl.y; p.vy = 0; p.onGround = true; break;
        }
      }
      if (p.y > H + 30) killHero(p);

      // 8-direction aiming
      let ax = mx !== 0 ? mx : (c.u || (c.d && !p.onGround) ? 0 : p.facing);
      let ay = c.u ? -1 : (c.d && !p.prone ? 1 : 0);
      if (ax === 0 && ay === 0) ax = p.facing;
      if (c.fire) shootHero(p, ax, ay);

      // Pick up weapon drops
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        if (Math.abs(d.x - p.x) < 24 && Math.abs(d.y - (p.y - 16)) < 26) {
          p.weapon = d.type;
          score += 500;
          sfx.play('coin', 0.5);
          drops.splice(i, 1);
        }
      }
    }
    for (const k in justPressed) delete justPressed[k];

    const leadX = Math.max(...alive.map((p) => p.x));
    camX = Math.max(camX, clamp(leadX - 240, 0, STAGE_LEN - W));

    // Spawn running troopers & flying weapon capsules
    spawnTimer -= dt;
    if (spawnTimer <= 0 && camX < STAGE_LEN - W - 80) {
      spawnTimer = rand(1.4, 2.3);
      enemies.push({ kind: 'runner', x: camX + W + 20, y: 380, vx: -120, hp: 1, cd: 99, active: true });
    }
    capsuleTimer -= dt;
    if (capsuleTimer <= 0 && camX < STAGE_LEN - W - 120) {
      capsuleTimer = 7.5;
      const types = ['S', 'M', 'L', 'F'];
      capsules.push({ x: camX - 20, y: 115, baseY: 115, t: 0, type: types[Math.floor(Math.random() * types.length)] });
    }

    for (let i = capsules.length - 1; i >= 0; i--) {
      const c = capsules[i];
      c.t += dt; c.x += 135 * dt; c.y = c.baseY + Math.sin(c.t * 4.5) * 34;
      if (c.x > camX + W + 40) capsules.splice(i, 1);
    }
    for (const d of drops) {
      d.vy += 600 * dt; d.y += d.vy * dt;
      for (const pl of PLATFORMS) if (d.x > pl.x && d.x < pl.x + pl.w && d.y >= pl.y - 8) { d.y = pl.y - 8; d.vy = 0; }
    }

    // Enemies update
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.x < camX - 50) { enemies.splice(i, 1); continue; }
      if (e.x < camX + W + 30) e.active = true;
      if (!e.active) continue;
      if (e.kind === 'runner') {
        e.x += e.vx * dt;
        for (const p of alive) if (Math.abs(p.x - e.x) < 18 && Math.abs((p.y - 18) - (e.y - 16)) < 24) killHero(p);
      } else {
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd = e.kind === 'turret' ? 1.55 : 1.75;
          const tgt = alive[0];
          const a = Math.atan2((tgt.y - 18) - (e.y - 14), tgt.x - e.x);
          bullets.push({ friendly: false, x: e.x, y: e.y - 14, vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, r: 4, col: '#f43f5e', life: 2.5 });
        }
      }
    }

    // Boss Fortress Wall
    if (camX >= STAGE_LEN - W - 30 && boss.hp > 0) {
      boss.cd -= dt;
      if (boss.cd <= 0) {
        boss.cd = 1.1;
        const tgt = alive[0];
        if (boss.t1Hp > 0) {
          const a = Math.atan2((tgt.y - 18) - 270, tgt.x - (boss.x - 16));
          bullets.push({ friendly: false, x: boss.x - 16, y: 270, vx: Math.cos(a) * 240, vy: Math.sin(a) * 240, r: 5, col: '#f97316', life: 2.5 });
        }
        if (boss.t2Hp > 0) {
          bullets.push({ friendly: false, x: boss.x - 16, y: 215, vx: -220, vy: rand(-70, 50), r: 6, col: '#fb7185', life: 2.5 });
        }
      }
    }

    // Bullets collision
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.life -= dt;
      if (b.wave) { b.t += dt; b.y += Math.sin(b.t * 24) * 140 * dt; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      let kill = b.life <= 0 || b.x < camX - 40 || b.x > camX + W + 40;
      if (b.friendly) {
        for (let ci = capsules.length - 1; ci >= 0; ci--) {
          const c = capsules[ci];
          if (Math.hypot(b.x - c.x, b.y - c.y) < 18) {
            drops.push({ type: c.type, x: c.x, y: c.y, vy: -140 });
            boom(c.x, c.y, '#fef08a', 8);
            sfx.play('boom', 0.35);
            capsules.splice(ci, 1);
            if (!b.pierce) kill = true;
          }
        }
        for (let ei = enemies.length - 1; ei >= 0; ei--) {
          const e = enemies[ei];
          if (Math.abs(b.x - e.x) < 18 && Math.abs(b.y - (e.y - 16)) < 22) {
            e.hp -= b.dmg;
            if (!b.pierce) kill = true;
            if (e.hp <= 0) { score += 150; boom(e.x, e.y - 16, '#f97316', 10); sfx.play('boom', 0.35); enemies.splice(ei, 1); }
            break;
          }
        }
        // Hit Boss
        if (boss.hp > 0 && Math.abs(b.x - boss.x) < 38 && b.y > 190 && b.y < 380) {
          if (b.y > 295) boss.hp -= b.dmg;
          else if (b.y > 245 && boss.t1Hp > 0) boss.t1Hp -= b.dmg;
          else if (boss.t2Hp > 0) boss.t2Hp -= b.dmg;
          else boss.hp -= b.dmg * 0.6;
          boom(b.x, b.y, '#fef08a', 4);
          if (!b.pierce) kill = true;
          if (boss.hp <= 0) {
            score += 5000;
            boom(boss.x, 310, '#f97316', 32);
            sfx.play('win', 0.6);
            state = 'win';
            overlay.innerHTML = `<div class="ag-panel"><h2>STAGE 1 CLEAR · 要塞摧毁!</h2><div class="ag-sub">经典第一关丛林要塞核弹心已爆破 · 最终得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="ct-again">再打一局</button><button class="ag-btn" id="ct-home">返回标题</button></div></div>`;
            overlay.querySelector('#ct-again').onclick = () => startGame(twoP);
            overlay.querySelector('#ct-home').onclick = showTitle;
          }
        }
      } else {
        for (const p of alive) {
          const hh = p.prone ? 14 : 32;
          if (Math.abs(b.x - p.x) < 12 && b.y > p.y - hh && b.y < p.y) {
            killHero(p); kill = true; break;
          }
        }
      }
      if (kill) bullets.splice(i, 1);
    }
  }

  function draw() {
    // Classic NES Jungle sky + sea + cliff
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1e3a5f'; ctx.fillRect(0, 385, W, 65);
    // Distant jungle trees
    for (let x = -((camX * 0.4) % 90); x < W + 60; x += 90) {
      ctx.fillStyle = '#14532d';
      ctx.beginPath(); ctx.arc(x + 25, 195, 42, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#166534';
      ctx.fillRect(x + 15, 220, 20, 165);
    }

    // Platforms
    for (const pl of PLATFORMS) {
      const sx = pl.x - camX;
      if (sx + pl.w < -20 || sx > W + 20) continue;
      ctx.fillStyle = pl.bridge ? '#991b1b' : '#15803d';
      ctx.fillRect(sx, pl.y, pl.w, 12);
      ctx.fillStyle = pl.bridge ? '#450a0a' : '#573b24';
      ctx.fillRect(sx, pl.y + 12, pl.w, pl.bridge ? 10 : 60);
    }

    // Boss Fortress Wall
    const bx = boss.x - camX;
    if (bx < W + 80) {
      ctx.fillStyle = '#475569'; ctx.fillRect(bx - 28, 175, 95, 205);
      ctx.fillStyle = boss.t1Hp > 0 ? '#ef4444' : '#1e293b'; ctx.fillRect(bx - 34, 260, 22, 18);
      ctx.fillStyle = boss.t2Hp > 0 ? '#ef4444' : '#1e293b'; ctx.fillRect(bx - 34, 208, 22, 18);
      // Glowing Red Core
      ctx.fillStyle = boss.hp > 0 ? '#dc2626' : '#0f172a';
      ctx.beginPath(); ctx.arc(bx - 12, 338, 20, 0, Math.PI * 2); ctx.fill();
      if (boss.hp > 0) {
        ctx.fillStyle = '#111827'; ctx.fillRect(bx - 42, 155, 84, 8);
        ctx.fillStyle = '#f97316'; ctx.fillRect(bx - 42, 155, 84 * clamp(boss.hp / boss.maxHp, 0, 1), 8);
      }
    }

    // Flying capsules & weapon drops
    for (const c of capsules) {
      const sx = c.x - camX;
      ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.ellipse(sx, c.y, 16, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(c.type, sx, c.y + 4);
    }
    for (const d of drops) {
      const sx = d.x - camX;
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(sx - 12, d.y - 10, 24, 18);
      ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 2; ctx.strokeRect(sx - 12, d.y - 10, 24, 18);
      ctx.fillStyle = '#dc2626'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(d.type, sx, d.y + 4);
    }

    // Enemies
    for (const e of enemies) {
      const sx = e.x - camX;
      if (sx < -30 || sx > W + 30) continue;
      if (e.kind === 'turret') {
        ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.arc(sx, e.y - 10, 14, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(sx, e.y - 10, 6, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = e.kind === 'runner' ? '#16a34a' : '#b91c1c';
        ctx.fillRect(sx - 8, e.y - 30, 16, 26);
        ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(sx, e.y - 34, 6, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Players
    for (const p of players) {
      if (p.lives <= 0) continue;
      const sx = p.x - camX;
      ctx.save();
      if (p.invuln > 0 && Math.floor(p.invuln * 14) % 2 === 0) ctx.globalAlpha = 0.45;
      ctx.translate(sx, p.y);
      ctx.scale(p.facing, 1);
      if (p.prone) {
        ctx.fillStyle = p.col; ctx.fillRect(-16, -12, 30, 10);
        ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(12, -11, 5, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = p.col; ctx.fillRect(-8, -28, 16, 24);
        ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(0, -34, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = p.band; ctx.fillRect(-7, -38, 14, 3);
        ctx.fillStyle = '#e2e8f0'; ctx.fillRect(4, -24, 15, 4);
      }
      ctx.restore();
    }

    for (const b of bullets) {
      ctx.fillStyle = b.col;
      ctx.beginPath(); ctx.arc(b.x - camX, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    }
    for (const pt of particles) {
      ctx.fillStyle = pt.col;
      ctx.beginPath(); ctx.arc(pt.x - camX, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
    }

    // HUD
    ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(0, 0, W, 34);
    ctx.fillStyle = '#fca5a5'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    const p1 = players[0];
    ctx.fillText(`1P 命:${p1 ? p1.lives : 0} 弹:[${p1 ? p1.weapon : 'R'}]   SCORE ${score}`, 12, 22);
    if (players[1]) {
      ctx.fillStyle = '#93c5fd'; ctx.textAlign = 'right';
      ctx.fillText(`2P 命:${players[1].lives} 弹:[${players[1].weapon}]`, W - 12, 22);
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, score, camX: Math.round(camX), bossHp: boss?.hp }), showTitle };
}

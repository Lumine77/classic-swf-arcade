import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 600, H = 400, FLOOR = 336;
const MISSIONS = [
  { name: 'MISSION 1 · 战火丛林', sky: '#243440', ground: '#6b573b', bossName: 'R-SHOBU 武装直升机', bossHp: 120 },
  { name: 'MISSION 2 · 沙漠基地', sky: '#5c3c24', ground: '#a67b4b', bossName: 'IRON NOKANA 重型战车', bossHp: 165 },
  { name: 'MISSION 3 · 钢铁要塞', sky: '#1d1e26', ground: '#4a4e57', bossName: 'HI-DO 终极堡垒', bossHp: 220 },
];

export async function startMetalSlug({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', mIdx = 0, camX = 0, stageLen = 2100, score = 0, powCount = 0, infiniteAmmo = false;
  let player = null, tank = null, enemies = [], pows = [], crates = [], bullets = [], bombs = [], particles = [], boss = null;
  let banner = '', bannerT = 0;
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    infiniteAmmo = !infiniteAmmo;
    unlockBtn.textContent = infiniteAmmo ? '⚡ 无限弹药手雷' : '🔒 经典模式';
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function startMission(idx) {
    mIdx = idx; camX = 0;
    const m = MISSIONS[mIdx];
    player = { x: 80, y: FLOOR, vy: 0, facing: 1, hp: 100, maxHp: 100, lives: 3, invuln: 1.5, weapon: 'PISTOL', ammo: 999, grenades: 10, fireCd: 0, inTank: false };
    tank = { x: 760, y: FLOOR, hp: 150, maxHp: 150, alive: true, cannonCd: 0 };
    enemies = []; pows = []; crates = []; bullets = []; bombs = []; particles = [];
    for (let x = 280; x < 1760; x += 155) {
      const kind = x % 310 === 0 ? 'tank' : (x % 3 === 0 ? 'bazooka' : 'soldier');
      enemies.push({ kind, x, y: FLOOR, hp: kind === 'tank' ? 18 : (kind === 'bazooka' ? 5 : 3), cd: rand(0.9, 1.8), facing: -1 });
    }
    const pool = ['H', 'S', 'R'];
    for (let i = 0; i < 4; i++) {
      pows.push({ x: 380 + i * 370, y: FLOOR, freed: false, reward: pool[i % pool.length] });
    }
    boss = { x: 1940, y: FLOOR - 95, hp: m.bossHp, maxHp: m.bossHp, cd: 1.1, dir: 1 };
    banner = `${m.name} · START!`; bannerT = 1.5;
    overlay.innerHTML = '';
    state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>METAL SLUG · 合金弹头</h2>
        <div class="ag-sub">3 大热血战役 · H 重机枪 / S 霰弹 / R 火箭筒 · SV-001 合金战车</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="ms-go">MISSION 1 START!</button>
        </div>
        <div class="ag-hint">A/D 移动 · W 仰射 · K/Space 跳 · J 射击 · L/G 投掷手雷 · E 上下战车</div>
      </div>`;
    overlay.querySelector('#ms-go').onclick = () => { score = 0; powCount = 0; startMission(0); };
  }

  function boom(x, y, col = '#f97316', n = 12) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(40, 210);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.18, 0.45), col, r: rand(2, 6) });
    }
  }

  function firePlayer() {
    const p = player;
    if (p.fireCd > 0) return;
    const up = keys.KeyW || keys.ArrowUp;
    const ax = up ? 0 : p.facing, ay = up ? -1 : 0;
    const sx = p.x + ax * 18, sy = p.y - 22 + ay * 12;

    if (p.inTank) {
      p.fireCd = 0.09;
      bullets.push({ friendly: true, x: sx, y: sy - 8, vx: ax * 560, vy: ay * 560 + rand(-25, 25), dmg: 2.2, r: 4, col: '#fde047', life: 1.2 });
      sfx.play('shoot', 0.35, 50);
      return;
    }

    if (p.weapon === 'H') {
      p.fireCd = 0.08;
      bullets.push({ friendly: true, x: sx, y: sy, vx: ax * 560 + rand(-25, 25), vy: ay * 560 + rand(-30, 30), dmg: 2.0, r: 4, col: '#fde047', life: 1.1 });
    } else if (p.weapon === 'S') {
      p.fireCd = 0.42;
      for (let i = -2; i <= 2; i++) {
        const ang = Math.atan2(ay, ax) + i * 0.1;
        bullets.push({ friendly: true, x: sx, y: sy, vx: Math.cos(ang) * 440, vy: Math.sin(ang) * 440, dmg: 3.4, r: 6, col: '#fb923c', life: 0.35 });
      }
    } else if (p.weapon === 'R') {
      p.fireCd = 0.36;
      bullets.push({ friendly: true, x: sx, y: sy, vx: ax * 410, vy: ay * 410, dmg: 8.5, r: 7, col: '#ef4444', life: 1.3, boom: true });
    } else {
      p.fireCd = 0.17;
      bullets.push({ friendly: true, x: sx, y: sy, vx: ax * 500, vy: ay * 500, dmg: 1.8, r: 3.5, col: '#fef08a', life: 1.1 });
    }
    if (p.weapon !== 'PISTOL' && !infiniteAmmo) {
      p.ammo -= 1;
      if (p.ammo <= 0) { p.weapon = 'PISTOL'; p.ammo = 999; }
    }
    sfx.play(p.weapon === 'R' ? 'boom' : 'shoot', 0.35, 50);
  }

  function step(dt) {
    if (bannerT > 0) bannerT -= dt;
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i]; pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 320 * dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }
    if (state !== 'play') { for (const k in justPressed) delete justPressed[k]; return; }

    const p = player;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.fireCd > 0) p.fireCd -= dt;
    if (tank.cannonCd > 0) tank.cannonCd -= dt;

    const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (mx !== 0) p.facing = mx;
    p.x = clamp(p.x + mx * (p.inTank ? 155 : 190) * dt, camX + 20, Math.min(stageLen - 170, camX + W - 20));
    if (p.inTank) tank.x = p.x;

    if ((justPressed.KeyK || justPressed.Space) && p.y >= FLOOR - 1) {
      p.vy = p.inTank ? -360 : -450;
      sfx.play('jump', 0.3);
    }
    p.vy += 1160 * dt; p.y += p.vy * dt;
    if (p.y > FLOOR) { p.y = FLOOR; p.vy = 0; }
    if (p.inTank) tank.y = p.y;

    if (justPressed.KeyE && tank.alive) {
      if (p.inTank) { p.inTank = false; p.vy = -260; }
      else if (Math.abs(p.x - tank.x) < 48) { p.inTank = true; banner = 'SV-001 合金战车启动!'; bannerT = 1.1; sfx.play('coin', 0.45); }
    }

    if (keys.KeyJ) firePlayer();

    if ((justPressed.KeyL || justPressed.KeyG) && (p.grenades > 0 || infiniteAmmo || p.inTank)) {
      if (p.inTank && tank.cannonCd <= 0) {
        tank.cannonCd = 0.65;
        bombs.push({ x: p.x + p.facing * 26, y: p.y - 28, vx: p.facing * 360, vy: -120, dmg: 18, r: 9 });
        sfx.play('boom', 0.45);
      } else if (!p.inTank) {
        if (!infiniteAmmo) p.grenades -= 1;
        bombs.push({ x: p.x + p.facing * 12, y: p.y - 26, vx: p.facing * 240, vy: -290, dmg: 14, r: 7 });
        sfx.play('shoot', 0.35);
      }
    }
    for (const k in justPressed) delete justPressed[k];

    camX = Math.max(camX, clamp(p.x - 220, 0, stageLen - W));

    // POWs & crates
    for (const pw of pows) {
      if (!pw.freed && Math.abs(pw.x - p.x) < 34) {
        pw.freed = true; powCount += 1; score += 500;
        crates.push({ x: pw.x + 12, y: FLOOR - 12, type: pw.reward });
        banner = `RESCUED! 获得 [${pw.reward}] 重武器!`; bannerT = 1.1;
        sfx.play('coin', 0.5);
      }
    }
    for (let i = crates.length - 1; i >= 0; i--) {
      const c = crates[i];
      if (Math.abs(c.x - p.x) < 28) {
        p.weapon = c.type;
        p.ammo = c.type === 'H' ? 120 : c.type === 'S' ? 28 : 30;
        p.grenades = Math.min(20, p.grenades + 5);
        sfx.play('coin', 0.5);
        crates.splice(i, 1);
      }
    }

    // Bombs / Grenades
    for (let i = bombs.length - 1; i >= 0; i--) {
      const bm = bombs[i];
      bm.vy += 760 * dt; bm.x += bm.vx * dt; bm.y += bm.vy * dt;
      let explode = bm.y >= FLOOR - 4;
      for (const e of enemies) if (Math.abs(bm.x - e.x) < 28 && Math.abs(bm.y - (e.y - 18)) < 28) explode = true;
      if (boss.hp > 0 && Math.abs(bm.x - boss.x) < 55 && Math.abs(bm.y - boss.y) < 55) explode = true;
      if (explode) {
        boom(bm.x, bm.y, '#f97316', 18); sfx.play('boom', 0.45);
        for (const e of enemies) if (Math.hypot(e.x - bm.x, (e.y - 18) - bm.y) < 88) e.hp -= bm.dmg;
        if (boss.hp > 0 && Math.hypot(boss.x - bm.x, boss.y - bm.y) < 96) boss.hp -= bm.dmg;
        bombs.splice(i, 1);
      }
    }

    // Enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hp <= 0) {
        score += e.kind === 'tank' ? 600 : 180;
        boom(e.x, e.y - 18, '#f97316', e.kind === 'tank' ? 18 : 10);
        sfx.play('boom', 0.4);
        enemies.splice(i, 1);
        continue;
      }
      if (e.x > camX + W + 40) continue;
      e.facing = p.x >= e.x ? 1 : -1;
      if (e.kind === 'soldier' && Math.abs(p.x - e.x) > 150) e.x += e.facing * 60 * dt;
      e.cd -= dt;
      if (e.cd <= 0 && Math.abs(e.x - p.x) < 420) {
        e.cd = e.kind === 'tank' ? 1.8 : 1.5;
        bullets.push({ friendly: false, x: e.x + e.facing * 16, y: e.y - 22, vx: e.facing * 240, vy: e.kind === 'bazooka' ? -30 : 0, dmg: e.kind === 'tank' ? 24 : 14, r: e.kind === 'soldier' ? 4 : 6, col: '#f43f5e', life: 2.2 });
      }
    }

    // Boss
    if (camX >= stageLen - W - 30 && boss.hp > 0) {
      boss.y += boss.dir * 45 * dt;
      if (boss.y < 140) boss.dir = 1;
      if (boss.y > 245) boss.dir = -1;
      boss.cd -= dt;
      if (boss.cd <= 0) {
        boss.cd = 1.05;
        const a = Math.atan2((p.y - 18) - boss.y, p.x - boss.x);
        [-0.22, 0, 0.22].forEach((off) => {
          bullets.push({ friendly: false, x: boss.x - 32, y: boss.y, vx: Math.cos(a + off) * 250, vy: Math.sin(a + off) * 250, dmg: 18, r: 6, col: '#fb7185', life: 2.6 });
        });
      }
    }

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt;
      let kill = b.life <= 0 || b.x < camX - 40 || b.x > camX + W + 40;
      if (b.friendly) {
        for (const e of enemies) {
          if (Math.abs(b.x - e.x) < (e.kind === 'tank' ? 30 : 16) && Math.abs(b.y - (e.y - 18)) < 26) {
            e.hp -= b.dmg; kill = true; boom(b.x, b.y, b.col, b.boom ? 14 : 4); break;
          }
        }
        if (boss.hp > 0 && Math.abs(b.x - boss.x) < 52 && Math.abs(b.y - boss.y) < 46) {
          boss.hp -= b.dmg; kill = true; boom(b.x, b.y, '#fde047', b.boom ? 14 : 4);
        }
      } else if (Math.abs(b.x - p.x) < (p.inTank ? 28 : 14) && Math.abs(b.y - (p.y - 20)) < 24 && p.invuln <= 0) {
        kill = true;
        if (p.inTank) {
          tank.hp -= b.dmg;
          if (tank.hp <= 0) { tank.alive = false; p.inTank = false; p.invuln = 1.4; boom(tank.x, tank.y - 20, '#f97316', 24); sfx.play('boom', 0.55); }
        } else {
          p.hp -= b.dmg; p.invuln = 0.5; sfx.play('hit', 0.4);
          if (p.hp <= 0) {
            p.lives -= 1;
            if (p.lives > 0) { p.hp = p.maxHp; p.invuln = 2.0; p.weapon = 'PISTOL'; }
          }
        }
      }
      if (kill) bullets.splice(i, 1);
    }

    if (p.lives <= 0) {
      state = 'over'; sfx.play('lose', 0.55);
      overlay.innerHTML = `<div class="ag-panel"><h2>MISSION FAILED · 战死沙场</h2><div class="ag-sub">总分 ${score} · 营救人质 ${powCount} 人</div><div class="ag-row"><button class="ag-btn primary" id="ms-re">继续本关</button><button class="ag-btn" id="ms-home">返回标题</button></div></div>`;
      overlay.querySelector('#ms-re').onclick = () => startMission(mIdx);
      overlay.querySelector('#ms-home').onclick = showTitle;
      return;
    }

    if (boss.hp <= 0) {
      score += 3000; sfx.play('win', 0.6); boom(boss.x, boss.y, '#f97316', 32);
      if (mIdx < MISSIONS.length - 1) {
        state = 'clear';
        overlay.innerHTML = `<div class="ag-panel"><h2>${MISSIONS[mIdx].name} COMPLETE!</h2><div class="ag-sub">摧毁 ${MISSIONS[mIdx].bossName} · 营救人质 ${powCount} · 得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="ms-nxt">下一战役</button></div></div>`;
        overlay.querySelector('#ms-nxt').onclick = () => startMission(mIdx + 1);
      } else {
        state = 'win';
        overlay.innerHTML = `<div class="ag-panel"><h2>ALL MISSIONS COMPLETE · 全战役通关!</h2><div class="ag-sub">最终得分 ${score} · 营救人质 ${powCount} 人</div><div class="ag-row"><button class="ag-btn primary" id="ms-again">再战沙场</button><button class="ag-btn" id="ms-home">返回标题</button></div></div>`;
        overlay.querySelector('#ms-again').onclick = () => { score = 0; powCount = 0; startMission(0); };
        overlay.querySelector('#ms-home').onclick = showTitle;
      }
    }
  }

  function draw() {
    const m = MISSIONS[mIdx];
    ctx.fillStyle = m.sky; ctx.fillRect(0, 0, W, FLOOR);
    // Distant ruins
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let x = -((camX * 0.4) % 140); x < W + 70; x += 140) {
      ctx.fillRect(x, 190, 86, FLOOR - 190);
      ctx.fillRect(x + 20, 155, 42, 40);
    }
    ctx.fillStyle = m.ground; ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = '#ca8a04'; ctx.fillRect(0, FLOOR, W, 3);

    // POWs & Crates
    for (const pw of pows) {
      if (pw.freed) continue;
      const sx = pw.x - camX;
      ctx.fillStyle = '#facc15'; ctx.fillRect(sx - 7, pw.y - 26, 14, 24);
      ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(sx, pw.y - 31, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde047'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('POW', sx, pw.y - 42);
    }
    for (const c of crates) {
      const sx = c.x - camX;
      ctx.fillStyle = '#fef08a'; ctx.fillRect(sx - 11, c.y - 10, 22, 18);
      ctx.fillStyle = '#b91c1c'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(c.type, sx, c.y + 4);
    }

    // SV-001 Tank
    if (tank && tank.alive) {
      const tx = tank.x - camX;
      ctx.fillStyle = '#94a3b8'; ctx.fillRect(tx - 26, tank.y - 30, 52, 22);
      ctx.fillStyle = '#334155'; ctx.fillRect(tx - 28, tank.y - 10, 56, 10);
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(tx + 8, tank.y - 26, 26, 7);
      if (!player.inTank) {
        ctx.fillStyle = '#fde047'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('[E] SV-001', tx, tank.y - 38);
      }
    }

    // Enemies
    for (const e of enemies) {
      const sx = e.x - camX;
      if (sx < -40 || sx > W + 40) continue;
      if (e.kind === 'tank') {
        ctx.fillStyle = '#4d7c0f'; ctx.fillRect(sx - 26, e.y - 26, 52, 22);
        ctx.fillStyle = '#1f2937'; ctx.fillRect(sx - 34, e.y - 22, 16, 6);
      } else {
        ctx.fillStyle = e.kind === 'bazooka' ? '#b91c1c' : '#65a30d';
        ctx.fillRect(sx - 8, e.y - 28, 16, 24);
        ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(sx, e.y - 33, 6, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Boss
    if (boss && boss.hp > 0) {
      const bx = boss.x - camX;
      if (bx < W + 100) {
        ctx.fillStyle = '#475569'; ctx.fillRect(bx - 52, boss.y - 34, 104, 66);
        ctx.fillStyle = '#dc2626'; ctx.fillRect(bx - 64, boss.y - 8, 22, 14);
        ctx.fillStyle = '#111827'; ctx.fillRect(bx - 52, boss.y - 48, 104, 8);
        ctx.fillStyle = '#f97316'; ctx.fillRect(bx - 52, boss.y - 48, 104 * clamp(boss.hp / boss.maxHp, 0, 1), 8);
        ctx.fillStyle = '#fde047'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(m.bossName, bx, boss.y - 54);
      }
    }

    // Player (if on foot)
    if (player && !player.inTank && player.lives > 0) {
      const sx = player.x - camX;
      ctx.save();
      if (player.invuln > 0 && Math.floor(player.invuln * 14) % 2 === 0) ctx.globalAlpha = 0.45;
      ctx.translate(sx, player.y); ctx.scale(player.facing, 1);
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(-8, -28, 16, 22);
      ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(0, -34, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ca8a04'; ctx.fillRect(-7, -39, 14, 4);
      ctx.fillStyle = '#1e293b'; ctx.fillRect(4, -22, 16, 5);
      ctx.restore();
    }

    for (const b of bullets) { ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(b.x - camX, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }
    for (const bm of bombs) { ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.arc(bm.x - camX, bm.y, bm.r, 0, Math.PI * 2); ctx.fill(); }
    for (const pt of particles) { ctx.fillStyle = pt.col; ctx.beginPath(); ctx.arc(pt.x - camX, pt.y, pt.r, 0, Math.PI * 2); ctx.fill(); }

    // Classic Yellow-Box Arcade HUD
    if (player) {
      ctx.fillStyle = 'rgba(12,12,14,0.82)'; ctx.fillRect(8, 8, 340, 32);
      ctx.strokeStyle = '#ca8a04'; ctx.strokeRect(8, 8, 340, 32);
      ctx.fillStyle = '#fde047'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`HP:${Math.max(0, Math.round(player.hp))}  命:${player.lives}  武器:${player.weapon}(${player.weapon === 'PISTOL' ? '∞' : player.ammo})  手雷:${player.grenades}`, 16, 28);
      ctx.fillStyle = '#f8fafc'; ctx.textAlign = 'right';
      ctx.fillText(`SCORE ${score}  POW ${powCount}`, W - 12, 28);
    }
    if (bannerT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, H / 2 - 24, W, 48);
      ctx.fillStyle = '#fde047'; ctx.font = '900 22px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(banner, W / 2, H / 2 + 8);
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, mIdx, score, powCount }), showTitle };
}

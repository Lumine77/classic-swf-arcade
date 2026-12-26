import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 550, H = 400;

export async function startTankBattle({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', mission = 1, cash = 0, richMode = false;
  let upg = { armor: 1, cannon: 1, rof: 1, speed: 1 };
  let player = null, enemies = [], walls = [], bullets = [], particles = [], remainSpawn = 0, spawnT = 0;
  let mouse = { x: W / 2, y: H / 2, down: false };
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    richMode = !richMode;
    if (richMode) cash += 5000;
    unlockBtn.textContent = richMode ? '⚡ 无限军费' : '🔒 经典模式';
  };

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (W / r.width);
    mouse.y = (e.clientY - r.top) * (H / r.height);
  });
  canvas.addEventListener('mousedown', (e) => { if (e.button === 0) mouse.down = true; else if (e.button === 2) justPressed.AltFire = true; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('mouseup', () => { mouse.down = false; });
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function startMission(m) {
    mission = m;
    const maxHp = 100 + (upg.armor - 1) * 45;
    player = { x: W / 2, y: H - 55, hull: -Math.PI / 2, turret: -Math.PI / 2, hp: maxHp, maxHp, fireCd: 0, missileCd: 0 };
    enemies = []; bullets = []; particles = [];
    walls = [
      { x: 110, y: 120, w: 72, h: 24 }, { x: W - 182, y: 120, w: 72, h: 24 },
      { x: 110, y: 255, w: 72, h: 24 }, { x: W - 182, y: 255, w: 72, h: 24 },
      { x: W / 2 - 42, y: 188, w: 84, h: 24 },
    ];
    remainSpawn = 6 + mission * 3;
    spawnT = 0.5;
    overlay.innerHTML = '';
    state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>SHINING METAL DEFENDER · 全金属坦克大战</h2>
        <div class="ag-sub">6 大装甲战术战役 · 360° 独立炮塔 · 战地军械改装 SHOP</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="tb-start">START MISSION 1</button>
        </div>
        <div class="ag-hint">WASD 驾驶履带 · 鼠标旋转炮塔 + 左键主炮 · 右键/E 发射重型穿甲导弹</div>
      </div>`;
    overlay.querySelector('#tb-start').onclick = () => {
      cash = richMode ? 5000 : 0; upg = { armor: 1, cannon: 1, rof: 1, speed: 1 };
      startMission(1);
    };
  }

  function showShop() {
    state = 'shop';
    const items = [
      { k: 'armor', name: '重装钢板', desc: '+45 最大耐久', cost: upg.armor * 140 },
      { k: 'cannon', name: '穿甲炮管', desc: '+10 炮弹威力', cost: upg.cannon * 160 },
      { k: 'rof', name: '自动装填', desc: '射速全面提升', cost: upg.rof * 150 },
      { k: 'speed', name: '涡轮履带', desc: '机动速度提升', cost: upg.speed * 130 },
    ];
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(490px,94%);">
        <h2>MISSION ${mission} CLEAR · 军械改装 SHOP</h2>
        <div class="ag-sub">可用军费：<b style="color:#bef264">$${cash}</b></div>
        <div class="ag-grid" style="grid-template-columns:1fr 1fr;margin-bottom:10px;">
          ${items.map((it) => `<button class="ag-btn ${cash >= it.cost ? 'amber' : ''}" data-u="${it.k}" data-c="${it.cost}" style="font-size:11px;">${it.name} Lv.${upg[it.k]} ($${it.cost})<div style="opacity:.75;">${it.desc}</div></button>`).join('')}
        </div>
        <div class="ag-row">
          <button class="ag-btn primary" id="tb-next">进入 MISSION ${mission + 1}</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-u]').forEach((b) => {
      b.onclick = () => {
        const c = Number(b.dataset.c);
        if (cash >= c) { cash -= c; upg[b.dataset.u] += 1; sfx.play('coin', 0.45); showShop(); }
      };
    });
    overlay.querySelector('#tb-next').onclick = () => startMission(mission + 1);
  }

  function boom(x, y, col = '#f97316', n = 10) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(35, 180);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.18, 0.44), col, r: rand(2, 5) });
    }
  }

  function hitsWall(x, y, r) {
    for (const w of walls) if (x + r > w.x && x - r < w.x + w.w && y + r > w.y && y - r < w.y + w.h) return true;
    return false;
  }

  function step(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (state !== 'play') { for (const k in justPressed) delete justPressed[k]; return; }

    const p = player;
    if (p.fireCd > 0) p.fireCd -= dt;
    if (p.missileCd > 0) p.missileCd -= dt;

    const dx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const dy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    const spd = 128 + (upg.speed - 1) * 20;
    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      const nx = clamp(p.x + (dx / len) * spd * dt, 20, W - 20);
      const ny = clamp(p.y + (dy / len) * spd * dt, 20, H - 20);
      if (!hitsWall(nx, p.y, 16)) p.x = nx;
      if (!hitsWall(p.x, ny, 16)) p.y = ny;
      p.hull = Math.atan2(dy, dx);
    }
    p.turret = Math.atan2(mouse.y - p.y, mouse.x - p.x);

    if ((mouse.down || keys.Space) && p.fireCd <= 0) {
      p.fireCd = clamp(0.36 - (upg.rof - 1) * 0.05, 0.12, 0.36);
      bullets.push({ friendly: true, x: p.x + Math.cos(p.turret) * 22, y: p.y + Math.sin(p.turret) * 22, vx: Math.cos(p.turret) * 430, vy: Math.sin(p.turret) * 430, dmg: 22 + (upg.cannon - 1) * 10, r: 4, col: '#bef264' });
      sfx.play('shoot', 0.38, 60);
    }
    if ((justPressed.KeyE || justPressed.AltFire) && p.missileCd <= 0) {
      p.missileCd = 2.6;
      bullets.push({ friendly: true, x: p.x + Math.cos(p.turret) * 22, y: p.y + Math.sin(p.turret) * 22, vx: Math.cos(p.turret) * 320, vy: Math.sin(p.turret) * 320, dmg: 55 + upg.cannon * 14, r: 7, col: '#f97316', boom: true });
      sfx.play('boom', 0.45);
    }
    for (const k in justPressed) delete justPressed[k];

    // Spawn enemy tanks
    if (remainSpawn > 0 && enemies.length < 4 + mission) {
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = 1.4; remainSpawn -= 1;
        const heavy = remainSpawn === 0 || (mission >= 2 && Math.random() < 0.3);
        const sx = rand(40, W - 40);
        enemies.push({
          x: sx, y: 24, hull: Math.PI / 2, turret: Math.PI / 2,
          hp: (heavy ? 75 : 38) + mission * 14, maxHp: (heavy ? 75 : 38) + mission * 14,
          heavy, spd: heavy ? 52 : 76, cd: rand(0.9, 1.8), moveT: 0, dir: rand(0, Math.PI * 2),
        });
      }
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hp <= 0) {
        cash += e.heavy ? 95 : 45;
        boom(e.x, e.y, '#f97316', e.heavy ? 18 : 10); sfx.play('boom', 0.4);
        enemies.splice(i, 1); continue;
      }
      e.moveT -= dt;
      if (e.moveT <= 0) { e.moveT = rand(0.9, 1.8); e.dir = Math.atan2(p.y - e.y, p.x - e.x) + rand(-0.7, 0.7); }
      const nx = clamp(e.x + Math.cos(e.dir) * e.spd * dt, 22, W - 22);
      const ny = clamp(e.y + Math.sin(e.dir) * e.spd * dt, 22, H - 22);
      if (!hitsWall(nx, ny, 16)) { e.x = nx; e.y = ny; e.hull = e.dir; }
      else e.dir += 1.4;
      e.turret = Math.atan2(p.y - e.y, p.x - e.x);
      e.cd -= dt;
      if (e.cd <= 0 && dist(e.x, e.y, p.x, p.y) < 380) {
        e.cd = e.heavy ? 1.5 : 1.9;
        bullets.push({ friendly: false, x: e.x + Math.cos(e.turret) * 20, y: e.y + Math.sin(e.turret) * 20, vx: Math.cos(e.turret) * 240, vy: Math.sin(e.turret) * 240, dmg: e.heavy ? 18 : 11, r: 4, col: '#fb7185' });
      }
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt;
      let kill = b.x < 0 || b.x > W || b.y < 0 || b.y > H || hitsWall(b.x, b.y, b.r);
      if (b.friendly && !kill) {
        for (const e of enemies) {
          if (dist(b.x, b.y, e.x, e.y) < (e.heavy ? 22 : 16)) {
            if (b.boom) {
              boom(b.x, b.y, '#f97316', 16);
              for (const e2 of enemies) if (dist(b.x, b.y, e2.x, e2.y) < 72) e2.hp -= b.dmg;
            } else { e.hp -= b.dmg; boom(b.x, b.y, b.col, 4); }
            kill = true; sfx.play('hit', 0.32); break;
          }
        }
      } else if (!b.friendly && !kill && dist(b.x, b.y, p.x, p.y) < 17) {
        p.hp -= b.dmg; kill = true; boom(b.x, b.y, '#ef4444', 6); sfx.play('hit', 0.4);
      }
      if (kill) bullets.splice(i, 1);
    }

    if (p.hp <= 0) {
      state = 'over'; sfx.play('lose', 0.55);
      overlay.innerHTML = `<div class="ag-panel"><h2>TANK DESTROYED · 战车损毁</h2><div class="ag-sub">止步于 MISSION ${mission} · 剩余军费 $${cash}</div><div class="ag-row"><button class="ag-btn primary" id="tb-re">重战本关</button><button class="ag-btn" id="tb-home">返回标题</button></div></div>`;
      overlay.querySelector('#tb-re').onclick = () => startMission(mission);
      overlay.querySelector('#tb-home').onclick = showTitle;
      return;
    }

    if (remainSpawn === 0 && enemies.length === 0) {
      sfx.play('win', 0.55);
      if (mission >= 6) {
        state = 'win';
        overlay.innerHTML = `<div class="ag-panel"><h2>🏆 ALL 6 MISSIONS COMPLETE!</h2><div class="ag-sub">钢铁防线全线告捷 · 最终军费 $${cash}</div><div class="ag-row"><button class="ag-btn primary" id="tb-again">重新征战</button></div></div>`;
        overlay.querySelector('#tb-again').onclick = showTitle;
      } else {
        showShop();
      }
    }
  }

  function drawTank(x, y, hull, turret, col, sc = 1) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    ctx.save(); ctx.rotate(hull);
    ctx.fillStyle = '#1f2937'; ctx.fillRect(-16, -14, 32, 6); ctx.fillRect(-16, 8, 32, 6);
    ctx.fillStyle = col; ctx.fillRect(-14, -10, 28, 20);
    ctx.restore();
    ctx.save(); ctx.rotate(turret);
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(4, -3, 20, 6);
    ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = '#3d3728'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    for (let x = 0; x < W; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    for (const w of walls) {
      ctx.fillStyle = '#57534e'; ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = '#a8a29e'; ctx.strokeRect(w.x, w.y, w.w, w.h);
    }
    for (const e of enemies) {
      drawTank(e.x, e.y, e.hull, e.turret, e.heavy ? '#b91c1c' : '#d97706', e.heavy ? 1.2 : 0.95);
      ctx.fillStyle = '#111827'; ctx.fillRect(e.x - 16, e.y - 24, 32, 4);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(e.x - 16, e.y - 24, 32 * clamp(e.hp / e.maxHp, 0, 1), 4);
    }
    if (player) drawTank(player.x, player.y, player.hull, player.turret, '#65a30d', 1.05);
    for (const b of bullets) { ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }
    for (const pt of particles) { ctx.fillStyle = pt.col; ctx.fillRect(pt.x - 2, pt.y - 2, pt.r, pt.r); }

    if (player) {
      ctx.fillStyle = 'rgba(15,18,12,0.85)'; ctx.fillRect(0, 0, W, 32);
      ctx.fillStyle = '#bef264'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`MISSION ${mission}/6  HP:${Math.max(0, Math.round(player.hp))}/${player.maxHp}  剩余敌坦:${remainSpawn + enemies.length}`, 10, 21);
      ctx.textAlign = 'right'; ctx.fillStyle = '#fde047';
      ctx.fillText(`$${cash}  导弹:${player.missileCd <= 0 ? '就绪[E]' : player.missileCd.toFixed(1) + 's'}`, W - 10, 21);
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, mission, cash, enemies: enemies.length }), showTitle };
}

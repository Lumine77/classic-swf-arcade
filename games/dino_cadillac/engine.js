import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 640, H = 480, Z_MIN = 278, Z_MAX = 434;

const HEROES = [
  { id: 'mustapha', name: '穆斯塔法 (黄帽)', col: '#eab308', shirt: '#16a34a', spd: 215, dmg: 22 },
  { id: 'jack', name: '杰克 (白衫)', col: '#e2e8f0', shirt: '#2563eb', spd: 192, dmg: 25 },
  { id: 'hannah', name: '汉娜 (红衣)', col: '#dc2626', shirt: '#f43f5e', spd: 205, dmg: 21 },
  { id: 'mess', name: '迈斯 (壮汉)', col: '#ea580c', shirt: '#78350f', spd: 174, dmg: 31 },
];

const STAGES = [
  { name: 'STAGE 1 · 海滨都市', sky: '#244763', road: '#4b5563', boss: '屠夫 VICE TERHUNE', bossHp: 340, bossCol: '#b91c1c' },
  { name: 'STAGE 2 · 史前沼泽', sky: '#1e3a2f', road: '#57534e', boss: '双刀屠龙者 BUTCHER', bossHp: 440, bossCol: '#ca8a04' },
  { name: 'STAGE 3 · 博士实验室', sky: '#1f1e2e', road: '#374151', boss: '变种恐龙博士 FESSENDEN', bossHp: 580, bossCol: '#15803d' },
];

export async function startDinoCadillac({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', twoP = false, p1Hero = 0, stageIdx = 0, camX = 0, stageLen = 1620, score = 0, godMode = false;
  let players = [], enemies = [], drops = [], bullets = [], particles = [], zones = new Set();
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    godMode = !godMode;
    unlockBtn.textContent = godMode ? '⚡ 无限投币无敌' : '🔒 经典模式';
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function makePlayer(num, hIdx, x, z) {
    return { num, def: HEROES[hIdx], x, z, y: 0, vy: 0, facing: 1, hp: 100, maxHp: 100, lives: 3, invuln: 0, atkT: 0, hitDone: false, gunAmmo: 0, spinT: 0 };
  }

  function spawnZone(zx, isBoss) {
    const st = STAGES[stageIdx];
    if (isBoss) {
      enemies.push({ kind: 'boss', name: st.boss, x: zx + 170, z: 355, facing: -1, hp: st.bossHp, maxHp: st.bossHp, col: st.bossCol, spd: 86 + stageIdx * 10, dmg: 18 + stageIdx * 4, cd: 1.0, hurtT: 0 });
      return;
    }
    for (let i = 0; i < 4 + stageIdx; i++) {
      const dino = i % 3 === 0;
      enemies.push({
        kind: dino ? 'dino' : 'punk',
        x: zx + rand(120, 290), z: rand(Z_MIN + 10, Z_MAX - 10), facing: -1,
        hp: (dino ? 95 : 55) + stageIdx * 16, maxHp: (dino ? 95 : 55) + stageIdx * 16,
        col: dino ? '#16a34a' : '#b45309', spd: dino ? 102 : 76, dmg: dino ? 15 : 10, cd: rand(0.7, 1.4), hurtT: 0,
      });
    }
    drops.push({ kind: Math.random() < 0.55 ? 'gun' : 'meat', x: zx + 70, z: rand(Z_MIN + 20, Z_MAX - 20) });
  }

  function startStage(idx) {
    stageIdx = idx; camX = 0; enemies = []; drops = []; bullets = []; particles = []; zones = new Set();
    players = [makePlayer(1, p1Hero, 90, 340)];
    if (twoP) players.push(makePlayer(2, (p1Hero + 1) % HEROES.length, 90, 390));
    spawnZone(380, false); zones.add(0);
    overlay.innerHTML = ''; state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    const hBtns = HEROES.map((h, i) => `<button class="ag-btn ${i === p1Hero ? 'primary' : ''}" data-hi="${i}" style="font-size:11px;">${h.name}</button>`).join('');
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(530px,94%);">
        <h2>CADILLACS & DINOSAURS · 恐龙快打</h2>
        <div class="ag-sub">经典街机清版格斗 · 4 大主角 · 冲锋枪拾取 · 暴走恐龙与关底头目</div>
        <div class="ag-grid" style="grid-template-columns:1fr 1fr;margin-bottom:10px;">${hBtns}</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="dc-1p">1 PLAYER 单人闯关</button>
          <button class="ag-btn amber" id="dc-2p">2 PLAYERS 双人清版</button>
        </div>
        <div class="ag-hint">P1: WASD 移动 · J 拳/拾取/开枪 · K 跳踢 · L 旋风绝招 | P2: 方向键 + 1/2/3</div>
      </div>`;
    overlay.querySelectorAll('[data-hi]').forEach((b) => { b.onclick = () => { p1Hero = Number(b.dataset.hi); sfx.play('click', 0.35); showTitle(); }; });
    overlay.querySelector('#dc-1p').onclick = () => { twoP = false; score = 0; startStage(0); };
    overlay.querySelector('#dc-2p').onclick = () => { twoP = true; score = 0; startStage(0); };
  }

  function burst(x, z, y, col, n = 8) {
    for (let i = 0; i < n; i++) particles.push({ x, z, y, vx: rand(-120, 120), vy: rand(-160, -30), life: rand(0.18, 0.4), col });
  }

  function step(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (state !== 'play') { for (const k in justPressed) delete justPressed[k]; return; }

    const lead = Math.max(...players.map((p) => p.x));
    [380, 780, 1140, 1380].forEach((tx, idx) => {
      if (!zones.has(idx) && lead > tx - 140) { zones.add(idx); spawnZone(tx, idx === 3); }
    });
    camX += (clamp(lead - 240, 0, stageLen - W) - camX) * Math.min(1, dt * 6);

    for (const p of players) {
      if (p.hp <= 0) continue;
      if (p.invuln > 0) p.invuln -= dt;
      if (p.spinT > 0) p.spinT -= dt;
      const c = p.num === 1 ? {
        l: keys.KeyA, r: keys.KeyD, u: keys.KeyW, d: keys.KeyS,
        atk: justPressed.KeyJ, jmp: justPressed.KeyK || justPressed.Space, sp: justPressed.KeyL,
      } : {
        l: keys.ArrowLeft, r: keys.ArrowRight, u: keys.ArrowUp, d: keys.ArrowDown,
        atk: justPressed.Digit1 || justPressed.Numpad1, jmp: justPressed.Digit2 || justPressed.Numpad2, sp: justPressed.Digit3 || justPressed.Numpad3,
      };
      const mx = (c.r ? 1 : 0) - (c.l ? 1 : 0), mz = (c.d ? 1 : 0) - (c.u ? 1 : 0);
      if (mx !== 0) p.facing = mx;
      p.x = clamp(p.x + mx * p.def.spd * dt, camX + 20, Math.min(stageLen - 24, camX + W - 20));
      p.z = clamp(p.z + mz * 125 * dt, Z_MIN, Z_MAX);

      if (c.jmp && p.y === 0) { p.vy = -380; sfx.play('jump', 0.3); }
      p.vy += 1050 * dt; p.y += p.vy * dt;
      if (p.y > 0) { p.y = 0; p.vy = 0; }

      if (c.sp && p.spinT <= 0 && (p.hp > 14 || godMode)) {
        if (!godMode) p.hp -= 10;
        p.spinT = 0.4; p.invuln = 0.55; sfx.play('super', 0.45);
        for (const e of enemies) {
          if (Math.hypot(e.x - p.x, e.z - p.z) < 95) { e.hp -= p.def.dmg * 1.9; e.hurtT = 0.28; e.x += Math.sign(e.x - p.x) * 45; burst(e.x, e.z, -24, '#fde047', 10); }
        }
      }

      if (c.atk && p.atkT <= 0) {
        let picked = false;
        for (let i = drops.length - 1; i >= 0; i--) {
          const dr = drops[i];
          if (Math.hypot(dr.x - p.x, dr.z - p.z) < 38) {
            if (dr.kind === 'meat') { p.hp = Math.min(p.maxHp, p.hp + 55); score += 300; }
            else p.gunAmmo = 18;
            sfx.play('coin', 0.45); drops.splice(i, 1); picked = true; break;
          }
        }
        if (!picked) {
          if (p.gunAmmo > 0) {
            p.gunAmmo -= 1; p.atkT = 0.14;
            bullets.push({ x: p.x + p.facing * 20, z: p.z, vx: p.facing * 520, dmg: 30, life: 1.0 });
            sfx.play('shoot', 0.4);
          } else {
            p.atkT = 0.22; p.hitDone = false; sfx.play('shoot', 0.3);
          }
        }
      }

      if (p.atkT > 0) {
        p.atkT -= dt;
        if (!p.hitDone && p.atkT < 0.12 && p.gunAmmo === 0) {
          p.hitDone = true;
          const bonus = p.y < -10 ? 1.4 : 1.0;
          for (const e of enemies) {
            const dx = (e.x - p.x) * p.facing;
            if (dx > -10 && dx < 62 && Math.abs(e.z - p.z) < 30) {
              e.hp -= p.def.dmg * bonus; e.hurtT = 0.2; e.x += p.facing * 18;
              score += 50; sfx.play('hit', 0.45); burst(e.x, e.z, -26, '#fde047', 7);
            }
          }
        }
      }
    }
    for (const k in justPressed) delete justPressed[k];

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i]; b.life -= dt; b.x += b.vx * dt;
      for (const e of enemies) {
        if (Math.abs(b.x - e.x) < 26 && Math.abs(b.z - e.z) < 26) {
          e.hp -= b.dmg; e.hurtT = 0.16; b.life = 0; score += 60; sfx.play('hit', 0.4); burst(e.x, e.z, -24, '#f97316', 6); break;
        }
      }
      if (b.life <= 0) bullets.splice(i, 1);
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hp <= 0) {
        score += e.kind === 'boss' ? 1500 : 200; sfx.play('boom', 0.45); burst(e.x, e.z, -22, '#f97316', 14);
        if (Math.random() < 0.25) drops.push({ kind: 'meat', x: e.x, z: e.z });
        enemies.splice(i, 1); continue;
      }
      if (e.hurtT > 0) { e.hurtT -= dt; continue; }
      const alive = players.filter((p) => p.hp > 0);
      if (!alive.length) continue;
      const tgt = alive[0];
      const dx = tgt.x - e.x, dz = tgt.z - e.z, d = Math.hypot(dx, dz);
      e.facing = dx >= 0 ? 1 : -1;
      if (d > (e.kind === 'boss' ? 54 : 38)) {
        e.x += (dx / d) * e.spd * dt; e.z = clamp(e.z + (dz / d) * e.spd * 0.7 * dt, Z_MIN, Z_MAX);
      } else {
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd = e.kind === 'boss' ? 0.9 : 1.15;
          if (tgt.invuln <= 0 && Math.abs(tgt.y) < 16) {
            if (!godMode) tgt.hp = Math.max(0, tgt.hp - e.dmg);
            tgt.invuln = 0.6; sfx.play('hit', 0.45); burst(tgt.x, tgt.z, -24, '#ef4444', 7);
            if (tgt.hp <= 0 && tgt.lives > 1) { tgt.lives -= 1; tgt.hp = tgt.maxHp; tgt.invuln = 1.8; }
          }
        }
      }
    }

    if (players.every((p) => p.hp <= 0)) {
      state = 'over'; sfx.play('lose', 0.55);
      overlay.innerHTML = `<div class="ag-panel"><h2>CONTINUE? · 街头战败</h2><div class="ag-sub">当前得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="dc-re">投币继续</button><button class="ag-btn" id="dc-home">返回选人</button></div></div>`;
      overlay.querySelector('#dc-re').onclick = () => startStage(stageIdx);
      overlay.querySelector('#dc-home').onclick = showTitle;
      return;
    }

    if (zones.has(3) && enemies.length === 0) {
      sfx.play('win', 0.6);
      if (stageIdx < STAGES.length - 1) {
        state = 'clear';
        overlay.innerHTML = `<div class="ag-panel"><h2>${STAGES[stageIdx].name} CLEAR!</h2><div class="ag-sub">击败 ${STAGES[stageIdx].boss} · 得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="dc-nxt">下一关</button></div></div>`;
        overlay.querySelector('#dc-nxt').onclick = () => startStage(stageIdx + 1);
      } else {
        state = 'win';
        overlay.innerHTML = `<div class="ag-panel"><h2>🏆 恐龙快打 全关通关!</h2><div class="ag-sub">最终得分 ${score} · 粉碎了变种恐龙博士阴谋！</div><div class="ag-row"><button class="ag-btn primary" id="dc-again">再来一局</button><button class="ag-btn" id="dc-home">返回选人</button></div></div>`;
        overlay.querySelector('#dc-again').onclick = () => { score = 0; startStage(0); };
        overlay.querySelector('#dc-home').onclick = showTitle;
      }
    }
  }

  function draw() {
    const st = STAGES[stageIdx];
    ctx.fillStyle = st.sky; ctx.fillRect(0, 0, W, Z_MIN - 20);
    for (let x = -((camX * 0.4) % 130); x < W + 70; x += 130) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(x, 120, 92, Z_MIN - 140);
    }
    ctx.fillStyle = st.road; ctx.fillRect(0, Z_MIN - 20, W, H - (Z_MIN - 20));
    ctx.strokeStyle = '#fde047'; ctx.setLineDash([22, 18]); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-(camX % 40), 355); ctx.lineTo(W, 355); ctx.stroke(); ctx.setLineDash([]);

    const list = [];
    for (const d of drops) list.push({ z: d.z, fn: () => {
      const sx = d.x - camX;
      ctx.fillStyle = d.kind === 'meat' ? '#b45309' : '#94a3b8';
      ctx.fillRect(sx - 10, d.z - 12, 20, 10);
      ctx.fillStyle = '#fde047'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(d.kind === 'meat' ? '烤肉' : '冲锋枪', sx, d.z - 16);
    } });
    for (const e of enemies) list.push({ z: e.z, fn: () => {
      const sx = e.x - camX, sc = e.kind === 'boss' ? 1.65 : e.kind === 'dino' ? 1.25 : 1;
      ctx.save(); ctx.translate(sx, e.z); ctx.scale(e.facing * sc, sc);
      ctx.fillStyle = e.hurtT > 0 ? '#fff' : e.col;
      if (e.kind === 'dino') {
        ctx.fillRect(-14, -26, 26, 16); ctx.fillRect(6, -38, 16, 12); ctx.fillRect(-24, -22, 12, 6);
      } else {
        ctx.fillRect(-10, -36, 20, 30); ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(0, -43, 8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = '#111'; ctx.fillRect(sx - 18 * sc, e.z - 56 * sc, 36 * sc, 5);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(sx - 18 * sc, e.z - 56 * sc, 36 * sc * clamp(e.hp / e.maxHp, 0, 1), 5);
    } });
    for (const p of players) if (p.hp > 0) list.push({ z: p.z, fn: () => {
      const sx = p.x - camX;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(sx, p.z, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
      if (p.invuln > 0 && Math.floor(p.invuln * 14) % 2 === 0) ctx.globalAlpha = 0.5;
      ctx.translate(sx, p.z + p.y); ctx.scale(p.facing, 1);
      ctx.fillStyle = p.def.shirt; ctx.fillRect(-10, -34, 20, 26);
      ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(0, -42, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.def.col; ctx.fillRect(-8, -50, 18, 6);
      if (p.spinT > 0) { ctx.strokeStyle = '#fde047'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, -24, 34, 0, Math.PI * 2); ctx.stroke(); }
      else if (p.atkT > 0) { ctx.fillStyle = '#fde047'; ctx.fillRect(10, -28, 22, 8); }
      ctx.restore();
    } });
    list.sort((a, b) => a.z - b.z);
    for (const item of list) item.fn();

    for (const b of bullets) { ctx.fillStyle = '#fde047'; ctx.fillRect(b.x - camX - 5, b.z - 26, 12, 4); }
    for (const pt of particles) { ctx.fillStyle = pt.col; ctx.fillRect(pt.x - camX - 2, pt.z + pt.y - 2, 4, 4); }

    // Top arcade HUD
    ctx.fillStyle = 'rgba(10,16,12,0.86)'; ctx.fillRect(0, 0, W, 38);
    ctx.fillStyle = '#86efac'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${st.name}   SCORE ${score}`, 10, 24);
    players.forEach((p, i) => {
      const bx = W - 190 - i * 185;
      ctx.fillStyle = '#1f2937'; ctx.fillRect(bx, 11, 140, 15);
      ctx.fillStyle = '#eab308'; ctx.fillRect(bx, 11, 140 * clamp(p.hp / p.maxHp, 0, 1), 15);
      ctx.fillStyle = '#111'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`P${p.num} ×${p.lives} ${p.gunAmmo > 0 ? `枪:${p.gunAmmo}` : p.def.name.slice(0, 3)}`, bx + 4, 22);
    });
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, stageIdx, score }), showTitle };
}

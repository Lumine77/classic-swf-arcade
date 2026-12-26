import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 550, H = 400;
const Z_MIN = 218, Z_MAX = 356;

const WEAPONS = {
  sword: { name: '青铜短剑', dmg: 22, range: 44, col: '#cbd5e1', uses: 99, ranged: false },
  spear: { name: '斯巴达长矛', dmg: 28, range: 66, col: '#eab308', uses: 16, ranged: false },
  hammer: { name: '泰坦战锤', dmg: 44, range: 50, col: '#94a3b8', uses: 10, ranged: false },
  bow: { name: '阿波罗之弓', dmg: 26, range: 260, col: '#f59e0b', uses: 14, ranged: true },
};

const STAGES = [
  { name: 'STAGE 1 · 雅典卫城', sky: '#7aa8c9', ground: '#c7b089', tile: '#b39a72', boss: '独眼巨人 CYCLOPS', bossHp: 280, bossCol: '#65a30d' },
  { name: 'STAGE 2 · 克里特迷宫', sky: '#6b5b4e', ground: '#9c8a74', tile: '#84725e', boss: '牛头巨兽 MINOTAUR', bossHp: 360, bossCol: '#b45309' },
  { name: 'STAGE 3 · 蛇发神殿', sky: '#36544f', ground: '#8c9987', tile: '#758270', boss: '美杜莎卫士 MEDUSA', bossHp: 420, bossCol: '#15803d' },
  { name: 'STAGE 4 · 奥林匹斯山巅', sky: '#43648a', ground: '#d6ccb8', tile: '#bfb39c', boss: '赫拉克勒斯 HERCULES', bossHp: 520, bossCol: '#ca8a04' },
];

export async function startDoubleEdged({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', twoPlayer = false, godMode = false;
  let stageIdx = 0, camX = 0, stageLen = 1480, score = 0, waveLock = 0;
  let players = [], enemies = [], drops = [], projs = [], particles = [], spawnedZones = new Set();
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    godMode = !godMode;
    unlockBtn.textContent = godMode ? '🛡️ 战神无敌' : '🔒 经典模式';
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function makePlayer(num, x, z) {
    return {
      num, x, z, y: 0, vy: 0, facing: 1,
      hp: 100, maxHp: 100, lives: 3, invuln: 0,
      weapon: 'sword', uses: 99, atkT: 0, hitDone: false,
      crest: num === 1 ? '#dc2626' : '#2563eb',
      armor: num === 1 ? '#d97706' : '#0284c7',
    };
  }

  function spawnZoneEnemies(zx, isBoss = false) {
    const st = STAGES[stageIdx];
    if (isBoss) {
      enemies.push({
        type: 'boss', name: st.boss, x: zx + 180, z: 288, y: 0, vy: 0, facing: -1,
        hp: st.bossHp, maxHp: st.bossHp, atkT: 0, cd: 1.0, hurtT: 0,
        col: st.bossCol, r: 28, speed: 78 + stageIdx * 10, dmg: 20 + stageIdx * 4,
      });
      return;
    }
    const count = 3 + stageIdx;
    for (let i = 0; i < count; i++) {
      const brute = i % 3 === 0;
      enemies.push({
        type: brute ? 'brute' : 'hoplite',
        x: zx + rand(110, 260), z: rand(Z_MIN + 10, Z_MAX - 10), y: 0, vy: 0, facing: -1,
        hp: brute ? 85 + stageIdx * 18 : 48 + stageIdx * 12,
        maxHp: brute ? 85 + stageIdx * 18 : 48 + stageIdx * 12,
        atkT: 0, cd: rand(0.6, 1.4), hurtT: 0,
        col: brute ? '#7c2d12' : '#475569', r: brute ? 20 : 14,
        speed: brute ? 62 : 92, dmg: brute ? 16 : 10,
      });
    }
    const pool = ['spear', 'hammer', 'bow'];
    drops.push({ kind: 'weapon', weapon: pool[Math.floor(Math.random() * pool.length)], x: zx + 80, z: rand(Z_MIN + 15, Z_MAX - 15) });
  }

  function startStage(idx) {
    stageIdx = idx;
    camX = 0;
    waveLock = 0;
    enemies = []; drops = []; projs = []; particles = []; spawnedZones = new Set();
    players = [makePlayer(1, 90, 275)];
    if (twoPlayer) players.push(makePlayer(2, 90, 315));
    spawnZoneEnemies(340, false);
    spawnedZones.add(0);
    overlay.innerHTML = '';
    state = 'play';
    sfx.play('win', 0.35);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>DOUBLE EDGED · 双刃战士</h2>
        <div class="ag-sub">Nitrome 经典 2.5D 古希腊清关动作 · 拾取神兵 · 解救公主</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="de-1p">单人闯关 1 PLAYER</button>
          <button class="ag-btn amber" id="de-2p">双人合作 2 PLAYERS</button>
        </div>
        <div class="ag-hint">P1: WASD 移动 · G/J 挥砍/拾取 · H/K 跳跃 · L 投掷武器 | P2: 方向键 + , . /</div>
      </div>`;
    overlay.querySelector('#de-1p').onclick = () => { twoPlayer = false; score = 0; startStage(0); };
    overlay.querySelector('#de-2p').onclick = () => { twoPlayer = true; score = 0; startStage(0); };
  }

  function burst(x, z, y, col, n = 8) {
    for (let i = 0; i < n; i++) {
      particles.push({ x, z, y, vx: rand(-120, 120), vz: rand(-40, 40), vy: rand(-180, -40), life: rand(0.2, 0.45), col });
    }
  }

  function step(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy += 650 * dt;
      if (p.y > 0) { p.y = 0; p.vy *= -0.3; }
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (state !== 'play') {
      for (const k in justPressed) delete justPressed[k];
      return;
    }

    // Spawn progression waves
    const maxPx = Math.max(...players.map((p) => p.x));
    const triggers = [340, 680, 1020, 1240];
    triggers.forEach((tx, idx) => {
      if (!spawnedZones.has(idx) && maxPx > tx - 140) {
        spawnedZones.add(idx);
        spawnZoneEnemies(tx, idx === 3);
      }
    });

    const targetCam = clamp(maxPx - 210, 0, stageLen - W);
    camX += (targetCam - camX) * Math.min(1, dt * 6);

    for (const p of players) {
      if (p.hp <= 0) continue;
      if (p.invuln > 0) p.invuln -= dt;
      const inp = p.num === 1 ? {
        l: keys.KeyA, r: keys.KeyD, u: keys.KeyW, d: keys.KeyS,
        atk: justPressed.KeyG || justPressed.KeyJ,
        jmp: justPressed.KeyH || justPressed.KeyK || justPressed.Space,
        thr: justPressed.KeyL,
      } : {
        l: keys.ArrowLeft, r: keys.ArrowRight, u: keys.ArrowUp, d: keys.ArrowDown,
        atk: justPressed.Comma || justPressed.Numpad1 || justPressed.Digit1,
        jmp: justPressed.Period || justPressed.Numpad2 || justPressed.Digit2,
        thr: justPressed.Slash || justPressed.Numpad3 || justPressed.Digit3,
      };

      let mx = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
      let mz = (inp.d ? 1 : 0) - (inp.u ? 1 : 0);
      if (mx !== 0) p.facing = mx;
      p.x = clamp(p.x + mx * 165 * dt, camX + 20, Math.min(stageLen - 24, camX + W - 20));
      p.z = clamp(p.z + mz * 112 * dt, Z_MIN, Z_MAX);

      if (inp.jmp && p.y === 0) {
        p.vy = -340;
        sfx.play('jump', 0.35);
      }
      p.vy += 980 * dt;
      p.y += p.vy * dt;
      if (p.y > 0) { p.y = 0; p.vy = 0; }

      if (inp.thr && p.weapon !== 'sword') {
        const w = WEAPONS[p.weapon];
        projs.push({ owner: p, x: p.x + p.facing * 20, z: p.z, y: p.y - 26, vx: p.facing * 390, dmg: w.dmg * 1.4, col: w.col, life: 1.2, spin: true });
        p.weapon = 'sword'; p.uses = 99;
        sfx.play('shoot', 0.4);
      }

      if (inp.atk && p.atkT <= 0) {
        // Check drop pickup first
        let picked = false;
        for (let i = drops.length - 1; i >= 0; i--) {
          const dr = drops[i];
          if (Math.hypot(dr.x - p.x, dr.z - p.z) < 34) {
            if (dr.kind === 'chicken') {
              p.hp = Math.min(p.maxHp, p.hp + 45);
              score += 100;
              sfx.play('coin', 0.45);
            } else {
              p.weapon = dr.weapon;
              p.uses = WEAPONS[dr.weapon].uses;
              sfx.play('coin', 0.4);
            }
            drops.splice(i, 1);
            picked = true;
            break;
          }
        }
        if (!picked) {
          p.atkT = 0.24;
          p.hitDone = false;
          sfx.play('shoot', 0.35);
        }
      }

      if (p.atkT > 0) {
        p.atkT -= dt;
        if (!p.hitDone && p.atkT < 0.14) {
          p.hitDone = true;
          const w = WEAPONS[p.weapon];
          if (w.ranged) {
            projs.push({ owner: p, x: p.x + p.facing * 20, z: p.z, y: p.y - 26, vx: p.facing * 420, dmg: w.dmg, col: w.col, life: 1.0, spin: false });
          } else {
            for (const e of enemies) {
              const dx = (e.x - p.x) * p.facing;
              if (dx > -10 && dx < w.range + e.r && Math.abs(e.z - p.z) < 28) {
                e.hp -= w.dmg;
                e.hurtT = 0.2;
                e.x += p.facing * 18;
                score += 25;
                sfx.play('hit', 0.45);
                burst(e.x, e.z, -24, '#fef08a', 7);
              }
            }
          }
          if (p.weapon !== 'sword') {
            p.uses -= 1;
            if (p.uses <= 0) { p.weapon = 'sword'; p.uses = 99; }
          }
        }
      }
    }
    for (const k in justPressed) delete justPressed[k];

    // Projectiles
    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      for (const e of enemies) {
        if (Math.abs(pr.x - e.x) < e.r + 12 && Math.abs(pr.z - e.z) < 24) {
          e.hp -= pr.dmg;
          e.hurtT = 0.2;
          score += 35;
          pr.life = 0;
          sfx.play('hit', 0.45);
          burst(e.x, e.z, -22, pr.col, 8);
          break;
        }
      }
      if (pr.life <= 0) projs.splice(i, 1);
    }

    // Enemies AI
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hp <= 0) {
        score += e.type === 'boss' ? 800 : 120;
        sfx.play('boom', 0.45);
        burst(e.x, e.z, -20, '#f59e0b', 14);
        if (Math.random() < 0.28) drops.push({ kind: 'chicken', x: e.x, z: e.z });
        enemies.splice(i, 1);
        continue;
      }
      if (e.hurtT > 0) { e.hurtT -= dt; continue; }
      const alive = players.filter((p) => p.hp > 0);
      if (!alive.length) continue;
      let target = alive[0];
      for (const pl of alive) if (Math.hypot(pl.x - e.x, pl.z - e.z) < Math.hypot(target.x - e.x, target.z - e.z)) target = pl;
      const dx = target.x - e.x, dz = target.z - e.z;
      e.facing = dx >= 0 ? 1 : -1;
      const d = Math.hypot(dx, dz);
      if (d > e.r + 22) {
        e.x += (dx / d) * e.speed * dt;
        e.z = clamp(e.z + (dz / d) * e.speed * 0.72 * dt, Z_MIN, Z_MAX);
      } else {
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd = e.type === 'boss' ? 0.95 : 1.15;
          e.atkT = 0.24;
          if (target.invuln <= 0 && Math.abs(target.y) < 16) {
            if (!godMode) target.hp = Math.max(0, target.hp - e.dmg);
            target.invuln = 0.65;
            sfx.play('hit', 0.45);
            burst(target.x, target.z, -24, '#ef4444', 8);
            if (target.hp <= 0 && target.lives > 1) {
              target.lives -= 1; target.hp = target.maxHp; target.invuln = 1.8;
            }
          }
        }
      }
      if (e.atkT > 0) e.atkT -= dt;
    }

    // Check loss / stage clear
    if (players.every((p) => p.hp <= 0)) {
      state = 'over';
      sfx.play('lose', 0.5);
      overlay.innerHTML = `<div class="ag-panel"><h2>战败阵亡 · GAME OVER</h2><div class="ag-sub">总分 ${score} · 关卡 ${stageIdx + 1}/4</div><div class="ag-row"><button class="ag-btn primary" id="de-retry">重玩本关</button><button class="ag-btn" id="de-home">返回标题</button></div></div>`;
      overlay.querySelector('#de-retry').onclick = () => startStage(stageIdx);
      overlay.querySelector('#de-home').onclick = showTitle;
      return;
    }

    if (spawnedZones.has(3) && enemies.length === 0) {
      if (stageIdx < STAGES.length - 1) {
        state = 'clear';
        sfx.play('win', 0.55);
        overlay.innerHTML = `<div class="ag-panel"><h2>${STAGES[stageIdx].name} 通关!</h2><div class="ag-sub">击败了 ${STAGES[stageIdx].boss} · 当前得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="de-next">进入下一关</button></div></div>`;
        overlay.querySelector('#de-next').onclick = () => startStage(stageIdx + 1);
      } else {
        state = 'win';
        sfx.play('win', 0.6);
        overlay.innerHTML = `<div class="ag-panel"><h2>公主获救 · 希腊传奇通关!</h2><div class="ag-sub">全部 4 关奥林匹斯首领已被击败 · 最终得分 ${score}</div><div class="ag-row"><button class="ag-btn primary" id="de-again">重新征战</button><button class="ag-btn" id="de-home">返回标题</button></div></div>`;
        overlay.querySelector('#de-again').onclick = () => { score = 0; startStage(0); };
        overlay.querySelector('#de-home').onclick = showTitle;
      }
    }
  }

  function draw() {
    const st = STAGES[stageIdx];
    // Sky & temples
    ctx.fillStyle = st.sky;
    ctx.fillRect(0, 0, W, Z_MIN - 18);
    // Greek pillars parallax
    for (let x = -((camX * 0.45) % 110); x < W + 60; x += 110) {
      ctx.fillStyle = '#e5dcc5';
      ctx.fillRect(x, 78, 22, Z_MIN - 96);
      ctx.fillStyle = '#cfc2a5';
      ctx.fillRect(x - 5, 72, 32, 9);
      ctx.fillRect(x - 5, Z_MIN - 24, 32, 8);
    }

    // Isometric tiled road
    ctx.fillStyle = st.ground;
    ctx.fillRect(0, Z_MIN - 18, W, H - (Z_MIN - 18));
    ctx.strokeStyle = st.tile; ctx.lineWidth = 1.5;
    for (let gx = -(camX % 48); gx < W + 48; gx += 48) {
      ctx.beginPath(); ctx.moveTo(gx, Z_MIN - 18); ctx.lineTo(gx - 28, H); ctx.stroke();
    }
    for (let gy = Z_MIN; gy < H; gy += 30) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    }

    // Princess at stage end
    const pxEnd = stageLen - 65 - camX;
    if (pxEnd < W + 40) {
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(pxEnd - 8, 250, 16, 26);
      ctx.fillStyle = '#fde2c4';
      ctx.beginPath(); ctx.arc(pxEnd, 244, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('HELP!', pxEnd, 232);
    }

    // Depth-sorted entities
    const renderList = [];
    for (const d of drops) renderList.push({ z: d.z, draw: () => drawDrop(d) });
    for (const e of enemies) renderList.push({ z: e.z, draw: () => drawEnemy(e) });
    for (const p of players) if (p.hp > 0) renderList.push({ z: p.z, draw: () => drawPlayer(p) });
    renderList.sort((a, b) => a.z - b.z);
    for (const r of renderList) r.draw();

    for (const pr of projs) {
      const sx = pr.x - camX;
      ctx.fillStyle = pr.col;
      ctx.fillRect(sx - 9, pr.z + pr.y - 3, 18, 5);
    }
    for (const pt of particles) {
      ctx.fillStyle = pt.col;
      ctx.fillRect(pt.x - camX - 2, pt.z + pt.y - 2, 4, 4);
    }

    // Top HUD
    ctx.fillStyle = 'rgba(20,16,12,0.86)';
    ctx.fillRect(0, 0, W, 38);
    ctx.fillStyle = '#ffd580'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${st.name}   SCORE ${score}`, 10, 23);
    players.forEach((p, idx) => {
      const bx = W - 185 - idx * 145;
      ctx.fillStyle = '#334155'; ctx.fillRect(bx, 11, 110, 14);
      ctx.fillStyle = p.num === 1 ? '#dc2626' : '#2563eb';
      ctx.fillRect(bx, 11, 110 * clamp(p.hp / p.maxHp, 0, 1), 14);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`P${p.num} ×${p.lives} ${WEAPONS[p.weapon].name}`, bx + 4, 22);
    });

    // Boss HP bar
    const boss = enemies.find((e) => e.type === 'boss');
    if (boss) {
      ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(105, H - 28, W - 210, 16);
      ctx.fillStyle = '#dc2626'; ctx.fillRect(107, H - 26, (W - 214) * clamp(boss.hp / boss.maxHp, 0, 1), 12);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(boss.name, W / 2, H - 16);
    }
  }

  function drawDrop(d) {
    const sx = d.x - camX;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(sx, d.z, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
    if (d.kind === 'chicken') {
      ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.ellipse(sx, d.z - 8, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef3c7'; ctx.fillRect(sx + 6, d.z - 10, 6, 3);
    } else {
      ctx.fillStyle = WEAPONS[d.weapon].col;
      ctx.fillRect(sx - 10, d.z - 11, 20, 5);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(WEAPONS[d.weapon].name.slice(-2), sx, d.z - 15);
    }
  }

  function drawPlayer(p) {
    const sx = p.x - camX;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(sx, p.z, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
    if (p.invuln > 0 && Math.floor(p.invuln * 14) % 2 === 0) ctx.globalAlpha = 0.5;
    ctx.translate(sx, p.z + p.y);
    ctx.scale(p.facing, 1);
    ctx.fillStyle = p.armor; ctx.fillRect(-9, -28, 18, 22);
    ctx.fillStyle = '#fde2c4'; ctx.fillRect(-6, -38, 12, 11);
    ctx.fillStyle = '#d97706'; ctx.fillRect(-7, -41, 14, 7);
    ctx.fillStyle = p.crest; ctx.beginPath(); ctx.arc(0, -43, 8, Math.PI, 0); ctx.fill();
    // Weapon
    const w = WEAPONS[p.weapon];
    ctx.strokeStyle = w.col; ctx.lineWidth = p.weapon === 'hammer' ? 6 : 3.5;
    const ang = p.atkT > 0 ? 0.1 : -0.9;
    const len = p.weapon === 'spear' ? 38 : 24;
    ctx.beginPath(); ctx.moveTo(6, -18); ctx.lineTo(6 + Math.cos(ang) * len, -18 + Math.sin(ang) * len); ctx.stroke();
    ctx.restore();
  }

  function drawEnemy(e) {
    const sx = e.x - camX;
    const sc = e.type === 'boss' ? 1.65 : e.type === 'brute' ? 1.25 : 1;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(sx, e.z, 13 * sc, 5 * sc, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(sx, e.z + e.y);
    ctx.scale(e.facing * sc, sc);
    ctx.fillStyle = e.hurtT > 0 ? '#fff' : e.col;
    ctx.fillRect(-10, -30, 20, 24);
    ctx.fillStyle = e.type === 'boss' ? '#fef08a' : '#d6d3d1';
    ctx.beginPath(); ctx.arc(0, -37, 8, 0, Math.PI * 2); ctx.fill();
    if (e.type === 'boss') {
      ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(3, -37, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // Mini HP bar
    if (e.type !== 'boss') {
      ctx.fillStyle = '#1f2937'; ctx.fillRect(sx - 14, e.z - 48 * sc, 28, 4);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(sx - 14, e.z - 48 * sc, 28 * clamp(e.hp / e.maxHp, 0, 1), 4);
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, stageIdx, score, enemies: enemies.length }), showTitle };
}

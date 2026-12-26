// 闪客快打 2 (Crazy Flasher 2) — Andy Law 2.5D street belt-scroller brawler + gun drops.
import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js';

const W = 600, H = 350;
const LANE_MIN = 215, LANE_MAX = 326;

export async function startCrazyFlasher2({ canvas, overlay, unlockBtn, audioBtn }) {
  wireLauncherChrome();
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  const sndMap = await fetch('data/sounds.json?v=1').then((r) => r.json()).catch(() => ({}));
  await sound.loadAll(sndMap);

  const STAGES = [
    { id: 1, name: 'STAGE 1 · 暗巷街头', sky: '#242936', wall: '#3e3d42', road: '#2d2e33', waves: 3, boss: '铁拳屠夫' },
    { id: 2, name: 'STAGE 2 · 废旧仓库', sky: '#2e251e', wall: '#4d3b2e', road: '#302b27', waves: 3, boss: '双刀狂徒' },
    { id: 3, name: 'STAGE 3 · 午夜码头', sky: '#192638', wall: '#2e3c4d', road: '#252a30', waves: 4, boss: '重机枪队长' },
    { id: 4, name: 'STAGE 4 · 黑帮总部', sky: '#2c181b', wall: '#4a262a', road: '#262124', waves: 4, boss: 'BOSS 暗黑教父' },
  ];
  const WEAPONS = [
    { id: 'fist', name: '徒手格斗', dmg: 18, range: 54, cd: 0.24, ammo: -1 },
    { id: 'blade', name: '军用匕首', dmg: 30, range: 64, cd: 0.22, ammo: 28 },
    { id: 'pistol', name: '沙漠之鹰', dmg: 34, range: 420, cd: 0.26, ammo: 18, gun: true },
    { id: 'shotgun', name: '暴徒霰弹', dmg: 54, range: 260, cd: 0.55, ammo: 10, gun: true, spread: true },
  ];

  let godMode = false;
  let state = 'menu'; // menu | play | pause | gameover
  let stageIdx = 0, waveIdx = 0, score = 0, kills = 0, win = false;
  let camX = 0, stageLen = 1400, lockX = 0, locked = false;
  let player = null, enemies = [], bullets = [], pickups = [], fx = [];
  let keys = {};

  unlockBtn.onclick = () => {
    godMode = !godMode;
    unlockBtn.classList.toggle('active', godMode);
    unlockBtn.textContent = godMode ? '🔓 无敌+无限弹药' : '🔒 经典模式';
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  function spawnWave(isBoss = false) {
    const st = STAGES[stageIdx];
    const baseX = camX + W + 40;
    const n = isBoss ? 3 : 4 + stageIdx;
    for (let i = 0; i < n; i++) {
      const boss = isBoss && i === 0;
      const armed = !boss && Math.random() < 0.3;
      enemies.push({
        x: (i % 2 === 0 ? baseX : Math.max(40, camX - 30)) + rand(-25, 25),
        y: rand(LANE_MIN + 8, LANE_MAX - 8), z: 0, vz: 0, dir: -1,
        hp: boss ? 260 + stageIdx * 80 : (armed ? 75 : 55) + stageIdx * 16,
        maxHp: boss ? 260 + stageIdx * 80 : (armed ? 75 : 55) + stageIdx * 16,
        spd: boss ? 1.55 : rand(1.15, 1.7),
        dmg: boss ? 18 : 10,
        boss, armed, name: boss ? st.boss : (armed ? '枪手' : '混混'),
        col: boss ? '#b82828' : (armed ? '#426b8c' : '#526149'),
        atkCd: rand(0.6, 1.4), hurtT: 0,
      });
    }
    if (Math.random() < 0.75) {
      const pool = ['blade', 'pistol', 'shotgun', 'med'];
      pickups.push({ x: camX + rand(140, W - 140), y: rand(LANE_MIN + 15, LANE_MAX - 15), kind: pool[Math.floor(Math.random() * pool.length)] });
    }
  }

  function startGame() {
    state = 'play'; overlay.innerHTML = '';
    waveIdx = 0; camX = 0; lockX = 240; locked = true;
    enemies = []; bullets = []; pickups = []; fx = [];
    win = false;
    player = {
      x: 110, y: 270, z: 0, vz: 0, dir: 1,
      hp: 100, maxHp: 100, rage: 40,
      weapIdx: 0, ammo: { blade: 0, pistol: 12, shotgun: 0 },
      atkCd: 0, combo: 0, hurtT: 0, invT: 0,
    };
    spawnWave(false);
    sound.play('click', 0.4);
  }

  function renderMenu() {
    state = 'menu';
    overlay.innerHTML = `
      <div class="ag-screen">
        <div class="ag-row" style="justify-content:space-between;">
          <div class="ag-logo">CRAZY FLASHER 2<small>闪客快打 2 · ANDY LAW 2.5D STREET BRAWLER</small></div>
        </div>
        <div class="ag-grid" style="--cols:2;">
          ${STAGES.map((s, i) => `
            <div class="ag-opt ${stageIdx === i ? 'active' : ''}" data-st="${i}">
              <b>${s.name}</b>
              ${s.waves} 波敌人 · 首领：${s.boss}
            </div>
          `).join('')}
        </div>
        <div class="ag-row" style="justify-content:space-between;">
          <span class="ag-sub">WASD 移动 · J 拳脚/开枪 · K 跳跃 · L 必杀技 · Q 切武器</span>
          <button class="ag-btn primary" id="cf2-go">▶ 街头开战 START</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-st]').forEach((el) => el.onclick = () => { stageIdx = Number(el.dataset.st); renderMenu(); });
    overlay.querySelector('#cf2-go').onclick = startGame;
  }

  function renderPause() {
    overlay.innerHTML = `<div class="ag-modal-wrap"><div class="ag-card" style="text-align:center;">
      <h3>街头暂停 · PAUSED</h3>
      <p>得分 ${score} · 击倒 ${kills}</p>
      <div class="ag-row" style="justify-content:center;">
        <button class="ag-btn primary" id="cf2-res">继续</button>
        <button class="ag-btn" id="cf2-rst">重玩本关</button>
        <button class="ag-btn" id="cf2-mn">返回选关</button>
      </div></div></div>`;
    overlay.querySelector('#cf2-res').onclick = () => { state = 'play'; overlay.innerHTML = ''; };
    overlay.querySelector('#cf2-rst').onclick = startGame;
    overlay.querySelector('#cf2-mn').onclick = renderMenu;
  }

  function renderEnd() {
    state = 'gameover';
    sound.play(win ? 'win' : 'lose', 0.5);
    overlay.innerHTML = `<div class="ag-modal-wrap"><div class="ag-card" style="text-align:center;">
      <h3 style="font-size:20px;">${win ? '🏆 街区清场 STAGE CLEAR!' : '💀 闪客倒下 GAME OVER'}</h3>
      <p>总分：<b>${score}</b> · 击倒数：<b>${kills}</b></p>
      <div class="ag-row" style="justify-content:center;">
        ${win && stageIdx < STAGES.length - 1 ? `<button class="ag-btn primary" id="cf2-next">下一街区</button>` : `<button class="ag-btn primary" id="cf2-ag">再来一战</button>`}
        <button class="ag-btn" id="cf2-mn">返回主菜单</button>
      </div></div></div>`;
    const nx = overlay.querySelector('#cf2-next');
    if (nx) nx.onclick = () => { stageIdx++; startGame(); };
    const ag = overlay.querySelector('#cf2-ag');
    if (ag) ag.onclick = startGame;
    overlay.querySelector('#cf2-mn').onclick = renderMenu;
  }

  function doAttack() {
    if (player.atkCd > 0) return;
    let w = WEAPONS[player.weapIdx];
    if (w.ammo > 0 && !godMode && (player.ammo[w.id] || 0) <= 0) {
      player.weapIdx = 0; w = WEAPONS[0];
    }
    player.atkCd = w.cd;
    player.combo = (player.combo % 3) + 1;
    if (w.gun) {
      if (!godMode) player.ammo[w.id]--;
      const rays = w.spread ? [-0.14, 0, 0.14] : [0];
      rays.forEach((off) => bullets.push({ team: 0, x: player.x + player.dir * 20, y: player.y - 26 - player.z, vx: player.dir * 13, vy: off * 6, dmg: w.dmg, life: 0.7 }));
      sound.play('shoot', 0.45);
      fx.push({ x: player.x + player.dir * 24, y: player.y - 26 - player.z, r: 10, col: '#ffd966', life: 0.12 });
    } else {
      if (w.ammo > 0 && !godMode) player.ammo[w.id]--;
      sound.play('hit', 0.42);
      fx.push({ x: player.x + player.dir * 28, y: player.y - 24 - player.z, r: 18, col: '#f5b84b', life: 0.14 });
      enemies.forEach((e) => {
        if (Math.abs(e.y - player.y) < 30 && Math.abs(e.x - (player.x + player.dir * 26)) < w.range) {
          const dmg = w.dmg + (player.combo === 3 ? 10 : 0);
          e.hp -= dmg; e.hurtT = 0.2; e.x += player.dir * (player.combo === 3 ? 22 : 9);
          player.rage = Math.min(100, player.rage + 8);
          score += 25;
        }
      });
    }
  }

  function doSuper() {
    if (player.rage < 50 && !godMode) return;
    if (!godMode) player.rage -= 50;
    sound.play('super', 0.55);
    fx.push({ x: player.x, y: player.y - 22, r: 115, col: '#ff6a2b', life: 0.35 });
    enemies.forEach((e) => {
      if (Math.hypot(e.x - player.x, e.y - player.y) < 150) {
        e.hp -= 85; e.hurtT = 0.45; e.x += Math.sign(e.x - player.x || 1) * 42;
      }
    });
  }

  function step(dt) {
    if (state !== 'play') return;
    player.atkCd = Math.max(0, player.atkCd - dt);
    player.hurtT = Math.max(0, player.hurtT - dt);
    player.invT = Math.max(0, player.invT - dt);
    if (godMode) { player.hp = player.maxHp; player.rage = 100; }

    let dx = 0, dy = 0;
    if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
    if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
    if (dx) player.dir = dx;
    const maxRight = locked ? camX + W - 26 : stageLen - 26;
    player.x = clamp(player.x + dx * 185 * dt, camX + 24, maxRight);
    player.y = clamp(player.y + dy * 125 * dt, LANE_MIN, LANE_MAX);
    if (player.z > 0 || player.vz > 0) {
      player.z += player.vz * dt; player.vz -= 680 * dt;
      if (player.z < 0) { player.z = 0; player.vz = 0; }
    }
    if (!locked) {
      camX = clamp(Math.max(camX, player.x - 240), 0, stageLen - W);
      if (camX >= lockX) {
        locked = true;
        spawnWave(waveIdx === STAGES[stageIdx].waves - 1);
      }
    }

    // Pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      if (Math.hypot(p.x - player.x, p.y - player.y) < 28) {
        if (p.kind === 'med') player.hp = Math.min(player.maxHp, player.hp + 40);
        else {
          const w = WEAPONS.find((x) => x.id === p.kind);
          player.ammo[p.kind] = (player.ammo[p.kind] || 0) + (w ? w.ammo : 12);
          player.weapIdx = WEAPONS.indexOf(w);
        }
        sound.play('coin', 0.42);
        pickups.splice(i, 1);
      }
    }

    // Enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.hurtT = Math.max(0, e.hurtT - dt);
      e.atkCd = Math.max(0, e.atkCd - dt);
      const tx = player.x - e.x, ty = player.y - e.y;
      e.dir = tx >= 0 ? 1 : -1;
      if (e.hurtT <= 0) {
        const stopDist = e.armed ? 175 : 42;
        if (Math.abs(tx) > stopDist || Math.abs(ty) > 16) {
          e.x += Math.sign(tx) * e.spd * 72 * dt;
          e.y = clamp(e.y + Math.sign(ty) * e.spd * 48 * dt, LANE_MIN, LANE_MAX);
        } else if (e.atkCd <= 0) {
          e.atkCd = e.boss ? 0.9 : 1.25;
          if (e.armed) {
            bullets.push({ team: 1, x: e.x + e.dir * 16, y: e.y - 26, vx: e.dir * 8.5, vy: 0, dmg: e.dmg, life: 1.0 });
            sound.play('shoot', 0.25);
          } else if (player.invT <= 0 && !godMode && player.z < 18) {
            player.hp = Math.max(0, player.hp - e.dmg);
            player.hurtT = 0.25; player.invT = 0.45;
            sound.play('hit', 0.35);
            if (player.hp <= 0) { win = false; renderEnd(); return; }
          }
        }
      }
      if (e.hp <= 0) {
        kills++; score += e.boss ? 500 : 120;
        player.rage = Math.min(100, player.rage + 14);
        sound.play('boom', 0.35);
        fx.push({ x: e.x, y: e.y - 20, r: 22, col: '#e85a38', life: 0.25 });
        enemies.splice(i, 1);
      }
    }

    if (locked && enemies.length === 0) {
      waveIdx++;
      if (waveIdx >= STAGES[stageIdx].waves) { win = true; renderEnd(); return; }
      locked = false;
      lockX = Math.min(stageLen - W, camX + 340);
    }

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx; b.y += b.vy; b.life -= dt;
      let rm = b.life <= 0 || b.x < camX - 20 || b.x > camX + W + 20;
      if (!rm && b.team === 0) {
        for (const e of enemies) {
          if (Math.abs(b.x - e.x) < 18 && Math.abs(b.y - (e.y - 24)) < 26) {
            e.hp -= b.dmg; e.hurtT = 0.14; score += 30; rm = true; break;
          }
        }
      } else if (!rm && b.team === 1 && !godMode && player.invT <= 0) {
        if (Math.abs(b.x - player.x) < 15 && Math.abs(b.y - (player.y - 24 - player.z)) < 24) {
          player.hp = Math.max(0, player.hp - b.dmg); player.invT = 0.45; rm = true;
          if (player.hp <= 0) { win = false; renderEnd(); return; }
        }
      }
      if (rm) bullets.splice(i, 1);
    }

    fx.forEach((f) => { f.life -= dt; }); fx = fx.filter((f) => f.life > 0);
  }

  function drawChar(x, y, z, dir, col, headCol, hp, maxHp, isBig = false, label = '') {
    const s = isBig ? 1.32 : 1;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 2, 16 * s, 5 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(0, -z);
    ctx.fillStyle = '#1b1d22'; ctx.fillRect(-7 * s, -18 * s, 5 * s, 18 * s); ctx.fillRect(2 * s, -18 * s, 5 * s, 18 * s);
    ctx.fillStyle = col; ctx.fillRect(-10 * s, -40 * s, 20 * s, 24 * s);
    ctx.fillStyle = headCol; ctx.beginPath(); ctx.arc(0, -48 * s, 8 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d93829'; ctx.fillRect(-8 * s, -52 * s, 16 * s, 3 * s);
    ctx.fillStyle = '#202226'; ctx.fillRect(dir > 0 ? 4 : -18 * s, -34 * s, 14 * s, 5 * s);
    if (hp < maxHp || isBig) {
      ctx.fillStyle = '#111'; ctx.fillRect(-18, -64 * s, 36, 4);
      ctx.fillStyle = '#e85842'; ctx.fillRect(-17, -63 * s, 34 * clamp(hp / maxHp, 0, 1), 2);
    }
    if (label) {
      ctx.fillStyle = '#f5c663'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(label, 0, -68 * s);
    }
    ctx.restore();
  }

  function draw() {
    const st = STAGES[stageIdx];
    ctx.fillStyle = st.sky; ctx.fillRect(0, 0, W, 110);
    ctx.fillStyle = st.wall; ctx.fillRect(0, 110, W, 100);
    ctx.fillStyle = st.road; ctx.fillRect(0, 210, W, H - 210);
    ctx.strokeStyle = 'rgba(255,215,100,0.28)'; ctx.setLineDash([20, 16]); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-(camX % 36), 278); ctx.lineTo(W, 278); ctx.stroke(); ctx.setLineDash([]);

    ctx.save(); ctx.translate(-camX, 0);
    for (let bx = 30; bx < stageLen; bx += 140) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(bx, 126, 70, 74);
      ctx.fillStyle = 'rgba(255,210,120,0.18)'; ctx.fillRect(bx + 12, 138, 18, 22); ctx.fillRect(bx + 40, 138, 18, 22);
    }

    pickups.forEach((p) => {
      ctx.fillStyle = p.kind === 'med' ? '#4ec27a' : '#f0b243';
      ctx.fillRect(p.x - 10, p.y - 14, 20, 14);
      ctx.fillStyle = '#111'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
      ctx.fillText(p.kind === 'med' ? '+' : p.kind[0].toUpperCase(), p.x, p.y - 4);
    });

    const list = [...enemies.map((e) => ({ y: e.y, fn: () => drawChar(e.x, e.y, e.z, e.dir, e.col, '#e8c4a0', e.hp, e.maxHp, e.boss, e.boss ? e.name : '') }))];
    if (player) list.push({ y: player.y, fn: () => drawChar(player.x, player.y, player.z, player.dir, '#2b3240', '#f0ceb0', player.hp, player.maxHp, false, '') });
    list.sort((a, b) => a.y - b.y).forEach((o) => o.fn());

    bullets.forEach((b) => { ctx.fillStyle = b.team === 0 ? '#ffe785' : '#ff6b57'; ctx.fillRect(b.x - 4, b.y - 2, 8, 4); });
    fx.forEach((f) => { ctx.strokeStyle = f.col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke(); });
    ctx.restore();

    if (state === 'play' || state === 'pause') {
      ctx.fillStyle = 'rgba(16, 14, 14, 0.88)'; ctx.fillRect(0, 0, W, 36);
      ctx.fillStyle = '#111'; ctx.fillRect(10, 8, 120, 10);
      ctx.fillStyle = '#e04838'; ctx.fillRect(10, 8, 120 * clamp(player.hp / player.maxHp, 0, 1), 10);
      ctx.fillStyle = '#111'; ctx.fillRect(10, 21, 120, 7);
      ctx.fillStyle = '#f2b84b'; ctx.fillRect(10, 21, 120 * (player.rage / 100), 7);
      const w = WEAPONS[player.weapIdx];
      ctx.fillStyle = '#f5f0e0'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left';
      ctx.fillText(`[Q] ${w.name} (${w.ammo < 0 || godMode ? '∞' : (player.ammo[w.id] || 0)})`, 142, 22);
      ctx.textAlign = 'right'; ctx.fillStyle = '#f2b84b';
      ctx.fillText(`${locked ? `WAVE ${waveIdx + 1}/${st.waves}` : 'GO ▶▶'}  SCORE ${score}`, W - 12, 22);
    }
  }

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (state === 'play') {
      if (e.code === 'KeyJ' || e.code === 'KeyB') doAttack();
      else if ((e.code === 'KeyK' || e.code === 'KeyN') && player.z === 0) { player.vz = 320; sound.play('jump', 0.35); }
      else if (e.code === 'KeyL' || e.code === 'KeyM') doSuper();
      else if (e.code === 'KeyQ') player.weapIdx = (player.weapIdx + 1) % WEAPONS.length;
      else if (e.code === 'Escape' || e.code === 'KeyP') { state = 'pause'; renderPause(); }
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) {
      state = 'play'; overlay.innerHTML = '';
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  renderMenu();
  startLoop(step, draw);
  return { getState: () => ({ state, stage: stageIdx + 1, score, kills }) };
}

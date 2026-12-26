// 闪客快打 3 (Crazy Flasher 3) — Boxing ring tournament, weapon armory, and hired mercenaries!
import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js';

const W = 600, H = 350;
const LANE_MIN = 205, LANE_MAX = 324;

export async function startCrazyFlasher3({ canvas, overlay, unlockBtn, audioBtn }) {
  wireLauncherChrome();
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  const sndMap = await fetch('data/sounds.json?v=1').then((r) => r.json()).catch(() => ({}));
  await sound.loadAll(sndMap);

  const ARENAS = [
    { id: 0, name: '拳击擂台 · 挑战赛', mode: 'ring', reward: 350, bg: '#262020', enemies: 3, boss: '铁锤拳王' },
    { id: 1, name: '城市干道 · 街头清缴', mode: 'street', reward: 550, bg: '#232830', enemies: 6, boss: '刀疤帮主' },
    { id: 2, name: '地下车库 · 枪林弹雨', mode: 'street', reward: 800, bg: '#1e2422', enemies: 8, boss: '黑衣杀手' },
    { id: 3, name: '摩天楼顶 · 最终决战', mode: 'street', reward: 1500, bg: '#2c1c20', enemies: 10, boss: '暗黑军阀' },
  ];
  const SHOP = [
    { id: 'fist', name: '徒手拳击', dmg: 20, cd: 0.22, range: 52, cost: 0 },
    { id: 'katana', name: '武士太刀', dmg: 38, cd: 0.25, range: 74, cost: 300 },
    { id: 'mp5', name: 'MP5 冲锋枪', dmg: 18, cd: 0.11, range: 460, gun: true, cost: 500 },
    { id: 'ak47', name: 'AK-47 突击步枪', dmg: 30, cd: 0.14, range: 500, gun: true, cost: 900 },
  ];

  let sandbox = false;
  let state = 'menu'; // menu | play | pause | gameover
  let arenaIdx = 0;
  let money = 350, mercCount = 0;
  let owned = new Set(['fist']);
  let weapIdx = 0;
  let player = null, mercs = [], enemies = [], bullets = [], fx = [];
  let leftToSpawn = 0, spawnT = 0, kills = 0, win = false;
  let keys = {};

  unlockBtn.onclick = () => {
    sandbox = !sandbox;
    unlockBtn.classList.toggle('active', sandbox);
    unlockBtn.textContent = sandbox ? '🔓 全武器+$9999' : '🔒 经典模式';
    if (sandbox) { money = 9999; SHOP.forEach((s) => owned.add(s.id)); mercCount = Math.max(mercCount, 2); }
    if (state === 'menu') renderMenu();
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  function ownedList() { return SHOP.filter((s) => owned.has(s.id)); }
  function curWeapon() { const l = ownedList(); return l[weapIdx % l.length] || SHOP[0]; }

  function spawnEnemy(boss = false) {
    const ar = ARENAS[arenaIdx];
    const side = Math.random() < 0.5 ? 40 : W - 40;
    enemies.push({
      x: side, y: rand(LANE_MIN + 10, LANE_MAX - 10), dir: side < W / 2 ? 1 : -1,
      hp: boss ? 260 + arenaIdx * 90 : 65 + arenaIdx * 24,
      maxHp: boss ? 260 + arenaIdx * 90 : 65 + arenaIdx * 24,
      spd: boss ? 1.5 : rand(1.1, 1.65),
      dmg: boss ? 16 : 9,
      gun: !boss && ar.mode === 'street' && Math.random() < 0.35,
      boss, name: boss ? ar.boss : '帮派打手',
      col: boss ? '#b82e24' : '#5e4c3a',
      cd: rand(0.6, 1.3), hurtT: 0,
    });
  }

  function startArena() {
    state = 'play'; overlay.innerHTML = '';
    const ar = ARENAS[arenaIdx];
    enemies = []; bullets = []; fx = []; mercs = [];
    kills = 0; win = false;
    leftToSpawn = ar.enemies; spawnT = 0.4;
    player = { x: 160, y: 265, z: 0, vz: 0, dir: 1, hp: 120, maxHp: 120, rage: 40, cd: 0, invT: 0 };
    if (ar.mode === 'street') {
      for (let i = 0; i < mercCount; i++) {
        mercs.push({ x: 95 - i * 32, y: 245 + i * 34, hp: 140, maxHp: 140, cd: 0 });
      }
    }
    spawnEnemy(false); leftToSpawn--;
    sound.play('click', 0.4);
  }

  function renderMenu() {
    state = 'menu';
    overlay.innerHTML = `
      <div class="ag-screen">
        <div class="ag-row" style="justify-content:space-between;">
          <div class="ag-logo">CRAZY FLASHER 3<small>闪客快打 3 · 擂台赛 · 枪械军火库 · 雇佣兵保镖</small></div>
          <span style="color:#ffbe78;font-weight:800;font-size:13px;">资金 $${money} · 保镖 ${mercCount}/2</span>
        </div>
        <div class="ag-grid" style="--cols:2;">
          ${ARENAS.map((a, i) => `
            <div class="ag-opt ${arenaIdx === i ? 'active' : ''}" data-ar="${i}">
              <b>${a.name}</b>
              ${a.mode === 'ring' ? '纯拳击擂台' : '枪战+保镖'} · 赏金 $${a.reward} · 首领 ${a.boss}
            </div>
          `).join('')}
        </div>
        <div class="ag-row">
          ${SHOP.map((s) => `
            <button class="ag-chip ${owned.has(s.id) ? 'active' : ''}" data-buy="${s.id}">
              ${s.name} ${owned.has(s.id) ? '✓' : `$${s.cost}`}
            </button>
          `).join('')}
          <button class="ag-chip" id="cf3-hire">雇佣保镖 $400 (${mercCount}/2)</button>
        </div>
        <div class="ag-row" style="justify-content:space-between;">
          <span class="ag-sub">WASD 移动 · J 攻击/射击 · K 跳 · L 必杀 · Q 切武器</span>
          <button class="ag-btn primary" id="cf3-go">▶ 进入赛场 FIGHT</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-ar]').forEach((el) => el.onclick = () => { arenaIdx = Number(el.dataset.ar); renderMenu(); });
    overlay.querySelectorAll('[data-buy]').forEach((b) => b.onclick = () => {
      const s = SHOP.find((x) => x.id === b.dataset.buy);
      if (!owned.has(s.id) && money >= s.cost) { money -= s.cost; owned.add(s.id); sound.play('coin', 0.45); renderMenu(); }
    });
    overlay.querySelector('#cf3-hire').onclick = () => {
      if (mercCount < 2 && money >= 400) { money -= 400; mercCount++; sound.play('coin', 0.45); renderMenu(); }
    };
    overlay.querySelector('#cf3-go').onclick = startArena;
  }

  function renderPause() {
    overlay.innerHTML = `<div class="ag-modal-wrap"><div class="ag-card" style="text-align:center;">
      <h3>暂停 · PAUSED</h3>
      <div class="ag-row" style="justify-content:center;">
        <button class="ag-btn primary" id="cf3-res">继续</button>
        <button class="ag-btn" id="cf3-rst">重来</button>
        <button class="ag-btn" id="cf3-mn">返回商店</button>
      </div></div></div>`;
    overlay.querySelector('#cf3-res').onclick = () => { state = 'play'; overlay.innerHTML = ''; };
    overlay.querySelector('#cf3-rst').onclick = startArena;
    overlay.querySelector('#cf3-mn').onclick = renderMenu;
  }

  function renderEnd() {
    state = 'gameover';
    if (win) money += ARENAS[arenaIdx].reward;
    sound.play(win ? 'win' : 'lose', 0.5);
    overlay.innerHTML = `<div class="ag-modal-wrap"><div class="ag-card" style="text-align:center;">
      <h3 style="font-size:20px;">${win ? `🏆 胜出！获得赏金 $${ARENAS[arenaIdx].reward}` : '💀 战败倒地'}</h3>
      <p>击倒敌军：<b>${kills}</b> · 当前资金：<b>$${money}</b></p>
      <div class="ag-row" style="justify-content:center;">
        <button class="ag-btn primary" id="cf3-mn">前往军火库/选关</button>
        <button class="ag-btn" id="cf3-ag">再打一场</button>
      </div></div></div>`;
    overlay.querySelector('#cf3-mn').onclick = renderMenu;
    overlay.querySelector('#cf3-ag').onclick = startArena;
  }

  function attack() {
    if (player.cd > 0) return;
    const ar = ARENAS[arenaIdx];
    const w = ar.mode === 'ring' ? SHOP[0] : curWeapon();
    player.cd = w.cd;
    if (w.gun) {
      bullets.push({ team: 0, x: player.x + player.dir * 20, y: player.y - 26 - player.z, vx: player.dir * 14, dmg: w.dmg, life: 0.7 });
      sound.play('shoot', 0.35);
    } else {
      sound.play('hit', 0.4);
      fx.push({ x: player.x + player.dir * 28, y: player.y - 26 - player.z, r: 18, col: '#ffbe78', life: 0.14 });
      enemies.forEach((e) => {
        if (Math.abs(e.y - player.y) < 30 && Math.abs(e.x - (player.x + player.dir * 24)) < w.range) {
          e.hp -= w.dmg; e.hurtT = 0.2; e.x += player.dir * 12; player.rage = Math.min(100, player.rage + 9);
        }
      });
    }
  }

  function step(dt) {
    if (state !== 'play') return;
    player.cd = Math.max(0, player.cd - dt);
    player.invT = Math.max(0, player.invT - dt);
    if (sandbox) { player.hp = player.maxHp; player.rage = 100; }

    let dx = 0, dy = 0;
    if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
    if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
    if (dx) player.dir = dx;
    player.x = clamp(player.x + dx * 190 * dt, 34, W - 34);
    player.y = clamp(player.y + dy * 125 * dt, LANE_MIN, LANE_MAX);
    if (player.z > 0 || player.vz > 0) {
      player.z += player.vz * dt; player.vz -= 680 * dt;
      if (player.z < 0) { player.z = 0; player.vz = 0; }
    }
    if (keys['KeyJ']) attack();

    spawnT -= dt;
    if (spawnT <= 0 && leftToSpawn > 0 && enemies.length < 4) {
      spawnEnemy(leftToSpawn === 1); leftToSpawn--; spawnT = 1.6;
    }

    // Mercenaries AI
    mercs.forEach((m) => {
      m.cd = Math.max(0, m.cd - dt);
      const tgt = enemies[0];
      if (tgt) {
        if (Math.abs(tgt.y - m.y) > 14) m.y += Math.sign(tgt.y - m.y) * 65 * dt;
        if (m.cd <= 0) {
          m.cd = 0.55;
          bullets.push({ team: 0, x: m.x + Math.sign(tgt.x - m.x) * 16, y: m.y - 24, vx: Math.sign(tgt.x - m.x) * 11, dmg: 16, life: 0.7 });
        }
      }
    });

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.hurtT = Math.max(0, e.hurtT - dt); e.cd = Math.max(0, e.cd - dt);
      const tx = player.x - e.x, ty = player.y - e.y;
      e.dir = tx >= 0 ? 1 : -1;
      if (e.hurtT <= 0) {
        const sd = e.gun ? 180 : 42;
        if (Math.abs(tx) > sd || Math.abs(ty) > 16) {
          e.x = clamp(e.x + Math.sign(tx) * e.spd * 75 * dt, 26, W - 26);
          e.y = clamp(e.y + Math.sign(ty) * e.spd * 48 * dt, LANE_MIN, LANE_MAX);
        } else if (e.cd <= 0) {
          e.cd = e.boss ? 0.85 : 1.15;
          if (e.gun) bullets.push({ team: 1, x: e.x + e.dir * 16, y: e.y - 26, vx: e.dir * 9, dmg: e.dmg, life: 0.9 });
          else if (player.invT <= 0 && !sandbox && player.z < 18) {
            player.hp = Math.max(0, player.hp - e.dmg); player.invT = 0.42; sound.play('hit', 0.35);
            if (player.hp <= 0) { win = false; renderEnd(); return; }
          }
        }
      }
      if (e.hp <= 0) {
        kills++; money += e.boss ? 120 : 35; player.rage = Math.min(100, player.rage + 14);
        sound.play('boom', 0.35); enemies.splice(i, 1);
      }
    }
    if (leftToSpawn <= 0 && enemies.length === 0) { win = true; renderEnd(); return; }

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx; b.life -= dt;
      let rm = b.life <= 0 || b.x < 0 || b.x > W;
      if (!rm && b.team === 0) {
        for (const e of enemies) if (Math.abs(b.x - e.x) < 18 && Math.abs(b.y - (e.y - 24)) < 26) { e.hp -= b.dmg; e.hurtT = 0.1; rm = true; break; }
      } else if (!rm && b.team === 1 && !sandbox && player.invT <= 0) {
        if (Math.abs(b.x - player.x) < 15 && Math.abs(b.y - (player.y - 24 - player.z)) < 24) {
          player.hp = Math.max(0, player.hp - b.dmg); player.invT = 0.4; rm = true;
          if (player.hp <= 0) { win = false; renderEnd(); return; }
        }
      }
      if (rm) bullets.splice(i, 1);
    }
    fx.forEach((f) => { f.life -= dt; }); fx = fx.filter((f) => f.life > 0);
  }

  function drawBody(x, y, z, dir, col, hp, maxHp, big = false, tag = '') {
    const s = big ? 1.3 : 1;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 2, 15 * s, 5 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(0, -z);
    ctx.fillStyle = '#1b1d22'; ctx.fillRect(-7 * s, -18 * s, 5 * s, 18 * s); ctx.fillRect(2 * s, -18 * s, 5 * s, 18 * s);
    ctx.fillStyle = col; ctx.fillRect(-10 * s, -40 * s, 20 * s, 24 * s);
    ctx.fillStyle = '#f0ceb0'; ctx.beginPath(); ctx.arc(0, -48 * s, 8 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#222'; ctx.fillRect(dir > 0 ? 4 : -18 * s, -34 * s, 14 * s, 5 * s);
    if (hp < maxHp || big) {
      ctx.fillStyle = '#111'; ctx.fillRect(-16, -62 * s, 32, 4);
      ctx.fillStyle = '#e85842'; ctx.fillRect(-15, -61 * s, 30 * clamp(hp / maxHp, 0, 1), 2);
    }
    if (tag) { ctx.fillStyle = '#ffbe78'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(tag, 0, -67 * s); }
    ctx.restore();
  }

  function draw() {
    const ar = ARENAS[arenaIdx];
    ctx.fillStyle = ar.bg; ctx.fillRect(0, 0, W, H);
    if (ar.mode === 'ring') {
      ctx.fillStyle = '#40342e'; ctx.fillRect(26, 196, W - 52, 138);
      ctx.strokeStyle = '#d93829'; ctx.lineWidth = 4;
      for (const ry of [162, 180, 198]) { ctx.beginPath(); ctx.moveTo(26, ry); ctx.lineTo(W - 26, ry); ctx.stroke(); }
    } else {
      ctx.fillStyle = '#363b42'; ctx.fillRect(0, 195, W, H - 195);
    }
    mercs.forEach((m) => drawBody(m.x, m.y, 0, 1, '#3b7348', m.hp, m.maxHp, false, '保镖'));
    enemies.forEach((e) => drawBody(e.x, e.y, 0, e.dir, e.col, e.hp, e.maxHp, e.boss, e.boss ? e.name : ''));
    if (player) drawBody(player.x, player.y, player.z, player.dir, '#2b3a54', player.hp, player.maxHp);
    bullets.forEach((b) => { ctx.fillStyle = b.team === 0 ? '#ffe785' : '#ff6b57'; ctx.fillRect(b.x - 4, b.y - 2, 8, 4); });
    fx.forEach((f) => { ctx.strokeStyle = f.col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke(); });

    if (state === 'play' || state === 'pause') {
      ctx.fillStyle = 'rgba(18, 15, 13, 0.88)'; ctx.fillRect(0, 0, W, 36);
      ctx.fillStyle = '#111'; ctx.fillRect(10, 8, 120, 10);
      ctx.fillStyle = '#53cc77'; ctx.fillRect(10, 8, 120 * clamp(player.hp / player.maxHp, 0, 1), 10);
      ctx.fillStyle = '#111'; ctx.fillRect(10, 21, 120, 7);
      ctx.fillStyle = '#e07b2b'; ctx.fillRect(10, 21, 120 * (player.rage / 100), 7);
      const w = ar.mode === 'ring' ? SHOP[0] : curWeapon();
      ctx.fillStyle = '#f5f0e0'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left';
      ctx.fillText(`$${money}  [Q] ${w.name}`, 142, 22);
      ctx.textAlign = 'right'; ctx.fillStyle = '#ffbe78';
      ctx.fillText(`LEFT ${leftToSpawn + enemies.length}  KILLS ${kills}`, W - 12, 22);
    }
  }

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (state === 'play') {
      if (e.code === 'KeyK' && player.z === 0) { player.vz = 320; sound.play('jump', 0.35); }
      else if (e.code === 'KeyL' && (player.rage >= 50 || sandbox)) {
        if (!sandbox) player.rage -= 50;
        sound.play('super', 0.55);
        fx.push({ x: player.x, y: player.y - 24, r: 110, col: '#ff9642', life: 0.32 });
        enemies.forEach((en) => { if (Math.hypot(en.x - player.x, en.y - player.y) < 155) { en.hp -= 90; en.hurtT = 0.4; } });
      } else if (e.code === 'KeyQ') weapIdx = (weapIdx + 1) % ownedList().length;
      else if (e.code === 'Escape' || e.code === 'KeyP') { state = 'pause'; renderPause(); }
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { state = 'play'; overlay.innerHTML = ''; }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  renderMenu();
  startLoop(step, draw);
  return { getState: () => ({ state, arena: ARENAS[arenaIdx].name, money, kills }) };
}

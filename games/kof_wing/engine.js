// 拳皇 WING v1.3 (KOF Wing) — Classic 8-fighter 2D KOF arcade fighting game!
import { SoundBank, clamp, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js';

const W = 660, H = 485;
const FLOOR_Y = 415;

export async function startKofWing({ canvas, overlay, unlockBtn, audioBtn }) {
  wireLauncherChrome();
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  const sndMap = await fetch('data/sounds.json?v=1').then((r) => r.json()).catch(() => ({}));
  await sound.loadAll(sndMap);

  const ROSTER = [
    { id: 'kyo', zh: '草薙京', en: 'Kyo', col: '#222833', flame: '#ff6a24', sp: '百八式·暗拂', dm: '大蛇薙', max: '无式·最终决战奥义', spd: 1.06, atk: 100 },
    { id: 'iori', zh: '八神庵', en: 'Iori', col: '#2b202b', flame: '#e0485c', sp: '百八式·暗勾手', dm: '禁千二百十一式·八稚女', max: '里百八式·八酒杯', spd: 1.12, atk: 105 },
    { id: 'mai', zh: '不知火舞', en: 'Mai', col: '#d93829', flame: '#ff9624', sp: '花蝶扇', dm: '超必杀忍蜂', max: '凤凰之舞', spd: 1.18, atk: 94 },
    { id: 'terry', zh: '特瑞', en: 'Terry', col: '#c93828', flame: '#f2b838', sp: '能量波', dm: '能量喷泉', max: '高轨喷泉 MAX', spd: 1.04, atk: 104 },
    { id: 'kdash', zh: "K'", en: "K'", col: '#1f2329', flame: '#ff521c', sp: '扳机烈焰', dm: '热动冲击', max: '链动终结', spd: 1.14, atk: 102 },
    { id: 'ryu', zh: '隆', en: 'Ryu', col: '#e8e4da', flame: '#4cc8f5', sp: '波动拳', dm: '真空波动拳', max: '真·升龙拳', spd: 1.02, atk: 100 },
    { id: 'orochi', zh: '大蛇', en: 'Orochi', col: '#d6d4cc', flame: '#f5e27a', sp: '黑粒子', dm: '阳光普照', max: '混·掏魂灭世', spd: 1.10, atk: 118 },
    { id: 'igniz', zh: '伊格尼斯', en: 'Igniz', col: '#3b4a5e', flame: '#64d8ff', sp: '光链斩', dm: '蓝色圣光', max: '圣光之刃 MAX', spd: 1.12, atk: 116 },
  ];

  let infPow = false;
  let state = 'menu'; // menu | fight | cutin | pause | roundend | over
  let mode = 'arcade'; // arcade | versus | training
  let p1 = 0, p2 = 1, pickTurn = 1;
  let fighters = [], projs = [], fx = [];
  let wins = [0, 0], round = 1, timer = 99, banner = '', cutin = null, shake = 0;
  let keys = {};

  unlockBtn.onclick = () => {
    infPow = !infPow;
    unlockBtn.classList.toggle('active', infPow);
    unlockBtn.textContent = infPow ? '🔥 MAX 无限气 ON' : '🔒 经典模式';
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 静音' : '🔊 音效开';
  };

  function makeF(slot, idx, x, dir, cpu) {
    const r = ROSTER[idx];
    return { slot, r, x, y: FLOOR_Y, vx: 0, vy: 0, dir, cpu, hp: 240, maxHp: 240, pow: (infPow || mode === 'training') ? 300 : 100, cd: 0, hurtT: 0, rollT: 0, block: false, combo: 0, aiT: 0 };
  }

  function startRound() {
    state = 'fight'; overlay.innerHTML = '';
    projs = []; fx = []; cutin = null; timer = 99;
    banner = `ROUND ${round} · READY GO!`;
    setTimeout(() => { if (banner.includes('ROUND')) banner = ''; }, 1200);
    fighters = [makeF(0, p1, 180, 1, false), makeF(1, p2, 480, -1, mode !== 'versus')];
  }

  function startMatch() { round = 1; wins = [0, 0]; startRound(); }

  function renderMenu() {
    state = 'menu';
    overlay.innerHTML = `
      <div class="ag-screen">
        <div class="ag-row" style="justify-content:space-between;">
          <div class="ag-logo">KOF WING v1.3<small>拳皇 WING · 8 FIGHTERS · ROLLING DODGE & MAX DESPERATION</small></div>
          <div class="ag-row">
            <button class="ag-chip ${mode === 'arcade' ? 'active' : ''}" data-m="arcade">1P 闯关</button>
            <button class="ag-chip ${mode === 'versus' ? 'active' : ''}" data-m="versus">1P vs 2P</button>
            <button class="ag-chip ${mode === 'training' ? 'active' : ''}" data-m="training">练习模式</button>
          </div>
        </div>
        <div class="ag-grid" style="--cols:4;">
          ${ROSTER.map((r, i) => `
            <div class="ag-opt ${p1 === i ? 'p1' : (p2 === i ? 'p2' : '')}" data-r="${i}">
              <b style="color:${r.flame};">${r.zh} (${r.en})</b>
              必杀：${r.sp}<br/>超杀：${r.dm}
            </div>
          `).join('')}
        </div>
        <div class="ag-row" style="justify-content:space-between;">
          <span class="ag-sub">P1: ${ROSTER[p1].zh} (蓝框) vs P2: ${ROSTER[p2].zh} (橙框) · J拳 K踢 L滚 U波 I超杀 O隐藏</span>
          <button class="ag-btn primary" id="kof-go">▶ READY GO!</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { mode = b.dataset.m; renderMenu(); });
    overlay.querySelectorAll('[data-r]').forEach((c) => c.onclick = () => {
      const i = Number(c.dataset.r);
      if (pickTurn === 1) { p1 = i; pickTurn = 2; } else { p2 = i; pickTurn = 1; }
      sound.play('click', 0.35); renderMenu();
    });
    overlay.querySelector('#kof-go').onclick = startMatch;
  }

  function renderPause() {
    overlay.innerHTML = `<div class="ag-modal-wrap"><div class="ag-card" style="text-align:center;">
      <h3>格斗暂停 · PAUSED</h3>
      <div class="ag-row" style="justify-content:center;">
        <button class="ag-btn primary" id="kof-res">继续</button>
        <button class="ag-btn" id="kof-rst">重开</button>
        <button class="ag-btn" id="kof-mn">返回选人</button>
      </div></div></div>`;
    overlay.querySelector('#kof-res').onclick = () => { state = 'fight'; overlay.innerHTML = ''; };
    overlay.querySelector('#kof-rst').onclick = startMatch;
    overlay.querySelector('#kof-mn').onclick = renderMenu;
  }

  function renderOver(ws) {
    state = 'over';
    sound.play('win', 0.5);
    overlay.innerHTML = `<div class="ag-modal-wrap"><div class="ag-card" style="text-align:center;">
      <h3 style="font-size:21px;">🏆 ${fighters[ws].r.zh} (${fighters[ws].r.en}) WINS!</h3>
      <p>比分 ${wins[0]} - ${wins[1]}</p>
      <div class="ag-row" style="justify-content:center;">
        <button class="ag-btn primary" id="kof-ag">再来一局</button>
        <button class="ag-btn" id="kof-mn">重新选人</button>
      </div></div></div>`;
    overlay.querySelector('#kof-ag').onclick = startMatch;
    overlay.querySelector('#kof-mn').onclick = renderMenu;
  }

  function strike(f, foe, heavy = false) {
    if (f.cd > 0 || f.hurtT > 0 || f.rollT > 0) return;
    f.cd = heavy ? 0.32 : 0.2;
    f.combo = (f.combo % 3) + 1;
    sound.play('hit', 0.35);
    fx.push({ x: f.x + f.dir * 38, y: f.y - 54, r: heavy ? 26 : 18, col: f.r.flame, life: 0.16 });
    if (Math.abs(foe.x - f.x) < 88 && Math.abs(foe.y - f.y) < 70 && foe.rollT <= 0) {
      const dmg = foe.block ? 4 : Math.round((heavy ? 24 : 15) * (f.r.atk / 100));
      foe.hp = Math.max(0, foe.hp - dmg); foe.hurtT = foe.block ? 0.08 : 0.22;
      foe.vx = f.dir * (heavy ? 8.5 : 4.5);
      f.pow = Math.min(300, f.pow + 22); foe.pow = Math.min(300, foe.pow + 12);
      shake = heavy ? 6 : 3;
    }
  }

  function castWave(f) {
    if (f.cd > 0 || f.hurtT > 0) return;
    f.cd = 0.55;
    projs.push({ owner: f.slot, x: f.x + f.dir * 30, y: f.y - 52, vx: f.dir * 10.5, r: 14, dmg: 26, col: f.r.flame, max: false });
    sound.play('shoot', 0.42);
  }

  function castDM(f, foe, isMax) {
    const cost = isMax ? 300 : 100;
    if (f.pow < cost || state === 'cutin') return;
    if (!infPow && mode !== 'training') f.pow -= cost;
    sound.play('super', 0.58);
    cutin = { f, foe, isMax, t: isMax ? 0.9 : 0.5 };
    state = 'cutin';
  }

  function step(dt) {
    if (state === 'cutin' && cutin) {
      cutin.t -= dt;
      if (cutin.t <= 0) {
        const { f, foe, isMax } = cutin;
        state = 'fight';
        projs.push({ owner: f.slot, x: f.x + f.dir * 34, y: f.y - 52, vx: f.dir * 14, r: isMax ? 38 : 24, dmg: isMax ? 86 : 48, col: f.r.flame, max: isMax });
        if (isMax && Math.abs(foe.x - f.x) < 220) { foe.hp = Math.max(0, foe.hp - 16); shake = 10; }
        cutin = null;
      }
      return;
    }
    if (state !== 'fight') return;
    if (mode !== 'training') timer = Math.max(0, timer - dt);
    shake = Math.max(0, shake - 28 * dt);

    for (const f of fighters) {
      const foe = fighters[1 - f.slot];
      f.cd = Math.max(0, f.cd - dt); f.hurtT = Math.max(0, f.hurtT - dt); f.rollT = Math.max(0, f.rollT - dt);
      if (infPow || mode === 'training') f.pow = 300;
      if (mode === 'training') f.hp = Math.min(f.maxHp, f.hp + 15 * dt);
      let mv = 0; f.block = false;
      if (!f.cpu && f.slot === 0) {
        if (keys['KeyA']) mv -= 1;
        if (keys['KeyD']) mv += 1;
        f.block = Boolean(keys['KeyS']);
      } else if (!f.cpu && f.slot === 1) {
        if (keys['ArrowLeft']) mv -= 1;
        if (keys['ArrowRight']) mv += 1;
        f.block = Boolean(keys['ArrowDown']);
      } else {
        f.aiT -= dt;
        const dx = foe.x - f.x;
        if (Math.abs(dx) > 76) mv = Math.sign(dx);
        if (f.aiT <= 0) {
          f.aiT = 0.35 + Math.random() * 0.4;
          if (Math.abs(dx) < 88) strike(f, foe, Math.random() < 0.4);
          else if (f.pow >= 100 && Math.random() < 0.25) castDM(f, foe, f.pow >= 300);
          else castWave(f);
        }
      }
      if (f.rollT > 0) f.x = clamp(f.x + f.dir * 8, 36, W - 36);
      else if (f.hurtT <= 0 && !f.block) {
        if (mv) { f.vx = mv * 4.5 * f.r.spd; f.dir = mv; } else f.vx *= 0.72;
        f.x = clamp(f.x + f.vx, 36, W - 36);
      } else {
        f.x = clamp(f.x + f.vx, 36, W - 36); f.vx *= 0.85;
      }
      if (f.hurtT <= 0 && mv === 0) f.dir = foe.x >= f.x ? 1 : -1;
      f.vy += 0.7; f.y += f.vy;
      if (f.y >= FLOOR_Y) { f.y = FLOOR_Y; f.vy = 0; }
    }

    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i]; p.x += p.vx;
      const foe = fighters[1 - p.owner];
      let rm = p.x < -40 || p.x > W + 40;
      if (!rm && foe.rollT <= 0 && Math.abs(p.x - foe.x) < p.r + 22 && Math.abs(p.y - (foe.y - 50)) < p.r + 44) {
        foe.hp = Math.max(0, foe.hp - (foe.block && !p.max ? p.dmg * 0.3 : p.dmg));
        foe.hurtT = 0.24; foe.vx = Math.sign(p.vx) * (p.max ? 12 : 6); shake = p.max ? 11 : 5;
        fx.push({ x: p.x, y: p.y, r: p.r * 1.6, col: p.col, life: 0.25 });
        sound.play('boom', 0.4); rm = true;
      }
      if (rm) projs.splice(i, 1);
    }
    fx.forEach((e) => { e.life -= dt; }); fx = fx.filter((e) => e.life > 0);

    if (mode !== 'training' && (fighters[0].hp <= 0 || fighters[1].hp <= 0 || timer <= 0)) {
      const ws = fighters[0].hp >= fighters[1].hp ? 0 : 1;
      wins[ws]++; sound.play('boom', 0.5); state = 'roundend'; banner = 'K.O.!';
      setTimeout(() => { if (wins[ws] >= 2) renderOver(ws); else { round++; startRound(); } }, 1200);
    }
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    const g = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    g.addColorStop(0, '#1e283b'); g.addColorStop(1, '#7a4534');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, FLOOR_Y);
    ctx.fillStyle = '#3d3935'; ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);
    ctx.fillStyle = '#f2c14e'; ctx.fillRect(0, FLOOR_Y, W, 4);

    for (const f of fighters) {
      ctx.save(); ctx.translate(f.x, f.y);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, 2, 24, 6, 0, 0, Math.PI * 2); ctx.fill();
      if (f.rollT > 0) ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#181a20'; ctx.fillRect(-12, -36, 9, 36); ctx.fillRect(3, -36, 9, 36);
      ctx.fillStyle = f.r.col; ctx.fillRect(-16, -78, 32, 44);
      ctx.fillStyle = f.r.flame; ctx.fillRect(-16, -78, 32, 7);
      ctx.fillStyle = '#f2ceb0'; ctx.beginPath(); ctx.arc(0, -90, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = f.r.flame; ctx.fillRect(f.dir > 0 ? 10 : -34, -66, 24, 8);
      if (f.block) { ctx.strokeStyle = '#74d9ff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(f.dir * 12, -56, 36, -1.2, 1.2); ctx.stroke(); }
      ctx.restore();
    }
    projs.forEach((p) => { ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff8dc'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.5, 0, Math.PI * 2); ctx.fill(); });
    fx.forEach((e) => { ctx.strokeStyle = e.col; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.stroke(); });
    ctx.restore();

    if (state === 'cutin' && cutin) {
      ctx.fillStyle = 'rgba(10, 8, 12, 0.8)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = cutin.f.r.flame; ctx.fillRect(0, 165, W, 130);
      ctx.fillStyle = '#fff9e6'; ctx.font = '900 30px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(cutin.isMax ? `MAX 超必杀 · ${cutin.f.r.max}` : `超必杀 · ${cutin.f.r.dm}`, W / 2, 232);
      ctx.fillStyle = '#181414'; ctx.font = 'bold 16px sans-serif'; ctx.fillText(`${cutin.f.r.zh} (${cutin.f.r.en})`, W / 2, 268);
    }

    if (fighters.length === 2 && state !== 'menu') {
      for (const i of [0, 1]) {
        const f = fighters[i]; const bx = i === 0 ? 18 : W - 278;
        ctx.fillStyle = '#141214'; ctx.fillRect(bx - 2, 14, 264, 22);
        const pct = clamp(f.hp / f.maxHp, 0, 1);
        ctx.fillStyle = pct < 0.25 ? '#e04234' : '#f2c14e';
        if (i === 0) ctx.fillRect(bx + 260 * (1 - pct), 16, 260 * pct, 18);
        else ctx.fillRect(bx, 16, 260 * pct, 18);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = i === 0 ? 'left' : 'right';
        ctx.fillText(`${f.r.zh} ${'★'.repeat(wins[i])}`, i === 0 ? bx : bx + 260, 50);
        ctx.fillStyle = '#111'; ctx.fillRect(bx, H - 28, 220, 12);
        ctx.fillStyle = f.pow >= 300 ? '#ff5924' : '#4cc8f5'; ctx.fillRect(bx, H - 28, 220 * (f.pow / 300), 12);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px monospace';
        ctx.fillText(`POWER ${Math.floor(f.pow / 100)}/3`, i === 0 ? bx + 4 : bx + 216, H - 19);
      }
      ctx.fillStyle = '#141214'; ctx.fillRect(W / 2 - 26, 10, 52, 34);
      ctx.fillStyle = '#f2c14e'; ctx.font = '900 20px monospace'; ctx.textAlign = 'center';
      ctx.fillText(mode === 'training' ? '∞' : String(Math.ceil(timer)).padStart(2, '0'), W / 2, 34);
    }
    if (banner) {
      ctx.fillStyle = '#f2c14e'; ctx.font = '900 36px sans-serif'; ctx.textAlign = 'center';
      ctx.strokeStyle = '#111'; ctx.lineWidth = 5; ctx.strokeText(banner, W / 2, 220); ctx.fillText(banner, W / 2, 220);
    }
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (state === 'fight') {
      const [a, b] = fighters;
      if (e.code === 'KeyW' && a.y >= FLOOR_Y) a.vy = -14;
      else if (e.code === 'KeyJ') strike(a, b, false);
      else if (e.code === 'KeyK') strike(a, b, true);
      else if (e.code === 'KeyL' && a.rollT <= 0) { a.rollT = 0.28; sound.play('jump', 0.3); }
      else if (e.code === 'KeyU') castWave(a);
      else if (e.code === 'KeyI') castDM(a, b, Boolean(keys['KeyW']));
      else if (e.code === 'KeyO') castDM(a, b, true);
      if (!b.cpu) {
        if (e.code === 'ArrowUp' && b.y >= FLOOR_Y) b.vy = -14;
        else if (e.code === 'Digit1' || e.code === 'Numpad1') strike(b, a, false);
        else if (e.code === 'Digit2' || e.code === 'Numpad2') strike(b, a, true);
        else if ((e.code === 'Digit3' || e.code === 'Numpad3') && b.rollT <= 0) b.rollT = 0.28;
        else if (e.code === 'Digit4' || e.code === 'Numpad4') castWave(b);
        else if (e.code === 'Digit5' || e.code === 'Numpad5') castDM(b, a, Boolean(keys['ArrowUp']));
      }
      if (e.code === 'Escape' || e.code === 'KeyP') { state = 'pause'; renderPause(); }
    } else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { state = 'fight'; overlay.innerHTML = ''; }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  renderMenu();
  startLoop(step, draw);
  return { getState: () => ({ state, mode, wins }) };
}

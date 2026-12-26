import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 800, H = 480;

const MISSIONS = [
  { name: 'MISSION 01 · 天台哨兵', desc: '清除屋顶 4 名持枪红衣哨兵，切勿伤害平民！', count: 4, civs: 1, time: 35, wind: 0, reward: 300 },
  { name: 'MISSION 02 · 港口交接', desc: '狙杀 6 名走私头目，他们正在快速巡逻！', count: 6, civs: 2, time: 40, wind: 1, reward: 450 },
  { name: 'MISSION 03 · 逆风暗杀', desc: '侧风袭来！优先击毙 7 名武装狙击手！', count: 7, civs: 2, time: 42, wind: 2, reward: 600 },
  { name: 'MISSION 04 · 医院解救', desc: '精准击倒 8 名劫匪，避开 3 名移动人质！', count: 8, civs: 3, time: 45, wind: 2, reward: 750 },
  { name: 'MISSION 05 · 终极审判', desc: '肃清 10 名精锐黑帮杀手，完成 Brutal 行动！', count: 10, civs: 3, time: 50, wind: 3, reward: 1200 },
];

const RIFLES = [
  { name: 'M24 基础栓动', mag: 5, sway: 12, reload: 1.4, cost: 0 },
  { name: 'AWM 消音狙击', mag: 7, sway: 7, reload: 1.1, cost: 400 },
  { name: 'BARRETT M82 重狙', mag: 10, sway: 4, reload: 0.9, cost: 900 },
];

export async function startStickSniper({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', mIdx = 0, cash = 0, rifleIdx = 0, steadyMode = false;
  let ammo = 5, reloadT = 0, timeLeft = 35, breath = 100, headshots = 0, recoil = 0, flash = 0;
  let targets = [], marks = [], floats = [], tNow = 0;
  let mouse = { x: W / 2, y: H / 2, rdown: false };
  const keys = {};

  unlockBtn.onclick = () => {
    steadyMode = !steadyMode;
    if (steadyMode) { cash += 2000; rifleIdx = 2; }
    unlockBtn.textContent = steadyMode ? '⚡ 零晃重狙' : '🔒 经典模式';
  };

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (W / r.width);
    mouse.y = (e.clientY - r.top) * (H / r.height);
  });
  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 2) mouse.rdown = true;
    else if (e.button === 0 && state === 'play') shoot();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('mouseup', (e) => { if (e.button === 2) mouse.rdown = false; });
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'KeyR' && state === 'play' && reloadT <= 0) { reloadT = RIFLES[rifleIdx].reload; sfx.play('click', 0.4); }
    if (e.code === 'Space' && state === 'play') { e.preventDefault(); shoot(); }
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function getAim() {
    const r = RIFLES[rifleIdx];
    const holding = (keys.ShiftLeft || keys.ShiftRight || mouse.rdown) && breath > 5;
    const amp = steadyMode ? 0 : (holding ? r.sway * 0.18 : r.sway);
    const sx = mouse.x + Math.sin(tNow * 2.1) * amp + Math.cos(tNow * 3.7) * amp * 0.5;
    const sy = mouse.y + Math.cos(tNow * 1.8) * amp - recoil;
    return { x: sx, y: sy, holding };
  }

  function startMission(idx) {
    mIdx = idx;
    const m = MISSIONS[mIdx];
    ammo = RIFLES[rifleIdx].mag; reloadT = 0; timeLeft = m.time; breath = 100; headshots = 0;
    targets = []; marks = []; floats = [];
    const floors = [195, 295, 395];
    for (let i = 0; i < m.count; i++) {
      const fy = floors[i % floors.length];
      targets.push({
        enemy: true, alive: true, x: rand(90, W - 90), y: fy,
        vx: (Math.random() < 0.5 ? -1 : 1) * rand(30 + mIdx * 10, 75 + mIdx * 14),
        hp: 100, alertT: rand(4, 10),
      });
    }
    for (let i = 0; i < m.civs; i++) {
      const fy = floors[(i + 1) % floors.length];
      targets.push({
        enemy: false, alive: true, x: rand(120, W - 120), y: fy,
        vx: (Math.random() < 0.5 ? -1 : 1) * rand(28, 56), hp: 100,
      });
    }
    overlay.innerHTML = '';
    state = 'play';
    sfx.play('click', 0.4);
  }

  function showTitle() {
    state = 'title';
    const gunBtns = RIFLES.map((r, i) => `<button class="ag-btn ${i === rifleIdx ? 'primary' : cash >= r.cost ? 'amber' : ''}" data-ri="${i}" style="font-size:11px;">${r.name} ($${r.cost})</button>`).join('');
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(540px,94%);">
        <h2>STICK SQUAD 4 · 火柴人狙击战 4</h2>
        <div class="ag-sub">Brutal Studio 经典狙击战役 · 赏金 $${cash} · 进度 ${mIdx + 1}/${MISSIONS.length}</div>
        <div class="ag-row" style="margin-bottom:8px;">${gunBtns}</div>
        <div class="ag-sub" style="margin-bottom:8px;">当前任务：<b>${MISSIONS[mIdx].name}</b> — ${MISSIONS[mIdx].desc}</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="ss-go">开始狙击任务 PLAY</button>
        </div>
        <div class="ag-hint">鼠标瞄准 · 左键/Space 射击 · 按住 Shift/右键 屏息稳镜 · R 换弹</div>
      </div>`;
    overlay.querySelectorAll('[data-ri]').forEach((b) => {
      b.onclick = () => {
        const i = Number(b.dataset.ri);
        if (i <= rifleIdx || cash >= RIFLES[i].cost) {
          if (i > rifleIdx) cash -= RIFLES[i].cost;
          rifleIdx = i; sfx.play('coin', 0.4); showTitle();
        }
      };
    });
    overlay.querySelector('#ss-go').onclick = () => startMission(mIdx);
  }

  function shoot() {
    if (reloadT > 0) return;
    if (ammo <= 0) { reloadT = RIFLES[rifleIdx].reload; sfx.play('click', 0.4); return; }
    ammo -= 1;
    recoil = 24;
    flash = 0.25;
    sfx.play('boom', 0.48);
    const aim = getAim();
    const windOff = MISSIONS[mIdx].wind * 3;
    const hx = aim.x + windOff, hy = aim.y;
    marks.push({ x: hx, y: hy, life: 3.0 });

    for (const t of targets) {
      if (!t.alive) continue;
      // Head hitbox
      if (Math.hypot(hx - t.x, hy - (t.y - 36)) < 11) {
        t.alive = false;
        if (!t.enemy) { failMission('误伤平民！任务中止！'); return; }
        headshots += 1; cash += 75;
        floats.push({ x: t.x, y: t.y - 46, txt: 'HEADSHOT +$75', col: '#fde047', life: 1.0 });
        sfx.play('hit', 0.5);
        return;
      }
      // Body hitbox
      if (Math.abs(hx - t.x) < 13 && hy > t.y - 28 && hy < t.y + 4) {
        if (!t.enemy) { t.alive = false; failMission('误伤平民！任务中止！'); return; }
        t.hp -= rifleIdx >= 1 ? 100 : 60;
        if (t.hp <= 0) {
          t.alive = false; cash += 35;
          floats.push({ x: t.x, y: t.y - 36, txt: 'KILL +$35', col: '#fca5a5', life: 0.9 });
        } else {
          t.vx *= 1.6;
          floats.push({ x: t.x, y: t.y - 36, txt: 'HIT', col: '#fdba74', life: 0.7 });
        }
        sfx.play('hit', 0.45);
        return;
      }
    }
    if (ammo <= 0) reloadT = RIFLES[rifleIdx].reload;
  }

  function failMission(reason) {
    state = 'over';
    sfx.play('lose', 0.55);
    overlay.innerHTML = `<div class="ag-panel"><h2>MISSION FAILED · 任务失败</h2><div class="ag-sub">${reason}</div><div class="ag-row"><button class="ag-btn primary" id="ss-re">重试本关</button><button class="ag-btn" id="ss-home">返回军火库</button></div></div>`;
    overlay.querySelector('#ss-re').onclick = () => startMission(mIdx);
    overlay.querySelector('#ss-home').onclick = showTitle;
  }

  function step(dt) {
    tNow += dt;
    if (recoil > 0) recoil = Math.max(0, recoil - dt * 95);
    if (flash > 0) flash = Math.max(0, flash - dt * 2.5);
    for (let i = marks.length - 1; i >= 0; i--) { marks[i].life -= dt; if (marks[i].life <= 0) marks.splice(i, 1); }
    for (let i = floats.length - 1; i >= 0; i--) { floats[i].life -= dt; floats[i].y -= 28 * dt; if (floats[i].life <= 0) floats.splice(i, 1); }

    if (state !== 'play') return;

    const holding = keys.ShiftLeft || keys.ShiftRight || mouse.rdown;
    if (holding && !steadyMode) breath = Math.max(0, breath - dt * 36);
    else breath = Math.min(100, breath + dt * 24);

    if (reloadT > 0) {
      reloadT -= dt;
      if (reloadT <= 0) ammo = RIFLES[rifleIdx].mag;
    }

    timeLeft -= dt;
    if (timeLeft <= 0) { failMission('行动超时！敌方已撤离！'); return; }

    let enemiesAlive = 0;
    for (const t of targets) {
      if (!t.alive) continue;
      if (t.enemy) enemiesAlive += 1;
      t.x += t.vx * dt;
      if (t.x < 65 || t.x > W - 65) t.vx *= -1;
    }

    if (enemiesAlive === 0) {
      const m = MISSIONS[mIdx];
      cash += m.reward;
      sfx.play('win', 0.6);
      state = 'clear';
      const last = mIdx >= MISSIONS.length - 1;
      overlay.innerHTML = `<div class="ag-panel"><h2>${last ? '🏆 ALL MISSIONS COMPLETE!' : `${m.name} 达成!`}</h2><div class="ag-sub">爆头 ${headshots} 次 · 任务赏金 +$${m.reward} · 账户 $${cash}</div><div class="ag-row">${last ? '' : '<button class="ag-btn primary" id="ss-nxt">下一任务</button>'}<button class="ag-btn amber" id="ss-shop">军火库升级</button></div></div>`;
      const nxt = overlay.querySelector('#ss-nxt');
      if (nxt) nxt.onclick = () => startMission(mIdx + 1);
      overlay.querySelector('#ss-shop').onclick = () => { if (!last) mIdx += 1; showTitle(); };
    }
  }

  function draw() {
    // Urban rooftop sniper gallery scene
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1f2937'); g.addColorStop(0.5, '#374151'); g.addColorStop(1, '#111827');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // Building ledges (3 tiers)
    [195, 295, 395].forEach((y, i) => {
      ctx.fillStyle = i % 2 === 0 ? '#27272a' : '#1e293b';
      ctx.fillRect(40, y, W - 80, 18);
      ctx.fillStyle = '#52525b';
      ctx.fillRect(40, y, W - 80, 3);
      // Windows
      ctx.fillStyle = 'rgba(253,224,71,0.18)';
      for (let wx = 70; wx < W - 90; wx += 68) ctx.fillRect(wx, y + 24, 38, 42);
    });

    // Stick targets
    for (const t of targets) {
      if (!t.alive) continue;
      const col = t.enemy ? '#ef4444' : '#38bdf8';
      ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(t.x, t.y - 14); ctx.lineTo(t.x - 6, t.y);
      ctx.moveTo(t.x, t.y - 14); ctx.lineTo(t.x + 6, t.y);
      ctx.moveTo(t.x, t.y - 28); ctx.lineTo(t.x, t.y - 14);
      ctx.moveTo(t.x - 8, t.y - 22); ctx.lineTo(t.x + 8, t.y - 22);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(t.x, t.y - 36, 6.5, 0, Math.PI * 2); ctx.fill();
      if (t.enemy) {
        ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(t.x, t.y - 22); ctx.lineTo(t.x + Math.sign(t.vx) * 16, t.y - 22); ctx.stroke();
      }
    }

    for (const mk of marks) {
      ctx.fillStyle = '#09090b'; ctx.beginPath(); ctx.arc(mk.x, mk.y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    for (const fl of floats) {
      ctx.fillStyle = fl.col; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(fl.txt, fl.x, fl.y);
    }

    // Sniper Scope Mask
    if (state === 'play') {
      const aim = getAim();
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.arc(aim.x, aim.y, 108, 0, Math.PI * 2, true);
      ctx.fill('evenodd');

      ctx.strokeStyle = '#111'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(aim.x, aim.y, 108, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(239,68,68,0.85)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(aim.x - 106, aim.y); ctx.lineTo(aim.x + 106, aim.y);
      ctx.moveTo(aim.x, aim.y - 106); ctx.lineTo(aim.x, aim.y + 106);
      ctx.stroke();
      ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(aim.x, aim.y, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    if (flash > 0) { ctx.fillStyle = `rgba(255,245,210,${flash})`; ctx.fillRect(0, 0, W, H); }

    // Top HUD
    const m = MISSIONS[mIdx];
    const left = targets.filter((t) => t.enemy && t.alive).length;
    ctx.fillStyle = 'rgba(10,12,16,0.86)'; ctx.fillRect(0, 0, W, 34);
    ctx.fillStyle = '#fca5a5'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${m.name}  目标剩余:${left}  时间:${Math.ceil(timeLeft)}s  侧风:+${m.wind}`, 12, 22);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fde047';
    ctx.fillText(`${RIFLES[rifleIdx].name}  ${reloadT > 0 ? '换弹中...' : `弹匣 ${ammo}/${RIFLES[rifleIdx].mag}`}  屏息:${Math.round(breath)}%  $${cash}`, W - 12, 22);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, mIdx, cash, timeLeft: Math.round(timeLeft) }), showTitle };
}

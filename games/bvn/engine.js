import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 600, H = 400, FLOOR = 338;

const FIGHTERS = [
  { id: 'ichigo', name: '黑崎一护', en: 'ICHIGO', side: 'BLEACH', color: '#f97316', hair: '#fb923c', coat: '#1e1e24', proj: '月牙天冲', ult: '卍解·黑色月牙', projCol: '#38bdf8', ultCol: '#ef4444', speed: 248, dmg: 1.08, range: 64 },
  { id: 'naruto', name: '漩涡鸣人', en: 'NARUTO', side: 'NARUTO', color: '#f59e0b', hair: '#fde047', coat: '#ea580c', proj: '螺旋丸', ult: '风遁·螺旋手里剑', projCol: '#60a5fa', ultCol: '#38bdf8', speed: 256, dmg: 1.04, range: 54 },
  { id: 'byakuya', name: '朽木白哉', en: 'BYAKUYA', side: 'BLEACH', color: '#f472b6', hair: '#1e293b', coat: '#f8fafc', proj: '千本樱散落', ult: '卍解·千本樱景严', projCol: '#fda4af', ultCol: '#f43f5e', speed: 250, dmg: 1.06, range: 66 },
  { id: 'sasuke', name: '宇智波佐助', en: 'SASUKE', side: 'NARUTO', color: '#38bdf8', hair: '#0f172a', coat: '#e2e8f0', proj: '火遁·豪火球', ult: '雷遁·麒麟', projCol: '#fb923c', ultCol: '#38bdf8', speed: 266, dmg: 1.05, range: 58 },
  { id: 'rukia', name: '朽木露琪亚', en: 'RUKIA', side: 'BLEACH', color: '#7dd3fc', hair: '#171717', coat: '#1e293b', proj: '初舞·月白', ult: '参舞·白刀', projCol: '#bae6fd', ultCol: '#38bdf8', speed: 260, dmg: 0.96, range: 58 },
  { id: 'kakashi', name: '旗木卡卡西', en: 'KAKASHI', side: 'NARUTO', color: '#22c55e', hair: '#cbd5e1', coat: '#166534', proj: '雷切突刺', ult: '万花筒·神威', projCol: '#67e8f9', ultCol: '#ef4444', speed: 262, dmg: 1.05, range: 58 },
  { id: 'renji', name: '阿散井恋次', en: 'RENJI', side: 'BLEACH', color: '#ef4444', hair: '#dc2626', coat: '#1f2937', proj: '咆哮吧·蛇尾丸', ult: '卍解·狒狒王蛇尾丸', projCol: '#f87171', ultCol: '#dc2626', speed: 236, dmg: 1.14, range: 72 },
  { id: 'gaara', name: '我爱罗', en: 'GAARA', side: 'NARUTO', color: '#d97706', hair: '#b91c1c', coat: '#7f1d1d', proj: '砂时雨', ult: '砂瀑大葬', projCol: '#fcd34d', ultCol: '#d97706', speed: 224, dmg: 1.12, range: 68 },
  { id: 'toshiro', name: '日番谷冬狮郎', en: 'TOSHIRO', side: 'BLEACH', color: '#2dd4bf', hair: '#f1f5f9', coat: '#f8fafc', proj: '冰轮丸·冰龙', ult: '大红莲冰轮丸', projCol: '#67e8f9', ultCol: '#0ea5e9', speed: 258, dmg: 1.04, range: 62 },
  { id: 'sakura', name: '春野樱', en: 'SAKURA', side: 'NARUTO', color: '#fb7185', hair: '#fda4af', coat: '#be123c', proj: '怪力碎地拳', ult: '樱花冲·百豪', projCol: '#fda4af', ultCol: '#f43f5e', speed: 246, dmg: 1.10, range: 54 },
];

const ASSISTS = [
  { id: 'ishida', name: '石田雨龙', desc: '光之箭雨', col: '#38bdf8', type: 'arrow' },
  { id: 'orihime', name: '井上织姬', desc: '双天归盾回血', col: '#fbbf24', type: 'heal' },
  { id: 'jiraiya', name: '自来也', desc: '大玉螺旋丸', col: '#ef4444', type: 'bomb' },
  { id: 'hinata', name: '日向雏田', desc: '八卦空掌击退', col: '#93c5fd', type: 'push' },
];

const STAGES = [
  { name: '木叶村大道', sky1: '#1a2738', sky2: '#3f6282', ground: '#6d5d4b', accent: '#c95c32' },
  { name: '尸魂界·双殛之丘', sky1: '#261717', sky2: '#6b3228', ground: '#594a42', accent: '#f59e0b' },
  { name: '终结之谷', sky1: '#111b2b', sky2: '#2e4c6d', ground: '#3e4c56', accent: '#38bdf8' },
  { name: '空座町夜晚', sky1: '#0a0f1c', sky2: '#1f2e4d', ground: '#2d3340', accent: '#fb923c' },
];

export async function startBvn({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title'; // title | select | fight | roundOver | matchOver
  let mode = 'arcade'; // arcade | vscom | vs2p | training
  let infiniteKi = false;
  let p1Idx = 0, p2Idx = 1, a1Idx = 0, a2Idx = 2, stageIdx = 0;
  let arcadeWave = 0;
  let roundNum = 1, p1Wins = 0, p2Wins = 0, roundTimer = 60, freezeTimer = 0, cutin = null, banner = '', bannerT = 0;
  let p1 = null, p2 = null, projectiles = [], particles = [], assistsActive = [], shake = 0;
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    infiniteKi = !infiniteKi;
    unlockBtn.textContent = infiniteKi ? '⚡ 无限查克拉' : '🔒 经典模式';
    if (p1 && infiniteKi) p1.ki = 300;
  };

  window.addEventListener('keydown', (e) => {
    const k = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) e.preventDefault();
    if (!keys[k]) justPressed[k] = true;
    keys[k] = true;
    if (k === 'Escape' && state !== 'title') showTitle();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function makeFighter(idx, assistIdx, x, facing, isCpu) {
    const def = FIGHTERS[idx % FIGHTERS.length];
    return {
      def, assist: ASSISTS[assistIdx % ASSISTS.length], isCpu,
      x, y: FLOOR, vx: 0, vy: 0, facing,
      hp: 1000, maxHp: 1000, ki: infiniteKi ? 300 : 120, maxKi: 300,
      assistCd: 0, dashCd: 0, dashT: 0, invuln: 0,
      act: 'idle', actT: 0, comboStep: 0, hitDone: false,
      hurtT: 0, guard: false, comboCount: 0, comboTimer: 0, aiT: 0.2,
    };
  }

  function spawnParticles(x, y, col, count = 12, spd = 180) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2), s = rand(spd * 0.35, spd);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.18, 0.45), maxLife: 0.45, col, r: rand(2, 5) });
    }
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(460px,92%);">
        <h2>BLEACH vs NARUTO 1.7</h2>
        <div class="ag-sub">5DPLAY 经典死神火影格斗 · 10大角色 · 辅助支援 · 卍解奥义</div>
        <div class="ag-row">
          <button class="ag-btn primary" data-m="arcade">街机闯关 NORMAL</button>
          <button class="ag-btn amber" data-m="vscom">人机对战 VS COM</button>
          <button class="ag-btn" data-m="vs2p">双人对战 2P VS</button>
          <button class="ag-btn" data-m="training">无限练习 TRAINING</button>
        </div>
        <div class="ag-hint">P1: A/D 移动 · K 跳 · S 防御 · J 连斩 · U 远程 · L 瞬步 · I/W+I 必杀 · O 辅助</div>
      </div>`;
    overlay.querySelectorAll('[data-m]').forEach((b) => {
      b.onclick = () => {
        sfx.play('click', 0.4);
        mode = b.dataset.m;
        arcadeWave = 0;
        showSelect();
      };
    });
  }

  function showSelect() {
    state = 'select';
    const rosterHtml = FIGHTERS.map((f, i) => `
      <button class="ag-btn ${i === p1Idx ? 'primary' : i === p2Idx ? 'amber' : ''}" data-fi="${i}" style="font-size:11px;padding:6px 8px;">
        ${f.name}<span style="opacity:.65;margin-left:4px;">${f.side === 'BLEACH' ? '死' : '火'}</span>
      </button>`).join('');
    const assistHtml = ASSISTS.map((a, i) => `
      <button class="ag-btn ${i === a1Idx ? 'primary' : ''}" data-ai="${i}" style="font-size:11px;padding:5px 8px;">${a.name}(${a.desc})</button>`).join('');
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(540px,95%);">
        <h2>选择出战角色 · ${mode.toUpperCase()}</h2>
        <div class="ag-sub">P1: <b style="color:#ffc978">${FIGHTERS[p1Idx].name}</b> (${FIGHTERS[p1Idx].ult}) vs P2: <b style="color:#67e8f9">${FIGHTERS[p2Idx].name}</b></div>
        <div class="ag-grid" style="grid-template-columns:repeat(5,1fr);margin-bottom:8px;">${rosterHtml}</div>
        <div class="ag-sub" style="margin-bottom:4px;">P1 辅助角色 (按 O 召唤)</div>
        <div class="ag-row" style="margin-bottom:10px;">${assistHtml}</div>
        <div class="ag-row">
          <button class="ag-btn" id="bvn-swap-p2">切换对手 (${FIGHTERS[p2Idx].name})</button>
          <button class="ag-btn" id="bvn-stage">场景: ${STAGES[stageIdx].name}</button>
          <button class="ag-btn primary" id="bvn-go">开始战斗 FIGHT!</button>
          <button class="ag-btn" id="bvn-back">返回</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-fi]').forEach((b) => {
      b.onclick = () => { p1Idx = Number(b.dataset.fi); sfx.play('click', 0.35); showSelect(); };
    });
    overlay.querySelectorAll('[data-ai]').forEach((b) => {
      b.onclick = () => { a1Idx = Number(b.dataset.ai); sfx.play('click', 0.35); showSelect(); };
    });
    overlay.querySelector('#bvn-swap-p2').onclick = () => { p2Idx = (p2Idx + 1) % FIGHTERS.length; sfx.play('click', 0.35); showSelect(); };
    overlay.querySelector('#bvn-stage').onclick = () => { stageIdx = (stageIdx + 1) % STAGES.length; sfx.play('click', 0.35); showSelect(); };
    overlay.querySelector('#bvn-back').onclick = showTitle;
    overlay.querySelector('#bvn-go').onclick = () => {
      p1Wins = 0; p2Wins = 0; roundNum = 1;
      startRound();
    };
  }

  function startRound() {
    overlay.innerHTML = '';
    state = 'fight';
    projectiles = []; particles = []; assistsActive = [];
    roundTimer = mode === 'training' ? 99 : 60;
    p1 = makeFighter(p1Idx, a1Idx, 155, 1, false);
    p2 = makeFighter(p2Idx, a2Idx, W - 155, -1, mode !== 'vs2p');
    banner = `ROUND ${roundNum} · FIGHT!`;
    bannerT = 1.2;
    sfx.play('super', 0.45);
  }

  function triggerAssist(user, foe) {
    if (user.assistCd > 0) return;
    user.assistCd = 9.0;
    sfx.play('super', 0.4);
    const a = user.assist;
    assistsActive.push({ x: user.x - user.facing * 42, y: FLOOR, facing: user.facing, col: a.col, name: a.name, life: 1.0 });
    if (a.type === 'heal') {
      user.hp = Math.min(user.maxHp, user.hp + 150);
      spawnParticles(user.x, user.y - 36, '#fbbf24', 18, 130);
    } else if (a.type === 'arrow') {
      for (let i = 0; i < 3; i++) {
        projectiles.push({ owner: user, x: user.x + user.facing * 22, y: FLOOR - 46 + (i - 1) * 14, vx: user.facing * 410, vy: 0, r: 9, dmg: 44, col: a.col, life: 1.2, pierce: false });
      }
    } else if (a.type === 'bomb') {
      projectiles.push({ owner: user, x: user.x + user.facing * 26, y: FLOOR - 38, vx: user.facing * 310, vy: 0, r: 22, dmg: 95, col: '#f97316', life: 1.3, pierce: true });
    } else {
      if (Math.abs(foe.x - user.x) < 160) applyHit(user, foe, 65, user.facing * 340, -210, '#93c5fd');
      spawnParticles(user.x + user.facing * 50, FLOOR - 35, '#93c5fd', 20, 220);
    }
  }

  function applyHit(att, def, dmg, kx, ky, col) {
    if (def.invuln > 0) return;
    const blocked = def.guard && ((att.x < def.x && def.facing === -1) || (att.x > def.x && def.facing === 1));
    const finalDmg = Math.round(dmg * att.def.dmg * (blocked ? 0.22 : 1));
    def.hp = Math.max(0, def.hp - finalDmg);
    att.ki = Math.min(att.maxKi, att.ki + (blocked ? 10 : 24));
    def.ki = Math.min(def.maxKi, def.ki + 16);
    if (!blocked) {
      def.hurtT = 0.24;
      def.act = 'hurt';
      def.vx = kx;
      def.vy = ky;
      att.comboCount += 1;
      att.comboTimer = 1.6;
      shake = Math.min(10, shake + (dmg > 90 ? 7 : 3));
      sfx.play(dmg > 90 ? 'boom' : 'hit', 0.45);
    } else {
      def.vx = kx * 0.35;
      sfx.play('click', 0.35);
    }
    spawnParticles(def.x, def.y - 36, blocked ? '#e2e8f0' : col, blocked ? 6 : 14, blocked ? 110 : 210);
  }

  function runAction(f, foe, inp) {
    if (f.hurtT > 0) return;
    f.guard = inp.down && f.y >= FLOOR - 1 && f.act === 'idle';
    if (inp.assist) triggerAssist(f, foe);

    if (inp.dash && f.dashCd <= 0 && f.act === 'idle') {
      f.dashCd = 1.25;
      f.dashT = 0.16;
      f.invuln = 0.22;
      f.vx = f.facing * 560;
      spawnParticles(f.x, f.y - 28, '#e2e8f0', 10, 120);
      sfx.play('jump', 0.35);
      return;
    }

    if (inp.ult && f.act === 'idle') {
      const mega = inp.up && f.ki >= 240;
      const cost = mega ? 240 : 100;
      if (f.ki >= cost || infiniteKi) {
        if (!infiniteKi) f.ki -= cost;
        f.act = mega ? 'mega' : 'ult';
        f.actT = mega ? 0.56 : 0.42;
        f.hitDone = false;
        f.invuln = 0.35;
        freezeTimer = mega ? 0.42 : 0.22;
        cutin = { name: f.def.name, title: mega ? f.def.ult : f.def.proj + '·奥义', col: f.def.ultCol, t: mega ? 0.72 : 0.45 };
        sfx.play('super', 0.55);
        return;
      }
    }

    if (inp.proj && f.act === 'idle') {
      f.act = 'proj';
      f.actT = 0.30;
      f.hitDone = false;
      sfx.play('shoot', 0.4);
      return;
    }

    if (inp.atk && (f.act === 'idle' || (f.act === 'atk' && f.actT < 0.12 && f.comboStep < 2))) {
      f.comboStep = f.act === 'atk' ? f.comboStep + 1 : 0;
      f.act = 'atk';
      f.actT = 0.24 + f.comboStep * 0.04;
      f.hitDone = false;
      f.vx = f.facing * (95 + f.comboStep * 45);
      sfx.play('shoot', 0.35);
      return;
    }

    if (f.act === 'idle' && !f.guard && f.dashT <= 0) {
      let mx = 0;
      if (inp.left) mx -= 1;
      if (inp.right) mx += 1;
      f.vx = mx * f.def.speed;
      if (mx !== 0) f.facing = mx;
      if (inp.jump && f.y >= FLOOR - 1) {
        f.vy = -450;
        sfx.play('jump', 0.35);
      }
    }
  }

  function computeAi(ai, foe, dt) {
    const inp = { left: false, right: false, up: false, down: false, jump: false, atk: false, proj: false, dash: false, ult: false, assist: false };
    if (mode === 'training') return inp;
    const dx = foe.x - ai.x;
    const d = Math.abs(dx);
    ai.facing = dx >= 0 ? 1 : -1;
    ai.aiT -= dt;
    const lvl = 1 + arcadeWave * 0.14;
    if (d > 82) {
      if (dx > 0) inp.right = true; else inp.left = true;
    } else if (foe.act === 'atk' && Math.random() < 0.38 * lvl) {
      inp.down = true;
    }
    if (ai.aiT <= 0) {
      ai.aiT = clamp(0.36 - arcadeWave * 0.03, 0.16, 0.38);
      const r = Math.random();
      if (d < 78 && ai.ki >= 240 && r < 0.26) { inp.ult = true; inp.up = true; }
      else if (d < 110 && ai.ki >= 100 && r < 0.35) inp.ult = true;
      else if (d < 72 && r < 0.72) inp.atk = true;
      else if (d >= 95 && r < 0.45) inp.proj = true;
      else if (d > 140 && r < 0.25) inp.dash = true;
      else if (ai.assistCd <= 0 && r < 0.22) inp.assist = true;
      else if (r < 0.12) inp.jump = true;
    }
    return inp;
  }

  function updateFighter(f, foe, dt, inp) {
    if (f.assistCd > 0) f.assistCd = Math.max(0, f.assistCd - dt);
    if (f.dashCd > 0) f.dashCd = Math.max(0, f.dashCd - dt);
    if (f.dashT > 0) f.dashT = Math.max(0, f.dashT - dt);
    if (f.invuln > 0) f.invuln = Math.max(0, f.invuln - dt);
    if (f.comboTimer > 0) { f.comboTimer -= dt; if (f.comboTimer <= 0) f.comboCount = 0; }
    if (infiniteKi && !f.isCpu) f.ki = 300;
    else f.ki = Math.min(f.maxKi, f.ki + dt * 7);

    if (f.hurtT > 0) {
      f.hurtT -= dt;
      if (f.hurtT <= 0) f.act = 'idle';
    } else {
      runAction(f, foe, inp);
    }

    if (f.act !== 'idle' && f.act !== 'hurt') {
      f.actT -= dt;
      if (!f.hitDone && f.actT < 0.18) {
        f.hitDone = true;
        if (f.act === 'atk') {
          const hitX = f.x + f.facing * (f.def.range * 0.6);
          if (Math.abs(foe.x - hitX) < f.def.range * 0.78 && Math.abs(foe.y - f.y) < 58) {
            const dmg = 42 + f.comboStep * 16;
            applyHit(f, foe, dmg, f.facing * (120 + f.comboStep * 75), f.comboStep === 2 ? -240 : -60, f.def.projCol);
          }
        } else if (f.act === 'proj') {
          projectiles.push({ owner: f, x: f.x + f.facing * 28, y: f.y - 34, vx: f.facing * 355, vy: 0, r: 13, dmg: 68, col: f.def.projCol, life: 1.4, pierce: false });
        } else if (f.act === 'ult') {
          projectiles.push({ owner: f, x: f.x + f.facing * 32, y: f.y - 38, vx: f.facing * 430, vy: 0, r: 28, dmg: 155, col: f.def.ultCol, life: 1.4, pierce: true });
        } else if (f.act === 'mega') {
          projectiles.push({ owner: f, x: f.x + f.facing * 36, y: f.y - 44, vx: f.facing * 490, vy: 0, r: 44, dmg: 265, col: f.def.ultCol, life: 1.5, pierce: true });
          if (Math.abs(foe.x - f.x) < 135) applyHit(f, foe, 95, f.facing * 280, -260, f.def.ultCol);
        }
      }
      if (f.actT <= 0) f.act = 'idle';
    }

    f.vy += 1280 * dt;
    f.x = clamp(f.x + f.vx * dt, 34, W - 34);
    f.y += f.vy * dt;
    if (f.y >= FLOOR) { f.y = FLOOR; f.vy = 0; }
    if (f.act !== 'idle' || f.hurtT > 0) f.vx *= Math.pow(0.08, dt);
  }

  function step(dt) {
    if (bannerT > 0) bannerT -= dt;
    if (cutin) { cutin.t -= dt; if (cutin.t <= 0) cutin = null; }
    if (shake > 0) shake = Math.max(0, shake - dt * 28);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = assistsActive.length - 1; i >= 0; i--) {
      assistsActive[i].life -= dt;
      if (assistsActive[i].life <= 0) assistsActive.splice(i, 1);
    }

    if (state !== 'fight') {
      for (const k in justPressed) delete justPressed[k];
      return;
    }

    if (freezeTimer > 0) {
      freezeTimer -= dt;
      for (const k in justPressed) delete justPressed[k];
      return;
    }

    const inp1 = {
      left: !!keys.KeyA, right: !!keys.KeyD, up: !!keys.KeyW, down: !!keys.KeyS,
      jump: !!justPressed.KeyK || !!justPressed.KeyW,
      atk: !!justPressed.KeyJ, proj: !!justPressed.KeyU, dash: !!justPressed.KeyL,
      ult: !!justPressed.KeyI, assist: !!justPressed.KeyO,
    };
    const inp2 = p2.isCpu ? computeAi(p2, p1, dt) : {
      left: !!keys.ArrowLeft, right: !!keys.ArrowRight, up: !!keys.ArrowUp, down: !!keys.ArrowDown,
      jump: !!justPressed.Numpad2 || !!justPressed.Digit2 || !!justPressed.ArrowUp,
      atk: !!justPressed.Numpad1 || !!justPressed.Digit1,
      proj: !!justPressed.Numpad4 || !!justPressed.Digit4,
      dash: !!justPressed.Numpad3 || !!justPressed.Digit3,
      ult: !!justPressed.Numpad5 || !!justPressed.Digit5,
      assist: !!justPressed.Numpad6 || !!justPressed.Digit6,
    };
    for (const k in justPressed) delete justPressed[k];

    updateFighter(p1, p2, dt, inp1);
    updateFighter(p2, p1, dt, inp2);

    // Push apart
    if (Math.abs(p1.x - p2.x) < 28 && Math.abs(p1.y - p2.y) < 42) {
      const push = p1.x <= p2.x ? -1 : 1;
      p1.x = clamp(p1.x + push * 60 * dt, 34, W - 34);
      p2.x = clamp(p2.x - push * 60 * dt, 34, W - 34);
    }

    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      const foe = pr.owner === p1 ? p2 : p1;
      if (Math.hypot(pr.x - foe.x, pr.y - (foe.y - 34)) < pr.r + 22) {
        applyHit(pr.owner, foe, pr.dmg, Math.sign(pr.vx) * 260, -140, pr.col);
        if (!pr.pierce) pr.life = 0;
        else pr.dmg *= 0.45;
      }
      if (pr.life <= 0 || pr.x < -60 || pr.x > W + 60) projectiles.splice(i, 1);
    }

    if (mode === 'training') {
      if (p2.hp < 180) p2.hp = p2.maxHp;
      if (p1.hp < 180) p1.hp = p1.maxHp;
      return;
    }

    roundTimer = Math.max(0, roundTimer - dt);
    if (p1.hp <= 0 || p2.hp <= 0 || roundTimer <= 0) {
      const p1Won = p1.hp >= p2.hp;
      if (p1Won) p1Wins += 1; else p2Wins += 1;
      sfx.play(p1Won ? 'win' : 'lose', 0.5);
      state = 'roundOver';
      if (p1Wins >= 2 || p2Wins >= 2) {
        if (mode === 'arcade' && p1Won && arcadeWave < 4) {
          arcadeWave += 1;
          p2Idx = (p2Idx + 2) % FIGHTERS.length;
          stageIdx = (stageIdx + 1) % STAGES.length;
          overlay.innerHTML = `<div class="ag-panel"><h2>STAGE ${arcadeWave} CLEAR!</h2><div class="ag-sub">下一位对手：${FIGHTERS[p2Idx].name} (${FIGHTERS[p2Idx].side})</div><div class="ag-row"><button class="ag-btn primary" id="bvn-next">继续闯关</button><button class="ag-btn" id="bvn-menu">返回选人</button></div></div>`;
          overlay.querySelector('#bvn-next').onclick = () => { p1Wins = 0; p2Wins = 0; roundNum = 1; startRound(); };
          overlay.querySelector('#bvn-menu').onclick = showSelect;
        } else {
          state = 'matchOver';
          const title = p1Won ? (mode === 'arcade' ? '街机通关 · 最强王者!' : `${p1.def.name} 胜利!`) : `${p2.def.name} 胜利!`;
          overlay.innerHTML = `<div class="ag-panel"><h2>${title}</h2><div class="ag-sub">比分 ${p1Wins} : ${p2Wins}</div><div class="ag-row"><button class="ag-btn primary" id="bvn-re">再来一局</button><button class="ag-btn" id="bvn-sel">重新选人</button><button class="ag-btn" id="bvn-home">主菜单</button></div></div>`;
          overlay.querySelector('#bvn-re').onclick = () => { p1Wins = 0; p2Wins = 0; roundNum = 1; startRound(); };
          overlay.querySelector('#bvn-sel').onclick = showSelect;
          overlay.querySelector('#bvn-home').onclick = showTitle;
        }
      } else {
        roundNum += 1;
        setTimeout(() => { if (state === 'roundOver') startRound(); }, 1200);
      }
    }
  }

  function drawFighter(f) {
    ctx.save();
    ctx.translate(f.x, f.y);
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath(); ctx.ellipse(0, 0, 20, 6, 0, 0, Math.PI * 2); ctx.fill();

    if (f.dashT > 0) ctx.globalAlpha = 0.45;
    ctx.scale(f.facing, 1);

    // Aura when full ki
    if (f.ki >= 240) {
      ctx.strokeStyle = f.def.ultCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(0, -34, 24 + Math.sin(performance.now() * 0.02) * 3, 38, 0, 0, Math.PI * 2); ctx.stroke();
    }

    // Legs
    const walk = Math.abs(f.vx) > 20 && f.y >= FLOOR - 1 ? Math.sin(performance.now() * 0.022) * 7 : 0;
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-6, -24); ctx.lineTo(-9 + walk, -2); ctx.moveTo(6, -24); ctx.lineTo(9 - walk, -2); ctx.stroke();

    // Coat/body
    ctx.fillStyle = f.def.coat;
    ctx.fillRect(-12, -52, 24, 30);
    ctx.fillStyle = f.def.color;
    ctx.fillRect(-12, -34, 24, 6);

    // Head + spiky hair
    ctx.fillStyle = '#fde2c4';
    ctx.beginPath(); ctx.arc(0, -61, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = f.def.hair;
    ctx.beginPath();
    ctx.moveTo(-11, -63); ctx.lineTo(-7, -75); ctx.lineTo(-1, -68); ctx.lineTo(4, -76); ctx.lineTo(10, -68); ctx.lineTo(12, -61);
    ctx.closePath(); ctx.fill();

    // Weapon / Attack slash
    if (f.def.side === 'BLEACH') {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 4;
      const swing = f.act === 'atk' || f.act === 'ult' || f.act === 'mega' ? -0.3 + f.comboStep * 0.45 : -1.1;
      ctx.beginPath(); ctx.moveTo(6, -42); ctx.lineTo(6 + Math.cos(swing) * 40, -42 + Math.sin(swing) * 40); ctx.stroke();
    }
    if (f.act === 'atk') {
      ctx.strokeStyle = f.def.projCol;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(16, -38, 28, -0.9, 0.9); ctx.stroke();
    }
    if (f.guard) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(12, -38, 24, -1.2, 1.2); ctx.stroke();
    }
    ctx.restore();
  }

  function draw() {
    const st = STAGES[stageIdx];
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, st.sky1);
    grad.addColorStop(0.75, st.sky2);
    grad.addColorStop(1, '#121216');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Traditional silhouette structures
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let i = 0; i < 6; i++) {
      const bx = i * 115 + 15;
      ctx.fillRect(bx, FLOOR - 110 - (i % 2) * 30, 82, 110 + (i % 2) * 30);
      ctx.beginPath(); ctx.moveTo(bx - 12, FLOOR - 110 - (i % 2) * 30); ctx.lineTo(bx + 41, FLOOR - 134 - (i % 2) * 30); ctx.lineTo(bx + 94, FLOOR - 110 - (i % 2) * 30); ctx.fill();
    }

    // Ground
    ctx.fillStyle = st.ground;
    ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = st.accent;
    ctx.fillRect(0, FLOOR, W, 4);

    if (p1 && p2) {
      for (const a of assistsActive) {
        ctx.fillStyle = a.col;
        ctx.fillRect(a.x - 10, a.y - 52, 20, 50);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(a.name, a.x, a.y - 60);
      }

      drawFighter(p1);
      drawFighter(p2);

      for (const pr of projectiles) {
        ctx.save();
        ctx.fillStyle = pr.col;
        ctx.shadowColor = pr.col;
        ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r * 0.45, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      for (const pt of particles) {
        ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.fillStyle = pt.col;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // HUD
      drawHud(p1, 16, true, p1Wins);
      drawHud(p2, W - 236, false, p2Wins);
      ctx.fillStyle = '#18181b';
      ctx.fillRect(W / 2 - 28, 12, 56, 36);
      ctx.strokeStyle = '#e07b24'; ctx.lineWidth = 2;
      ctx.strokeRect(W / 2 - 28, 12, 56, 36);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(Math.ceil(roundTimer)), W / 2, 37);

      if (p1.comboCount >= 2) {
        ctx.fillStyle = '#fde047'; ctx.font = '900 18px sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(`${p1.comboCount} HIT COMBO!`, 18, 92);
      }
      if (p2.comboCount >= 2) {
        ctx.fillStyle = '#67e8f9'; ctx.font = '900 18px sans-serif'; ctx.textAlign = 'right';
        ctx.fillText(`${p2.comboCount} HIT COMBO!`, W - 18, 92);
      }
    }

    if (cutin) {
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(0, H / 2 - 44, W, 88);
      ctx.fillStyle = cutin.col;
      ctx.fillRect(0, H / 2 - 44, W, 4);
      ctx.fillRect(0, H / 2 + 40, W, 4);
      ctx.fillStyle = '#fff'; ctx.font = '900 24px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`${cutin.name} · ${cutin.title}`, W / 2, H / 2 + 8);
    }

    if (bannerT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, H / 2 - 26, W, 52);
      ctx.fillStyle = '#ffc978'; ctx.font = '900 26px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(banner, W / 2, H / 2 + 9);
    }
    ctx.restore();
  }

  function drawHud(f, x, isLeft, wins) {
    const bw = 220;
    ctx.fillStyle = 'rgba(15,15,20,0.82)';
    ctx.fillRect(x, 14, bw, 18);
    const hpW = bw * clamp(f.hp / f.maxHp, 0, 1);
    ctx.fillStyle = f.hp < 260 ? '#ef4444' : '#22c55e';
    ctx.fillRect(isLeft ? x : x + bw - hpW, 14, hpW, 18);
    ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 1.5;
    ctx.strokeRect(x, 14, bw, 18);

    // Ki bar (3 segments)
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(x, 36, bw, 8);
    const kiW = bw * clamp(f.ki / f.maxKi, 0, 1);
    ctx.fillStyle = f.ki >= 240 ? '#f97316' : '#38bdf8';
    ctx.fillRect(isLeft ? x : x + bw - kiW, 36, kiW, 8);

    // Name + assist + round orbs
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = isLeft ? 'left' : 'right';
    const readyTxt = f.assistCd <= 0 ? `辅助[${f.assist.name}]就绪` : `辅助 ${f.assistCd.toFixed(0)}s`;
    ctx.fillText(`${f.def.name} · ${readyTxt}`, isLeft ? x : x + bw, 58);

    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i < wins ? '#f59e0b' : '#374151';
      ctx.beginPath();
      ctx.arc(isLeft ? x + bw - 8 - i * 16 : x + 8 + i * 16, 54, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, mode, p1Hp: p1?.hp, p2Hp: p2?.hp }), showTitle };
}

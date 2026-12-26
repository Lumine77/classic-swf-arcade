// Bubble Tanks 3 (泡泡坦克3.swf) — 550x450 @ 50Hz native HTML5 engine
// Authentic #142b2c translucent bubblefield exploration, 9-class evolution tree,
// primary/secondary/passive weapons, sticky bombs, lock-on missiles/drones,
// pushback on KO, and interactive Tank Creator + Arena test mode.

const W = 550;
const H = 450;
const FIELD_R = 205;

class SoundBank {
  constructor(baseUrl) { this.baseUrl = baseUrl; this.ctx = null; this.buffers = {}; this.muted = false; }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  async loadAll(manifest) {
    this.ensure();
    await Promise.all(Object.entries(manifest || {}).map(async ([k, f]) => {
      try {
        const r = await fetch(`${this.baseUrl}/${f}`);
        if (r.ok && this.ctx) this.buffers[k] = await this.ctx.decodeAudioData((await r.arrayBuffer()).slice(0));
      } catch (_) {}
    }));
  }
  play(name, vol = 0.25, rate = 1) {
    if (this.muted || !this.ctx) return;
    const key = this.buffers[name] ? name : Object.keys(this.buffers).find((k) => k.toLowerCase().includes(name.toLowerCase()));
    if (!key) return;
    try {
      this.ensure();
      const s = this.ctx.createBufferSource();
      s.buffer = this.buffers[key];
      s.playbackRate.value = rate;
      const g = this.ctx.createGain(); g.gain.value = vol;
      s.connect(g); g.connect(this.ctx.destination); s.start(0);
    } catch (_) {}
  }
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function rand(a, b) { return a + Math.random() * (b - a); }

export async function startBubbleTanks3({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="bt-screen"><div class="bt-logo">BUBBLE TANKS 3<small>LOADING AUDIO & DATA...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/bt3_data.json?v=1').then((r) => r.json()),
    fetch('data/bt3_sounds.json?v=1').then((r) => r.json()),
  ]);
  await sound.loadAll(sndMap);

  const SAVE_KEY = 'bt3_custom_tank_v1';
  let customTank = { name: 'My Bubble Tank', color: '#49e2ea', bodySize: 22, rings: 2, primary: 'spread3', secondary: 'missile', passive: 'shield' };
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (raw) customTank = { ...customTank, ...raw };
  } catch (_) {}

  let unlockAll = false;
  const keys = new Set();
  const mouse = { x: W / 2 + 60, y: H / 2, down: false };
  const state = {
    screen: 'title', // title | play | upgrade | creator | paused
    mode: 'adventure', // adventure | arena
    fx: 0, fy: 0,
    prevField: [0, 0],
    clearedFields: new Set(['0,0']),
    fieldCache: {},
    bubblesCount: 0,
    cp: 0,
    classId: 'basic',
    arenaWave: 1,
    tick: 0,
    enemies: [],
    bullets: [],
    bubbles: [],
    drones: [],
    particles: [],
    player: null,
    useCustom: false,
    toast: '',
    toastT: 0,
  };

  function curClass() {
    if (state.useCustom) {
      return {
        id: 'custom', name: customTank.name, tier: 4, hp: customTank.passive === 'armor' ? 280 : 210,
        speed: 3.7, size: customTank.bodySize, primary: customTank.primary,
        secondary: customTank.secondary, passive: customTank.passive, cannons: [-10, 0, 10], color: customTank.color,
      };
    }
    return data.classes.find((c) => c.id === state.classId) || data.classes[0];
  }

  function applyClassStats(keepHpRatio = true) {
    const c = curClass();
    const p = state.player;
    if (!p) return;
    const maxHp = Math.round(c.hp * (c.passive === 'armor' ? 1.35 : 1));
    const ratio = keepHpRatio ? clamp(p.hp / Math.max(1, p.maxHp), 0.35, 1) : 1;
    p.maxHp = maxHp;
    p.hp = Math.round(maxHp * ratio);
    p.size = c.size;
    p.speed = c.speed;
    p.maxShield = c.passive === 'shield' || c.passive === 'forcefield' ? Math.round(maxHp * 0.45) : 0;
    p.shield = p.maxShield;
  }

  function toast(msg, sec = 2.6) { state.toast = msg; state.toastT = sec * 50; }

  function fieldKey(fx, fy) { return `${fx},${fy}`; }
  function fieldTier(fx, fy) { return Math.min(6, Math.abs(fx) + Math.abs(fy)); }

  function spawnField(fx, fy) {
    state.fx = fx; state.fy = fy;
    state.bullets = []; state.bubbles = []; state.drones = []; state.particles = [];
    const p = state.player;
    const key = fieldKey(fx, fy);
    if (state.mode === 'adventure' && state.clearedFields.has(key)) {
      state.enemies = [];
      return;
    }
    const tier = state.mode === 'arena' ? Math.min(6, Math.ceil(state.arenaWave / 2)) : fieldTier(fx, fy);
    const n = state.mode === 'arena' ? Math.min(10, 2 + state.arenaWave) : (tier === 0 ? 0 : Math.min(8, 2 + tier));
    state.enemies = [];
    const eTypes = ['aggressor', 'skittish', 'spread', 'heavy', 'healer', 'turret'];
    for (let i = 0; i < n; i++) {
      const ang = (i / Math.max(1, n)) * Math.PI * 2 + Math.random() * 0.6;
      const dist = rand(95, FIELD_R - 45);
      const kind = i === 0 && tier >= 4 ? 'boss' : eTypes[Math.floor(Math.random() * Math.min(eTypes.length, 2 + tier))];
      const hpBase = kind === 'boss' ? 240 + tier * 65 : (kind === 'heavy' ? 95 + tier * 24 : 38 + tier * 16);
      state.enemies.push({
        kind, x: W / 2 + Math.cos(ang) * dist, y: H / 2 + Math.sin(ang) * dist,
        vx: 0, vy: 0, ang: rand(0, Math.PI * 2),
        hp: hpBase, maxHp: hpBase,
        r: kind === 'boss' ? 30 : (kind === 'heavy' ? 22 : (kind === 'turret' ? 18 : 15 + tier * 0.9)),
        fireCd: Math.floor(rand(35, 95)),
        tier,
        val: kind === 'boss' ? 12 : (kind === 'heavy' ? 4 : 2),
      });
    }
    if (tier >= 4 && state.mode === 'adventure') toast(`TIER ${tier} BOSS 泡泡场！`, 2.8);
    if (p) { p.invuln = 35; }
  }

  function startPlay(mode, useCustom = false) {
    state.mode = mode;
    state.useCustom = useCustom;
    state.screen = 'play';
    overlay.innerHTML = '';
    if (mode === 'adventure') {
      state.clearedFields = new Set(['0,0']);
      state.bubblesCount = 0;
      state.cp = unlockAll ? 60 : 0;
      state.classId = 'basic';
      state.prevField = [0, 0];
    } else {
      state.arenaWave = 1;
      if (unlockAll && !useCustom) state.cp = 60;
    }
    const c = curClass();
    const maxHp = Math.round(c.hp * (c.passive === 'armor' ? 1.35 : 1));
    state.player = {
      x: W / 2, y: H / 2, vx: 0, vy: 0, ang: 0,
      hp: maxHp, maxHp, shield: 0, maxShield: 0, size: c.size, speed: c.speed,
      fireCd: 0, secCd: 0, invuln: 40,
    };
    applyClassStats(false);
    spawnField(0, 0);
    if (mode === 'adventure') toast('向泡泡边界移动进入相邻区域！[U] 打开进化树', 4);
    else toast(`ARENA WAVE ${state.arenaWave} 开始！`, 3);
  }

  function openTitle() {
    state.screen = 'title';
    overlay.innerHTML = `
      <div class="bt-screen">
        <div class="bt-logo">BUBBLE TANKS 3<small>泡泡坦克 3 · HERO INTERACTIVE</small></div>
        <button type="button" class="bt-btn primary" id="bt-play-adv">▶ 泡泡场冒险 · ADVENTURE</button>
        <button type="button" class="bt-btn" id="bt-play-arena">⚔ 竞技场波次 · ARENA</button>
        <button type="button" class="bt-btn amber" id="bt-open-creator">🛠 坦克工坊 · TANK CREATOR</button>
        <button type="button" class="bt-btn" id="bt-open-evo">🧬 进化树预览 · CLASSES (${data.classes.length})</button>
      </div>`;
    overlay.querySelector('#bt-play-adv').onclick = () => startPlay('adventure', false);
    overlay.querySelector('#bt-play-arena').onclick = () => startPlay('arena', false);
    overlay.querySelector('#bt-open-creator').onclick = openCreator;
    overlay.querySelector('#bt-open-evo').onclick = () => openUpgrade(true);
  }

  function openUpgrade(fromTitle = false) {
    state.screen = 'upgrade';
    const nodes = data.classes.map((c) => {
      const active = state.classId === c.id && !state.useCustom;
      const canBuy = unlockAll || state.cp >= c.cost;
      return `<div class="bt-node ${active ? 'active' : ''}">
        <b>T${c.tier} · ${c.name}</b>
        <div style="color:#8deaf0;font-size:9.5px;">${c.branch} · HP ${c.hp} · SPD ${c.speed}</div>
        <div style="font-size:9.5px;color:#cfe4e6;">主:${c.primary} / 副:${c.secondary} / 被:${c.passive}</div>
        <button type="button" class="bt-btn sm ${active ? 'amber' : 'primary'}" data-cid="${c.id}" ${active || (!canBuy && !fromTitle) ? 'disabled' : ''}>
          ${active ? '当前形态' : (fromTitle ? `选此起步 (${c.cost} CP)` : `进化 (${c.cost} CP)`)}
        </button>
      </div>`;
    }).join('');
    overlay.innerHTML = `
      <div class="bt-screen">
        <div class="bt-panel">
          <div class="bt-head">
            <h2>进化树 · EVOLUTION TREE (可用 CP: ${unlockAll ? '∞' : state.cp})</h2>
            <button type="button" class="bt-btn sm" id="bt-up-close">← 返回</button>
          </div>
          <div class="bt-tree">${nodes}</div>
        </div>
      </div>`;
    overlay.querySelector('#bt-up-close').onclick = () => {
      if (fromTitle) openTitle();
      else { state.screen = 'play'; overlay.innerHTML = ''; }
    };
    overlay.querySelectorAll('[data-cid]').forEach((b) => {
      b.onclick = () => {
        const cid = b.dataset.cid;
        const c = data.classes.find((x) => x.id === cid);
        if (!c) return;
        if (fromTitle) {
          startPlay('adventure', false);
          state.classId = cid;
          applyClassStats(false);
        } else {
          if (!unlockAll && state.cp < c.cost) return;
          if (!unlockAll) state.cp -= c.cost;
          state.useCustom = false;
          state.classId = cid;
          applyClassStats(true);
          sound.play('bubble', 0.3, 1.25);
          state.screen = 'play';
          overlay.innerHTML = '';
          toast(`已进化为 ${c.name}！`, 2.6);
        }
      };
    });
  }

  function openCreator() {
    state.screen = 'creator';
    const primOpts = data.weapons.primary.map((w) => `<option value="${w.id}" ${customTank.primary === w.id ? 'selected' : ''}>${w.name} (GP:${w.gp})</option>`).join('');
    const secOpts = data.weapons.secondary.map((w) => `<option value="${w.id}" ${customTank.secondary === w.id ? 'selected' : ''}>${w.name}</option>`).join('');
    const pasOpts = data.weapons.passive.map((w) => `<option value="${w.id}" ${customTank.passive === w.id ? 'selected' : ''}>${w.name}</option>`).join('');
    overlay.innerHTML = `
      <div class="bt-screen">
        <div class="bt-panel">
          <div class="bt-head">
            <h2>🛠 坦克工坊 · TANK CREATOR</h2>
            <button type="button" class="bt-btn sm" id="bt-cr-back">← 主菜单</button>
          </div>
          <div class="bt-creator-grid">
            <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:#102527;border:1px solid #35757a;border-radius:8px;padding:10px;">
              <canvas width="180" height="160" id="bt-cr-preview"></canvas>
              <div style="font-size:11px;color:#8eeaf0;" id="bt-cr-gp">GP Budget: 6/6</div>
            </div>
            <div style="display:flex;flex-direction:column;gap:7px;">
              <div class="bt-field">名称 <input id="bt-cr-name" value="${customTank.name}" maxlength="20" /></div>
              <div class="bt-field">涂装色 <input type="color" id="bt-cr-color" value="${customTank.color}" style="height:28px;padding:2px;" /></div>
              <div class="bt-field">泡泡体型 (${customTank.bodySize}px) <input type="range" id="bt-cr-size" min="16" max="30" value="${customTank.bodySize}" /></div>
              <div class="bt-field">主武器 Primary <select id="bt-cr-pri">${primOpts}</select></div>
              <div class="bt-field">副武器 Secondary <select id="bt-cr-sec">${secOpts}</select></div>
              <div class="bt-field">被动组件 Passive <select id="bt-cr-pas">${pasOpts}</select></div>
              <div style="display:flex;gap:6px;margin-top:auto;">
                <button type="button" class="bt-btn sm" id="bt-cr-save">💾 保存</button>
                <button type="button" class="bt-btn sm primary" style="flex:1;" id="bt-cr-test">▶ 进入竞技场试驾</button>
              </div>
            </div>
          </div>
        </div>
      </div>`;

    const drawPrev = () => {
      const cv = overlay.querySelector('#bt-cr-preview');
      const g = cv.getContext('2d');
      g.clearRect(0, 0, 180, 160);
      drawTankBody(g, 90, 80, customTank.bodySize * 1.45, -0.25, customTank.color, customTank.primary, true);
      const pw = data.weapons.primary.find((x) => x.id === customTank.primary);
      overlay.querySelector('#bt-cr-gp').textContent = `GP: ${pw ? pw.gp : 1}/6 · ${customTank.secondary} · ${customTank.passive}`;
    };
    const sync = () => {
      customTank.name = overlay.querySelector('#bt-cr-name').value || 'My Tank';
      customTank.color = overlay.querySelector('#bt-cr-color').value;
      customTank.bodySize = parseInt(overlay.querySelector('#bt-cr-size').value, 10);
      customTank.primary = overlay.querySelector('#bt-cr-pri').value;
      customTank.secondary = overlay.querySelector('#bt-cr-sec').value;
      customTank.passive = overlay.querySelector('#bt-cr-pas').value;
      drawPrev();
    };
    ['#bt-cr-name', '#bt-cr-color', '#bt-cr-size', '#bt-cr-pri', '#bt-cr-sec', '#bt-cr-pas'].forEach((s) => {
      overlay.querySelector(s).oninput = sync;
      overlay.querySelector(s).onchange = sync;
    });
    drawPrev();
    overlay.querySelector('#bt-cr-save').onclick = () => {
      sync();
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(customTank)); } catch (_) {}
      sound.play('pop', 0.3);
    };
    overlay.querySelector('#bt-cr-test').onclick = () => { sync(); startPlay('arena', true); };
    overlay.querySelector('#bt-cr-back').onclick = openTitle;
  }

  function firePrimary() {
    const p = state.player;
    const c = curClass();
    const w = data.weapons.primary.find((x) => x.id === c.primary) || data.weapons.primary[0];
    if (p.fireCd > 0) return;
    p.fireCd = w.cd;
    sound.play('shoot', 0.16, rand(0.92, 1.12));
    const shootOne = (angOff, sideOff = 0) => {
      const a = p.ang + angOff;
      const sx = p.x + Math.cos(p.ang) * (p.size + 6) - Math.sin(p.ang) * sideOff;
      const sy = p.y + Math.sin(p.ang) * (p.size + 6) + Math.cos(p.ang) * sideOff;
      state.bullets.push({
        friendly: true, kind: w.id === 'beam' ? 'beam' : 'shot',
        x: sx, y: sy, vx: Math.cos(a) * w.spd, vy: Math.sin(a) * w.spd,
        dmg: w.dmg, r: w.size, life: w.id === 'beam' ? 28 : 75,
      });
    };
    if (w.id === 'parallel2') { shootOne(0, -6); shootOne(0, 6); }
    else if (w.id === 'spread3') { shootOne(-0.18); shootOne(0); shootOne(0.18); }
    else if (w.id === 'spread5') { [-0.30, -0.15, 0, 0.15, 0.30].forEach((a) => shootOne(a)); }
    else if (w.id === 'apocalypse') { shootOne(0); shootOne(-0.22); shootOne(0.22); }
    else shootOne(0);
  }

  function fireSecondary() {
    const p = state.player;
    const c = curClass();
    const sw = data.weapons.secondary.find((x) => x.id === c.secondary) || data.weapons.secondary[0];
    if (p.secCd > 0) return;
    p.secCd = sw.cd;
    sound.play('pop', 0.24, 0.8);
    if (sw.id === 'drone') {
      state.drones.push({ x: p.x, y: p.y, ang: p.ang, life: 420, fireCd: 20 });
    } else if (sw.id === 'missile') {
      for (const off of [-0.35, 0.35]) {
        state.bullets.push({ friendly: true, kind: 'missile', x: p.x, y: p.y, vx: Math.cos(p.ang + off) * 5, vy: Math.sin(p.ang + off) * 5, dmg: 38, r: 6, life: 160 });
      }
    } else {
      state.bullets.push({ friendly: true, kind: sw.id, x: p.x, y: p.y, vx: Math.cos(p.ang) * 4.5, vy: Math.sin(p.ang) * 4.5, dmg: 65, r: 10, life: 110, blast: 68 });
    }
  }

  function burst(x, y, n = 10, col = '#8af6fa') {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(0.8, 3.6);
      state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(2.5, 6), life: Math.floor(rand(16, 30)), maxLife: 30, col });
    }
  }

  function damageEnemy(e, dmg) {
    e.hp -= dmg;
    if (e.hp <= 0) {
      sound.play('pop', 0.22, rand(0.85, 1.25));
      burst(e.x, e.y, e.kind === 'boss' ? 24 : 12, '#a8f9ff');
      for (let i = 0; i < e.val; i++) {
        state.bubbles.push({ x: e.x + rand(-14, 14), y: e.y + rand(-14, 14), vx: rand(-1.5, 1.5), vy: rand(-1.5, 1.5), life: 600 });
      }
      e.dead = true;
    }
  }

  function step() {
    if (state.screen !== 'play') return;
    state.tick++;
    if (state.toastT > 0) state.toastT--;
    const p = state.player;
    const c = curClass();
    if (p.fireCd > 0) p.fireCd--;
    if (p.secCd > 0) p.secCd--;
    if (p.invuln > 0) p.invuln--;

    // Regen / shield passive
    if (c.passive === 'regen' && state.tick % 20 === 0) p.hp = Math.min(p.maxHp, p.hp + 2);
    if (p.maxShield > 0 && state.tick % 45 === 0) p.shield = Math.min(p.maxShield, p.shield + 4);

    // Move
    let mx = 0, my = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
    if (mx || my) {
      const len = Math.hypot(mx, my);
      p.vx += ((mx / len) * p.speed - p.vx) * 0.25;
      p.vy += ((my / len) * p.speed - p.vy) * 0.25;
    } else { p.vx *= 0.82; p.vy *= 0.82; }
    p.x += p.vx; p.y += p.vy;
    p.ang = Math.atan2(mouse.y - p.y, mouse.x - p.x);

    if (mouse.down) firePrimary();
    if (keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight')) fireSecondary();

    // Bubblefield boundary transition (Adventure) vs bounce (Arena)
    const dxC = p.x - W / 2, dyC = p.y - H / 2;
    const distC = Math.hypot(dxC, dyC);
    if (distC > FIELD_R - 8) {
      if (state.mode === 'adventure') {
        state.prevField = [state.fx, state.fy];
        if (Math.abs(dxC) > Math.abs(dyC)) {
          const dir = dxC > 0 ? 1 : -1;
          p.x = W / 2 - dir * (FIELD_R - 36);
          p.y = H / 2;
          spawnField(state.fx + dir, state.fy);
        } else {
          const dir = dyC > 0 ? 1 : -1;
          p.y = H / 2 - dir * (FIELD_R - 36);
          p.x = W / 2;
          spawnField(state.fx, state.fy + dir);
        }
        return;
      } else {
        const ang = Math.atan2(dyC, dxC);
        p.x = W / 2 + Math.cos(ang) * (FIELD_R - 10);
        p.y = H / 2 + Math.sin(ang) * (FIELD_R - 10);
      }
    }

    // Allies Drones
    for (let i = state.drones.length - 1; i >= 0; i--) {
      const dr = state.drones[i];
      dr.life--; dr.fireCd--;
      const orbitA = state.tick * 0.06 + i * 2;
      dr.x += (p.x + Math.cos(orbitA) * 44 - dr.x) * 0.14;
      dr.y += (p.y + Math.sin(orbitA) * 44 - dr.y) * 0.14;
      if (dr.fireCd <= 0 && state.enemies.length > 0) {
        dr.fireCd = 28;
        const t = state.enemies[0];
        const a = Math.atan2(t.y - dr.y, t.x - dr.x);
        state.bullets.push({ friendly: true, kind: 'shot', x: dr.x, y: dr.y, vx: Math.cos(a) * 8, vy: Math.sin(a) * 8, dmg: 12, r: 4, life: 55 });
      }
      if (dr.life <= 0) state.drones.splice(i, 1);
    }

    // Enemies
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      if (e.dead) { state.enemies.splice(i, 1); continue; }
      const d = Math.hypot(p.x - e.x, p.y - e.y) || 1;
      e.ang = Math.atan2(p.y - e.y, p.x - e.x);
      if (e.kind !== 'turret') {
        const spd = e.kind === 'skittish' ? 2.1 : (e.kind === 'boss' ? 1.15 : 1.45);
        const dir = e.kind === 'skittish' && d < 120 ? -1 : 1;
        e.vx += (Math.cos(e.ang) * spd * dir - e.vx) * 0.08;
        e.vy += (Math.sin(e.ang) * spd * dir - e.vy) * 0.08;
        e.x += e.vx; e.y += e.vy;
      }
      // Keep enemies inside bubblefield
      const ed = Math.hypot(e.x - W / 2, e.y - H / 2);
      if (ed > FIELD_R - e.r - 4) {
        const a = Math.atan2(e.y - H / 2, e.x - W / 2);
        e.x = W / 2 + Math.cos(a) * (FIELD_R - e.r - 4);
        e.y = H / 2 + Math.sin(a) * (FIELD_R - e.r - 4);
      }
      e.fireCd--;
      if (e.fireCd <= 0) {
        e.fireCd = e.kind === 'boss' ? 42 : (72 + Math.floor(rand(0, 45)));
        if (e.kind === 'spread' || e.kind === 'boss') {
          [-0.28, 0, 0.28].forEach((off) => state.bullets.push({ friendly: false, kind: 'shot', x: e.x, y: e.y, vx: Math.cos(e.ang + off) * 4.2, vy: Math.sin(e.ang + off) * 4.2, dmg: 10 + e.tier * 2, r: 5, life: 95 }));
        } else {
          state.bullets.push({ friendly: false, kind: 'shot', x: e.x, y: e.y, vx: Math.cos(e.ang) * 4.6, vy: Math.sin(e.ang) * 4.6, dmg: 9 + e.tier * 2, r: 5, life: 95 });
        }
      }
      // Forcefield pushback
      if (c.passive === 'forcefield' && d < 66) {
        e.x -= Math.cos(e.ang) * 2.2;
        e.y -= Math.sin(e.ang) * 2.2;
      }
    }

    // Bullets
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.life--;
      if (b.kind === 'missile' && state.enemies.length > 0) {
        const t = state.enemies[0];
        const a = Math.atan2(t.y - b.y, t.x - b.x);
        b.vx += (Math.cos(a) * 6.8 - b.vx) * 0.14;
        b.vy += (Math.sin(a) * 6.8 - b.vy) * 0.14;
      }
      b.x += b.vx; b.y += b.vy;
      let hit = b.life <= 0 || Math.hypot(b.x - W / 2, b.y - H / 2) > FIELD_R + 12;
      if (!hit && b.friendly) {
        for (const e of state.enemies) {
          if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r) {
            if (b.blast) {
              burst(b.x, b.y, 16, '#ffd27a');
              state.enemies.forEach((ee) => { if (Math.hypot(b.x - ee.x, b.y - ee.y) < b.blast) damageEnemy(ee, b.dmg); });
            } else damageEnemy(e, b.dmg);
            hit = true; break;
          }
        }
      } else if (!hit && !b.friendly && p.invuln <= 0) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < p.size + b.r - 2) {
          let rem = b.dmg;
          if (p.shield > 0) { const abs = Math.min(p.shield, rem); p.shield -= abs; rem -= abs; }
          p.hp -= rem;
          p.invuln = 12;
          hit = true;
          if (p.hp <= 0) {
            burst(p.x, p.y, 20, '#ff8d7a');
            p.hp = p.maxHp;
            if (state.mode === 'adventure') {
              toast('坦克破损！被推回上一安全泡泡场', 2.8);
              p.x = W / 2; p.y = H / 2;
              spawnField(state.prevField[0], state.prevField[1]);
              return;
            } else {
              toast(`竞技场止步于 WAVE ${state.arenaWave}！点击重试`, 3);
              openTitle();
              return;
            }
          }
        }
      }
      if (hit) state.bullets.splice(i, 1);
    }

    // Bubbles collection
    for (let i = state.bubbles.length - 1; i >= 0; i--) {
      const bb = state.bubbles[i];
      bb.life--;
      const d = Math.hypot(p.x - bb.x, p.y - bb.y);
      if (d < 85) { bb.vx += ((p.x - bb.x) / Math.max(1, d)) * 0.45; bb.vy += ((p.y - bb.y) / Math.max(1, d)) * 0.45; }
      bb.vx *= 0.92; bb.vy *= 0.92;
      bb.x += bb.vx; bb.y += bb.vy;
      if (d < p.size + 10) {
        state.bubbles.splice(i, 1);
        state.bubblesCount++;
        state.cp++;
        p.hp = Math.min(p.maxHp, p.hp + 4);
        sound.play('pop', 0.14, 1.45);
      } else if (bb.life <= 0) state.bubbles.splice(i, 1);
    }

    // Field / Wave cleared!
    if (state.enemies.length === 0) {
      if (state.mode === 'adventure') {
        const key = fieldKey(state.fx, state.fy);
        if (!state.clearedFields.has(key)) {
          state.clearedFields.add(key);
          toast(`区域 (${state.fx},${state.fy}) 已净化！穿过边缘继续探索`, 2.6);
        }
      } else {
        state.arenaWave++;
        state.cp += 3;
        toast(`WAVE ${state.arenaWave} 来袭！奖励 +3 CP`, 2.4);
        spawnField(0, 0);
      }
    }

    // Particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx; pt.y += pt.vy; pt.life--;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  function drawTankBody(g, x, y, r, ang, color, pri, isPlayer) {
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    // Cannon barrel(s)
    g.fillStyle = color;
    g.strokeStyle = isPlayer ? '#dcfcff' : '#ffe8e0';
    g.lineWidth = 1.6;
    if (pri === 'parallel2') {
      g.fillRect(r * 0.25, -8, r * 0.95, 5); g.strokeRect(r * 0.25, -8, r * 0.95, 5);
      g.fillRect(r * 0.25, 3, r * 0.95, 5); g.strokeRect(r * 0.25, 3, r * 0.95, 5);
    } else if (pri === 'spread3' || pri === 'spread5' || pri === 'apocalypse') {
      [-0.25, 0, 0.25].forEach((a) => {
        g.save(); g.rotate(a);
        g.fillRect(r * 0.25, -4, r * 0.9, 8); g.strokeRect(r * 0.25, -4, r * 0.9, 8);
        g.restore();
      });
    } else {
      const bw = pri === 'big' || pri === 'mega' ? 11 : 7;
      g.fillRect(r * 0.2, -bw / 2, r * 0.95, bw); g.strokeRect(r * 0.2, -bw / 2, r * 0.95, bw);
    }
    // Outer translucent bubble
    g.globalAlpha = 0.72;
    g.fillStyle = color;
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    g.lineWidth = 2.4;
    g.stroke();
    // Inner nucleus + specular highlight
    g.fillStyle = isPlayer ? '#ccfaff' : '#ffcdc2';
    g.globalAlpha = 0.55;
    g.beginPath(); g.arc(0, 0, r * 0.52, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 0.85;
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(-r * 0.32, -r * 0.32, r * 0.18, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  function render() {
    ctx.fillStyle = '#142b2c';
    ctx.fillRect(0, 0, W, H);
    // Concentric aquatic bubblefield
    const rg = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, FIELD_R + 28);
    rg.addColorStop(0, '#214d50');
    rg.addColorStop(0.84, '#18383a');
    rg.addColorStop(1, '#0e2021');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, FIELD_R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(130,238,244,0.52)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Neighbor exit rings in Adventure mode
    if (state.mode === 'adventure' && state.screen === 'play') {
      [[0, -FIELD_R], [0, FIELD_R], [-FIELD_R, 0], [FIELD_R, 0]].forEach(([ox, oy]) => {
        ctx.fillStyle = 'rgba(95,235,240,0.18)';
        ctx.beginPath(); ctx.arc(W / 2 + ox, H / 2 + oy, 18, 0, Math.PI * 2); ctx.fill();
      });
    }

    if (state.screen === 'title' || state.screen === 'creator' || state.screen === 'upgrade') {
      drawTankBody(ctx, W / 2, H / 2, 26, state.tick * 0.015, '#48dce3', 'spread3', true);
      return;
    }

    // Collectible bubbles
    for (const bb of state.bubbles) {
      ctx.fillStyle = 'rgba(135,248,255,0.45)';
      ctx.strokeStyle = '#d4fdff';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(bb.x, bb.y, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Enemies
    for (const e of state.enemies) {
      const col = e.kind === 'boss' ? '#ff5c48' : (e.kind === 'heavy' ? '#f0a63b' : '#e07a5f');
      drawTankBody(ctx, e.x, e.y, e.r, e.ang, col, e.kind === 'spread' || e.kind === 'boss' ? 'spread3' : 'basic', false);
      if (e.hp < e.maxHp || e.kind === 'boss') {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(e.x - 18, e.y - e.r - 10, 36, 4);
        ctx.fillStyle = '#ff6b57';
        ctx.fillRect(e.x - 17, e.y - e.r - 9, 34 * clamp(e.hp / e.maxHp, 0, 1), 2);
      }
    }

    // Drones
    for (const dr of state.drones) {
      ctx.fillStyle = '#8ef5ff';
      ctx.beginPath(); ctx.arc(dr.x, dr.y, 7, 0, Math.PI * 2); ctx.fill();
    }

    // Player
    const p = state.player;
    const c = curClass();
    if (p) {
      drawTankBody(ctx, p.x, p.y, p.size, p.ang, c.color || '#48dce3', c.primary, true);
      if (p.shield > 0) {
        ctx.strokeStyle = 'rgba(120,248,255,0.58)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size + 8, 0, Math.PI * 2); ctx.stroke();
      }
      if (c.passive === 'forcefield') {
        ctx.strokeStyle = 'rgba(120,248,255,0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, 66, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // Bullets & Particles
    for (const b of state.bullets) {
      ctx.fillStyle = b.friendly ? (b.kind === 'beam' ? '#fff899' : '#8ef7ff') : '#ff8c73';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    }
    for (const pt of state.particles) {
      ctx.globalAlpha = pt.life / pt.maxLife;
      ctx.fillStyle = pt.col;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Minimalist crisp aquatic HUD
    ctx.fillStyle = 'rgba(10,24,26,0.72)';
    ctx.fillRect(8, 8, 178, 36);
    ctx.strokeStyle = '#3f8c92';
    ctx.strokeRect(8, 8, 178, 36);
    ctx.fillStyle = '#dffbff';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`${c.name} · HP ${Math.round(p.hp)}/${p.maxHp}`, 14, 21);
    ctx.fillStyle = '#0c1b1d'; ctx.fillRect(14, 26, 164, 10);
    ctx.fillStyle = '#53e3ea'; ctx.fillRect(15, 27, 162 * clamp(p.hp / p.maxHp, 0, 1), 8);

    ctx.fillStyle = 'rgba(10,24,26,0.72)';
    ctx.fillRect(W - 156, 8, 148, 36);
    ctx.strokeStyle = '#3f8c92';
    ctx.strokeRect(W - 156, 8, 148, 36);
    ctx.fillStyle = '#ffe082';
    ctx.fillText(`CP: ${unlockAll ? '∞' : state.cp}  [U] 进化`, W - 148, 22);
    ctx.fillStyle = '#8ef5fa';
    ctx.fillText(state.mode === 'adventure' ? `FIELD (${state.fx},${state.fy}) · T${fieldTier(state.fx, state.fy)}` : `ARENA WAVE ${state.arenaWave}`, W - 148, 37);

    // Compact bottom-left Mini-map of visited fields
    if (state.mode === 'adventure') {
      const mx = 16, my = H - 58;
      ctx.fillStyle = 'rgba(10,24,26,0.7)';
      ctx.fillRect(mx - 4, my - 4, 58, 58);
      for (let gx = -2; gx <= 2; gx++) {
        for (let gy = -2; gy <= 2; gy++) {
          const rx = mx + (gx + 2) * 10, ry = my + (gy + 2) * 10;
          const isCur = gx === state.fx && gy === state.fy;
          const isClr = state.clearedFields.has(fieldKey(gx, gy));
          ctx.fillStyle = isCur ? '#53f2f7' : (isClr ? '#2d7a7f' : '#183335');
          ctx.fillRect(rx, ry, 8, 8);
        }
      }
    }

    if (state.toastT > 0 && state.toast) {
      ctx.fillStyle = 'rgba(10,28,30,0.86)';
      ctx.fillRect(W / 2 - 170, H - 34, 340, 24);
      ctx.strokeStyle = '#53e3ea'; ctx.strokeRect(W / 2 - 170, H - 34, 340, 24);
      ctx.fillStyle = '#e8fcff'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(state.toast, W / 2, H - 18); ctx.textAlign = 'left';
    }
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === 'KeyU' && state.screen === 'play') openUpgrade(false);
    else if (e.code === 'Escape' && state.screen === 'upgrade') { state.screen = 'play'; overlay.innerHTML = ''; }
    else if (e.code === 'Escape' && (state.screen === 'play' || state.screen === 'arena')) { openTitle(); }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width) * W;
    mouse.y = ((e.clientY - r.top) / r.height) * H;
  });
  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 2 && state.screen === 'play') fireSecondary();
    else mouse.down = true;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('mouseup', () => { mouse.down = false; });

  unlockBtn.onclick = () => {
    unlockAll = !unlockAll;
    unlockBtn.classList.toggle('unlocked', unlockAll);
    unlockBtn.textContent = unlockAll ? '🔓 全解锁进化' : '🔒 经典进化';
    if (unlockAll) state.cp = 99;
    if (state.screen === 'upgrade') openUpgrade(false);
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 音效关' : '🔊 音效开';
  };

  let acc = 0, last = performance.now();
  function loop(now) {
    acc += Math.min(80, now - last); last = now;
    while (acc >= 20) { step(); acc -= 20; }
    render();
    requestAnimationFrame(loop);
  }
  openTitle();
  requestAnimationFrame(loop);
  return { openUpgrade, openCreator, startPlay };
}

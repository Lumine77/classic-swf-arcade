// Bomber at War 1 & 2 — 640x480 @ 48Hz native HTML5 engine
// Authentic flight physics, overheat gun, auto-turrets, 3 bomb bays, rockets, flares/SAMs,
// 20 B1 missions / 37 B2 missions (incl. part-2 & Skirmish Unlimited), 7 B2 aircraft, 25 medals.

import {
  getSlotDefs, showHangar, showLoading, showMap, showMedals, showPause, showResult, showTitle,
} from './bomber_menus.js?v=1';

const W = 640;
const H = 480;

class SoundBank {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.ctx = null;
    this.buffers = {};
    this.muted = false;
    this.activeLoops = {};
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  async loadAll(manifest, onProgress) {
    this.ensure();
    const entries = Object.entries(manifest || {});
    let done = 0;
    await Promise.all(entries.map(async ([name, file]) => {
      try {
        const res = await fetch(`${this.baseUrl}/${file}`);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          if (this.ctx) this.buffers[name] = await this.ctx.decodeAudioData(buf.slice(0));
        }
      } catch (_) {}
      done++;
      onProgress?.(done, entries.length);
    }));
  }
  play(name, vol = 0.35, rate = 1) {
    if (this.muted || !this.ctx || !this.buffers[name]) return;
    try {
      this.ensure();
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[name];
      src.playbackRate.value = rate;
      const g = this.ctx.createGain();
      g.gain.value = vol;
      src.connect(g);
      g.connect(this.ctx.destination);
      src.start(0);
    } catch (_) {}
  }
  loop(name, vol = 0.16, rate = 1) {
    if (this.activeLoops[name]) {
      try {
        this.activeLoops[name].gain.gain.value = this.muted ? 0 : vol;
        this.activeLoops[name].src.playbackRate.value = rate;
      } catch (_) {}
      return;
    }
    if (!this.ctx || !this.buffers[name]) return;
    try {
      this.ensure();
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[name];
      src.loop = true;
      src.playbackRate.value = rate;
      const g = this.ctx.createGain();
      g.gain.value = this.muted ? 0 : vol;
      src.connect(g);
      g.connect(this.ctx.destination);
      src.start(0);
      this.activeLoops[name] = { src, gain: g };
    } catch (_) {}
  }
  stopLoop(name) {
    const it = this.activeLoops[name];
    if (!it) return;
    try { it.src.stop(); } catch (_) {}
    delete this.activeLoops[name];
  }
  stopAllLoops() {
    Object.keys(this.activeLoops).forEach((k) => this.stopLoop(k));
  }
  setMuted(m) {
    this.muted = m;
    Object.values(this.activeLoops).forEach((it) => {
      try { it.gain.gain.value = m ? 0 : 0.14; } catch (_) {}
    });
  }
}

function loadImg(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function rand(a, b) { return a + Math.random() * (b - a); }
function wrapDelta(x, target, worldW) {
  let d = target - x;
  while (d > worldW / 2) d -= worldW;
  while (d < -worldW / 2) d += worldW;
  return d;
}
function normAngle(deg) {
  let d = deg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

function defaultSave(isB2) {
  if (!isB2) {
    return {
      money: 800,
      score: 0,
      lives: 7,
      maxLives: 7,
      planeId: 1,
      ownedPlanes: [1],
      ownedItems: [2, 13],
      slots: { gun: 13, bomb1: 2, bomb2: 0, bomb3: 0, engine: 0, autogun1: 0, autogun2: 0, armor: 0 },
      cleared: [],
      medals: [],
      stats: { airKills: 0, bombsDropped: 0, totalClear: 0, sacrifices: 0, tanks: 0, ships: 0, deaths: 0, timeSec: 0 },
    };
  }
  return {
    money: 1500,
    score: 0,
    lives: 7,
    maxLives: 7,
    planeId: 1,
    ownedPlanes: [1],
    ownedItems: [2, 10, 16, 28, 38],
    slots: { gun: 16, bomb1: 2, bomb2: 0, rocket1: 28, rocket2: 0, engine: 10, flares: 38, armor: 0 },
    cleared: [],
    medals: [],
    stats: { airKills: 0, bombsDropped: 0, totalClear: 0, sacrifices: 0, tanks: 0, ships: 0, deaths: 0, timeSec: 0 },
  };
}

function classifyEntity(kind) {
  const k = kind.toLowerCase();
  if (k.includes('triger') || k.includes('sunp') || k.includes('snowp') || k.includes('iceberg') || k.includes('ldina')) {
    return { cat: 'prop', hp: 99999, score: 0, air: false, shoots: false, speed: 0 };
  }
  if (k === 'boeng') return { cat: 'ally', hp: 900, score: 0, air: true, shoots: false, speed: 1.4 };
  if (k === 'wind_energy_a') return { cat: 'ally', hp: 450, score: 0, air: false, shoots: false, speed: 0 };
  if (k === 'building_camp') return { cat: 'ally', hp: 600, score: 0, air: false, shoots: false, speed: 0 };
  if (k.includes('iskander')) return { cat: 'building', hp: 700, score: 650, air: false, shoots: true, sam: true, speed: 0 };
  if (k.includes('zeppelin_pet')) return { cat: 'heavy', hp: 1400, score: 900, air: true, shoots: true, speed: 0.7 };
  if (k.includes('zeppelin')) return { cat: 'heavy', hp: 3200, score: 2500, air: true, shoots: true, speed: 0.45 };
  if (k.includes('stealth')) return { cat: 'air', hp: 800, score: 1800, air: true, shoots: true, sam: true, speed: 5.2, stealth: true };
  if (k.includes('b29')) return { cat: 'air', hp: 900, score: 900, air: true, shoots: true, speed: 2.3 };
  if (k.includes('helibig')) return { cat: 'air', hp: 600, score: 700, air: true, shoots: true, speed: 2.0 };
  if (k.includes('helicopter')) return { cat: 'air', hp: k.includes('2') ? 260 : 420, score: 450, air: true, shoots: true, sam: k.includes('2'), speed: 1.8 };
  if (k.includes('a10')) return { cat: 'air', hp: 450, score: 650, air: true, shoots: true, speed: 4.5 };
  if (k.includes('stuka2')) return { cat: 'air', hp: 420, score: 520, air: true, shoots: true, speed: 4.8 };
  if (k.includes('stuka')) return { cat: 'air', hp: 340, score: 420, air: true, shoots: true, speed: 4.3 };
  if (k.includes('bf110')) return { cat: 'air', hp: 380, score: 480, air: true, shoots: true, speed: 4.1 };
  if (k.includes('arierc')) return { cat: 'air', hp: 240, score: 340, air: true, shoots: true, speed: 3.9 };
  if (k.includes('enemy_he')) return { cat: 'air', hp: 360, score: 440, air: true, shoots: true, speed: 3.5 };
  if (k.includes('enemybw')) return { cat: 'air', hp: 260, score: 320, air: true, shoots: true, speed: 4.2 };
  if (k === 'enemy') return { cat: 'air', hp: 130, score: 220, air: true, shoots: true, speed: 3.6 };
  if (k.includes('air_carrier') || k.includes('avionosec')) return { cat: 'ship', hp: 2400, score: 2200, air: false, shoots: true, speed: 0.45 };
  if (k.includes('battle_ship')) return { cat: 'ship', hp: 1800, score: 1600, air: false, shoots: true, sam: true, speed: 0.65 };
  if (k.includes('submarin')) return { cat: 'ship', hp: 1400, score: 1400, air: false, shoots: true, speed: 0.4 };
  if (k.includes('lodka')) return { cat: 'ship', hp: 360, score: 380, air: false, shoots: true, sam: k.endsWith('_f') || k.endsWith('_d'), speed: 1.0 };
  if (k.includes('oilplatform')) return { cat: 'building', hp: 1600, score: 1400, air: false, shoots: true, speed: 0 };
  if (k.includes('barzga')) return { cat: 'ship', hp: 850, score: 700, air: false, shoots: true, speed: 0.55 };
  if (k.includes('zrk') || k.includes('ezrk')) return { cat: 'heavy', hp: 320, score: 420, air: false, shoots: true, sam: true, speed: k.includes('run') ? 1.1 : 0 };
  if (k.includes('tank')) return { cat: 'heavy', hp: k.includes('tankb') ? 260 : 420, score: 360, air: false, shoots: true, speed: 0.9 };
  if (k.includes('flak') || k.includes('zenitka')) return { cat: 'heavy', hp: 280, score: 320, air: false, shoots: true, speed: 0 };
  if (k.includes('train')) return { cat: 'heavy', hp: 1600, score: 1500, air: false, shoots: true, speed: 1.35 };
  if (k.includes('truck')) return { cat: 'heavy', hp: 160, score: 200, air: false, shoots: k.includes('_b'), speed: 1.25 };
  if (k.includes('soldier')) return { cat: 'heavy', hp: 45, score: 70, air: false, shoots: true, sam: k.includes('_r'), speed: 0.45 };
  if (k.includes('barrel') || k.includes('boxes') || k.includes('meshki')) return { cat: 'prop_dmg', hp: 60, score: 60, air: false, shoots: false, speed: 0 };
  if (k.includes('hq')) return { cat: 'building', hp: 2200, score: 2200, air: false, shoots: true, speed: 0 };
  if (k.includes('rocket_complex')) return { cat: 'building', hp: 1400, score: 1500, air: false, shoots: true, speed: 0 };
  if (k.includes('building') || k.includes('bulding')) return { cat: 'building', hp: k.includes('tower') ? 320 : 620, score: 480, air: false, shoots: k.includes('tower'), sam: k.includes('towerr'), speed: 0 };
  return { cat: 'building', hp: 220, score: 180, air: false, shoots: false, speed: 0 };
}

export async function startBomberGame({ ver, canvas, overlay, unlockBtn, audioBtn }) {
  const isB2 = ver === 'b2';
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank(`assets/audio/${ver}`);

  showLoading(overlay, isB2, 5, '正在读取战役数据与装备表...');
  const [data, sndMap] = await Promise.all([
    fetch(`data/${ver}_data.json?v=2`).then((r) => r.json()),
    fetch(`data/${ver}_sounds.json?v=1`).then((r) => r.json()),
  ]);

  const assets = { atlas: null, ui: {}, bgs: {} };
  const bgEntries = Object.entries(data.bgs || {});
  const totalImgs = 1 + 4 + bgEntries.length;
  const totalSnds = Object.keys(sndMap).length;
  let loadedI = 0, loadedS = 0;
  const updProg = (m) => showLoading(overlay, isB2, 8 + 90 * ((loadedI + loadedS) / Math.max(1, totalImgs + totalSnds)), m);

  const imgTasks = [
    loadImg(data.atlas.img).then((i) => { assets.atlas = i; loadedI++; updProg('Loaded sprite atlas'); }),
    loadImg(data.ui.menu).then((i) => { assets.ui.menu = i; loadedI++; updProg('Loaded title art'); }),
    loadImg(data.ui.map).then((i) => { assets.ui.map = i; loadedI++; updProg('Loaded map'); }),
    loadImg(data.ui.hangar).then((i) => { assets.ui.hangar = i; loadedI++; updProg('Loaded hangar'); }),
    loadImg(data.ui.ground).then((i) => { assets.ui.ground = i; loadedI++; updProg('Loaded ground'); }),
  ];
  for (const [k, url] of bgEntries) {
    imgTasks.push(loadImg(`${url}?v=1`).then((i) => { assets.bgs[k] = i; loadedI++; updProg(`Loaded sky ${loadedI}/${totalImgs}`); }));
  }
  await Promise.all([
    ...imgTasks,
    sound.loadAll(sndMap, (d) => { loadedS = d; updProg(`Decoded audio ${d}/${totalSnds}`); }),
  ]);

  const SAVE_KEY = `bomber_${ver}_save_v1`;
  let save = defaultSave(isB2);
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (raw && raw.slots) save = { ...save, ...raw, stats: { ...save.stats, ...(raw.stats || {}) } };
  } catch (_) {}
  let unlockAll = false;
  let realSaveBackup = null;
  let selectedLevelId = isB2 ? 1 : 1;
  let activeSlotKey = 'gun';

  const persistSave = () => {
    if (!unlockAll) {
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (_) {}
    }
  };

  const calcWeight = (s) => {
    let w = 0;
    Object.values(s.slots || {}).forEach((id) => {
      const it = id ? data.items[id] : null;
      if (it && it.bName?.toUpperCase() === 'MASS') w += Number(it.bVal || 0);
      else if (it && it.aName?.toUpperCase() === 'MASS') w += Number(it.aVal || 0);
    });
    return Math.round(w);
  };

  const checkMedals = () => {
    let earnedAny = false;
    const st = save.stats;
    const checks = [
      st.airKills, st.airKills, st.airKills, st.airKills,
      st.bombsDropped, st.bombsDropped, st.bombsDropped,
      st.totalClear, st.totalClear, st.totalClear,
      st.sacrifices, st.sacrifices, st.sacrifices,
      st.tanks, st.tanks, st.tanks,
      st.ships, st.ships, st.ships,
      st.deaths, st.deaths, st.deaths,
      st.timeSec, st.timeSec, st.timeSec,
    ];
    for (let i = 0; i < data.medals.length; i++) {
      const m = data.medals[i];
      if (!save.medals.includes(m.id) && (checks[i] || 0) >= m.target) {
        save.medals.push(m.id);
        save.money += m.bonus;
        save.score += m.bonus;
        earnedAny = true;
      }
    }
    if (earnedAny) persistSave();
  };

  const keys = new Set();
  const mouse = { x: W / 2, y: H / 2, down: false, enabled: false };
  const state = {
    screen: 'title',
    paused: false,
    level: data.levels[0],
    worldW: 3200,
    groundY: 420,
    camX: 0,
    camY: 0,
    shake: 0,
    tick: 0,
    missionTimer: 0,
    radioMsg: '',
    radioTimer: 0,
    skirmishWave: 0,
    skirmishClock: 0,
    player: null,
    entities: [],
    bullets: [],
    bombs: [],
    rockets: [],
    flares: [],
    particles: [],
    drops: [],
    moneyEarned: 0,
    killsThisRun: 0,
    activeBombSlot: 0,
    missileAlert: 0,
  };

  function getPlaneStats() {
    const plane = data.aircraft.find((a) => a.id === save.planeId) || data.aircraft[0];
    const gun = data.items[save.slots.gun];
    const eng = data.items[save.slots.engine];
    const arm = data.items[save.slots.armor];
    const fl = isB2 ? data.items[save.slots.flares] : null;
    const armorBonus = arm ? Number(arm.aVal || 0) : 0;
    const engBonus = eng ? Number(eng.aVal || 0) : 0;
    const baseMaxSpd = isB2 ? 3.8 + plane.maxSpeed / 650 : 4.2;
    const maxSpeed = baseMaxSpd + (engBonus / (isB2 ? 1200 : 180));
    const gunDmg = gun ? Number(gun.aVal || 14) : 14;
    const gunTier = Math.max(1, (save.slots.gun || 1) - (isB2 ? 15 : 12));
    const fireCd = Math.max(3, (isB2 ? 8 : 10) - Math.floor(gunTier * 0.6));
    const maxHeat = (isB2 ? 22 : 16) + gunTier * 4;
    const bombIds = isB2
      ? [save.slots.bomb1 || 0, save.slots.bomb2 || 0]
      : [save.slots.bomb1 || 0, save.slots.bomb2 || 0, save.slots.bomb3 || 0];
    const rocketIds = isB2 ? [save.slots.rocket1 || 0, save.slots.rocket2 || 0] : [];
    const flaresMax = fl ? Number(fl.aVal || 8) : (isB2 ? 8 : 0);
    return { plane, maxHp: plane.armor + armorBonus, maxSpeed, minSpeed: isB2 ? 1.8 : 1.7, gunDmg, fireCd, maxHeat, bombIds, rocketIds, flaresMax };
  }

  function showRadio(txt, sec = 4.2) {
    state.radioMsg = txt;
    state.radioTimer = sec * 48;
  }

  function spawnEntity(kind, x, flag, env, gY) {
    const cls = classifyEntity(kind);
    let y = gY;
    if (cls.air) {
      y = env === 'Air' ? rand(70, 290) : rand(80, gY - 120);
    } else if (kind.includes('OilPlatform')) {
      y = gY;
    }
    const isTarget = flag >= 100 && flag < 500;
    const isAlly = cls.cat === 'ally' || flag >= 500;
    const ent = {
      id: Math.random().toString(36).slice(2),
      kind,
      cat: isAlly ? 'ally' : cls.cat,
      x: ((x % state.worldW) + state.worldW) % state.worldW,
      y,
      vx: cls.air ? -cls.speed : (cls.speed ? (Math.random() < 0.5 ? -cls.speed : cls.speed) : 0),
      vy: 0,
      angle: cls.air ? 180 : 0,
      hp: cls.hp,
      maxHp: cls.hp,
      score: cls.score,
      air: cls.air,
      shoots: cls.shoots,
      sam: !!cls.sam,
      stealth: !!cls.stealth,
      speed: cls.speed,
      target: isTarget,
      ally: isAlly,
      dead: false,
      fireCd: Math.floor(rand(35, 130)),
      sprite: data.atlas.frames[kind] ? kind : (cls.air ? 'Enemy' : 'Building_Barak'),
      hitFlash: 0,
    };
    state.entities.push(ent);
    return ent;
  }

  function startMission(lvId) {
    const lv = data.levels.find((l) => l.id === lvId) || data.levels[0];
    selectedLevelId = lv.id;
    state.level = lv;
    state.screen = 'play';
    state.paused = false;
    overlay.innerHTML = '';

    const maxX = Math.max(2600, ...lv.entities.map((e) => e.x || 0)) + 500;
    state.worldW = clamp(maxX, 2800, 5600);
    state.groundY = lv.env === 'Air' ? 495 : H - clamp(lv.groundOff || 45, 22, 105);

    const ps = getPlaneStats();
    const bombAmmo = ps.bombIds.map((id) => (id ? (id >= 5 ? 14 : 24) : 0));
    const rocketAmmo = ps.rocketIds.map((id) => (id ? 12 : 0));

    state.player = {
      x: 420,
      y: lv.env === 'Air' ? 190 : 155,
      vx: ps.maxSpeed * 0.72,
      vy: 0,
      angle: 0,
      dRot: 0,
      speed: ps.maxSpeed * 0.78,
      hp: ps.maxHp,
      maxHp: ps.maxHp,
      heat: 0,
      overheated: false,
      fireCd: 0,
      autoCd: 0,
      bombCd: 0,
      rocketCd: 0,
      flareCd: 0,
      bombAmmo,
      rocketAmmo,
      flares: ps.flaresMax,
      crashed: false,
      crashTimer: 0,
      invuln: 90,
      stats: ps,
    };
    state.activeBombSlot = Math.max(0, ps.bombIds.findIndex((x) => x > 0));
    state.entities = [];
    state.bullets = [];
    state.bombs = [];
    state.rockets = [];
    state.flares = [];
    state.particles = [];
    state.drops = [];
    state.tick = 0;
    state.moneyEarned = 0;
    state.killsThisRun = 0;
    state.missileAlert = 0;
    state.skirmishWave = 0;
    state.skirmishClock = 0;
    state.camX = 100;
    state.camY = 0;
    state.shake = 0;
    state.missionTimer = (!isB2 && lv.id === 12) ? 180 * 48 : 0;

    for (const e of lv.entities) {
      if (e.kind === 'Tutorial_triger' || e.kind === 'Competition_triger' || e.kind.includes('Triger_')) continue;
      if (e.kind === 'SnowP' || e.kind === 'SunP') continue;
      spawnEntity(e.kind, e.x, e.flag, lv.env, state.groundY);
    }

    // Ensure non-empty skirmish or tutorial action
    const isSkir = (!isB2 && lv.id === 20) || (isB2 && lv.id === 28);
    if (isSkir) {
      spawnSkirmishWave(1);
      showRadio('SKIRMISH UNLIMITED! 生存并击落尽可能多的敌机！', 5);
    } else if (!isB2 && lv.id === 1) {
      spawnEntity('Enemy', 1250, 3, lv.env, state.groundY);
      showRadio('欢迎！A/D转向 · W/S油门 · Space机炮 · Z投弹！', 6);
    } else if (!isB2 && lv.id === 12) {
      showRadio('紧急！3 分钟内摧毁导弹发射井！', 5);
    } else if (isB2 && lv.id === 27) {
      showRadio('拦截并击毁搭载核弹的 STEALTH 隐身轰炸机！', 5);
    } else if (isB2 && lv.id === 17) {
      showRadio('护航客机 BOEING！切勿让敌机击落它！', 5);
    } else {
      showRadio(`任务 #${lv.label}: ${lv.name}`, 4);
    }

    sound.stopAllLoops();
    if (assets.bgs[String(lv.id)] || assets.bgs['1']) {
      sound.play('b1_2_buttons', 0.35);
    }
    sound.loop(lv.env === 'Water' ? 'ocean_wind' : 'desert', 0.10, 1);
    sound.loop('Eng1', 0.08, 0.9);
  }

  function spawnSkirmishWave(w) {
    state.skirmishWave = w;
    const pool = isB2
      ? ['Enemy', 'EnemyBW', 'Enemy_bf110', 'Enemy_Stuka', 'Enemy_A10', 'Enemy_helicopter2', 'Enemy_ArierC']
      : ['Enemy', 'EnemyBW', 'Enemy_bf110', 'Enemy_Stuka', 'Enemy_He'];
    const n = Math.min(8, 2 + w);
    for (let i = 0; i < n; i++) {
      const kind = pool[Math.floor(Math.random() * pool.length)];
      const sx = state.player.x + rand(500, 1200) * (Math.random() < 0.5 ? 1 : -1);
      spawnEntity(kind, sx, 3, state.level.env, state.groundY);
    }
    // Parachute repair drop every 2 waves
    if (w > 1 && w % 2 === 0) {
      state.drops.push({ x: state.player.x + rand(-220, 220), y: 18, vy: 1.0, kind: 'repair' });
    }
  }

  function spawnExplosion(x, y, radius = 38, count = 16) {
    state.shake = Math.min(12, state.shake + radius * 0.08);
    sound.play(`bombExpl_t1_${1 + Math.floor(Math.random() * 3)}`, 0.34, rand(0.9, 1.15));
    state.particles.push({ kind: 'blast', x, y, r: radius * 0.25, maxR: radius, life: 16, maxLife: 16 });
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(1.0, radius * 0.14);
      state.particles.push({
        kind: i % 3 === 0 ? 'smoke' : 'fire',
        x: x + rand(-8, 8),
        y: y + rand(-8, 8),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 0.8,
        r: rand(4, 10),
        life: Math.floor(rand(18, 42)),
        maxLife: 42,
      });
    }
  }

  function applyShockWave(bx, by, radius, dmg) {
    let hits = 0;
    for (const e of state.entities) {
      if (e.dead || e.cat === 'prop') continue;
      const dx = wrapDelta(bx, e.x, state.worldW);
      const dy = e.y - by;
      const dist = Math.hypot(dx, dy);
      if (dist < radius) {
        const falloff = dmg * (1 - dist / radius * 0.65);
        damageEntity(e, falloff);
        hits++;
      }
    }
    return hits;
  }

  function damageEntity(e, amt) {
    if (e.dead || e.cat === 'prop') return;
    e.hp -= amt;
    e.hitFlash = 4;
    if (e.ally && e.hp > 0 && Math.random() < 0.25) {
      showRadio('小心！你正在攻击友军目标！', 2.4);
    }
    if (e.hp <= 0) {
      e.dead = true;
      const isWater = state.level.env === 'Water' && !e.air;
      spawnExplosion(e.x, e.y, e.cat === 'building' || e.cat === 'ship' ? 68 : 42, isWater ? 14 : 20);
      if (!e.ally) {
        state.moneyEarned += e.score;
        state.killsThisRun++;
        save.score += e.score;
        if (e.cat === 'air') save.stats.airKills++;
        if (e.cat === 'heavy') save.stats.tanks++;
        if (e.cat === 'ship') save.stats.ships++;
        if (Math.random() < 0.14) {
          state.drops.push({ x: e.x, y: Math.max(40, e.y - 30), vy: 0.7, kind: Math.random() < 0.55 ? 'repair' : 'ammo' });
        }
        checkMedals();
      } else {
        showRadio('警告！友军单位已被摧毁！', 3);
      }
    }
  }

  function dropBomb() {
    const p = state.player;
    if (!p || p.crashed || p.bombCd > 0) return;
    let slotIdx = state.activeBombSlot;
    if (!p.stats.bombIds[slotIdx] || p.bombAmmo[slotIdx] <= 0) {
      const alt = p.bombAmmo.findIndex((c, i) => c > 0 && p.stats.bombIds[i] > 0);
      if (alt < 0) return;
      slotIdx = alt;
      state.activeBombSlot = alt;
    }
    const itemId = p.stats.bombIds[slotIdx];
    const it = data.items[itemId];
    const dmg = it ? Number(it.bVal || 140) : 140;
    const rad = it ? Number(it.cVal || 150) : 150;
    const sprNum = clamp(itemId - 1, 1, isB2 ? 8 : 6);
    p.bombAmmo[slotIdx]--;
    p.bombCd = 24;
    save.stats.bombsDropped++;
    sound.play('pressDropBomb', 0.36);
    state.bombs.push({
      x: p.x,
      y: p.y + 8,
      vx: p.vx * 0.85,
      vy: Math.max(0.5, p.vy * 0.5),
      dmg: dmg * 1.4,
      rad: Math.min(200, Math.max(85, rad * 0.72)),
      sprite: data.atlas.frames[`Bomb_${sprNum}`] ? `Bomb_${sprNum}` : 'Bomb_1',
      life: 240,
    });
  }

  function fireRocket() {
    const p = state.player;
    if (!isB2 || !p || p.crashed || p.rocketCd > 0) return;
    const idx = p.rocketAmmo.findIndex((c, i) => c > 0 && p.stats.rocketIds[i] > 0);
    if (idx < 0) return;
    const itemId = p.stats.rocketIds[idx];
    const it = data.items[itemId];
    const dmg = it ? Number(it.bVal || 180) : 180;
    p.rocketAmmo[idx]--;
    p.rocketCd = 26;
    sound.play('flak_shot', 0.32, 1.35);
    const rad = (p.angle * Math.PI) / 180;
    state.rockets.push({
      friendly: true,
      x: p.x + Math.cos(rad) * 18,
      y: p.y + Math.sin(rad) * 18,
      vx: Math.cos(rad) * 9,
      vy: Math.sin(rad) * 9,
      angle: p.angle,
      dmg: dmg * 1.5,
      rad: 85,
      life: 190,
      sprite: data.atlas.frames[`Rocket_${clamp(itemId - 27, 1, 6)}`] ? `Rocket_${clamp(itemId - 27, 1, 6)}` : 'Rocket_1',
    });
  }

  function dropFlare() {
    const p = state.player;
    if (!isB2 || !p || p.crashed || p.flareCd > 0 || p.flares <= 0) return;
    p.flares--;
    p.flareCd = 24;
    sound.play('pressDropBomb', 0.28, 1.6);
    for (let i = 0; i < 3; i++) {
      state.flares.push({
        x: p.x + rand(-6, 6),
        y: p.y + rand(-4, 4),
        vx: -p.vx * 0.25 + rand(-1.2, 1.2),
        vy: rand(0.6, 2.0),
        life: 145,
      });
    }
  }

  function fireGun() {
    const p = state.player;
    if (!p || p.crashed || p.overheated || p.fireCd > 0) return;
    p.fireCd = p.stats.fireCd;
    p.heat += 1.0;
    const rad = (p.angle * Math.PI) / 180;
    const sp = 14.5;
    state.bullets.push({
      friendly: true,
      x: p.x + Math.cos(rad) * 20,
      y: p.y + Math.sin(rad) * 20,
      vx: Math.cos(rad) * sp + p.vx * 0.2,
      vy: Math.sin(rad) * sp + p.vy * 0.2,
      dmg: p.stats.gunDmg,
      life: 44,
    });
    sound.play(isB2 ? 'gun_T_09' : 'gun_T_16', 0.16, rand(0.95, 1.08));
    if (p.heat >= p.stats.maxHeat) {
      p.overheated = true;
      p.heat = p.stats.maxHeat;
      sound.play('jammed_gun', 0.32);
    }
  }

  function finishMission(win, reason) {
    sound.stopAllLoops();
    const lv = state.level;
    const isSkir = (!isB2 && lv.id === 20) || (isB2 && lv.id === 28);
    if (win) {
      const reward = lv.reward + state.moneyEarned;
      save.money += reward;
      save.score += lv.reward;
      if (!save.cleared.includes(lv.id)) save.cleared.push(lv.id);
      save.stats.totalClear++;
      checkMedals();
      persistSave();
      state.screen = 'result';
      const hasNext = !isSkir && lv.id < data.levels.length;
      showResult(overlay, true, '✓ MISSION COMPLETE!',
        `关卡 <b>#${lv.label} ${lv.name}</b> 通关！<br>击毁目标: <b>${state.killsThisRun}</b> · 战利品: <b>$${state.moneyEarned.toLocaleString()}</b><br>任务赏金: <b>$${lv.reward.toLocaleString()}</b> · 总军费: <b>$${save.money.toLocaleString()}</b>`,
        hasNext, {
          onNext: () => startMission(lv.id + 1),
          onRetry: () => startMission(lv.id),
          onHangar: openHangar,
          onMap: openMap,
        });
    } else {
      save.stats.deaths++;
      if (isSkir) save.money += state.moneyEarned;
      else save.lives = Math.max(0, save.lives - 1);
      if (save.lives <= 0) save.lives = save.maxLives;
      checkMedals();
      persistSave();
      sound.play('miss_fail', 0.36);
      state.screen = 'result';
      showResult(overlay, false, isSkir ? 'SKIRMISH ENDED' : '✕ MISSION FAILED',
        `${reason}<br>击毁目标: <b>${state.killsThisRun}</b> · 获得战利品: <b>$${state.moneyEarned.toLocaleString()}</b><br>总军费: <b>$${save.money.toLocaleString()}</b>`,
        false, {
          onNext: () => {},
          onRetry: () => startMission(lv.id),
          onHangar: openHangar,
          onMap: openMap,
        });
    }
  }

  function step() {
    if (state.screen !== 'play' || state.paused) return;
    const p = state.player;
    state.tick++;
    if (state.tick % 48 === 0) save.stats.timeSec++;
    if (state.radioTimer > 0) state.radioTimer--;
    if (state.shake > 0) state.shake *= 0.85;
    if (state.missileAlert > 0) state.missileAlert--;

    // Timer for B1 #12
    if (state.missionTimer > 0) {
      state.missionTimer--;
      if (state.missionTimer === 0) {
        finishMission(false, '敌方导弹已完成发射！');
        return;
      }
    }

    // Player controls & physics
    if (!p.crashed) {
      if (p.invuln > 0) p.invuln--;
      if (p.fireCd > 0) p.fireCd--;
      if (p.autoCd > 0) p.autoCd--;
      if (p.bombCd > 0) p.bombCd--;
      if (p.rocketCd > 0) p.rocketCd--;
      if (p.flareCd > 0) p.flareCd--;

      if (mouse.enabled) {
        const targetAng = (Math.atan2(mouse.y - (p.y - state.camY), mouse.x - W / 2) * 180) / Math.PI;
        const diff = normAngle(targetAng - p.angle);
        p.dRot += (clamp(diff * 0.25, -3.5, 3.5) - p.dRot) * 0.25;
        if (mouse.down) fireGun();
      } else {
        const turnL = keys.has('ArrowLeft') || keys.has('KeyA');
        const turnR = keys.has('ArrowRight') || keys.has('KeyD');
        const maxRot = isB2 ? 3.9 : 3.2;
        if (turnL) p.dRot += (-maxRot - p.dRot) * 0.26;
        else if (turnR) p.dRot += (maxRot - p.dRot) * 0.26;
        else p.dRot *= 0.72;
      }

      if (keys.has('ArrowUp') || keys.has('KeyW')) p.speed = Math.min(p.stats.maxSpeed, p.speed + 0.08);
      else if (keys.has('ArrowDown') || keys.has('KeyS')) p.speed = Math.max(p.stats.minSpeed, p.speed - 0.08);

      const firing = keys.has('Space') || keys.has('KeyX') || keys.has('KeyJ');
      if (firing) fireGun();
      else {
        p.heat = Math.max(0, p.heat - (p.overheated ? 0.35 : 0.48));
        if (p.overheated && p.heat <= p.stats.maxHeat * 0.2) p.overheated = false;
      }
      if (keys.has('KeyC') || keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyQ') || keys.has('KeyK') || (!isB2 && keys.has('KeyZ'))) dropBomb();
      if (isB2 && (keys.has('KeyR') || keys.has('KeyL'))) fireRocket();
      if (isB2 && (keys.has('KeyZ') || keys.has('KeyF') || keys.has('KeyE'))) dropFlare();

      p.angle = normAngle(p.angle + p.dRot);
      // Soft ceiling dive
      if (p.y < -140) p.angle += normAngle(90 - p.angle) * 0.14;
      else if (p.y < 24) p.vy += 0.22;

      const rad = (p.angle * Math.PI) / 180;
      const tvx = Math.cos(rad) * p.speed;
      const tvy = Math.sin(rad) * p.speed;
      p.vx += (tvx - p.vx) * 0.18;
      p.vy += (tvy - p.vy) * 0.20;
      // Stall gravity
      if (Math.abs(p.vx) < 1.9 || p.hp < p.maxHp * 0.25) p.vy += 0.06;

      p.x = ((p.x + p.vx) % state.worldW + state.worldW) % state.worldW;
      p.y += p.vy;
      if (p.y < -180) p.y = -180;

      // Engine sound pitch tracks speed
      sound.loop('Eng1', 0.065, 0.72 + (p.speed / p.stats.maxSpeed) * 0.52);

      // Smoke trail when damaged
      if (p.hp < p.maxHp * 0.55 && state.tick % 4 === 0) {
        state.particles.push({ kind: 'smoke', x: p.x, y: p.y, vx: rand(-0.4, 0.4), vy: -0.6, r: rand(4, 8), life: 28, maxLife: 28 });
      }

      // Auto-turrets in B1
      if (!isB2 && (save.slots.autogun1 || save.slots.autogun2) && p.autoCd <= 0) {
        const tgt = state.entities.find((e) => !e.dead && e.air && !e.ally && Math.hypot(wrapDelta(p.x, e.x, state.worldW), e.y - p.y) < 340);
        if (tgt) {
          p.autoCd = 16;
          const a = Math.atan2(tgt.y - p.y, wrapDelta(p.x, tgt.x, state.worldW));
          state.bullets.push({ friendly: true, x: p.x, y: p.y, vx: Math.cos(a) * 12, vy: Math.sin(a) * 12, dmg: 16, life: 36 });
        }
      }

      // Ground/water collision
      if (state.level.env !== 'Air' && p.y >= state.groundY - 6) {
        p.y = state.groundY - 6;
        p.hp = 0;
      }
      if (p.hp <= 0) {
        p.crashed = true;
        p.crashTimer = 85;
        spawnExplosion(p.x, p.y, 70, 26);
        save.stats.sacrifices++;
        state.drops.push({ x: p.x, y: Math.max(40, p.y - 24), vy: 0.9, kind: 'pilot' });
      }
    } else {
      p.crashTimer--;
      if (p.crashTimer <= 0) {
        finishMission(false, '战机已被击毁！');
        return;
      }
    }

    // Smooth camera (player horizontally centered!)
    state.camX = p.x - W / 2;
    state.camY = clamp(p.y - H * 0.42, -210, 40);

    // Entities update
    let targetsLeft = 0;
    let hostilesLeft = 0;
    let alliesAlive = 0;
    let hadAllies = false;
    for (const e of state.entities) {
      if (e.dead) {
        if (e.ally) hadAllies = true;
        continue;
      }
      if (e.hitFlash > 0) e.hitFlash--;
      if (e.ally) { hadAllies = true; alliesAlive++; }
      if (e.target) targetsLeft++;
      if (!e.ally && e.cat !== 'prop' && e.cat !== 'prop_dmg') hostilesLeft++;

      const dxP = wrapDelta(e.x, p.x, state.worldW);
      const dyP = p.y - e.y;
      const distP = Math.hypot(dxP, dyP);

      if (e.air) {
        if (e.ally) {
          e.x = ((e.x + e.speed) % state.worldW + state.worldW) % state.worldW;
          e.angle = 0;
        } else {
          // Enemy AI steers toward player within engagement range
          const desired = (Math.atan2(dyP, dxP) * 180) / Math.PI;
          const diff = normAngle(desired - e.angle);
          e.angle = normAngle(e.angle + clamp(diff, -2.0, 2.0));
          const rad = (e.angle * Math.PI) / 180;
          e.x = ((e.x + Math.cos(rad) * e.speed) % state.worldW + state.worldW) % state.worldW;
          e.y = clamp(e.y + Math.sin(rad) * e.speed * 0.55, 34, state.groundY - 60);
        }
      } else if (e.speed > 0) {
        e.x = ((e.x + e.vx) % state.worldW + state.worldW) % state.worldW;
      }

      // Enemy firing
      if (e.shoots && !e.ally && !p.crashed && distP < (e.sam ? 460 : 380)) {
        e.fireCd--;
        if (e.fireCd <= 0) {
          if (e.sam) {
            e.fireCd = 190 + Math.floor(rand(0, 70));
            const a = Math.atan2(dyP, dxP);
            state.rockets.push({
              friendly: false,
              x: e.x,
              y: e.y - 12,
              vx: Math.cos(a) * 4.5,
              vy: Math.sin(a) * 4.5,
              angle: (a * 180) / Math.PI,
              dmg: 95,
              rad: 36,
              life: 240,
              sprite: data.atlas.frames.Rocket_1 ? 'Rocket_1' : 'Bomb_1',
            });
            state.missileAlert = 95;
          } else {
            e.fireCd = (e.air ? 70 : 95) + Math.floor(rand(0, 45));
            const a = Math.atan2(dyP, dxP) + rand(-0.08, 0.08);
            state.bullets.push({ friendly: false, x: e.x, y: e.y - 8, vx: Math.cos(a) * 6.2, vy: Math.sin(a) * 6.2, dmg: e.cat === 'ship' || e.cat === 'building' ? 28 : 16, life: 70 });
            if (Math.random() < 0.3) sound.play('flak_shot', 0.14, rand(0.9, 1.1));
          }
        }
      }

      // Ram collision with player air enemy
      if (e.air && !e.ally && !p.crashed && p.invuln <= 0 && distP < 24) {
        p.hp -= 50;
        p.invuln = 30;
        damageEntity(e, 90);
      }
    }

    // Bullets
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.x = ((b.x + b.vx) % state.worldW + state.worldW) % state.worldW;
      b.y += b.vy;
      b.life--;
      let hit = b.life <= 0 || b.y > state.groundY + 10;
      if (!hit && b.friendly) {
        for (const e of state.entities) {
          if (e.dead || e.cat === 'prop') continue;
          const dx = wrapDelta(b.x, e.x, state.worldW);
          const dy = b.y - e.y;
          const rad = e.cat === 'building' || e.cat === 'ship' ? 38 : (e.air ? 24 : 22);
          if (Math.hypot(dx, dy) < rad) {
            damageEntity(e, b.dmg);
            hit = true;
            state.particles.push({ kind: 'spark', x: b.x, y: b.y, vx: rand(-2, 2), vy: rand(-2, 1), r: 3, life: 10, maxLife: 10 });
            break;
          }
        }
      } else if (!hit && !b.friendly && !p.crashed && p.invuln <= 0) {
        if (Math.hypot(wrapDelta(b.x, p.x, state.worldW), b.y - p.y) < 18) {
          p.hp -= b.dmg;
          p.invuln = 10;
          state.shake = Math.min(8, state.shake + 2.5);
          sound.play(`bullet_impact_${1 + Math.floor(Math.random() * 3)}`, 0.22);
          hit = true;
        }
      }
      if (hit) state.bullets.splice(i, 1);
    }

    // Bombs
    for (let i = state.bombs.length - 1; i >= 0; i--) {
      const bm = state.bombs[i];
      bm.vy += 0.14;
      bm.x = ((bm.x + bm.vx) % state.worldW + state.worldW) % state.worldW;
      bm.y += bm.vy;
      bm.life--;
      let explode = bm.y >= state.groundY || bm.life <= 0;
      if (!explode) {
        for (const e of state.entities) {
          if (e.dead || e.cat === 'prop') continue;
          if (Math.hypot(wrapDelta(bm.x, e.x, state.worldW), bm.y - e.y) < (e.cat === 'building' || e.cat === 'ship' ? 34 : 20)) {
            explode = true;
            break;
          }
        }
      }
      if (explode) {
        spawnExplosion(bm.x, Math.min(bm.y, state.groundY), bm.rad * 0.65, 18);
        applyShockWave(bm.x, bm.y, bm.rad, bm.dmg);
        state.bombs.splice(i, 1);
      }
    }

    // Rockets (Player + Enemy SAM homing, distracted by flares!)
    for (let i = state.rockets.length - 1; i >= 0; i--) {
      const rk = state.rockets[i];
      rk.life--;
      if (state.tick % 2 === 0) {
        state.particles.push({ kind: 'smoke', x: rk.x, y: rk.y, vx: 0, vy: 0, r: 3.5, life: 16, maxLife: 16 });
      }
      let target = null;
      if (rk.friendly) {
        let best = 480;
        for (const e of state.entities) {
          if (e.dead || e.ally || e.cat === 'prop') continue;
          const d = Math.hypot(wrapDelta(rk.x, e.x, state.worldW), e.y - rk.y);
          if (d < best) { best = d; target = e; }
        }
      } else {
        // Enemy homing missile prefers nearby flares first!
        if (state.flares.length > 0) {
          let bestF = 300;
          for (const fl of state.flares) {
            const d = Math.hypot(wrapDelta(rk.x, fl.x, state.worldW), fl.y - rk.y);
            if (d < bestF) { bestF = d; target = fl; }
          }
        }
        if (!target && !p.crashed) { target = p; state.missileAlert = Math.max(state.missileAlert, 20); }
      }
      if (target) {
        const desired = (Math.atan2(target.y - rk.y, wrapDelta(rk.x, target.x, state.worldW)) * 180) / Math.PI;
        rk.angle = normAngle(rk.angle + clamp(normAngle(desired - rk.angle), rk.friendly ? -5.5 : -2.6, rk.friendly ? 5.5 : 2.6));
      }
      const sp = rk.friendly ? 9.5 : 4.8;
      const rad = (rk.angle * Math.PI) / 180;
      rk.x = ((rk.x + Math.cos(rad) * sp) % state.worldW + state.worldW) % state.worldW;
      rk.y += Math.sin(rad) * sp;

      let boom = rk.life <= 0 || rk.y >= state.groundY;
      if (!boom && rk.friendly) {
        for (const e of state.entities) {
          if (e.dead || e.ally || e.cat === 'prop') continue;
          if (Math.hypot(wrapDelta(rk.x, e.x, state.worldW), rk.y - e.y) < 26) {
            boom = true;
            break;
          }
        }
      } else if (!boom && !rk.friendly && !p.crashed) {
        if (Math.hypot(wrapDelta(rk.x, p.x, state.worldW), rk.y - p.y) < 22) {
          if (p.invuln <= 0) { p.hp -= rk.dmg; p.invuln = 25; }
          boom = true;
        }
      }
      if (boom) {
        spawnExplosion(rk.x, rk.y, 44, 14);
        if (rk.friendly) applyShockWave(rk.x, rk.y, rk.rad, rk.dmg);
        state.rockets.splice(i, 1);
      }
    }

    // Flares
    for (let i = state.flares.length - 1; i >= 0; i--) {
      const fl = state.flares[i];
      fl.x = ((fl.x + fl.vx) % state.worldW + state.worldW) % state.worldW;
      fl.y += fl.vy;
      fl.vx *= 0.96;
      fl.life--;
      if (fl.life <= 0 || fl.y > state.groundY) state.flares.splice(i, 1);
    }

    // Parachute drops
    for (let i = state.drops.length - 1; i >= 0; i--) {
      const dr = state.drops[i];
      dr.y += dr.vy;
      if (dr.kind !== 'pilot' && !p.crashed && Math.hypot(wrapDelta(dr.x, p.x, state.worldW), dr.y - p.y) < 30) {
        if (dr.kind === 'repair') {
          p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.4);
          showRadio('已拾取维修伞包！装甲恢复 +40%', 2.5);
        } else {
          p.bombAmmo = p.bombAmmo.map((c, j) => (p.stats.bombIds[j] ? c + 4 : 0));
          if (isB2) p.rocketAmmo = p.rocketAmmo.map((c, j) => (p.stats.rocketIds[j] ? c + 3 : 0));
          showRadio('已补给弹药！', 2.5);
        }
        sound.play('b1_1_buttons', 0.35);
        state.drops.splice(i, 1);
        continue;
      }
      if (dr.y > state.groundY + 12) state.drops.splice(i, 1);
    }

    // Particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life--;
      if (pt.kind === 'blast') pt.r += (pt.maxR - pt.r) * 0.25;
      else { pt.x += pt.vx || 0; pt.y += pt.vy || 0; }
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    // Win/Fail check
    const isSkir = (!isB2 && state.level.id === 20) || (isB2 && state.level.id === 28);
    if (isSkir) {
      if (hostilesLeft === 0) {
        state.skirmishClock++;
        if (state.skirmishClock > 60) {
          state.skirmishClock = 0;
          spawnSkirmishWave(state.skirmishWave + 1);
          showRadio(`WAVE ${state.skirmishWave} 来袭！`, 2.5);
        }
      }
    } else {
      if (hadAllies && alliesAlive === 0) {
        finishMission(false, '需保护的友军 / 平民目标已被摧毁！');
        return;
      }
      const hasPrimary = state.level.entities.some((e) => e.flag >= 100 && e.flag < 500);
      if ((hasPrimary && targetsLeft === 0) || (!hasPrimary && hostilesLeft === 0)) {
        finishMission(true, '');
      }
    }
  }

  function screenX(wx) {
    let dx = wrapDelta(state.camX + W / 2, wx, state.worldW);
    return W / 2 + dx;
  }

  function drawSprite(key, sx, sy, angleDeg = 0, scale = 1, alpha = 1) {
    const fr = data.atlas.frames[key];
    if (!fr || !assets.atlas) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy);
    if (angleDeg) ctx.rotate((angleDeg * Math.PI) / 180);
    if (Math.abs(angleDeg) > 90 && key.startsWith('PBomber')) ctx.scale(1, -1);
    else if (Math.abs(angleDeg) > 90 && !key.startsWith('Bomb') && !key.startsWith('Rocket')) ctx.scale(1, -1);
    ctx.drawImage(assets.atlas, fr.x, fr.y, fr.w, fr.h, -fr.ox * scale, -fr.oy * scale, fr.w * scale, fr.h * scale);
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    if (state.screen !== 'play' && state.screen !== 'pause') {
      ctx.fillStyle = '#151b17';
      ctx.fillRect(0, 0, W, H);
      return;
    }

    const sxOff = state.shake > 0.3 ? rand(-state.shake, state.shake) : 0;
    const syOff = state.shake > 0.3 ? rand(-state.shake, state.shake) : 0;
    ctx.save();
    ctx.translate(sxOff, syOff);

    // Scrolling sky/backdrop
    const bgImg = assets.bgs[String(state.level.id)] || assets.bgs[String((state.level.id % 4) + 1)] || assets.bgs['1'];
    if (bgImg) {
      const bw = bgImg.width;
      const offset = ((-state.camX * 0.6) % bw + bw) % bw;
      for (let x = offset - bw; x < W + bw; x += bw) {
        ctx.drawImage(bgImg, x, -40 - state.camY * 0.25, bw, H + 120);
      }
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#4476ab');
      grad.addColorStop(1, '#c8dff0');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // Ground / Water strip
    const gyScreen = state.groundY - state.camY;
    if (state.level.env === 'Water') {
      const wg = ctx.createLinearGradient(0, gyScreen, 0, H);
      wg.addColorStop(0, '#2a6c94');
      wg.addColorStop(1, '#103047');
      ctx.fillStyle = wg;
      ctx.fillRect(0, gyScreen, W, H - gyScreen + 80);
      ctx.strokeStyle = 'rgba(220,245,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const wy = gyScreen + Math.sin((x + state.camX + state.tick * 2) * 0.045) * 3;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    } else if (state.level.env === 'Ground') {
      ctx.fillStyle = '#4e4835';
      ctx.fillRect(0, gyScreen, W, H - gyScreen + 80);
      ctx.fillStyle = '#6f6647';
      ctx.fillRect(0, gyScreen, W, 6);
    }

    // Entities
    let nearestTarget = null;
    let nearestDist = 1e9;
    for (const e of state.entities) {
      if (e.dead) continue;
      const sx = screenX(e.x);
      const sy = e.y - state.camY;
      if (e.target) {
        const d = Math.hypot(wrapDelta(state.player.x, e.x, state.worldW), e.y - state.player.y);
        if (d < nearestDist) { nearestDist = d; nearestTarget = e; }
      }
      if (sx < -180 || sx > W + 180) continue;
      const alpha = e.stealth ? 0.52 + 0.35 * Math.sin(state.tick * 0.08) : 1;
      drawSprite(e.sprite, sx, sy, e.air ? e.angle : 0, e.cat === 'building' || e.cat === 'ship' ? 0.92 : 1, alpha);

      // HP bar if damaged or primary target or ally
      if (e.hp < e.maxHp || e.target || e.ally) {
        const bw = e.cat === 'building' || e.cat === 'ship' ? 52 : 34;
        const pct = clamp(e.hp / e.maxHp, 0, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.68)';
        ctx.fillRect(sx - bw / 2, sy - 34, bw, 5);
        ctx.fillStyle = e.ally ? '#5ec2ff' : (e.target ? '#ff4f40' : '#f2bd49');
        ctx.fillRect(sx - bw / 2 + 1, sy - 33, (bw - 2) * pct, 3);
      }
      // Authentic yellow/black TARGET chevron above primary target
      if (e.target) {
        const bob = Math.sin(state.tick * 0.16) * 4;
        ctx.fillStyle = '#ffd538';
        ctx.strokeStyle = '#181412';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 42 + bob);
        ctx.lineTo(sx - 6, sy - 58 + bob);
        ctx.lineTo(sx + 6, sy - 58 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeText('TARGET', sx, sy - 62 + bob);
        ctx.fillText('TARGET', sx, sy - 62 + bob);
        ctx.textAlign = 'left';
      }
    }

    // Parachute drops
    for (const dr of state.drops) {
      const sx = screenX(dr.x);
      const sy = dr.y - state.camY;
      drawSprite(dr.kind === 'pilot' ? 'ParachuteMan' : 'ParachuteBox', sx, sy, 0, 0.9);
    }

    // Player plane
    const p = state.player;
    if (p && !p.crashed) {
      const px = W / 2;
      const py = p.y - state.camY;
      drawSprite(p.stats.plane.sprite, px, py, p.angle, 1, p.invuln > 0 && state.tick % 4 < 2 ? 0.55 : 1);
    }

    // Bombs / Rockets / Flares / Bullets
    for (const bm of state.bombs) {
      drawSprite(bm.sprite, screenX(bm.x), bm.y - state.camY, (Math.atan2(bm.vy, bm.vx) * 180) / Math.PI + 90, 0.95);
    }
    for (const rk of state.rockets) {
      drawSprite(rk.sprite, screenX(rk.x), rk.y - state.camY, rk.angle, 1);
    }
    for (const fl of state.flares) {
      const sx = screenX(fl.x);
      const sy = fl.y - state.camY;
      ctx.fillStyle = '#fff5b0';
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,190,60,0.45)';
      ctx.beginPath();
      ctx.arc(sx, sy, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const b of state.bullets) {
      const sx = screenX(b.x);
      const sy = b.y - state.camY;
      ctx.strokeStyle = b.friendly ? (isB2 ? '#5fe3ff' : '#ffe78a') : (isB2 ? '#60c8ff' : '#ff7b61');
      ctx.lineWidth = b.friendly ? 2.4 : 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - b.vx * 1.15, sy - b.vy * 1.15);
      ctx.stroke();
    }

    // Particles
    for (const pt of state.particles) {
      const sx = screenX(pt.x);
      const sy = pt.y - state.camY;
      const t = pt.life / pt.maxLife;
      if (pt.kind === 'blast') {
        const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, pt.r);
        gr.addColorStop(0, `rgba(255,248,190,${t})`);
        gr.addColorStop(0.55, `rgba(245,120,25,${t * 0.85})`);
        gr.addColorStop(1, 'rgba(90,25,10,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(sx, sy, pt.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = pt.kind === 'smoke' ? `rgba(70,70,70,${t * 0.65})` : `rgba(255,${Math.round(110 + 130 * t)},30,${t})`;
        ctx.beginPath();
        ctx.arc(sx, sy, pt.r * (pt.kind === 'smoke' ? 1.3 - t * 0.4 : t), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Offscreen yellow TARGET pointer arrow
    if (nearestTarget) {
      const tsx = screenX(nearestTarget.x);
      if (tsx < 16 || tsx > W - 16) {
        const right = tsx > W / 2;
        const ax = right ? W - 24 : 24;
        const ay = clamp(nearestTarget.y - state.camY, 72, H - 48);
        ctx.fillStyle = '#ffd538';
        ctx.strokeStyle = '#181412';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        if (right) { ctx.moveTo(ax + 12, ay); ctx.lineTo(ax - 8, ay - 9); ctx.lineTo(ax - 8, ay + 9); }
        else { ctx.moveTo(ax - 12, ay); ctx.lineTo(ax + 8, ay - 9); ctx.lineTo(ax + 8, ay + 9); }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Green '+' mouse crosshair (Ruffle Bomber 2 style)
    if (isB2 || mouse.enabled) {
      const mx = clamp(mouse.x, 8, W - 8);
      const my = clamp(mouse.y, 52, H - 8);
      ctx.strokeStyle = '#4bff4b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(mx - 6, my); ctx.lineTo(mx + 6, my);
      ctx.moveTo(mx, my - 6); ctx.lineTo(mx, my + 6);
      ctx.stroke();
    }

    // ===== AUTHENTIC TOP HUD BAR (Ruffle final_step_114.png layout) =====
    // Left steel panel: LIFE 10-segment bar + GUN heat
    const lg = ctx.createLinearGradient(0, 4, 0, 42);
    lg.addColorStop(0, 'rgba(135,168,198,0.92)');
    lg.addColorStop(0.5, 'rgba(84,116,150,0.92)');
    lg.addColorStop(1, 'rgba(110,142,174,0.92)');
    ctx.fillStyle = lg;
    ctx.strokeStyle = '#2c3d4e';
    ctx.lineWidth = 1.5;
    ctx.fillRect(6, 4, 224, 38);
    ctx.strokeRect(6, 4, 224, 38);

    const hpPct = clamp(p.hp / p.maxHp, 0, 1);
    const segs = Math.round(hpPct * 10);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('LIFE', 12, 19);
    ctx.strokeStyle = '#e7f2ff';
    ctx.strokeRect(42, 10, 74, 12);
    for (let s = 0; s < 10; s++) {
      ctx.fillStyle = s < segs ? (hpPct < 0.35 && state.tick % 10 < 5 ? '#ff5442' : '#ffffff') : 'rgba(20,32,48,0.45)';
      ctx.fillRect(44 + s * 7, 12, 5.5, 8);
    }

    const heatPct = clamp(p.heat / p.stats.maxHeat, 0, 1);
    ctx.fillStyle = p.overheated ? '#ffdf6b' : '#ffffff';
    ctx.fillText(p.overheated ? 'JAM!' : 'GUN', 12, 36);
    ctx.strokeStyle = '#e7f2ff';
    ctx.beginPath(); ctx.moveTo(42, 32); ctx.lineTo(222, 32); ctx.stroke();
    ctx.fillStyle = p.overheated ? '#ff4d3b' : '#ffe680';
    ctx.fillRect(42 + Math.round(176 * heatPct), 26, 4, 12);

    // Center olive ordnance rack (3-4 square weapon bays with red active LED)
    ctx.fillStyle = 'rgba(72,74,48,0.92)';
    ctx.strokeStyle = '#333621';
    ctx.fillRect(236, 4, 200, 38);
    ctx.strokeRect(236, 4, 200, 38);
    const rackSlots = isB2
      ? [
          { lbl: 'B1', val: p.stats.bombIds[0] ? p.bombAmmo[0] : '--', active: state.activeBombSlot === 0 },
          { lbl: 'B2', val: p.stats.bombIds[1] ? p.bombAmmo[1] : '--', active: state.activeBombSlot === 1 },
          { lbl: 'RK', val: p.rocketAmmo.reduce((a, b) => a + b, 0), active: false },
          { lbl: 'FL', val: p.flares, active: false },
        ]
      : [
          { lbl: 'B1', val: p.stats.bombIds[0] ? p.bombAmmo[0] : '--', active: state.activeBombSlot === 0 },
          { lbl: 'B2', val: p.stats.bombIds[1] ? p.bombAmmo[1] : '--', active: state.activeBombSlot === 1 },
          { lbl: 'B3', val: p.stats.bombIds[2] ? p.bombAmmo[2] : '--', active: state.activeBombSlot === 2 },
        ];
    const sw = isB2 ? 44 : 58;
    const gap = isB2 ? 5 : 8;
    rackSlots.forEach((sl, i) => {
      const x = 242 + i * (sw + gap);
      ctx.fillStyle = sl.active ? '#2f3220' : '#1b1d14';
      ctx.strokeStyle = sl.active ? '#e6c34d' : '#8a8d68';
      ctx.fillRect(x, 8, sw, 30);
      ctx.strokeRect(x, 8, sw, 30);
      ctx.fillStyle = sl.active ? '#ff4636' : '#53201b';
      ctx.beginPath(); ctx.arc(x + sw - 7, 29, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d9d6ba';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(sl.lbl, x + 4, 18);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px monospace';
      ctx.fillText(String(sl.val), x + 4, 33);
    });

    // Right steel panel: Power throttle ruler + numeric Speed
    ctx.fillStyle = lg;
    ctx.strokeStyle = '#2c3d4e';
    ctx.fillRect(442, 4, 192, 38);
    ctx.strokeRect(442, 4, 192, 38);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('Power', 450, 17);
    ctx.strokeStyle = '#eef5ff';
    ctx.beginPath(); ctx.moveTo(450, 29); ctx.lineTo(548, 29); ctx.stroke();
    for (let tx = 450; tx <= 548; tx += 10) {
      ctx.beginPath(); ctx.moveTo(tx, 29); ctx.lineTo(tx, 34); ctx.stroke();
    }
    const pwrPct = clamp((p.speed - p.stats.minSpeed) / Math.max(0.1, p.stats.maxSpeed - p.stats.minSpeed), 0, 1);
    ctx.fillStyle = '#ffec8b';
    ctx.fillRect(450 + Math.round(94 * pwrPct), 23, 4, 11);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(String(Math.round(p.speed * 85)), 590, 22);
    ctx.font = 'bold 10px monospace';
    ctx.fillText('Speed', 590, 36);
    ctx.textAlign = 'left';

    // Compact top-right mission info badge below HUD
    ctx.fillStyle = 'rgba(18,24,20,0.78)';
    ctx.fillRect(W - 148, 48, 142, 20);
    ctx.strokeStyle = '#5f6c5c';
    ctx.strokeRect(W - 148, 48, 142, 20);
    ctx.fillStyle = '#ffe082';
    ctx.font = 'bold 10px monospace';
    if (state.missionTimer > 0) {
      const sec = Math.ceil(state.missionTimer / 48);
      ctx.fillStyle = sec < 30 ? '#ff5544' : '#90ee9c';
      ctx.fillText(`LAUNCH ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} · $${state.moneyEarned}`, W - 142, 61);
    } else {
      ctx.fillText(`#${state.level.label} · $${state.moneyEarned} [P]`, W - 142, 61);
    }

    // Radio banner (below left HUD panel)
    if (state.radioTimer > 0 && state.radioMsg) {
      const rw = Math.min(440, state.radioMsg.length * 10 + 36);
      ctx.fillStyle = 'rgba(18,24,20,0.82)';
      ctx.strokeStyle = '#d8a63c';
      ctx.lineWidth = 1.5;
      ctx.fillRect(8, 48, rw, 24);
      ctx.strokeRect(8, 48, rw, 24);
      ctx.fillStyle = '#f5ecd2';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText(`📻 ${state.radioMsg}`, 16, 64);
    }

    // Missile lock warning
    if (state.missileAlert > 0 && state.tick % 10 < 6) {
      ctx.fillStyle = 'rgba(210,36,28,0.88)';
      ctx.fillRect(W / 2 - 80, 76, 160, 22);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ MISSILE! [Z/F] FLARE', W / 2, 91);
      ctx.textAlign = 'left';
    }

    // Authentic left-edge circular remaining enemy counters
    const cntBuild = state.entities.filter((e) => !e.dead && !e.ally && e.cat === 'building').length;
    const cntAir = state.entities.filter((e) => !e.dead && !e.ally && e.cat === 'air').length;
    const cntHeavy = state.entities.filter((e) => !e.dead && !e.ally && e.cat === 'heavy').length;
    const cntShip = state.entities.filter((e) => !e.dead && !e.ally && e.cat === 'ship').length;
    const badgeRows = [
      { col: '#8d532b', icon: '⌂', val: cntBuild },
      { col: '#2567b5', icon: '✈', val: cntAir },
    ];
    if (state.level.env !== 'Air') badgeRows.push({ col: '#31823c', icon: '▰', val: cntHeavy });
    if (state.level.env === 'Water') badgeRows.push({ col: '#1f4e70', icon: '⚓', val: cntShip });
    badgeRows.forEach((br, idx) => {
      const cy = 266 + idx * 28;
      ctx.fillStyle = br.col;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(22, cy, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(br.icon, 22, cy + 4);
      ctx.textAlign = 'left';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(18,22,20,0.9)';
      ctx.strokeText(String(br.val), 36, cy + 4);
      ctx.fillText(String(br.val), 36, cy + 4);
    });

    // Compact semi-transparent bottom-right radar strip
    const rx = W - 156;
    const rw = 148;
    const rh = 20;
    const ry = H - 26;
    ctx.fillStyle = 'rgba(14,23,17,0.72)';
    ctx.strokeStyle = 'rgba(92,155,102,0.85)';
    ctx.lineWidth = 1.2;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
    for (const e of state.entities) {
      if (e.dead || e.cat === 'prop') continue;
      const mx = rx + (e.x / state.worldW) * rw;
      const my = ry + clamp((e.y + 80) / 580, 0.12, 0.88) * rh;
      ctx.fillStyle = e.ally ? '#5ec2ff' : (e.target ? '#ffd538' : (e.air ? '#ff7b4a' : '#d96b38'));
      ctx.fillRect(mx - 1.5, my - 1.5, e.target ? 3.5 : 2.5, e.target ? 3.5 : 2.5);
    }
    const pmx = rx + (p.x / state.worldW) * rw;
    const pmy = ry + clamp((p.y + 80) / 580, 0.12, 0.88) * rh;
    ctx.fillStyle = '#7ef28f';
    ctx.fillRect(pmx - 2, pmy - 2, 4, 4);
  }

  function openTitle() {
    sound.stopAllLoops();
    state.screen = 'title';
    const pl = data.aircraft.find((a) => a.id === save.planeId) || data.aircraft[0];
    showTitle(overlay, isB2, assets.ui, {
      money: save.money,
      score: save.score,
      cleared: (save.cleared || []).length,
      totalLevels: data.levels.length,
      earned: (save.medals || []).length,
      totalMedals: data.medals.length,
      planeName: pl.name,
      lives: save.lives,
      maxLives: save.maxLives,
    }, {
      onMap: openMap,
      onHangar: openHangar,
      onMedals: () => showMedals(overlay, data, save, assets.ui, openTitle),
      onSkirmish: () => startMission(isB2 ? 28 : 20),
    });
  }

  function openMap() {
    sound.stopAllLoops();
    state.screen = 'map';
    showMap(overlay, data, save, unlockAll, assets.ui, selectedLevelId,
      (lid) => { selectedLevelId = lid; openMap(); },
      startMission, openHangar, openTitle);
  }

  function openHangar() {
    sound.stopAllLoops();
    state.screen = 'hangar';
    showHangar(overlay, data, save, unlockAll, assets.ui, assets.atlas, activeSlotKey, calcWeight, {
      onSlot: (sk) => { activeSlotKey = sk; openHangar(); },
      onBuy: (sk, id) => {
        const it = data.items[id];
        if (!it || save.money < it.cost) return;
        save.money -= it.cost;
        if (!save.ownedItems.includes(id)) save.ownedItems.push(id);
        save.slots[sk] = id;
        sound.play('b1_1_buttons', 0.35);
        persistSave();
        openHangar();
      },
      onEquip: (sk, id) => {
        save.slots[sk] = id;
        sound.play('b1_0_buttons', 0.3);
        persistSave();
        openHangar();
      },
      onCyclePlane: (dir) => {
        const n = data.aircraft.length;
        const nextId = ((save.planeId - 1 + dir + n) % n) + 1;
        save.planeId = nextId;
        if (!unlockAll && !save.ownedPlanes.includes(nextId)) save.planeId = nextId;
        persistSave();
        openHangar();
      },
      onBuyPlane: (pid) => {
        const pl = data.aircraft.find((a) => a.id === pid);
        if (!pl || save.money < pl.cost) return;
        save.money -= pl.cost;
        if (!save.ownedPlanes.includes(pid)) save.ownedPlanes.push(pid);
        save.planeId = pid;
        sound.play('b1_2_buttons', 0.35);
        persistSave();
        openHangar();
      },
      onMap: openMap,
      onBack: openTitle,
    });
  }

  // Controls
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (state.screen === 'play') {
      if (e.code === 'Digit1') state.activeBombSlot = 0;
      if (e.code === 'Digit2' && state.player.stats.bombIds.length > 1) state.activeBombSlot = 1;
      if (e.code === 'Digit3' && state.player.stats.bombIds.length > 2) state.activeBombSlot = 2;
      if (e.code === 'KeyG') { mouse.enabled = !mouse.enabled; showRadio(mouse.enabled ? '鼠标跟随飞行：开' : '键盘飞行模式：开', 2); }
      if (e.code === 'KeyM' || e.code === 'KeyP' || e.code === 'Escape') {
        state.paused = !state.paused;
        if (state.paused) showPause(overlay, () => { state.paused = false; overlay.innerHTML = ''; }, () => startMission(state.level.id), openMap);
        else overlay.innerHTML = '';
      }
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width) * W;
    mouse.y = ((e.clientY - r.top) / r.height) * H;
  });
  canvas.addEventListener('mousedown', () => {
    mouse.down = true;
    if (state.screen === 'play' && !state.paused) {
      if (mouse.enabled) dropBomb();
      else if (isB2) fireRocket();
    }
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });

  // Topbar Unlock Toggle (isolated sandbox save!)
  unlockBtn.onclick = () => {
    unlockAll = !unlockAll;
    unlockBtn.classList.toggle('unlocked', unlockAll);
    unlockBtn.textContent = unlockAll ? '🔓 全解锁' : '🔒 经典进度';
    if (unlockAll) {
      realSaveBackup = JSON.parse(JSON.stringify(save));
      save.money = Math.max(save.money, 250000);
      save.ownedPlanes = data.aircraft.map((a) => a.id);
    } else if (realSaveBackup) {
      save = realSaveBackup;
      realSaveBackup = null;
    }
    if (state.screen === 'title') openTitle();
    else if (state.screen === 'map') openMap();
    else if (state.screen === 'hangar') openHangar();
  };

  audioBtn.onclick = () => {
    sound.setMuted(!sound.muted);
    audioBtn.textContent = sound.muted ? '🔇 音效关' : '🔊 音效开';
  };

  // Fixed 48Hz loop
  let acc = 0;
  let last = performance.now();
  const STEP_MS = 1000 / 48;
  function loop(now) {
    acc += Math.min(80, now - last);
    last = now;
    while (acc >= STEP_MS) {
      step();
      acc -= STEP_MS;
    }
    render();
    requestAnimationFrame(loop);
  }

  openTitle();
  requestAnimationFrame(loop);

  return {
    getState: () => ({ screen: state.screen, level: state.level.id, kills: state.killsThisRun, money: save.money, unlockAll }),
    openMap,
    openHangar,
    startMission,
  };
}

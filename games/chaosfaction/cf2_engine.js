// Chaos Faction 2 (疯狂小人战斗2.swf) — 800x600 @ 38Hz native HTML5 engine
// 15 Campaign Arenas, 6P Deathmatch (Most Kills/Lives/Timed/Plunger), Survival,
// 45 Weapons, 42 Characters, 20 Achievements, Custom Level Editor, exact Ruffle HUD.

import { loadCustomSlots, openCf2Editor } from './cf2_editor.js';
import {
  showCf2Achievements, showCf2Campaign, showCf2CharEditor, showCf2Deathmatch,
  showCf2End, showCf2Loading, showCf2Main, showCf2ModeSelect, showCf2Pause, showCf2Settings,
} from './cf2_menus.js';
import { fireCf2Weapon } from './cf2_weapons.js';

const TEAM_COLORS = { 1: '#4ade80', 2: '#f87171', 3: '#fbbf24' };

class SoundBank {
  constructor(base) {
    this.base = base; this.ctx = null; this.buffers = {};
    this.muted = localStorage.getItem('arcade_muted') === '1';
    this.bgm = null; this.bgmKey = null; this.bgmGain = null;
  }
  ensure() {
    if (!this.ctx && typeof AudioContext !== 'undefined') {
      this.ctx = new AudioContext();
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.muted ? 0 : 0.34;
      this.bgmGain.connect(this.ctx.destination);
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  async loadAll(map, onProg) {
    this.ensure();
    const entries = Object.entries(map);
    let done = 0;
    await Promise.all(entries.map(async ([k, fn]) => {
      try {
        const r = await fetch(`${this.base}/${fn}`);
        if (r.ok && this.ctx) this.buffers[k] = await this.ctx.decodeAudioData((await r.arrayBuffer()).slice(0)).catch(() => null);
      } catch { /* ignore */ } finally { done++; if (onProg) onProg(done, entries.length); }
    }));
  }
  play(k, vol = 0.65) {
    if (this.muted || !this.ctx || !this.buffers[k]) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    try {
      const s = this.ctx.createBufferSource(); s.buffer = this.buffers[k];
      const g = this.ctx.createGain(); g.gain.value = vol;
      s.connect(g); g.connect(this.ctx.destination); s.start(0);
    } catch { /* ignore */ }
  }
  playMusic(k) {
    if (this.bgmKey === k && this.bgm) return;
    this.stopMusic(); this.bgmKey = k;
    if (!this.ctx || !this.buffers[k] || !this.bgmGain) return;
    try {
      const s = this.ctx.createBufferSource(); s.buffer = this.buffers[k]; s.loop = true;
      s.connect(this.bgmGain); s.start(0); this.bgm = s;
    } catch { /* ignore */ }
  }
  stopMusic() {
    if (this.bgm) { try { this.bgm.stop(); } catch { /* ignore */ } this.bgm = null; }
    this.bgmKey = null;
  }
  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('arcade_muted', this.muted ? '1' : '0');
    if (this.bgmGain) this.bgmGain.gain.value = this.muted ? 0 : 0.34;
    return this.muted;
  }
}

function loadImg(u) {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = u; });
}

export async function launchChaosFaction2({ canvas, overlay }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio/cf2');

  showCf2Loading(overlay, 5, 'Loading Chaos Faction 2 data...');
  const [data, sndMap] = await Promise.all([
    fetch('data/cf2_data.json').then((r) => r.json()),
    fetch('data/cf2_sounds.json').then((r) => r.json()),
  ]);

  const assets = { arenas: {} };
  const imgTotal = 2 + data.arenas.length;
  const sndTotal = Object.keys(sndMap).length;
  let loadedI = 0, loadedS = 0;
  const prog = (m) => showCf2Loading(overlay, 8 + 90 * ((loadedI + loadedS) / (imgTotal + sndTotal)), m);
  const imgTasks = [
    loadImg(data.weaponsAtlas.img).then((i) => { assets.weapons = i; loadedI++; prog('Loaded 45 weapons atlas'); }),
    loadImg(data.charsAtlas.img).then((i) => { assets.chars = i; loadedI++; prog('Loaded 42 fighters atlas'); }),
  ];
  for (const ar of data.arenas) {
    imgTasks.push(loadImg(ar.img).then((i) => { assets.arenas[ar.id] = i; loadedI++; prog(`Loaded ${ar.name}`); }));
  }
  await Promise.all([...imgTasks, sound.loadAll(sndMap, (d) => { loadedS = d; prog(`Decoded audio ${d}/${sndTotal}`); })]);

  const customSlots = loadCustomSlots();
  let unlockAll = localStorage.getItem('cf2_unlock_all') === '1';
  const save = {
    completed: JSON.parse(localStorage.getItem('cf2_completed') || '{}'),
    survivalBest: parseInt(localStorage.getItem('cf2_survival_best') || '0', 10),
    achievements: JSON.parse(localStorage.getItem('cf2_ach') || '{}'),
    enabledWeapons: Object.fromEntries(data.weapons.map((w) => [w.id, true])),
  };
  const dmCfg = {
    arenaId: '1', rule: 'lives', teamMode: false, mirror: false, rageMode: false, infAmmo: false, crates: true,
    players: [
      { enabled: true, charId: 15, isAI: false, aiLv: 0, team: 1 },
      { enabled: true, charId: 16, isAI: true, aiLv: 2, team: 2 },
      { enabled: true, charId: 14, isAI: true, aiLv: 2, team: 3 },
      { enabled: true, charId: 15, isAI: true, aiLv: 1, team: 2 },
      { enabled: false, charId: 17, isAI: true, aiLv: 2, team: 1 },
      { enabled: false, charId: 18, isAI: true, aiLv: 3, team: 3 },
    ],
  };

  function persist() {
    localStorage.setItem('cf2_completed', JSON.stringify(save.completed));
    localStorage.setItem('cf2_survival_best', String(save.survivalBest));
    localStorage.setItem('cf2_ach', JSON.stringify(save.achievements));
  }

  let toastTimer = null;
  function toast(msg) {
    const old = overlay.querySelector('.cf2-toast'); if (old) old.remove();
    const el = document.createElement('div'); el.className = 'cf2-toast'; el.textContent = msg;
    overlay.appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 2600);
  }
  function unlockAch(id) {
    if (save.achievements[id]) return;
    const def = data.achievements.find((a) => a.id === id);
    if (!def) return;
    save.achievements[id] = true; persist();
    toast(`🏆 成就解锁: ${def.title} (+${def.pts})`);
  }

  const keys = new Set();
  const state = {
    screen: 'menu', mode: 'deathmatch', paused: false,
    arena: data.arenas[0], campDef: null,
    mirror: false, teamMode: false, rule: 'lives',
    players: [], crates: [], projs: [], deploys: [], particles: [],
    plunger: null, plungerHolder: null,
    timer: 0, crateCd: 150, survivalScore: 0, survivalKills: 0,
    tick: 0, shake: 0, editorCleanup: null,
  };

  function spawnPlayer({ slot, charId, name, isAI, aiLv, team, lives, x, y, weapon = 0 }) {
    const ch = data.chars[(charId - 1) % data.chars.length] || data.chars[0];
    return {
      slot, charId: ch.id, name: name || ch.name, sprite: ch.sprite,
      isAI, aiLv, team, color: TEAM_COLORS[team] || '#4ade80',
      x, y, vx: 0, vy: 0, facing: x < 400 ? 1 : -1,
      hp: 100, lives, kos: 0, deaths: 0,
      weapon, ammo: weapon ? 12 : 0, fireCd: 0,
      onGround: false, jumps: 0, dropTimer: 0,
      ducking: false, shield: 100, rolling: 0, stomping: false,
      atkTimer: 0, hitStun: 0, freeze: 0, burn: 0,
      invuln: 48, respawn: 0, dead: false,
      tauntTimer: 0, plungerTime: 0,
    };
  }

  function startArena({ mode, arena, campDef = null }) {
    if (state.editorCleanup) { state.editorCleanup(); state.editorCleanup = null; }
    state.screen = 'play'; state.mode = mode; state.paused = false;
    state.arena = arena; state.campDef = campDef;
    state.mirror = mode === 'deathmatch' && dmCfg.mirror;
    state.teamMode = mode === 'campaign' ? true : (mode === 'deathmatch' && dmCfg.teamMode);
    state.rule = mode === 'deathmatch' ? dmCfg.rule : 'lives';
    state.crates = []; state.projs = []; state.deploys = []; state.particles = [];
    state.plunger = null; state.plungerHolder = null;
    state.crateCd = 140; state.shake = 0;
    state.survivalScore = 0; state.survivalKills = 0;
    overlay.innerHTML = '';

    const sp = arena.spawns.length ? arena.spawns : [{ x: 260, y: 260 }, { x: 540, y: 260 }, { x: 360, y: 260 }, { x: 440, y: 260 }];
    state.players = [];

    if (mode === 'campaign' && campDef) {
      state.timer = (campDef.timer || 0) * 38;
      state.players.push(spawnPlayer({ slot: 0, charId: dmCfg.players[0].charId, isAI: false, aiLv: 0, team: 1, lives: campDef.playerLives || 5, x: sp[0].x, y: sp[0].y, weapon: campDef.playerWeapon || 0 }));
      if (campDef.ally) state.players.push(spawnPlayer({ slot: 1, charId: campDef.ally.id, name: campDef.ally.name, isAI: true, aiLv: 2, team: 1, lives: campDef.ally.lives, x: sp[2 % sp.length].x, y: sp[2 % sp.length].y }));
      if (campDef.rival) state.players.push(spawnPlayer({ slot: 1, charId: campDef.rival.id, name: campDef.rival.name, isAI: true, aiLv: campDef.rival.ai, team: 2, lives: campDef.rival.lives, x: sp[1 % sp.length].x, y: sp[1 % sp.length].y }));
      campDef.enemies.forEach((en, idx) => {
        const si = sp[(idx + 1) % sp.length];
        state.players.push(spawnPlayer({ slot: state.players.length, charId: en.id, name: en.name, isAI: true, aiLv: en.ai || 2, team: en.team || 2, lives: en.lives || 3, x: si.x, y: si.y, weapon: en.weapon || 0 }));
      });
    } else if (mode === 'survival') {
      state.players.push(spawnPlayer({ slot: 0, charId: dmCfg.players[0].charId, isAI: false, aiLv: 0, team: 1, lives: 5, x: sp[0].x, y: sp[0].y }));
      state.players.push(spawnPlayer({ slot: 1, charId: 1 + Math.floor(Math.random() * 42), isAI: true, aiLv: 1, team: 2, lives: 1, x: sp[1 % sp.length].x, y: sp[1 % sp.length].y }));
    } else {
      dmCfg.players.filter((p) => p.enabled).forEach((pc, idx) => {
        const si = sp[idx % sp.length];
        state.players.push(spawnPlayer({
          slot: idx, charId: pc.charId, isAI: pc.isAI, aiLv: pc.aiLv || 2,
          team: state.teamMode ? pc.team : idx + 1, lives: 5, x: si.x, y: si.y,
          weapon: dmCfg.rageMode ? 4 : 0,
        }));
      });
      if (state.rule === 'plunger') {
        state.timer = 30 * 38;
        state.plunger = { x: 400, y: 120, vy: 0 };
      } else if (state.rule === 'timed') {
        state.timer = 60 * 38;
      }
    }
    sound.playMusic(arena.musicKey || 'loop_1');
    sound.play('deathmatch', 0.65);
  }

  function showMain() {
    state.screen = 'menu';
    state.paused = false;
    if (state.editorCleanup) { state.editorCleanup(); state.editorCleanup = null; }
    sound.stopMusic();
    showCf2Main(overlay, {
      completed: Object.values(save.completed).filter(Boolean).length,
      survivalBest: save.survivalBest,
      achCount: Object.keys(save.achievements).length,
    }, {
      onStart: () => showCf2ModeSelect(overlay, {
        onCampaign: () => showCf2Campaign(overlay, data, save, unlockAll, (lv) => {
          const def = data.campaign[lv - 1];
          startArena({ mode: 'campaign', arena: data.arenas[lv - 1], campDef: def });
        }, showMain),
        onDeathmatch: () => openDM(),
        onSurvival: () => startArena({ mode: 'survival', arena: data.arenas[Math.floor(Math.random() * 14)] }),
        onBack: showMain,
      }),
      onEditor: () => {
        state.screen = 'editor';
        state.editorCleanup = openCf2Editor({
          canvas, overlay, data, arenaImgs: assets.arenas, slots: customSlots,
          onTestLevel: (lvl) => {
            unlockAch(18);
            const ar = { id: 'custom', name: lvl.name, shortName: 'Custom', img: data.arenas[lvl.bg - 1].img, overEdge: 780, plats: lvl.plats, walls: lvl.walls, spawns: lvl.spawns, musicKey: `loop_${lvl.bg}`, _bgId: lvl.bg };
            startArena({ mode: 'deathmatch', arena: ar });
          },
          onExit: showMain, toast,
        });
      },
      onSettings: () => showCf2Settings(overlay, data, save, showMain),
      onAchievements: () => showCf2Achievements(overlay, data, save, showMain),
    });
  }

  function openDM() {
    showCf2Deathmatch(overlay, data, dmCfg, customSlots, () => {
      let ar = data.arenas[0];
      if (String(dmCfg.arenaId).startsWith('custom:')) {
        const idx = parseInt(dmCfg.arenaId.split(':')[1], 10);
        const lv = customSlots[idx];
        ar = { id: 'custom', name: lv.name, shortName: 'Custom', overEdge: 780, plats: lv.plats, walls: lv.walls, spawns: lv.spawns, musicKey: `loop_${lv.bg}`, _bgId: lv.bg };
      } else {
        ar = data.arenas[(parseInt(dmCfg.arenaId, 10) || 1) - 1] || data.arenas[0];
      }
      startArena({ mode: 'deathmatch', arena: ar });
    }, () => showCf2CharEditor(overlay, data, assets.chars, dmCfg, openDM), showMain);
  }

  function burst(x, y, col, count = 8, sz = 5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 5.5;
      state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, col, sz, life: 14, maxLife: 14 });
    }
  }

  function dealDamage(victim, attacker, dmg, kx, ky, isRage = false) {
    if (victim.dead || victim.invuln > 0 || victim.respawn > 0) return;
    if (victim.ducking && victim.shield > 10 && !isRage) {
      victim.shield = Math.max(0, victim.shield - dmg * 1.6);
      burst(victim.x, victim.y - 18, '#7cd4ff', 5, 4);
      return;
    }
    victim.hp -= dmg * (dmCfg.rageMode ? 1.5 : 1);
    victim.vx = kx; victim.vy = ky;
    victim.hitStun = 9; victim.onGround = false;
    victim.lastAttacker = attacker;
    if (isRage) { state.shake = Math.max(state.shake, 7); sound.play('cheer_1', 0.55); unlockAch(5); }
    burst(victim.x, victim.y - 20, isRage ? '#ff9d26' : '#ef4444', 7, 5);
    if (victim.hp <= 0) handleKO(victim);
  }

  function handleKO(v) {
    v.hp = 0; v.deaths++;
    if (v.lastAttacker && v.lastAttacker !== v) {
      v.lastAttacker.kos++;
      if (state.mode === 'survival' && v.lastAttacker.slot === 0) {
        state.survivalKills++;
        state.survivalScore += 500;
        if (state.survivalScore > save.survivalBest) { save.survivalBest = state.survivalScore; persist(); }
        if (state.survivalScore >= 10000) unlockAch(19);
      }
    }
    if (state.plungerHolder === v) {
      state.plungerHolder = null;
      state.plunger = { x: v.x, y: v.y - 20, vy: -5 };
    }
    sound.play('drop_thud', 0.7);
    burst(Math.max(40, Math.min(760, v.x)), Math.max(40, Math.min(560, v.y)), '#ffeb3b', 16, 7);

    if (state.mode === 'deathmatch' && (state.rule === 'kills' || state.rule === 'timed' || state.rule === 'plunger')) {
      v.respawn = 46;
      if (state.rule === 'kills' && v.lastAttacker && v.lastAttacker.kos >= 5) endMatch(true, `Winner: ${v.lastAttacker.name} (5 Kills!)`);
      return;
    }
    v.lives--;
    if (v.lives <= 0) {
      v.dead = true;
      if (state.mode === 'survival' && v.slot > 0) {
        const idx = state.players.indexOf(v);
        state.players[idx] = spawnPlayer({ slot: idx, charId: 1 + Math.floor(Math.random() * 42), isAI: true, aiLv: Math.min(3, 1 + Math.floor(state.survivalKills / 4)), team: 2, lives: 1, x: 200 + Math.random() * 400, y: 100 });
        return;
      }
      checkEnd();
    } else {
      v.respawn = 46;
    }
  }

  function endMatch(won, subtitle) {
    state.screen = 'end';
    if (won && state.mode === 'campaign' && state.campDef) {
      save.completed[state.campDef.level] = true;
      if (state.campDef.level === 5) unlockAch(14);
      if (state.campDef.level === 10) unlockAch(15);
      if (state.campDef.level === 15) unlockAch(16);
      persist();
    }
    showCf2End(overlay, won ? 'VICTORY!' : 'GAME OVER', subtitle, () => startArena({ mode: state.mode, arena: state.arena, campDef: state.campDef }), showMain);
  }

  function checkEnd() {
    if (state.screen !== 'play') return;
    if (state.mode === 'campaign') {
      const p1 = state.players[0];
      if (!p1 || p1.dead) { endMatch(false, 'You were defeated!'); return; }
      const enemiesAlive = state.players.some((p) => p.team === 2 && !p.dead);
      if (!enemiesAlive) endMatch(true, `Cleared Level ${state.campDef.level}: ${state.campDef.name}!`);
    } else if (state.mode === 'survival') {
      if (state.players[0].dead) endMatch(false, `Survival Score: ${state.survivalScore} (Best: ${save.survivalBest})`);
    } else {
      const alive = state.players.filter((p) => !p.dead);
      const teams = new Set(alive.map((p) => p.team));
      if (teams.size <= 1) {
        const w = alive[0];
        endMatch(w?.slot === 0, w ? `Winner: ${w.name} (${w.kos} KOs)` : 'Draw!');
      }
    }
  }

  function getPlats() {
    const src = state.arena.plats;
    return state.mirror ? src.map((p) => ({ ...p, x: 800 - (p.x + p.w) })) : src;
  }

  function stepPlayer(p) {
    if (p.respawn > 0) {
      p.respawn--;
      if (p.respawn === 0 && !p.dead) {
        const sp = state.arena.spawns[p.slot % Math.max(1, state.arena.spawns.length)] || { x: 400, y: 200 };
        p.x = state.mirror ? 800 - sp.x : sp.x; p.y = sp.y - 30;
        p.vx = 0; p.vy = 0; p.hp = 100; p.invuln = 60; p.shield = 100;
      }
      return;
    }
    if (p.dead) return;
    if (p.invuln > 0) p.invuln--;
    if (p.fireCd > 0) p.fireCd--;
    if (p.atkTimer > 0) p.atkTimer--;
    if (p.hitStun > 0) p.hitStun--;
    if (p.freeze > 0) p.freeze--;
    if (p.burn > 0) { p.burn--; if (p.burn % 15 === 0) p.hp -= 2; }
    if (p.dropTimer > 0) p.dropTimer--;
    if (p.rolling > 0) p.rolling--;
    if (p.tauntTimer > 0) p.tauntTimer--;
    if (state.plungerHolder === p) p.plungerTime++;

    let inp = { left: false, right: false, up: false, down: false, a1: false, a2: false, drop: false, taunt: false };
    if (p.hitStun <= 0 && p.freeze <= 0) {
      if (p.isAI) {
        const tgt = state.players.filter((o) => o !== p && !o.dead && o.respawn === 0 && (!state.teamMode || o.team !== p.team))
          .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        if (tgt) {
          if (p.y > 460) { inp.up = true; inp.left = p.x > 400; inp.right = p.x <= 400; }
          else {
            const dx = tgt.x - p.x, dy = tgt.y - p.y;
            if (Math.abs(dx) > 44) { inp.left = dx < 0; inp.right = dx > 0; }
            if (dy < -42 && Math.random() < 0.06 * p.aiLv) inp.up = true;
            if (Math.abs(dx) < (p.weapon ? 240 : 62) && Math.abs(dy) < 42 && Math.random() < 0.07 * p.aiLv) inp.a1 = true;
          }
        }
      } else if (p.slot === 0) {
        const twoP = dmCfg.players[1].enabled && !dmCfg.players[1].isAI && state.mode === 'deathmatch';
        if (twoP) {
          inp = { left: keys.has('KeyA'), right: keys.has('KeyD'), up: keys.has('KeyW'), down: keys.has('KeyS'), a1: keys.has('KeyJ'), a2: keys.has('KeyK'), drop: keys.has('KeyL'), taunt: keys.has('KeyT') };
        } else {
          inp = { left: keys.has('ArrowLeft'), right: keys.has('ArrowRight'), up: keys.has('ArrowUp'), down: keys.has('ArrowDown'), a1: keys.has('KeyZ'), a2: keys.has('KeyX'), drop: keys.has('KeyD'), taunt: keys.has('KeyT') };
        }
      } else {
        inp = { left: keys.has('ArrowLeft'), right: keys.has('ArrowRight'), up: keys.has('ArrowUp'), down: keys.has('ArrowDown'), a1: keys.has('Numpad1') || keys.has('KeyZ'), a2: keys.has('Numpad2') || keys.has('KeyX'), drop: keys.has('Numpad3'), taunt: false };
      }
    }

    const spdScale = p.freeze > 0 ? 0.3 : 1.0;
    p.ducking = inp.down && p.onGround && p.shield > 12 && !inp.left && !inp.right;
    if (p.ducking) p.shield = Math.max(0, p.shield - 0.6);
    else p.shield = Math.min(100, p.shield + 0.35);

    if (inp.down && p.onGround && (inp.left || inp.right) && p.rolling === 0) {
      p.rolling = 14; p.vx = (inp.right ? 1 : -1) * 9; p.dropTimer = 6;
    } else if (inp.down && !p.onGround && !p.stomping) {
      p.stomping = true; p.vy = 11.5;
    }

    if (p.hitStun <= 0 && !p.ducking && p.rolling <= 0) {
      if (inp.left) { p.vx += (-5.6 * spdScale - p.vx) * 0.32; p.facing = -1; }
      else if (inp.right) { p.vx += (5.6 * spdScale - p.vx) * 0.32; p.facing = 1; }
      else if (p.onGround) p.vx *= 0.78;
      if (inp.up && !p._pu) {
        if (p.onGround) { p.vy = -12.6; p.onGround = false; p.jumps = 1; }
        else if (p.jumps < 2) { p.vy = -11.0; p.jumps = 2; }
      }
      if (inp.drop && p.weapon) { p.weapon = 0; p.ammo = 0; sound.play('drop', 0.5); }
      if (inp.taunt) p.tauntTimer = 24;

      if ((inp.a1 || inp.a2) && p.fireCd <= 0) {
        if (p.weapon > 0 && !inp.a2) {
          const wDef = data.weapons[p.weapon - 1];
          fireCf2Weapon(state, p, wDef, {
            sound,
            spawnProj: (o) => state.projs.push(o),
            spawnDeploy: (o) => state.deploys.push(o),
            dealDamage, burst, toast,
          });
          if (!dmCfg.infAmmo) {
            p.ammo--;
            if (p.ammo <= 0) p.weapon = 0;
          }
        } else {
          // Punch / Kick / Wind-up Rage Punch
          const isKick = inp.a2;
          p.fireCd = isKick ? 14 : 10; p.atkTimer = 9;
          sound.play('punch_big', 0.65);
          for (const o of state.players) {
            if (o === p || o.dead || (state.teamMode && o.team === p.team)) continue;
            const dx = o.x - p.x;
            if (Math.abs(o.y - p.y) < 38 && ((p.facing > 0 && dx > -8 && dx < 54) || (p.facing < 0 && dx < 8 && dx > -54))) {
              const rage = dmCfg.rageMode || (isKick && p.slot === 0);
              dealDamage(o, p, isKick ? 14 : 9, p.facing * (isKick ? 8.5 : 5.8), isKick ? -7.5 : -4.2, dmCfg.rageMode);
            }
          }
        }
      }
    }
    p._pu = inp.up;

    const prevY = p.y;
    const grav = state.campDef?.lowGrav ? 0.36 : 0.64;
    p.vy += grav; p.x += p.vx; p.y += p.vy; p.onGround = false;

    const plats = getPlats();
    for (const pl of plats) {
      if (p.dropTimer > 0) continue;
      if (p.vy >= 0 && p.x + 14 > pl.x && p.x - 14 < pl.x + pl.w && prevY <= pl.y + 10 && p.y >= pl.y) {
        p.y = pl.y; p.vy = 0; p.onGround = true; p.jumps = 0;
        if (p.stomping) { p.stomping = false; sound.play('drop_thud', 0.55); burst(p.x, p.y, '#ffdf7e', 6, 4); }
      }
    }
    // Side walls
    for (const wl of state.arena.walls) {
      const wx = state.mirror ? 800 - (wl.x + wl.w) : wl.x;
      if (p.y > wl.y && p.y - 36 < wl.y + wl.h && p.x + 14 > wx && p.x - 14 < wx + wl.w) {
        if (p.vx > 0) p.x = wx - 14; else p.x = wx + wl.w + 14;
        p.vx = 0;
      }
    }

    // Over-edge ring-out
    if (p.y > state.arena.overEdge || p.x < -140 || p.x > 940 || p.y < -260) handleKO(p);
  }

  function stepWorld() {
    state.tick++;
    if (state.screen !== 'play' || state.paused) return;
    if (state.shake > 0) state.shake *= 0.85;

    // Timer checks
    if (state.timer > 0) {
      state.timer--;
      if (state.timer === 0) {
        if (state.mode === 'campaign' && state.campDef?.survive) endMatch(true, 'Survived the Magma Cave!');
        else if (state.rule === 'plunger') {
          const top = [...state.players].sort((a, b) => b.plungerTime - a.plungerTime)[0];
          endMatch(top.slot === 0, `Plunger Champ: ${top.name}!`);
        } else {
          const top = [...state.players].sort((a, b) => b.kos - a.kos)[0];
          endMatch(top.slot === 0, `Time Up! Leader: ${top.name} (${top.kos} KOs)`);
        }
        return;
      }
    }

    // Weapon Crate drops
    if ((state.mode !== 'deathmatch' || dmCfg.crates) && state.crates.length < 3) {
      state.crateCd--;
      if (state.crateCd <= 0) {
        state.crateCd = 240;
        const pool = data.weapons.filter((w) => save.enabledWeapons[w.id] !== false);
        const w = pool[Math.floor(Math.random() * Math.max(1, pool.length))] || data.weapons[0];
        state.crates.push({ x: 180 + Math.random() * 440, y: 20, vy: 1.5, wId: w.id, life: 700 });
        sound.play('crate_appear', 0.48);
      }
    }

    for (const p of state.players) stepPlayer(p);

    // Crates
    for (let i = state.crates.length - 1; i >= 0; i--) {
      const c = state.crates[i];
      const py = c.y; c.vy = Math.min(7, c.vy + 0.35); c.y += c.vy;
      for (const pl of getPlats()) {
        if (c.vy >= 0 && c.x > pl.x && c.x < pl.x + pl.w && py <= pl.y + 8 && c.y >= pl.y) { c.y = pl.y; c.vy = 0; }
      }
      c.life--;
      let picked = false;
      for (const p of state.players) {
        if (p.dead || p.respawn > 0) continue;
        if (Math.abs(p.x - c.x) < 28 && Math.abs(p.y - c.y) < 34) {
          p.weapon = c.wId; p.ammo = dmCfg.infAmmo ? 999 : (data.weapons[c.wId - 1].ammo || 8);
          picked = true; sound.play('crate_impact', 0.65);
          if (p.slot === 0) toast(`PICKED UP: ${data.weapons[c.wId - 1].name}`);
          break;
        }
      }
      if (picked || c.life <= 0) state.crates.splice(i, 1);
    }

    // Plunger pickup
    if (state.plunger && !state.plungerHolder) {
      state.plunger.vy = Math.min(6, state.plunger.vy + 0.35);
      const py = state.plunger.y; state.plunger.y += state.plunger.vy;
      for (const pl of getPlats()) {
        if (state.plunger.vy >= 0 && state.plunger.x > pl.x && state.plunger.x < pl.x + pl.w && py <= pl.y + 8 && state.plunger.y >= pl.y) {
          state.plunger.y = pl.y; state.plunger.vy = 0;
        }
      }
      for (const p of state.players) {
        if (!p.dead && Math.hypot(p.x - state.plunger.x, p.y - state.plunger.y) < 30) {
          state.plungerHolder = p; toast(`${p.name} 抢到马桶塞！`);
          break;
        }
      }
    }

    // Deploys
    for (let i = state.deploys.length - 1; i >= 0; i--) {
      const d = state.deploys[i]; d.life--;
      let remove = d.life <= 0;
      for (const p of state.players) {
        if (p.dead || p.respawn > 0) continue;
        if (Math.hypot(p.x - d.x, p.y - d.y) < 28) {
          if (d.kind === 'trampoline') { p.vy = -16.5; sound.play('drop_basic', 0.6); }
          else if (p !== d.owner) {
            dealDamage(p, d.owner, d.dmg, (p.x >= d.x ? 1 : -1) * 9, -10, d.kind !== 'mousetrap');
            burst(d.x, d.y, '#ff7043', 14, 7);
            remove = true; break;
          }
        }
      }
      if (remove) state.deploys.splice(i, 1);
    }

    // Projectiles
    for (let i = state.projs.length - 1; i >= 0; i--) {
      const pr = state.projs[i];
      if (pr.homing) {
        const tgt = state.players.find((o) => o !== pr.owner && !o.dead);
        if (tgt) { const a = Math.atan2(tgt.y - 20 - pr.y, tgt.x - pr.x); pr.vx += Math.cos(a) * 0.6; pr.vy += Math.sin(a) * 0.6; }
      }
      pr.x += pr.vx; pr.vy += pr.grav || 0; pr.y += pr.vy; pr.life--;
      let hit = false;
      for (const p of state.players) {
        if (p === pr.owner || p.dead || p.respawn > 0 || (state.teamMode && p.team === pr.owner.team)) continue;
        if (Math.abs(p.x - pr.x) < 22 && Math.abs(p.y - 20 - pr.y) < 26) {
          dealDamage(p, pr.owner, pr.dmg, Math.sign(pr.vx || 1) * 7.5, -5, Boolean(pr.explosive));
          if (pr.freeze) p.freeze = pr.freeze;
          if (pr.burn) p.burn = pr.burn;
          if (pr.explosive) burst(pr.x, pr.y, '#ff7722', 16, 8);
          hit = true; break;
        }
      }
      if (hit || pr.life <= 0) state.projs.splice(i, 1);
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i]; pt.x += pt.vx; pt.y += pt.vy; pt.life--;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  function draw() {
    if (state.screen === 'editor') return;
    ctx.save();
    if (state.shake > 0.5) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    ctx.clearRect(0, 0, 800, 600);

    const bgId = state.arena._bgId || state.arena.id;
    const bg = assets.arenas[bgId];
    if (bg) {
      if (state.mirror) { ctx.save(); ctx.translate(800, 0); ctx.scale(-1, 1); ctx.drawImage(bg, 0, 0, 800, 600); ctx.restore(); }
      else ctx.drawImage(bg, 0, 0, 800, 600);
    } else {
      ctx.fillStyle = '#1b2029'; ctx.fillRect(0, 0, 800, 600);
    }

    if (state.screen === 'menu') { ctx.restore(); return; }

    // Custom editor platforms render cleanly on top
    if (state.arena.id === 'custom') {
      for (const pl of getPlats()) {
        ctx.fillStyle = '#5c667a'; ctx.strokeStyle = '#ffcb3b'; ctx.lineWidth = 2;
        ctx.fillRect(pl.x, pl.y, pl.w, pl.h); ctx.strokeRect(pl.x, pl.y, pl.w, pl.h);
      }
      for (const wl of state.arena.walls) {
        const wx = state.mirror ? 800 - (wl.x + wl.w) : wl.x;
        ctx.fillStyle = '#3d4452'; ctx.fillRect(wx, wl.y, wl.w, wl.h);
      }
    }

    // Crates
    for (const c of state.crates) {
      const fm = data.weaponsAtlas.frames['crate'];
      if (fm && assets.weapons) ctx.drawImage(assets.weapons, fm.x, fm.y, fm.w, fm.h, c.x - 18, c.y - 36, 36, 36);
      else { ctx.fillStyle = '#c88c42'; ctx.fillRect(c.x - 15, c.y - 30, 30, 30); }
    }
    // Plunger
    if (state.plunger && !state.plungerHolder) {
      const fm = data.weaponsAtlas.frames['plunger'];
      if (fm && assets.weapons) ctx.drawImage(assets.weapons, fm.x, fm.y, fm.w, fm.h, state.plunger.x - 14, state.plunger.y - 32, 28, 32);
    }
    // Deploys
    for (const d of state.deploys) {
      ctx.fillStyle = d.kind === 'trampoline' ? '#22c55e' : d.kind === 'mine' ? '#ef4444' : '#f59e0b';
      ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
      ctx.fillRect(d.x - 14, d.y - 10, 28, 10); ctx.strokeRect(d.x - 14, d.y - 10, 28, 10);
    }

    // Players
    for (const p of state.players) {
      if (p.dead || p.respawn > 0) continue;
      ctx.save(); ctx.translate(p.x, p.y);
      if (p.invuln > 0 && Math.floor(p.invuln / 4) % 2 === 0) ctx.globalAlpha = 0.55;
      if (p.freeze > 0) ctx.filter = 'hue-rotate(180deg) brightness(1.4)';
      const fm = data.charsAtlas.frames[p.sprite];
      if (fm && assets.chars) {
        ctx.save();
        if (p.facing < 0) ctx.scale(-1, 1);
        const h = p.ducking ? 34 : 44;
        const sc = h / Math.max(1, fm.h);
        ctx.drawImage(assets.chars, fm.x, fm.y, fm.w, fm.h, -fm.w * sc / 2, -h, fm.w * sc, h);
        ctx.restore();
      }
      if (p.weapon > 0) {
        const wf = data.weaponsAtlas.frames[`w_${p.weapon}`];
        if (wf && assets.weapons) {
          ctx.save();
          if (p.facing < 0) ctx.scale(-1, 1);
          ctx.drawImage(assets.weapons, wf.x, wf.y, wf.w, wf.h, 2, -26, 26, 20);
          ctx.restore();
        }
      }
      if (state.plungerHolder === p) {
        ctx.fillStyle = '#e53935'; ctx.fillRect(-5, -62, 10, 12);
      }
      if (p.ducking) {
        ctx.strokeStyle = '#7cd4ff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, -18, 22, 0, Math.PI * 2); ctx.stroke();
      }
      if (p.slot === 0 && !p.isAI) {
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
        ctx.font = 'bold 12px Chakra Petch, sans-serif'; ctx.textAlign = 'center';
        ctx.strokeText('P1', 0, -56); ctx.fillText('P1', 0, -56);
        ctx.beginPath(); ctx.moveTo(-6, -52); ctx.lineTo(6, -52); ctx.lineTo(0, -45); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }

    // Projectiles
    for (const pr of state.projs) {
      ctx.fillStyle = pr.kind === 'freeze' ? '#7cd4ff' : pr.kind === 'flame' ? '#ff6f00' : pr.kind === 'laser' ? '#ff1744' : '#ffeb3b';
      ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.explosive ? 7 : 4.5, 0, Math.PI * 2); ctx.fill();
    }
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.col;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.sz, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Exact Ruffle-verified bottom HUD: circular portrait, slanted green HP bar, 5 green pips, bold white kill count!
    const n = state.players.length;
    const cardW = n > 4 ? 124 : 156;
    const startX = 400 - ((n - 1) * cardW) / 2;
    state.players.forEach((p, idx) => {
      const cx = startX + idx * cardW;
      const cy = 548;
      ctx.save();
      // Portrait circle
      ctx.fillStyle = '#181c22'; ctx.strokeStyle = '#0c0e12'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx - 38, cy, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const fm = data.charsAtlas.frames[p.sprite];
      if (fm && assets.chars) {
        ctx.save(); ctx.beginPath(); ctx.arc(cx - 38, cy, 21, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(assets.chars, fm.x, fm.y, fm.w, fm.h, cx - 58, cy - 22, 40, 42);
        ctx.restore();
      }
      // Slanted bright-green HP bar
      const pct = Math.max(0, Math.min(1, p.hp / 100));
      ctx.fillStyle = '#11161b'; ctx.fillRect(cx - 12, cy - 20, 74, 14);
      ctx.fillStyle = pct > 0.4 ? '#4ade28' : '#ef4444';
      ctx.fillRect(cx - 10, cy - 18, Math.round(70 * pct), 10);
      ctx.strokeStyle = '#0b0d10'; ctx.lineWidth = 2; ctx.strokeRect(cx - 12, cy - 20, 74, 14);

      // 5 green life dots/pips
      const pips = Math.min(8, Math.max(0, p.lives));
      for (let i = 0; i < pips; i++) {
        ctx.fillStyle = '#4ade28'; ctx.strokeStyle = '#0b0d10'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx - 6 + i * 10, cy + 2, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      // Bold white kill counter
      ctx.font = '900 22px Chakra Petch, sans-serif'; ctx.textAlign = 'left';
      ctx.strokeStyle = '#0b0d10'; ctx.lineWidth = 4; ctx.fillStyle = '#ffffff';
      const num = state.rule === 'plunger' ? `${Math.ceil(p.plungerTime / 38)}s` : `${p.kos}`;
      ctx.strokeText(num, cx - 10, cy + 26); ctx.fillText(num, cx - 10, cy + 26);
      ctx.restore();
    });

    if (state.timer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(12,14,18,0.82)'; ctx.fillRect(352, 8, 96, 26);
      ctx.fillStyle = '#ffcb3b'; ctx.font = 'bold 16px JetBrains Mono, monospace'; ctx.textAlign = 'center';
      const sec = Math.ceil(state.timer / 38);
      ctx.fillText(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, 400, 27);
      ctx.restore();
    }
    if (state.mode === 'survival') {
      ctx.save(); ctx.fillStyle = 'rgba(12,14,18,0.8)'; ctx.fillRect(10, 8, 170, 24);
      ctx.fillStyle = '#ffcb3b'; ctx.font = 'bold 12px JetBrains Mono, monospace';
      ctx.fillText(`SCORE: ${state.survivalScore}`, 18, 24); ctx.restore();
    }
  }

  const onKD = (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if ((e.code === 'Space' || e.code === 'KeyP' || e.code === 'Escape') && state.screen === 'play') {
      state.paused = !state.paused;
      if (state.paused) showCf2Pause(overlay, () => { state.paused = false; overlay.innerHTML = ''; }, showMain);
      else overlay.innerHTML = '';
      return;
    }
    sound.ensure(); keys.add(e.code);
  };
  const onKU = (e) => keys.delete(e.code);
  window.addEventListener('keydown', onKD, { passive: false });
  window.addEventListener('keyup', onKU);

  showMain();
  let lastTs = performance.now(), acc = 0;
  const STEP = 1000 / 38;
  function loop(ts) {
    acc += Math.min(100, ts - lastTs); lastTs = ts;
    while (acc >= STEP) { stepWorld(); acc -= STEP; }
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return {
    sound, state,
    setUnlockAll: (v) => { unlockAll = v; if (state.screen === 'menu') showMain(); },
  };
}

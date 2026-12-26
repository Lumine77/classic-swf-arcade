// The Fight for Glorton (疯狂小人战斗.swf) — 600x400 @ 30Hz native HTML5 engine
// Authentic Smash-style % knockback brawler, 6 LockLegion fighters, 4 stages,
// dynamic zooming camera, Shield bubble, Items (Mine/Grenade/Star), Endurance mode.

import {
  showGlControls, showGlFighterSelect, showGlGameOver, showGlLoading,
  showGlMain, showGlOptions, showGlPause, showGlSingle, showGlStageSelect,
} from './cf1_menus.js';

const COLOR_HEX = { red: '#e03e2f', blue: '#2e86de', green: '#27ae60', orange: '#f39c12' };

class SoundBank {
  constructor(basePath) {
    this.basePath = basePath;
    this.ctx = null;
    this.buffers = {};
    this.muted = localStorage.getItem('arcade_muted') === '1';
    this.bgm = null;
    this.bgmKey = null;
    this.bgmGain = null;
  }
  ensure() {
    if (!this.ctx && typeof AudioContext !== 'undefined') {
      this.ctx = new AudioContext();
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.muted ? 0 : 0.35;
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
        const r = await fetch(`${this.basePath}/${fn}`);
        if (r.ok && this.ctx) {
          this.buffers[k] = await this.ctx.decodeAudioData((await r.arrayBuffer()).slice(0)).catch(() => null);
        }
      } catch { /* ignore */ } finally {
        done++;
        if (onProg) onProg(done, entries.length);
      }
    }));
  }
  play(k, vol = 0.65) {
    if (this.muted || !this.ctx || !this.buffers[k]) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    try {
      const s = this.ctx.createBufferSource();
      s.buffer = this.buffers[k];
      const g = this.ctx.createGain();
      g.gain.value = vol;
      s.connect(g); g.connect(this.ctx.destination);
      s.start(0);
    } catch { /* ignore */ }
  }
  playMusic(k) {
    if (this.bgmKey === k && this.bgm) return;
    this.stopMusic();
    this.bgmKey = k;
    if (!this.ctx || !this.buffers[k] || !this.bgmGain) return;
    try {
      const s = this.ctx.createBufferSource();
      s.buffer = this.buffers[k];
      s.loop = true;
      s.connect(this.bgmGain);
      s.start(0);
      this.bgm = s;
    } catch { /* ignore */ }
  }
  stopMusic() {
    if (this.bgm) { try { this.bgm.stop(); } catch { /* ignore */ } this.bgm = null; }
    this.bgmKey = null;
  }
  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('arcade_muted', this.muted ? '1' : '0');
    if (this.bgmGain) this.bgmGain.gain.value = this.muted ? 0 : 0.35;
    return this.muted;
  }
}

function loadImg(url) {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = url;
  });
}

export async function launchGlorton({ canvas, overlay }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio/cf1');

  showGlLoading(overlay, 5, 'Loading Fight for Glorton data...');
  const [data, sndMap] = await Promise.all([
    fetch('data/cf1_data.json').then((r) => r.json()),
    fetch('data/cf1_sounds.json').then((r) => r.json()),
  ]);

  const assets = { bg: {}, fg: {}, thumb: {} };
  const imgTotal = 1 + data.stages.length * 3;
  let loadedI = 0, loadedS = 0;
  const sndTotal = Object.keys(sndMap).length;
  const prog = (m) => showGlLoading(overlay, 8 + 90 * ((loadedI + loadedS) / (imgTotal + sndTotal)), m);

  const tasks = [loadImg(data.atlas.img).then((i) => { assets.atlas = i; loadedI++; prog('Loaded LockLegion atlas'); })];
  for (const st of data.stages) {
    tasks.push(loadImg(st.bgImg).then((i) => { assets.bg[st.id] = i; loadedI++; prog(`Loaded ${st.id} sky`); }));
    tasks.push(loadImg(st.fgImg).then((i) => { assets.fg[st.id] = i; loadedI++; prog(`Loaded ${st.id} stage`); }));
    tasks.push(loadImg(`${st.thumbImg}?v=2`).then((i) => { assets.thumb[st.id] = i; loadedI++; prog(`Loaded ${st.id} thumb`); }));
  }
  await Promise.all([...tasks, sound.loadAll(sndMap, (d) => { loadedS = d; prog(`Decoded audio ${d}/${sndTotal}`); })]);

  const keys = new Set();
  const opts = { itemFreq: 3, bestEndurance: parseInt(localStorage.getItem('gl_best_endurance') || '0', 10) };
  const matchCfg = {
    mode: 'quick', // menugame | quick | oneonone | endurance | vsmode | tutorial
    p1Fighter: 'PeachPlayer',
    stageId: 'Rooftop',
    limitMode: 'stock',
    limitVal: 5,
    aiLevel: 7,
    p2Human: false,
  };

  const state = {
    screen: 'menu',
    stage: data.stages[0],
    fighters: [],
    projectiles: [],
    items: [],
    particles: [],
    cam: { x: 200, y: 120, zoom: 1 },
    timer: 0,
    itemClock: 180,
    enduranceKills: 0,
    tick: 0,
    paused: false,
  };

  function makeFighter(fId, slot, isAI, aiLv, lives, colorName, spawnPt) {
    const def = data.fighters.find((f) => f.id === fId) || data.fighters[0];
    return {
      slot, def, isAI, aiLv, colorName, colorHex: COLOR_HEX[colorName] || '#e03e2f',
      x: spawnPt.x, y: spawnPt.y, vx: 0, vy: 0,
      facing: slot % 2 === 0 ? 1 : -1,
      onGround: false, jumps: 0,
      dmg: 0, lives, kos: 0, deaths: 0,
      shield: 100, shielding: false,
      invuln: 55, starTimer: 0,
      atkTimer: 0, atkKind: '', atkHit: false, cd: 0,
      hitStun: 0, respawnTimer: 0, dead: false,
      animTick: 0, dropTimer: 0,
      aiCd: 10,
    };
  }

  function startMatch(mode, stageId) {
    const st = data.stages.find((s) => s.id === stageId) || data.stages[Math.floor(Math.random() * data.stages.length)];
    state.stage = st;
    state.projectiles = [];
    state.items = [];
    state.particles = [];
    state.enduranceKills = 0;
    state.itemClock = 150;
    state.paused = false;
    state.timer = matchCfg.limitMode === 'time' ? matchCfg.limitVal * 60 * 30 : 0;

    const sp = st.spawnP.length ? st.spawnP : [{ x: 180, y: 100 }, { x: 360, y: 100 }, { x: 240, y: 100 }, { x: 300, y: 100 }];
    const pool = data.fighters.map((f) => f.id);
    const randF = () => pool[Math.floor(Math.random() * pool.length)];

    if (mode === 'menugame') {
      state.fighters = [0, 1, 2, 3].map((i) => makeFighter(randF(), i, true, 12, 99, data.colors[i], sp[i % sp.length]));
      sound.playMusic('menumusic');
    } else if (mode === 'oneonone' || mode === 'tutorial') {
      state.fighters = [
        makeFighter(matchCfg.p1Fighter, 0, false, 0, mode === 'tutorial' ? 99 : matchCfg.limitVal, 'red', sp[0]),
        makeFighter(randF(), 1, true, mode === 'tutorial' ? 2 : matchCfg.aiLevel, mode === 'tutorial' ? 99 : matchCfg.limitVal, 'blue', sp[1 % sp.length]),
      ];
      sound.playMusic(st.music);
    } else if (mode === 'endurance') {
      state.fighters = [
        makeFighter(matchCfg.p1Fighter, 0, false, 0, 3, 'red', sp[0]),
        makeFighter(randF(), 1, true, 2, 1, 'blue', sp[1 % sp.length]),
      ];
      sound.playMusic(st.music);
    } else {
      const f2IsAI = !(mode === 'vsmode' && matchCfg.p2Human);
      state.fighters = [
        makeFighter(matchCfg.p1Fighter, 0, false, 0, matchCfg.limitVal, 'red', sp[0]),
        makeFighter(randF(), 1, f2IsAI, matchCfg.aiLevel, matchCfg.limitVal, 'blue', sp[1 % sp.length]),
        makeFighter(randF(), 2, true, matchCfg.aiLevel, matchCfg.limitVal, 'green', sp[2 % sp.length]),
        makeFighter(randF(), 3, true, matchCfg.aiLevel, matchCfg.limitVal, 'orange', sp[3 % sp.length]),
      ];
      sound.playMusic(st.music);
    }
    matchCfg.mode = mode;
  }

  function showMain() {
    state.screen = 'menu';
    overlay.innerHTML = '';
    showGlMain(overlay, {
      onSingle: () => showGlSingle(overlay, opts.bestEndurance, {
        onPick: (m) => {
          matchCfg.mode = m;
          if (m === 'endurance') {
            showGlFighterSelect(overlay, data, assets.atlas, matchCfg, () => {
              showGlStageSelect(overlay, data, assets.thumb, (sid) => { state.screen = 'play'; overlay.innerHTML = ''; startMatch('endurance', sid); }, showMain);
            }, showMain);
          } else {
            showGlFighterSelect(overlay, data, assets.atlas, matchCfg, () => {
              showGlStageSelect(overlay, data, assets.thumb, (sid) => { state.screen = 'play'; overlay.innerHTML = ''; startMatch(m, sid); }, showMain);
            }, showMain);
          }
        },
        onBack: showMain,
      }),
      onMulti: () => {
        matchCfg.mode = 'vsmode';
        matchCfg.p2Human = true;
        showGlFighterSelect(overlay, data, assets.atlas, matchCfg, () => {
          showGlStageSelect(overlay, data, assets.thumb, (sid) => { state.screen = 'play'; overlay.innerHTML = ''; startMatch('vsmode', sid); }, showMain);
        }, showMain);
      },
      onTutorial: () => { state.screen = 'play'; overlay.innerHTML = ''; startMatch('tutorial', 'Rooftop'); },
      onControls: () => showGlControls(overlay, showMain),
      onOptions: () => showGlOptions(overlay, opts, showMain, showMain),
    });
  }

  function spawnBurst(x, y, col, count = 10, sz = 6) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 6;
      state.particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, col, sz, life: 14, maxLife: 14 });
    }
  }

  function dealHit(victim, attacker, baseDmg, knockAngleX, knockAngleY) {
    if (victim.dead || victim.invuln > 0 || victim.respawnTimer > 0) return;
    if (victim.starTimer > 0) return;
    if (victim.shielding && victim.shield > 8) {
      victim.shield = Math.max(0, victim.shield - baseDmg * 1.4);
      sound.play('slap', 0.45);
      spawnBurst(victim.x, victim.y - 20, '#85d6ff', 5, 4);
      return;
    }
    const pwr = attacker ? attacker.def.power * 2 : 1;
    victim.dmg += Math.round(baseDmg * (0.75 + pwr * 0.25));
    const scale = (0.65 + victim.dmg / 55) / (0.65 + victim.def.weight * 0.65);
    victim.vx = knockAngleX * scale;
    victim.vy = knockAngleY * scale;
    victim.hitStun = Math.min(26, 6 + Math.floor(victim.dmg / 18));
    victim.onGround = false;
    victim.lastAttacker = attacker;
    sound.play(baseDmg >= 14 ? 'headshot' : Math.random() < 0.5 ? 'punch1' : 'punch2', 0.72);
    spawnBurst(victim.x, victim.y - 20, '#ffe066', 7, 5);
  }

  function fireSpecial(f, isUp = false) {
    if (isUp) {
      if (f.jumps < 3) {
        f.vy = -12.5;
        f.jumps = 3;
        f.atkKind = 'up_spec'; f.atkTimer = 12; f.cd = 26;
        sound.play('woosh', 0.65);
        spawnBurst(f.x, f.y, '#7bdff2', 8, 5);
      }
      return;
    }
    f.atkKind = 'special'; f.atkTimer = 11; f.cd = 24;
    const sp = f.def.special;
    let spd = 10, dmg = 11, itemKey = 'energy', grav = 0;
    if (sp === 'rocket') { spd = 11; dmg = 15; itemKey = 'rocket'; sound.play('peachrocket', 0.7); }
    else if (sp === 'garbage') { spd = 7; dmg = 12; itemKey = 'garbage'; grav = 0.45; sound.play('thrownreal', 0.6); }
    else if (sp === 'poop') { spd = 8; dmg = 10; itemKey = 'poop'; grav = 0.4; sound.play('fart', 0.65); }
    else if (sp === 'pencil') { spd = 12; dmg = 9; itemKey = 'pencil'; sound.play('woosh', 0.65); }
    else { spd = 9.5; dmg = 14; itemKey = 'energy'; sound.play('kamehameha', 0.72); }

    state.projectiles.push({
      x: f.x + f.facing * 22, y: f.y - 22,
      vx: f.facing * spd, vy: grav ? -5 : 0, grav,
      owner: f, dmg, itemKey, life: 70, explosive: sp === 'rocket',
    });
  }

  function getControls(slot) {
    if (slot === 0) {
      return {
        left: keys.has('KeyA'), right: keys.has('KeyD'), up: keys.has('KeyW'), down: keys.has('KeyS'),
        punch: keys.has('KeyJ'), special: keys.has('KeyK'), shield: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      };
    }
    return {
      left: keys.has('ArrowLeft'), right: keys.has('ArrowRight'), up: keys.has('ArrowUp'), down: keys.has('ArrowDown'),
      punch: keys.has('Numpad0') || keys.has('Comma'), special: keys.has('Numpad1') || keys.has('Period'), shield: keys.has('Numpad2') || keys.has('Slash'),
    };
  }

  function stepFighter(f) {
    f.animTick++;
    if (f.respawnTimer > 0) {
      f.respawnTimer--;
      if (f.respawnTimer === 0 && !f.dead) {
        const sp = state.stage.spawnP[f.slot % Math.max(1, state.stage.spawnP.length)] || { x: 240, y: 80 };
        f.x = sp.x; f.y = sp.y - 40; f.vx = 0; f.vy = 0; f.dmg = 0; f.invuln = 75; f.shield = 100;
      }
      return;
    }
    if (f.dead) return;
    if (f.invuln > 0) f.invuln--;
    if (f.starTimer > 0) f.starTimer--;
    if (f.cd > 0) f.cd--;
    if (f.dropTimer > 0) f.dropTimer--;
    if (f.hitStun > 0) f.hitStun--;

    let inp = { left: false, right: false, up: false, down: false, punch: false, special: false, shield: false };
    if (f.hitStun <= 0) {
      if (f.isAI) {
        // Smart platform brawler AI
        const target = state.fighters.filter((o) => o !== f && !o.dead && o.respawnTimer === 0)
          .sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y))[0];
        if (target) {
          const stCenter = state.stage.world.x0 + state.stage.world.w / 2;
          if (f.y > state.stage.world.y0 + state.stage.world.h - 140) {
            inp.up = true;
            inp.left = f.x > stCenter;
            inp.right = f.x < stCenter;
          } else {
            const dx = target.x - f.x, dy = target.y - f.y;
            if (Math.abs(dx) > 42) { inp.left = dx < 0; inp.right = dx > 0; }
            if (dy < -40 && Math.random() < 0.08 * (f.aiLv / 7)) inp.up = true;
            if (f.cd <= 0 && Math.abs(dx) < 58 && Math.abs(dy) < 42 && Math.random() < 0.09 * (f.aiLv / 6)) inp.punch = true;
            else if (f.cd <= 0 && Math.abs(dx) < 220 && Math.abs(dy) < 35 && Math.random() < 0.03 * (f.aiLv / 6)) inp.special = true;
          }
        }
      } else {
        inp = getControls(f.slot);
      }
    }

    f.shielding = inp.shield && f.onGround && f.shield > 5 && f.atkTimer <= 0;
    if (f.shielding) {
      f.shield = Math.max(0, f.shield - 0.7);
      f.vx *= 0.6;
    } else {
      f.shield = Math.min(100, f.shield + 0.35);
    }

    if (!f.shielding && f.hitStun <= 0) {
      const moveSpd = 4.2 + f.def.speed * 3.8;
      if (inp.left) { f.vx += (-moveSpd - f.vx) * 0.32; f.facing = -1; }
      else if (inp.right) { f.vx += (moveSpd - f.vx) * 0.32; f.facing = 1; }
      else if (f.onGround) f.vx *= 0.78;

      if (inp.up && !f._prevUp) {
        if (f.onGround) { f.vy = -12.2; f.onGround = false; f.jumps = 1; }
        else if (f.jumps < 2) { f.vy = -10.8; f.jumps = 2; spawnBurst(f.x, f.y, '#e2e8f0', 4, 3); }
      }
      if (inp.down && f.onGround) f.dropTimer = 10;

      if (inp.punch && f.cd <= 0) {
        f.atkKind = inp.up ? 'up_punch' : 'punch';
        f.atkTimer = 9; f.atkHit = false; f.cd = 14;
        sound.play('woosh', 0.55);
      } else if (inp.special && f.cd <= 0) {
        fireSpecial(f, inp.up && !f.onGround);
      }
    }
    f._prevUp = inp.up;

    // Punch hitbox
    if (f.atkTimer > 0) {
      f.atkTimer--;
      if (!f.atkHit && f.atkKind.includes('punch') && f.atkTimer <= 5) {
        f.atkHit = true;
        for (const o of state.fighters) {
          if (o === f || o.dead) continue;
          const dx = o.x - f.x;
          const dy = o.y - f.y;
          if (Math.abs(dy) < 40 && ((f.facing > 0 && dx > -10 && dx < 58) || (f.facing < 0 && dx < 10 && dx > -58))) {
            dealHit(o, f, f.atkKind === 'up_punch' ? 12 : 9, f.facing * 7.2, f.atkKind === 'up_punch' ? -9.5 : -4.8);
          }
        }
      }
    }

    // Physics + stage collisions
    const prevY = f.y;
    f.vy += 0.62;
    f.x += f.vx;
    f.y += f.vy;
    f.onGround = false;

    const platforms = [...state.stage.fixed, ...state.stage.moving];
    for (const pl of platforms) {
      const isMoving = pl.name.startsWith('Moving');
      if (isMoving && f.dropTimer > 0) continue;
      if (f.vy >= 0 && f.x + 14 > pl.x && f.x - 14 < pl.x + pl.w) {
        if (prevY <= pl.y + 10 && f.y >= pl.y) {
          f.y = pl.y;
          f.vy = 0;
          f.onGround = true;
          f.jumps = 0;
        }
      }
    }

    // Out-of-bounds KO blast zone
    const wd = state.stage.world;
    const oob = f.y > wd.y0 + wd.h + 220 || f.y < wd.y0 - 260 || f.x < wd.x0 - 260 || f.x > wd.x0 + wd.w + 260;
    if (oob) {
      f.deaths++;
      if (f.lastAttacker && f.lastAttacker !== f) f.lastAttacker.kos++;
      sound.play('thunder', 0.8);
      sound.play('boom', 0.72);
      spawnBurst(Math.max(wd.x0, Math.min(wd.x0 + wd.w, f.x)), Math.max(wd.y0, Math.min(wd.y0 + wd.h, f.y)), '#ffeb3b', 18, 8);
      if (matchCfg.mode === 'menugame' || matchCfg.limitMode === 'time') {
        f.respawnTimer = 42;
      } else {
        f.lives--;
        if (f.lives <= 0) {
          f.dead = true;
          if (matchCfg.mode === 'endurance' && f.slot === 1) {
            state.enduranceKills++;
            if (state.enduranceKills > opts.bestEndurance) {
              opts.bestEndurance = state.enduranceKills;
              localStorage.setItem('gl_best_endurance', String(opts.bestEndurance));
            }
            const pool = data.fighters.map((z) => z.id);
            const nxt = makeFighter(pool[Math.floor(Math.random() * pool.length)], 1, true, Math.min(20, 2 + state.enduranceKills), 1, 'blue', state.stage.spawnP[1] || { x: 300, y: 100 });
            state.fighters[1] = nxt;
          } else {
            checkMatchEnd();
          }
        } else {
          f.respawnTimer = 42;
        }
      }
    }
  }

  function checkMatchEnd() {
    if (state.screen !== 'play' || matchCfg.mode === 'tutorial' || matchCfg.mode === 'menugame') return;
    const alive = state.fighters.filter((f) => !f.dead);
    if (alive.length <= 1) {
      const winner = alive[0];
      state.screen = 'end';
      const msg = matchCfg.mode === 'endurance'
        ? `Endurance Over! Defeated ${state.enduranceKills} fighters (Best: ${opts.bestEndurance})`
        : winner ? `Winner: P${winner.slot + 1} ${winner.def.name} (${winner.kos} KOs)` : 'Draw!';
      showGlGameOver(overlay, msg, () => { state.screen = 'play'; overlay.innerHTML = ''; startMatch(matchCfg.mode, state.stage.id); }, () => { startMatch('menugame', 'Rooftop'); showMain(); });
    }
  }

  function stepWorld() {
    state.tick++;
    if (state.paused) return;

    // Timer
    if (state.screen === 'play' && matchCfg.limitMode === 'time' && matchCfg.mode !== 'tutorial' && matchCfg.mode !== 'menugame') {
      state.timer--;
      if (state.timer <= 0) {
        const best = [...state.fighters].sort((a, b) => b.kos - a.kos)[0];
        state.screen = 'end';
        showGlGameOver(overlay, `Time Up! Leader: P${best.slot + 1} ${best.def.name} (${best.kos} KOs)`, () => { state.screen = 'play'; overlay.innerHTML = ''; startMatch(matchCfg.mode, state.stage.id); }, () => { startMatch('menugame', 'Rooftop'); showMain(); });
      }
    }

    // Item spawns
    if (opts.itemFreq > 0 && state.items.length < 3) {
      state.itemClock -= opts.itemFreq;
      if (state.itemClock <= 0) {
        state.itemClock = 380;
        const sh = state.stage.spawnH[Math.floor(Math.random() * Math.max(1, state.stage.spawnH.length))];
        const ix = sh ? sh.x + Math.random() * Math.max(10, sh.w) : state.stage.world.x0 + state.stage.world.w * (0.3 + Math.random() * 0.4);
        const iy = sh ? sh.y - 40 : state.stage.world.y0 + 80;
        const kinds = ['mine', 'grenade', 'star'];
        state.items.push({ kind: kinds[Math.floor(Math.random() * kinds.length)], x: ix, y: iy, vy: 0, life: 420 });
      }
    }

    for (const f of state.fighters) stepFighter(f);

    // Projectiles
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const pr = state.projectiles[i];
      pr.x += pr.vx;
      pr.vy += pr.grav;
      pr.y += pr.vy;
      pr.life--;
      let hit = false;
      for (const f of state.fighters) {
        if (f === pr.owner || f.dead || f.respawnTimer > 0) continue;
        if (Math.abs(f.x - pr.x) < 22 && Math.abs(f.y - 20 - pr.y) < 26) {
          dealHit(f, pr.owner, pr.dmg, Math.sign(pr.vx || 1) * 7.8, -5.8);
          if (pr.explosive) { sound.play('boom', 0.72); spawnBurst(pr.x, pr.y, '#ff9800', 14, 7); }
          hit = true;
          break;
        }
      }
      if (hit || pr.life <= 0) state.projectiles.splice(i, 1);
    }

    // Items
    for (let i = state.items.length - 1; i >= 0; i--) {
      const it = state.items[i];
      it.vy += 0.45;
      const py = it.y;
      it.y += it.vy;
      for (const pl of [...state.stage.fixed, ...state.stage.moving]) {
        if (it.vy >= 0 && it.x > pl.x && it.x < pl.x + pl.w && py <= pl.y + 8 && it.y >= pl.y) {
          it.y = pl.y; it.vy = 0;
        }
      }
      it.life--;
      let used = false;
      for (const f of state.fighters) {
        if (f.dead || f.respawnTimer > 0) continue;
        if (Math.abs(f.x - it.x) < 26 && Math.abs(f.y - it.y) < 30) {
          used = true;
          if (it.kind === 'star') {
            f.starTimer = 240;
            sound.play('star', 0.75);
            spawnBurst(f.x, f.y - 20, '#fff176', 12, 6);
          } else {
            sound.play('boom', 0.8);
            spawnBurst(it.x, it.y - 10, '#ff7043', 16, 8);
            dealHit(f, null, 20, (f.x >= it.x ? 1 : -1) * 9, -11);
          }
          break;
        }
      }
      if (used || it.life <= 0) state.items.splice(i, 1);
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx; pt.y += pt.vy; pt.life--;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    // Dynamic Smash camera framing all alive fighters
    const active = state.fighters.filter((f) => !f.dead && f.respawnTimer === 0);
    if (active.length) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const f of active) { x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x); y0 = Math.min(y0, f.y - 30); y1 = Math.max(y1, f.y); }
      const spanX = Math.max(420, (x1 - x0) + 220);
      const spanY = Math.max(280, (y1 - y0) + 180);
      const tZoom = Math.max(0.55, Math.min(1.08, Math.min(600 / spanX, 400 / spanY)));
      const tX = (x0 + x1) / 2;
      const tY = (y0 + y1) / 2;
      state.cam.x += (tX - state.cam.x) * 0.14;
      state.cam.y += (tY - state.cam.y) * 0.14;
      state.cam.zoom += (tZoom - state.cam.zoom) * 0.1;
    }
  }

  function draw() {
    ctx.clearRect(0, 0, 600, 400);
    const bg = assets.bg[state.stage.id];
    if (bg) ctx.drawImage(bg, 0, 0, 600, 400);
    else { ctx.fillStyle = '#dff5ff'; ctx.fillRect(0, 0, 600, 400); }

    ctx.save();
    ctx.translate(300, 200);
    ctx.scale(state.cam.zoom, state.cam.zoom);
    ctx.translate(-state.cam.x, -state.cam.y);

    const fg = assets.fg[state.stage.id];
    if (fg) ctx.drawImage(fg, state.stage.world.x0, state.stage.world.y0);

    // Subtle crisp trim on Moving platforms so pass-through ledges are unmistakable
    ctx.fillStyle = 'rgba(255, 224, 130, 0.35)';
    for (const pl of state.stage.moving) ctx.fillRect(pl.x, pl.y, pl.w, Math.max(3, pl.h));

    // Items
    for (const it of state.items) {
      const fm = data.atlas.frames[`item_${it.kind}`];
      if (fm && assets.atlas) {
        ctx.drawImage(assets.atlas, fm.x, fm.y, fm.w, fm.h, it.x - fm.w / 2, it.y - fm.h, fm.w, fm.h);
      }
    }

    // Fighters
    for (const f of state.fighters) {
      if (f.dead) continue;
      if (f.respawnTimer > 0) continue;
      ctx.save();
      ctx.translate(f.x, f.y);
      if (f.invuln > 0 && Math.floor(f.invuln / 4) % 2 === 0) ctx.globalAlpha = 0.55;
      // Cloud base while freshly respawned
      if (f.invuln > 35 && !f.onGround) {
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.ellipse(0, 2, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (f.starTimer > 0) {
        ctx.shadowColor = '#ffe033'; ctx.shadowBlur = 14;
      }
      const fk = f.def.frames[f.atkTimer > 0 ? Math.min(f.def.frames.length - 1, 2) : (Math.floor(f.animTick / 6) % Math.max(1, f.def.frames.length))] || f.def.poseKey;
      const fm = data.atlas.frames[fk];
      if (fm && assets.atlas) {
        ctx.save();
        if (f.facing < 0) ctx.scale(-1, 1);
        const h = 48;
        const sc = h / Math.max(1, fm.h);
        ctx.drawImage(assets.atlas, fm.x, fm.y, fm.w, fm.h, -fm.w * sc / 2, -h, fm.w * sc, h);
        ctx.restore();
      }
      // Subtle colored ring on feet + P1 tag
      ctx.fillStyle = f.colorHex;
      ctx.beginPath(); ctx.ellipse(0, 0, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
      if (f.shielding) {
        const sr = 12 + f.shield * 0.22;
        ctx.fillStyle = 'rgba(110, 210, 255, 0.35)';
        ctx.strokeStyle = '#6ed2ff';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, -24, sr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      if (!f.isAI) {
        ctx.fillStyle = f.colorHex;
        ctx.font = 'bold 11px Chakra Petch, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`P${f.slot + 1} ▼`, 0, -54);
      }
      ctx.restore();
    }

    // Projectiles
    for (const pr of state.projectiles) {
      const fm = data.atlas.frames[`item_${pr.itemKey}`];
      if (fm && assets.atlas) {
        ctx.save(); ctx.translate(pr.x, pr.y);
        if (pr.vx < 0) ctx.scale(-1, 1);
        ctx.drawImage(assets.atlas, fm.x, fm.y, fm.w, fm.h, -fm.w / 2, -fm.h / 2, fm.w, fm.h);
        ctx.restore();
      }
    }

    // Particles
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.col;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.sz * (pt.life / pt.maxLife), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Bottom colored Smash % badges HUD
    const n = state.fighters.length;
    const gap = n > 2 ? 140 : 200;
    const startX = 300 - ((n - 1) * gap) / 2;
    const topKos = Math.max(...state.fighters.map((z) => z.kos));
    state.fighters.forEach((f, idx) => {
      const bx = startX + idx * gap;
      const by = 362;
      ctx.save();
      ctx.fillStyle = 'rgba(18, 20, 26, 0.85)';
      ctx.strokeStyle = f.colorHex;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(bx - 48, by - 22, 96, 48, 10); ctx.fill(); ctx.stroke();

      // Stock pips above badge
      const showLives = Math.min(8, Math.max(0, f.lives));
      for (let li = 0; li < showLives; li++) {
        ctx.fillStyle = f.colorHex;
        ctx.beginPath(); ctx.arc(bx - ((showLives - 1) * 11) / 2 + li * 11, by - 29, 4.2, 0, Math.PI * 2); ctx.fill();
      }
      if (f.kos > 0 && f.kos === topKos) {
        ctx.fillStyle = '#ffdf42';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('♛', bx + 36, by - 9);
      }

      ctx.fillStyle = f.dmg >= 100 ? '#ff5252' : f.dmg >= 50 ? '#ffca3a' : '#ffffff';
      ctx.font = '900 24px Chakra Petch, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.dead ? 'OUT' : `${f.dmg}%`, bx, by + 6);
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.fillStyle = '#d0d7e4';
      ctx.fillText(`P${f.slot + 1} KO:${f.kos}`, bx, by + 20);
      ctx.restore();
    });

    if (state.screen === 'play' && matchCfg.limitMode === 'time' && matchCfg.mode !== 'tutorial') {
      const sec = Math.max(0, Math.ceil(state.timer / 30));
      ctx.save();
      ctx.fillStyle = 'rgba(14,16,22,0.8)';
      ctx.fillRect(256, 8, 88, 24);
      ctx.fillStyle = '#ffca4d';
      ctx.font = 'bold 14px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, 300, 25);
      ctx.restore();
    }
    if (matchCfg.mode === 'endurance' && state.screen === 'play') {
      ctx.save();
      ctx.fillStyle = 'rgba(14,16,22,0.8)';
      ctx.fillRect(10, 8, 138, 22);
      ctx.fillStyle = '#ffca4d';
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.fillText(`ENDURANCE KO: ${state.enduranceKills}`, 18, 23);
      ctx.restore();
    }
  }

  const onKD = (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if ((e.code === 'KeyP' || e.code === 'Escape') && state.screen === 'play') {
      state.paused = !state.paused;
      if (state.paused) showGlPause(overlay, () => { state.paused = false; overlay.innerHTML = ''; }, () => { state.paused = false; startMatch('menugame', 'Rooftop'); showMain(); });
      else overlay.innerHTML = '';
      return;
    }
    sound.ensure();
    keys.add(e.code);
  };
  const onKU = (e) => keys.delete(e.code);
  window.addEventListener('keydown', onKD, { passive: false });
  window.addEventListener('keyup', onKU);

  startMatch('menugame', 'Rooftop');
  showMain();

  let lastTs = performance.now(), acc = 0;
  const STEP = 1000 / 30;
  function loop(ts) {
    acc += Math.min(100, ts - lastTs); lastTs = ts;
    while (acc >= STEP) { stepWorld(); acc -= STEP; }
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return { sound, state, startMatch };
}

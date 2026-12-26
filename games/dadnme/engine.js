// Dad 'n Me (狂扁小豆豆 & 无敌版) native 30Hz HTML5 engine
// Eagerly preloads 100% of stage strips, atlases, JSON, and 43 audio files inside init().

import { CHECKPOINTS, WORLD_CONSTANTS, createInitialObjects, getVersionConfig } from './combat.js';
import { createPlayer, spawnGroup } from './entities.js';
import { clearOverlay, showEnding, showGameOver, showInstructions, showLoading, showPause, showTitle } from './menus.js';
import { DadNMeRenderer } from './renderer.js';

class SoundBank {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.muted = localStorage.getItem('arcade_muted') === '1';
    this.bgmSource = null;
    this.bgmKey = null;
    this.bgmGain = null;
  }

  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.muted ? 0 : 0.45;
        this.bgmGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  async loadAll(soundMap, onProgress) {
    const entries = Object.entries(soundMap);
    let done = 0;
    const decodeCtx = this.ctx || (typeof AudioContext !== 'undefined' ? new AudioContext() : null);
    this.ctx = decodeCtx;
    if (this.ctx && !this.bgmGain) {
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.muted ? 0 : 0.45;
      this.bgmGain.connect(this.ctx.destination);
    }
    await Promise.all(
      entries.map(async ([key, fname]) => {
        try {
          const resp = await fetch(`assets/audio/${fname}`);
          if (resp.ok) {
            const arr = await resp.arrayBuffer();
            if (this.ctx) {
              this.buffers[key] = await this.ctx.decodeAudioData(arr.slice(0)).catch(() => null);
            }
          }
        } catch {
          // Ignore individual decode failure cleanly
        } finally {
          done++;
          if (onProgress) onProgress(done, entries.length);
        }
      })
    );
  }

  play(key, vol = 0.72) {
    if (this.muted || !this.ctx || !this.buffers[key]) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[key];
      const g = this.ctx.createGain();
      g.gain.value = vol;
      src.connect(g);
      g.connect(this.ctx.destination);
      src.start(0);
    } catch {
      // safe no-op
    }
  }

  playRandom(keys, vol = 0.72) {
    this.play(keys[Math.floor(Math.random() * keys.length)], vol);
  }

  playMusic(key) {
    if (this.bgmKey === key && this.bgmSource) return;
    this.stopMusic();
    this.bgmKey = key;
    if (!this.ctx || !this.buffers[key] || !this.bgmGain) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[key];
      src.loop = true;
      src.connect(this.bgmGain);
      src.start(0);
      this.bgmSource = src;
    } catch {
      // safe no-op
    }
  }

  stopMusic() {
    if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch { /* ignore */ }
      this.bgmSource = null;
    }
    this.bgmKey = null;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('arcade_muted', this.muted ? '1' : '0');
    if (this.bgmGain) this.bgmGain.gain.value = this.muted ? 0 : 0.45;
    return this.muted;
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

export async function launchDadNMe({ version, canvas, overlay }) {
  const cfg = getVersionConfig(version);
  const sound = new SoundBank();

  showLoading(overlay, 5, 'Loading stage manifest & audio index...');
  const [data, soundMap] = await Promise.all([
    fetch('data/dadnme_data.json').then((r) => r.json()),
    fetch('data/sounds.json').then((r) => r.json()),
  ]);

  const totalImages = 4 + data.world.numStrips;
  let loadedImgs = 0;
  let loadedSnds = 0;
  const totalSnds = Object.keys(soundMap).length;
  const tickProgress = (msg) => {
    const pct = 8 + 90 * ((loadedImgs + loadedSnds) / (totalImages + totalSnds));
    showLoading(overlay, pct, msg);
  };

  const assets = { strips: [] };
  const imgTasks = [
    loadImg('assets/stage/parallax_bg.png').then((i) => { assets.parallaxBg = i; loadedImgs++; tickProgress('Loaded parallax backdrop'); }),
    loadImg(data.atlases.dude.img).then((i) => { assets.dudeAtlas = i; loadedImgs++; tickProgress('Loaded Me sprite atlas'); }),
    loadImg(data.atlases.enemies.img).then((i) => { assets.enemiesAtlas = i; loadedImgs++; tickProgress('Loaded enemy sprite atlas'); }),
    loadImg(data.atlases.props.img).then((i) => { assets.propsAtlas = i; loadedImgs++; tickProgress('Loaded props atlas'); }),
  ];
  for (let i = 0; i < data.world.numStrips; i++) {
    imgTasks.push(
      loadImg(`assets/stage/strip_${i}.png`).then((img) => {
        assets.strips[i] = img;
        loadedImgs++;
        tickProgress(`Loaded neighborhood strip ${i + 1}/${data.world.numStrips}`);
      })
    );
  }

  await Promise.all([
    ...imgTasks,
    sound.loadAll(soundMap, (d) => {
      loadedSnds = d;
      tickProgress(`Decoded audio ${d}/${totalSnds}`);
    }),
  ]);

  const renderer = new DadNMeRenderer(canvas, assets, data);

  const keys = new Set();
  const state = {
    cfg,
    mode: 'loading', // title | instructions | playing | paused | gameover | ending
    tick: 0,
    hitStop: 0,
    shake: 0,
    flashAlpha: 0,
    camX: -WORLD_CONSTANTS.INIT_GAME_X + 1850, // shows Almond Hands Park entrance around -750..-110
    limitLeft: WORLD_CONSTANTS.INIT_LIMIT_LEFT,
    limitRight: WORLD_CONSTANTS.INIT_LIMIT_RIGHT,
    checkpoint: 0,
    kills: 0,
    killsGoal: 0,
    totalKills: 0,
    comboCount: 0,
    comboTimer: 0,
    goArrowTimer: 0,
    sandcastleCrushed: false,
    medkitActive: false,
    medkitTaken: false,
    upsActive: false,
    upsTimer: 0,
    upsTruck: { active: false, x: 0, y: 0, vy: 0 },
    jeep: { active: false, x: -720, y: 318, tick: 0 },
    player: createPlayer(cfg, -540, 310),
    kids: [],
    objects: createInitialObjects(),
    darts: [],
    particles: [],
    hudTarget: null,
  };

  function addParticle(pt) {
    state.particles.push({ ...pt, maxLife: pt.life });
    if (state.particles.length > 180) state.particles.shift();
  }

  function burstFX(x, y, kind = 'impact', size = 24, extra = {}) {
    addParticle({ x, y, vx: 0, vy: 0, kind, size, rot: Math.random() * Math.PI, life: kind === 'shockwave' ? 14 : 9, ...extra });
  }

  function floatingText(x, y, text, color = '#ffdf5e', size = 18) {
    addParticle({ x, y, vx: 0, vy: -2.1, kind: 'text', text, color, size, life: 22 });
  }

  function resetGame(targetCp = 0, playJeep = true) {
    const cpInfo = CHECKPOINTS[Math.max(0, Math.min(CHECKPOINTS.length - 1, targetCp))];
    state.checkpoint = cpInfo.id;
    state.limitLeft = cpInfo.minX;
    state.limitRight = cpInfo.maxX;
    state.camX = Math.max(cpInfo.minX, cpInfo.spawnX - 180);
    state.kills = 0;
    state.killsGoal = 0;
    if (targetCp === 0) state.totalKills = 0;
    state.comboCount = 0;
    state.comboTimer = 0;
    state.goArrowTimer = 0;
    state.hitStop = 0;
    state.shake = 0;
    state.flashAlpha = 0;
    state.sandcastleCrushed = targetCp > 0;
    state.medkitActive = targetCp === 10;
    state.medkitTaken = false;
    state.upsActive = targetCp === 4;
    state.upsTimer = 110;
    state.upsTruck = { active: false, x: 0, y: 0, vy: 0 };
    state.kids = [];
    state.darts = [];
    state.particles = [];
    state.objects = createInitialObjects();
    state.hudTarget = null;
    state.player = createPlayer(cfg, cpInfo.spawnX, cpInfo.spawnY);
    state.jeep = { active: playJeep && targetCp === 0, x: cpInfo.spawnX - 180, y: 325, tick: 0 };
    if (state.jeep.active) {
      state.player.x = cpInfo.spawnX - 80;
    }

    spawnGroup(state, `cp${cpInfo.id}`);

    state.mode = 'playing';
    clearOverlay(overlay);
    sound.ensureCtx();
    if (cpInfo.id === 1) sound.playMusic('music_dad_n_me_guitar');
    else if (cpInfo.id === 10) sound.playMusic('05_boss');
    else sound.playMusic('music_dad_n_me');
  }

  function advanceCheckpoint() {
    if (state.checkpoint >= 10) {
      sound.stopMusic();
      sound.play('sound_evildie', 0.9);
      state.mode = 'ending';
      showEnding(overlay, state.totalKills, () => resetGame(0, true));
      return;
    }
    state.checkpoint++;
    const nextCp = CHECKPOINTS[state.checkpoint];
    state.limitRight = nextCp.maxX;
    state.kills = 0;
    state.killsGoal = 0;
    state.goArrowTimer = 210;
    sound.play('sound_advance', 0.78);
    spawnGroup(state, `cp${state.checkpoint}`);
    if (state.checkpoint === 1) sound.playMusic('music_dad_n_me_guitar');
    else if (state.checkpoint === 10) sound.playMusic('05_boss');
    else if (state.checkpoint === 2) sound.playMusic('music_dad_n_me');
  }

  function openTitle() {
    state.mode = 'title';
    state.camX = -650;
    state.kids = [];
    state.objects = createInitialObjects();
    state.player = createPlayer(cfg, -470, 326);
    state.jeep = { active: true, x: -575, y: 320, tick: 0 };
    showTitle(overlay, cfg, () => resetGame(0, true), () => {
      state.mode = 'instructions';
      showInstructions(overlay, openTitle);
    });
  }

  function togglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
      showPause(overlay, state.checkpoint, togglePause, () => resetGame(0, true), (cp) => resetGame(cp, false));
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      clearOverlay(overlay);
    }
  }

  // Damage helper (authentic combo counter, rage boost, hit-stop, invincible lock)
  function damageEntity(target, dmg, knockX = 0, knockZ = 0, isRageHit = false) {
    if (target.isPlayer) {
      if (state.cfg.lockHp) {
        target.health = target.healthMax;
        target.invulnFlash = 6;
        return;
      }
      target.health -= dmg;
      target.invulnFlash = 10;
      if (!state.cfg.lockHp && target.rage < target.rageGoal) {
        target.rage = Math.max(0, target.rage - Math.floor(target.rageGoal * 0.25));
      }
      if (target.health <= 0) {
        target.health = 0;
        target.alive = false;
        sound.stopMusic();
        state.mode = 'gameover';
        showGameOver(overlay, state.totalKills, state.checkpoint, () => resetGame(0, true));
      }
      return;
    }

    if (!target.alive) return;
    target.health -= dmg;
    target.flashTick = 4;
    if (target.atv) {
      target.atv = false;
      target.grab = true;
      target.onfire = 2;
      sound.play('sound_explosion6', 0.85);
      burstFX(target.x, target.y - 30, 'fire', 48);
      state.shake = Math.max(state.shake, 7);
      target.state = 'juggle1';
      target.vx = 4;
      target.vz = -22;
    }
    state.hudTarget = target;
    state.comboCount++;
    state.comboTimer = 42;
    if (isRageHit) {
      target.onfire = 3;
      state.hitStop = 2;
    }
    if (knockZ !== 0 || knockX !== 0) {
      target.vx = knockX;
      target.vz = knockZ;
      target.state = 'juggle1';
      target.onground = false;
    }
    if (target.health <= 0) {
      target.health = 0;
      target.alive = false;
      target.removeTimer = 22;
      state.kills++;
      state.totalKills++;
      if (target.isBoss === 2) sound.play('sound_evildie', 0.9);
      else if (target.isBoss === 1) sound.play('sound_thunderp', 0.85);
      burstFX(target.x, target.y - 38, isRageHit ? 'rageimpact' : 'impact', 32);
      if (state.player.grabTarget === target) state.player.grabTarget = null;
      if (state.kills >= state.killsGoal && state.killsGoal > 0) {
        advanceCheckpoint();
      }
    }
  }

  function addRage(amount) {
    const p = state.player;
    const prev = p.rage;
    p.rage = Math.min(p.rageGoal * 2, p.rage + amount);
    if (prev < p.rageGoal && p.rage >= p.rageGoal) {
      // Shockwave launch matching f_RageUp lines 1511-1531
      sound.play('sound_thunderp', 0.85);
      state.flashAlpha = 0.55;
      state.shake = 10;
      burstFX(p.x, p.y - 10, 'shockwave', 68);
      for (const k of state.kids) {
        if (!k.alive) continue;
        if (Math.abs(k.x - p.x) < 280) {
          k.vx = (k.x >= p.x ? 1 : -1) * 7;
          k.vz = -28;
          k.state = 'juggle1';
        }
      }
      p.rage = Math.min(p.rageGoal * 2, p.rage + p.rageGoal * 0.5);
    }
  }

  function triggerExplosion(ox, oy) {
    sound.play('sound_explosion6', 0.95);
    state.shake = Math.max(state.shake, 11);
    state.flashAlpha = 0.55;
    burstFX(ox, oy - 24, 'shockwave', 72);
    for (let i = 0; i < 16; i++) {
      addParticle({
        x: ox + (Math.random() - 0.5) * 80,
        y: oy - 16 + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 7,
        vy: -Math.random() * 8 - 1,
        kind: i % 2 === 0 ? 'fire' : 'ragesmoke',
        size: 16 + Math.random() * 14,
        life: 16 + Math.floor(Math.random() * 10),
      });
    }
    for (const k of state.kids) {
      if (!k.alive) continue;
      if (Math.abs(k.y - oy) < 48 && Math.abs(k.x - ox) < 155) {
        k.onfire = 2;
        damageEntity(k, 28, (k.x >= ox ? 1 : -1) * 12, -26, true);
      }
    }
    if (Math.abs(state.player.y - oy) < 34 && Math.abs(state.player.x - ox) < 130) {
      damageEntity(state.player, 6);
    }
  }

  function performPlayerHitbox(p, rangeX, rangeY, dmg, knockX, knockZ, isKnife = false, stompOnly = false) {
    let hitAny = false;
    const isRage = p.rage >= p.rageGoal;
    for (const k of state.kids) {
      if (!k.alive || k.nohit) continue;
      if (stompOnly && !k.onground && k.z < -8) continue;
      const dx = k.x - p.x;
      const dy = Math.abs(k.y - p.y);
      const inFront = stompOnly ? Math.abs(dx) < rangeX : (p.facing > 0 ? dx > -16 && dx < rangeX : dx < 16 && dx > -rangeX);
      if (inFront && dy < rangeY) {
        hitAny = true;
        k.facing = p.facing > 0 ? -1 : 1;
        damageEntity(k, dmg, p.facing * knockX, knockZ, isRage);
        burstFX(k.x, k.y - 46 + k.z * 0.5, isRage ? 'rageimpact' : 'impact', isRage ? 30 : 22);
        if (isKnife) {
          for (let b = 0; b < 4; b++) {
            addParticle({ x: k.x, y: k.y - 46, vx: p.facing * (3 + Math.random() * 5), vy: -2 - Math.random() * 4, kind: 'blood', size: 6, life: 14 });
          }
        }
      }
    }
    // Check hittable props (propane, trash cans, pelican, balls)
    for (const o of state.objects) {
      if (!o.active || o.heldBy) continue;
      const dx = o.x - p.x;
      const dy = Math.abs(o.y - p.y);
      const inFront = p.facing > 0 ? dx > -10 && dx < rangeX : dx < 10 && dx > -rangeX;
      if (inFront && dy < rangeY) {
        hitAny = true;
        if (o.kind === 'pelican') {
          o.bounceTimer = 24;
          sound.play('sound_bball_bounce', 0.65);
        } else {
          o.vx = p.facing * (o.kind === 'soccerball' || o.kind === 'bball' ? 16 : 11);
          o.vz = -10;
          sound.play('sound_goodsmack1', 0.65);
        }
      }
    }
    if (hitAny) {
      if (isKnife) sound.play('sound_sword1', 0.8);
      else if (knockZ <= -14 || dmg >= p.punchHigh) sound.playRandom(['sound_hardpunch1', 'sound_hardpunch2', 'sound_hardpunch3'], 0.85);
      else sound.playRandom(['sound_goodpunch1', 'sound_goodpunch2', 'sound_goodpunch3', 'sound_goodpunch4'], 0.8);
      addRage(Math.floor(p.rageGoal / 10));
      state.hitStop = Math.max(state.hitStop, isRage ? 2 : 1);
      if (knockZ <= -16 || isRage) state.shake = Math.max(state.shake, 4);
    }
    return hitAny;
  }

  function stepPlayer() {
    const p = state.player;
    if (!p.alive) return;
    p.animTick++;
    if (p.invulnFlash > 0) p.invulnFlash--;

    // Rage decay (god stays permanently maxed!)
    if (state.cfg.version === 'god') {
      p.rage = 1000;
    } else if (p.rage > 0) {
      p.rage = Math.max(0, p.rage - 1);
    }

    // Smoke aura at full rage
    if (p.rage >= p.rageGoal && state.tick % 4 === 0) {
      addParticle({
        x: p.x + (Math.random() - 0.5) * 32,
        y: p.y - 24 - Math.random() * 64,
        vx: (Math.random() - 0.5) * 1.4,
        vy: -2.2,
        kind: 'ragesmoke',
        color: Math.random() < 0.45 ? '#ff7018' : '#2a1a16',
        size: 8 + Math.random() * 6,
        life: 14,
      });
    }

    const left = keys.has('ArrowLeft');
    const right = keys.has('ArrowRight');
    const up = keys.has('ArrowUp');
    const down = keys.has('ArrowDown');
    const aKey = keys.has('KeyA');
    const sKey = keys.has('KeyS');

    // Dash double-tap timers
    if (left) {
      if (p.leftTimer <= 0) { p.leftLast2 = p.leftTimer; p.leftTimer = 1; } else p.leftTimer++;
    } else {
      if (p.leftTimer > 0) { p.leftLast = p.leftTimer; p.leftTimer = 0; } else p.leftTimer--;
    }
    if (right) {
      if (p.rightTimer <= 0) { p.rightLast2 = p.rightTimer; p.rightTimer = 1; } else p.rightTimer++;
    } else {
      if (p.rightTimer > 0) { p.rightLast = p.rightTimer; p.rightTimer = 0; } else p.rightTimer--;
    }

    const speedMult = p.rage >= p.rageGoal ? 1.5 : 1.0;

    // Handling active grabbed enemy
    if (p.grabTarget && p.grabTarget.alive) {
      const gt = p.grabTarget;
      gt.x = p.x + p.facing * 46;
      gt.y = p.y + 3;
      gt.facing = -p.facing;
      gt.state = 'grabbed';
      if (p.state === 'grab' || p.state === 'grabhit1' || p.state === 'grabhit2') {
        if (p.state !== 'grab') {
          p.stateTick++;
          if (p.stateTick >= p.stateDur) { p.state = 'grab'; p.stateTick = 0; }
        }
        if (p.state === 'grab') {
          if (left) { p.facing = -1; p.x = Math.max(state.limitLeft + 30, p.x - p.speedX * 0.45); }
          if (right) { p.facing = 1; p.x = Math.min(state.limitRight - 30, p.x + p.speedX * 0.45); }
          if (up) p.y = Math.max(WORLD_CONSTANTS.LANE_MIN_Y, p.y - p.speedY * 0.45);
          if (down) p.y = Math.min(WORLD_CONSTANTS.LANE_MAX_Y, p.y + p.speedY * 0.45);

          if (aKey && !p.punched1) {
            p.punched1 = true;
            if (left || right) {
              sound.playRandom(['sound_swing2', 'sound_swing3'], 0.7);
              damageEntity(gt, p.punchMedium, p.facing * 15, -14, p.rage >= p.rageGoal);
              p.grabTarget = null;
              p.state = 'throw'; p.stateTick = 0; p.stateDur = 11;
            } else {
              p.grabCounter++;
              sound.playRandom(['sound_goodpunch1', 'sound_goodpunch2'], 0.75);
              damageEntity(gt, p.punchLow, 0, 0, p.rage >= p.rageGoal);
              if (p.grabCounter >= 4) {
                damageEntity(gt, p.punchMedium, p.facing * 12, -12, p.rage >= p.rageGoal);
                p.grabTarget = null;
                p.state = 'throw'; p.stateTick = 0; p.stateDur = 10;
              } else {
                p.state = p.grabCounter % 2 === 1 ? 'grabhit1' : 'grabhit2';
                p.stateTick = 0; p.stateDur = 7;
              }
            }
          }
          if (sKey && !p.punched2) {
            p.punched2 = true;
            if (p.rage >= p.rageGoal && !gt.isBoss) {
              // RAGE SKELETON RIP instant kill!
              sound.play('sound_sword1', 0.9);
              floatingText(gt.x, gt.y - 84, 'RIP!', '#ff3d00', 22);
              damageEntity(gt, 9999, p.facing * 16, -24, true);
              p.grabTarget = null;
              p.state = 'throw2'; p.stateTick = 0; p.stateDur = 12;
            } else {
              sound.play('sound_hardpunch2', 0.85);
              const vyLaunch = up ? -32 : -16;
              const vxLaunch = up ? 2 : 19;
              damageEntity(gt, p.punchHigh, p.facing * vxLaunch, vyLaunch, p.rage >= p.rageGoal);
              p.grabTarget = null;
              p.state = 'throw2'; p.stateTick = 0; p.stateDur = 12;
            }
          }
        }
      }
      if (!aKey) p.punched1 = false;
      if (!sKey) p.punched2 = false;
      return;
    } else if (p.grabTarget && !p.grabTarget.alive) {
      p.grabTarget = null;
    }

    // Active attack animation progression
    if (p.punching || p.state === 'throw' || p.state === 'throw2' || p.state === 'throw_item') {
      p.stateTick++;
      if (p.state === 'dashslam' || p.state === 'dashpunch' || p.state === 'crazy') {
        p.x = Math.max(state.limitLeft + 24, Math.min(state.limitRight - 24, p.x + p.slamSpeed));
        p.slamSpeed *= 0.88;
      }
      if (!p.hitSent && p.stateTick >= Math.max(2, Math.floor(p.stateDur * 0.42))) {
        p.hitSent = true;
        const r = p.state === 'crazy' ? 80 : p.reach;
        if (p.state === 'punch1_1') performPlayerHitbox(p, r, 24, p.punchLow, 2, 0);
        else if (p.state === 'punch1_2') performPlayerHitbox(p, r, 24, p.punchLow, 2, 0);
        else if (p.state === 'punch1_3') performPlayerHitbox(p, r, 24, p.punchLow, 3, 0);
        else if (p.state === 'punch1_4') performPlayerHitbox(p, r + 8, 26, p.punchMedium, 5, -10);
        else if (p.state === 'punch2_1') performPlayerHitbox(p, r + 4, 24, p.punchMedium, 4, 0);
        else if (p.state === 'punch2_2') performPlayerHitbox(p, r + 6, 26, p.punchMedium, 5, 0);
        else if (p.state === 'punch2_3') performPlayerHitbox(p, r + 10, 28, p.punchHigh, 3, 18);
        else if (p.state === 'knife1') performPlayerHitbox(p, r + 10, 26, p.punchMedium, 3, 0, true);
        else if (p.state === 'knife2') performPlayerHitbox(p, r + 12, 26, p.punchHigh, 6, -8, true);
        else if (p.state === 'uppercut') performPlayerHitbox(p, r, 26, p.punchHigh, 1, -24);
        else if (p.state === 'jugglehit1') performPlayerHitbox(p, r + 6, 28, p.punchMedium, 1, -17);
        else if (p.state === 'jugglehit2') performPlayerHitbox(p, r + 8, 28, p.punchHigh, 1, -16);
        else if (p.state === 'jugglehit3') performPlayerHitbox(p, r + 12, 30, p.punchMax, -4, -26);
        else if (p.state === 'dashslam') performPlayerHitbox(p, r + 12, 26, p.punchMedium, 11, -10);
        else if (p.state === 'dashpunch') performPlayerHitbox(p, r + 14, 26, p.punchHigh, 11, -22);
        else if (p.state === 'crazy') performPlayerHitbox(p, 84, 30, p.punchHigh, 11, -18);
        else if (p.state === 'stomp') performPlayerHitbox(p, 44, 24, p.punchLow, 6, 12, false, true);
      }

      // Allow chaining into next combo move near end of active attack
      if (p.stateTick >= p.stateDur) {
        p.punching = false;
        p.state = 'stand';
        p.stateTick = 0;
        p.comboResetTick = 12;
      } else {
        if (!aKey) p.punched1 = false;
        if (!sKey) p.punched2 = false;
        return;
      }
    }

    if (p.comboResetTick > 0) {
      p.comboResetTick--;
      if (p.comboResetTick <= 0) {
        p.punchGroup = 0;
        p.punchNum = 0;
      }
    }

    // Attack inputs (A / S / A+S / pickup / throw item)
    if (p.item) {
      if ((aKey && !p.punched1) || (sKey && !p.punched2)) {
        const it = p.item;
        it.heldBy = null;
        p.item = null;
        p.punched1 = aKey;
        p.punched2 = sKey;
        it.x = p.x + p.facing * 20;
        it.y = p.y;
        it.z = -62;
        if (it.kind === 'bball' && up) {
          // Hoop shot!
          sound.play('sound_bball_swish', 0.8);
          it.vx = p.facing * 12;
          it.vz = -24;
          floatingText(p.x, p.y - 98, 'SWISH!', '#ffcb3a', 18);
        } else if (sKey && up) {
          sound.play('sound_swing1', 0.75);
          it.vx = p.facing * 3;
          it.vz = -26;
        } else if (sKey) {
          sound.play('sound_swing2', 0.8);
          it.vx = p.facing * 17;
          it.vz = -9;
        } else {
          sound.play('sound_swing4', 0.7);
          it.vx = p.facing * 15;
          it.vz = -4;
        }
        p.state = 'throw_item';
        p.stateTick = 0;
        p.stateDur = 10;
        return;
      }
    } else if (aKey && sKey && !p.punched1 && !p.punched2) {
      p.punched1 = true; p.punched2 = true;
      p.punching = true; p.hitSent = false;
      p.punchGroup = 3; p.punchNum = 1;
      p.state = 'uppercut'; p.stateTick = 0; p.stateDur = 11;
      sound.play('sound_swing3', 0.7);
      return;
    } else if (aKey && !p.punched1) {
      p.punched1 = true;
      // Check item pickup first
      const nearObj = state.objects.find((o) => o.active && !o.heldBy && o.grab && Math.abs(o.y - p.y) < 26 && Math.abs(o.x - p.x) < o.w * 0.65 + 24 && o.z > -16);
      if (nearObj) {
        nearObj.heldBy = p;
        p.item = nearObj;
        sound.play('sound_swing5', 0.55);
        return;
      }
      p.punching = true; p.hitSent = false;
      if (p.dashing) {
        p.slamSpeed = p.facing * 14;
        p.punchGroup = 4; p.punchNum = 1;
        p.state = 'dashslam'; p.stateDur = 11;
        p.dashing = false;
        sound.play('sound_swing2', 0.75);
      } else if (p.punchGroup === 5 && p.punchNum === 1) {
        p.punchNum = 2; p.state = 'knife2'; p.stateDur = 10;
        sound.play('sound_sword1', 0.75);
      } else if (state.kids.some((k) => k.alive && k.onground && Math.abs(k.x - p.x) < 42 && Math.abs(k.y - p.y) < 22)) {
        p.state = 'stomp'; p.stateDur = 9;
      } else if (p.punchGroup === 1) {
        if (p.punchNum === 1) { p.punchNum = 2; p.state = 'punch1_2'; p.stateDur = 7; }
        else if (p.punchNum === 2) { p.punchNum = 3; p.state = 'punch1_3'; p.stateDur = 7; }
        else if (p.punchNum === 3) { p.punchNum = 4; p.state = 'punch1_4'; p.stateDur = 9; }
        else { p.punchNum = 1; p.state = 'punch1_1'; p.stateDur = 6; }
        sound.playRandom(['sound_swing4', 'sound_swing5'], 0.65);
      } else {
        p.punchGroup = 1; p.punchNum = 1; p.state = 'punch1_1'; p.stateDur = 6;
        sound.play('sound_swing5', 0.65);
      }
      p.stateTick = 0;
      return;
    } else if (sKey && !p.punched2) {
      p.punched2 = true;
      p.punching = true; p.hitSent = false;
      if (p.dashing) {
        p.slamSpeed = p.facing * 17;
        p.punchGroup = 4; p.punchNum = 2;
        p.state = 'dashpunch'; p.stateDur = 11;
        p.dashing = false;
        sound.play('sound_swing1', 0.8);
      } else if (p.punchGroup === 1 && p.punchNum === 1) {
        p.punchGroup = 5; p.punchNum = 1; p.state = 'knife1'; p.stateDur = 10;
        sound.play('sound_sword1', 0.7);
      } else if (p.punchGroup === 1 && p.punchNum === 4) {
        p.punchGroup = 2; p.punchNum = 20; p.state = 'jugglehit1'; p.stateDur = 9;
      } else if (p.punchGroup === 4 && p.punchNum === 2) {
        p.punchNum = 3; p.state = 'crazy'; p.stateDur = 14; p.slamSpeed = p.facing * 10;
        sound.play('sound_swishtriple', 0.85);
      } else {
        p.punchGroup = 2;
        if (p.punchNum === 1) { p.punchNum = 2; p.state = 'punch2_2'; p.stateDur = 9; }
        else if (p.punchNum === 2) { p.punchNum = 3; p.state = 'punch2_3'; p.stateDur = 11; }
        else if (p.punchNum === 20) { p.punchNum = 21; p.state = 'jugglehit2'; p.stateDur = 9; }
        else if (p.punchNum === 21) { p.punchNum = 22; p.state = 'jugglehit3'; p.stateDur = 11; }
        else { p.punchNum = 1; p.state = 'punch2_1'; p.stateDur = 9; }
        sound.play('sound_swing3', 0.7);
      }
      p.stateTick = 0;
      return;
    }

    if (!aKey) p.punched1 = false;
    if (!sKey) p.punched2 = false;

    // Movement & dash detection (generous double-tap window = 10 frames)
    p.walking = false;
    p.dashing = false;
    const itemSlow = p.item ? 0.55 : 1.0;

    if (left && !right) {
      p.facing = -1;
      const isDash = !p.item && Math.abs(p.leftLast2) < 12 && p.leftLast2 < 0 && p.leftLast > 0 && p.leftLast < 14;
      p.dashing = isDash;
      p.x -= p.speedX * (isDash ? 2.0 : 1.0) * speedMult * itemSlow;
      p.walking = true;
    } else if (right && !left) {
      p.facing = 1;
      const isDash = !p.item && Math.abs(p.rightLast2) < 12 && p.rightLast2 < 0 && p.rightLast > 0 && p.rightLast < 14;
      p.dashing = isDash;
      p.x += p.speedX * (isDash ? 2.0 : 1.0) * speedMult * itemSlow;
      p.walking = true;
    }
    if (up && !down) {
      p.y -= p.speedY * speedMult * itemSlow;
      p.walking = true;
    } else if (down && !up) {
      p.y += p.speedY * speedMult * itemSlow;
      p.walking = true;
    }

    p.x = Math.max(state.limitLeft + 26, Math.min(state.limitRight - 26, p.x));
    p.y = Math.max(WORLD_CONSTANTS.LANE_MIN_Y, Math.min(WORLD_CONSTANTS.LANE_MAX_Y, p.y));
    p.state = p.walking ? (p.dashing ? 'dash' : 'walk') : 'stand';

    // Sandbox crush check
    if (!state.sandcastleCrushed && Math.abs(p.x - WORLD_CONSTANTS.SANDCASTLE.x) < 64 && Math.abs(p.y - WORLD_CONSTANTS.SANDCASTLE.y) < 18) {
      state.sandcastleCrushed = true;
      sound.play('sound_fart_2', 0.85);
      floatingText(WORLD_CONSTANTS.SANDCASTLE.x, WORLD_CONSTANTS.SANDCASTLE.y - 38, 'CRUSHED!', '#ffe082', 16);
      const marcus = state.kids.find((k) => k.nameId === 4 && k.alive);
      if (marcus && marcus.state === 'sandbox') marcus.state = 'sandboxcry';
    }

    // Medkit pickup at CP10
    if (state.medkitActive && !state.medkitTaken && Math.abs(p.x - WORLD_CONSTANTS.MEDKIT.x) < 34 && Math.abs(p.y - WORLD_CONSTANTS.MEDKIT.y) < 22) {
      state.medkitTaken = true;
      p.health = p.healthMax;
      sound.play('sound_corkpop2', 0.9);
      floatingText(p.x, p.y - 80, '+FULL HP', '#7dff7a', 18);
    }

    // Auto-grab / dash bump collision with enemies
    if (!p.item && !p.punching) {
      for (const k of state.kids) {
        if (!k.alive || k.nohit || !k.grab || k.onground || k.z < -8) continue;
        if (Math.abs(k.y - p.y) < 14 && Math.abs(k.x - p.x) < 30) {
          if (p.dashing) {
            damageEntity(k, p.punchLow, p.facing * 9, -13, p.rage >= p.rageGoal);
            sound.play('sound_goodpunch4', 0.8);
            burstFX(k.x, k.y - 45, 'impact', 24);
          } else {
            p.grabTarget = k;
            p.grabCounter = 0;
            k.state = 'grabbed';
            p.state = 'grab';
            p.facing = k.x >= p.x ? 1 : -1;
            break;
          }
        }
      }
    }

    // Camera smoothly follows Me within checkpoint boundaries
    const targetCam = Math.max(state.limitLeft, Math.min(state.limitRight - WORLD_CONSTANTS.WIDTH, p.x - WORLD_CONSTANTS.WIDTH * 0.36));
    state.camX += (targetCam - state.camX) * 0.22;
  }

  function stepKids() {
    const p = state.player;
    for (const k of state.kids) {
      k.animTick++;
      if (k.flashTick > 0) k.flashTick--;
      if (!k.alive) {
        k.removeTimer--;
        continue;
      }

      // If grabbed by player, positioned in stepPlayer
      if (p.grabTarget === k) continue;

      // Air / juggle / bounce physics
      if (k.state === 'juggle1' || k.state === 'bounce1' || k.state === 'bounce2' || k.z < 0) {
        k.x = Math.max(state.limitLeft + 18, Math.min(state.limitRight - 18, k.x + k.vx));
        k.z += k.vz;
        k.vz += WORLD_CONSTANTS.GRAVITY;
        k.rot += (k.vx >= 0 ? 1 : -1) * Math.abs(k.vz) * 0.012;
        if (k.onfire === 2 && state.tick % 2 === 0) {
          addParticle({ x: k.x + (Math.random() - 0.5) * 18, y: k.y + k.z - 22, vx: 0, vy: -2, kind: 'fire', size: 10, life: 10 });
        }
        if (k.z >= 0) {
          k.z = 0;
          k.rot = 0;
          k.bounces++;
          if (Math.abs(k.vz) > 14 && k.bounces < 2) {
            sound.playRandom(['sound_ground3', 'sound_ground4', 'sound_ground5'], 0.72);
            burstFX(k.x, k.y + 4, 'dust', 16);
            k.vz = -Math.floor(k.vz * 0.35);
            k.vx *= 0.65;
            k.state = k.bounces % 2 === 0 ? 'bounce2' : 'bounce1';
          } else {
            sound.play('sound_ground6', 0.68);
            k.state = 'hitground1';
            k.stateTick = 0;
            k.stateDur = 24;
            k.onground = true;
            k.nohit = true;
            k.vx = 0; k.vz = 0;
          }
        }
        continue;
      }

      if (k.state === 'hitground1') {
        k.stateTick++;
        if (k.stateTick >= k.stateDur) {
          k.onground = false;
          k.nohit = false;
          k.onfire = 1;
          k.bounces = 0;
          k.state = 'walk';
        }
        continue;
      }

      if (k.state === 'intro') {
        k.stateTick++;
        if (k.stateTick >= k.stateDur) {
          k.nohit = false;
          k.state = 'walk';
          if (k.isBoss === 1 && k.fodderId) {
            const fd = state.kids.find((x) => x.id === k.fodderId && x.alive);
            if (fd) damageEntity(fd, 999, -10, -18, false);
          }
        }
        continue;
      }

      if (k.state === 'sandbox' || k.state === 'sandboxcry' || k.state === 'swing' || k.state === 'wait') {
        continue;
      }

      // ATV riders sweeping back and forth
      if (k.atv) {
        k.x += k.facing * k.atvSpeed;
        if (k.x > state.limitRight + 220) {
          k.facing = -1;
          k.y = k.atvType === 1 ? p.y : WORLD_CONSTANTS.LANE_MIN_Y + 40 + Math.random() * 240;
        } else if (k.x < state.limitLeft - 220) {
          k.facing = 1;
          k.y = k.atvType === 1 ? p.y : WORLD_CONSTANTS.LANE_MIN_Y + 40 + Math.random() * 240;
        }
        if (Math.abs(k.y - p.y) < 22 && Math.abs(k.x - p.x) < 58 && p.invulnFlash <= 0) {
          sound.play('sound_hardpunch1', 0.85);
          damageEntity(p, 10);
        }
        continue;
      }

      // Boss 1: WILBUR AI
      if (k.isBoss === 1) {
        const dx = p.x - k.x;
        const dy = p.y - k.y;
        k.facing = dx >= 0 ? 1 : -1;
        if (k.state === 'punch1' || k.state === 'punch2') {
          k.stateTick++;
          if (!k.hitSent && k.stateTick === 9) {
            k.hitSent = true;
            if (Math.abs(dx) < 92 && Math.abs(dy) < 22) {
              sound.play('sound_hardpunch3', 0.85);
              damageEntity(p, 10);
            }
          }
          if (k.stateTick >= 18) { k.state = 'walk'; k.stateTick = 0; k.attackCd = 28; }
          continue;
        }
        const dist = Math.hypot(dx, dy) || 1;
        if (dist > 64) {
          k.x += (dx / dist) * 3.2;
          k.y += (dy / dist) * 2.2;
        }
        k.y = Math.max(WORLD_CONSTANTS.LANE_MIN_Y, Math.min(WORLD_CONSTANTS.LANE_MAX_Y, k.y));
        if (k.attackCd > 0) k.attackCd--;
        else if (Math.abs(dx) < 86 && Math.abs(dy) < 18) {
          k.state = Math.random() < 0.45 ? 'punch2' : 'punch1';
          k.stateTick = 0; k.hitSent = false;
        }
        continue;
      }

      // Final Boss 2: SUNCHIPS AI (.357 gunshot + reload, sliding uppercut, <40% HP Crazy Frenzy!)
      if (k.isBoss === 2) {
        if (k.state === 'crazy') {
          k.x += k.crazyVx;
          k.y += k.crazyVy;
          k.facing = k.crazyVx >= 0 ? 1 : -1;
          if (k.x < state.limitLeft + 40 || k.x > state.limitRight - 40) k.crazyVx *= -1;
          if (k.y < WORLD_CONSTANTS.LANE_MIN_Y + 20 || k.y > WORLD_CONSTANTS.LANE_MAX_Y - 20) k.crazyVy *= -1;
          if (Math.abs(k.x - p.x) < 62 && Math.abs(k.y - p.y) < 24 && p.invulnFlash <= 0) {
            sound.play('sound_hardpunch2', 0.85);
            damageEntity(p, 8);
          }
          k.crazyTimer--;
          if (k.crazyTimer <= 0) {
            k.nohit = false;
            k.crazyTimer = 180;
            k.state = 'walk';
          }
          continue;
        }
        if (k.reloading > 0) {
          k.reloading--;
          k.state = 'reload';
          if (k.reloading <= 0) { k.ammo = 2; k.state = 'walk'; }
          continue;
        }
        if (k.state === 'punch2') {
          k.x = Math.max(state.limitLeft + 30, Math.min(state.limitRight - 30, k.x + k.facing * k.slideSpeed));
          k.slideSpeed = Math.max(0, k.slideSpeed - 1);
          k.stateTick++;
          if (!k.hitSent && Math.abs(k.x - p.x) < 72 && Math.abs(k.y - p.y) < 22) {
            k.hitSent = true;
            sound.play('sound_hardpunch1', 0.9);
            damageEntity(p, 8);
          }
          if (k.stateTick >= 18) { k.state = 'walk'; k.stateTick = 0; }
          continue;
        }
        if (k.state === 'jamesshoot') {
          k.stateTick++;
          if (!k.hitSent && k.stateTick === 8) {
            k.hitSent = true;
            sound.play('sound_357mag', 0.9);
            burstFX(k.x + k.facing * 50, k.y - 44, 'fire', 20);
            if (Math.abs(k.y - p.y) < 18 && ((k.facing > 0 && p.x > k.x) || (k.facing < 0 && p.x < k.x))) {
              damageEntity(p, 10);
            }
            k.ammo--;
            if (k.ammo <= 0) { k.reloading = 42; sound.play('sound_reload', 0.8); }
          }
          if (k.stateTick >= 18) { k.state = 'walk'; k.stateTick = 0; }
          continue;
        }
        const dx = p.x - k.x;
        const dy = p.y - k.y;
        k.facing = dx >= 0 ? 1 : -1;
        k.uppercutTimer--;
        k.crazyTimer--;
        k.shotTimer--;
        if (k.crazyTimer <= 0 && k.health < k.healthMax * 0.4) {
          k.nohit = true;
          k.state = 'crazy';
          k.crazyTimer = 110;
          k.crazyVx = 10; k.crazyVy = 6;
          floatingText(k.x, k.y - 96, 'CRAZY FRENZY!', '#ff5722', 20);
          continue;
        }
        if (k.shotTimer <= 0 && Math.abs(dy) < 16 && Math.abs(dx) > 150) {
          k.shotTimer = 85;
          k.state = 'jamesshoot'; k.stateTick = 0; k.hitSent = false;
          continue;
        }
        if (k.uppercutTimer <= 0 && Math.abs(dy) < 18 && Math.abs(dx) < 210) {
          k.uppercutTimer = 64;
          k.slideSpeed = Math.max(8, Math.floor(Math.abs(dx) / 8));
          k.state = 'punch2'; k.stateTick = 0; k.hitSent = false;
          continue;
        }
        const dist = Math.hypot(dx, dy) || 1;
        k.x += (dx / dist) * 3.0;
        k.y = Math.max(WORLD_CONSTANTS.LANE_MIN_Y, Math.min(WORLD_CONSTANTS.LANE_MAX_Y, k.y + (dy / dist) * 2.2));
        continue;
      }

      // James (dart shooter)
      if (k.kidType === 5) {
        if (k.state === 'jamesshoot') {
          k.stateTick++;
          if (!k.hitSent && k.stateTick === 9) {
            k.hitSent = true;
            sound.play('sound_corkpop2', 0.78);
            state.darts.push({ x: k.x + k.facing * 36, y: k.y, z: -42, vx: k.facing * 9.5, vz: -1.4, rot: 0, bounces: 2 });
          }
          if (k.stateTick >= 18) { k.state = 'walk'; k.stateTick = 0; k.shootCd = 65; }
          continue;
        }
        k.shootCd--;
        const dx = p.x - k.x;
        const dy = p.y - k.y;
        k.facing = dx >= 0 ? 1 : -1;
        if (k.shootCd <= 0 && Math.abs(dy) < 18 && Math.abs(dx) > 130) {
          k.state = 'jamesshoot'; k.stateTick = 0; k.hitSent = false;
          continue;
        }
      }

      // Standard wandering kid AI (bounces within checkpoint arena)
      k.state = 'walk';
      k.x += k.speedX;
      k.y += k.speedY;
      k.facing = k.speedX >= 0 ? 1 : -1;
      if (k.x < state.limitLeft + 24) { k.x = state.limitLeft + 24; k.speedX = Math.abs(k.speedX); }
      if (k.x > state.limitRight - 24) { k.x = state.limitRight - 24; k.speedX = -Math.abs(k.speedX); }
      if (k.y < WORLD_CONSTANTS.LANE_MIN_Y + 8) { k.y = WORLD_CONSTANTS.LANE_MIN_Y + 8; k.speedY = Math.abs(k.speedY); }
      if (k.y > WORLD_CONSTANTS.LANE_MAX_Y - 8) { k.y = WORLD_CONSTANTS.LANE_MAX_Y - 8; k.speedY = -Math.abs(k.speedY); }

      // Aggressive kids occasionally swing when aligned
      if (k.kidType === 2 || k.kidType === 4) {
        if (k.attackCd > 0) k.attackCd--;
        else if (Math.abs(k.x - p.x) < 54 && Math.abs(k.y - p.y) < 16 && p.invulnFlash <= 0) {
          k.attackCd = 42;
          sound.play('sound_goodpunch2', 0.65);
          damageEntity(p, 5);
        }
      }
    }
  }

  function stepObjectsAndHazards() {
    for (const o of state.objects) {
      if (!o.active || o.heldBy) continue;
      if (o.bounceTimer > 0) o.bounceTimer--;
      if (o.vx !== 0 || o.vz !== 0 || o.z < 0) {
        o.x += o.vx;
        o.z += o.vz;
        o.vz += WORLD_CONSTANTS.GRAVITY + (o.gravityMod || 0);
        o.rot += o.vx * 0.03;

        // Check flying prop hits kids
        if (Math.abs(o.vx) > 4 || Math.abs(o.vz) > 4) {
          for (const k of state.kids) {
            if (!k.alive || k.nohit) continue;
            if (Math.abs(k.x - o.x) < 38 && Math.abs(k.y - o.y) < 28 && o.z > -120) {
              if (o.explode) {
                o.active = false;
                triggerExplosion(o.x, o.y);
                break;
              } else {
                damageEntity(k, 12, Math.sign(o.vx || 1) * 10, -14, false);
                sound.play('sound_goodsmack2', 0.78);
                o.vx *= -0.35;
                o.vz = -8;
              }
            }
          }
        }
        if (!o.active) continue;

        if (o.z >= 0) {
          o.z = 0;
          if (o.explode && Math.abs(o.vz) > 6) {
            o.active = false;
            triggerExplosion(o.x, o.y);
          } else if (Math.abs(o.vz) > 8 && (o.kind === 'soccerball' || o.kind === 'bball')) {
            sound.play('sound_bball_bounce', 0.65);
            o.vz = -o.vz * 0.52;
            o.vx *= 0.82;
          } else {
            o.vx = 0; o.vz = 0; o.rot = 0;
          }
        }
      }
      // Soccer goals celebrate
      if (o.kind === 'soccerball' && state.checkpoint === 3) {
        const sf = WORLD_CONSTANTS.SOCCER_FIELD;
        if (o.x < sf.goalLeftX || o.x > sf.goalRightX) {
          floatingText(o.x, o.y - 60, 'GOAL!', '#ffeb3b', 22);
          sound.play('sound_advance', 0.8);
          o.x = sf.x; o.y = sf.y + 5; o.vx = 0; o.vz = 0;
        }
      }
    }

    // Darts
    for (let i = state.darts.length - 1; i >= 0; i--) {
      const d = state.darts[i];
      d.x += d.vx;
      d.z += d.vz;
      d.vz += 0.22;
      if (Math.abs(d.x - state.player.x) < 30 && Math.abs(d.y - state.player.y) < 14 && d.z > -68) {
        sound.play('sound_goodsmack1', 0.7);
        damageEntity(state.player, 5);
        state.darts.splice(i, 1);
        continue;
      }
      if (d.z >= 0) state.darts.splice(i, 1);
    }

    // UPS truck driving hazard in CP4
    if (state.upsActive) {
      state.upsTimer--;
      if (!state.upsTruck.active && state.upsTimer <= 0) {
        state.upsTruck = { active: true, x: WORLD_CONSTANTS.UPS_TRUCK.x, y: 120, vy: 5 };
        sound.play('sound_trucks_moving', 0.65);
      }
      if (state.upsTruck.active) {
        state.upsTruck.y += state.upsTruck.vy;
        state.upsTruck.vy += 0.4;
        if (Math.abs(state.upsTruck.x - state.player.x) < 68 && Math.abs(state.upsTruck.y - state.player.y) < 42) {
          sound.play('sound_hardpunch3', 0.9);
          damageEntity(state.player, 10);
        }
        if (state.upsTruck.y > 540) {
          state.upsTruck.active = false;
          state.upsTimer = 180;
        }
      }
    }

    // Jeep pull-away after player steps right in CP0
    if (state.jeep.active && state.mode === 'playing') {
      state.jeep.tick++;
      if (state.jeep.tick > 90 || state.player.x > -420) {
        state.jeep.x -= 6.5;
        if (state.jeep.x < state.limitLeft - 300) state.jeep.active = false;
      }
    }
  }

  function stepParticles() {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx || 0;
      pt.y += pt.vy || 0;
      pt.life--;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  function updateTick() {
    state.tick++;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - 0.85);
    if (state.flashAlpha > 0) state.flashAlpha = Math.max(0, state.flashAlpha - 0.06);
    if (state.goArrowTimer > 0) state.goArrowTimer--;
    if (state.comboTimer > 0) {
      state.comboTimer--;
      if (state.comboTimer <= 0) state.comboCount = 0;
    }

    if (state.mode !== 'playing') return;
    if (state.hitStop > 0) {
      state.hitStop--;
      return;
    }
    stepPlayer();
    stepKids();
    stepObjectsAndHazards();
    stepParticles();
  }

  const onKeyDown = (e) => {
    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) e.preventDefault();
    if (code === 'KeyP' || code === 'Escape') {
      if (state.mode === 'playing' || state.mode === 'paused') {
        togglePause();
        return;
      }
    }
    if (code === 'Enter' || code === 'Space') {
      if (state.mode === 'title') { resetGame(0, true); return; }
      if (state.mode === 'gameover' || state.mode === 'ending') { resetGame(0, true); return; }
    }
    sound.ensureCtx();
    keys.add(code);
  };
  const onKeyUp = (e) => { keys.delete(e.code); };

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);

  // Boot: Invincible Edition skips Title straight into jeep drop-off!
  if (cfg.skipTitle) {
    resetGame(0, true);
  } else {
    openTitle();
  }

  // Fixed 30Hz game loop matching SWF framerate
  const STEP_MS = 1000 / WORLD_CONSTANTS.FPS;
  let lastTs = performance.now();
  let acc = 0;
  function loop(ts) {
    const dt = Math.min(100, ts - lastTs);
    lastTs = ts;
    acc += dt;
    while (acc >= STEP_MS) {
      updateTick();
      acc -= STEP_MS;
    }
    renderer.drawFrame(state);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return {
    sound,
    state,
    jumpToCheckpoint: (cp) => resetGame(cp, false),
    restart: () => resetGame(0, true),
    togglePause,
  };
}

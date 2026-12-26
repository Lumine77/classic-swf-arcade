/**
 * Gun Mayhem 1 / 2 / Redux core entities, 35Hz physics simulation,
 * game modes (LMS, 1-Hit 1-Kill, TDM, Gun Game, Gun Game REVERSED,
 * Jetpacks, Duck Survival / SURVIVAL, GM2 Break-the-Targets,
 * GMR Domination Flags), Mirror Map, 13 crate-weapon toggles,
 * Redux Secondary/Special attack, and multi-tier AI.
 */
import {
  GUN_GAME_ORDER_GM1,
  computeMaxAmmo,
  fireSecondaryWeapon,
  fireWeapon,
  getRandomCrateWeapon,
  getWeaponById,
} from './weapons.js';

export const PLAYER_COLORS = [
  '#f0cfa8', '#d9a476', '#a8744f', '#f4d9c0', '#70b88f',
  '#5ba8d6', '#e07a5f', '#c9d2dc', '#e6b85c', '#58b8a8',
];
export const SHIRT_COLORS = [
  '#d9432b', '#2e7bb8', '#3da66b', '#e09a2c', '#3d4856',
  '#d97236', '#c2485c', '#368a85', '#7e8c9c', '#202630',
  '#b83227', '#4e7a48',
];
export const HAT_NAMES = [
  'NONE', 'BEANIE', 'CAP', 'SANTA', 'HELMET', 'FEDORA', 'BANDANA',
  'CAVEMAN', 'COWBOY', 'CONE', 'SENSEI', 'TOPHAT', 'BERET',
  'CROWN', 'VIKING', 'PIRATE', 'SHADES', 'BUNNY',
];

export const DEFAULT_KEYS_GM1 = [
  { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', shoot: 'BracketLeft', shootAlt: 'KeyZ', nade: 'BracketRight', nadeAlt: 'KeyX' },
  { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', shoot: 'KeyT', nade: 'KeyY' },
  { up: 'NumpadDivide', left: 'Numpad7', down: 'Numpad8', right: 'Numpad9', shoot: 'NumpadMultiply', nade: 'NumpadSubtract' },
  { up: 'Numpad5', left: 'Numpad1', down: 'Numpad2', right: 'Numpad3', shoot: 'Numpad0', nade: 'NumpadDecimal' },
];

export const DEFAULT_KEYS_GM2 = [
  { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', shoot: 'KeyZ', shootAlt: 'BracketLeft', nade: 'KeyX', nadeAlt: 'BracketRight' },
  { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', shoot: 'KeyT', nade: 'KeyY' },
  { up: 'NumpadDivide', left: 'Numpad7', down: 'Numpad8', right: 'Numpad9', shoot: 'NumpadMultiply', nade: 'NumpadSubtract' },
  { up: 'Numpad5', left: 'Numpad1', down: 'Numpad2', right: 'Numpad3', shoot: 'Numpad0', nade: 'NumpadDecimal' },
];

export const DEFAULT_KEYS_GMR = [
  { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', shoot: 'KeyZ', nade: 'KeyX', drop: 'Backslash' },
  { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', shoot: 'KeyT', nade: 'KeyY', drop: 'KeyU' },
  { up: 'NumpadDivide', left: 'Numpad7', down: 'Numpad8', right: 'Numpad9', shoot: 'NumpadMultiply', nade: 'NumpadSubtract', drop: 'NumpadAdd' },
  { up: 'Numpad5', left: 'Numpad1', down: 'Numpad2', right: 'Numpad3', shoot: 'Numpad0', nade: 'NumpadDecimal', drop: 'Enter' },
];

// Keep backwards alias for any imports
export const DEFAULT_KEYS_GM12 = DEFAULT_KEYS_GM1;

export class Fighter {
  constructor(opts, data, mode) {
    this.id = opts.id;
    this.name = opts.name || `P${opts.id}`;
    this.isAI = !!opts.isAI;
    this.aiLevel = opts.aiLevel || 'moderate';
    this.isZombie = !!opts.isZombie;
    this.team = opts.team ?? opts.id;
    this.color = opts.color || PLAYER_COLORS[(opts.id - 1) % PLAYER_COLORS.length];
    this.shirt = opts.shirt || SHIRT_COLORS[(opts.id - 1) % SHIRT_COLORS.length];
    this.hat = opts.hat ?? 1;
    this.perk = opts.perk ?? (data.version === 'redux' ? 1 : 0);
    this.defaultGunId = opts.gunId || 1;
    this.lives = opts.lives ?? 5;
    this.maxLives = this.lives;
    this.hp = 100;
    this.maxHp = 100;
    this.x = opts.x ?? 450;
    this.y = opts.y ?? 100;
    this.vx = 0;
    this.vy = 0;
    this.facing = opts.facing ?? (opts.id % 2 === 1 ? 1 : -1);
    this.grounded = false;
    this.jumpNum = 2;
    this.maxJumps = (data.version === 'redux' ? this.perk === 2 : this.perk === 3) ? 3 : 2;
    this.jumpHeld = false;
    this.downHeld = false;
    this.dropTimer = 0;
    this.nadeHeld = false;
    this.nadePower = 0;
    this.dropHeld = false;
    this.nadeAmmo = (mode === 4 || mode === 6 || mode === 2) ? 0 : 3 + (data.version !== 'redux' && this.perk === 8 ? 2 : 0);
    this.fireCooldown = 0;
    this.specialCooldown = 0;
    this.specialMax = 45;
    this.kickAnim = 0;
    this.walkPhase = 0;
    this.meleeTimer = 0;
    this.meleeType = '';
    this.umbrellaTimer = 0;
    this.hitByKnives = 0;
    this.stealthed = false;
    this.stunTimer = 0;
    this.scale = this.isZombie ? 0.92 : 1.0;

    // Powerup timers (GM1/GM2)
    this.shieldTimer = 0;
    this.invisTimer = 0;
    this.speedTimer = 0;
    this.miniTimer = 0;
    this.jetFuel = (opts.aiLevel === 'jetpack' || (data.version === '2' && mode === 7)) ? 100 : 0;

    // Stats
    this.kills = 0;
    this.deaths = 0;
    this.shotsFired = 0;
    this.hitsLanded = 0;
    this.flagsCaptured = 0;
    this.gunLevel = 0;
    this.lastHitBy = null;
    this.lastHitById = 0;
    this.lastHitTimer = 0;
    this.hitCombo = 0;
    this.hitComboTimer = 0;
    this.dead = false;
    this.invulnTimer = 45;
    this.hurtFlash = 0;

    this.weapon = null;
    this.ammo = 9999;
    this.equip(getWeaponById(data, this.defaultGunId), data, mode);
    if (data.version === 'redux' && this.perk === 5) {
      this.equip(getRandomCrateWeapon(data), data, mode);
    }
  }

  equip(wep, data, mode) {
    this.weapon = wep;
    this.ammo = computeMaxAmmo(wep, this.perk, mode ?? 1, data.version === 'redux');
    this.fireCooldown = Math.min(this.fireCooldown, 6);
  }
}

export class GameWorld {
  constructor(data, config, sound) {
    this.data = data;
    this.isRedux = data.version === 'redux';
    this.sound = sound;
    this.w = data.width;
    this.h = data.height;
    this.phys = data.physics;
    this.mirrorMap = !!config.mirrorMap && this.isRedux;
    const baseMap = data.maps.find((m) => m.id === config.mapId) || data.maps[0];
    this.map = this._prepareMap(baseMap, this.mirrorMap);
    this.mode = config.mode || 1;
    this.isReversedGunGame = !this.isRedux && this.mode === 6;
    this.isJetpackMode = !this.isRedux && data.version === '2' && this.mode === 7;
    this.teamGame = config.teamGame ?? (this.isRedux ? this.mode === 2 : this.mode === 3);
    this.isDomination = this.isRedux && this.mode === 3;
    this.isChallenge = !!config.challenge;
    this.challenge = config.challenge || null;
    this.isMenuDemo = !!config.isMenuDemo;
    this.isTestRange = !!config.isTestRange;
    this.campaign = config.campaign || null;
    this.crateOn = !!config.crates;
    this.powerupOn = !!config.powerups && !this.isRedux && this.mode !== 4 && this.mode !== 6 && this.mode !== 5;
    this.pointsToWin = config.pointsToWin || (this.campaign?.points ?? 5);
    this.enabledCrateGuns = config.enabledCrateGuns instanceof Set
      ? config.enabledCrateGuns
      : Array.isArray(config.enabledCrateGuns)
        ? new Set(config.enabledCrateGuns)
        : null;

    this.players = [];
    this.projectiles = [];
    this.grenades = [];
    this.crates = [];
    this.powerups = [];
    this.particles = [];
    this.tracers = [];
    this.slashArcs = [];
    this.floatingTexts = [];
    this.targets = [];
    this.activeFlag = null;

    this.crateTimer = 180;
    this.powerupTimer = 260;
    this.dynamiteTimer = 0;
    this.zombieWave = 0;
    this.zombieRemaining = 0;
    this.zombieTimer = 0;
    this.flagRespawnTimer = 20;
    this.mysteryBoxState = this.map.mysteryBox ? { open: false, timer: 0, gun: null } : null;

    this.camX = this.w / 2;
    this.camY = this.h / 2;
    this.camZoom = 1;
    this.shake = 0;
    this.elapsedFrames = 0;
    this.winner = null;
    this.winTeam = null;
    this.matchEnded = false;
    this.endCountdown = 0;
    this.paused = false;
    this.killFeed = [];

    this._spawnInitialFighters(config.slots || []);
    if (this.mode === 5 && !this.isRedux) this._nextZombieWave();
    if (this.isChallenge) this._spawnChallengeTargets();
    if (this.isDomination) this._spawnFlag();
  }

  _prepareMap(baseMap, mirror) {
    if (!mirror) return baseMap;
    return {
      ...baseMap,
      platforms: baseMap.platforms.map((pl) => ({ ...pl, x: this.w - pl.x - pl.w })),
      flags: (baseMap.flags || []).map((fl) => ({ ...fl, x: this.w - fl.x })),
      spawnRect: baseMap.spawnRect ? [this.w - baseMap.spawnRect[0] - baseMap.spawnRect[2], baseMap.spawnRect[1], baseMap.spawnRect[2], baseMap.spawnRect[3]] : null,
      crateRect: baseMap.crateRect ? [this.w - baseMap.crateRect[0] - baseMap.crateRect[2], baseMap.crateRect[1], baseMap.crateRect[2], baseMap.crateRect[3]] : null,
      mysteryBox: baseMap.mysteryBox ? [this.w - baseMap.mysteryBox[0], baseMap.mysteryBox[1]] : null,
    };
  }

  _pickSpawnX() {
    const sr = this.map.spawnRect || [180, 120, this.w - 360, 40];
    return Math.max(80, Math.min(this.w - 80, sr[0] + Math.random() * Math.max(80, sr[2])));
  }

  _spawnInitialFighters(slots) {
    const plats = this.map.platforms;
    const midY = plats.length ? Math.min(...plats.map((p) => p.y)) - 80 : 120;
    slots.forEach((s, idx) => {
      const f = new Fighter({
        ...s,
        id: s.id ?? idx + 1,
        x: this._pickSpawnX(),
        y: Math.max(40, midY - idx * 24),
        lives: (this.mode === 4 || this.mode === 6) ? 9999 : this.isChallenge || this.isDomination ? 99 : (s.lives ?? 5),
      }, this.data, this.mode);
      if (this.mode === 4) {
        f.gunLevel = 0;
        f.equip(getWeaponById(this.data, GUN_GAME_ORDER_GM1[0]), this.data, this.mode);
      } else if (this.mode === 6) {
        f.gunLevel = GUN_GAME_ORDER_GM1.length - 1;
        f.equip(getWeaponById(this.data, GUN_GAME_ORDER_GM1[f.gunLevel]), this.data, this.mode);
      }
      this.players.push(f);
    });
    if (this.players.length >= 2 && plats.length) {
      const basePlat = plats.reduce((a, b) => (a.w > b.w ? a : b));
      const span = Math.max(120, Math.min(basePlat.w - 80, 520));
      const cx = basePlat.x + basePlat.w / 2;
      this.players.forEach((p, i) => {
        const t = this.players.length === 1 ? 0.5 : i / (this.players.length - 1);
        p.x = Math.max(50, Math.min(this.w - 50, cx - span / 2 + t * span));
        p.y = basePlat.y - 42;
        p.facing = p.x < this.w / 2 ? 1 : -1;
      });
    }
  }

  _spawnChallengeTargets() {
    this.targets = [];
    const plats = this.map.platforms;
    const count = 10;
    for (let i = 0; i < count; i++) {
      const pl = plats[i % plats.length] || { x: 120, y: 380, w: 300 };
      const tx = Math.max(60, Math.min(this.w - 60, pl.x + 28 + Math.random() * Math.max(20, pl.w - 56)));
      const ty = Math.max(70, pl.y - 26 - (i % 3) * 28);
      this.targets.push({ id: i + 1, x: tx, y: ty, r: 20, dead: false, phase: Math.random() * Math.PI * 2 });
    }
  }

  destroyTarget(tg) {
    if (tg.dead) return;
    tg.dead = true;
    this.sound.play('hit1', 0.85);
    this.spawnBurst(tg.x, tg.y, '#e84836', 12);
    this.spawnFloatingText(tg.x, tg.y - 18, 'HIT!', '#f4c842');
    const left = this.targets.filter((t) => !t.dead).length;
    if (left === 0 && !this.matchEnded) {
      this.matchEnded = true;
      this.winner = this.players[0];
      this.sound.play('ding', 0.9);
    }
  }

  _spawnFlag() {
    const flags = this.map.flags && this.map.flags.length
      ? this.map.flags
      : this.map.platforms.slice(0, 3).map((p, i) => ({ id: `flag${i + 1}`, x: p.x + p.w / 2, y: p.y }));
    const pick = flags[Math.floor(Math.random() * flags.length)];
    let fy = pick.y;
    for (const pl of this.map.platforms) {
      if (pick.x >= pl.x && pick.x <= pl.x + pl.w && pl.y >= pick.y - 45 && pl.y <= pick.y + 80) {
        fy = pl.y;
        break;
      }
    }
    this.activeFlag = { x: Math.max(70, Math.min(this.w - 70, pick.x)), y: Math.max(90, Math.min(this.h - 40, fy)), owner: null, pct: 0, radius: 180 };
  }

  _nextZombieWave() {
    this.zombieWave += 1;
    this.zombieRemaining = this.zombieWave * 5;
    this.spawnFloatingText(this.w / 2, 120, `WAVE ${this.zombieWave}`, '#6ce088', 2.2);
  }

  spawnFloatingText(x, y, text, color = '#fff', scale = 1.0) {
    this.floatingTexts.push({ x, y, vy: -1.1, text, color, life: 56, maxLife: 56, scale });
  }

  spawnBurst(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.8 + Math.random() * 5.2;
      this.particles.push({
        kind: 'spark', x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 1.2,
        size: 3 + Math.random() * 4, life: 16 + Math.floor(Math.random() * 14), maxLife: 30, color,
      });
    }
  }

  applyHit(victim, attacker, kx, ky, damage, isExplosive, isKnife = false, stunFrames = 0) {
    if (victim.dead) return;
    if (attacker && attacker.id === victim.id && !isExplosive) return;
    const shieldMul = victim.shieldTimer > 0 ? 0.33 : (!this.isRedux && victim.perk === 6 ? 0.65 : 1.0);
    const dmgScale = this.isRedux ? (1 + victim.hitByKnives * 0.5) : 1.0;

    if (this.isRedux) {
      victim.stealthed = false;
      victim.hp -= damage * dmgScale * shieldMul;
      victim.vx += kx * shieldMul * 0.62;
      victim.vy += ky * shieldMul * 0.48;
      if (isKnife) victim.hitByKnives = Math.min(5, victim.hitByKnives + 1);
      if (stunFrames > 0) victim.stunTimer = Math.max(victim.stunTimer, stunFrames);
      if (victim.hp <= 0) {
        this.spawnExplosion(victim.x, victim.y - 20, 120, 0, victim, attacker);
        this.spawnFloatingText(victim.x, victim.y - 52, 'KABOOM!', '#ff9642', 1.6);
        victim.lastHitBy = attacker ? attacker.name : victim.lastHitBy;
        victim.lastHitById = attacker ? attacker.id : victim.lastHitById;
        this.killFighter(victim);
        return;
      }
    } else {
      const hitMul = this.mode === 2 ? 2.4 : 1.0;
      victim.vx += kx * shieldMul * hitMul;
      victim.vy += ky * shieldMul * 0.55;
      if (this.mode === 2 && damage >= 12) {
        this.spawnFloatingText(victim.x, victim.y - 50, '1-HIT KO!', '#ff5f45', 1.2);
        victim.lastHitBy = attacker ? attacker.name : null;
        victim.lastHitById = attacker ? attacker.id : 0;
        this.killFighter(victim);
        return;
      }
    }

    victim.hurtFlash = 6;
    victim.hitCombo += 1;
    victim.hitComboTimer = 40;
    if (attacker && attacker.id !== victim.id) {
      victim.lastHitBy = attacker.name;
      victim.lastHitById = attacker.id;
      victim.lastHitTimer = 140;
      attacker.hitsLanded += 1;
    }
    this.spawnBurst(victim.x, victim.y - 24, victim.isZombie ? '#63c971' : '#d93829', 4);
    if (victim.hitCombo >= 3 && !this.isRedux) {
      this.spawnFloatingText(victim.x, victim.y - 58, `${victim.hitCombo} HIT!`, '#f4c842', 0.95);
    }
  }

  spawnExplosion(x, y, radius, damage, skipVictim, owner) {
    this.shake = Math.min(16, this.shake + 9);
    this.sound.play('explosion1', 0.85);
    this.particles.push({ kind: 'ring', x, y, vx: 0, vy: 0, size: radius, life: 14, maxLife: 14, color: '#ffae42' });
    this.spawnBurst(x, y, '#ff7b29', 16);
    this.spawnBurst(x, y, '#ffe596', 8);

    if (damage <= 0) return;
    for (const p of this.players) {
      if (p.dead || p === skipVictim) continue;
      if (this.teamGame && owner && p.team === owner.team && p.id !== owner.id) continue;
      const dx = p.x - x;
      const dy = p.y - 22 - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius) {
        const t = 1 - dist / radius;
        const nx = dist > 1 ? dx / dist : (Math.random() - 0.5);
        const ny = dist > 1 ? dy / dist : -1;
        this.applyHit(p, owner, nx * (20 + 28 * t), -8 - 14 * t, damage * (0.45 + 0.55 * t), true);
      }
    }
  }

  killFighter(p) {
    if (p.dead) return;
    p.deaths += 1;
    p.lives = Math.max(0, p.lives - 1);
    this.sound.play('die1', 0.75);
    const killer = p.lastHitById ? this.players.find((x) => x.id === p.lastHitById) : null;
    if (killer && killer.id !== p.id) {
      killer.kills += 1;
      this.killFeed.unshift({ text: `${killer.name} killed ${p.name}`, life: 140 });
      if (this.mode === 4) {
        killer.gunLevel += 1;
        if (killer.gunLevel >= GUN_GAME_ORDER_GM1.length) {
          this.matchEnded = true;
          this.winner = killer;
          this.spawnFloatingText(killer.x, killer.y - 68, 'GUN GAME WINNER!', '#f4c842', 1.5);
        } else {
          killer.equip(getWeaponById(this.data, GUN_GAME_ORDER_GM1[killer.gunLevel]), this.data, this.mode);
          this.spawnFloatingText(killer.x, killer.y - 62, `LVL ${killer.gunLevel + 1}`, '#64dfd8');
        }
      } else if (this.mode === 6) {
        killer.gunLevel -= 1;
        if (killer.gunLevel < 0) {
          this.matchEnded = true;
          this.winner = killer;
          this.spawnFloatingText(killer.x, killer.y - 68, 'REVERSED WINNER!', '#f4c842', 1.5);
        } else {
          killer.equip(getWeaponById(this.data, GUN_GAME_ORDER_GM1[killer.gunLevel]), this.data, this.mode);
          this.spawnFloatingText(killer.x, killer.y - 62, `LVL ${killer.gunLevel + 1}`, '#64dfd8');
        }
      }
    } else if (!p.isZombie) {
      this.killFeed.unshift({ text: `${p.name} committed suicide.`, life: 140 });
    }
    if (this.killFeed.length > 4) this.killFeed.pop();

    if (p.isZombie) {
      p.dead = true;
      this.zombieRemaining = Math.max(0, this.zombieRemaining - 1);
      return;
    }

    if (p.lives <= 0 && !this.isMenuDemo && !this.isTestRange) {
      p.dead = true;
      this._checkWinCondition();
    } else {
      p.x = this._pickSpawnX();
      p.y = this.isRedux ? -120 : -60;
      p.vx = 0;
      p.vy = 0;
      p.hp = p.maxHp;
      p.hitByKnives = 0;
      p.stealthed = false;
      p.stunTimer = 0;
      p.specialCooldown = 0;
      p.invulnTimer = 55;
      p.lastHitBy = null;
      p.lastHitById = 0;
      if (this.isJetpackMode) p.jetFuel = 100;
      p.nadeAmmo = Math.max(p.nadeAmmo, (this.mode === 2 || this.mode === 4 || this.mode === 6) ? 0 : 2);
      if (this.mode !== 4 && this.mode !== 6) {
        p.equip(getWeaponById(this.data, p.defaultGunId), this.data, this.mode);
        if (this.isRedux && p.perk === 5) p.equip(getRandomCrateWeapon(this.data, this.enabledCrateGuns), this.data, this.mode);
      }
    }
  }

  _checkWinCondition() {
    if (this.matchEnded || this.isMenuDemo || this.isTestRange || this.isChallenge) return;
    const alive = this.players.filter((p) => !p.dead && !p.isZombie);
    if (this.mode === 5 && !this.isRedux) {
      if (alive.length === 0) {
        this.matchEnded = true;
        this.winner = null;
      }
      return;
    }
    if (this.teamGame) {
      const teams = [...new Set(alive.map((p) => p.team))];
      if (teams.length <= 1) {
        this.matchEnded = true;
        this.winTeam = teams[0] ?? 1;
        this.winner = alive[0] || null;
      }
      return;
    }
    if (alive.length <= 1) {
      this.matchEnded = true;
      this.winner = alive[0] || null;
    }
  }

  step(keysDown, keyBindings) {
    if (this.paused) return;
    this.elapsedFrames += 1;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 0.85);

    if (this.matchEnded) {
      this.endCountdown += 1;
      if (this.winner) {
        this.camX += (this.winner.x - this.camX) * 0.14;
        this.camY += (this.winner.y - 26 - this.camY) * 0.14;
        this.camZoom += (1.65 - this.camZoom) * 0.08;
      }
    }

    // Crate drops (weapon bags in Redux)
    if (this.crateOn && !this.isMenuDemo && !this.isTestRange && !this.isChallenge && this.mode !== 4 && this.mode !== 6 && !this.matchEnded) {
      this.crateTimer += 1;
      if (this.crateTimer >= 360 && this.crates.length < 2) {
        this.crateTimer = 0;
        const cr = this.map.crateRect || [140, 40, this.w - 280, 40];
        this.crates.push({
          x: Math.max(80, Math.min(this.w - 80, cr[0] + Math.random() * Math.max(120, cr[2]))),
          y: -40, vy: 2.3, landed: false, life: 600,
        });
      }
    } else if (this.isMenuDemo && this.crates.length === 0) {
      this.crateTimer += 1;
      if (this.crateTimer >= 260) {
        this.crateTimer = 0;
        this.crates.push({ x: 160 + Math.random() * (this.w - 320), y: -40, vy: 2.3, landed: false, life: 450 });
      }
    }

    // GM1/2 Powerups
    if (this.powerupOn && !this.matchEnded) {
      this.powerupTimer += 1;
      if (this.powerupTimer >= 560 && this.powerups.length < 2) {
        this.powerupTimer = 0;
        const pl = this.map.platforms[Math.floor(Math.random() * this.map.platforms.length)];
        if (pl) {
          this.powerups.push({
            x: pl.x + 28 + Math.random() * Math.max(20, pl.w - 56),
            y: pl.y - 26,
            kind: Math.floor(Math.random() * 6),
            life: 520,
          });
        }
      }
    }

    // Dojo falling dynamite (GM1 campaign stage 5)
    if (this.campaign && this.data.version === '1' && this.campaign.id === 5 && !this.matchEnded) {
      this.dynamiteTimer += 1;
      if (this.dynamiteTimer >= 95) {
        this.dynamiteTimer = 0;
        this.grenades.push({
          x: 120 + Math.random() * (this.w - 240), y: -30, vx: (Math.random() - 0.5) * 3, vy: 2,
          ownerId: 0, ownerName: 'STAGE', team: -1, fuse: 75, radius: 105, damage: 28, knockback: 26, kind: 'nade',
        });
      }
    }

    // Duck Survival / SURVIVAL waves
    if (this.mode === 5 && !this.isRedux && !this.matchEnded) {
      this.zombieTimer += 1;
      const aliveZ = this.players.filter((p) => p.isZombie && !p.dead).length;
      if (this.zombieRemaining > aliveZ && this.zombieTimer >= Math.max(26, 60 - this.zombieWave * 2) && aliveZ < 4 + this.zombieWave) {
        this.zombieTimer = 0;
        const z = new Fighter({
          id: 100 + this.elapsedFrames, name: 'Duck', isAI: true, isZombie: true,
          aiLevel: 'easy', team: 99, color: '#6ea862', shirt: '#384534', hat: 0, gunId: 1,
          x: this._pickSpawnX(), y: -40, lives: 1,
        }, this.data, 1);
        this.players.push(z);
      } else if (this.zombieRemaining <= 0) {
        this._nextZombieWave();
      }
    }

    if (this.mysteryBoxState && this.mysteryBoxState.open) {
      this.mysteryBoxState.timer -= 1;
      if (this.mysteryBoxState.timer <= 0) this.mysteryBoxState.open = false;
    }

    for (const p of this.players) {
      if (p.dead) continue;
      this._stepFighter(p, keysDown, keyBindings);
    }

    if (this.isDomination && !this.matchEnded) {
      this._stepFlag();
    }

    this._stepProjectiles();
    this._stepGrenades();
    this._stepCrates();
    this._stepPowerups();
    this._stepEffects();

    if (!this.matchEnded) {
      const alive = this.players.filter((p) => !p.dead && !p.isZombie);
      if (alive.length) {
        const minX = Math.max(-60, Math.min(...alive.map((p) => p.x)));
        const maxX = Math.min(this.w + 60, Math.max(...alive.map((p) => p.x)));
        const minY = Math.max(40, Math.min(...alive.map((p) => p.y)));
        const maxY = Math.min(this.h - 40, Math.max(...alive.map((p) => p.y)));
        const tx = Math.max(this.w * 0.42, Math.min(this.w * 0.58, (minX + maxX) / 2));
        const ty = Math.max(this.h * 0.44, Math.min(this.h * 0.56, (minY + maxY) / 2));
        this.camX += (tx - this.camX) * 0.1;
        this.camY += (ty - this.camY) * 0.1;
        this.camZoom += (1.0 - this.camZoom) * 0.1;
      }
    }

    if (this.players.length > 20) this.players = this.players.filter((p) => !(p.isZombie && p.dead));
    this.killFeed.forEach((k) => (k.life -= 1));
    this.killFeed = this.killFeed.filter((k) => k.life > 0);
  }

  _readInputs(p, keysDown, keyBindings) {
    if (p.isAI) return this._computeAI(p);
    const kb = keyBindings[p.id - 1] || DEFAULT_KEYS_GM1[0];
    const has = (code) => !!code && keysDown.has(code);
    return {
      left: has(kb.left),
      right: has(kb.right),
      up: has(kb.up),
      down: has(kb.down),
      shoot: has(kb.shoot) || has(kb.shootAlt),
      nade: has(kb.nade) || has(kb.nadeAlt),
      drop: has(kb.drop),
    };
  }

  _computeAI(p) {
    const out = { left: false, right: false, up: false, down: false, shoot: false, nade: false, drop: false };
    const lowest = this.map.lowestY || (this.h - 100);
    const onAnyPlat = this.map.platforms.some((pl) => p.x >= pl.x - 10 && p.x <= pl.x + pl.w + 10);
    if (!onAnyPlat || p.y > lowest + 35) {
      const center = this.w / 2;
      if (p.x < center - 20) out.right = true;
      else if (p.x > center + 20) out.left = true;
      if (p.vy > -1 && (this.elapsedFrames % 6 < 3)) out.up = true;
      return out;
    }

    const enemies = this.players.filter((e) => !e.dead && e.id !== p.id && (!this.teamGame || e.team !== p.team));
    if (!enemies.length) return out;
    enemies.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    const target = enemies[0];
    const dx = target.x - p.x;
    const dy = target.y - p.y;

    if (this.isDomination && this.activeFlag && Math.random() < 0.65) {
      const fdx = this.activeFlag.x - p.x;
      const fdy = this.activeFlag.y - p.y;
      if (Math.abs(fdx) > 36) {
        if (fdx < 0) out.left = true;
        else out.right = true;
      }
      if (fdy < -50 && p.grounded) out.up = true;
      if (Math.abs(dx) < 360 && Math.abs(dy) < 48) {
        p.facing = dx >= 0 ? 1 : -1;
        out.shoot = true;
      }
      return out;
    }

    const desiredDist = p.isZombie || (this.isRedux && (p.weapon.proj === 'katana' || p.weapon.proj === 'bat')) ? 24 : 150;
    if (Math.abs(dx) > desiredDist) {
      if (dx < 0) out.left = true;
      else out.right = true;
    } else if (Math.abs(dx) < 70 && !p.isZombie && p.aiLevel !== 'easy' && this.elapsedFrames % 45 < 18) {
      if (dx < 0) out.right = true;
      else out.left = true;
    }
    p.facing = dx >= 0 ? 1 : -1;

    if (dy < -55 && (p.grounded || (p.jumpNum > 0 && p.vy > 1))) out.up = true;
    if (dy > 75 && p.grounded && p.y < lowest - 10) out.down = true;
    if ((p.aiLevel === 'jetpack' || this.isJetpackMode) && p.jetFuel > 15 && dy < -30) out.up = true;

    const fireProb = p.aiLevel === 'boss' ? 0.52 : p.aiLevel === 'hard' ? 0.36 : p.aiLevel === 'moderate' ? 0.22 : 0.11;
    if (!p.isZombie && Math.abs(dy) < 52 && Math.abs(dx) < 540 && !target.stealthed) {
      if (Math.random() < fireProb) out.shoot = true;
    }
    if (!this.isRedux && p.nadeAmmo > 0 && p.aiLevel !== 'easy' && Math.abs(dx) < 280 && Math.abs(dy) < 100 && Math.random() < 0.004) {
      out.nade = true;
    } else if (this.isRedux && p.specialCooldown <= 0 && Math.abs(dx) < 200 && Math.abs(dy) < 48 && Math.random() < 0.015) {
      out.nade = true;
    }
    if (p.aiLevel !== 'easy' && p.grounded) {
      const threat = this.projectiles.some((b) => b.ownerId !== p.id && Math.abs(b.y - (p.y - 24)) < 28 && (b.x - p.x) * b.vx < 0 && Math.abs(b.x - p.x) < 130);
      if (threat && Math.random() < (p.aiLevel === 'boss' ? 0.6 : 0.35)) out.up = true;
    }
    return out;
  }

  _stepFighter(p, keysDown, keyBindings) {
    const inp = this._readInputs(p, keysDown, keyBindings);
    if (p.invulnTimer > 0) p.invulnTimer -= 1;
    if (p.hurtFlash > 0) p.hurtFlash -= 1;
    if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - 0.14);
    if (p.fireCooldown > 0) p.fireCooldown -= 1;
    if (p.specialCooldown > 0) p.specialCooldown -= 1;
    if (p.meleeTimer > 0) p.meleeTimer -= 1;
    if (p.umbrellaTimer > 0) p.umbrellaTimer -= 1;
    if (p.dropTimer > 0) p.dropTimer -= 1;
    if (p.stunTimer > 0) p.stunTimer -= 1;
    if (p.lastHitTimer > 0) {
      p.lastHitTimer -= 1;
      if (p.lastHitTimer === 0) { p.lastHitBy = null; p.lastHitById = 0; }
    }
    if (p.hitComboTimer > 0) {
      p.hitComboTimer -= 1;
      if (p.hitComboTimer === 0) p.hitCombo = 0;
    }
    if (p.shieldTimer > 0) p.shieldTimer -= 1;
    if (p.invisTimer > 0) p.invisTimer -= 1;
    if (p.speedTimer > 0) p.speedTimer -= 1;
    if (p.miniTimer > 0) {
      p.miniTimer -= 1;
      p.scale = p.miniTimer > 20 ? 0.65 : 1.0;
    } else if (!p.isZombie) {
      p.scale = 1.0;
    }

    const stunMoveMul = p.stunTimer > 0 ? 0.2 : 1.0;
    const stunJumpMul = p.stunTimer > 0 ? 0.4 : 1.0;
    const baseSpeed = this.phys.speed * stunMoveMul * (p.speedTimer > 0 ? 1.85 : 1) * (p.isZombie ? 0.78 : 1);
    const weight = !this.isRedux && p.perk === 2 ? 1.0 : (p.weapon?.weight || 1.0);
    const accel = p.grounded ? baseSpeed * weight : (baseSpeed / 1.1) * weight;

    if (inp.left) { p.vx -= accel; p.facing = -1; }
    if (inp.right) { p.vx += accel; p.facing = 1; }

    // Drop through one-way platform
    const lowest = this.map.lowestY || (this.h - 90);
    if (inp.down && p.grounded && !p.downHeld && p.y < lowest - 8) {
      p.downHeld = true;
      p.grounded = false;
      p.dropTimer = 14;
      p.vy = Math.max(p.vy, 2.2);
      p.y += 6;
      p.jumpNum = Math.max(0, p.maxJumps - 1);
    } else if (!inp.down) {
      p.downHeld = false;
    }

    // Mystery box open on DOWN (GM1/GM2)
    if (inp.down && this.map.mysteryBox && this.mysteryBoxState && !this.mysteryBoxState.open) {
      const [bx, by] = this.map.mysteryBox;
      if (Math.hypot(p.x - bx, p.y - by) < 52) {
        const g = getRandomCrateWeapon(this.data, this.enabledCrateGuns);
        p.equip(g, this.data, this.mode);
        this.mysteryBoxState.open = true;
        this.mysteryBoxState.timer = 320;
        this.sound.play('bolt2', 0.8);
        this.spawnFloatingText(bx, by - 46, g.name, '#f4c842', 1.1);
      }
    }

    // Jump (double / triple jump + jetpack)
    if (inp.up && !p.jumpHeld && p.jumpNum > 0) {
      p.jumpHeld = true;
      if (p.grounded) {
        p.vy = -this.phys.jumpPower * stunJumpMul;
        p.grounded = false;
        p.jumpNum = p.maxJumps - 1;
        this.spawnBurst(p.x, p.y, '#dcd5c6', 4);
      } else {
        p.vy = -this.phys.jumpPower * (this.phys.doubleJumpMul || 0.83) * stunJumpMul;
        p.jumpNum -= 1;
        this.particles.push({ kind: 'ring', x: p.x, y: p.y, vx: 0, vy: 0, size: 22, life: 10, maxLife: 10, color: '#ffffff' });
      }
    } else if (inp.up && !p.grounded && p.jumpNum <= 0 && p.jetFuel > 0) {
      p.vy += (-13.5 - p.vy) * 0.25;
      p.jetFuel -= this.isJetpackMode ? 1.1 : 1.4;
      this.particles.push({ kind: 'spark', x: p.x - p.facing * 12, y: p.y - 16, vx: (Math.random() - 0.5) * 1.4, vy: 3.5, size: 5, life: 10, maxLife: 10, color: '#ffae42' });
    }
    if (!inp.up) p.jumpHeld = false;
    if (this.isJetpackMode && p.grounded && p.jetFuel < 100) {
      p.jetFuel = Math.min(100, p.jetFuel + 0.6);
    } else if (p.jetFuel > 0 && !this.isJetpackMode) {
      p.jetFuel = Math.max(0, p.jetFuel - 0.08);
    }

    // Primary attack / Shoot
    if (inp.shoot && p.fireCooldown <= 0 && !p.isZombie && !this.matchEnded) {
      fireWeapon(this, p, this.data, this.sound);
    }

    // Redux: X = Secondary Special Attack, \ (or U) = Drop crate weapon
    if (this.isRedux) {
      if (inp.nade && !p.nadeHeld && !this.matchEnded) {
        p.nadeHeld = true;
        fireSecondaryWeapon(this, p, this.data, this.sound);
      } else if (!inp.nade) {
        p.nadeHeld = false;
      }
      if (inp.drop && !p.dropHeld && p.weapon && p.weapon.id >= 20) {
        p.dropHeld = true;
        this.spawnFloatingText(p.x, p.y - 46, 'DROPPED', '#a6adb8');
        p.equip(getWeaponById(this.data, p.defaultGunId), this.data, this.mode);
      } else if (!inp.drop) {
        p.dropHeld = false;
      }
    } else if (this.mode !== 2 && this.mode !== 4 && this.mode !== 6 && p.nadeAmmo > 0 && !p.isZombie) {
      if (inp.nade && !p.nadeHeld) {
        p.nadeHeld = true;
        p.nadePower = 4;
      } else if (inp.nade && p.nadeHeld) {
        p.nadePower = Math.min(14, p.nadePower + 0.45);
      } else if (!inp.nade && p.nadeHeld) {
        p.nadeHeld = false;
        p.nadeAmmo -= 1;
        this.grenades.push({
          x: p.x + p.facing * 18, y: p.y - 26,
          vx: p.facing * (7 + p.nadePower * 0.9),
          vy: -5 - p.nadePower * 0.42,
          ownerId: p.id, ownerName: p.name, team: p.team,
          fuse: 65, radius: 112, damage: 32, knockback: 28, kind: 'nade',
        });
        this.sound.play('drop1', 0.5);
        p.nadePower = 0;
      }
    }

    const prevY = p.y;
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= this.phys.friction;
    if (Math.abs(p.vx) < 0.08) p.vx = 0;
    const grav = this.isRedux && p.umbrellaTimer > 0 && p.vy > 0 ? this.phys.gravity * 0.25 : this.phys.gravity;
    p.vy = Math.max(-28, Math.min(24, p.vy + grav));

    p.grounded = false;
    if (p.vy >= 0 && p.dropTimer <= 0) {
      for (const pl of this.map.platforms) {
        if (p.x >= pl.x - 10 && p.x <= pl.x + pl.w + 10) {
          if (prevY <= pl.y + 8 && p.y >= pl.y) {
            if (p.vy > 4) this.sound.play('drop1', 0.35);
            p.y = pl.y;
            p.vy = 0;
            p.grounded = true;
            p.jumpNum = p.maxJumps;
            break;
          }
        }
      }
    }

    if (p.grounded && Math.abs(p.vx) > 0.6) p.walkPhase += Math.abs(p.vx) * 0.16;
    else p.walkPhase = 0;

    if (p.y > this.h + 210 || p.x < -280 || p.x > this.w + 280) {
      this.killFighter(p);
    }

    if (p.isZombie) {
      for (const h of this.players) {
        if (h.isZombie || h.dead) continue;
        if (Math.abs(h.x - p.x) < 26 && Math.abs(h.y - p.y) < 38) {
          this.applyHit(h, p, (h.x >= p.x ? 1 : -1) * 14, -5, 16, false);
        }
      }
    }
  }

  _stepFlag() {
    if (!this.activeFlag) {
      this.flagRespawnTimer -= 1;
      if (this.flagRespawnTimer <= 0) this._spawnFlag();
      return;
    }
    const fl = this.activeFlag;
    if (!fl.owner) {
      for (const p of this.players) {
        if (p.dead) continue;
        if (Math.hypot(p.x - fl.x, p.y - fl.y) <= 38) {
          fl.owner = p;
          fl.pct = 0;
          break;
        }
      }
    } else {
      const p = fl.owner;
      if (p.dead || Math.hypot(p.x - fl.x, p.y - fl.y) > fl.radius) {
        fl.owner = null;
        fl.pct = 0;
        this.spawnFloatingText(fl.x, fl.y - 44, 'LOST', '#e07a5f');
      } else {
        fl.pct += 0.5;
        if (fl.pct >= 100) {
          p.flagsCaptured += 1;
          this.sound.play('ding', 0.85);
          this.spawnFloatingText(fl.x, fl.y - 54, `${p.name} CAPTURED!`, '#f4c842', 1.25);
          this.activeFlag = null;
          this.flagRespawnTimer = 45;
          if (p.flagsCaptured >= this.pointsToWin) {
            this.matchEnded = true;
            this.winner = p;
          }
        }
      }
    }
  }

  _stepProjectiles() {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const b = this.projectiles[i];
      b.life -= 1;
      if (b.kind === 'homing') {
        const foes = this.players.filter((p) => !p.dead && p.id !== b.ownerId && (!this.teamGame || p.team !== b.team));
        if (foes.length) {
          foes.sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y));
          const t = foes[0];
          const ang = Math.atan2(t.y - 24 - b.y, t.x - b.x);
          b.vx += (Math.cos(ang) * 14 - b.vx) * 0.14;
          b.vy += (Math.sin(ang) * 14 - b.vy) * 0.14;
        }
        this.particles.push({ kind: 'spark', x: b.x, y: b.y, vx: 0, vy: 0, size: 5, life: 8, maxLife: 8, color: '#d8d0c4' });
      } else if (b.kind === 'arrow' || b.kind === 'knife') {
        b.vy += 0.22;
      }

      const prevX = b.x;
      b.x += b.vx;
      b.y += b.vy;

      let remove = b.life <= 0 || b.x < -300 || b.x > this.w + 300 || b.y > this.h + 250;

      if (!remove && this.targets.length) {
        for (const tg of this.targets) {
          if (tg.dead) continue;
          if (Math.hypot(tg.x - b.x, tg.y - b.y) <= tg.r + 10) {
            this.destroyTarget(tg);
            remove = true;
            break;
          }
        }
      }

      if (!remove) {
        const owner = this.players.find((x) => x.id === b.ownerId) || null;
        for (const p of this.players) {
          if (p.dead || p.id === b.ownerId) continue;
          if (this.teamGame && p.team === b.team) continue;
          const rx = 18 * p.scale;
          const top = p.y - 54 * p.scale;
          const bot = p.y + 4;
          const crossed = (Math.min(prevX, b.x) - rx <= p.x && Math.max(prevX, b.x) + rx >= p.x);
          if (crossed && b.y >= top && b.y <= bot) {
            if (b.kind === 'homing') {
              this.spawnExplosion(b.x, b.y, 96, b.damage, null, owner);
            } else if (this.isRedux && p.umbrellaTimer > 0 && (p.facing * b.vx < 0)) {
              b.vx *= -1;
              b.ownerId = p.id;
              this.sound.play('drop2', 0.65);
              this.spawnFloatingText(p.x, p.y - 48, 'BLOCK!', '#5ce1ff');
              break;
            } else {
              const dir = b.vx >= 0 ? 1 : -1;
              this.applyHit(p, owner, dir * b.knockback, b.kind === 'sniper' ? -3.2 : -1.5, b.damage, false, b.kind === 'knife', b.stunFrames || 0);
              this.sound.play('hit1', 0.5);
            }
            remove = true;
            break;
          }
        }
      }

      if (remove) this.projectiles.splice(i, 1);
    }
  }

  _stepGrenades() {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= 1;
      const prevY = g.y;
      g.x += g.vx;
      g.y += g.vy;
      g.vy += 0.65;
      if (g.vy > 0) {
        for (const pl of this.map.platforms) {
          if (g.x >= pl.x && g.x <= pl.x + pl.w && prevY <= pl.y + 8 && g.y >= pl.y - 4) {
            g.y = pl.y - 4;
            g.vy = -g.vy * 0.42;
            g.vx *= 0.72;
            if (Math.abs(g.vy) > 2) this.sound.play('drop2', 0.35);
            break;
          }
        }
      }
      if (g.fuse <= 0) {
        const owner = this.players.find((x) => x.id === g.ownerId) || null;
        this.spawnExplosion(g.x, g.y, g.radius, g.damage, null, owner);
        this.grenades.splice(i, 1);
      }
    }
  }

  _stepCrates() {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      c.life -= 1;
      if (!c.landed) {
        const prevY = c.y;
        c.y += c.vy;
        for (const pl of this.map.platforms) {
          if (c.x >= pl.x + 8 && c.x <= pl.x + pl.w - 8 && prevY <= pl.y + 10 && c.y >= pl.y) {
            c.y = pl.y;
            c.vy = 0;
            c.landed = true;
            this.sound.play('drop1', 0.45);
            break;
          }
        }
      }
      let picked = false;
      for (const p of this.players) {
        if (p.dead || p.isZombie) continue;
        if (Math.abs(p.x - c.x) < 28 && Math.abs(p.y - c.y) < 36) {
          const w = getRandomCrateWeapon(this.data, this.enabledCrateGuns);
          p.equip(w, this.data, this.mode);
          this.sound.play('bolt2', 0.75);
          this.spawnFloatingText(c.x, c.y - 48, w.name, '#f4c842', 1.05);
          this.spawnBurst(c.x, c.y - 16, '#e89a2c', 8);
          picked = true;
          break;
        }
      }
      if (picked || c.life <= 0 || c.y > this.h + 180) this.crates.splice(i, 1);
    }
  }

  _stepPowerups() {
    const names = ['+1 LIFE', 'INVISIBLE', 'SHIELD', 'JETPACK', 'SPEED BOOST', 'MINI'];
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const u = this.powerups[i];
      u.life -= 1;
      let picked = false;
      for (const p of this.players) {
        if (p.dead || p.isZombie) continue;
        if (Math.abs(p.x - u.x) < 28 && Math.abs(p.y - 22 - u.y) < 32) {
          switch (u.kind) {
            case 0: p.lives += 1; break;
            case 1: p.invisTimer = 200; break;
            case 2: p.shieldTimer = 300; break;
            case 3: p.jetFuel = 100; break;
            case 4: p.speedTimer = 300; break;
            case 5: p.miniTimer = 400; break;
          }
          this.sound.play('emp', 0.7);
          this.spawnFloatingText(u.x, u.y - 28, names[u.kind], '#5ce1ff', 1.15);
          this.spawnBurst(u.x, u.y, '#5ce1ff', 10);
          picked = true;
          break;
        }
      }
      if (picked || u.life <= 0) this.powerups.splice(i, 1);
    }
  }

  _stepEffects() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= 1;
      p.x += p.vx || 0;
      p.y += p.vy || 0;
      if (p.kind === 'shell') { p.vy += 0.35; p.rot += p.vr; }
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= 1;
      if (this.tracers[i].life <= 0) this.tracers.splice(i, 1);
    }
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      this.slashArcs[i].life -= 1;
      if (this.slashArcs[i].life <= 0) this.slashArcs.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.y += f.vy;
      f.life -= 1;
      if (f.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }
}

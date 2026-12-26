/**
 * Gun Mayhem 1 / 2 / Redux unified weapon driver.
 * Supports 65 (GM1), 86 (GM2), and 18 (Redux) weapons with exact recoil,
 * blowback, shotgun cones, snipers, homing rockets, grenades, melee,
 * umbrella glide/block, damage-stacking throwing knives, and all 18
 * Redux secondary/special attacks (X / KEY_2).
 */

export const GUN_GAME_ORDER_GM1 = [1, 29, 19, 46, 13, 51, 50, 11, 38, 33, 58, 62, 66, 65, 44];

export function getWeaponById(data, id) {
  return data.weapons.find((w) => w.id === id) || data.weapons[0];
}

export function getRandomCrateWeapon(data, enabledIds = null) {
  let pool = data.weapons.filter((w) => (data.version === 'redux' ? w.id >= 20 : w.id >= 10));
  if (enabledIds && enabledIds.size > 0) {
    const filtered = pool.filter((w) => enabledIds.has(w.id));
    if (filtered.length > 0) pool = filtered;
  }
  if (!pool.length) return data.weapons[0];
  return pool[Math.floor(Math.random() * pool.length)];
}

export function getStarterWeapons(data) {
  if (data.version === 'redux') return data.weapons.filter((w) => w.id >= 1 && w.id <= 5);
  return data.weapons.filter((w) => w.id >= 1 && w.id <= 6);
}

export function computeMaxAmmo(wep, perk, mode, isRedux) {
  if (!wep) return 9999;
  if (isRedux) {
    if (wep.id === 5) return 999; // Katana infinite
    if (perk === 6 && wep.id <= 4) return 9999; // Infinite sidearm ammo perk
    let ammo = wep.bullets;
    if (perk === 4) ammo = Math.round(ammo * 1.33);
    return Math.max(1, ammo);
  }
  if (wep.id <= 8 && mode !== 4 && mode !== 6) return 9999;
  if (mode === 4 || mode === 6) return 9999;
  let ammo = wep.bullets;
  if (perk === 7) ammo += Math.ceil(ammo * 0.333);
  if (mode === 5) ammo *= 2;
  return Math.max(1, ammo);
}

export function fireWeapon(state, p, data, sound) {
  const wep = p.weapon;
  if (!wep) return;
  const isRedux = data.version === 'redux';
  const dir = p.facing;
  const mx = p.x + 22 * p.scale * dir;
  const my = p.y - (isRedux ? 28 : 30) * p.scale;

  if (isRedux && p.stealthed) p.stealthed = false;

  const noRecoil = isRedux ? p.perk === 3 : p.perk === 5;
  if (!noRecoil && wep.recoil) {
    p.vx -= wep.recoil * dir;
  }

  p.kickAnim = Math.min(1.0, (wep.blowback || 15) / 28);
  p.fireCooldown = Math.max(1, wep.rof);
  p.shotsFired += 1;

  if (isRedux) {
    if (wep.proj === 'katana') {
      p.meleeTimer = 8;
      p.meleeType = 'katana';
      p.vx += dir * 6.5;
      sound.play(wep.sound || 'drop1', 0.65);
      state.slashArcs.push({ x: p.x + dir * 24, y: p.y - 26, dir, life: 8, maxLife: 8, color: '#e6f4ff', r: 44 });
      hitMeleeTargets(state, p, dir, 56, 42, 34, 4.5, sound, false, 0);
      return;
    }
    if (wep.proj === 'bat') {
      p.meleeTimer = 11;
      p.meleeType = 'bat';
      sound.play(wep.sound || 'hit1', 0.75);
      state.slashArcs.push({ x: p.x + dir * 26, y: p.y - 26, dir, life: 10, maxLife: 10, color: '#f4c868', r: 48 });
      hitMeleeTargets(state, p, dir, 60, 48, 36, 15.0, sound, false, 0);
      consumeAmmo(state, p, data);
      return;
    }
    if (wep.proj === 'umbrella') {
      p.umbrellaTimer = 16;
      sound.play(wep.sound || 'drop2', 0.5);
      hitMeleeTargets(state, p, dir, 44, 14, 18, 8.0, sound, false, 0);
      consumeAmmo(state, p, data);
      return;
    }
    if (wep.proj === 'homing') {
      state.projectiles.push({
        kind: 'homing',
        x: mx, y: my, vx: dir * 10, vy: -1.5,
        ownerId: p.id, ownerName: p.name, team: p.team,
        damage: wep.firepower || 48,
        knockback: 26,
        life: 160,
        color: '#ff9642',
      });
      spawnMuzzle(state, mx, my, dir, 1.4);
      sound.play('explosion1', 0.6);
      consumeAmmo(state, p, data);
      return;
    }
    if (wep.proj === 'bomb') {
      state.grenades.push({
        x: mx, y: my, vx: dir * 10 + p.vx * 0.25, vy: -6.5,
        ownerId: p.id, ownerName: p.name, team: p.team,
        fuse: 68, radius: 118, damage: 55, knockback: 26, kind: 'bomb',
      });
      sound.play('drop2', 0.6);
      consumeAmmo(state, p, data);
      return;
    }
    if (wep.proj === 'knife') {
      state.projectiles.push({
        kind: 'knife',
        x: mx, y: my, vx: dir * 20, vy: -1.2,
        ownerId: p.id, ownerName: p.name, team: p.team,
        damage: wep.firepower || 18,
        knockback: 7,
        life: 90,
        color: '#dce8f2',
      });
      sound.play(wep.sound || 'silenced2', 0.6);
      consumeAmmo(state, p, data);
      return;
    }
    if (wep.proj === 'arrow') {
      state.projectiles.push({
        kind: 'arrow',
        x: mx, y: my, vx: dir * 24, vy: -1.8,
        ownerId: p.id, ownerName: p.name, team: p.team,
        damage: wep.firepower || 38,
        knockback: 18,
        life: 110,
        color: '#f2ca58',
      });
      sound.play(wep.sound || 'silenced2', 0.6);
      consumeAmmo(state, p, data);
      return;
    }
  }

  // Grenade Launcher (GM1/GM2 firepower == 0)
  if (wep.proj === 'grenade' || wep.firepower === 0) {
    state.grenades.push({
      x: mx, y: my + 4, vx: dir * 15, vy: -5.5,
      ownerId: p.id, ownerName: p.name, team: p.team,
      fuse: 52, radius: 105, damage: 35, knockback: 26, kind: 'gl',
    });
    spawnMuzzle(state, mx, my, dir, 1.2);
    sound.play(wep.sound || 'explosion1', 0.55);
    consumeAmmo(state, p, data);
    return;
  }

  const pellets = wep.pellets || 1;
  if (pellets > 1) {
    spawnShotgunCone(state, p, mx, my, dir, pellets, wep.firepower || 8, isRedux, 2.6, 24);
    spawnMuzzle(state, mx, my, dir, 1.35);
    spawnShell(state, p.x + dir * 6, my, dir, '#d9483b');
    sound.play(wep.sound || 'shotgun1', 0.65);
    consumeAmmo(state, p, data);
    return;
  }

  const isInstagib = wep.proj === 'instagib';
  const isSniper = wep.proj === 'sniper' || wep.category === 'sniper';
  const spreadY = wep.proj === 'minigun' ? (Math.random() - 0.5) * 12 : (Math.random() - 0.5) * 5;
  const spd = isInstagib ? 44 : isSniper ? 38 : 26;
  const rawPower = wep.firepower || 20;
  const dmg = isRedux ? rawPower : Math.max(4, rawPower + (Math.random() * 8 - 4));

  state.projectiles.push({
    kind: isInstagib ? 'instagib' : isSniper ? 'sniper' : 'bullet',
    x: mx, y: my + spreadY * 0.4,
    vx: dir * spd,
    vy: wep.proj === 'minigun' ? (Math.random() - 0.5) * 1.4 : 0,
    ownerId: p.id, ownerName: p.name, team: p.team,
    damage: isRedux ? rawPower : dmg,
    knockback: isRedux ? rawPower * 0.45 : dmg,
    life: 62,
    color: isInstagib ? '#5ce1ff' : isSniper ? '#fff5c2' : '#ffcf66',
  });

  if (isInstagib) {
    state.tracers.push({ x1: mx, y1: my, x2: mx + dir * 650, y2: my, color: '#5ce1ff', life: 8, maxLife: 8, w: 5 });
  }
  spawnMuzzle(state, mx, my, dir, isSniper ? 1.3 : 0.9);
  spawnShell(state, p.x + dir * 4, my, dir, wep.category === 'pistol' ? '#f0c850' : '#d8b44c');
  sound.play(wep.sound || 'pistol3', isSniper ? 0.72 : 0.55);
  consumeAmmo(state, p, data);
}

/**
 * Redux-exclusive Secondary / Special Attack (X / KEY_2).
 * Faithful to decompiled DefineSprite_*_wpn_* secondary frames.
 */
export function fireSecondaryWeapon(state, p, data, sound) {
  const wep = p.weapon;
  if (!wep || p.specialCooldown > 0) return;
  const dir = p.facing;
  const mx = p.x + 24 * p.scale * dir;
  const my = p.y - 28 * p.scale;
  const noRecoil = p.perk === 3;

  p.specialMax = 45;
  p.specialCooldown = 45;
  p.kickAnim = 1.0;
  p.shotsFired += 1;

  // Sniper toggles stealth cloak!
  if (wep.id === 25) {
    p.stealthed = !p.stealthed;
    p.specialMax = 28;
    p.specialCooldown = 28;
    sound.play('emp', 0.45);
    state.spawnFloatingText(p.x, p.y - 62, p.stealthed ? 'STEALTH' : 'VISIBLE', '#7ec8e3');
    return;
  }

  // Breaking stealth on offensive specials
  if (p.stealthed) p.stealthed = false;

  switch (wep.id) {
    case 5: // Katana rising uppercut slash
      p.vy = -9;
      p.vx += dir * 6;
      p.meleeTimer = 10;
      p.meleeType = 'katana';
      state.slashArcs.push({ x: p.x + dir * 20, y: p.y - 36, dir, life: 11, maxLife: 11, color: '#9ee8ff', r: 52 });
      state.spawnFloatingText(p.x, p.y - 62, 'SLASH!', '#9ee8ff');
      hitMeleeTargets(state, p, dir, 64, 50, 32, 13.0, sound, false, 0);
      sound.play('drop1', 0.8);
      break;
    case 1:
    case 2:
    case 3:
    case 4: // Sidearms: heavy "BANG!" / thrown-gun stun shot
      if (!noRecoil) p.vx -= 2.4 * dir;
      state.projectiles.push({
        kind: 'sniper',
        x: mx, y: my, vx: dir * 32, vy: 0,
        ownerId: p.id, ownerName: p.name, team: p.team,
        damage: 36, knockback: 20, stunFrames: 18, life: 52, color: '#ffe07a',
      });
      spawnMuzzle(state, mx, my, dir, 1.35);
      state.spawnFloatingText(mx, my - 20, 'BANG!', '#f4c842');
      sound.play('pistol0', 0.78);
      consumeAmmo(state, p, data, 1);
      break;
    case 20: // AK buttstock stun bash
      state.particles.push({ kind: 'ring', x: mx, y: my, vx: 0, vy: 0, size: 46, life: 10, maxLife: 10, color: '#f0c243' });
      state.spawnFloatingText(mx, my - 22, 'BASH!', '#f0c243');
      hitMeleeTargets(state, p, dir, 58, 28, 30, 6.0, sound, false, 18);
      sound.play('hit1', 0.85);
      break;
    case 21: // Bat home-run smash
      state.particles.push({ kind: 'ring', x: mx, y: my, vx: 0, vy: 0, size: 60, life: 12, maxLife: 12, color: '#ffae42' });
      state.spawnFloatingText(mx, my - 24, 'SMASH!', '#ff9642', 1.25);
      hitMeleeTargets(state, p, dir, 66, 62, 54, 18.0, sound, false, 12);
      sound.play('hit1', 0.95);
      consumeAmmo(state, p, data, 1);
      break;
    case 22: // Bow 3-arrow fan volley (-13°, -3°, +7°)
      for (const deg of [-13, -3, 7]) {
        const rad = (deg * Math.PI) / 180;
        state.projectiles.push({
          kind: 'arrow', x: mx, y: my,
          vx: Math.cos(rad) * 23 * dir, vy: Math.sin(rad) * 23,
          ownerId: p.id, ownerName: p.name, team: p.team,
          damage: 28, knockback: 16, life: 100, color: '#f2ca58',
        });
      }
      sound.play('silenced2', 0.72);
      consumeAmmo(state, p, data, 1);
      break;
    case 23: // Homing fast rocket (-8 recoil)
      if (!noRecoil) p.vx -= 8 * dir;
      state.projectiles.push({
        kind: 'homing', x: mx, y: my, vx: dir * 13, vy: -1.0,
        ownerId: p.id, ownerName: p.name, team: p.team,
        damage: 58, knockback: 34, life: 180, color: '#ff6036',
      });
      spawnMuzzle(state, mx, my, dir, 1.6);
      sound.play('explosion1', 0.8);
      consumeAmmo(state, p, data, 1);
      break;
    case 24: // Shotgun double-barrel "BOOM!" 10-pellet blast
      if (!noRecoil) p.vx -= 14 * dir;
      spawnShotgunCone(state, p, mx, my, dir, 10, 9.5, true, 2.9, 26);
      spawnMuzzle(state, mx, my, dir, 1.8);
      spawnShell(state, p.x + dir * 6, my, dir, '#d9483b');
      spawnShell(state, p.x + dir * 2, my, dir, '#d9483b');
      state.spawnFloatingText(mx, my - 22, 'BOOM!', '#ff7b29', 1.3);
      sound.play('shotgun3', 0.9);
      consumeAmmo(state, p, data, 2);
      break;
    case 26: // MP5K 3-round burst
    case 27: // UZI 3-round burst
      for (let i = 0; i < 3; i++) {
        state.projectiles.push({
          kind: 'bullet', x: mx + dir * i * 10, y: my + (i - 1) * 3,
          vx: dir * 27, vy: 0,
          ownerId: p.id, ownerName: p.name, team: p.team,
          damage: 14, knockback: 7, life: 56, color: '#ffcf66',
        });
      }
      if (!noRecoil) p.vx -= 1.0 * dir;
      spawnMuzzle(state, mx, my, dir, 1.15);
      sound.play(wep.sound || 'smg1', 0.7);
      consumeAmmo(state, p, data, 3);
      break;
    case 28: // M4 underbarrel shrapnel shotgun blast
      if (!noRecoil) p.vx -= 8 * dir;
      spawnShotgunCone(state, p, mx, my, dir, 6, 10, true, 3.2, 23);
      spawnMuzzle(state, mx, my, dir, 1.4);
      state.spawnFloatingText(mx, my - 20, 'BLAST!', '#ffae42');
      sound.play('shotgun1', 0.78);
      consumeAmmo(state, p, data, 3);
      break;
    case 29: // Minigun spin-up suppressive burst
      for (let i = 0; i < 5; i++) {
        state.projectiles.push({
          kind: 'bullet', x: mx + dir * i * 8, y: my + (Math.random() - 0.5) * 14,
          vx: dir * 28, vy: (Math.random() - 0.5) * 1.5,
          ownerId: p.id, ownerName: p.name, team: p.team,
          damage: 11, knockback: 6, life: 56, color: '#ffe08a',
        });
      }
      if (!noRecoil) p.vx -= 3.5 * dir;
      spawnMuzzle(state, mx, my, dir, 1.4);
      sound.play('lmg', 0.8);
      consumeAmmo(state, p, data, 5);
      break;
    case 30: // Umbrella wind-gust wave + open glide
      p.umbrellaTimer = 42;
      state.particles.push({ kind: 'ring', x: mx, y: my, vx: dir * 2, vy: 0, size: 62, life: 14, maxLife: 14, color: '#7ec8e3' });
      state.spawnFloatingText(mx, my - 24, 'GUST!', '#7ec8e3');
      hitMeleeTargets(state, p, dir, 96, 10, 40, 12.0, sound, false, 0);
      sound.play('drop2', 0.72);
      break;
    case 31: // Throwing knives close-range bleed slash
      state.slashArcs.push({ x: p.x + dir * 24, y: p.y - 26, dir, life: 9, maxLife: 9, color: '#ff6f5e', r: 42 });
      hitMeleeTargets(state, p, dir, 54, 24, 14, 4.0, sound, true, 0);
      sound.play('hit1', 0.75);
      break;
    case 32: // Fast-fuse bomb toss
      state.grenades.push({
        x: mx, y: my, vx: dir * 13 + p.vx * 0.2, vy: -8.5,
        ownerId: p.id, ownerName: p.name, team: p.team,
        fuse: 36, radius: 126, damage: 60, knockback: 30, kind: 'bomb',
      });
      sound.play('explosion2', 0.55);
      consumeAmmo(state, p, data, 1);
      break;
  }
}

function spawnShotgunCone(state, p, mx, my, dir, pellets, damage, isRedux, spreadDeg, speed) {
  for (let i = 0; i < pellets; i++) {
    const angDeg = (i - (pellets - 1) / 2) * spreadDeg + (Math.random() - 0.5) * 1.4;
    const rad = (angDeg * Math.PI) / 180;
    const spd = speed + (Math.random() - 0.5) * 2.5;
    state.projectiles.push({
      kind: 'bullet',
      x: mx, y: my + (Math.random() - 0.5) * 4,
      vx: Math.cos(rad) * spd * dir,
      vy: Math.sin(rad) * spd,
      ownerId: p.id, ownerName: p.name, team: p.team,
      damage,
      knockback: isRedux ? damage * 0.5 : damage,
      life: 32,
      color: '#ffe08a',
      isShotgun: true,
    });
  }
}

function consumeAmmo(state, p, data, count = 1) {
  const isRedux = data.version === 'redux';
  if (isRedux) {
    if (p.weapon.id === 5 || (p.perk === 6 && p.weapon.id <= 4)) return;
    p.ammo -= count;
    if (p.ammo <= 0) {
      if (p.weapon.id >= 20) {
        state.spawnFloatingText(p.x, p.y - 54, 'EMPTY', '#cbd5e1');
        p.equip(getWeaponById(data, p.defaultGunId), data, state.mode);
      } else {
        p.fireCooldown = Math.max(p.fireCooldown, 28);
        p.ammo = computeMaxAmmo(p.weapon, p.perk, state.mode, true);
      }
    }
    return;
  }

  if (p.weapon.id <= 8 || state.mode === 4 || state.mode === 6) return;
  p.ammo -= count;
  if (p.ammo <= 0) {
    p.equip(getWeaponById(data, state.mode === 2 ? 8 : p.defaultGunId), data, state.mode);
    p.fireCooldown = 14;
  }
}

function hitMeleeTargets(state, p, dir, rangeX, damage, knockX, knockY, sound, isKnife, stunFrames) {
  for (const t of state.players) {
    if (t.id === p.id || t.dead) continue;
    if (state.teamGame && t.team === p.team) continue;
    const dx = (t.x - p.x) * dir;
    const dy = Math.abs(t.y - p.y);
    if (dx > -14 && dx < rangeX && dy < 48) {
      state.applyHit(t, p, dir * knockX, -knockY, damage, false, isKnife, stunFrames);
      sound.play('hit1', 0.8);
    }
  }
  if (state.targets.length) {
    for (const tg of state.targets) {
      if (tg.dead) continue;
      const dx = (tg.x - p.x) * dir;
      const dy = Math.abs(tg.y - p.y);
      if (dx > -14 && dx < rangeX && dy < 48) {
        state.destroyTarget(tg);
      }
    }
  }
}

function spawnMuzzle(state, x, y, dir, scale) {
  state.particles.push({
    kind: 'flash', x: x + dir * 4, y, vx: 0, vy: 0,
    size: 14 * scale, life: 3, maxLife: 3, color: '#fff2a6',
  });
}

function spawnShell(state, x, y, dir, color) {
  state.particles.push({
    kind: 'shell', x, y,
    vx: -dir * (2.5 + Math.random() * 2.5),
    vy: -4.2 - Math.random() * 2.2,
    size: 4, life: 28, maxLife: 28, color,
    rot: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.45,
  });
}

// All 45 authentic Chaos Faction 2 weapon handlers (melee, projectile, deploy, special)

export function fireCf2Weapon(state, p, wDef, helpers) {
  const { sound, spawnProj, spawnDeploy, dealDamage, burst, toast } = helpers;
  const wi = wDef.id;
  const dir = p.facing;
  p.fireCd = wDef.rate || 12;

  if (wDef.type === 'deploy') {
    if (wi === 5) { // Mines
      spawnDeploy({ kind: 'mine', x: p.x + dir * 20, y: p.y - 6, owner: p, dmg: 30, life: 900 });
      sound.play('mine_activate', 0.6);
    } else if (wi === 22) { // Trampolines
      spawnDeploy({ kind: 'trampoline', x: p.x + dir * 28, y: p.y - 6, owner: p, dmg: 0, life: 900 });
      sound.play('drop_thud', 0.55);
    } else if (wi === 23) { // Cherry Bombs
      spawnProj({ x: p.x + dir * 16, y: p.y - 26, vx: dir * 8.5, vy: -7, grav: 0.48, dmg: 26, radius: 58, explosive: true, kind: 'bomb', owner: p, life: 55 });
      sound.play('drop_basic', 0.5);
    } else if (wi === 29) { // Mouse Trap
      spawnDeploy({ kind: 'mousetrap', x: p.x + dir * 22, y: p.y - 4, owner: p, dmg: 18, life: 900 });
      sound.play('select', 0.6);
    } else if (wi === 31) { // Decoy Crate
      spawnDeploy({ kind: 'decoy', x: p.x + dir * 30, y: p.y - 20, owner: p, dmg: 34, life: 1200 });
      sound.play('crate_appear', 0.65);
    }
    return true;
  }

  if (wi === 43) { // Teleporter
    p.x = Math.max(80, Math.min(720, p.x + dir * 190));
    p.y = Math.max(60, p.y - 36);
    p.vy = -2;
    sound.play('laser_fire', 0.7);
    burst(p.x, p.y - 20, '#66e0ff', 14, 6);
    return true;
  }

  if (wi === 44) { // Crate Detonator
    let hit = 0;
    for (const c of state.crates) {
      burst(c.x, c.y, '#ff7722', 20, 9);
      for (const o of state.players) {
        if (!o.dead && Math.hypot(o.x - c.x, o.y - c.y) < 110) {
          dealDamage(o, p, 34, (o.x >= c.x ? 1 : -1) * 11, -10, true);
        }
      }
      hit++;
    }
    state.crates = [];
    if (hit) sound.play('explosion', 0.85);
    return true;
  }

  if (wDef.type === 'melee') {
    const reach = wi === 10 || wi === 6 || wi === 30 || wi === 33 ? 72 : 58;
    const isRage = wi === 45 || wi === 40 || wi === 26;
    p.atkTimer = 10;
    sound.play(wi === 28 ? 'chainsaw' : 'punch_big', 0.7);
    let landed = false;
    for (const o of state.players) {
      if (o === p || o.dead || o.team === p.team && state.teamMode) continue;
      const dx = o.x - p.x;
      if (Math.abs(o.y - p.y) < 42 && ((dir > 0 && dx > -10 && dx < reach) || (dir < 0 && dx < 10 && dx > -reach))) {
        landed = true;
        const knockX = wi === 40 ? dir * 2 : dir * (isRage ? 12 : 8.5);
        const knockY = wi === 40 ? 12 : (isRage ? -9 : -5.5);
        dealDamage(o, p, wDef.dmg, knockX, knockY, isRage);
        if (wi === 36) p.hp = Math.min(100, p.hp + 10); // Health Leech
      }
    }
    if (landed && p.slot === 0 && wi === 45) toast('DARK ENERGY!');
    return true;
  }

  // Projectile weapons
  if (wi === 19) { // Shotgun 5-pellet spread
    for (let i = -2; i <= 2; i++) {
      spawnProj({ x: p.x + dir * 20, y: p.y - 22, vx: dir * 13, vy: i * 1.15, grav: 0, dmg: 7, kind: 'bullet', owner: p, life: 22 });
    }
    sound.play('shotgun_load', 0.75);
  } else if (wi === 2) { // Freeze Ray
    spawnProj({ x: p.x + dir * 22, y: p.y - 22, vx: dir * 12, vy: 0, grav: 0, dmg: 10, freeze: 70, kind: 'freeze', owner: p, life: 45 });
    sound.play('laser_fire', 0.65);
  } else if (wi === 7) { // Flame Thrower
    spawnProj({ x: p.x + dir * 22, y: p.y - 20, vx: dir * 8.5, vy: (Math.random() - 0.5) * 1.8, grav: -0.05, dmg: 8, burn: 60, kind: 'flame', owner: p, life: 22 });
    sound.play('on_fire', 0.45);
  } else if (wi === 9 || wi === 13) { // RPG / Homing Missile
    spawnProj({ x: p.x + dir * 24, y: p.y - 22, vx: dir * (wi === 13 ? 7 : 10), vy: 0, grav: 0, dmg: 28, radius: 64, explosive: true, homing: wi === 13, kind: 'rocket', owner: p, life: 120 });
    sound.play('laser_fire', 0.7);
  } else if (wi === 3 || wi === 20) { // Cannon / Bowling Ball
    spawnProj({ x: p.x + dir * 22, y: p.y - 20, vx: dir * 10, vy: -3.5, grav: 0.35, dmg: 22, kind: 'ball', owner: p, life: 90, roll: true });
    sound.play('drop_thud', 0.75);
  } else if (wi === 17) { // Sniper Rifle
    spawnProj({ x: p.x + dir * 24, y: p.y - 22, vx: dir * 22, vy: 0, grav: 0, dmg: 30, kind: 'laser', owner: p, life: 36 });
    sound.play('laser_fire', 0.85);
  } else if (wi === 27) { // Stick Grenades
    spawnProj({ x: p.x + dir * 16, y: p.y - 26, vx: dir * 9.5, vy: -7, grav: 0.42, dmg: 26, radius: 62, explosive: true, kind: 'bomb', owner: p, life: 60 });
    sound.play('drop_basic', 0.55);
  } else if (wi === 38) { // Chicken
    spawnProj({ x: p.x + dir * 20, y: p.y - 24, vx: dir * 9, vy: -2.2, grav: 0.16, dmg: 14, kind: 'chicken', owner: p, life: 70 });
    sound.play('chicken_cluck_1', 0.8);
  } else if (wi === 12) { // Taser
    spawnProj({ x: p.x + dir * 22, y: p.y - 22, vx: dir * 15, vy: 0, grav: 0, dmg: 11, stun: 22, kind: 'taser', owner: p, life: 28 });
    sound.play('laser_fire', 0.6);
  } else {
    // Tommy Gun, Blow Darts, Ninja Stars, Ray Gun, Uzi, Minigun, Crossbow, Magnum, Slingshot, Net, Snowballs
    spawnProj({
      x: p.x + dir * 20, y: p.y - 22, vx: dir * (wi === 15 ? 16 : 13.5), vy: (Math.random() - 0.5) * 0.8,
      grav: wi === 41 || wi === 34 ? 0.22 : 0, dmg: wDef.dmg,
      kind: wi === 15 ? 'laser' : wi === 14 ? 'star' : wi === 41 ? 'snow' : 'bullet',
      owner: p, life: 45,
    });
    sound.play(wi === 15 ? 'laser_fire' : 'punch_big', 0.48);
  }
  return true;
}

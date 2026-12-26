// Entity factories, attack definitions, and wave/boss spawners matching DoAction.as

import { KID_NAMES, SKIN_COLORS, WORLD_CONSTANTS } from './combat.js';

let _uid = 1;
function nextId() { return _uid++; }

export function createPlayer(cfg, x, y) {
  return {
    id: 'dude1',
    isPlayer: true,
    x, y, z: 0,
    facing: 1, // 1 right, -1 left
    vx: 0, vy: 0, vz: 0,
    rot: 0,
    speedX: 8,
    speedY: 5,
    healthMax: cfg.playerMaxHp,
    health: cfg.playerMaxHp,
    rage: cfg.initialRage,
    rageGoal: cfg.rageGoal,
    punchLow: cfg.punchLow,
    punchMedium: cfg.punchMedium,
    punchHigh: cfg.punchHigh,
    punchMax: cfg.punchMax,
    weight: 5,
    state: 'stand',
    stateTick: 0,
    stateDur: 0,
    hitSent: false,
    punchGroup: 0,
    punchNum: 0,
    punching: false,
    punched1: false,
    punched2: false,
    stomping: false,
    hitNohit: false,
    nohit: false,
    onfire: 1,
    dashing: false,
    walking: false,
    insand: false,
    slamSpeed: 0,
    leftTimer: 0, leftLast: 100, leftLast2: 0,
    rightTimer: 0, rightLast: 100, rightLast2: 0,
    upTimer: 0, downTimer: 0,
    grabTarget: null,
    grabCounter: 0,
    holdDelay: 0,
    item: null,
    comboResetTick: 0,
    bounces: 0,
    tossClock: 0,
    alive: true,
    animTick: 0,
    invulnFlash: 0,
    reach: 62,
  };
}

export function createKid({ x, y, nameId, skin = 'pink', kidType = 1, state = 'walk', shirt = 1, hat = 1, hp = 60, isBoss = 0, facing = -1, atv = false, atvSpeed = 12, atvType = 1 }) {
  const displayName = KID_NAMES[nameId] || `KID #${nameId}`;
  const hpVal = hp;
  return {
    id: nextId(),
    isPlayer: false,
    isBoss, // 0 regular, 1 wilbur, 2 sunchips
    kind: isBoss === 1 ? 'boss1' : isBoss === 2 ? 'sunchips' : 'kid',
    nameId,
    name: displayName,
    skin,
    skinTint: SKIN_COLORS[skin] || SKIN_COLORS.pink,
    shirt, hat,
    kidType, // 1 normal, 2 bully, 3 soccer, 4 ninja, 5 james (dart gun)
    x, y, z: 0,
    facing,
    speedX: ((Math.floor(Math.random() * 5) + 5) * 0.5) * (facing >= 0 ? 1 : -1),
    speedY: ((Math.floor(Math.random() * 3) + 3) * 0.5) * (Math.random() < 0.5 ? 1 : -1),
    vx: 0, vy: 0, vz: 0,
    rot: 0,
    healthMax: hpVal,
    health: hpVal,
    alive: true,
    state,
    stateTick: 0,
    stateDur: 0,
    nohit: state === 'intro' || state === 'wait',
    onground: false,
    onfire: 1,
    falling: false,
    bounces: 0,
    tossClock: 0,
    weight: isBoss ? 10 : 0,
    grab: !isBoss && !atv,
    lifebar: true,
    hitSent: false,
    animTick: 0,
    north: Math.random() < 0.5,
    successX: true,
    successY: true,
    punchClock: 0,
    punchCount: 0,
    lastPunch: 1,
    attackCd: 25 + Math.floor(Math.random() * 25),
    shootCd: 55,
    uppercutTimer: 60,
    crazyTimer: 160,
    shotTimer: 90,
    slideSpeed: 0,
    crazyVx: 10,
    crazyVy: 6,
    ammo: isBoss === 2 ? 2 : 0,
    reloading: 0,
    atv,
    atvSpeed,
    atvType,
    atvDelay: 0,
    goalTargetX: 0,
    defaultX: x,
    defaultY: y,
    flashTick: 0,
  };
}

export function randLaneY(extraTop = 0) {
  const minY = WORLD_CONSTANTS.LANE_MIN_Y + 26 + extraTop;
  const maxY = WORLD_CONSTANTS.LANE_MAX_Y - 12;
  return minY + Math.random() * Math.max(40, maxY - minY);
}

// Spawn wave/group helpers matching DoAction.as f_KidGroup* exactly
export function spawnGroup(state, groupId) {
  const { cfg } = state;
  const gx = WORLD_CONSTANTS.INIT_GAME_X;
  const add = (opts) => {
    const k = createKid(opts);
    state.kids.push(k);
    return k;
  };

  switch (groupId) {
    case 'cp0': {
      // Marcus playing in the sandbox
      const m = add({
        x: WORLD_CONSTANTS.SANDBOX.x - 45,
        y: WORLD_CONSTANTS.SANDBOX.y - 22,
        nameId: 4, skin: 'pink', state: 'sandbox', shirt: 34, hat: 14, facing: 1,
      });
      m.grab = true;
      state.killsGoal += 1;
      break;
    }
    case 'cp1': {
      // Playground: Tommy, Knox/Randy (fodder), and Boss 1 WILBUR
      add({ x: 820, y: randLaneY(), nameId: 57, skin: 'pink', shirt: 11, hat: 1, facing: -1 });
      const fodderName = Math.random() < 0.5 ? 69 : 22;
      const fodder = add({ x: 690, y: 245, nameId: fodderName, skin: 'pink', shirt: 54, hat: 1, state: 'wait', facing: 1 });
      const wilbur = add({
        x: 790, y: 245, nameId: 100, skin: 'pink', isBoss: 1,
        hp: cfg.boss1MaxHp, state: 'intro', facing: -1,
      });
      wilbur.fodderId = fodder.id;
      wilbur.stateDur = 55;
      state.killsGoal += 3;
      break;
    }
    case 'cp2': {
      // Swing set: Chuk on swing + Ronald (helmet) + Zap
      add({ x: WORLD_CONSTANTS.SWING3.x, y: WORLD_CONSTANTS.SWING3.y + 4, nameId: 58, skin: 'pink', state: 'swing', shirt: 19, hat: 1, facing: 1 });
      const r = add({ x: 1680, y: randLaneY(), nameId: 10, skin: 'brown', shirt: 3, hat: 1, facing: -1 });
      r.kidType = 5;
      add({ x: 1740, y: randLaneY(), nameId: 68, skin: 'pink', shirt: 17, hat: 20, kidType: 5, facing: -1 });
      state.killsGoal += 3;
      break;
    }
    case 'cp3': {
      // Soccer field 2v2 + activate soccer ball
      const sf = WORLD_CONSTANTS.SOCCER_FIELD;
      const sb = state.objects.find((o) => o.id === 'soccerball');
      if (sb) { sb.active = true; sb.x = sf.x; sb.y = sf.y + 5; sb.z = 0; sb.vx = 0; sb.vy = 0; sb.vz = 0; }
      add({ x: sf.x + 110, y: sf.y - 72, nameId: 66, skin: 'latin', kidType: 3, shirt: 9, hat: 3, facing: -1, state: 'walk' });
      add({ x: sf.x + 70, y: sf.y + 10, nameId: 67, skin: 'brown', kidType: 3, shirt: 9, hat: 1, facing: -1, state: 'walk' });
      add({ x: sf.x - 100, y: sf.y - 68, nameId: 36, skin: 'beige', kidType: 3, shirt: 45, hat: 17, facing: 1, state: 'walk' });
      add({ x: sf.x - 120, y: sf.y + 72, nameId: 37, skin: 'beige', kidType: 3, shirt: 48, hat: 1, facing: 1, state: 'walk' });
      state.killsGoal += 4;
      break;
    }
    case 'cp4': {
      // Bus stop kidline + UPS truck hazard
      const kl = WORLD_CONSTANTS.KIDLINE;
      add({ x: kl.x, y: kl.y, nameId: 13, skin: 'pink', shirt: 2, hat: 13, facing: -1, state: 'wait' });
      add({ x: kl.x - 50, y: kl.y + 25, nameId: 14, skin: 'pink', shirt: 2, hat: 13, facing: -1, state: 'wait' });
      add({ x: kl.x - 100, y: kl.y + 75, nameId: 16, skin: 'brown', shirt: 2, hat: 13, facing: -1, state: 'wait' });
      add({ x: kl.x - 90, y: kl.y - 35, nameId: 15, skin: 'pink', shirt: 2, hat: 13, facing: -1, state: 'wait' });
      state.upsActive = true;
      state.upsTimer = 90;
      state.killsGoal += 4;
      break;
    }
    case 'cp5': {
      // Lawnmower lane + Big Bully (1.5x HP) + dart shooter
      add({ x: 4620, y: randLaneY(), nameId: 51, skin: 'pink', shirt: 20, hat: 1, facing: -1 });
      add({ x: 4050, y: randLaneY(), nameId: 20, skin: 'pink', shirt: 18, hat: 21, facing: 1 });
      add({ x: 4680, y: randLaneY(), nameId: 48, skin: 'beige', shirt: 28, hat: 19, facing: -1, kidType: 5 });
      add({ x: 4180, y: randLaneY(), nameId: 7, skin: 'pink', shirt: 7, hat: 1, kidType: 2, hp: 90, facing: 1 });
      state.killsGoal += 4;
      break;
    }
    case 'cp6': {
      // Basketball court + activate basketball
      const bb = state.objects.find((o) => o.id === 'bball');
      if (bb) { bb.active = true; bb.x = 5560; bb.y = 290; bb.z = 0; bb.vx = 0; bb.vy = 0; bb.vz = 0; }
      add({ x: 5620, y: randLaneY(), nameId: 8, skin: 'brown', shirt: 29, hat: 4, facing: -1 });
      add({ x: 5720, y: randLaneY(), nameId: 27, skin: 'brown', shirt: 33, hat: 8, facing: -1 });
      add({ x: 5800, y: randLaneY(), nameId: 60, skin: 'pink', shirt: 31, hat: 3, facing: -1 });
      state.killsGoal += 3;
      break;
    }
    case 'cp7': {
      // Drug Mart + 2 ATV riders
      state.upsActive = false;
      add({ x: 5980, y: 290, nameId: 61, skin: 'brown', shirt: 37, hat: 6, atv: true, atvSpeed: 12, atvType: 1, facing: 1, state: 'atv' });
      add({ x: 6900, y: randLaneY(), nameId: 30, skin: 'pink', shirt: 14, hat: 9, atv: true, atvSpeed: 14, atvType: 2, facing: -1, state: 'atv' });
      state.killsGoal += 2;
      break;
    }
    case 'cp8': {
      // Ghetto Ninja Street (6 enemies incl. ninjas & helmet kids)
      add({ x: 8420, y: randLaneY(), nameId: 28, skin: 'pink', shirt: 21, hat: 1, facing: -1 });
      add({ x: 8560, y: randLaneY(), nameId: 47, skin: 'brown', shirt: 40, hat: 3, facing: -1, kidType: 4 });
      add({ x: 8680, y: randLaneY(), nameId: 50, skin: 'brown', shirt: 44, hat: 10, facing: -1 });
      add({ x: 8790, y: randLaneY(), nameId: 71, skin: 'pink', shirt: 56, hat: 23, facing: -1, kidType: 4, hp: 75 });
      add({ x: 8850, y: randLaneY(), nameId: 70, skin: 'pink', shirt: 55, hat: 22, facing: -1, kidType: 5, hp: 80 });
      add({ x: 8910, y: randLaneY(), nameId: 72, skin: 'beige', shirt: 59, hat: 24, facing: -1 });
      state.killsGoal += 6;
      break;
    }
    case 'cp9': {
      // Elite ATV Ambush
      add({ x: 9460, y: 290, nameId: 64, skin: 'brown', shirt: 46, hat: 2, atv: true, atvSpeed: 18, atvType: 1, kidType: 4, hp: 90, facing: 1, state: 'atv' });
      add({ x: 10680, y: randLaneY(), nameId: 65, skin: 'brown', shirt: 46, hat: 2, kidType: 4, hp: 90, facing: -1 });
      add({ x: 10520, y: randLaneY(), nameId: 43, skin: 'pink', shirt: 39, hat: 12, facing: -1 });
      add({ x: 10820, y: randLaneY(), nameId: 74, skin: 'latin', shirt: 52, hat: 16, facing: -1 });
      state.killsGoal += 4;
      break;
    }
    case 'cp10': {
      // Final Boss SUNCHIPS beside the blue Subaru WRX + medkit enabled!
      state.medkitActive = true;
      add({ x: 11420, y: randLaneY(), nameId: 62, skin: 'pink', shirt: 23, hat: 1, facing: -1, hp: 50 });
      add({ x: 11520, y: randLaneY(), nameId: 63, skin: 'brown', shirt: 42, hat: 11, facing: -1, hp: 50 });
      const sc = add({
        x: 11660, y: 290, nameId: 101, skin: 'pink', isBoss: 2,
        hp: cfg.sunchipsMaxHp, state: 'intro', facing: -1,
      });
      sc.stateDur = 45;
      state.killsGoal += 3;
      break;
    }
  }
  void gx;
}

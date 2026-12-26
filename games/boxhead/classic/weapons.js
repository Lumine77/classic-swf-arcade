/**
 * Exact 1:1 weapon definitions, upgrade tree (x3..x125), character skins,
 * and level escalation formulas extracted from Boxhead 2Play Rooms (CUpgrades.as & CThing_Weapon_*.as).
 */

export const CLASSIC_CHARACTERS = [
  { id: 'bambo', name: 'BAMBO', desc: '红头带雇佣兵', shirt: '#1e1e20', pants: '#2c3329', skin: '#e8b896', hair: '#2a1d15', headband: '#e03c28', hat: null },
  { id: 'bon', name: 'BON', desc: 'SWAT 特警队员', shirt: '#213c6b', pants: '#192a4a', skin: '#e6b898', hair: '#1c1c1e', headband: null, hat: '#1b2c4c' },
  { id: 'bind', name: 'BIND', desc: '黑西装特工', shirt: '#171719', pants: '#111114', skin: '#ecc2a0', hair: '#2e2116', headband: null, bowtie: '#111', vest: '#f2f2f2' },
  { id: 'bert', name: 'BERT', desc: '迷彩陆军士兵', shirt: '#495a35', pants: '#384628', skin: '#e4b38e', hair: '#382a18', headband: null, hat: '#3d4f2b' },
];

export const CLASSIC_HERO_V45 = {
  id: 'hero', name: 'BOXHEAD', desc: '经典绿衣主角', shirt: '#348c3e', pants: '#263850', skin: '#ebb994', hair: '#332418', headband: '#ef7622', hat: null,
};

export const DIFFICULTIES = [
  { id: 'beginner', name: 'BEGINNER', startLevel: 1, upgradeScale: 1.0, hpScale: 1.0, speedScale: 0.92, devilStart: 3 },
  { id: 'intermediate', name: 'INTERMEDIATE', startLevel: 3, upgradeScale: 1.25, hpScale: 1.15, speedScale: 1.0, devilStart: 2 },
  { id: 'expert', name: 'EXPERT', startLevel: 6, upgradeScale: 1.5, hpScale: 1.35, speedScale: 1.12, devilStart: 1 },
  { id: 'nightmare', name: 'NIGHTMARE', startLevel: 10, upgradeScale: 2.0, hpScale: 1.6, speedScale: 1.25, devilStart: 1 },
];

export const WEAPON_DEFS = [
  {
    id: 'pistol', key: '1', name: 'Pistol', shortName: 'Pistol',
    baseAmmo: Infinity, auto: false, fireRate: 14, damage: 55, range: 260,
    spread: 0.04, pellets: 1, sound: 'weapon_pistol_fire', v5Sound: 'pistol',
    kind: 'bullet', unlockedAtStart: true, inV5: true,
  },
  {
    id: 'uzi', key: '2', name: 'UZI', shortName: 'UZI',
    baseAmmo: 100, auto: true, fireRate: 6, damage: 45, range: 220,
    spread: 0.1, pellets: 1, sound: 'weapon_uzi_fire', v5Sound: 'uzi',
    kind: 'bullet', unlockedAtStart: false, inV5: true,
  },
  {
    id: 'shotgun', key: '3', name: 'Shotgun', shortName: 'Shotgun',
    baseAmmo: 20, auto: false, fireRate: 26, damage: 55, range: 170,
    spread: 0.24, pellets: 5, sound: 'weapon_shotgun_fire', v5Sound: 'shotgun',
    kind: 'bullet', unlockedAtStart: false, inV5: true,
  },
  {
    id: 'barrel', key: '4', name: 'Barrel', shortName: 'Barrel',
    baseAmmo: 10, auto: false, fireRate: 16, damage: 220, range: 40,
    sound: 'object_barrel_place', v5Sound: 'barrel',
    kind: 'place_barrel', unlockedAtStart: false, inV5: true,
  },
  {
    id: 'grenade', key: '5', name: 'Grenade', shortName: 'Grenade',
    baseAmmo: 10, auto: false, fireRate: 24, damage: 240, range: 185,
    sound: 'shot_grenade_bounce', v5Sound: 'grenade_bounce',
    kind: 'grenade', unlockedAtStart: false, inV5: true,
  },
  {
    id: 'fakewall', key: '6', name: 'Fake Walls', shortName: 'Fake Wall',
    baseAmmo: 10, auto: false, fireRate: 14, damage: 0, range: 40,
    sound: 'object_barrel_place', v5Sound: 'barrel',
    kind: 'place_wall', unlockedAtStart: false, inV5: true,
  },
  {
    id: 'mine', key: '7', name: 'Claymore', shortName: 'Claymore',
    baseAmmo: 10, auto: false, fireRate: 16, damage: 260, range: 40,
    sound: 'weapon_mine_place', v5Sound: 'mineplace',
    kind: 'place_mine', unlockedAtStart: false, inV5: true,
  },
  {
    id: 'rocket', key: '8', name: 'Rocket', shortName: 'Rocket',
    baseAmmo: 20, auto: false, fireRate: 28, damage: 280, range: 520,
    sound: 'weapon_rocket_fire', v5Sound: 'missile',
    kind: 'rocket', unlockedAtStart: false, inV5: true,
  },
  {
    id: 'chargepack', key: '9', name: 'Charge Packs', shortName: 'Charges',
    baseAmmo: 10, auto: false, fireRate: 12, damage: 300, range: 40,
    sound: 'weapon_mine_place', v5Sound: 'mineplace',
    kind: 'place_charge', unlockedAtStart: false, inV5: false,
  },
  {
    id: 'railgun', key: '0', name: 'Railgun', shortName: 'Railgun',
    baseAmmo: 20, auto: false, fireRate: 30, damage: 340, range: 360,
    sound: 'weapon_railgun_fire', v5Sound: 'railgun_1',
    kind: 'railgun', unlockedAtStart: false, inV5: false,
  },
];

// Exact 1:1 upgrade list from CUpgrades.as (multipliers 3..125)
export const CLASSIC_UPGRADES = [
  { mult: 3, target: 'pistol', prop: 'FastFire', name: 'Pistol+: Fast Fire' },
  { mult: 5, target: 'player', prop: 'NW_uzi', weapon: 'uzi', name: 'New Weapon: UZI (Key 2)' },
  { mult: 8, target: 'pistol', prop: 'DoubleDamage', name: 'Pistol+: Double Damage' },
  { mult: 10, target: 'player', prop: 'NW_shotgun', weapon: 'shotgun', name: 'New Weapon: Shotgun (Key 3)' },
  { mult: 13, target: 'uzi', prop: 'RapidFire', name: 'UZI+: Rapid Fire' },
  { mult: 15, target: 'player', prop: 'NW_barrel', weapon: 'barrel', name: 'New Weapon: Barrel (Key 4)' },
  { mult: 17, target: 'uzi', prop: 'DoubleAmmo', name: 'UZI+: Double Ammo' },
  { mult: 18, target: 'shotgun', prop: 'FastFire', name: 'Shotgun+: Fast Fire' },
  { mult: 20, target: 'player', prop: 'NW_grenade', weapon: 'grenade', name: 'New Weapon: Grenade (Key 5)' },
  { mult: 21, target: 'shotgun', prop: 'DoubleAmmo', name: 'Shotgun+: Double Ammo' },
  { mult: 23, target: 'uzi', prop: 'LongShot', name: 'UZI+: Long Shot' },
  { mult: 26, target: 'barrel', prop: 'DoubleAmmo', name: 'Barrel+: Double Ammo' },
  { mult: 30, target: 'player', prop: 'NW_fakewall', weapon: 'fakewall', name: 'New Weapon: Fake walls (Key 6)' },
  { mult: 31, target: 'shotgun', prop: 'WideShot', name: 'Shotgun+: Wide Shot' },
  { mult: 32, target: 'barrel', prop: 'BigBang', name: 'Barrel+: Big Bang' },
  { mult: 33, target: 'grenade', prop: 'ClusterExplode', name: 'Grenade+: Cluster Explode' },
  { mult: 35, target: 'shotgun', prop: 'LongShot', name: 'Shotgun+: Long Shot' },
  { mult: 36, target: 'barrel', prop: 'QuadAmmo', name: 'Barrel+: Quad Ammo' },
  { mult: 37, target: 'fakewall', prop: 'DoubleAmmo', name: 'Fake Wall+: Double Ammo' },
  { mult: 39, target: 'uzi', prop: 'QuadAmmo', name: 'UZI+: Quad Ammo' },
  { mult: 40, target: 'player', prop: 'NW_mine', weapon: 'mine', name: 'New Weapon: Claymore (Key 7)' },
  { mult: 41, target: 'shotgun', prop: 'QuadAmmo', name: 'Shotgun+: Quad Ammo' },
  { mult: 42, target: 'grenade', prop: 'DoubleAmmo', name: 'Grenade+: Double Ammo' },
  { mult: 43, target: 'shotgun', prop: 'RapidFire', name: 'Shotgun+: Rapid Fire' },
  { mult: 44, target: 'barrel', prop: 'BiggerBang', name: 'Barrel+: Bigger Bang' },
  { mult: 45, target: 'grenade', prop: 'BigBang', name: 'Grenade+: Big Bang' },
  { mult: 47, target: 'mine', prop: 'ClusterExplode', name: 'Claymore+: Cluster Explode' },
  { mult: 48, target: 'uzi', prop: 'DoubleDamage', name: 'UZI+: Double Damage' },
  { mult: 50, target: 'player', prop: 'NW_rocket', weapon: 'rocket', name: 'New Weapon: Rocket (Key 8)' },
  { mult: 51, target: 'shotgun', prop: 'WiderShot', name: 'Shotgun+: Wider Shot' },
  { mult: 52, target: 'grenade', prop: 'QuadAmmo', name: 'Grenade+: Quad Ammo' },
  { mult: 53, target: 'fakewall', prop: 'QuadAmmo', name: 'Fake Wall+: Quad Ammo' },
  { mult: 54, target: 'mine', prop: 'DoubleAmmo', name: 'Claymore+: Double Ammo' },
  { mult: 55, target: 'player', prop: 'NW_chargepack', weapon: 'chargepack', name: 'New Weapon: Chargepack (Key 9)' },
  { mult: 56, target: 'shotgun', prop: 'DoubleDamage', name: 'Shotgun+: Double Damage' },
  { mult: 57, target: 'grenade', prop: 'BiggerBang', name: 'Grenade+: Bigger Bang' },
  { mult: 58, target: 'mine', prop: 'BigBang', name: 'Claymore+: Big Bang' },
  { mult: 59, target: 'rocket', prop: 'FastFire', name: 'Rocket+: Fast Fire' },
  { mult: 61, target: 'uzi', prop: 'InfinateRange', name: 'UZI+: Infinate Range' },
  { mult: 62, target: 'mine', prop: 'BiggerBang', name: 'Claymore+: Bigger Bang' },
  { mult: 63, target: 'chargepack', prop: 'ClusterExplode', name: 'Charge Pack+: Cluster Explode' },
  { mult: 64, target: 'mine', prop: 'QuadAmmo', name: 'Claymore+: Quad Ammo' },
  { mult: 66, target: 'rocket', prop: 'DoubleAmmo', name: 'Rocket+: Double Ammo' },
  { mult: 68, target: 'chargepack', prop: 'DoubleAmmo', name: 'Charge Pack+: Double Ammo' },
  { mult: 70, target: 'player', prop: 'NW_railgun', weapon: 'railgun', name: 'New Weapon: Railgun (Key 0)' },
  { mult: 72, target: 'rocket', prop: 'BigBang', name: 'Rocket+: Big Bang' },
  { mult: 74, target: 'chargepack', prop: 'BigBang', name: 'Charge Pack+: Big Bang' },
  { mult: 76, target: 'chargepack', prop: 'QuadAmmo', name: 'Charge Pack+: Quad Ammo' },
  { mult: 78, target: 'railgun', prop: 'FastFire', name: 'Railgun+: Fast Fire' },
  { mult: 80, target: 'railgun', prop: 'DoubleAmmo', name: 'Railgun+: Double Ammo' },
  { mult: 85, target: 'rocket', prop: 'QuadAmmo', name: 'Rocket+: Quad Ammo' },
  { mult: 90, target: 'uzi', prop: 'QuadDamage', name: 'UZI+: Quad Damage' },
  { mult: 95, target: 'chargepack', prop: 'BiggerBang', name: 'Charge Pack+: Bigger Bang' },
  { mult: 100, target: 'railgun', prop: 'RapidFire', name: 'Railgun+: Rapid Fire' },
  { mult: 105, target: 'rocket', prop: 'BiggerBang', name: 'Rocket+: Bigger Bang' },
  { mult: 110, target: 'railgun', prop: 'QuadAmmo', name: 'Railgun+: Quad Ammo' },
  { mult: 120, target: 'rocket', prop: 'RapidFire', name: 'Rocket+: Rapid Fire' },
  { mult: 125, target: 'railgun', prop: 'LongShot', name: 'Railgun+: Long Shot' },
];

export function computeWeaponStats(def, upgradesSet) {
  const has = (p) => upgradesSet.has(`${def.id}:${p}`);
  let fireRate = def.fireRate;
  if (has('RapidFire')) fireRate = Math.max(2, Math.round(def.fireRate * 0.45));
  else if (has('FastFire')) fireRate = Math.max(3, Math.round(def.fireRate * 0.68));

  let damage = def.damage;
  if (has('QuadDamage')) damage *= 4;
  else if (has('DoubleDamage')) damage *= 2;

  let maxAmmo = def.baseAmmo;
  if (Number.isFinite(maxAmmo)) {
    if (has('QuadAmmo')) maxAmmo *= 4;
    else if (has('DoubleAmmo')) maxAmmo *= 2;
  }

  let range = def.range;
  if (has('InfinateRange')) range = 1600;
  else if (has('LongShot')) range = Math.round(def.range * 1.65);

  let pellets = def.pellets || 1;
  let spread = def.spread || 0;
  if (def.id === 'shotgun') {
    if (has('WiderShot')) { pellets = 11; spread = 0.56; }
    else if (has('WideShot')) { pellets = 8; spread = 0.38; }
  }

  let blastRadius = 62;
  if (has('BiggerBang')) blastRadius = 118;
  else if (has('BigBang')) blastRadius = 88;

  const cluster = has('ClusterExplode');

  return { fireRate, damage, maxAmmo, range, pellets, spread, blastRadius, cluster };
}

export function getLevelConfig(level, difficulty, devilsEnabled, isV5) {
  const effLevel = level + (difficulty.startLevel - 1);
  const zombieTotal = Math.min(200, 10 + (effLevel - 1) * 5);
  const zombieMaxActive = Math.min(60, 8 + (effLevel - 1) * 4);
  const zombieSpawnTicks = Math.max(12, Math.round(45 - effLevel * 2.2));
  const zombieSpeed = Math.min(2.6, (0.72 + effLevel * 0.045) * difficulty.speedScale);
  const zombieHp = Math.round((85 + effLevel * 8) * difficulty.hpScale);

  const allowDevils = !isV5 && devilsEnabled && effLevel >= difficulty.devilStart;
  const devilTotal = allowDevils ? Math.max(1, Math.floor(1 + (effLevel - difficulty.devilStart) * 0.65)) : 0;
  const devilMaxActive = allowDevils ? Math.min(5, Math.max(1, Math.floor(1 + (effLevel - difficulty.devilStart) * 0.35))) : 0;
  const devilSpawnTicks = Math.max(60, Math.round(180 - effLevel * 4));
  const devilSpeed = Math.min(2.2, (0.85 + effLevel * 0.03) * difficulty.speedScale);
  const devilHp = Math.round((480 + effLevel * 35) * difficulty.hpScale);

  return {
    zombieTotal, zombieMaxActive, zombieSpawnTicks, zombieSpeed, zombieHp,
    devilTotal, devilMaxActive, devilSpawnTicks, devilSpeed, devilHp,
  };
}

// Authentic Dad 'n Me (DefineSprite_1745/frame_1/DoAction.as) kid names,
// checkpoint wave definitions, and Standard vs Invincible parameters.

export const KID_NAMES = {
  4: 'MARCUS',
  7: 'TANK',
  8: 'FARTER',
  10: 'RONALD',
  13: 'HARRY',
  14: 'ROBBIE',
  15: 'JOEY',
  16: 'WINSTON',
  19: 'ORVIL',
  20: 'SIMON',
  22: 'RANDY',
  25: 'EDMUND',
  27: 'MATT',
  28: 'ILLWILL',
  29: 'HERBERT',
  30: 'DEWEY',
  36: 'JOSE',
  37: 'NATE',
  43: 'HAROLD',
  46: 'BRANDON',
  47: 'SHOK',
  48: 'DOMINIC',
  49: 'ROGER',
  50: 'BEN',
  51: 'SAM',
  57: 'TOMMY',
  58: 'CHUK',
  59: 'THUD',
  60: 'AFRONINJA',
  61: 'CAPONE',
  62: 'BEEF',
  63: 'MARIO',
  64: 'FLIP D',
  65: 'GUNRIO',
  66: 'WADE',
  67: 'JARED',
  68: 'DANNY',
  69: 'KNOX',
  70: 'JAMES',
  71: 'BRUCE',
  72: 'CHAZ',
  73: 'ZAP',
  74: 'JOSH',
  100: 'WILBUR',
  101: 'SUNCHIPS',
};

// Exact skin tint palettes from DoAction.as lines 5858-5911
export const SKIN_COLORS = {
  pink: { rb: 0, gb: 0, bb: 0 },
  brown: { rb: -61, gb: -56, bb: -121 },
  beige: { rb: -25, gb: 0, bb: -60 },
  latin: { rb: -25, gb: 0, bb: -95 },
};

// Exact Standard vs Invincible (狂扁小豆豆无敌版) AS2 diff values
export function getVersionConfig(version) {
  if (version === 'god') {
    return {
      version: 'god',
      skipTitle: true,
      playerMaxHp: 1000000,
      lockHp: true,
      punchLow: 15,
      punchMedium: 24,
      punchHigh: 33,
      punchMax: 45,
      initialRage: 1000,
      rageGoal: 100,
      boss1MaxHp: 800,
      sunchipsMaxHp: 1600,
      label: '无敌版 · 3×攻击 · 永久满怒',
    };
  }
  return {
    version: 'standard',
    skipTitle: false,
    playerMaxHp: 100,
    lockHp: false,
    punchLow: 5,
    punchMedium: 8,
    punchHigh: 11,
    punchMax: 15,
    initialRage: 0,
    rageGoal: 1000,
    boss1MaxHp: 200,
    sunchipsMaxHp: 400,
    label: '原版 · Dad \'n Me',
  };
}

// World coordinates from DefineSprite_1745 child placements (game_x=2600, game_y=150)
export const WORLD_CONSTANTS = {
  WIDTH: 640,
  HEIGHT: 480,
  FPS: 30,
  GRAVITY: 3,
  DASH_WINDOW: 6,
  LANE_MIN_Y: 138,
  LANE_MAX_Y: 442,
  INIT_GAME_X: 2600,
  INIT_LIMIT_LEFT: -1365,
  INIT_LIMIT_RIGHT: -160,
  SANDBOX: { x: -290.6, y: 281.1, w: 195, h: 98 },
  SANDCASTLE: { x: -364.2, y: 295.8 },
  SOCCER_FIELD: { x: 2307.8, y: 288.4, goalLeftX: 1886.8, goalRightX: 2725.8 },
  KIDLINE: { x: 3066.3, y: 256.2 },
  UPS_TRUCK: { x: 3431.9, y: 251.9 },
  BBALL_HOOP: { x: 5550.9, y: 174.4 },
  MEDKIT: { x: 11311.6, y: 360.9 },
  WRX: { x: 11691.0, y: 145.0 },
  SWING3: { x: 1397.8, y: 259.9 },
};

// Exact interactive objects placed in DefineSprite_1745 (object1..object12)
export function createInitialObjects() {
  return [
    { id: 'object1', kind: 'trash_green', x: 912.9, y: 375.4, z: 0, vx: 0, vy: 0, rot: 0, w: 46, h: 72, explode: false, weight: 2, grab: true, active: true, state: 'stand', bounces: 0, gravityMod: 0 },
    { id: 'object2', kind: 'propane', x: 249.4, y: 240.0, z: 0, vx: 0, vy: 0, rot: 0, w: 34, h: 66, explode: true, weight: 2, grab: true, active: true, state: 'stand', bounces: 0, gravityMod: 0 },
    { id: 'object3', kind: 'propane', x: 212.4, y: 218.9, z: 0, vx: 0, vy: 0, rot: 0, w: 34, h: 66, explode: true, weight: 2, grab: true, active: true, state: 'stand', bounces: 0, gravityMod: 0 },
    { id: 'object4', kind: 'propane', x: 283.4, y: 218.9, z: 0, vx: 0, vy: 0, rot: 0, w: 34, h: 66, explode: true, weight: 2, grab: true, active: true, state: 'stand', bounces: 0, gravityMod: 0 },
    { id: 'object5', kind: 'pelican', x: 676.4, y: 368.4, z: 0, vx: 0, vy: 0, rot: 0, w: 58, h: 98, explode: false, weight: 0, grab: false, active: true, state: 'stand', bounceTimer: 0, bounces: 0, gravityMod: 0 },
    { id: 'bball', kind: 'bball', x: -3459.8, y: 183.4, z: 0, vx: 0, vy: 0, rot: 0, w: 32, h: 32, explode: false, weight: 0, grab: false, autotake: true, active: false, state: 'stand', bounces: 2, gravityMod: -2 },
    { id: 'drugmart_trash', kind: 'trash_blue', x: 6275.9, y: 144.9, z: 0, vx: 0, vy: 0, rot: 0, w: 46, h: 72, explode: false, weight: 2, grab: true, active: true, state: 'stand', bounces: 0, gravityMod: 0 },
    { id: 'soccerball', kind: 'soccerball', x: -3460.8, y: 269.4, z: 0, vx: 0, vy: 0, rot: 0, w: 32, h: 32, explode: false, weight: 0, grab: false, autotake: true, active: false, state: 'stand', bounces: 2, gravityMod: -2 },
    { id: 'mower', kind: 'mower', x: 4363.7, y: 148.4, z: 0, vx: 0, vy: 0, rot: 0, w: 52, h: 52, explode: true, weight: 3, grab: true, active: true, state: 'stand', bounces: 0, gravityMod: 0 },
    { id: 'propaine4', kind: 'propane', x: 9224.5, y: 167.4, z: 0, vx: 0, vy: 0, rot: 0, w: 34, h: 66, explode: true, weight: 2, grab: true, active: true, state: 'stand', bounces: 0, gravityMod: 0 },
    { id: 'propaine5', kind: 'propane', x: 12070.2, y: 172.4, z: 0, vx: 0, vy: 0, rot: 0, w: 34, h: 66, explode: true, weight: 2, grab: true, active: true, state: 'stand', bounces: 0, gravityMod: 0 },
    { id: 'propaine6', kind: 'propane', x: 12162.2, y: 183.4, z: 0, vx: 0, vy: 0, rot: 0, w: 34, h: 66, explode: true, weight: 2, grab: true, active: true, state: 'stand', bounces: 0, gravityMod: 0 },
  ];
}

// Checkpoint limits matching f_KidDie lines 74-137 (cumulative right boundary deltas)
export const CHECKPOINTS = [
  { id: 0, name: 'Almond Hands Park', zh: '公园入口', minX: -1365, maxX: -160, spawnX: -540, spawnY: 310 },
  { id: 1, name: 'Playground · WILBUR', zh: '游乐场', minX: -190, maxX: 1210, spawnX: -100, spawnY: 300 },
  { id: 2, name: 'Swing Set · CHUK', zh: '秋千区', minX: 1120, maxX: 1760, spawnX: 1170, spawnY: 310 },
  { id: 3, name: 'Soccer Field · 2v2', zh: '足球场', minX: 1660, maxX: 2910, spawnX: 1760, spawnY: 300 },
  { id: 4, name: 'Bus Stop · UPS', zh: '公交站', minX: 2810, maxX: 4010, spawnX: 2900, spawnY: 310 },
  { id: 5, name: 'Lawnmower Lane', zh: '割草机巷', minX: 3800, maxX: 4710, spawnX: 3920, spawnY: 310 },
  { id: 6, name: 'Basketball Court', zh: '篮球场', minX: 4710, maxX: 5910, spawnX: 4860, spawnY: 310 },
  { id: 7, name: 'Drug Mart · ATVs', zh: '商店街', minX: 5910, maxX: 6910, spawnX: 6040, spawnY: 310 },
  { id: 8, name: 'Ghetto Ninjas', zh: '贫民窟忍者', minX: 7610, maxX: 8910, spawnX: 7740, spawnY: 310 },
  { id: 9, name: 'ATV Ambush', zh: '精英ATV伏击', minX: 9410, maxX: 10910, spawnX: 9540, spawnY: 310 },
  { id: 10, name: 'WRX Finale · SUNCHIPS', zh: '最终决战', minX: 10950, maxX: 12510, spawnX: 11100, spawnY: 300 },
];

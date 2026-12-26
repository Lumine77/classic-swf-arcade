/**
 * Boxhead: The Nightmare 1:1 Native HTML5 Engine (Port of Sean Cooper's AS3 `bxhnm` engine)
 * Powers:
 *   - 僵尸危机 6     (Boxhead: The Nightmare — Bambo & Binny)
 *   - 僵尸危机圣诞版  (Boxhead: The Nightmare — X-MAS v2.2)
 *   - 僵尸危机 7     (Boxhead: The Nightmare — Biever & Baby v3.94)
 *
 * Driven directly by the extracted WAD data tables (Peep, Weapon, Shot, Affect, Item,
 * Battlefield, L_* wave scripts), extracted map geometry + PNG renders, 200 FL3D PNG
 * multi-direction spritesheets, and 60 original extracted SFX + music track.
 */
import { SoundManager } from '../../../js/core/audio.js';
import { InputManager } from '../../../js/core/input.js';
import { Storage } from '../../../js/core/storage.js';
import { FL3DSpriteBank } from './sprites.js';
import { NightmareMenuController } from './menus.js';

const TILE_W = 20;
const TILE_H = 14;
const EDGE_PADDING = 10;
const TICK_HZ = 24; // Exact GWorld.SECONDTICKS = 24!
const GRAVITY = 0.05; // Exact GWorld.GRAVITY = 0.05!

function rad2fl3dDeg(rad) {
  // Exact WPoint3.rad2deg formula from decompiled AS3!
  return ((rad * 180) / Math.PI + 450) % 360;
}

export async function launchNightmareBoxhead({ version, canvas, overlay }) {
  const app = new NightmareBoxheadApp(version, canvas, overlay);
  await app.init();
  return app;
}

class NightmareBoxheadApp {
  constructor(version, canvas, overlay) {
    this.version = version; // '6' | 'xmas' | '7'
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.overlay = overlay;
    this.input = new InputManager(canvas);
    this.sound = new SoundManager('nightmare/assets/audio');
    this.sprites = new FL3DSpriteBank(version);
    this.menu = new NightmareMenuController(this);

    this.data = null;
    this.battlefields = [];
    this.characters = [];
    this.peepMap = new Map();
    this.weaponMap = new Map();
    this.shotMap = new Map();
    this.affectMap = new Map();
    this.itemMap = new Map();
    this.mapImages = new Map();

    // Default 45° isometric WASD for X-MAS (matching floor hints in 圣诞版.swf!)
    this.isoMove = version === 'xmas';
    this.selectedBfId = null;
    this.selectedCharId = null;
    this.profile = null;

    this.state = 'menu';
    this.world = null;
    this._lastTime = 0;
    this._accum = 0;
  }

  async init() {
    this.overlay.innerHTML = `<div class="bh-screen" style="align-items:center;justify-content:center;background:#100e0d;font-size:15px;letter-spacing:0.12em;color:#f4c828;font-weight:700;">LOADING NIGHTMARE ASSETS...</div>`;
    const [dataRes] = await Promise.all([
      fetch(`nightmare/data/v${this.version}_data.json`),
      this.sprites.init(),
      this.sound.loadManifest('nightmare/data/sounds.json'),
    ]);
    this.data = await dataRes.json();
    this._indexTables();
    this._loadProfile();
    await Promise.all([
      ...this.battlefields.map((bf) => this._ensureMapImage(bf.mapObj.image)),
      this.sprites.preloadAll(),
      this.sound.preload(),
    ]);
    this.menu.showMainMenu();
    this._lastTime = performance.now();
    this._loop(this._lastTime);
  }

  _indexTables() {
    for (const p of this.data.Peep || []) if (p.id) this.peepMap.set(p.id, p);
    for (const w of this.data.Weapon || []) if (w.id) this.weaponMap.set(w.id, w);
    for (const s of this.data.Shot || []) if (s.id) this.shotMap.set(s.id, s);
    for (const a of this.data.Affect || []) if (a.id) this.affectMap.set(a.id, a);
    for (const it of this.data.Item || []) if (it.id) this.itemMap.set(it.id, it);

    // Filter Battlefields to those whose extracted maps exist, sorted by authentic `order`
    const maps = this.data.Maps || {};
    this.battlefields = (this.data.Battlefield || [])
      .filter((bf) => bf.mapSymbol && maps[bf.mapSymbol] && bf._title && !bf._title.startsWith('_'))
      .map((bf) => ({ ...bf, mapObj: maps[bf.mapSymbol] }))
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

    // Version-authentic Character roster (all characters that have actual FL3D sprite assets!)
    const versionChars = {
      '6': ['bambo', 'osama', 'bieber', 'gaga'],
      'xmas': ['santa', 'elf'],
      '7': ['gaga', 'bieber'],
    }[this.version] || ['bambo'];

    this.characters = versionChars
      .map((id) => this.peepMap.get(id))
      .filter(Boolean);
    if (!this.characters.length) {
      this.characters = (this.data.Peep || []).filter((p) => p.group === 'player').slice(0, 4);
    }

    this.selectedBfId = this.battlefields[0]?.id;
    this.selectedCharId = this.characters[0]?.id;
  }

  _loadProfile() {
    const key = `bh_nm_profile_${this.version}`;
    const saved = Storage.get(key);
    const startCoins = this.version === '6' ? 5000 : 10000;
    const defaultMaps = this.battlefields
      .filter((b, i) => b._state === 'owned' || i === 0)
      .map((b) => b.id);
    const defaultChars = [this.characters[0]?.id].filter(Boolean);

    if (saved) {
      this.profile = saved;
      if (!this.profile.unlockedMaps?.length) this.profile.unlockedMaps = defaultMaps;
      if (!this.profile.unlockedChars?.length) this.profile.unlockedChars = defaultChars;
    } else {
      const startWeapons = new Set();
      for (const ch of this.characters) {
        for (const w of ch.startWeapons || []) startWeapons.add(w);
      }
      this.profile = {
        coins: startCoins,
        lives: this.version === 'xmas' ? 2 : 3,
        charLevel: 0,
        unlockedMaps: defaultMaps,
        unlockedChars: defaultChars,
        ownedWeapons: [...startWeapons],
        weaponUpgrades: {},
        loadouts: {},
      };
      this.saveProfile();
    }
    this.ensureLoadoutForChar(this.selectedCharId);
  }

  ensureLoadoutForChar(charId) {
    const ch = this.peepMap.get(charId);
    if (!ch) return;
    if (!this.profile.loadouts[charId] || !this.profile.loadouts[charId].length) {
      const starts = (ch.startWeapons || []).filter((wid) => this.weaponMap.has(wid)).slice(0, 6);
      this.profile.loadouts[charId] = starts.length ? starts : ['knife', 'pistol', 'uzi'];
      for (const w of this.profile.loadouts[charId]) {
        if (!this.profile.ownedWeapons.includes(w)) this.profile.ownedWeapons.push(w);
      }
      this.saveProfile();
    }
  }

  saveProfile() {
    Storage.set(`bh_nm_profile_${this.version}`, this.profile);
  }

  getSelectedBattlefield() {
    return this.battlefields.find((b) => b.id === this.selectedBfId) || this.battlefields[0];
  }

  getSelectedCharacter() {
    return this.characters.find((c) => c.id === this.selectedCharId) || this.characters[0];
  }

  async _ensureMapImage(relUrl) {
    if (this.mapImages.has(relUrl)) return this.mapImages.get(relUrl);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { this.mapImages.set(relUrl, img); resolve(img); };
      img.onerror = () => resolve(null);
      img.src = `nightmare/${relUrl}`;
    });
  }

  async startMatch() {
    this.sound.ensureContext();
    this.menu.clear();
    const bf = this.getSelectedBattlefield();
    const ch = this.getSelectedCharacter();
    this.ensureLoadoutForChar(ch.id);

    const mapImg = await this._ensureMapImage(bf.mapObj.image);

    // Preload key FL3D spritesheets for chosen character & common enemies/items
    const preload = [
      `player/${ch.asset}/dying.png`, `player/${ch.asset}/dead.png`, `player/${ch.asset}/hit.png`,
      'enemy/zombie/walk.png', 'enemy/zombie/attack.png', 'enemy/zombie/dying.png', 'enemy/zombie/dead.png',
      'enemy/devil/walk.png', 'enemy/devil/attack.png', 'enemy/devil/dying.png',
      'enemy/mummy/walk.png', 'enemy/bomber/run.png', 'enemy/troll/walk.png',
      'items/other/barrel.png', 'items/other/shell_bullet.png', 'items/other/grenade.png',
      'items/pickup/coin_gold.png', 'items/turret/minigun.png', 'items/turret/mortar.png',
      'items/turret/laser.png', 'items/turret/rocket.png', 'items/turret/railgun.png',
      'items/turret/50calibre.png', 'items/wall/barricade.png', 'items/wall/crate.png',
      'items/wall/sandbag.png', 'items/wall/tire.png',
    ];
    for (const wid of this.profile.loadouts[ch.id] || []) {
      const res = this.sprites.resolvePlayerSheet(ch.asset, 'walk', wid);
      if (res) this.sprites.ensureImage(res);
    }
    this.sprites.preloadPaths(preload);

    this.world = new NightmareWorld(this, bf, ch, mapImg);
    this.state = 'playing';
    this.menu.mountInGameControls();
    this.sound.playMusic('track_1');
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.menu.showPauseModal();
    } else if (this.state === 'paused') {
      this.state = 'playing';
      const modal = this.overlay.querySelector('#nm-pause-modal');
      if (modal) modal.remove();
    }
  }

  quitToMenu() {
    this.sound.stopMusic();
    this.state = 'menu';
    this.world = null;
    this.menu.showBattlefieldSelect();
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const rawDt = Math.min(0.1, (now - this._lastTime) / 1000);
    this._lastTime = now;

    if (this.state === 'playing' && this.world) {
      if (this.input.wasPressed('KeyP')) {
        this.togglePause();
      } else {
        const step = 1 / TICK_HZ;
        this._accum += rawDt;
        let maxSteps = 4;
        while (this._accum >= step && maxSteps-- > 0) {
          this.world.tickStep();
          this._accum -= step;
        }
        this.world.render(this.ctx, this.canvas.width, this.canvas.height);
      }
    } else if ((this.state === 'paused' || this.state === 'gameover') && this.world) {
      if (this.state === 'paused' && this.input.wasPressed('KeyP')) this.togglePause();
      this.world.render(this.ctx, this.canvas.width, this.canvas.height);
    }

    this.input.endFrame();
  }
}

// ============================================================
// NIGHTMARE WORLD SIMULATION (1:1 Port of bxhnm.world.GWorld)
// ============================================================
class NightmareWorld {
  constructor(app, bf, charDef, mapImg) {
    this.app = app;
    this.bf = bf;
    this.map = bf.mapObj;
    this.charDef = charDef;
    this.mapImg = mapImg;
    this.mapW = this.map.mapWidth;
    this.mapH = this.map.mapHeight;
    this.pxW = this.map.pixelWidth;
    this.pxH = this.map.pixelHeight;

    // Persistent decal canvas at 0.5x scale (lightweight & crisp)
    this.decalScale = 0.5;
    this.decalCanvas = document.createElement('canvas');
    this.decalCanvas.width = Math.max(1, Math.ceil(this.pxW * this.decalScale));
    this.decalCanvas.height = Math.max(1, Math.ceil(this.pxH * this.decalScale));
    this.decalCtx = this.decalCanvas.getContext('2d');

    // Tile collision grid & BFS flow-field navigation
    this.solidGrid = new Uint8Array(this.mapW * this.mapH);
    this.navDist = new Int16Array(this.mapW * this.mapH);
    this._bakeMapCollisions();

    // Entities
    this.player = null;
    this.enemies = [];
    this.items = []; // turrets, walls, barrels, mines, airstrikes
    this.shots = [];
    this.shells = [];
    this.pickups = [];
    this.effects = [];
    this.floaters = [];

    // Wave / Level state parsed directly from L_*.txt!
    this.levelRows = app.data.Levels?.[bf.levelURI] || [];
    this.wavesByNum = this._parseWaveGroups(this.levelRows);
    this.waveNum = 1;
    this.waveSpawnQueues = [];
    this.waveWaitTicks = 48; // 2s intro countdown
    this.waveEndTicks = 0;

    // Scoring & Progression
    this.tick = 0;
    this.score = 0;
    this.kills = 0;
    this.multiplier = 1;
    this.maxMultiplier = 1;
    this.multTimer = 0;
    this.coinsEarned = 0;
    this.lives = app.profile.lives;
    this.maxLives = app.profile.lives;
    this.toast = '';
    this.toastTimer = 0;
    this.shake = 0;
    this.camX = 0;
    this.camY = 0;
    this._navTick = 0;

    this._initPlayerAndItems();
    this._startWave(1);
    this._recomputeNav();
    this.camX = this.player.x * TILE_W;
    this.camY = this.player.y * TILE_H;
  }

  _bakeMapCollisions() {
    this.solidGrid.fill(0);
    for (const [bx, by, bw, bh] of this.map.colBoxes || []) {
      const x0 = Math.max(0, Math.floor(bx));
      const y0 = Math.max(0, Math.floor(by));
      const x1 = Math.min(this.mapW - 1, Math.floor(bx + bw));
      const y1 = Math.min(this.mapH - 1, Math.floor(by + bh));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          this.solidGrid[y * this.mapW + x] = 1;
        }
      }
    }
    for (const [cx, cy, r] of this.map.colCircles || []) {
      const rad = Math.max(0.5, r);
      const x0 = Math.max(0, Math.floor(cx - rad));
      const y0 = Math.max(0, Math.floor(cy - rad));
      const x1 = Math.min(this.mapW - 1, Math.ceil(cx + rad));
      const y1 = Math.min(this.mapH - 1, Math.ceil(cy + rad));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= rad) {
            this.solidGrid[y * this.mapW + x] = 1;
          }
        }
      }
    }
  }

  _recomputeNav() {
    this.navDist.fill(9999);
    const blocked = new Uint8Array(this.solidGrid);
    for (const it of this.items) {
      if (it.kind === 'wall' && !it.dead) {
        const ix = Math.floor(it.x);
        const iy = Math.floor(it.y);
        if (ix >= 0 && ix < this.mapW && iy >= 0 && iy < this.mapH) {
          blocked[iy * this.mapW + ix] = 2;
        }
      }
    }
    const px = Math.max(0, Math.min(this.mapW - 1, Math.floor(this.player.x)));
    const py = Math.max(0, Math.min(this.mapH - 1, Math.floor(this.player.y)));
    const q = [py * this.mapW + px];
    this.navDist[q[0]] = 0;
    let head = 0;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (head < q.length) {
      const cur = q[head++];
      const cx = cur % this.mapW;
      const cy = (cur / this.mapW) | 0;
      const nd = this.navDist[cur] + 1;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= this.mapW || ny < 0 || ny >= this.mapH) continue;
        const ni = ny * this.mapW + nx;
        if (blocked[ni] !== 0) continue;
        if (nd < this.navDist[ni]) {
          this.navDist[ni] = nd;
          q.push(ni);
        }
      }
    }
  }

  _parseWaveGroups(rows) {
    const byLv = new Map();
    for (const r of rows) {
      const lv = Number(r.level || 1);
      if (!byLv.has(lv)) byLv.set(lv, []);
      byLv.get(lv).push(r);
    }
    return byLv;
  }

  _initPlayerAndItems() {
    const spawns = this.map.peepSpawns || {};
    const pSpawns = spawns.player_primary || spawns.player || [[this.mapW / 2, this.mapH / 2]];
    const [sx, sy] = pSpawns[0];

    const lvBonus = this.app.profile.charLevel || 0;
    const baseHp = (this.charDef.health || 200) * (1 + lvBonus * 0.15);
    const baseSpeed = (this.charDef.speed || 0.25) * (1 + lvBonus * 0.08);

    const loadoutIds = this.app.profile.loadouts[this.charDef.id] || ['knife', 'pistol', 'uzi'];
    const weapons = loadoutIds.map((wid) => {
      const def = this.app.weaponMap.get(wid) || { id: wid, _title: wid, ammo: 0, rate: 0.25, shot: 'bullet' };
      const upgLv = this.app.profile.weaponUpgrades[wid] || 0;
      const isInf = !def.ammo || def.ammo === 0 || def.kind === 'melee';
      const maxAmmo = isInf ? Infinity : Math.round(def.ammo * (1 + upgLv * 0.35));
      return {
        id: def.id,
        def,
        upgLv,
        ammo: maxAmmo,
        maxAmmo,
        cooldown: 0,
      };
    });

    this.player = {
      x: sx, y: sy, z: 0, radius: this.charDef.radius || 0.45,
      rotDeg: 180, animPhase: 0, moving: false,
      hp: baseHp, maxHp: baseHp, speed: baseSpeed,
      weapons, weaponIdx: Math.min(1, weapons.length - 1),
      attackAnim: 0, hitFlash: 0, invuln: 36,
      dying: false, deadTimer: 0, respawnTimer: 0,
    };

    // Spawn pre-placed map turrets, barricades, sandbags, crates & barrels from map_gfx_1.swf!
    for (const [itemId, coords] of Object.entries(this.map.itemSpawns || {})) {
      for (const [ix, iy] of coords) {
        this._spawnWorldItem(itemId, ix, iy, true);
      }
    }
    this._showToast(`${this.player.weapons[this.player.weaponIdx]?.def._title?.toUpperCase() || 'WEAPON'} SELECTED!`);
  }

  _spawnWorldItem(itemId, x, y, preplaced = false) {
    const itDef = this.app.itemMap.get(itemId);
    const wDef = this.app.weaponMap.get(itemId);
    const isTurret = itemId.startsWith('turret_');
    const isWall = itemId.startsWith('wall_');
    const isBarrel = itemId === 'barrel';
    const isMine = itemId === 'mine';
    const isAirstrike = itemId.startsWith('airstrike_');

    if (isAirstrike) {
      this.items.push({
        id: itemId, kind: 'airstrike', x, y, timer: 36, strikesLeft: itemId === 'airstrike_nuke' ? 1 : 6,
        interval: 6, radius: itemId === 'airstrike_nuke' ? 10 : 4.2, damage: itemId === 'airstrike_nuke' ? 2400 : 900,
        napalm: itemId === 'airstrike_napalm', dead: false,
      });
      this.app.sound.play('airstrike_place', 0.85);
      return;
    }

    const hp = isBarrel ? 50 : isWall ? (itDef?.health || 600) : isTurret ? (itDef?.health || 450) : 100;
    const radius = isBarrel ? 0.42 : isWall ? 0.55 : isTurret ? 0.52 : 0.35;
    this.items.push({
      id: itemId,
      kind: isTurret ? 'turret' : isWall ? 'wall' : isBarrel ? 'barrel' : isMine ? 'mine' : 'other',
      x, y, radius, hp, maxHp: hp, rotDeg: 180,
      cooldown: 0, armTimer: isMine ? 18 : 0, flash: 0,
      ammo: isTurret ? (preplaced ? 400 : (wDef?.ammo || 200)) : 0,
      sheet: this.app.sprites.resolveItemSheet(itemId),
      dead: false,
    });
  }

  _startWave(num) {
    this.waveNum = num;
    this.waveSpawnQueues = [];
    this.waveEndTicks = 0;

    let rows = this.wavesByNum.get(num);
    // If past defined waves, escalate endlessly from highest defined wave
    if (!rows || !rows.length) {
      const maxDefined = Math.max(1, ...this.wavesByNum.keys());
      rows = this.wavesByNum.get(maxDefined) || [];
    }

    const extraScale = num > 5 ? 1 + (num - 5) * 0.14 : 1;
    let hasSpawns = false;

    for (const r of rows) {
      if (r.command === 'spawn' && r.peep) {
        hasSpawns = true;
        const total = Math.max(1, Math.round((r.total || 20) * extraScale));
        const active = Math.max(1, Math.min(45, r.active || 20));
        const rateTicks = Math.max(3, Math.round((r.rate || 0.4) * TICK_HZ));
        this.waveSpawnQueues.push({
          peepId: r.peep,
          spawnGroup: r.spawn || 'zombie',
          remaining: total,
          maxActive: active,
          rateTicks,
          timer: 10,
          hpBonus: (r.health || 0) * 0.15 + (num - 1) * 0.1,
          spdBonus: (r.speed || 0) * 0.06,
        });
      }
    }

    // Fallback default wave if a battlefield had a minimal/debug level file
    if (!hasSpawns) {
      this.waveSpawnQueues.push({
        peepId: 'zombie', spawnGroup: 'zombie',
        remaining: 20 + num * 12, maxActive: 28, rateTicks: 12, timer: 10,
        hpBonus: (num - 1) * 0.12, spdBonus: 0,
      });
      if (num >= 2) {
        this.waveSpawnQueues.push({
          peepId: this.app.version === 'xmas' ? 'rudolf' : 'devil',
          spawnGroup: 'devil',
          remaining: 2 + num, maxActive: 4, rateTicks: 48, timer: 40,
          hpBonus: (num - 1) * 0.1, spdBonus: 0,
        });
      }
    }

    this.waveWaitTicks = num === 1 ? 60 : 48;
  }

  _showToast(text) {
    this.toast = text;
    this.toastTimer = 64;
  }

  _addFloater(wx, wy, text, color = '#f4c828') {
    this.floaters.push({ x: wx * TILE_W, y: wy * TILE_H - 22, text, color, life: 28, maxLife: 28 });
  }

  _drawBlood(wx, wy, r = 10) {
    const dc = this.decalCtx;
    const px = wx * TILE_W * this.decalScale;
    const py = wy * TILE_H * this.decalScale;
    dc.save();
    dc.fillStyle = 'rgba(155, 10, 10, 0.58)';
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * r * 0.55;
      const rr = r * (0.25 + Math.random() * 0.45);
      dc.beginPath();
      dc.ellipse(px + Math.cos(a) * d, py + Math.sin(a) * d, rr, rr * 0.68, 0, 0, Math.PI * 2);
      dc.fill();
    }
    dc.restore();
  }

  _drawScorch(wx, wy, r = 24) {
    const dc = this.decalCtx;
    const px = wx * TILE_W * this.decalScale;
    const py = wy * TILE_H * this.decalScale;
    const grad = dc.createRadialGradient(px, py, 2, px, py, r);
    grad.addColorStop(0, 'rgba(12, 10, 10, 0.72)');
    grad.addColorStop(0.6, 'rgba(28, 18, 12, 0.32)');
    grad.addColorStop(1, 'rgba(20, 15, 12, 0)');
    dc.fillStyle = grad;
    dc.beginPath();
    dc.arc(px, py, r, 0, Math.PI * 2);
    dc.fill();
  }

  _collides(wx, wy, rad = 0.4, checkWalls = true) {
    if (wx < EDGE_PADDING + 0.5 || wx >= this.mapW - EDGE_PADDING - 0.5 ||
        wy < EDGE_PADDING + 0.5 || wy >= this.mapH - EDGE_PADDING - 0.5) {
      return { kind: 'bounds' };
    }
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    if (this.solidGrid[iy * this.mapW + ix]) return { kind: 'map' };
    if (checkWalls) {
      for (const it of this.items) {
        if (it.dead || (it.kind !== 'wall' && it.kind !== 'barrel')) continue;
        if (Math.hypot(wx - it.x, wy - it.y) < rad + it.radius) return { kind: it.kind, item: it };
      }
    }
    return null;
  }

  _moveSlide(ent, dx, dy, checkWalls = true) {
    if (!this._collides(ent.x + dx, ent.y, ent.radius, checkWalls)) ent.x += dx;
    if (!this._collides(ent.x, ent.y + dy, ent.radius, checkWalls)) ent.y += dy;
  }

  tickStep() {
    this.tick++;
    if (this.toastTimer > 0) this.toastTimer--;
    if (this.shake > 0) this.shake *= 0.82;

    if (this.multiplier > 1) {
      this.multTimer--;
      if (this.multTimer <= 0) {
        this.multiplier = Math.max(1, this.multiplier - 1);
        this.multTimer = this.multiplier > 1 ? 72 : 0;
      }
    }

    this._updatePlayer();
    this._updateWaveSpawning();

    this._navTick++;
    if (this._navTick >= 8) {
      this._navTick = 0;
      this._recomputeNav();
    }

    this._updateEnemies();
    this._updateItemsAndTurrets();
    this._updateShots();
    this._updateShellsAndPickups();
    this._updateEffectsAndCamera();
  }

  _updatePlayer() {
    const p = this.player;
    if (p.dying) {
      p.deadTimer++;
      if (p.deadTimer >= 36) {
        this.lives--;
        if (this.lives <= 0) {
          this._finishGame(false);
          return;
        }
        // Respawn player with brief invulnerability
        p.dying = false;
        p.deadTimer = 0;
        p.hp = p.maxHp;
        p.invuln = 60;
        const pSpawns = this.map.peepSpawns?.player_primary || this.map.peepSpawns?.player;
        if (pSpawns?.length) { p.x = pSpawns[0][0]; p.y = pSpawns[0][1]; }
        this._showToast(`LIVES REMAINING: ${this.lives}`);
      }
      return;
    }

    if (p.hitFlash > 0) p.hitFlash--;
    if (p.invuln > 0) p.invuln--;
    if (p.attackAnim > 0) p.attackAnim--;
    for (const w of p.weapons) if (w.cooldown > 0) w.cooldown--;

    const inp = this.app.input;
    let rawX = 0;
    let rawY = 0;
    if (inp.isDown('KeyA') || inp.isDown('ArrowLeft')) rawX -= 1;
    if (inp.isDown('KeyD') || inp.isDown('ArrowRight')) rawX += 1;
    if (inp.isDown('KeyW') || inp.isDown('ArrowUp')) rawY -= 1;
    if (inp.isDown('KeyS') || inp.isDown('ArrowDown')) rawY += 1;

    // Authentic 45°-rotated isometric WASD option (matching X-MAS floor guide arrows!)
    let mx = rawX;
    let my = rawY;
    if (this.app.isoMove && (rawX !== 0 || rawY !== 0)) {
      mx = rawX + rawY * 0.7;
      my = rawY - rawX * 0.7;
    }

    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      this._moveSlide(p, (mx / len) * p.speed, (my / len) * p.speed, true);
      p.moving = true;
      p.animPhase += 0.14;
    } else {
      p.moving = false;
    }

    // 360° Mouse Aim in world tile space!
    const cw = this.app.canvas.width;
    const ch = this.app.canvas.height;
    const mouseWorldX = (inp.mouse.x - cw / 2 + this.camX) / TILE_W;
    const mouseWorldY = (inp.mouse.y - ch / 2 + this.camY) / TILE_H;
    const aimRad = Math.atan2(mouseWorldY - p.y, mouseWorldX - p.x);
    p.rotDeg = rad2fl3dDeg(aimRad);

    // Weapon switching: 1..6, Mouse Wheel, Z/X, Q/E
    for (let i = 0; i < Math.min(6, p.weapons.length); i++) {
      if (inp.wasPressed(`Digit${i + 1}`)) this._selectWeapon(i);
    }
    if (inp.wasPressed('KeyZ') || inp.wasPressed('KeyQ') || inp.mouse.wheel < 0) {
      this._selectWeapon((p.weaponIdx - 1 + p.weapons.length) % p.weapons.length);
    }
    if (inp.wasPressed('KeyX') || inp.wasPressed('KeyE') || inp.mouse.wheel > 0) {
      this._selectWeapon((p.weaponIdx + 1) % p.weapons.length);
    }

    // Firing (Mouse Left Button or Space)
    const slot = p.weapons[p.weaponIdx];
    const auto = slot.def.fire === 'auto' || slot.id === 'chainsaw' || slot.id === 'flamethrower' || slot.id === 'minigun';
    const wantFire = auto
      ? (inp.mouse.down || inp.isDown('Space'))
      : (inp.mouse.pressed || inp.wasPressed('Space') || inp.mouse.down);

    if (wantFire && slot.cooldown <= 0) {
      this._firePlayerWeapon(slot, aimRad, mouseWorldX, mouseWorldY);
    }

    // Gentle HP regen
    if (this.tick % 24 === 0 && p.hp < p.maxHp && p.hitFlash === 0) {
      p.hp = Math.min(p.maxHp, p.hp + 2);
    }
  }

  _selectWeapon(idx) {
    this.player.weaponIdx = idx;
    const w = this.player.weapons[idx];
    this._showToast(`${(w.def._title || w.id).toUpperCase()} SELECTED!`);
  }

  _firePlayerWeapon(slot, aimRad, targetWX, targetWY) {
    const p = this.player;
    const def = slot.def;
    if (slot.ammo <= 0) {
      this.app.sound.play('empty', 0.6, 150);
      return;
    }

    const upgMult = 1 + slot.upgLv * 0.28;
    const rateTicks = Math.max(2, Math.round((def.rate || 0.25) * TICK_HZ / (1 + slot.upgLv * 0.12)));

    // Placeable items (barrels, walls, mines, turrets, airstrikes)
    if (def.id.startsWith('turret_') || def.id.startsWith('wall_') || def.id === 'barrel' || def.id === 'mine' || def.id.startsWith('airstrike_')) {
      const px = def.id.startsWith('airstrike_') ? targetWX : p.x + Math.cos(aimRad) * 1.4;
      const py = def.id.startsWith('airstrike_') ? targetWY : p.y + Math.sin(aimRad) * 1.4;
      if (!def.id.startsWith('airstrike_') && this._collides(px, py, 0.45, true)) return;
      this._spawnWorldItem(def.id, px, py, false);
      if (def.id.startsWith('wall_')) this._recomputeNav();
      if (def.sound) this.app.sound.play(def.sound, 0.75);
      else this.app.sound.play('barrel_place', 0.75);
      if (Number.isFinite(slot.ammo)) slot.ammo--;
      slot.cooldown = Math.max(8, rateTicks);
      return;
    }

    // Melee weapons (knife, sword, lightsaber, hammer, baseball_bat, handbag, chainsaw)
    if (!def.shot || ['knife', 'sword', 'lightsaber', 'hammer', 'baseball_bat', 'handbag', 'chainsaw'].includes(def.id)) {
      p.attackAnim = 8;
      const reach = def.id === 'lightsaber' || def.id === 'sword' ? 2.4 : 1.9;
      const baseDmg = def.id === 'lightsaber' ? 320 : def.id === 'chainsaw' ? 140 : def.id === 'sword' ? 220 : 160;
      let hitAny = false;
      for (const e of this.enemies) {
        if (e.dying) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= reach + e.radius) {
          const ang = Math.atan2(e.y - p.y, e.x - p.x);
          let diff = Math.abs(ang - aimRad);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff < 1.05 || d < 1.1) {
            this._damageEnemy(e, baseDmg * upgMult, Math.cos(ang) * 0.4, Math.sin(ang) * 0.4);
            hitAny = true;
          }
        }
      }
      this.effects.push({
        kind: 'slash', x: p.x + Math.cos(aimRad) * 1.1, y: p.y + Math.sin(aimRad) * 1.1,
        angle: aimRad, color: def.id === 'lightsaber' ? '#4df3ff' : '#fff', life: 6, maxLife: 6,
      });
      this.app.sound.play(def.sound || (def.id === 'chainsaw' ? 'chainsaw_active' : 'knife'), hitAny ? 0.85 : 0.55, 60);
      slot.cooldown = rateTicks;
      return;
    }

    // Projectile / Ranged Weapons driven directly from Shot.txt + Affect.txt!
    const shotDef = this.app.shotMap.get(def.shot) || { id: 'bullet', speed: 3.5, range: 28, hitAffect: 'bullet' };
    const affDef = this.app.affectMap.get(shotDef.hitAffect) || { damage: 90, radius: 0.2 };
    const shotsCount = def.id.includes('shotgun') ? 6 : (def.id.endsWith('2') ? 2 : 1);
    const spreadBase = def.id.includes('shotgun') ? 0.22 : (1 - (def.accuracy || 0.94)) * 0.6 + 0.03;

    for (let i = 0; i < shotsCount; i++) {
      const a = aimRad + (Math.random() - 0.5) * spreadBase * 2;
      const spd = Math.min(3.5, Math.max(0.55, (shotDef.speed || 2.5) * 0.65));
      const isGrenade = shotDef.id === 'grenade' || shotDef.id === 'mortar';
      const isMissile = shotDef.id === 'missile';
      const isBeam = shotDef.id === 'laser' || shotDef.id === 'railgun';
      const isFlame = shotDef.id === 'flamethrower';

      if (isBeam) {
        this._fireBeam(p.x, p.y, a, shotDef.range || 35, (affDef.damage || 600) * upgMult, shotDef.id === 'laser' ? '#ff3344' : '#55ccff', true);
      } else {
        this.shots.push({
          kind: isGrenade ? 'grenade' : isMissile ? 'missile' : isFlame ? 'flame' : 'bullet',
          fromEnemy: false,
          x: p.x + Math.cos(a) * 0.55, y: p.y + Math.sin(a) * 0.55, z: 0.7,
          vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: isGrenade ? 0.42 : 0,
          dist: 0, maxDist: shotDef.range || 26,
          fuse: isGrenade ? (shotDef.fuse || 32) : 0,
          damage: (affDef.damage || 90) * upgMult * (def.id.includes('shotgun') ? 0.85 : 1),
          blastRadius: (isGrenade || isMissile) ? (3.2 + slot.upgLv * 0.45) : 0,
          pierce: shotDef.id === 'arrow' ? 4 : 1,
          color: shotDef.id === 'arrow' ? '#f0e0a0' : isFlame ? '#ff7722' : '#fff2a0',
          hitSet: new Set(),
        });
      }
    }

    // Authentic brass shell casing ejection!
    if (def.shell) {
      const sideA = aimRad + Math.PI / 2 + (Math.random() - 0.5) * 0.4;
      this.shells.push({
        x: p.x, y: p.y, z: 0.75,
        vx: Math.cos(sideA) * (0.12 + Math.random() * 0.1),
        vy: Math.sin(sideA) * (0.12 + Math.random() * 0.1),
        vz: 0.18 + Math.random() * 0.08,
        rot: Math.random() * 360,
        life: 36,
      });
    }

    // Muzzle flash effect
    this.effects.push({
      kind: 'muzzle', x: p.x + Math.cos(aimRad) * 0.85, y: p.y + Math.sin(aimRad) * 0.85,
      color: def.id.includes('laser') ? '#ff4444' : '#fff088', life: 3, maxLife: 3,
    });

    if (def.sound) this.app.sound.play(def.sound, 0.72, 35);
    else this.app.sound.play('pistol_shot', 0.72, 35);

    if (Number.isFinite(slot.ammo)) slot.ammo--;
    slot.cooldown = rateTicks;
  }

  _fireBeam(sx, sy, angle, maxRange, damage, color, fromPlayer) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let ex = sx;
    let ey = sy;
    const hitSet = new Set();
    for (let d = 0.5; d < maxRange; d += 0.45) {
      const tx = sx + dx * d;
      const ty = sy + dy * d;
      ex = tx; ey = ty;
      if (this._collides(tx, ty, 0.15, false)) break;
      if (fromPlayer) {
        for (const e of this.enemies) {
          if (e.dying || hitSet.has(e)) continue;
          if (Math.hypot(tx - e.x, ty - e.y) < e.radius + 0.4) {
            hitSet.add(e);
            this._damageEnemy(e, damage, dx * 0.25, dy * 0.25);
          }
        }
        for (const it of this.items) {
          if (it.dead || it.kind !== 'barrel' || hitSet.has(it)) continue;
          if (Math.hypot(tx - it.x, ty - it.y) < 0.7) {
            hitSet.add(it);
            this._detonateBarrel(it);
          }
        }
      }
    }
    this.effects.push({ kind: 'beam', x1: sx, y1: sy, x2: ex, y2: ey, color, life: 7, maxLife: 7 });
  }

  _updateWaveSpawning() {
    if (this.waveWaitTicks > 0) {
      this.waveWaitTicks--;
      return;
    }

    let anyRemaining = false;
    for (const q of this.waveSpawnQueues) {
      if (q.remaining <= 0) continue;
      anyRemaining = true;
      const activeCnt = this.enemies.filter((e) => !e.dying && e.id === q.peepId).length;
      if (activeCnt >= q.maxActive) continue;
      q.timer--;
      if (q.timer <= 0) {
        q.timer = q.rateTicks;
        this._spawnEnemy(q);
        q.remaining--;
      }
    }

    const aliveEnemies = this.enemies.filter((e) => !e.dying).length;
    if (!anyRemaining && aliveEnemies === 0) {
      this.waveEndTicks++;
      if (this.waveEndTicks >= 48) {
        this._showToast(`WAVE ${this.waveNum} CLEARED! +🪙 250`);
        this.coinsEarned += 250;
        this.app.profile.coins += 250;
        this.app.saveProfile();
        this._startWave(this.waveNum + 1);
      }
    }
  }

  _spawnEnemy(q) {
    const def = this.app.peepMap.get(q.peepId) || this.app.peepMap.get('zombie') || {
      id: 'zombie', asset: 'zombie', health: 200, speed: 0.08, radius: 0.45, score: 20,
    };
    const spawns = this.map.peepSpawns || {};
    const list = spawns[q.spawnGroup] || spawns.zombie || spawns.troll || spawns.devil || [[EDGE_PADDING + 2, EDGE_PADDING + 2]];
    const [sx, sy] = list[Math.floor(Math.random() * list.length)];
    const hp = Math.round((def.health || 200) * (1 + q.hpBonus));
    const speed = Math.min(0.28, (def.speed || 0.08) * (1 + q.spdBonus) * 1.15);

    this.enemies.push({
      id: def.id,
      asset: def.asset || def.id,
      def,
      x: sx + (Math.random() - 0.5) * 0.8,
      y: sy + (Math.random() - 0.5) * 0.8,
      radius: def.radius || 0.45,
      hp, maxHp: hp, speed,
      score: def.score || 20,
      rotDeg: 180, animPhase: Math.random(),
      state: 'walk', attackCd: 12, hitFlash: 0,
      dying: false, deadTimer: 0,
      isBomber: def.id === 'bomber',
      isDevil: def.id === 'devil' || def.id === 'lucifer',
      isEd206: def.id === 'ed206',
      isBoss: ['troll', 'yeti', 'ed206', 'lucifer'].includes(def.id),
    });
  }

  _updateEnemies() {
    const p = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dying) {
        e.deadTimer++;
        if (e.deadTimer > 30) this.enemies.splice(i, 1);
        continue;
      }
      if (e.hitFlash > 0) e.hitFlash--;
      if (e.attackCd > 0) e.attackCd--;

      const distP = Math.hypot(p.x - e.x, p.y - e.y);

      // Bomber sprints when near and explodes!
      if (e.isBomber && distP < 9) {
        e.state = 'run';
        if (distP < 1.35 && !p.dying) {
          this.app.sound.play('bomber_detonate', 0.9);
          this._explode(e.x, e.y, 3.6, 450, true);
          e.dying = true;
          e.deadTimer = 25;
          continue;
        }
      }

      // Devil ranged flaming scorch firewall!
      if (e.isDevil && !p.dying && distP < 13 && distP > 2.2 && e.attackCd <= 0 && Math.random() < 0.05) {
        const a = Math.atan2(p.y - e.y, p.x - e.x);
        e.rotDeg = rad2fl3dDeg(a);
        e.state = 'attack';
        e.attackCd = 55;
        this.shots.push({
          kind: 'devil_fire', fromEnemy: true,
          x: e.x + Math.cos(a) * 0.7, y: e.y + Math.sin(a) * 0.7, z: 0.4,
          vx: Math.cos(a) * 0.48, vy: Math.sin(a) * 0.48, vz: 0,
          dist: 0, maxDist: 14, damage: 28, hitSet: new Set(),
        });
        this.app.sound.play('devil_attack', 0.75, 180);
        continue;
      }

      // ED-206 Boss dual minigun burst!
      if (e.isEd206 && !p.dying && distP < 18 && e.attackCd <= 0) {
        const a = Math.atan2(p.y - e.y, p.x - e.x) + (Math.random() - 0.5) * 0.18;
        e.rotDeg = rad2fl3dDeg(a);
        this.shots.push({
          kind: 'bullet', fromEnemy: true,
          x: e.x + Math.cos(a) * 1.1, y: e.y + Math.sin(a) * 1.1, z: 1.0,
          vx: Math.cos(a) * 1.6, vy: Math.sin(a) * 1.6, vz: 0,
          dist: 0, maxDist: 20, damage: 16, pierce: 1, color: '#ff8844', hitSet: new Set(),
        });
        this.app.sound.play('ed206_minigun_shot', 0.65, 80);
        e.attackCd = 6;
      }

      // Flow-field navigation
      let dx = p.x - e.x;
      let dy = p.y - e.y;
      const cx = Math.floor(e.x);
      const cy = Math.floor(e.y);
      if (distP > 2.2 && cx >= 0 && cx < this.mapW && cy >= 0 && cy < this.mapH) {
        let bestD = this.navDist[cy * this.mapW + cx];
        let bx = cx;
        let by = cy;
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const nx = cx + ox;
          const ny = cy + oy;
          if (nx < 0 || nx >= this.mapW || ny < 0 || ny >= this.mapH) continue;
          const nd = this.navDist[ny * this.mapW + nx];
          if (nd < bestD) { bestD = nd; bx = nx; by = ny; }
        }
        if (bx !== cx || by !== cy) {
          dx = (bx + 0.5) - e.x;
          dy = (by + 0.5) - e.y;
        }
      }

      const dLen = Math.hypot(dx, dy) || 1;
      const spd = e.state === 'run' ? e.speed * 1.75 : e.speed;
      const vx = (dx / dLen) * spd;
      const vy = (dy / dLen) * spd;
      e.rotDeg = rad2fl3dDeg(Math.atan2(vy, vx));
      e.animPhase += 0.12;

      // Check collision with defensive walls/turrets -> attack them!
      const hit = this._collides(e.x + vx * 2, e.y + vy * 2, e.radius, true);
      if (hit && hit.item && (hit.kind === 'wall' || hit.kind === 'barrel')) {
        if (e.attackCd <= 0) {
          e.state = 'attack';
          hit.item.hp -= e.isBoss ? 80 : 25;
          hit.item.flash = 4;
          e.attackCd = 16;
          if (hit.item.hp <= 0) {
            if (hit.kind === 'barrel') this._detonateBarrel(hit.item);
            else { hit.item.dead = true; this._recomputeNav(); }
          }
        }
      } else {
        this._moveSlide(e, vx, vy, true);
        if (e.state !== 'run') e.state = 'walk';
      }

      // Soft separation
      for (let j = i - 1; j >= Math.max(0, i - 10); j--) {
        const o = this.enemies[j];
        if (o.dying) continue;
        const sdx = e.x - o.x;
        const sdy = e.y - o.y;
        const sd = Math.hypot(sdx, sdy);
        const minD = e.radius + o.radius - 0.1;
        if (sd > 0.01 && sd < minD) {
          const push = (minD - sd) * 0.25;
          e.x += (sdx / sd) * push;
          e.y += (sdy / sd) * push;
        }
      }

      // Melee attack player
      if (!p.dying && distP < e.radius + p.radius + 0.45 && e.attackCd <= 0) {
        e.state = 'attack';
        this._damagePlayer(e.isBoss ? 36 : 18);
        this.app.sound.play('zombie_attack', 0.6, 180);
        e.attackCd = 18;
      }
    }
  }

  _updateItemsAndTurrets() {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.dead) { this.items.splice(i, 1); continue; }
      if (it.flash > 0) it.flash--;

      if (it.kind === 'mine') {
        if (it.armTimer > 0) { it.armTimer--; continue; }
        if (this.enemies.some((e) => !e.dying && Math.hypot(e.x - it.x, e.y - it.y) < 1.5)) {
          it.dead = true;
          this._explode(it.x, it.y, 3.8, 850, false);
        }
      } else if (it.kind === 'airstrike') {
        it.timer--;
        if (it.timer <= 0) {
          const ox = it.x + (Math.random() - 0.5) * (it.strikesLeft === 1 ? 0.5 : 6);
          const oy = it.y + (Math.random() - 0.5) * (it.strikesLeft === 1 ? 0.5 : 4.5);
          this._explode(ox, oy, it.radius, it.damage, false);
          it.strikesLeft--;
          it.timer = it.interval;
          if (it.strikesLeft <= 0) it.dead = true;
        }
      } else if (it.kind === 'turret') {
        if (it.cooldown > 0) { it.cooldown--; continue; }
        if (it.ammo <= 0) continue;
        // Find closest living enemy within range
        const range = it.id === 'turret_flamethrower' ? 8 : it.id === 'turret_mortar' ? 22 : 16;
        let target = null;
        let bestD = range;
        for (const e of this.enemies) {
          if (e.dying) continue;
          const d = Math.hypot(e.x - it.x, e.y - it.y);
          if (d < bestD) { bestD = d; target = e; }
        }
        if (!target) continue;

        const a = Math.atan2(target.y - it.y, target.x - it.x);
        it.rotDeg = rad2fl3dDeg(a);
        it.ammo--;

        if (it.id === 'turret_laser' || it.id === 'turret_railgun') {
          this._fireBeam(it.x, it.y, a, range + 4, 520, it.id === 'turret_laser' ? '#ff3344' : '#44ccff', true);
          this.app.sound.play(`${it.id}_shot`, 0.5, 90);
          it.cooldown = 12;
        } else if (it.id === 'turret_mortar' || it.id === 'turret_rocket') {
          const spd = it.id === 'turret_mortar' ? 0.75 : 1.5;
          this.shots.push({
            kind: it.id === 'turret_mortar' ? 'grenade' : 'missile',
            fromEnemy: false,
            x: it.x + Math.cos(a) * 0.6, y: it.y + Math.sin(a) * 0.6, z: 0.9,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, vz: it.id === 'turret_mortar' ? 0.45 : 0,
            dist: 0, maxDist: range + 4, fuse: Math.max(12, Math.round(bestD / spd)),
            damage: 520, blastRadius: 3.4, pierce: 1, color: '#fff', hitSet: new Set(),
          });
          this.app.sound.play(`${it.id}_shot`, 0.55, 140);
          it.cooldown = 26;
        } else if (it.id === 'turret_flamethrower') {
          this.shots.push({
            kind: 'flame', fromEnemy: false,
            x: it.x + Math.cos(a) * 0.6, y: it.y + Math.sin(a) * 0.6, z: 0.6,
            vx: Math.cos(a) * 0.7, vy: Math.sin(a) * 0.7, vz: 0,
            dist: 0, maxDist: 8, damage: 45, pierce: 4, color: '#ff7722', hitSet: new Set(),
          });
          it.cooldown = 3;
        } else {
          // Minigun / 50calibre
          const is50 = it.id === 'turret_50calibre';
          this.shots.push({
            kind: 'bullet', fromEnemy: false,
            x: it.x + Math.cos(a) * 0.65, y: it.y + Math.sin(a) * 0.65, z: 0.8,
            vx: Math.cos(a) * 2.4, vy: Math.sin(a) * 2.4, vz: 0,
            dist: 0, maxDist: range + 4, damage: is50 ? 220 : 85, pierce: is50 ? 3 : 1,
            color: '#fff088', hitSet: new Set(),
          });
          this.effects.push({ kind: 'muzzle', x: it.x + Math.cos(a) * 0.75, y: it.y + Math.sin(a) * 0.75, color: '#fff088', life: 2, maxLife: 2 });
          this.app.sound.play(is50 ? 'turret_50calibre_shot' : 'turret_minigun_shot', 0.4, 65);
          it.cooldown = is50 ? 8 : 4;
        }
      }
    }
  }

  _updateShots() {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (s.kind === 'grenade') {
        s.fuse--;
        if (!this._collides(s.x + s.vx, s.y, 0.2, false)) s.x += s.vx;
        else { s.vx = -s.vx * 0.5; this.app.sound.play('grenade_bounce', 0.45, 70); }
        if (!this._collides(s.x, s.y + s.vy, 0.2, false)) s.y += s.vy;
        else { s.vy = -s.vy * 0.5; this.app.sound.play('grenade_bounce', 0.45, 70); }
        s.z += s.vz;
        s.vz -= GRAVITY;
        if (s.z <= 0) {
          s.z = 0;
          if (Math.abs(s.vz) > 0.12) { s.vz = -s.vz * 0.48; s.vx *= 0.72; s.vy *= 0.72; }
          else { s.vz = 0; s.vx *= 0.8; s.vy *= 0.8; }
        }
        if (s.fuse <= 0) {
          this.shots.splice(i, 1);
          this._explode(s.x, s.y, s.blastRadius || 3.4, s.damage || 600, false);
        }
        continue;
      }

      if (s.kind === 'devil_fire') {
        s.x += s.vx;
        s.y += s.vy;
        s.dist += Math.hypot(s.vx, s.vy);
        // Authentic black napalm scorch streak across the arena!
        this._drawScorch(s.x, s.y, 9);
        this.effects.push({ kind: 'fire', x: s.x, y: s.y, life: 10, maxLife: 10 });
        if (!this.player.dying && Math.hypot(this.player.x - s.x, this.player.y - s.y) < 1.0) {
          this._damagePlayer(s.damage);
          this.shots.splice(i, 1);
          continue;
        }
        if (s.dist >= s.maxDist || this._collides(s.x, s.y, 0.2, false)) {
          this.shots.splice(i, 1);
        }
        continue;
      }

      // Bullet / Missile / Flame sub-stepping for zero tunneling
      const steps = s.kind === 'bullet' ? 3 : 1;
      let alive = true;
      for (let st = 0; st < steps && alive; st++) {
        s.x += s.vx / steps;
        s.y += s.vy / steps;
        s.dist += Math.hypot(s.vx, s.vy) / steps;

        if (s.dist >= s.maxDist || this._collides(s.x, s.y, 0.15, false)) {
          if (s.kind === 'missile') this._explode(s.x, s.y, s.blastRadius || 3.4, s.damage, false);
          alive = false;
          break;
        }

        if (s.fromEnemy) {
          if (!this.player.dying && Math.hypot(this.player.x - s.x, this.player.y - s.y) < this.player.radius + 0.35) {
            this._damagePlayer(s.damage);
            alive = false;
            break;
          }
        } else {
          // Check barrels
          for (const it of this.items) {
            if (it.dead || it.kind !== 'barrel') continue;
            if (Math.hypot(it.x - s.x, it.y - s.y) < 0.65) {
              this._detonateBarrel(it);
              alive = false;
              break;
            }
          }
          if (!alive) break;

          // Check enemies
          for (const e of this.enemies) {
            if (e.dying || s.hitSet.has(e)) continue;
            if (Math.hypot(e.x - s.x, e.y - s.y) < e.radius + 0.38) {
              s.hitSet.add(e);
              if (s.kind === 'missile') {
                this._explode(s.x, s.y, s.blastRadius || 3.4, s.damage, false);
                alive = false;
                break;
              }
              this._damageEnemy(e, s.damage, s.vx * 0.08, s.vy * 0.08);
              s.pierce = (s.pierce || 1) - 1;
              if (s.pierce <= 0) { alive = false; break; }
            }
          }
        }
      }
      if (!alive) this.shots.splice(i, 1);
    }
  }

  _detonateBarrel(barrel) {
    if (barrel.dead) return;
    barrel.dead = true;
    this._explode(barrel.x, barrel.y, 3.8, 900, false);
  }

  _explode(wx, wy, radius, damage, hurtPlayerHard) {
    this.shake = Math.min(12, this.shake + 6);
    this._drawScorch(wx, wy, radius * 8);
    this.effects.push({ kind: 'explosion', x: wx, y: wy, radius: radius * TILE_W, life: 14, maxLife: 14 });
    const sfx = `explosion_${Math.floor(Math.random() * 4)}`;
    this.app.sound.play(sfx, 0.85, 50);

    for (const e of this.enemies) {
      if (e.dying) continue;
      const d = Math.hypot(e.x - wx, e.y - wy);
      if (d < radius + e.radius) {
        const ang = Math.atan2(e.y - wy, e.x - wx);
        const f = 1 - (d / (radius + e.radius)) * 0.45;
        this._damageEnemy(e, damage * f, Math.cos(ang) * 0.55, Math.sin(ang) * 0.55);
      }
    }

    if (!this.player.dying) {
      const dp = Math.hypot(this.player.x - wx, this.player.y - wy);
      if (dp < radius * 0.72) {
        this._damagePlayer((hurtPlayerHard ? 55 : 24) * (1 - dp / (radius * 0.72)));
      }
    }

    // Chain-detonate nearby barrels!
    for (const it of this.items) {
      if (!it.dead && it.kind === 'barrel' && Math.hypot(it.x - wx, it.y - wy) < radius * 0.9) {
        this._detonateBarrel(it);
      }
    }
  }

  _damageEnemy(e, dmg, kx, ky) {
    e.hp -= dmg;
    e.hitFlash = 4;
    this._moveSlide(e, kx, ky, true);
    this._drawBlood(e.x, e.y, 7);
    this.app.sound.play('zombie_hit', 0.45, 50);

    if (e.hp <= 0 && !e.dying) {
      e.dying = true;
      e.deadTimer = 0;
      this._drawBlood(e.x, e.y, e.isBoss ? 22 : 13);
      this.kills++;
      this.multiplier = Math.min(999, this.multiplier + 1);
      if (this.multiplier > this.maxMultiplier) this.maxMultiplier = this.multiplier;
      this.multTimer = 85;
      const pts = e.score * this.multiplier;
      this.score += pts;
      if (this.multiplier >= 2 && this.multiplier % 5 === 0) {
        this._showToast(`CHAIN KILLS X${this.multiplier}`);
      }
      this._addFloater(e.x, e.y, `+${pts}`, e.isBoss ? '#ff8844' : '#f4c828');

      // Drop collectible Boin coins!
      if (e.isBoss || Math.random() < 0.32) {
        const val = e.isBoss ? 200 : (Math.random() < 0.25 ? 50 : 20);
        const sheetId = val >= 200 ? 'coin_gold' : val >= 50 ? 'coin_silver' : 'coin_bronze';
        this.pickups.push({
          x: e.x, y: e.y, val, life: 240,
          sheet: this.app.sprites.resolveItemSheet(sheetId),
        });
      }
    }
  }

  _damagePlayer(dmg) {
    const p = this.player;
    if (p.dying || p.invuln > 0) return;
    p.hp -= dmg;
    p.hitFlash = 5;
    this._drawBlood(p.x, p.y, 8);
    if (p.hp <= 0) {
      p.hp = 0;
      p.dying = true;
      p.deadTimer = 0;
      this._drawBlood(p.x, p.y, 16);
    }
  }

  _updateShellsAndPickups() {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.x += sh.vx;
      sh.y += sh.vy;
      sh.z += sh.vz;
      sh.vz -= GRAVITY;
      sh.life--;
      if (sh.z <= 0) {
        sh.z = 0;
        sh.vz = -sh.vz * 0.45;
        sh.vx *= 0.6;
        sh.vy *= 0.6;
      }
      if (sh.life <= 0) {
        // Bake permanent brass shell onto decal floor!
        const dc = this.decalCtx;
        dc.fillStyle = '#d4aa3c';
        dc.fillRect(sh.x * TILE_W * this.decalScale, sh.y * TILE_H * this.decalScale, 2.5, 1.5);
        this.shells.splice(i, 1);
      }
    }

    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.life--;
      if (!p.dying && Math.hypot(p.x - pk.x, p.y - pk.y) < 1.35) {
        this.coinsEarned += pk.val;
        this.app.profile.coins += pk.val;
        this._addFloater(pk.x, pk.y, `+🪙${pk.val}`, '#7bf19a');
        this.app.sound.play('coin_pickup', 0.6, 40);
        this.pickups.splice(i, 1);
        continue;
      }
      if (pk.life <= 0) this.pickups.splice(i, 1);
    }
  }

  _updateEffectsAndCamera() {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.effects[i].life--;
      if (this.effects[i].life <= 0) this.effects.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      this.floaters[i].y -= 0.7;
      this.floaters[i].life--;
      if (this.floaters[i].life <= 0) this.floaters.splice(i, 1);
    }

    // Smooth camera tracking player with slight mouse look-ahead!
    const cw = this.app.canvas.width;
    const ch = this.app.canvas.height;
    const tx = this.player.x * TILE_W + (this.app.input.mouse.x - cw / 2) * 0.14;
    const ty = this.player.y * TILE_H + (this.app.input.mouse.y - ch / 2) * 0.14;
    this.camX += (tx - this.camX) * 0.16;
    this.camY += (ty - this.camY) * 0.16;
  }

  _finishGame(victory) {
    this.app.sound.stopMusic();
    this.app.saveProfile();
    Storage.recordHighScore(`bh_nm_${this.app.version}`, {
      score: Math.floor(this.score),
      kills: this.kills,
      wave: this.waveNum,
      map: this.bf._title || this.bf.name,
      char: this.charDef._title || this.charDef.id,
    });
    this.app.state = 'gameover';
    this.app.menu.showGameOver({
      victory,
      score: this.score,
      kills: this.kills,
      maxMult: this.maxMultiplier,
      wave: this.waveNum,
      coinsEarned: this.coinsEarned,
      mapTitle: this.bf._title || this.bf.name,
    });
  }

  render(ctx, cw, ch) {
    ctx.save();
    ctx.fillStyle = this.app.version === 'xmas' ? '#131f29' : '#0f0e0d';
    ctx.fillRect(0, 0, cw, ch);

    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;

    ctx.save();
    ctx.translate(Math.round(cw / 2 - this.camX + sx), Math.round(ch / 2 - this.camY + sy));

    // 1. Original extracted isometric map PNG (exact 0.0px alignment with TILE_W=20, TILE_H=14!)
    if (this.mapImg) {
      const z = this.map.pngZoom || 0.5;
      ctx.drawImage(this.mapImg, 0, 0, this.mapImg.width / z, this.mapImg.height / z);
    } else {
      ctx.fillStyle = '#2c2925';
      ctx.fillRect(0, 0, this.pxW, this.pxH);
    }

    // 2. Persistent blood, scorch & brass shell decals
    ctx.drawImage(this.decalCanvas, 0, 0, this.pxW, this.pxH);

    // 3. Collect all Y-sorted renderables (Players, Enemies, Turrets, Walls, Barrels, Pickups)
    const drawList = [];

    for (const pk of this.pickups) {
      drawList.push({
        y: pk.y,
        draw: () => {
          const px = pk.x * TILE_W;
          const py = pk.y * TILE_H - Math.abs(Math.sin(this.tick * 0.2)) * 4;
          if (pk.sheet) {
            this.app.sprites.draw(ctx, pk.sheet, px, py, (this.tick * 15) % 360, 0);
          } else {
            ctx.fillStyle = '#f4c828';
            ctx.beginPath();
            ctx.arc(px, py, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        },
      });
    }

    for (const it of this.items) {
      if (it.dead) continue;
      drawList.push({
        y: it.y,
        draw: () => this._drawItem(ctx, it),
      });
    }

    for (const e of this.enemies) {
      drawList.push({
        y: e.y,
        draw: () => this._drawEnemy(ctx, e),
      });
    }

    drawList.push({
      y: this.player.y,
      draw: () => this._drawPlayer(ctx, this.player),
    });

    drawList.sort((a, b) => a.y - b.y);
    for (const d of drawList) d.draw();

    // 4. Bouncing shells & projectiles
    for (const sh of this.shells) {
      ctx.fillStyle = '#e5be48';
      ctx.fillRect(sh.x * TILE_W - 1.5, sh.y * TILE_H - sh.z * TILE_H - 1, 3.5, 2);
    }

    for (const s of this.shots) {
      const px = s.x * TILE_W;
      const py = s.y * TILE_H - (s.z || 0.5) * TILE_H;
      if (s.kind === 'grenade') {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(s.x * TILE_W, s.y * TILE_H, 4, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#486634';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (s.kind === 'missile') {
        ctx.fillStyle = '#ffaa33';
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.kind === 'flame' || s.kind === 'devil_fire') {
        ctx.fillStyle = s.kind === 'devil_fire' ? 'rgba(255, 70, 15, 0.85)' : 'rgba(255, 160, 40, 0.82)';
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = s.color || '#fff2a0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - s.vx * 6, py - s.vy * 4);
        ctx.stroke();
      }
    }

    // 5. Combat FX
    for (const fx of this.effects) {
      const t = fx.life / fx.maxLife;
      if (fx.kind === 'beam') {
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = t * 0.65;
        ctx.lineWidth = 6 * t;
        ctx.beginPath();
        ctx.moveTo(fx.x1 * TILE_W, fx.y1 * TILE_H - 12);
        ctx.lineTo(fx.x2 * TILE_W, fx.y2 * TILE_H - 12);
        ctx.stroke();
        ctx.strokeStyle = '#fff';
        ctx.globalAlpha = t;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (fx.kind === 'explosion') {
        const px = fx.x * TILE_W;
        const py = fx.y * TILE_H - 8;
        const r = fx.radius * (0.35 + (1 - t) * 0.75);
        const g = ctx.createRadialGradient(px, py, 2, px, py, r);
        g.addColorStop(0, `rgba(255, 255, 220, ${t})`);
        g.addColorStop(0.45, `rgba(255, 125, 20, ${t * 0.9})`);
        g.addColorStop(0.85, `rgba(170, 25, 10, ${t * 0.45})`);
        g.addColorStop(1, 'rgba(30, 10, 10, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'muzzle') {
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(fx.x * TILE_W, fx.y * TILE_H - 12, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'slash') {
        ctx.save();
        ctx.translate(fx.x * TILE_W, fx.y * TILE_H - 10);
        ctx.rotate(fx.angle);
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = t;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, 18, -0.8, 0.8);
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'fire') {
        ctx.fillStyle = `rgba(255, ${80 + Math.random() * 110}, 15, ${t * 0.8})`;
        ctx.beginPath();
        ctx.arc(fx.x * TILE_W, fx.y * TILE_H - 4, 7 * t, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Floaters
    for (const fl of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, fl.life / 10);
      ctx.font = '900 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.strokeText(fl.text, fl.x, fl.y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, fl.y);
      ctx.restore();
    }

    ctx.restore(); // end world transform

    // 7. Crosshair at mouse cursor
    this._drawCrosshair(ctx, this.app.input.mouse.x, this.app.input.mouse.y);

    // 8. Authentic Nightmare HUD (Top bar, Arena wave/kills/timer, Bottom 6-slot hotbar)
    this._drawNightmareHud(ctx, cw, ch);

    ctx.restore();
  }

  _drawPlayer(ctx, p) {
    const px = p.x * TILE_W;
    const py = p.y * TILE_H;
    const slot = p.weapons[p.weaponIdx];
    const action = p.dying ? (p.deadTimer > 16 ? 'dead' : 'dying')
      : p.attackAnim > 0 ? 'attack'
      : p.hitFlash > 0 ? 'hit' : 'walk';
    const sheet = this.app.sprites.resolvePlayerSheet(this.charDef.asset, action, slot?.id);
    const ph = p.dying ? Math.min(0.99, p.deadTimer / 16) : (p.moving || p.attackAnim > 0 ? p.animPhase : 0);
    const drawn = this.app.sprites.draw(ctx, sheet, px, py, p.rotDeg, ph, {
      hitFlash: p.hitFlash > 0,
      alpha: p.invuln > 0 && (this.tick & 2) ? 0.55 : 1,
    });
    if (drawn === null && !this.app.sprites.images.has(sheet?.cacheKey)) {
      // Lightweight fallback only during initial PNG load frame
      ctx.fillStyle = '#e03c28';
      ctx.fillRect(px - 8, py - 24, 16, 24);
    }

    // Player health bar overhead
    if (!p.dying) {
      const ratio = Math.max(0, p.hp / p.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(px - 15, py - 35, 30, 5);
      ctx.fillStyle = ratio > 0.35 ? '#4ce05c' : '#ee3828';
      ctx.fillRect(px - 14, py - 34, 28 * ratio, 3);
    }
  }

  _drawEnemy(ctx, e) {
    const px = e.x * TILE_W;
    const py = e.y * TILE_H;
    const action = e.dying ? (e.deadTimer > 12 ? 'dead' : 'dying')
      : e.hitFlash > 0 ? 'hit' : e.state;
    const sheet = this.app.sprites.resolveEnemySheet(e.asset, action);
    const ph = e.dying ? Math.min(0.99, e.deadTimer / 12) : e.animPhase;
    this.app.sprites.draw(ctx, sheet, px, py, e.rotDeg, ph, { hitFlash: e.hitFlash > 0 });

    if (!e.dying && (e.isBoss || e.hp < e.maxHp)) {
      const w = e.isBoss ? 36 : 22;
      const ratio = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(px - w / 2, py - (e.isBoss ? 48 : 32), w, 4);
      ctx.fillStyle = e.isBoss ? '#ff9922' : '#e03c28';
      ctx.fillRect(px - w / 2 + 1, py - (e.isBoss ? 47 : 31), (w - 2) * ratio, 2);
    }
  }

  _drawItem(ctx, it) {
    const px = it.x * TILE_W;
    const py = it.y * TILE_H;
    if (it.kind === 'airstrike') {
      ctx.save();
      ctx.strokeStyle = '#ff3828';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 16 + Math.sin(this.tick * 0.5) * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 56, 40, 0.22)';
      ctx.fill();
      ctx.restore();
      return;
    }
    if (it.kind === 'mine') {
      ctx.fillStyle = '#333b2e';
      ctx.beginPath();
      ctx.ellipse(px, py, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = (this.tick & 4) ? '#ff2a1a' : '#400';
      ctx.beginPath();
      ctx.arc(px, py - 1, 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (it.sheet) {
      this.app.sprites.draw(ctx, it.sheet, px, py, it.rotDeg || 0, 0, { hitFlash: it.flash > 0 });
    } else {
      ctx.fillStyle = '#888';
      ctx.fillRect(px - 8, py - 14, 16, 16);
    }
    if (it.kind === 'turret' && it.ammo > 0) {
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f4c828';
      ctx.fillText(String(it.ammo), px, py - 24);
    }
  }

  _drawCrosshair(ctx, mx, my) {
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 200, 40, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(mx, my, 8, 0, Math.PI * 2);
    ctx.moveTo(mx - 13, my); ctx.lineTo(mx - 5, my);
    ctx.moveTo(mx + 5, my); ctx.lineTo(mx + 13, my);
    ctx.moveTo(mx, my - 13); ctx.lineTo(mx, my - 5);
    ctx.moveTo(mx, my + 5); ctx.lineTo(mx, my + 13);
    ctx.stroke();
    ctx.restore();
  }

  _drawNightmareHud(ctx, cw, ch) {
    // Top translucent bar
    ctx.fillStyle = 'rgba(12, 11, 10, 0.78)';
    ctx.fillRect(0, 0, cw, 38);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(0, 38, cw, 1);

    // Left: Life portraits (boxhead icons turning red when lost) + Coins
    for (let i = 0; i < this.maxLives; i++) {
      const alive = i < this.lives;
      const lx = 12 + i * 24;
      ctx.fillStyle = alive ? '#e6c298' : '#7a1914';
      ctx.strokeStyle = alive ? '#f4c828' : '#3a0a08';
      ctx.lineWidth = 1.5;
      ctx.fillRect(lx, 9, 18, 18);
      ctx.strokeRect(lx, 9, 18, 18);
      ctx.fillStyle = '#111';
      ctx.fillRect(lx + 4, 15, 3, 3);
      ctx.fillRect(lx + 11, 15, 3, 3);
    }

    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4c828';
    ctx.fillText(`🪙 ${this.app.profile.coins.toLocaleString()}`, 20 + this.maxLives * 24, 24);

    // Center: Authentic 3-digit Multiplier (`x001`) + 8-digit Score (`00000000`)
    const multStr = `x${String(this.multiplier).padStart(3, '0')}`;
    const scoreStr = String(Math.floor(this.score)).padStart(8, '0');
    ctx.font = '900 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = this.multiplier > 1 ? '#ff7e67' : '#ccc';
    ctx.fillText(multStr, cw / 2 - 72, 25);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(scoreStr, cw / 2 + 12, 25);

    // Arena info below top bar (Left: Map & Wave; Right: Kill Count & Time Elapsed)
    const sec = Math.floor(this.tick / TICK_HZ);
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#000';
    const leftTxt = `${(this.bf._title || '').toUpperCase()} · CURRENT LEVEL: ${this.waveNum}`;
    ctx.strokeText(leftTxt, 12, 56);
    ctx.fillStyle = '#f4c828';
    ctx.fillText(leftTxt, 12, 56);

    if (this.waveWaitTicks > 0) {
      const cd = `ENEMIES COMING IN ${Math.ceil(this.waveWaitTicks / TICK_HZ)}`;
      ctx.strokeText(cd, 12, 74);
      ctx.fillStyle = '#ff7e67';
      ctx.fillText(cd, 12, 74);
    }

    ctx.textAlign = 'right';
    const rightTxt = `KILL COUNT ${String(this.kills).padStart(6, '0')}   TIME ELAPSED 0:${mm}:${ss}`;
    ctx.strokeText(rightTxt, cw - 12, 56);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(rightTxt, cw - 12, 56);

    // Bottom-left toast
    if (this.toastTimer > 0) {
      ctx.textAlign = 'left';
      ctx.font = '900 13px "Chakra Petch", sans-serif';
      ctx.strokeText(this.toast, 14, ch - 68);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(this.toast, 14, ch - 68);
    }

    // Bottom 6-slot Weapon Hotbar (`Z` [1..6] `X`)
    const barW = 560;
    const barX = (cw - barW) / 2;
    const barY = ch - 56;
    ctx.fillStyle = 'rgba(14, 13, 12, 0.86)';
    ctx.fillRect(barX - 30, barY, barW + 60, 48);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX - 30, barY, barW + 60, 48);

    ctx.font = '900 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#aaa';
    ctx.fillText('◀ Z', barX - 15, barY + 28);
    ctx.fillText('X ▶', barX + barW + 15, barY + 28);

    const slotW = barW / 6;
    for (let i = 0; i < 6; i++) {
      const sx = barX + i * slotW + 3;
      const w = this.player.weapons[i];
      const active = i === this.player.weaponIdx;
      ctx.fillStyle = active ? 'rgba(217, 56, 41, 0.42)' : 'rgba(255, 255, 255, 0.04)';
      ctx.fillRect(sx, barY + 4, slotW - 6, 40);
      ctx.strokeStyle = active ? '#f4c828' : 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = active ? 2 : 1;
      ctx.strokeRect(sx, barY + 4, slotW - 6, 40);

      ctx.textAlign = 'left';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillStyle = active ? '#f4c828' : '#888';
      ctx.fillText(String(i + 1), sx + 4, barY + 14);

      ctx.textAlign = 'center';
      if (w) {
        ctx.font = '700 10px "Chakra Petch", sans-serif';
        ctx.fillStyle = '#fff';
        const nm = (w.def._title || w.id).slice(0, 11);
        ctx.fillText(nm, sx + (slotW - 6) / 2, barY + 25);
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#f4c828';
        ctx.fillText(Number.isFinite(w.ammo) ? String(w.ammo).padStart(4, '0') : '∞', sx + (slotW - 6) / 2, barY + 38);
      } else {
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#555';
        ctx.fillText('EMPTY', sx + (slotW - 6) / 2, barY + 28);
      }
    }
  }
}

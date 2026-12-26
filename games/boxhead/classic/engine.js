/**
 * Classic Boxhead 1:1 Native HTML5 Engine
 * Powers:
 *   - 僵尸危机 5 (Boxhead: The Rooms)       — 5 arenas, 8 weapons, 12-digit score, silent pause
 *   - 僵尸危机 4 (Boxhead: More Rooms v1.1) — 8 rooms, 4 difficulties, 10 weapons, Devils, 3..125 upgrades
 *   - 僵尸危机 3 (Boxhead: 2Play Rooms)     — 18 rooms, Single/Co-op/Deathmatch, 4 characters, Options, Controls
 */
import { SoundManager } from '../../../js/core/audio.js';
import { InputManager } from '../../../js/core/input.js';
import { Storage } from '../../../js/core/storage.js';
import {
  CLASSIC_CHARACTERS, CLASSIC_HERO_V45, DIFFICULTIES,
  WEAPON_DEFS, CLASSIC_UPGRADES, computeWeaponStats, getLevelConfig,
} from './weapons.js';
import {
  drawBoxheadCharacter, drawBarrel, drawFakeWall, drawPickupBox,
  drawMine, drawChargePack, drawClassicScoreHud,
} from './entities.js';
import { ClassicMenuController, loadControls } from './menus.js';

const BASE_TICK_HZ = 50; // Sean Cooper classic tick rate (50fps)
const CELL_SIZE = 32;

export async function launchClassicBoxhead({ version, canvas, overlay }) {
  const app = new ClassicBoxheadApp(version, canvas, overlay);
  await app.init();
  return app;
}

class ClassicBoxheadApp {
  constructor(version, canvas, overlay) {
    this.version = version; // '5' | '4' | '3'
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.overlay = overlay;
    this.input = new InputManager(canvas);
    this.sound = new SoundManager('classic/assets/audio');
    this.controls = loadControls();

    this.maps = [];
    this.mapImages = new Map();
    this.mode = 'single'; // 'single' | 'coop' | 'deathmatch'
    this.selectedMapIdx = version === '3' ? 8 : 0;
    this.p1Char = 'bambo';
    this.p2Char = 'bon';
    this.options = {
      difficulty: 'beginner',
      objectCollision: true,
      devils: true,
      friendlyFire: true,
      gameSpeed: 'normal',
      dmGames: 10,
    };

    this.state = 'menu'; // 'menu' | 'playing' | 'paused' | 'debrief'
    this.world = null;
    this.menu = new ClassicMenuController(this);
    this._raf = 0;
    this._lastTime = 0;
    this._accum = 0;
  }

  async init() {
    this.overlay.innerHTML = `<div class="bh-screen" style="align-items:center;justify-content:center;background:#100e0d;font-size:15px;letter-spacing:0.12em;color:#f4c828;font-weight:700;">LOADING BOXHEAD ASSETS...</div>`;
    const [mapsRes] = await Promise.all([
      fetch(`classic/data/v${this.version}_maps.json`),
      this.sound.loadManifest('classic/data/sounds.json'),
    ]);
    this.maps = await mapsRes.json();
    await Promise.all([
      ...this.maps.map((m) => this._ensureMapImage(m)),
      this.sound.preload(),
    ]);
    this.menu.showMainMenu();
    this._lastTime = performance.now();
    this._loop(this._lastTime);
  }

  playClick() {
    this.sound.play('click', 0.6, 40);
  }

  playSfx(v3Key, v5Key, vol = 0.85, minMs = 35) {
    const key = (this.version === '5' && v5Key && this.sound.soundMap[v5Key]) ? v5Key : v3Key;
    if (this.sound.soundMap[key]) this.sound.play(key, vol, minMs);
    else if (v5Key && this.sound.soundMap[v5Key]) this.sound.play(v5Key, vol, minMs);
  }

  async _ensureMapImage(map) {
    if (this.mapImages.has(map.image)) return this.mapImages.get(map.image);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { this.mapImages.set(map.image, img); resolve(img); };
      img.onerror = () => resolve(null);
      img.src = `classic/${map.image}`;
    });
  }

  async startMatch() {
    this.sound.ensureContext();
    this.playClick();
    this.menu.clear();
    const map = this.maps[this.selectedMapIdx] || this.maps[0];
    const img = await this._ensureMapImage(map);
    this.world = new ClassicWorld(this, map, img);
    this.state = 'playing';
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.menu.showPauseOverlay(this.world.unlockedUpgrades);
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.menu.clear();
    }
  }

  quitToMenu() {
    this.state = 'menu';
    this.world = null;
    this.menu.showSelectRoom();
  }

  _loop(now) {
    this._raf = requestAnimationFrame((t) => this._loop(t));
    const rawDt = Math.min(0.1, (now - this._lastTime) / 1000);
    this._lastTime = now;

    if (this.state === 'playing' && this.world) {
      if (this.input.wasPressed('KeyP')) {
        this.togglePause();
      } else {
        const speedMult = this.version === '3'
          ? (this.options.gameSpeed === 'slow' ? 0.5 : this.options.gameSpeed === 'fast' ? 2.0 : 1.0)
          : 1.0;
        const step = 1 / BASE_TICK_HZ;
        this._accum += rawDt * speedMult;
        let maxSteps = 5;
        while (this._accum >= step && maxSteps-- > 0) {
          this.world.tickStep();
          this._accum -= step;
        }
        this.world.render(this.ctx, this.canvas.width, this.canvas.height);
      }
    } else if (this.state === 'paused' && this.world) {
      if (this.input.wasPressed('KeyP')) {
        this.togglePause();
      } else {
        this.world.render(this.ctx, this.canvas.width, this.canvas.height);
      }
    } else if (this.state === 'debrief' && this.world) {
      this.world.render(this.ctx, this.canvas.width, this.canvas.height);
    }

    this.input.endFrame();
  }
}

// ============================================================
// CLASSIC WORLD SIMULATION (1:1 Port of CWorld + CMap + CThing)
// ============================================================
class ClassicWorld {
  constructor(app, map, bgImg) {
    this.app = app;
    this.ver = app.version;
    this.mode = app.mode;
    this.map = map;
    this.bgImg = bgImg;
    this.diff = DIFFICULTIES.find((d) => d.id === app.options.difficulty) || DIFFICULTIES[0];

    // Bounds & Playable rect
    const [bx, by] = map.bgOrigin;
    const [bw, bh] = map.bgSize;
    this.bgOrigin = [bx, by];
    this.bgSize = [bw, bh];
    if (map.playableRect) {
      this.bounds = {
        x: map.playableRect[0], y: map.playableRect[1],
        w: map.playableRect[2], h: map.playableRect[3],
      };
    } else {
      const wb = map.worldBounds;
      this.bounds = { x: wb[0] + 24, y: wb[1] + 24, w: wb[2] - wb[0] - 48, h: wb[3] - wb[1] - 48 };
    }

    // Persistent offscreen decal layer for blood splats, pools, scorch marks
    this.decalW = Math.min(4096, Math.ceil(bw) + 40);
    this.decalH = Math.min(4096, Math.ceil(bh) + 40);
    this.decalScaleX = this.decalW / Math.max(1, bw);
    this.decalScaleY = this.decalH / Math.max(1, bh);
    this.decalCanvas = document.createElement('canvas');
    this.decalCanvas.width = this.decalW;
    this.decalCanvas.height = this.decalH;
    this.decalCtx = this.decalCanvas.getContext('2d');

    // Static solid collisions
    this.staticWalls = map.collisions || [];

    // Navigation grid (32px cells for BFS flow-field around walls & fake walls!)
    this.gridMinX = Math.floor((this.bounds.x - 64) / CELL_SIZE) * CELL_SIZE;
    this.gridMinY = Math.floor((this.bounds.y - 64) / CELL_SIZE) * CELL_SIZE;
    this.gridCols = Math.max(8, Math.ceil((this.bounds.w + 128) / CELL_SIZE));
    this.gridRows = Math.max(8, Math.ceil((this.bounds.h + 128) / CELL_SIZE));
    this.solidGrid = new Uint8Array(this.gridCols * this.gridRows);
    this.navDist = new Int16Array(this.gridCols * this.gridRows);
    this._bakeStaticGrid();
    this._navTimer = 0;

    // Entities
    this.players = [];
    this.enemies = [];
    this.barrels = [];
    this.fakeWalls = [];
    this.mines = [];
    this.chargePacks = [];
    this.pickups = [];
    this.shots = [];
    this.effects = [];
    this.floaters = [];
    this.delayedExplosions = [];

    // Progression & Scoring
    this.tick = 0;
    this.score = 0;
    this.kills = 0;
    this.multiplier = 1;
    this.maxMultiplier = 1;
    this.multTimer = 0;
    this.multMaxTimer = 180;
    this.unlockedUpgrades = new Set();
    this.level = 1;
    this.levelSpawnedZombies = 0;
    this.levelSpawnedDevils = 0;
    this.zombieSpawnClock = 25;
    this.devilSpawnClock = 120;
    this.levelClearPause = 0;

    // Deathmatch state
    this.p1Frags = 0;
    this.p2Frags = 0;
    this.dmRoundPause = 0;

    // HUD & Camera
    this.bannerText = '';
    this.bannerTimer = 0;
    this.toastText = '';
    this.toastTimer = 0;
    this.shake = 0;
    this.camX = 0;
    this.camY = 0;
    this.camZoom = 1;
    this.pickupRespawnTimer = 260;

    this._initEntities();
    this._announceLevel();
  }

  _bakeStaticGrid() {
    this.solidGrid.fill(0);
    for (const r of this.staticWalls) {
      const c0 = Math.max(0, Math.floor((r.x + 2 - this.gridMinX) / CELL_SIZE));
      const c1 = Math.min(this.gridCols - 1, Math.floor((r.x + r.w - 2 - this.gridMinX) / CELL_SIZE));
      const r0 = Math.max(0, Math.floor((r.y + 2 - this.gridMinY) / CELL_SIZE));
      const r1 = Math.min(this.gridRows - 1, Math.floor((r.y + r.h - 2 - this.gridMinY) / CELL_SIZE));
      for (let cy = r0; cy <= r1; cy++) {
        for (let cx = c0; cx <= c1; cx++) {
          this.solidGrid[cy * this.gridCols + cx] = 1;
        }
      }
    }
  }

  _recomputeNavField() {
    const N = this.gridCols * this.gridRows;
    this.navDist.fill(9999);
    // Mark temporary fake walls as high-cost (2)
    const blocked = new Uint8Array(this.solidGrid);
    for (const fw of this.fakeWalls) {
      const cx = Math.floor((fw.x - this.gridMinX) / CELL_SIZE);
      const cy = Math.floor((fw.y - this.gridMinY) / CELL_SIZE);
      if (cx >= 0 && cx < this.gridCols && cy >= 0 && cy < this.gridRows) {
        blocked[cy * this.gridCols + cx] = 2;
      }
    }

    const q = [];
    for (const p of this.players) {
      if (p.dying) continue;
      const cx = Math.max(0, Math.min(this.gridCols - 1, Math.floor((p.x - this.gridMinX) / CELL_SIZE)));
      const cy = Math.max(0, Math.min(this.gridRows - 1, Math.floor((p.y - this.gridMinY) / CELL_SIZE)));
      const idx = cy * this.gridCols + cx;
      this.navDist[idx] = 0;
      q.push(idx);
    }

    let head = 0;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (head < q.length) {
      const cur = q[head++];
      const cx = cur % this.gridCols;
      const cy = (cur / this.gridCols) | 0;
      const nd = this.navDist[cur] + 1;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= this.gridCols || ny < 0 || ny >= this.gridRows) continue;
        const nidx = ny * this.gridCols + nx;
        if (blocked[nidx] !== 0) continue;
        if (nd < this.navDist[nidx]) {
          this.navDist[nidx] = nd;
          q.push(nidx);
        }
      }
    }
  }

  _initEntities() {
    // Barrels from map
    for (const b of this.map.barrels || []) {
      this.barrels.push({ x: b.x, y: b.y, hp: 40, flash: 0, owner: null });
    }
    // Pickups from map
    for (const pk of this.map.pickups || []) {
      this.pickups.push({ x: pk.x, y: pk.y, active: true, respawn: 0 });
    }
    // Spawn players
    this._spawnPlayers(true);
    this._recomputeNavField();
    // Snap camera immediately
    const focus = this._computeCameraTarget();
    this.camX = focus.x;
    this.camY = focus.y;
    this.camZoom = focus.zoom;
  }

  _spawnPlayers(resetWeapons) {
    const p1Pos = this.map.p1Spawns?.[0] || { x: this.bounds.x + this.bounds.w / 2, y: this.bounds.y + this.bounds.h / 2 };
    let p2Pos = this.map.p2Spawns?.[0] || { x: p1Pos.x + 64, y: p1Pos.y };
    if (this.mode === 'deathmatch' && this.map.p2Spawns?.length > 1) {
      // Pick farthest P2 spawn from P1 for fair Death Match starts
      let best = p2Pos;
      let bestD = -1;
      for (const s of this.map.p2Spawns) {
        const d = Math.hypot(s.x - p1Pos.x, s.y - p1Pos.y);
        if (d > bestD) { bestD = d; best = s; }
      }
      p2Pos = best;
    }

    const skin1 = this.ver === '3'
      ? (CLASSIC_CHARACTERS.find((c) => c.id === this.app.p1Char) || CLASSIC_CHARACTERS[0])
      : CLASSIC_HERO_V45;
    const skin2 = CLASSIC_CHARACTERS.find((c) => c.id === this.app.p2Char) || CLASSIC_CHARACTERS[1];

    const makePlayer = (id, pos, skin, prev) => {
      const inv = (!resetWeapons && prev) ? prev.weapons : this._createInitialInventory();
      return {
        id, type: 'player', skin,
        x: pos.x, y: pos.y, vx: 0, vy: 0, radius: 11,
        angle: id === 1 ? 0 : Math.PI,
        hp: 100, maxHp: 100,
        walkPhase: 0, hitFlash: 0, recoil: 0, firingTimer: 0,
        dying: false, deadTimer: 0,
        weapons: inv,
        weaponIdx: 0,
        weaponId: inv[0].id,
        fireCooldown: 0,
        fireWasDown: false,
        grenadeCharge: 0,
        chargeDetonateNext: false,
        invuln: 45,
      };
    };

    const prev1 = this.players[0];
    const prev2 = this.players[1];
    this.players = [makePlayer(1, p1Pos, skin1, prev1)];
    if (this.mode === 'coop' || this.mode === 'deathmatch') {
      this.players.push(makePlayer(2, p2Pos, skin2, prev2));
    }
    this._showToast('Pistol selected!');
  }

  _createInitialInventory() {
    const allowed = this.ver === '5' ? WEAPON_DEFS.filter((w) => w.inV5) : WEAPON_DEFS;
    return allowed.map((def) => ({
      id: def.id,
      def,
      unlocked: def.unlockedAtStart,
      ammo: def.baseAmmo,
    }));
  }

  _announceLevel() {
    if (this.mode === 'deathmatch') {
      this.bannerText = `DEATH MATCH — FIRST TO ${this.app.options.dmGames}`;
      this.bannerTimer = 110;
      return;
    }
    this.bannerText = `-+-+-+- LEVEL ${this.level} -+-+-+-`;
    this.bannerTimer = 110;
    const cfg = getLevelConfig(this.level, this.diff, this.app.options.devils, this.ver === '5');
    this.levelCfg = cfg;
    this.levelSpawnedZombies = 0;
    this.levelSpawnedDevils = 0;
    this.zombieSpawnClock = 20;
    this.devilSpawnClock = Math.max(60, cfg.devilSpawnTicks);
  }

  _showToast(text) {
    this.toastText = text;
    this.toastTimer = 110;
  }

  _addFloater(x, y, text, color = '#fff', size = 12) {
    this.floaters.push({ x, y, text, color, size, life: 52, maxLife: 52 });
  }

  _drawBloodDecal(x, y, radius, alpha = 0.65) {
    const dx = (x - this.bgOrigin[0]) * this.decalScaleX;
    const dy = (y - this.bgOrigin[1]) * this.decalScaleY;
    const dc = this.decalCtx;
    dc.save();
    dc.fillStyle = `rgba(148, 12, 12, ${alpha})`;
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * radius * 0.6;
      const r = radius * (0.35 + Math.random() * 0.55);
      dc.beginPath();
      dc.ellipse(dx + Math.cos(a) * d, dy + Math.sin(a) * d, r, r * 0.65, 0, 0, Math.PI * 2);
      dc.fill();
    }
    dc.restore();
  }

  _drawScorchDecal(x, y, radius) {
    const dx = (x - this.bgOrigin[0]) * this.decalScaleX;
    const dy = (y - this.bgOrigin[1]) * this.decalScaleY;
    const dc = this.decalCtx;
    const grad = dc.createRadialGradient(dx, dy, 2, dx, dy, radius);
    grad.addColorStop(0, 'rgba(15, 12, 10, 0.72)');
    grad.addColorStop(0.65, 'rgba(28, 22, 18, 0.35)');
    grad.addColorStop(1, 'rgba(28, 22, 18, 0)');
    dc.fillStyle = grad;
    dc.beginPath();
    dc.arc(dx, dy, radius, 0, Math.PI * 2);
    dc.fill();
  }

  _collidesWall(x, y, r, includeObjects = true) {
    // Map boundary
    if (x - r < this.bounds.x || x + r > this.bounds.x + this.bounds.w ||
        y - r < this.bounds.y || y + r > this.bounds.y + this.bounds.h) {
      return { kind: 'bounds' };
    }
    for (const w of this.staticWalls) {
      if (x + r > w.x && x - r < w.x + w.w && y + r > w.y && y - r < w.y + w.h) {
        return { kind: 'wall', obj: w };
      }
    }
    if (includeObjects) {
      for (const fw of this.fakeWalls) {
        if (Math.abs(x - fw.x) < 14 + r && Math.abs(y - fw.y) < 13 + r) {
          return { kind: 'fakewall', obj: fw };
        }
      }
      for (const b of this.barrels) {
        if (Math.hypot(x - b.x, y - b.y) < 10 + r) {
          return { kind: 'barrel', obj: b };
        }
      }
    }
    return null;
  }

  _moveWithSlide(ent, dx, dy, collideObjects) {
    const nx = ent.x + dx;
    if (!this._collidesWall(nx, ent.y, ent.radius, collideObjects)) {
      ent.x = nx;
    }
    const ny = ent.y + dy;
    if (!this._collidesWall(ent.x, ny, ent.radius, collideObjects)) {
      ent.y = ny;
    }
  }

  tickStep() {
    this.tick++;
    if (this.bannerTimer > 0) this.bannerTimer--;
    if (this.toastTimer > 0) this.toastTimer--;
    if (this.shake > 0) this.shake *= 0.85;

    // Multiplier decay
    if (this.multiplier > 1) {
      this.multTimer--;
      if (this.multTimer <= 0) {
        this.multiplier = Math.max(1, this.multiplier - 1);
        this.multMaxTimer = Math.max(45, Math.round(180 - this.multiplier * 1.4));
        this.multTimer = this.multiplier > 1 ? this.multMaxTimer : 0;
      }
    }

    // Delayed chain explosions
    for (let i = this.delayedExplosions.length - 1; i >= 0; i--) {
      const de = this.delayedExplosions[i];
      de.delay--;
      if (de.delay <= 0) {
        this.delayedExplosions.splice(i, 1);
        this._explode(de.x, de.y, de.radius, de.damage, de.owner, de.cluster);
      }
    }

    // Deathmatch round reset pause
    if (this.dmRoundPause > 0) {
      this.dmRoundPause--;
      if (this.dmRoundPause === 0) {
        this._resetDmRound();
      }
      this._updateEffectsAndCamera();
      return;
    }

    // Update players
    for (const p of this.players) {
      this._updatePlayer(p);
    }

    // Check game over / Death Match round end
    if (this.mode === 'deathmatch') {
      const p1Dead = this.players[0]?.dying && this.players[0].deadTimer > 15;
      const p2Dead = this.players[1]?.dying && this.players[1].deadTimer > 15;
      if (p1Dead || p2Dead) {
        if (p1Dead && !p2Dead) this.p2Frags++;
        else if (p2Dead && !p1Dead) this.p1Frags++;
        const target = this.app.options.dmGames;
        if (this.p1Frags >= target || this.p2Frags >= target) {
          this._finishGame(this.p1Frags >= target ? 1 : 2);
          return;
        }
        this.bannerText = p1Dead && p2Dead ? 'DRAW ROUND!' : (p1Dead ? 'PLAYER 2 SCORES!' : 'PLAYER 1 SCORES!');
        this.bannerTimer = 80;
        this.dmRoundPause = 85;
      }
    } else {
      const allDead = this.players.every((p) => p.dying && p.deadTimer > 32);
      if (allDead) {
        this._finishGame(null);
        return;
      }
    }

    // Wave spawning (Single & Co-op)
    if (this.mode !== 'deathmatch') {
      this._updateSpawning();
    }

    // Recompute BFS navigation periodically
    this._navTimer++;
    if (this._navTimer >= 12) {
      this._navTimer = 0;
      this._recomputeNavField();
    }

    // Update enemies
    this._updateEnemies();

    // Update shots, mines, pickups
    this._updateShots();
    this._updateMines();
    this._updatePickups();

    // Flash decay on objects
    for (const b of this.barrels) if (b.flash > 0) b.flash--;
    for (const fw of this.fakeWalls) if (fw.flash > 0) fw.flash--;

    this._updateEffectsAndCamera();
  }

  _resetDmRound() {
    this.shots = [];
    this.mines = [];
    this.chargePacks = [];
    this.fakeWalls = [];
    this.barrels = (this.map.barrels || []).map((b) => ({ x: b.x, y: b.y, hp: 40, flash: 0, owner: null }));
    for (const pk of this.pickups) { pk.active = true; pk.respawn = 0; }
    this._spawnPlayers(true);
  }

  _finishGame(dmWinner) {
    this.app.playSfx('world_end', 'explosion_1', 0.8);
    const forfeit = this.ver === '3' && (!this.app.options.objectCollision || !this.app.options.devils || (this.mode === 'coop' && !this.app.options.friendlyFire));
    if (this.mode !== 'deathmatch' && !forfeit) {
      Storage.recordHighScore(`bh_${this.ver}_${this.map.index}`, {
        score: Math.floor(this.score),
        kills: this.kills,
        maxMult: this.maxMultiplier,
        level: this.level,
        mode: this.mode,
        diff: this.ver === '5' ? 'CLASSIC' : this.app.options.difficulty.toUpperCase(),
      });
    }
    this.app.state = 'debrief';
    this.app.menu.showDebrief({
      score: this.score,
      kills: this.kills,
      maxMult: this.maxMultiplier,
      level: this.level,
      mode: this.mode,
      winner: dmWinner,
      p1Frags: this.p1Frags,
      p2Frags: this.p2Frags,
      mapName: this.map.name,
      forfeit,
    });
  }

  _updatePlayer(p) {
    if (p.dying) {
      p.deadTimer++;
      return;
    }
    if (p.hitFlash > 0) p.hitFlash--;
    if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - 0.12);
    if (p.firingTimer > 0) p.firingTimer--;
    if (p.fireCooldown > 0) p.fireCooldown--;
    if (p.invuln > 0) p.invuln--;

    const inp = this.app.input;
    const ctrl = p.id === 1 ? this.app.controls.p1 : this.app.controls.p2;

    // Movement input (Single player also accepts WASD if P1 uses Arrows, and Space to fire!)
    let mx = 0;
    let my = 0;
    if (inp.isDown(ctrl.left) || (this.mode === 'single' && inp.isDown('KeyA'))) mx -= 1;
    if (inp.isDown(ctrl.right) || (this.mode === 'single' && inp.isDown('KeyD'))) mx += 1;
    if (inp.isDown(ctrl.up) || (this.mode === 'single' && inp.isDown('KeyW'))) my -= 1;
    if (inp.isDown(ctrl.down) || (this.mode === 'single' && inp.isDown('KeyS'))) my += 1;

    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      const spd = 2.65;
      p.angle = Math.atan2(my, mx);
      p.walkPhase += 0.34;
      const collideObj = this.ver !== '3' || this.app.options.objectCollision;
      this._moveWithSlide(p, (mx / len) * spd, (my / len) * spd, collideObj);
    }

    // Weapon switching (prev / next)
    if (inp.wasPressed(ctrl.prev)) this._cycleWeapon(p, -1);
    if (inp.wasPressed(ctrl.next)) this._cycleWeapon(p, 1);

    // Direct 1..9, 0 weapon selection in Single Play
    if (this.mode === 'single' && p.id === 1) {
      for (let i = 0; i < p.weapons.length; i++) {
        const digitCode = `Digit${p.weapons[i].def.key}`;
        if (inp.wasPressed(digitCode) && p.weapons[i].unlocked) {
          this._selectWeapon(p, i);
        }
      }
    }

    // Fire button
    const fireDown = inp.isDown(ctrl.fire) || (this.mode === 'single' && p.id === 1 && inp.isDown('Space'));
    const firePressed = inp.wasPressed(ctrl.fire) || (this.mode === 'single' && p.id === 1 && inp.wasPressed('Space'));
    const fireReleased = inp.wasReleased(ctrl.fire) || (this.mode === 'single' && p.id === 1 && inp.wasReleased('Space'));

    const slot = p.weapons[p.weaponIdx];
    const stats = computeWeaponStats(slot.def, this.unlockedUpgrades);

    if (slot.def.kind === 'grenade') {
      if (fireDown && slot.ammo > 0 && p.fireCooldown <= 0) {
        p.grenadeCharge = Math.min(35, p.grenadeCharge + 1);
      } else if (fireReleased && p.grenadeCharge > 0) {
        this._fireWeapon(p, slot, stats, 0.55 + (p.grenadeCharge / 35) * 0.9);
        p.grenadeCharge = 0;
      }
    } else if (slot.def.auto ? fireDown : firePressed) {
      if (p.fireCooldown <= 0) {
        this._fireWeapon(p, slot, stats, 1.0);
      }
    }

    // Health regeneration (gentle Boxhead regen when not recently hit)
    if (this.tick % 45 === 0 && p.hp < p.maxHp && p.hitFlash === 0) {
      p.hp = Math.min(p.maxHp, p.hp + 1);
    }
  }

  _cycleWeapon(p, dir) {
    const n = p.weapons.length;
    for (let step = 1; step <= n; step++) {
      const idx = (p.weaponIdx + dir * step + n) % n;
      const w = p.weapons[idx];
      if (w.unlocked && (w.ammo > 0 || (w.id === 'chargepack' && this._hasPlacedCharges(p)))) {
        this._selectWeapon(p, idx);
        return;
      }
    }
  }

  _selectWeapon(p, idx) {
    p.weaponIdx = idx;
    p.weaponId = p.weapons[idx].id;
    p.grenadeCharge = 0;
    // Exact CThing_Weapon_ChargePack.Reset() behavior:
    p.chargeDetonateNext = p.weaponId === 'chargepack' && this._hasPlacedCharges(p) && p.weapons[idx].ammo <= 0;
    this._showToast(`${p.weapons[idx].def.name} selected!`);
  }

  _hasPlacedCharges(p) {
    return this.chargePacks.some((c) => c.owner === p);
  }

  _fireWeapon(p, slot, stats, throwScale) {
    const def = slot.def;

    // Special case: ChargePack exact CThing_Weapon_ChargePack.Fire() toggle!
    if (def.kind === 'place_charge') {
      if (p.chargeDetonateNext && this._hasPlacedCharges(p)) {
        let delay = 0;
        for (let i = this.chargePacks.length - 1; i >= 0; i--) {
          if (this.chargePacks[i].owner === p) {
            const c = this.chargePacks.splice(i, 1)[0];
            this.delayedExplosions.push({
              x: c.x, y: c.y, radius: stats.blastRadius, damage: stats.damage,
              owner: p, cluster: stats.cluster, delay,
            });
            delay += 3;
          }
        }
        p.chargeDetonateNext = false;
        p.fireCooldown = 10;
        if (slot.ammo <= 0) this._cycleWeapon(p, -1);
        return;
      }
      if (slot.ammo <= 0) return;
      const px = p.x + Math.cos(p.angle) * 20;
      const py = p.y + Math.sin(p.angle) * 20;
      if (!this._collidesWall(px, py, 8, true)) {
        this.chargePacks.push({ x: px, y: py, owner: p, damage: stats.damage, blastRadius: stats.blastRadius, cluster: stats.cluster });
        slot.ammo--;
        p.chargeDetonateNext = true;
        p.fireCooldown = stats.fireRate;
        this.app.playSfx(def.sound, def.v5Sound, 0.75);
      }
      return;
    }

    if (slot.ammo <= 0) {
      this._cycleWeapon(p, -1);
      return;
    }

    const dx = Math.cos(p.angle);
    const dy = Math.sin(p.angle);
    const mx = p.x + dx * 15;
    const my = p.y + dy * 15;

    if (def.kind === 'bullet') {
      for (let i = 0; i < stats.pellets; i++) {
        const spread = (Math.random() - 0.5) * stats.spread * 2;
        const a = p.angle + spread;
        this._fireHitscanOrTracer(p, mx, my, a, stats.range, stats.damage, false);
      }
      p.firingTimer = 4;
      p.recoil = 0.6;
      this.app.playSfx(def.sound, def.v5Sound, 0.72, 28);
    } else if (def.kind === 'railgun') {
      this._fireHitscanOrTracer(p, mx, my, p.angle, stats.range, stats.damage, true);
      p.firingTimer = 7;
      p.recoil = 1.0;
      this.shake = Math.max(this.shake, 4);
      this.app.playSfx(def.sound, def.v5Sound, 0.85, 50);
    } else if (def.kind === 'rocket') {
      this.shots.push({
        kind: 'rocket', x: mx, y: my, vx: dx * 7.5, vy: dy * 7.5,
        angle: p.angle, dist: 0, maxDist: stats.range,
        damage: stats.damage, blastRadius: stats.blastRadius, cluster: stats.cluster, owner: p,
      });
      p.firingTimer = 5;
      p.recoil = 0.9;
      this.app.playSfx(def.sound, def.v5Sound, 0.85);
    } else if (def.kind === 'grenade') {
      const spd = 4.6 * throwScale;
      this.shots.push({
        kind: 'grenade', x: mx, y: my, z: 12, vz: 3.4,
        vx: dx * spd, vy: dy * spd, fuse: 58,
        damage: stats.damage, blastRadius: stats.blastRadius, cluster: stats.cluster, owner: p,
      });
      this.app.playSfx(def.sound, def.v5Sound, 0.55);
    } else if (def.kind === 'place_barrel') {
      const px = p.x + dx * 28;
      const py = p.y + dy * 28;
      if (this._collidesWall(px, py, 10, true)) return;
      this.barrels.push({ x: px, y: py, hp: 40, flash: 0, owner: p, blastRadius: stats.blastRadius, damage: stats.damage });
      this.app.playSfx(def.sound, def.v5Sound, 0.75);
    } else if (def.kind === 'place_wall') {
      const px = Math.round((p.x + dx * 32) / 16) * 16;
      const py = Math.round((p.y + dy * 32) / 16) * 16;
      if (this._collidesWall(px, py, 13, true)) return;
      this.fakeWalls.push({ x: px, y: py, hp: 220, maxHp: 220, flash: 0 });
      this._recomputeNavField();
      this.app.playSfx(def.sound, def.v5Sound, 0.75);
    } else if (def.kind === 'place_mine') {
      const px = p.x + dx * 22;
      const py = p.y + dy * 22;
      if (this._collidesWall(px, py, 8, true)) return;
      this.mines.push({
        x: px, y: py, armTimer: 26, armed: false, owner: p,
        damage: stats.damage, blastRadius: stats.blastRadius, cluster: stats.cluster,
      });
      this.app.playSfx(def.sound, def.v5Sound, 0.75);
    }

    if (Number.isFinite(slot.ammo)) {
      slot.ammo--;
      if (slot.ammo <= 0) this._cycleWeapon(p, -1);
    }
    p.fireCooldown = stats.fireRate;
  }

  _fireHitscanOrTracer(owner, sx, sy, angle, maxRange, damage, piercing) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const step = 6;
    let ex = sx;
    let ey = sy;
    const hitSet = new Set();

    for (let d = 0; d < maxRange; d += step) {
      const tx = sx + dx * d;
      const ty = sy + dy * d;
      ex = tx;
      ey = ty;

      // Wall hit
      const wHit = this._collidesWall(tx, ty, 2, false);
      if (wHit) {
        this.effects.push({ kind: 'spark', x: tx, y: ty, life: 8, maxLife: 8, color: piercing ? '#7fe8ff' : '#ffe680' });
        this.app.playSfx('shot_hitwall_1', 'shothit_1', 0.35, 60);
        break;
      }

      // Barrel hit
      let stopped = false;
      for (let i = this.barrels.length - 1; i >= 0; i--) {
        const b = this.barrels[i];
        if (Math.hypot(tx - b.x, ty - b.y) < 13) {
          b.hp -= damage;
          b.flash = 4;
          if (b.hp <= 0) {
            this.barrels.splice(i, 1);
            const bStats = computeWeaponStats(WEAPON_DEFS[3], this.unlockedUpgrades);
            this._explode(b.x, b.y, b.blastRadius || bStats.blastRadius, b.damage || bStats.damage, owner, false);
          }
          if (!piercing) { stopped = true; break; }
        }
      }
      if (stopped) break;

      // Fake wall hit
      for (let i = this.fakeWalls.length - 1; i >= 0; i--) {
        const fw = this.fakeWalls[i];
        if (Math.abs(tx - fw.x) < 15 && Math.abs(ty - fw.y) < 15) {
          fw.hp -= damage * 0.4;
          fw.flash = 3;
          if (fw.hp <= 0) {
            this.fakeWalls.splice(i, 1);
            this._recomputeNavField();
          }
          if (!piercing) { stopped = true; break; }
        }
      }
      if (stopped) break;

      // Enemy hit
      for (const e of this.enemies) {
        if (e.dying || hitSet.has(e)) continue;
        if (Math.hypot(tx - e.x, ty - (e.y - 8)) < e.radius + 6) {
          hitSet.add(e);
          this._damageEnemy(e, damage, dx * 4.5, dy * 4.5, owner);
          if (!piercing) { stopped = true; break; }
        }
      }
      if (stopped) break;

      // Other player hit (Death Match or Friendly Fire ON in Co-op!)
      for (const op of this.players) {
        if (op === owner || op.dying || hitSet.has(op)) continue;
        if (this.mode === 'deathmatch' || (this.mode === 'coop' && this.app.options.friendlyFire)) {
          if (Math.hypot(tx - op.x, ty - (op.y - 8)) < op.radius + 5) {
            hitSet.add(op);
            this._damagePlayer(op, damage * 0.38, dx * 3.5, dy * 3.5);
            if (!piercing) { stopped = true; break; }
          }
        }
      }
      if (stopped) break;
    }

    this.effects.push({
      kind: piercing ? 'rail' : 'tracer',
      x1: sx, y1: sy - 11, x2: ex, y2: ey - 11,
      life: piercing ? 14 : 4, maxLife: piercing ? 14 : 4,
    });
  }

  _damageEnemy(e, dmg, kx, ky, attacker) {
    e.hp -= dmg;
    e.hitFlash = 5;
    e.recoil = 1.0;
    this._moveWithSlide(e, kx, ky, true);
    this._drawBloodDecal(e.x, e.y, 7, 0.45);
    this.effects.push({ kind: 'blood', x: e.x, y: e.y - 10, vx: kx * 0.8, vy: ky * 0.8, life: 12, maxLife: 12 });
    this.app.playSfx('creature_zombie_hit', 'zombie_hit', 0.48, 45);

    if (e.hp <= 0 && !e.dying) {
      e.dying = true;
      e.deadTimer = 0;
      this._drawBloodDecal(e.x, e.y, e.type === 'devil' ? 20 : 14, 0.72);
      this.kills++;
      this.multiplier++;
      if (this.multiplier > this.maxMultiplier) this.maxMultiplier = this.multiplier;
      this.multMaxTimer = Math.max(45, Math.round(180 - this.multiplier * 1.4));
      this.multTimer = this.multMaxTimer;
      const pts = (e.type === 'devil' ? 500 : 100) * this.multiplier;
      this.score += pts;
      this._addFloater(e.x, e.y - 26, `+${pts}`, e.type === 'devil' ? '#ff9944' : '#f4c828', 11);
      this._checkMultiplierUpgrades();
    }
  }

  _checkMultiplierUpgrades() {
    if (this.mode === 'deathmatch') return;
    const effMult = Math.floor(this.multiplier * this.diff.upgradeScale);
    for (const u of CLASSIC_UPGRADES) {
      if (this.ver === '5' && (u.weapon === 'chargepack' || u.weapon === 'railgun' || u.target === 'chargepack' || u.target === 'railgun')) {
        continue;
      }
      if (effMult >= u.mult) {
        const key = u.target === 'player' ? `player:${u.prop}` : `${u.target}:${u.prop}`;
        if (!this.unlockedUpgrades.has(key)) {
          this.unlockedUpgrades.add(key);
          this._showToast(u.name);
          this.app.playSfx('object_pickup', 'pickupweapon', 0.75, 80);
          if (u.weapon) {
            for (const p of this.players) {
              const slot = p.weapons.find((w) => w.id === u.weapon);
              if (slot) {
                slot.unlocked = true;
                slot.ammo = computeWeaponStats(slot.def, this.unlockedUpgrades).maxAmmo;
              }
            }
          } else if (u.prop === 'DoubleAmmo' || u.prop === 'QuadAmmo') {
            for (const p of this.players) {
              const slot = p.weapons.find((w) => w.id === u.target);
              if (slot && slot.unlocked) {
                slot.ammo = computeWeaponStats(slot.def, this.unlockedUpgrades).maxAmmo;
              }
            }
          }
        }
      }
    }
  }

  _damagePlayer(p, dmg, kx, ky) {
    if (p.dying || p.invuln > 0) return;
    p.hp -= dmg;
    p.hitFlash = 6;
    p.recoil = 0.8;
    if (kx || ky) this._moveWithSlide(p, kx, ky, true);
    this._drawBloodDecal(p.x, p.y, 8, 0.5);
    this.app.playSfx('creature_player_scream_1', 'scream_1', 0.65, 200);
    if (p.hp <= 0) {
      p.hp = 0;
      p.dying = true;
      p.deadTimer = 0;
      this._drawBloodDecal(p.x, p.y, 18, 0.8);
      this.app.playSfx('creature_player_scream_2', 'scream_2', 0.85, 100);
    }
  }

  _explode(x, y, radius, damage, owner, cluster) {
    this.shake = Math.min(14, this.shake + 8);
    this._drawScorchDecal(x, y, radius * 0.72);
    this.effects.push({ kind: 'explosion', x, y, radius, life: 22, maxLife: 22 });
    this.app.playSfx('effect_explosion', 'explosion_1', 0.9, 45);

    // Damage enemies
    for (const e of this.enemies) {
      if (e.dying) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < radius + e.radius) {
        const falloff = 1 - (d / (radius + e.radius)) * 0.45;
        const ang = Math.atan2(e.y - y, e.x - x);
        this._damageEnemy(e, damage * falloff, Math.cos(ang) * 9, Math.sin(ang) * 9, owner);
      }
    }

    // Damage players (barrel/explosion ALWAYS damages players — authentic Boxhead rule!)
    for (const p of this.players) {
      if (p.dying) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < radius * 0.75) {
        const falloff = 1 - d / (radius * 0.75);
        const ang = Math.atan2(p.y - y, p.x - x);
        this._damagePlayer(p, 48 * falloff, Math.cos(ang) * 6, Math.sin(ang) * 6);
      }
    }

    // Chain-detonate nearby Barrels!
    for (let i = this.barrels.length - 1; i >= 0; i--) {
      const b = this.barrels[i];
      if (Math.hypot(b.x - x, b.y - y) < radius * 0.95) {
        this.barrels.splice(i, 1);
        const bStats = computeWeaponStats(WEAPON_DEFS[3], this.unlockedUpgrades);
        this.delayedExplosions.push({
          x: b.x, y: b.y, radius: b.blastRadius || bStats.blastRadius,
          damage: b.damage || bStats.damage, owner, cluster: false, delay: 4,
        });
      }
    }

    // Destroy nearby Fake Walls
    let wallChanged = false;
    for (let i = this.fakeWalls.length - 1; i >= 0; i--) {
      const fw = this.fakeWalls[i];
      if (Math.hypot(fw.x - x, fw.y - y) < radius * 0.85) {
        this.fakeWalls.splice(i, 1);
        wallChanged = true;
      }
    }
    if (wallChanged) this._recomputeNavField();

    // Cluster bomblets upgrade!
    if (cluster) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.random() * 0.3;
        this.shots.push({
          kind: 'grenade', x, y, z: 10, vz: 2.8,
          vx: Math.cos(a) * 3.2, vy: Math.sin(a) * 3.2, fuse: 24 + (i * 2),
          damage: damage * 0.65, blastRadius: radius * 0.65, cluster: false, owner,
        });
      }
    }
  }

  _updateSpawning() {
    const cfg = this.levelCfg;
    const activeZ = this.enemies.filter((e) => !e.dying && e.type === 'zombie').length;
    const activeD = this.enemies.filter((e) => !e.dying && e.type === 'devil').length;

    if (this.levelSpawnedZombies < cfg.zombieTotal && activeZ < cfg.zombieMaxActive) {
      this.zombieSpawnClock--;
      if (this.zombieSpawnClock <= 0) {
        this.zombieSpawnClock = cfg.zombieSpawnTicks;
        const spList = this.map.zombieSpawns?.length ? this.map.zombieSpawns : [{ x: this.bounds.x + 40, y: this.bounds.y + 40 }];
        const sp = spList[Math.floor(Math.random() * spList.length)];
        this.enemies.push({
          type: 'zombie', x: sp.x + (Math.random() - 0.5) * 16, y: sp.y + (Math.random() - 0.5) * 16,
          radius: 11, angle: 0, hp: cfg.zombieHp, maxHp: cfg.zombieHp, speed: cfg.zombieSpeed,
          walkPhase: Math.random() * 6, hitFlash: 0, recoil: 0, attackCd: 0,
          dying: false, deadTimer: 0,
        });
        this.levelSpawnedZombies++;
      }
    }

    if (this.levelSpawnedDevils < cfg.devilTotal && activeD < cfg.devilMaxActive) {
      this.devilSpawnClock--;
      if (this.devilSpawnClock <= 0) {
        this.devilSpawnClock = cfg.devilSpawnTicks;
        const spList = this.map.devilSpawns?.length ? this.map.devilSpawns : (this.map.zombieSpawns || [{ x: this.bounds.x + 40, y: this.bounds.y + 40 }]);
        const sp = spList[Math.floor(Math.random() * spList.length)];
        this.enemies.push({
          type: 'devil', x: sp.x, y: sp.y,
          radius: 14, angle: 0, hp: cfg.devilHp, maxHp: cfg.devilHp, speed: cfg.devilSpeed,
          walkPhase: 0, hitFlash: 0, recoil: 0, attackCd: 60, charging: 0,
          dying: false, deadTimer: 0,
        });
        this.levelSpawnedDevils++;
      }
    }

    // Advance wave when all enemies spawned & defeated
    if (this.levelSpawnedZombies >= cfg.zombieTotal && this.levelSpawnedDevils >= cfg.devilTotal && activeZ === 0 && activeD === 0) {
      this.levelClearPause++;
      if (this.levelClearPause >= 70) {
        this.levelClearPause = 0;
        this.level++;
        this._announceLevel();
        // Respawn pickup crates between waves
        for (const pk of this.pickups) { pk.active = true; pk.respawn = 0; }
      }
    }
  }

  _updateEnemies() {
    const collideObj = this.ver !== '3' || this.app.options.objectCollision;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dying) {
        e.deadTimer++;
        if (e.deadTimer > 45) this.enemies.splice(i, 1);
        continue;
      }
      if (e.hitFlash > 0) e.hitFlash--;
      if (e.recoil > 0) e.recoil = Math.max(0, e.recoil - 0.1);
      if (e.attackCd > 0) e.attackCd--;

      // Find nearest alive player
      let target = null;
      let bestD = Infinity;
      for (const p of this.players) {
        if (p.dying) continue;
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < bestD) { bestD = d; target = p; }
      }
      if (!target) continue;

      // Devil ranged FireBall attack
      if (e.type === 'devil') {
        if (e.charging > 0) {
          e.charging--;
          e.angle = Math.atan2(target.y - e.y, target.x - e.x);
          if (e.charging === 0) {
            const a = e.angle;
            this.shots.push({
              kind: 'fireball', x: e.x + Math.cos(a) * 16, y: e.y + Math.sin(a) * 16,
              vx: Math.cos(a) * 4.4, vy: Math.sin(a) * 4.4, dist: 0, maxDist: 380,
              damage: 24, blastRadius: 42, owner: e,
            });
            e.attackCd = 115;
          }
          continue;
        }
        if (bestD < 260 && bestD > 55 && e.attackCd <= 0 && Math.random() < 0.04) {
          e.charging = 26;
          continue;
        }
      }

      // Compute flow-field direction
      let dirX = target.x - e.x;
      let dirY = target.y - e.y;
      const cx = Math.floor((e.x - this.gridMinX) / CELL_SIZE);
      const cy = Math.floor((e.y - this.gridMinY) / CELL_SIZE);
      if (bestD > 42 && cx >= 0 && cx < this.gridCols && cy >= 0 && cy < this.gridRows) {
        let bestCellDist = this.navDist[cy * this.gridCols + cx];
        let bx = cx;
        let by = cy;
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const nx = cx + ox;
          const ny = cy + oy;
          if (nx < 0 || nx >= this.gridCols || ny < 0 || ny >= this.gridRows) continue;
          const nd = this.navDist[ny * this.gridCols + nx];
          if (nd < bestCellDist) {
            bestCellDist = nd;
            bx = nx;
            by = ny;
          }
        }
        if (bx !== cx || by !== cy) {
          dirX = (this.gridMinX + (bx + 0.5) * CELL_SIZE) - e.x;
          dirY = (this.gridMinY + (by + 0.5) * CELL_SIZE) - e.y;
        }
      }

      const dLen = Math.hypot(dirX, dirY) || 1;
      const vx = (dirX / dLen) * e.speed;
      const vy = (dirY / dLen) * e.speed;
      e.angle = Math.atan2(vy, vx);
      e.walkPhase += 0.24 * e.speed;

      // Check if blocked by a Fake Wall -> bash it down!
      const hitObj = this._collidesWall(e.x + vx * 2, e.y + vy * 2, e.radius, true);
      if (hitObj && hitObj.kind === 'fakewall' && e.attackCd <= 0) {
        hitObj.obj.hp -= e.type === 'devil' ? 35 : 15;
        hitObj.obj.flash = 4;
        e.attackCd = 28;
        if (hitObj.obj.hp <= 0) {
          const idx = this.fakeWalls.indexOf(hitObj.obj);
          if (idx !== -1) this.fakeWalls.splice(idx, 1);
          this._recomputeNavField();
        }
      } else {
        this._moveWithSlide(e, vx, vy, collideObj);
      }

      // Soft separation among enemies
      if (collideObj) {
        for (let j = i - 1; j >= Math.max(0, i - 12); j--) {
          const o = this.enemies[j];
          if (o.dying) continue;
          const sdx = e.x - o.x;
          const sdy = e.y - o.y;
          const sd = Math.hypot(sdx, sdy);
          const minD = e.radius + o.radius - 3;
          if (sd > 0.1 && sd < minD) {
            const push = (minD - sd) * 0.22;
            e.x += (sdx / sd) * push;
            e.y += (sdy / sd) * push;
          }
        }
      }

      // Melee bite attack on player
      if (bestD < e.radius + target.radius + 4 && e.attackCd <= 0) {
        this._damagePlayer(target, e.type === 'devil' ? 18 : 10, (dirX / dLen) * 3, (dirY / dLen) * 3);
        this.app.playSfx('creature_zombie_attack', 'zombie_attack', 0.55, 180);
        e.attackCd = 28;
      }

      // Occasional eerie zombie ambience groan
      if (this.tick % 190 === 0 && Math.random() < 0.08) {
        const n = 1 + Math.floor(Math.random() * 4);
        this.app.playSfx(`creature_zombie_ambience_${n}`, `zombie_ambience_${n}`, 0.3, 600);
      }
    }
  }

  _updateShots() {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (s.kind === 'grenade') {
        s.fuse--;
        const nx = s.x + s.vx;
        if (this._collidesWall(nx, s.y, 4, false)) {
          s.vx = -s.vx * 0.6;
          this.app.playSfx('shot_grenade_bounce', 'grenade_bounce', 0.45, 70);
        } else {
          s.x = nx;
        }
        const ny = s.y + s.vy;
        if (this._collidesWall(s.x, ny, 4, false)) {
          s.vy = -s.vy * 0.6;
          this.app.playSfx('shot_grenade_bounce', 'grenade_bounce', 0.45, 70);
        } else {
          s.y = ny;
        }
        s.z += s.vz;
        s.vz -= 0.24;
        if (s.z <= 0) {
          s.z = 0;
          if (Math.abs(s.vz) > 0.8) {
            s.vz = -s.vz * 0.52;
            s.vx *= 0.72;
            s.vy *= 0.72;
            this.app.playSfx('shot_grenade_bounce', 'grenade_bounce', 0.45, 70);
          } else {
            s.vz = 0;
            s.vx *= 0.84;
            s.vy *= 0.84;
          }
        }
        if (s.fuse <= 0) {
          this.shots.splice(i, 1);
          this._explode(s.x, s.y, s.blastRadius, s.damage, s.owner, s.cluster);
        }
      } else if (s.kind === 'rocket' || s.kind === 'fireball') {
        s.x += s.vx;
        s.y += s.vy;
        s.dist += Math.hypot(s.vx, s.vy);
        if (this.tick % 2 === 0) {
          this.effects.push({
            kind: 'smoke', x: s.x, y: s.y - 10,
            color: s.kind === 'fireball' ? 'rgba(255,120,25,0.65)' : 'rgba(220,220,220,0.55)',
            radius: s.kind === 'fireball' ? 6 : 4.5, life: 16, maxLife: 16,
          });
        }
        let hit = s.dist >= s.maxDist || !!this._collidesWall(s.x, s.y, 4, true);
        if (!hit && s.kind === 'rocket') {
          hit = this.enemies.some((e) => !e.dying && Math.hypot(e.x - s.x, e.y - s.y) < e.radius + 6)
            || (this.mode === 'deathmatch' && this.players.some((p) => p !== s.owner && !p.dying && Math.hypot(p.x - s.x, p.y - s.y) < p.radius + 6));
        } else if (!hit && s.kind === 'fireball') {
          hit = this.players.some((p) => !p.dying && Math.hypot(p.x - s.x, p.y - s.y) < p.radius + 6);
        }
        if (hit) {
          this.shots.splice(i, 1);
          if (s.kind === 'fireball') {
            this.effects.push({ kind: 'explosion', x: s.x, y: s.y, radius: s.blastRadius, life: 16, maxLife: 16 });
            this._drawScorchDecal(s.x, s.y, 24);
            for (const p of this.players) {
              if (!p.dying && Math.hypot(p.x - s.x, p.y - s.y) < s.blastRadius) {
                this._damagePlayer(p, s.damage, 0, 0);
              }
            }
          } else {
            this._explode(s.x, s.y, s.blastRadius, s.damage, s.owner, s.cluster);
          }
        }
      }
    }
  }

  _updateMines() {
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      if (!m.armed) {
        m.armTimer--;
        if (m.armTimer <= 0) m.armed = true;
        continue;
      }
      let trigger = this.enemies.some((e) => !e.dying && Math.hypot(e.x - m.x, e.y - m.y) < 26);
      if (!trigger && this.mode === 'deathmatch') {
        trigger = this.players.some((p) => p !== m.owner && !p.dying && Math.hypot(p.x - m.x, p.y - m.y) < 26);
      }
      if (trigger) {
        this.mines.splice(i, 1);
        this.app.playSfx('object_mine_detonate', 'minedetonate', 0.85);
        this._explode(m.x, m.y, m.blastRadius, m.damage, m.owner, m.cluster);
      }
    }
  }

  _updatePickups() {
    for (const pk of this.pickups) {
      if (!pk.active) {
        pk.respawn--;
        if (pk.respawn <= 0) pk.active = true;
        continue;
      }
      for (const p of this.players) {
        if (p.dying) continue;
        if (Math.hypot(p.x - pk.x, p.y - pk.y) < 22) {
          pk.active = false;
          pk.respawn = this.mode === 'deathmatch' ? 240 : 420;
          this.app.playSfx('object_pickup', 'pickupweapon', 0.8);
          if (this.mode === 'deathmatch') {
            // Unlock random locked weapon or refill all unlocked!
            const locked = p.weapons.filter((w) => !w.unlocked);
            if (locked.length) {
              const pick = locked[Math.floor(Math.random() * locked.length)];
              pick.unlocked = true;
              pick.ammo = pick.def.baseAmmo;
              const idx = p.weapons.indexOf(pick);
              this._selectWeapon(p, idx);
              this._addFloater(p.x, p.y - 34, `+${pick.def.name.toUpperCase()}!`, '#7bf19a', 12);
            } else {
              for (const w of p.weapons) if (w.unlocked && Number.isFinite(w.def.baseAmmo)) w.ammo = w.def.baseAmmo;
              this._addFloater(p.x, p.y - 34, 'FULL AMMO!', '#7bf19a', 12);
            }
          } else {
            for (const w of p.weapons) {
              if (w.unlocked && Number.isFinite(w.def.baseAmmo)) {
                const maxA = computeWeaponStats(w.def, this.unlockedUpgrades).maxAmmo;
                w.ammo = Math.min(maxA, Math.max(w.ammo, Math.ceil(maxA * 0.75)) + Math.ceil(maxA * 0.25));
              }
            }
            p.hp = Math.min(p.maxHp, p.hp + 25);
            this._addFloater(p.x, p.y - 34, 'AMMO + HP!', '#7bf19a', 12);
          }
          break;
        }
      }
    }
  }

  _updateEffectsAndCamera() {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.life--;
      if (fx.vx) fx.x += fx.vx;
      if (fx.vy) fx.y += fx.vy;
      if (fx.life <= 0) this.effects.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const fl = this.floaters[i];
      fl.y -= 0.45;
      fl.life--;
      if (fl.life <= 0) this.floaters.splice(i, 1);
    }

    const tgt = this._computeCameraTarget();
    this.camX += (tgt.x - this.camX) * 0.14;
    this.camY += (tgt.y - this.camY) * 0.14;
    this.camZoom += (tgt.zoom - this.camZoom) * 0.1;
  }

  _computeCameraTarget() {
    const alive = this.players.filter((p) => !p.dying);
    const list = alive.length ? alive : this.players;
    let cx = 0;
    let cy = 0;
    for (const p of list) { cx += p.x; cy += p.y; }
    cx /= Math.max(1, list.length);
    cy /= Math.max(1, list.length);

    let zoom = 1.0;
    if (list.length === 2) {
      const spanX = Math.abs(list[0].x - list[1].x) + 220;
      const spanY = Math.abs(list[0].y - list[1].y) + 180;
      zoom = Math.max(0.55, Math.min(1.0, Math.min(640 / spanX, 480 / spanY)));
    }
    return { x: cx, y: cy, zoom };
  }

  render(ctx, cw, ch) {
    ctx.save();
    ctx.fillStyle = '#0e0c0b';
    ctx.fillRect(0, 0, cw, ch);

    // Camera transform with screen shake
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;

    ctx.save();
    ctx.translate(cw / 2 + sx, ch / 2 + sy);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    // 1. Original extracted SWF map background!
    if (this.bgImg) {
      ctx.drawImage(this.bgImg, this.bgOrigin[0], this.bgOrigin[1], this.bgSize[0], this.bgSize[1]);
    } else {
      ctx.fillStyle = '#d4c8b4';
      ctx.fillRect(this.bounds.x, this.bounds.y, this.bounds.w, this.bounds.h);
    }

    // 2. Persistent blood & scorch decals
    ctx.drawImage(this.decalCanvas, this.bgOrigin[0], this.bgOrigin[1], this.bgSize[0], this.bgSize[1]);

    // 3. Ground items (Mines & ChargePacks)
    for (const m of this.mines) drawMine(ctx, m, this.tick);
    for (const c of this.chargePacks) drawChargePack(ctx, c, this.tick);

    // 4. Depth-sorted Y-ordered 2.5D entities (Players, Zombies, Devils, Barrels, FakeWalls, Pickups)
    const renderList = [];
    for (const pk of this.pickups) if (pk.active) renderList.push({ y: pk.y, draw: () => drawPickupBox(ctx, pk, this.tick) });
    for (const fw of this.fakeWalls) renderList.push({ y: fw.y, draw: () => drawFakeWall(ctx, fw) });
    for (const b of this.barrels) renderList.push({ y: b.y, draw: () => drawBarrel(ctx, b) });
    for (const e of this.enemies) renderList.push({ y: e.y, draw: () => drawBoxheadCharacter(ctx, e) });
    for (const p of this.players) renderList.push({ y: p.y, draw: () => this._drawPlayerWithOverhead(ctx, p) });
    renderList.sort((a, b) => a.y - b.y);
    for (const item of renderList) item.draw();

    // 5. Projectiles (Rockets, Grenades, Fireballs)
    for (const s of this.shots) {
      if (s.kind === 'grenade') {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, 4, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3e5c2c';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(s.x, s.y - s.z - 3, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (s.kind === 'rocket') {
        ctx.save();
        ctx.translate(s.x, s.y - 10);
        ctx.rotate(s.angle);
        ctx.fillStyle = '#ddd';
        ctx.fillRect(-6, -2.5, 11, 5);
        ctx.fillStyle = '#d93829';
        ctx.fillRect(3, -2.5, 4, 5);
        ctx.restore();
      } else if (s.kind === 'fireball') {
        ctx.fillStyle = '#ff6a14';
        ctx.beginPath();
        ctx.arc(s.x, s.y - 10, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff080';
        ctx.beginPath();
        ctx.arc(s.x, s.y - 10, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Combat FX (Tracers, Railgun beams, Explosions, Blood bursts, Smoke)
    for (const fx of this.effects) {
      const t = fx.life / fx.maxLife;
      if (fx.kind === 'tracer') {
        ctx.strokeStyle = `rgba(255, 244, 168, ${t})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(fx.x1, fx.y1);
        ctx.lineTo(fx.x2, fx.y2);
        ctx.stroke();
      } else if (fx.kind === 'rail') {
        ctx.strokeStyle = `rgba(80, 210, 255, ${t * 0.7})`;
        ctx.lineWidth = 7 * t;
        ctx.beginPath();
        ctx.moveTo(fx.x1, fx.y1);
        ctx.lineTo(fx.x2, fx.y2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255, 255, 255, ${t})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(fx.x1, fx.y1);
        ctx.lineTo(fx.x2, fx.y2);
        ctx.stroke();
      } else if (fx.kind === 'explosion') {
        const prog = 1 - t;
        const r = fx.radius * (0.3 + prog * 0.85);
        const grad = ctx.createRadialGradient(fx.x, fx.y - 8, 2, fx.x, fx.y - 8, r);
        grad.addColorStop(0, `rgba(255, 255, 210, ${t})`);
        grad.addColorStop(0.45, `rgba(255, 130, 20, ${t * 0.92})`);
        grad.addColorStop(0.8, `rgba(180, 30, 10, ${t * 0.55})`);
        grad.addColorStop(1, 'rgba(40, 20, 15, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y - 8, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'smoke') {
        ctx.fillStyle = fx.color;
        ctx.globalAlpha = t * 0.7;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.radius * (1.4 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (fx.kind === 'blood') {
        ctx.fillStyle = `rgba(200, 15, 15, ${t})`;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'spark') {
        ctx.fillStyle = fx.color;
        ctx.globalAlpha = t;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    // 7. Floating score & pickup numbers
    for (const fl of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, fl.life / 18);
      ctx.font = `900 ${fl.size}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.strokeText(fl.text, fl.x, fl.y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, fl.y);
      ctx.restore();
    }

    ctx.restore(); // end camera transform

    // 8. Top-center authentic Score + Multiplier Gauge HUD
    drawClassicScoreHud(ctx, cw, {
      score: this.score,
      multiplier: this.multiplier,
      multTimer: this.multTimer,
      multMaxTimer: this.multMaxTimer,
      digits: this.ver === '5' ? 12 : 11,
      mode: this.mode,
      p1Frags: this.p1Frags,
      p2Frags: this.p2Frags,
      dmTarget: this.app.options.dmGames,
    });

    // 9. Wave / Level Banner
    if (this.bannerTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bannerTimer / 20);
      ctx.font = '900 18px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#000';
      ctx.strokeText(this.bannerText, cw / 2, 66);
      ctx.fillStyle = '#f4c828';
      ctx.fillText(this.bannerText, cw / 2, 66);
      ctx.restore();
    }

    // 10. Bottom-center toast (`Pistol selected!` / `New Weapon: UZI (Key 2)`)
    if (this.toastTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.toastTimer / 20);
      ctx.font = '900 14px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#000';
      ctx.strokeText(this.toastText, cw / 2, ch - 18);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(this.toastText, cw / 2, ch - 18);
      ctx.restore();
    }

    ctx.restore();
  }

  _drawPlayerWithOverhead(ctx, p) {
    drawBoxheadCharacter(ctx, p);
    if (p.dying) return;

    const slot = p.weapons[p.weaponIdx];
    const ammoStr = Number.isFinite(slot.ammo) ? String(slot.ammo) : '∞';

    ctx.save();
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#000';

    // Authentic version-specific overhead HUD!
    if (this.ver === '5') {
      // Boxhead: The Rooms — ONLY ammo above head, NO health bar!
      ctx.font = '900 11px "JetBrains Mono", monospace';
      ctx.strokeText(ammoStr, p.x, p.y - 36);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(ammoStr, p.x, p.y - 36);
    } else if (this.ver === '4') {
      // Boxhead: More Rooms — ammo + green/grey health bar
      ctx.font = '900 11px "JetBrains Mono", monospace';
      ctx.strokeText(ammoStr, p.x, p.y - 43);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(ammoStr, p.x, p.y - 43);
      this._drawHpBar(ctx, p.x, p.y - 37, p.hp / p.maxHp);
    } else {
      // Boxhead: 2Play Rooms — weapon name + ammo + green/grey health bar
      const label = slot.id === 'chargepack' && p.chargeDetonateNext ? 'DETONATE!' : `${slot.def.shortName} ${ammoStr}`;
      ctx.font = '700 10px "Chakra Petch", sans-serif';
      ctx.strokeText(label, p.x, p.y - 43);
      ctx.fillStyle = p.id === 1 ? '#ffffff' : '#ffe375';
      ctx.fillText(label, p.x, p.y - 43);
      this._drawHpBar(ctx, p.x, p.y - 37, p.hp / p.maxHp);
    }
    ctx.restore();
  }

  _drawHpBar(ctx, x, y, ratio) {
    const w = 26;
    const h = 4;
    ctx.fillStyle = '#383838';
    ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = ratio > 0.35 ? '#4ce05c' : '#ee3828';
    ctx.fillRect(x - w / 2, y, Math.max(0, w * ratio), h);
  }
}

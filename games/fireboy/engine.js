/**
 * Fireboy & Watergirl 1-4 Unified Native HTML5 Engine
 * Powers:
 *   - 1: Forest Temple  (32 levels, Oslo Albet grid + slopes + levers/buttons/balls/pulleys)
 *   - 2: Light Temple   (41 levels, light beams, rotatable/sliding mirrors, light pushers, dark levels)
 *   - 3: 7k7k 中文版     (31/29 stage levels, 800x600, slippery ice, dark light switches, conveyors, wind)
 *   - 4: Crystal Temple (41 levels, PortalPair white/black teleportation portals + mirrors + ice)
 */
import { SoundManager } from '../../js/core/audio.js';
import { InputManager } from '../../js/core/input.js';
import { Storage } from '../../js/core/storage.js';
import { resolveRect, resolveSlopeTile, traceLightBeams } from './physics.js';
import { renderFireboyWorld } from './renderer.js';
import { FireboyMenuController } from './menus.js';

const TICK_HZ = 60;
const GRAVITY = 0.42;

export async function launchFireboy({ version, canvas, overlay }) {
  const app = new FireboyApp(version, canvas, overlay);
  await app.init();
  return app;
}

class FireboyApp {
  constructor(version, canvas, overlay) {
    this.version = String(version);
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.overlay = overlay;
    this.input = new InputManager(canvas);
    this.sound = new SoundManager('assets/audio');
    this.data = null;
    this.progress = null;
    this.menu = null;
    this.world = null;
    this.state = 'loading';
    this.currentLevelIdx = 0;

    // Offscreen darkness mask canvas for night/dark levels
    this.darkCanvas = document.createElement('canvas');
    this.darkCanvas.width = canvas.width;
    this.darkCanvas.height = canvas.height;

    this._lastTime = 0;
    this._accum = 0;
  }

  async init() {
    this.overlay.innerHTML = `<div class="fb-screen" style="align-items:center;justify-content:center;background:#121318;color:#e8cf72;font-weight:700;letter-spacing:0.12em;">LOADING FIREBOY &amp; WATERGIRL ASSETS...</div>`;
    const [dataRes] = await Promise.all([
      fetch(`data/fb${this.version}_data.json`),
      this.sound.loadManifest('data/sounds.json'),
    ]);
    this.data = await dataRes.json();
    // Eagerly preload all raw audio buffers during initial page load!
    await this.sound.preload();

    this._loadProgress();
    this.menu = new FireboyMenuController(this);
    this.state = 'title';
    this.menu.showTitle();
    this._lastTime = performance.now();
    this._loop(this._lastTime);
  }

  _loadProgress() {
    const key = this.version === '4' ? 'fb_prog_4_v2' : `fb_prog_${this.version}`;
    const saved = Storage.get(key);
    if (saved && Array.isArray(saved.unlocked)) {
      this.progress = saved;
    } else {
      const initial = this.version === '4' ? [28, 31, 32, 33] : this.version === '2' ? [0, 1] : [0];
      this.progress = { unlocked: initial, ranks: {}, bestTimes: {} };
    }
  }

  _saveProgress() {
    const key = this.version === '4' ? 'fb_prog_4_v2' : `fb_prog_${this.version}`;
    Storage.set(key, this.progress);
  }

  unlockAllLevels() {
    this.progress.unlocked = this.data.levels.map((_, i) => i);
    this._saveProgress();
  }

  startLevel(idx) {
    this.sound.ensureContext();
    const safeIdx = Math.max(0, Math.min(this.data.levels.length - 1, idx));
    this.currentLevelIdx = safeIdx;
    const lvData = this.data.levels[safeIdx];
    this.world = new FireboyWorld(this, lvData);
    this.state = 'playing';
    this.menu.mountInGameHud(safeIdx, this.data.levels.length);
  }

  restartLevel() {
    this.startLevel(this.currentLevelIdx);
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.menu.showPause();
    } else if (this.state === 'paused') {
      this.state = 'playing';
      const el = this.overlay.querySelector('#fb-pause-modal');
      if (el) el.remove();
    }
  }

  returnToMap() {
    this.state = 'map';
    this.world = null;
    this.menu.showMap();
  }

  onGameOver(reason) {
    this.state = 'gameover';
    this.sound.play('over', 0.75);
    this.menu.showGameOver(reason);
  }

  onLevelClear(stats) {
    this.state = 'win';
    this.sound.play('finish1', 0.8);
    const idx = this.currentLevelIdx;
    const prevRank = this.progress.ranks[idx];
    const order = { A: 3, B: 2, C: 1 };
    if (!prevRank || (order[stats.rank] || 0) > (order[prevRank] || 0)) {
      this.progress.ranks[idx] = stats.rank;
    }
    const prevT = this.progress.bestTimes[idx];
    if (!prevT || stats.timeSec < prevT) this.progress.bestTimes[idx] = stats.timeSec;

    // Unlock adjacent nodes in temple graph + sequential fallback
    for (const [a, b] of this.data.edges || []) {
      if (a === idx && !this.progress.unlocked.includes(b)) this.progress.unlocked.push(b);
      if (b === idx && !this.progress.unlocked.includes(a)) this.progress.unlocked.push(a);
    }
    if (idx + 1 < this.data.levels.length && !this.progress.unlocked.includes(idx + 1)) {
      this.progress.unlocked.push(idx + 1);
    }
    this._saveProgress();

    this.menu.showWin({
      ...stats,
      hasNext: idx + 1 < this.data.levels.length,
    });
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.1, (now - this._lastTime) / 1000);
    this._lastTime = now;

    if (this.state === 'playing' && this.world) {
      if (this.input.wasPressed('KeyR')) {
        this.restartLevel();
      } else if (this.input.wasPressed('KeyP') || this.input.wasPressed('Escape')) {
        this.togglePause();
      } else {
        const step = 1 / TICK_HZ;
        this._accum += dt;
        let maxSteps = 4;
        while (this._accum >= step && maxSteps-- > 0) {
          this.world.step(this.input);
          this._accum -= step;
        }
        renderFireboyWorld(this.ctx, this.canvas.width, this.canvas.height, this.world, this.darkCanvas);
        this.menu.updateHud(this.world.getHudStats());
      }
    } else if ((this.state === 'paused' || this.state === 'gameover' || this.state === 'win') && this.world) {
      if (this.state === 'paused' && (this.input.wasPressed('KeyP') || this.input.wasPressed('Escape'))) {
        this.togglePause();
      } else if (this.state === 'gameover' && this.input.wasPressed('KeyR')) {
        this.restartLevel();
      }
      renderFireboyWorld(this.ctx, this.canvas.width, this.canvas.height, this.world, this.darkCanvas);
    }

    this.input.endFrame();
  }
}

class FireboyWorld {
  constructor(app, lv) {
    this.app = app;
    this.data = app.data;
    this.lv = lv;
    this.theme = app.data.theme || 'forest';
    this.stageMode = !!app.data.stageMode;
    this.width = app.canvas.width;
    this.height = app.canvas.height;
    this.tileW = app.data.tileW || 16;
    this.tileH = app.data.tileH || 16;
    this.offsetX = app.data.offsetX || 8;
    this.offsetY = app.data.offsetY || 8;
    this.grid = lv.grid || [];
    this.rows = lv.rows || this.grid.length;
    this.cols = lv.cols || (this.grid[0]?.length || 39);

    this.isDark = !!lv.isDark;
    this.lightsOn = !this.isDark;
    this.tick = 0;
    this.elapsedSec = 0;
    this.parTime = lv.parTime || 60;

    this.solids = [];
    this.iceBlocks = [];
    this.conveyors = [];
    this.pools = [];
    this.diamonds = [];
    this.buttons = [];
    this.levers = [];
    this.lightSwitches = [];
    this.platforms = [];
    this.crates = [];
    this.balls = [];
    this.winds = [];
    this.bridges = [];
    this.pulleys = [];
    this.portals = [];
    this.emitters = [];
    this.mirrors = [];
    this.mirrorSliders = [];
    this.lightPushers = [];
    this.beamSegments = [];
    this.solidSegments = [];
    this.particles = [];

    this.fireDoor = { x: 100, y: 100 };
    this.waterDoor = { x: 140, y: 100 };
    this.fireBoyAtDoor = false;
    this.waterGirlAtDoor = false;
    this.winHoldTicks = 0;

    this._buildLevel();
  }

  _gx(col) { return this.offsetX + col * this.tileW + this.tileW / 2; }
  _gy(row) { return this.offsetY + row * this.tileH + this.tileH / 2; }

  _buildLevel() {
    if (this.stageMode) {
      // Fireboy 3 (7k7k 中文版) 800x600 direct stage coordinates
      this.solids = (this.lv.solids || []).map((r) => [...r]);
      // Ensure invisible safety boundary walls
      this.solids.push([-20, 0, 20, this.height], [this.width, 0, 20, this.height], [0, -20, this.width, 20], [0, this.height, this.width, 20]);
      this.iceBlocks = (this.lv.iceBlocks || []).map((r) => [...r]);
      this.conveyors = (this.lv.conveyors || []).map((c) => ({ rect: [...c.rect], speed: c.speed }));
      this.pools = (this.lv.pools || []).map((p) => ({ kind: p.kind, x: p.rect[0], y: p.rect[1], w: p.rect[2], h: p.rect[3] }));
      this.diamonds = (this.lv.diamonds || []).map((d) => ({ ...d, collected: false }));
      this.buttons = (this.lv.buttons || []).map((b) => ({ ...b, pressed: false }));
      this.levers = (this.lv.levers || []).map((l) => ({ ...l, on: l.onAtStart, cooldown: 0 }));
      this.lightSwitches = (this.lv.lightSwitches || []).map((ls) => ({ ...ls, cooldown: 0 }));
      this.platforms = (this.lv.platforms || []).map((p) => ({
        id: p.id, color: p.color, x: p.rect[0], y: p.rect[1], w: p.rect[2], h: p.rect[3],
        baseX: p.rect[0], baseY: p.rect[1], dx: p.dx || 0, dy: p.dy || -60,
        t: 0, carryDx: 0, carryDy: 0, alwaysOn: !!p.alwaysOn,
      }));
      this.crates = (this.lv.crates || []).map((c) => ({ x: c.rect[0] + c.rect[2] / 2, y: c.rect[1] + c.rect[3] / 2, w: c.rect[2], h: c.rect[3], vx: 0, vy: 0, onGround: false, portalCd: 0 }));
      this.balls = (this.lv.balls || []).map((b) => ({ x: b.x, y: b.y, w: b.r * 2, h: b.r * 2, vx: 0, vy: 0, onGround: false, portalCd: 0 }));
      this.winds = (this.lv.winds || []).map((wd) => ({ x: wd.rect[0], y: wd.rect[1] - 120, w: wd.rect[2], h: 120 + wd.rect[3], dir: 1, color: 0, kind: 'normal', active: true }));
      this.bridges = (this.lv.bridges || []).map((br) => ({ x: br.rect[0], y: br.rect[1], w: br.rect[2], h: br.rect[3] }));

      this.fireboy = this._makeHero(this.lv.fireStart[0], this.lv.fireStart[1], 'fire');
      this.watergirl = this._makeHero(this.lv.waterStart[0], this.lv.waterStart[1], 'water');
      this.fireDoor = { x: this.lv.fireDoor[0], y: this.lv.fireDoor[1] };
      this.waterDoor = { x: this.lv.waterDoor[0], y: this.lv.waterDoor[1] };
      return;
    }

    // Oslo Albet tile grid (FB1, FB2, FB4)
    const tw = this.tileW;
    const th = this.tileH;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const v = this.grid[r]?.[c];
        const x = this.offsetX + c * tw;
        const y = this.offsetY + r * th;
        if (v === 5 || v === 51 || v === 52 || v === 53) {
          this.pools.push({ kind: 'water', x, y: y + th * 0.42, w: tw, h: th * 0.58 });
        } else if (v === 6 || v === 61 || v === 62) {
          this.pools.push({ kind: 'fire', x, y: y + th * 0.42, w: tw, h: th * 0.58 });
        } else if (v === 7 || v === 71 || v === 72) {
          this.pools.push({ kind: 'black', x, y: y + th * 0.42, w: tw, h: th * 0.58 });
        } else if (v === 'rd' || v === 'bd' || v === 'gr') {
          this.diamonds.push({ kind: v, x: x + tw / 2, y: y + th / 2, collected: false });
        }
        if (v === 1 || v === 'i' || v === 'i1' || v === 'i2') {
          // Build light-blocking edges only on exposed faces for fast raycasting
          if (this.grid[r - 1]?.[c] !== 1) this.solidSegments.push([x, y, x + tw, y]);
          if (this.grid[r + 1]?.[c] !== 1) this.solidSegments.push([x, y + th, x + tw, y + th]);
          if (this.grid[r]?.[c - 1] !== 1) this.solidSegments.push([x, y, x, y + th]);
          if (this.grid[r]?.[c + 1] !== 1) this.solidSegments.push([x + tw, y, x + tw, y + th]);
        }
      }
    }

    // Parse objects
    for (const o of this.lv.objects || []) {
      const px = this._gx(o.pos?.[0] ?? 0);
      const py = this._gy(o.pos?.[1] ?? 0);
      const mechId = o.mechId !== undefined ? o.mechId : undefined;
      const mechIds = Array.isArray(o.mechIds) && o.mechIds.length ? o.mechIds : (mechId !== undefined && mechId !== -1 ? [mechId] : null);
      if (o.type === 'SlidePlatform') {
        const w = (o.w || 3) * tw;
        const h = Math.max(8, (o.h || 0.8) * th);
        const dist = o.dist ?? -3;
        const dx = (o.dir?.[0] ?? 0) * dist * tw;
        const dy = (o.dir?.[1] ?? 1) * dist * th;
        this.platforms.push({
          id: o.color, color: o.color, kind: o.kind || 'pusher',
          mechId, mechIds,
          alwaysOn: mechId === -1,
          x: px - w / 2, y: py - h / 2, w, h,
          baseX: px - w / 2, baseY: py - h / 2, dx, dy, t: 0, carryDx: 0, carryDy: 0,
        });
      } else if (o.type === 'Pusher') {
        this.buttons.push({
          x: px, y: py, color: o.color, target: o.color, mechId,
          pressed: false, timed: !!o.timed, delayTicks: (o.delay || 0) * 60, holdTimer: 0,
        });
      } else if (o.type === 'Lever') {
        this.levers.push({
          x: px, y: py, color: o.color, target: o.color, mechId,
          on: o.beginOn === o.onIs, cooldown: 0,
        });
      } else if (o.type === 'MovingBox' || o.type === 'MovingBox2') {
        this.crates.push({ x: px, y: py, w: (o.w || 1.8) * tw * 0.82, h: (o.h || 1.8) * th * 0.82, vx: 0, vy: 0, onGround: false, portalCd: 0 });
      } else if (o.type === 'Ball') {
        this.balls.push({ x: px, y: py, w: tw * 1.3, h: th * 1.3, vx: 0, vy: 0, onGround: false, portalCd: 0 });
      } else if (o.type === 'Wind') {
        const x1 = this._gx(o.lower[0]) - tw / 2;
        const y1 = this._gy(o.lower[1]) - th / 2;
        const x2 = this._gx(o.upper[0]) + tw / 2;
        const y2 = this._gy(o.upper[1]) + th / 2;
        const switched = o.kind === 'lever' || (mechId !== undefined && mechId !== -1 && o.kind !== 'normal');
        this.winds.push({
          x: Math.min(x1, x2), y: Math.min(y1, y2),
          w: Math.max(18, Math.abs(x2 - x1)), h: Math.max(24, Math.abs(y2 - y1)),
          dir: o.dir || 1, color: o.color || 0, kind: o.kind || '',
          mechId, mechIds, switched, active: !switched,
        });
      } else if (o.type === 'Pulley') {
        const p1x = this._gx(o.pos1[0]), p1y = this._gy(o.pos1[1]);
        const p2x = this._gx(o.pos2[0]), p2y = this._gy(o.pos2[1]);
        this.pulleys.push({
          a1x: this._gx(o.anchor1[0]), a1y: this._gy(o.anchor1[1]),
          a2x: this._gx(o.anchor2[0]), a2y: this._gy(o.anchor2[1]),
          p1x, p1y, p2x, p2y, baseY1: p1y, baseY2: p2y,
          w1: (o.size1?.[0] || 2.8) * tw, h1: Math.max(7, (o.size1?.[1] || 0.5) * th),
          w2: (o.size2?.[0] || 2.8) * tw, h2: Math.max(7, (o.size2?.[1] || 0.5) * th),
          offset: 0,
        });
      } else if (o.type === 'HangingPlatform' || o.type === 'Roman') {
        const w = (o.w || 3) * tw;
        const h = Math.max(8, (o.h || 0.6) * th);
        this.bridges.push({ x: px - w / 2, y: py - h / 2, w, h });
      } else if (o.type === 'PortalPair') {
        const alwaysOpen = mechId === undefined || mechId === -1;
        this.portals.push({
          p1x: this._gx(o.pos1[0]), p1y: this._gy(o.pos1[1]),
          p2x: this._gx(o.pos2[0]), p2y: this._gy(o.pos2[1]),
          color: o.color || 1, mechId, mechIds, alwaysOpen, active: alwaysOpen,
        });
      } else if (o.type === 'Emitter') {
        const alwaysOn = mechId === undefined || mechId === -1;
        this.emitters.push({
          px, py, rot: o.rot || 0, color: o.color || 16777113,
          mechId, mechIds, alwaysOn, active: alwaysOn, disabled: false,
        });
      } else if (o.type === 'MirrorSlider') {
        this.mirrorSliders.push({
          px, py, knobX: px, length: Math.max(40, (o.length || 6) * tw),
          shift: o.shift || 0, color: o.color || 1, mechId,
        });
      } else if (o.type === 'MovingMirror') {
        const w = (o.w || 1.9) * tw * 0.85;
        const h = (o.h || 1.9) * th * 0.85;
        this.mirrors.push({
          type: 'MovingMirror', x: px, y: py, px, py, w, h, vx: 0, vy: 0,
          onGround: false, movable: o.movable !== false, portalCd: 0,
          rot: o.rot ?? 45, baseRot: o.rot ?? 45, color: o.color || 5, halfLen: 16, rotCooldown: 0,
        });
      } else if (o.type === 'RotMirror' || o.type === 'InfiniteMirror') {
        this.mirrors.push({
          type: o.type, px, py, baseRot: o.rot ?? 45, rot: o.rot ?? 45, t: 0,
          color: o.color || 5, mechId, mechIds,
          halfLen: o.type === 'InfiniteMirror' ? 24 : 18, rotCooldown: 0,
        });
      } else if (o.type === 'LightPusher') {
        this.lightPushers.push({ px, py, rot: o.rot || 0, color: o.color || 16777113, mechId, lit: false });
      }
    }

    this.fireboy = this._makeHero(this._gx(this.lv.fireStart[0]), this._gy(this.lv.fireStart[1]) - 6, 'fire');
    this.watergirl = this._makeHero(this._gx(this.lv.waterStart[0]), this._gy(this.lv.waterStart[1]) - 6, 'water');
    this.fireDoor = { x: this._gx(this.lv.finishBoy[0]), y: this._gy(this.lv.finishBoy[1]) - 4 };
    this.waterDoor = { x: this._gx(this.lv.finishGirl[0]), y: this._gy(this.lv.finishGirl[1]) - 4 };
  }

  _makeHero(x, y, kind) {
    return { kind, x, y, w: 14, h: 24, vx: 0, vy: 0, onGround: false, onIce: false, facing: 1, alive: true, portalCd: 0 };
  }

  _spawnBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 2.4;
      this.particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 0.8, r: 2 + Math.random() * 2.5, color, life: 24, maxLife: 24 });
    }
  }

  _isMechActive(obj, activeMechs, activeColors, activeTargets) {
    if (obj.alwaysOn || obj.alwaysOpen) return true;
    if (obj.mechIds && obj.mechIds.length) {
      return obj.mechIds.some((id) => activeMechs.has(String(id)));
    }
    if (obj.mechId !== undefined && obj.mechId !== null && obj.mechId !== -1) {
      return activeMechs.has(String(obj.mechId));
    }
    return activeColors.has(obj.color) || (obj.id !== undefined && activeTargets.has(obj.id));
  }

  step(inp) {
    this.tick++;
    this.elapsedSec += 1 / TICK_HZ;

    // 1. Update hero input controls
    this._driveHero(this.fireboy, inp.isDown('ArrowLeft'), inp.isDown('ArrowRight'), inp.isDown('ArrowUp'), inp.isDown('ArrowDown'));
    this._driveHero(this.watergirl, inp.isDown('KeyA'), inp.isDown('KeyD'), inp.isDown('KeyW'), inp.isDown('KeyS'));

    const movableMirrors = this.mirrors.filter((m) => m.type === 'MovingMirror' && m.movable);

    // 2. Step physics for heroes, crates, balls, movable mirrors
    const actors = [this.fireboy, this.watergirl, ...this.crates, ...this.balls, ...movableMirrors];
    for (const ent of actors) {
      if (ent.alive === false) continue;
      if (ent.portalCd > 0) ent.portalCd--;

      // Apply directional wind force (level.as: 1=up, 2=right, 3=down, 4=left)
      for (const wd of this.winds) {
        if (!wd.active) continue;
        if (ent.x > wd.x && ent.x < wd.x + wd.w && ent.y > wd.y && ent.y < wd.y + wd.h) {
          if (wd.dir === 2) ent.vx = Math.min(4.8, ent.vx + 0.55);
          else if (wd.dir === 4) ent.vx = Math.max(-4.8, ent.vx - 0.55);
          else if (wd.dir === 3) ent.vy = Math.min(8.5, ent.vy + 0.5);
          else {
            ent.vy -= 0.72;
            if (ent.vy < -5.2) ent.vy = -5.2;
          }
        }
      }

      ent.vy = Math.min(11, ent.vy + GRAVITY);
      ent.x += ent.vx;
      ent.y += ent.vy;
      ent.onGround = false;
      ent.onIce = false;

      // Resolve world geometry
      if (this.stageMode) {
        for (const s of this.solids) resolveRect(ent, s[0], s[1], s[2], s[3]);
        for (const ib of this.iceBlocks) resolveRect(ent, ib[0], ib[1], ib[2], ib[3], { onIce: true });
        for (const cv of this.conveyors) resolveRect(ent, cv.rect[0], cv.rect[1], cv.rect[2], cv.rect[3], { conveyor: Math.sign(cv.speed) * 0.45 });
      } else {
        const c0 = Math.max(0, Math.floor((ent.x - ent.w - this.offsetX) / this.tileW));
        const c1 = Math.min(this.cols - 1, Math.floor((ent.x + ent.w - this.offsetX) / this.tileW));
        const r0 = Math.max(0, Math.floor((ent.y - ent.h - this.offsetY) / this.tileH));
        const r1 = Math.min(this.rows - 1, Math.floor((ent.y + ent.h - this.offsetY) / this.tileH));
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const v = this.grid[r]?.[c];
            const tx = this.offsetX + c * this.tileW;
            const ty = this.offsetY + r * this.tileH;
            if (v === 1 || v === 'i' || v === 'i1' || v === 'i2' || v === 'f') {
              resolveRect(ent, tx, ty, this.tileW, this.tileH, { onIce: v === 'i' || v === 'i1' || v === 'i2' });
            } else if (v === 5 || v === 51 || v === 52 || v === 53 || v === 6 || v === 61 || v === 62 || v === 7 || v === 71 || v === 72) {
              // Shallow pool half-tile solid floor (matches Box2D CreateGround)
              resolveRect(ent, tx, ty + this.tileH * 0.5, this.tileW, this.tileH * 0.5);
            } else if (v === -1 || v === -2 || v === -3 || v === -4) {
              resolveSlopeTile(ent, v, tx, ty, this.tileW, this.tileH);
            }
          }
        }
      }

      // Resolve bridges, pulleys, platforms
      for (const br of this.bridges) resolveRect(ent, br.x, br.y, br.w, br.h);
      for (const pl of this.pulleys) {
        if (resolveRect(ent, pl.p1x - pl.w1 / 2, pl.p1y - pl.h1 / 2, pl.w1, pl.h1)) pl.offset = Math.min(54, pl.offset + 0.55);
        if (resolveRect(ent, pl.p2x - pl.w2 / 2, pl.p2y - pl.h2 / 2, pl.w2, pl.h2)) pl.offset = Math.max(-54, pl.offset - 0.55);
      }
      for (const plat of this.platforms) {
        resolveRect(ent, plat.x, plat.y, plat.w, plat.h, { carryDx: plat.carryDx, carryDy: plat.carryDy });
      }

      // Clamp safety bounds
      ent.x = Math.max(12, Math.min(this.width - 12, ent.x));
      ent.y = Math.max(12, Math.min(this.height - 10, ent.y));

      // Crystal Portal teleportation (FB4 — only when open!)
      if (ent.portalCd <= 0) {
        for (const pt of this.portals) {
          if (!pt.active) continue;
          if (Math.hypot(ent.x - pt.p1x, ent.y - pt.p1y) < 16) {
            ent.x = pt.p2x; ent.y = pt.p2y; ent.portalCd = 28;
            this.app.sound.play('portalopen', 0.55, 120);
            this._spawnBurst(pt.p2x, pt.p2y, '#88f4ff', 10);
            break;
          }
          if (Math.hypot(ent.x - pt.p2x, ent.y - pt.p2y) < 16) {
            ent.x = pt.p1x; ent.y = pt.p1y; ent.portalCd = 28;
            this.app.sound.play('portalopen', 0.55, 120);
            this._spawnBurst(pt.p1x, pt.p1y, '#88f4ff', 10);
            break;
          }
        }
      }
    }

    // Crate/Ball/MovingMirror pushing by heroes + damping
    for (const obj of [...this.crates, ...this.balls, ...movableMirrors]) {
      obj.vx *= obj.onGround ? 0.85 : 0.96;
      for (const h of [this.fireboy, this.watergirl]) {
        if (!h.alive) continue;
        const dx = obj.x - h.x;
        const dy = obj.y - h.y;
        if (Math.abs(dy) < (obj.h + h.h) / 2 - 2 && Math.abs(dx) < (obj.w + h.w) / 2) {
          const push = Math.sign(dx || h.facing) * 0.65;
          obj.vx += push;
          h.x -= push * 0.5;
        }
      }
      if (obj.type === 'MovingMirror') {
        obj.px = obj.x;
        obj.py = obj.y;
      }
    }

    // MirrorSlider interaction: hero walking across slider track slides knob and rotates matching InfiniteMirror
    const sliderAngles = new Map();
    for (const ms of this.mirrorSliders) {
      const half = ms.length / 2;
      for (const h of [this.fireboy, this.watergirl]) {
        if (!h.alive) continue;
        if (Math.abs(h.x - ms.px) <= half + 10 && Math.abs(h.y - ms.py) < 28 && Math.abs(h.vx) > 0.25) {
          const target = Math.max(ms.px - half, Math.min(ms.px + half, h.x));
          ms.knobX += (target - ms.knobX) * 0.35;
        }
      }
      const norm = (ms.knobX - ms.px) / Math.max(1, ms.length);
      const ang = norm * 90 + (ms.shift || 0);
      if (ms.mechId !== undefined) sliderAngles.set(String(ms.mechId), ang);
      else sliderAngles.set(`c_${ms.color}`, ang);
    }

    for (const m of this.mirrors) {
      if (m.type === 'InfiniteMirror') {
        const key = m.mechIds?.[0] !== undefined ? String(m.mechIds[0]) : `c_${m.color}`;
        if (sliderAngles.has(key)) m.rot = sliderAngles.get(key);
      }
    }

    // Pulley smoothing
    for (const pl of this.pulleys) {
      pl.p1y = pl.baseY1 + pl.offset;
      pl.p2y = pl.baseY2 - pl.offset;
    }

    // 3. Light beam raycasting (FB2 & FB4) with crate/platform blockers
    if (this.emitters.length) {
      const extraBlockers = [];
      for (const cr of this.crates) {
        const x0 = cr.x - cr.w / 2, y0 = cr.y - cr.h / 2, x1 = cr.x + cr.w / 2, y1 = cr.y + cr.h / 2;
        extraBlockers.push([x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]);
      }
      for (const pl of this.platforms) {
        const x0 = pl.x, y0 = pl.y, x1 = pl.x + pl.w, y1 = pl.y + pl.h;
        extraBlockers.push([x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]);
      }
      const res = traceLightBeams(this.emitters, this.mirrors, this.lightPushers, this.portals, this.solidSegments, 10, extraBlockers);
      this.beamSegments = res.segments;
      for (const lp of this.lightPushers) lp.lit = res.litPushers.has(lp);
    }

    // 4. Buttons, Levers, Light Switches & Mechanism Actuation
    const activeColors = new Set();
    const activeTargets = new Set();
    const activeMechs = new Set();

    for (const b of this.buttons) {
      const hit = [this.fireboy, this.watergirl, ...this.crates, ...this.balls, ...movableMirrors]
        .some((a) => a.alive !== false && Math.abs(a.x - b.x) < 16 && Math.abs(a.y + a.h / 2 - b.y) < 16);
      if (hit) {
        if (!b.pressed) this.app.sound.play('pusher', 0.55, 100);
        b.pressed = true;
        b.holdTimer = b.delayTicks || 0;
      } else if (b.holdTimer > 0) {
        b.holdTimer--;
      } else {
        b.pressed = false;
      }
      if (b.pressed) {
        activeColors.add(b.color);
        if (b.target) activeTargets.add(b.target);
        if (b.mechId !== undefined && b.mechId !== -1) activeMechs.add(String(b.mechId));
      }
    }

    for (const lv of this.levers) {
      if (lv.cooldown > 0) lv.cooldown--;
      const near = [this.fireboy, this.watergirl].some((h) => h.alive && Math.hypot(h.x - lv.x, h.y - lv.y) < 22);
      if (near && lv.cooldown <= 0 && (inp.wasPressed('ArrowDown') || inp.wasPressed('KeyS') || Math.abs(this.fireboy.vx) > 1.2 || Math.abs(this.watergirl.vx) > 1.2)) {
        lv.on = !lv.on;
        lv.cooldown = 36;
        this.app.sound.play('lever', 0.65, 120);
      }
      if (lv.on) {
        activeColors.add(lv.color);
        if (lv.target) activeTargets.add(lv.target);
        if (lv.mechId !== undefined && lv.mechId !== -1) activeMechs.add(String(lv.mechId));
      }
    }

    for (const lp of this.lightPushers) {
      if (lp.lit) {
        activeColors.add(lp.color);
        if (lp.mechId !== undefined && lp.mechId !== -1) activeMechs.add(String(lp.mechId));
      }
    }

    for (const ls of this.lightSwitches) {
      if (ls.cooldown > 0) ls.cooldown--;
      const near = [this.fireboy, this.watergirl].some((h) => h.alive && Math.hypot(h.x - ls.x, h.y - ls.y) < 24);
      if (near && ls.cooldown <= 0) {
        this.lightsOn = !this.lightsOn;
        ls.cooldown = 40;
        this.app.sound.play('lever', 0.65);
      }
    }

    for (const plat of this.platforms) {
      const on = this._isMechActive(plat, activeMechs, activeColors, activeTargets);
      const targetT = on ? 1 : 0;
      const oldX = plat.x;
      const oldY = plat.y;
      const stepT = 0.025;
      if (plat.t < targetT) plat.t = Math.min(targetT, plat.t + stepT);
      else if (plat.t > targetT) plat.t = Math.max(targetT, plat.t - stepT);
      plat.x = plat.baseX + plat.dx * plat.t;
      plat.y = plat.baseY + plat.dy * plat.t;
      plat.carryDx = plat.x - oldX;
      plat.carryDy = plat.y - oldY;
    }

    for (const pt of this.portals) {
      pt.active = this._isMechActive(pt, activeMechs, activeColors, activeTargets);
    }

    for (const em of this.emitters) {
      em.active = this._isMechActive(em, activeMechs, activeColors, activeTargets);
    }

    for (const wd of this.winds) {
      if (wd.switched) {
        wd.active = this._isMechActive(wd, activeMechs, activeColors, activeTargets);
      }
    }

    for (const m of this.mirrors) {
      if (m.type === 'RotMirror') {
        const on = this._isMechActive(m, activeMechs, activeColors, activeTargets);
        const targetT = on ? 1 : 0;
        if (m.t < targetT) m.t = Math.min(targetT, m.t + 0.04);
        else if (m.t > targetT) m.t = Math.max(targetT, m.t - 0.04);
        m.rot = m.baseRot + m.t * 90;
      }
    }

    // 5. Hazard Pool Death Checks
    for (const h of [this.fireboy, this.watergirl]) {
      if (!h.alive) continue;
      for (const p of this.pools) {
        const hit = h.x > p.x - 2 && h.x < p.x + p.w + 2 && h.y + h.h / 2 > p.y + 2 && h.y - h.h / 2 < p.y + p.h;
        if (!hit) continue;
        const fatal = (p.kind === 'black') || (h.kind === 'fire' && p.kind === 'water') || (h.kind === 'water' && p.kind === 'fire');
        if (fatal) {
          h.alive = false;
          this._spawnBurst(h.x, h.y, '#e0e0e0', 16);
          const msg = p.kind === 'black' ? `${h.kind === 'fire' ? '火娃' : '冰娃'}掉进了剧毒沼泽！` : (h.kind === 'fire' ? '火娃掉进了水池！' : '冰娃掉进了岩浆池！');
          this.app.onGameOver(msg);
          return;
        }
      }
    }

    // 6. Diamond collection
    for (const d of this.diamonds) {
      if (d.collected) continue;
      if ((d.kind === 'rd' || d.kind === 'gr') && Math.hypot(this.fireboy.x - d.x, this.fireboy.y - d.y) < 18) {
        d.collected = true;
        this.app.sound.play('diamond', 0.65, 50);
        this._spawnBurst(d.x, d.y, d.kind === 'rd' ? '#ff6233' : '#58e878', 8);
      } else if ((d.kind === 'bd' || d.kind === 'gr') && Math.hypot(this.watergirl.x - d.x, this.watergirl.y - d.y) < 18) {
        d.collected = true;
        this.app.sound.play('diamond', 0.65, 50);
        this._spawnBurst(d.x, d.y, d.kind === 'bd' ? '#4cc2ff' : '#58e878', 8);
      }
    }

    // 7. Exit Doors check (both must stand inside their matching door!)
    this.fireBoyAtDoor = this.fireboy.alive && Math.hypot(this.fireboy.x - this.fireDoor.x, this.fireboy.y - this.fireDoor.y) < 22;
    this.waterGirlAtDoor = this.watergirl.alive && Math.hypot(this.watergirl.x - this.waterDoor.x, this.watergirl.y - this.waterDoor.y) < 22;
    if (this.fireBoyAtDoor && this.waterGirlAtDoor) {
      this.winHoldTicks++;
      if (this.winHoldTicks >= 24) {
        const stats = this.getHudStats();
        const allGems = stats.rd === stats.rdTotal && stats.bd === stats.bdTotal && stats.gr === stats.grTotal;
        const fast = this.elapsedSec <= this.parTime;
        const rank = allGems && fast ? 'A' : (allGems || fast ? 'B' : 'C');
        this.app.onLevelClear({ ...stats, rank, parTime: this.parTime });
        return;
      }
    } else {
      this.winHoldTicks = 0;
    }

    // 8. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx; pt.y += pt.vy; pt.life--;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }

  _driveHero(h, left, right, up, down) {
    if (!h.alive) return;
    const accel = h.onIce ? 0.22 : 0.68;
    const maxSpd = h.onIce ? 3.9 : 2.9;
    const drag = h.onIce ? 0.965 : 0.78;
    if (left) { h.vx = Math.max(-maxSpd, h.vx - accel); h.facing = -1; }
    else if (right) { h.vx = Math.min(maxSpd, h.vx + accel); h.facing = 1; }
    else { h.vx *= drag; }

    if (up && h.onGround) {
      h.vy = -7.6;
      h.onGround = false;
      this.app.sound.play(h.kind === 'fire' ? 'jump1' : 'jump2', 0.55, 80);
    }

    // Fine-tune nearby InfiniteMirror / MovingMirror when holding Down/S
    if (down) {
      for (const m of this.mirrors) {
        if (m.type === 'RotMirror') continue;
        if (m.rotCooldown > 0) m.rotCooldown--;
        if (Math.hypot(h.x - (m.x ?? m.px), h.y - (m.y ?? m.py)) < 32 && m.rotCooldown <= 0) {
          m.rot = ((m.rot || 0) + 22.5) % 360;
          m.rotCooldown = 14;
          this.app.sound.play('lever', 0.45, 90);
        }
      }
    }
  }

  getHudStats() {
    let rd = 0, rdTotal = 0, bd = 0, bdTotal = 0, gr = 0, grTotal = 0;
    for (const d of this.diamonds) {
      if (d.kind === 'rd') { rdTotal++; if (d.collected) rd++; }
      else if (d.kind === 'bd') { bdTotal++; if (d.collected) bd++; }
      else if (d.kind === 'gr') { grTotal++; if (d.collected) gr++; }
    }
    return { timeSec: this.elapsedSec, rd, rdTotal, bd, bdTotal, gr, grTotal };
  }
}

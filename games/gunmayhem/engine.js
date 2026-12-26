/**
 * Gun Mayhem 1 / 2 / Redux unified launcher & 35Hz game loop.
 * Eagerly preloads 100% of JSON, arena PNGs, and raw audio buffers
 * before displaying the authentic live Bot 1 vs Bot 2 Main Menu.
 */
import { SoundManager } from '../../js/core/audio.js';
import {
  DEFAULT_KEYS_GM1,
  DEFAULT_KEYS_GM2,
  DEFAULT_KEYS_GMR,
  GameWorld,
  PLAYER_COLORS,
  SHIRT_COLORS,
} from './entities.js';
import { createMenuUI } from './menus.js';
import { renderWorld } from './renderer.js';

const DATA_FILES = {
  '1': 'data/gm1_data.json',
  '2': 'data/gm2_data.json',
  'redux': 'data/gmr_data.json',
};

const DEMO_MAP_ID = {
  '1': 12,     // Safari Showdown
  '2': 5,      // Venice
  'redux': 9,  // 魔豆仙踪 (Beanstalk)
};

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = src;
  });
}

export async function launchGunMayhem({ version, canvas, overlay }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundManager('assets/audio');

  const app = {
    version,
    data: null,
    sound,
    mapImages: new Map(),
    keysDown: new Set(),
    keyBindings: [],
    progress: { cleared: [], challenges: {} },
    world: null,
    lastConfig: null,
    resultsShown: false,
    ui: null,
    _raf: 0,
    _lastTime: 0,
    _accum: 0,

    saveKeys() {
      try { localStorage.setItem(`gm_keys_${version}`, JSON.stringify(this.keyBindings)); } catch (_) {}
    },
    saveProgress() {
      try { localStorage.setItem(`gm_prog_${version}`, JSON.stringify(this.progress)); } catch (_) {}
    },

    startDemo() {
      this.resultsShown = false;
      const demoId = DEMO_MAP_ID[version] || this.data.maps[0].id;
      const demoMap = this.data.maps.find((m) => m.id === demoId) || this.data.maps[0];
      const maxStarter = version === 'redux' ? 5 : 6;
      this.world = new GameWorld(this.data, {
        mapId: demoMap.id,
        mode: 1,
        crates: true,
        powerups: false,
        isMenuDemo: true,
        slots: [
          { id: 1, name: 'Bot 1', isAI: true, aiLevel: 'moderate', color: PLAYER_COLORS[0], shirt: SHIRT_COLORS[0], hat: 2, gunId: 1 + Math.floor(Math.random() * maxStarter), perk: version === 'redux' ? 1 : 0 },
          { id: 2, name: 'Bot 2', isAI: true, aiLevel: 'moderate', color: PLAYER_COLORS[1], shirt: SHIRT_COLORS[1], hat: 4, gunId: 1 + Math.floor(Math.random() * maxStarter), perk: version === 'redux' ? 1 : 0 },
        ],
      }, this.sound);
    },

    startCampaign(c, opts = {}) {
      this.sound.ensureContext();
      const coop = !!opts.coopPartner;
      const isTeam = c.mode === 3 || coop;
      const slots = [
        { id: 1, name: 'Player 1', isAI: false, team: 1, color: PLAYER_COLORS[0], shirt: SHIRT_COLORS[0], hat: 2, gunId: c.playerGun || 1, perk: version === 'redux' ? 1 : 0, lives: c.lives },
      ];
      if (coop) {
        slots.push({ id: 2, name: 'Player 2', isAI: false, team: 1, color: PLAYER_COLORS[1], shirt: SHIRT_COLORS[1], hat: 4, gunId: 1, perk: 0, lives: c.lives });
      }
      const idOffset = coop ? 3 : 2;
      c.enemies.forEach((e, i) => {
        slots.push({
          id: i + idOffset, name: e.name, isAI: true, team: isTeam ? 2 : i + idOffset,
          aiLevel: e.ai || 'moderate', color: e.color || PLAYER_COLORS[i + 1],
          shirt: e.color || SHIRT_COLORS[i + 1], hat: e.hat ?? 1, gunId: e.gun || 1,
          perk: e.perk ?? (version === 'redux' ? 1 : 0), lives: c.lives,
        });
      });
      const cfg = {
        mapId: c.map, mode: c.mode, teamGame: isTeam,
        crates: c.crates, powerups: c.powerups, campaign: c, slots, pointsToWin: c.points || 5,
      };
      this.lastConfig = cfg;
      this.resultsShown = false;
      this.world = new GameWorld(this.data, cfg, this.sound);
      this.ui.showInGameHUD(this.world);
    },

    startChallenge(ch) {
      this.sound.ensureContext();
      const cfg = {
        mapId: ch.map, mode: 1, crates: false, powerups: false, challenge: ch,
        slots: [{ id: 1, name: 'Runner', isAI: false, color: PLAYER_COLORS[0], shirt: SHIRT_COLORS[0], hat: 2, gunId: ch.gun || 1, perk: 0, lives: 99 }],
      };
      this.lastConfig = cfg;
      this.resultsShown = false;
      this.world = new GameWorld(this.data, cfg, this.sound);
      this.ui.showInGameHUD(this.world);
    },

    startCustomGame(cfg) {
      this.sound.ensureContext();
      this.lastConfig = cfg;
      this.resultsShown = false;
      this.world = new GameWorld(this.data, cfg, this.sound);
      this.ui.showInGameHUD(this.world);
    },

    startTestRange(gunId) {
      this.sound.ensureContext();
      const cfg = {
        mapId: version === '1' ? 13 : version === '2' ? 22 : 10,
        mode: 1, crates: false, powerups: false, isTestRange: true,
        slots: [
          { id: 1, name: 'Shooter', isAI: false, color: PLAYER_COLORS[0], shirt: SHIRT_COLORS[0], hat: 2, gunId, perk: version === 'redux' ? 6 : 7, lives: 99 },
          { id: 2, name: 'Dummy', isAI: true, aiLevel: 'easy', color: '#c9a88e', shirt: '#5b6370', hat: 1, gunId: 1, perk: version === 'redux' ? 1 : 0, lives: 99 },
        ],
      };
      this.lastConfig = cfg;
      this.resultsShown = false;
      this.world = new GameWorld(this.data, cfg, this.sound);
      this.ui.showInGameHUD(this.world);
    },

    restartMatch() {
      if (!this.lastConfig) { this.returnToMenu(); return; }
      this.resultsShown = false;
      this.world = new GameWorld(this.data, this.lastConfig, this.sound);
      this.ui.showInGameHUD(this.world);
    },

    togglePause() {
      if (!this.world || this.world.isMenuDemo || this.world.matchEnded) return;
      this.world.paused = !this.world.paused;
      if (this.world.paused) this.ui.showPause();
      else this.ui.hidePause();
    },

    returnToMenu() {
      this.startDemo();
      this.ui.showMainMenu();
    },
  };

  app.ui = createMenuUI(overlay, app);
  app.ui.showLoading(8, '正在加载武器与地图数据...');

  const res = await fetch(DATA_FILES[version]);
  app.data = await res.json();
  app.ui.showLoading(20, `正在预加载 ${app.data.maps.length} 张原版地图与 91 组音效...`);

  const defKeys = version === 'redux' ? DEFAULT_KEYS_GMR : version === '2' ? DEFAULT_KEYS_GM2 : DEFAULT_KEYS_GM1;
  try {
    const savedK = JSON.parse(localStorage.getItem(`gm_keys_${version}`) || 'null');
    if (Array.isArray(savedK) && savedK.length === 4 && (version !== 'redux' || savedK[0].drop)) {
      app.keyBindings = savedK;
    } else {
      app.keyBindings = structuredClone(defKeys);
    }
    const savedP = JSON.parse(localStorage.getItem(`gm_prog_${version}`) || 'null');
    if (savedP && typeof savedP === 'object') app.progress = savedP;
  } catch (_) {
    app.keyBindings = structuredClone(defKeys);
  }

  let loaded = 0;
  const total = app.data.maps.length + 1;
  const mapPromises = app.data.maps.map((m) =>
    loadImage(m.img).then((img) => {
      app.mapImages.set(m.id, img);
      loaded += 1;
      app.ui.showLoading(20 + (loaded / total) * 70, `加载竞技场 ${loaded}/${app.data.maps.length}...`);
    })
  );
  const audioPromise = sound.loadManifest('data/sounds.json').then(() => sound.preload()).then(() => {
    loaded += 1;
  });

  await Promise.allSettled([...mapPromises, audioPromise]);
  app.ui.showLoading(100, '准备就绪');

  const BLOCKED = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
  window.addEventListener('keydown', (e) => {
    if (BLOCKED.has(e.code)) e.preventDefault();
    app.sound.ensureContext();
    app.keysDown.add(e.code);
    if ((e.code === 'Escape' || e.code === 'KeyP' || e.code === 'Space') && app.world && !app.world.isMenuDemo && !app.world.matchEnded) {
      if (e.code === 'Space' && e.target.tagName === 'BUTTON') return;
      app.togglePause();
    }
  });
  window.addEventListener('keyup', (e) => {
    app.keysDown.delete(e.code);
  });
  window.addEventListener('blur', () => app.keysDown.clear());

  app.startDemo();
  app.ui.showMainMenu();

  const STEP_MS = 1000 / (app.data.fps || 35);
  app._lastTime = performance.now();

  function frame(now) {
    const dt = Math.min(100, now - app._lastTime);
    app._lastTime = now;
    app._accum += dt;

    while (app._accum >= STEP_MS) {
      if (app.world) {
        app.world.step(app.keysDown, app.keyBindings);
        if (!app.world.isMenuDemo && !app.resultsShown) {
          if (app.world.elapsedFrames % 6 === 0) app.ui.updateInGameHUD(app.world);
          if (app.world.matchEnded && app.world.endCountdown >= (app.world.isChallenge ? 20 : 52)) {
            app.resultsShown = true;
            if (app.world.campaign && app.world.campaign.id > 0 && app.world.winner && !app.world.winner.isAI) {
              if (!app.progress.cleared.includes(app.world.campaign.id)) {
                app.progress.cleared.push(app.world.campaign.id);
                app.saveProgress();
              }
            }
            if (app.world.isChallenge && app.world.challenge) {
              const secs = app.world.elapsedFrames / 35;
              const prev = app.progress.challenges[app.world.challenge.id];
              if (prev == null || secs < prev) {
                app.progress.challenges[app.world.challenge.id] = secs;
                app.saveProgress();
              }
            }
            app.ui.showResults(app.world);
          }
        }
      }
      app._accum -= STEP_MS;
    }

    if (app.world) {
      const mImg = app.mapImages.get(app.world.map.id);
      renderWorld(ctx, app.world, mImg);
    }
    app._raf = requestAnimationFrame(frame);
  }
  app._raf = requestAnimationFrame(frame);

  return app;
}

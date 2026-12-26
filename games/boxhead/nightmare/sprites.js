/**
 * Authentic FL3D Multi-Direction PNG Spritesheet Renderer for Boxhead: The Nightmare.
 * Uses the exact extracted PNG spritesheets and decoded zlib XML trailers
 * (exact frame rects, origins, shadow rects, and 3D weapon muzzle pixel offsets).
 */

export class FL3DSpriteBank {
  constructor(version) {
    this.version = version; // '6' | '7' | 'xmas'
    this.commonMeta = {};
    this.xmasMeta = {};
    this.images = new Map();
    this.loading = new Map();
    this.dirLookupCache = new Map();
  }

  async init() {
    const [commonRes, xmasRes] = await Promise.all([
      fetch('nightmare/data/sprites_common_meta.json'),
      this.version === 'xmas'
        ? fetch('nightmare/data/sprites_xmas_meta.json')
        : Promise.resolve(null),
    ]);
    this.commonMeta = await commonRes.json();
    if (xmasRes && xmasRes.ok) {
      this.xmasMeta = await xmasRes.json();
    }
  }

  resolveSheet(relPath) {
    if (this.version === 'xmas' && this.xmasMeta[relPath]) {
      return {
        meta: this.xmasMeta[relPath],
        url: `nightmare/assets/sprites/xmas/${relPath}`,
        cacheKey: `xmas:${relPath}`,
      };
    }
    if (this.commonMeta[relPath]) {
      return {
        meta: this.commonMeta[relPath],
        url: `nightmare/assets/sprites/common/${relPath}`,
        cacheKey: `common:${relPath}`,
      };
    }
    return null;
  }

  resolveFirst(candidates) {
    for (const c of candidates) {
      const hit = this.resolveSheet(c);
      if (hit) return hit;
    }
    return null;
  }

  ensureImage(resolved) {
    if (!resolved) return null;
    const { cacheKey, url } = resolved;
    if (this.images.has(cacheKey)) return this.images.get(cacheKey);
    if (!this.loading.has(cacheKey)) {
      const img = new Image();
      const p = new Promise((res) => {
        img.onload = () => {
          this.images.set(cacheKey, img);
          this.loading.delete(cacheKey);
          res(img);
        };
        img.onerror = () => {
          this.loading.delete(cacheKey);
          res(null);
        };
      });
      img.src = url;
      this.loading.set(cacheKey, p);
    }
    return null;
  }

  preloadPaths(relPaths) {
    const promises = [];
    for (const rp of relPaths) {
      const res = this.resolveSheet(rp);
      if (!res) continue;
      if (!this.images.has(res.cacheKey)) {
        this.ensureImage(res);
        const p = this.loading.get(res.cacheKey);
        if (p) promises.push(p);
      }
    }
    return Promise.allSettled(promises);
  }

  async preloadAll() {
    const keys = new Set(Object.keys(this.commonMeta));
    if (this.version === 'xmas') {
      for (const k of Object.keys(this.xmasMeta)) keys.add(k);
    }
    const promises = [];
    for (const k of keys) {
      const res = this.resolveSheet(k);
      if (!res || this.images.has(res.cacheKey)) continue;
      this.ensureImage(res);
      const p = this.loading.get(res.cacheKey);
      if (p) promises.push(p);
    }
    await Promise.allSettled(promises);
  }

  _getDirTable(resolved) {
    const { cacheKey, meta } = resolved;
    if (this.dirLookupCache.has(cacheKey)) return this.dirLookupCache.get(cacheKey);
    const validAngles = Object.keys(meta)
      .map((k) => Number(k))
      .sort((a, b) => a - b);
    const table = new Array(360);
    for (let deg = 0; deg < 360; deg++) {
      let best = validAngles[0];
      let bestDiff = 999;
      for (const a of validAngles) {
        let diff = Math.abs(deg - a);
        if (diff > 180) diff = 360 - diff;
        if (diff < bestDiff) {
          bestDiff = diff;
          best = a;
        }
      }
      table[deg] = meta[String(best)];
    }
    this.dirLookupCache.set(cacheKey, table);
    return table;
  }

  getFrame(resolved, rotationDeg, playhead01) {
    if (!resolved) return null;
    const table = this._getDirTable(resolved);
    const deg = ((Math.round(rotationDeg) % 360) + 360) % 360;
    const frames = table[deg];
    if (!frames || !frames.length) return null;
    const ph = ((playhead01 % 1) + 1) % 1;
    const idx = Math.min(frames.length - 1, Math.floor(ph * frames.length));
    return frames[idx];
  }

  /**
   * Draw an FL3D frame with its authentic shadow and sprite at screen (sx, sy).
   * Returns muzzle pixel offset [mx, my] if available in the XML math node.
   */
  draw(ctx, resolved, sx, sy, rotationDeg, playhead01, options = {}) {
    if (!resolved) return null;
    const img = this.ensureImage(resolved);
    if (!img) return null;
    const fr = this.getFrame(resolved, rotationDeg, playhead01);
    if (!fr) return null;

    // Frame array layout: [ph, gx, gy, gw, gh, gox, goy, sx, sy, sw, sh, sox, soy, rshot?, lshot?]
    const [, gx, gy, gw, gh, gox, goy, shx, shy, shw, shh, shox, shoy, rshot] = fr;
    const scale = options.scale || 1;
    const alpha = options.alpha ?? 1;

    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    if (scale !== 1) ctx.scale(scale, scale);
    if (alpha !== 1) ctx.globalAlpha = alpha;

    // Shadow layer (authentic dark semi-transparent shadow from FL3D sheet)
    if (shw > 0 && shh > 0 && !options.noShadow) {
      ctx.save();
      ctx.globalAlpha = alpha * 0.42;
      ctx.drawImage(img, shx, shy, shw, shh, shox, shoy, shw, shh);
      ctx.restore();
    }

    // Main graphic layer
    if (gw > 0 && gh > 0) {
      if (options.hitFlash) {
        ctx.filter = 'brightness(2.2) contrast(1.1)';
      }
      ctx.drawImage(img, gx, gy, gw, gh, gox, goy, gw, gh);
    }

    ctx.restore();
    return rshot || null;
  }

  /**
   * Resolve best matching player sheet for a given character + action + weapon.
   */
  resolvePlayerSheet(charAsset, action, weaponId) {
    const base = `player/${charAsset}`;
    const candidates = [];
    if (action === 'attack') {
      candidates.push(`${base}/attack_${weaponId}.png`);
      if (weaponId === 'sword' || weaponId === 'lightsaber') {
        candidates.push(`${base}/attack_lightsaber.png`, `${base}/attack_sword.png`, `${base}/attack_knife.png`);
      }
      candidates.push(`${base}/attack_knife.png`, `${base}/attack_hammer.png`, `${base}/attack_grenade.png`);
    } else if (action === 'dying' || action === 'dead' || action === 'hit') {
      candidates.push(`${base}/${action}.png`);
    } else {
      // walk / stand with specific weapon
      candidates.push(`${base}/walk_${weaponId}.png`);
      if (weaponId?.startsWith('turret_') || weaponId?.startsWith('wall_') || weaponId === 'mine') {
        candidates.push(`${base}/walk_placement.png`, `${base}/walk_barrel.png`);
      } else if (weaponId?.startsWith('airstrike_')) {
        candidates.push(`${base}/walk_airstrike.png`, `${base}/walk_placement.png`);
      } else if (weaponId === 'revolver' || weaponId === 'pistol' || weaponId === 'pistol2') {
        candidates.push(`${base}/walk_pistol2.png`, `${base}/walk_revolver.png`, `${base}/walk_pistol.png`);
      } else if (weaponId === 'shotgun' || weaponId === 'shotgun2') {
        candidates.push(`${base}/walk_shotgun2.png`, `${base}/walk_shotgun.png`);
      } else if (weaponId === 'uzi' || weaponId === 'uzi2') {
        candidates.push(`${base}/walk_uzi2.png`, `${base}/walk_uzi.png`, `${base}/walk_pistol2.png`);
      } else if (weaponId === 'ak47' || weaponId === 'm16' || weaponId === 'm16_2') {
        candidates.push(`${base}/walk_m16_2.png`, `${base}/walk_m16.png`, `${base}/walk_ak47.png`);
      } else if (weaponId === 'rpg' || weaponId === 'bazooka' || weaponId === 'rocket_launcher' || weaponId === 'grenade_launcher') {
        candidates.push(`${base}/walk_rocket_launcher.png`, `${base}/walk_bazooka.png`, `${base}/walk_rpg.png`, `${base}/walk_m16.png`);
      } else if (weaponId === 'lasergun' || weaponId === 'lasergun2' || weaponId === 'railgun') {
        candidates.push(`${base}/walk_lasergun2.png`, `${base}/walk_lasergun.png`, `${base}/walk_railgun.png`, `${base}/walk_m16.png`);
      }
      candidates.push(
        `${base}/walk.png`,
        `${base}/walk_pistol.png`,
        `${base}/walk_pistol2.png`,
        `${base}/walk_revolver.png`,
        `${base}/walk_knife.png`,
        'player/bambo/walk_pistol.png',
      );
    }
    return this.resolveFirst(candidates);
  }

  resolveEnemySheet(enemyAsset, action) {
    const base = `enemy/${enemyAsset}`;
    if (enemyAsset === 'ed206') {
      return this.resolveFirst([
        action === 'stand' ? `${base}/stand_minigun.png` : `${base}/walk_minigun.png`,
        `${base}/walk_minigun.png`,
      ]);
    }
    return this.resolveFirst([
      `${base}/${action}.png`,
      `${base}/walk.png`,
      `${base}/stand.png`,
      'enemy/zombie/walk.png',
    ]);
  }

  resolveItemSheet(itemId) {
    if (itemId.startsWith('turret_')) {
      const t = itemId.slice('turret_'.length);
      return this.resolveFirst([`items/turret/${t}.png`, 'items/turret/minigun.png']);
    }
    if (itemId.startsWith('wall_')) {
      const w = itemId.slice('wall_'.length);
      return this.resolveFirst([`items/wall/${w}.png`, 'items/wall/barricade.png']);
    }
    if (itemId === 'barrel') return this.resolveSheet('items/other/barrel.png');
    if (itemId === 'grenade') return this.resolveSheet('items/other/grenade.png');
    if (itemId === 'shell_bullet') return this.resolveSheet('items/other/shell_bullet.png');
    if (itemId === 'coin_gold') return this.resolveSheet('items/pickup/coin_gold.png');
    if (itemId === 'coin_silver') return this.resolveSheet('items/pickup/coin_silver.png');
    if (itemId === 'coin_bronze') return this.resolveSheet('items/pickup/coin_bronze.png');
    return null;
  }
}

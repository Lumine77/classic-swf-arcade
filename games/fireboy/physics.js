/**
 * Deterministic 2D Physics & Collision Solver for Fireboy & Watergirl 1-4
 * Handles:
 *  - Tile-grid solid blocks (1) & 45-degree floor slopes (-1, -2) & ceiling bevels (-3, -4)
 *  - Rectangle & ice blocks for Fireboy 3 (7k7k 中文版 800x600 stage coordinates)
 *  - Sliding / rotating platforms, moving crates, rolling balls, hanging bridges, pulleys
 *  - Elemental pools (water / fire / toxic green-black ooze) & diamond pickups
 *  - PortalPair dual-sided teleportation (Crystal Temple ver=4)
 *  - Light beam raycasting & mirror reflection (Light Temple ver=2 & Crystal Temple ver=4)
 */

export const MECHANISM_COLORS = {
  1: '#e63c2e',
  2: '#35a6f0',
  3: '#47d16c',
  4: '#f4c828',
  5: '#f2f2f2',
  6: '#d47cff',
  7: '#7ef4cc',
  16777113: '#fff07c',
  6671615: '#65ccff',
  yellow: '#f4c828',
  blue: '#35a6f0',
  red: '#e63c2e',
  green: '#47d16c',
  white: '#f2f2f2',
  purple: '#d47cff',
};

export function getMechColor(c) {
  return MECHANISM_COLORS[c] || MECHANISM_COLORS[String(c)] || '#f4c828';
}

export function aabbOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Resolve moving circle/box entity against a solid axis-aligned rectangle.
 * Updates entity x/y/vx/vy and sets entity.onGround = true if landed on top.
 */
export function resolveRect(ent, rx, ry, rw, rh, opts = {}) {
  const halfW = ent.w / 2;
  const halfH = ent.h / 2;
  const cx = ent.x;
  const cy = ent.y;
  const rcx = rx + rw / 2;
  const rcy = ry + rh / 2;
  const dx = cx - rcx;
  const dy = cy - rcy;
  const ox = halfW + rw / 2 - Math.abs(dx);
  const oy = halfH + rh / 2 - Math.abs(dy);
  if (ox <= 0 || oy <= 0) return false;

  if (oy <= ox + 0.5) {
    if (dy < 0) {
      ent.y -= oy;
      if (ent.vy > 0) ent.vy = opts.bounce ? -ent.vy * opts.bounce : 0;
      ent.onGround = true;
      if (opts.onIce) ent.onIce = true;
      if (opts.conveyor) ent.vx += opts.conveyor;
      if (opts.carryDx) ent.x += opts.carryDx;
      if (opts.carryDy) ent.y += opts.carryDy;
    } else {
      ent.y += oy;
      if (ent.vy < 0) ent.vy = 0;
    }
  } else {
    if (dx < 0) {
      ent.x -= ox;
      if (ent.vx > 0) ent.vx = opts.bounce ? -ent.vx * opts.bounce : 0;
      if (opts.pushDir) ent.hitSide = 1;
    } else {
      ent.x += ox;
      if (ent.vx < 0) ent.vx = opts.bounce ? -ent.vx * opts.bounce : 0;
      if (opts.pushDir) ent.hitSide = -1;
    }
  }
  return true;
}

/**
 * Resolve entity against a 45° right-triangle tile centered at (cx, cy) with size (tw, th).
 * Codes match Oslo Albet's CreateGround():
 *  -1: ◣ floor rising left (bottom-left filled)
 *  -2: ◢ floor rising right (bottom-right filled)
 *  -3: ◥ ceiling (top-right filled)
 *  -4: ◤ ceiling (top-left filled)
 */
export function resolveSlopeTile(ent, code, tx, ty, tw, th) {
  const halfW = ent.w / 2;
  const halfH = ent.h / 2;
  const ex0 = ent.x - halfW;
  const ex1 = ent.x + halfW;
  const ey0 = ent.y - halfH;
  const ey1 = ent.y + halfH;

  if (ex1 <= tx || ex0 >= tx + tw || ey1 <= ty || ey0 >= ty + th) return false;

  if (code === -2) {
    // ◢ bottom-right solid: hypotenuse from (tx, ty+th) to (tx+tw, ty)
    const sampleX = Math.max(tx, Math.min(tx + tw, ex1 - 1));
    const t = (sampleX - tx) / tw;
    const surfY = ty + th - t * th;
    if (ey1 > surfY && ent.y < ty + th + 4) {
      const pen = ey1 - surfY;
      if (pen <= th + 6) {
        ent.y -= pen;
        if (ent.vy > 0) ent.vy = 0;
        ent.onGround = true;
        return true;
      }
    }
  } else if (code === -1) {
    // ◣ bottom-left solid: hypotenuse from (tx, ty) to (tx+tw, ty+th)
    const sampleX = Math.max(tx, Math.min(tx + tw, ex0 + 1));
    const t = (sampleX - tx) / tw;
    const surfY = ty + t * th;
    if (ey1 > surfY && ent.y < ty + th + 4) {
      const pen = ey1 - surfY;
      if (pen <= th + 6) {
        ent.y -= pen;
        if (ent.vy > 0) ent.vy = 0;
        ent.onGround = true;
        return true;
      }
    }
  } else if (code === -3) {
    // ◥ top-right solid: ceiling from (tx, ty) to (tx+tw, ty+th)
    const sampleX = Math.max(tx, Math.min(tx + tw, ex1 - 1));
    const t = (sampleX - tx) / tw;
    const ceilY = ty + t * th;
    if (ey0 < ceilY && ent.y > ty - 4) {
      const pen = ceilY - ey0;
      if (pen <= th + 4) {
        ent.y += pen;
        if (ent.vy < 0) ent.vy = 0;
        return true;
      }
    }
  } else if (code === -4) {
    // ◤ top-left solid: ceiling from (tx, ty+th) to (tx+tw, ty)
    const sampleX = Math.max(tx, Math.min(tx + tw, ex0 + 1));
    const t = (sampleX - tx) / tw;
    const ceilY = ty + th - t * th;
    if (ey0 < ceilY && ent.y > ty - 4) {
      const pen = ceilY - ey0;
      if (pen <= th + 4) {
        ent.y += pen;
        if (ent.vy < 0) ent.vy = 0;
        return true;
      }
    }
  }
  return false;
}

/**
 * Ray-segment intersection for Light Temple (ver=2) & Crystal Temple (ver=4) beams.
 */
export function raySegmentHit(ox, oy, dx, dy, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const denom = dx * vy - dy * vx;
  if (Math.abs(denom) < 1e-6) return null;
  const sx = x1 - ox;
  const sy = y1 - oy;
  const t = (sx * vy - sy * vx) / denom;
  const u = (sx * dy - sy * dx) / denom;
  if (t > 0.01 && u >= 0 && u <= 1) {
    return { t, x: ox + dx * t, y: oy + dy * t };
  }
  return null;
}

export function traceLightBeams(emitters, mirrors, lightPushers, portals, solidSegments, maxBounces = 10, extraBlockers = []) {
  const segments = [];
  const litPushers = new Set();

  for (const em of emitters) {
    if (em.active === false || em.disabled) continue;
    let ox = em.px;
    let oy = em.py;
    const rad = ((em.rot || 0) * Math.PI) / 180;
    let dx = Math.cos(rad);
    let dy = Math.sin(rad);
    const color = getMechColor(em.color);

    for (let bounce = 0; bounce < maxBounces; bounce++) {
      let best = { t: 950, kind: 'max', obj: null, nx: 0, ny: 0 };

      // Check solid segments
      for (const s of solidSegments) {
        const hit = raySegmentHit(ox, oy, dx, dy, s[0], s[1], s[2], s[3]);
        if (hit && hit.t < best.t) {
          best = { t: hit.t, x: hit.x, y: hit.y, kind: 'solid' };
        }
      }

      // Check dynamic blocker segments (crates & platforms)
      for (const s of extraBlockers) {
        const hit = raySegmentHit(ox, oy, dx, dy, s[0], s[1], s[2], s[3]);
        if (hit && hit.t < best.t) {
          best = { t: hit.t, x: hit.x, y: hit.y, kind: 'solid' };
        }
      }

      // Check mirrors (reflecting off live position)
      for (const m of mirrors) {
        const mpx = m.x ?? m.px;
        const mpy = m.y ?? m.py;
        const mr = ((m.rot || 0) * Math.PI) / 180;
        const len = m.halfLen || 16;
        const mx1 = mpx - Math.cos(mr) * len;
        const my1 = mpy - Math.sin(mr) * len;
        const mx2 = mpx + Math.cos(mr) * len;
        const my2 = mpy + Math.sin(mr) * len;
        const hit = raySegmentHit(ox, oy, dx, dy, mx1, my1, mx2, my2);
        if (hit && hit.t < best.t) {
          best = { t: hit.t, x: hit.x, y: hit.y, kind: 'mirror', nx: -Math.sin(mr), ny: Math.cos(mr) };
        }
      }

      // Check light pushers (sensors)
      for (const lp of lightPushers) {
        const dpx = lp.px - ox;
        const dpy = lp.py - oy;
        const proj = dpx * dx + dpy * dy;
        if (proj > 1 && proj < best.t) {
          const perp = Math.abs(dpx * dy - dpy * dx);
          if (perp < 12) {
            best = { t: proj, x: lp.px, y: lp.py, kind: 'sensor', obj: lp };
          }
        }
      }

      // Check open Crystal portals
      for (const pt of portals) {
        if (pt.active === false) continue;
        for (const side of [1, 2]) {
          const ax = side === 1 ? pt.p1x : pt.p2x;
          const ay = side === 1 ? pt.p1y : pt.p2y;
          const bx = side === 1 ? pt.p2x : pt.p1x;
          const by = side === 1 ? pt.p2y : pt.p1y;
          const dpx = ax - ox;
          const dpy = ay - oy;
          const proj = dpx * dx + dpy * dy;
          if (proj > 6 && proj < best.t) {
            const perp = Math.abs(dpx * dy - dpy * dx);
            if (perp < 14) {
              best = { t: proj, x: ax, y: ay, kind: 'portal', tx: bx, ty: by };
            }
          }
        }
      }

      const ex = best.kind === 'max' ? ox + dx * best.t : best.x;
      const ey = best.kind === 'max' ? oy + dy * best.t : best.y;
      segments.push({ x1: ox, y1: oy, x2: ex, y2: ey, color });

      if (best.kind === 'sensor') {
        litPushers.add(best.obj);
        break;
      } else if (best.kind === 'mirror') {
        const dot = dx * best.nx + dy * best.ny;
        dx = dx - 2 * dot * best.nx;
        dy = dy - 2 * dot * best.ny;
        ox = ex + dx * 2;
        oy = ey + dy * 2;
      } else if (best.kind === 'portal') {
        ox = best.tx + dx * 18;
        oy = best.ty + dy * 18;
      } else {
        break;
      }
    }
  }

  return { segments, litPushers };
}

/**
 * Authentic Temple Canvas Renderer for Fireboy & Watergirl 1-4
 * Themes: Forest (mossy stone), Light (indigo & gold), Ice/CN (frosted slate), Crystal (teal-slate & stalactites)
 */
import { getMechColor } from './physics.js';

const THEMES = {
  forest: {
    bgTop: '#232215', bgBot: '#18170e',
    wall: '#4d4a35', wallLit: '#6a6648', wallEdge: '#272518',
    moss: '#486b2c', accent: '#a89f6b',
  },
  light: {
    bgTop: '#1d1f2d', bgBot: '#12131c',
    wall: '#3c3947', wallLit: '#5b5669', wallEdge: '#1e1d26',
    moss: '#99823c', accent: '#d8be6a',
  },
  ice: {
    bgTop: '#122230', bgBot: '#0a141d',
    wall: '#2b475e', wallLit: '#426b8c', wallEdge: '#142432',
    moss: '#6ac4e8', accent: '#89dcf8',
  },
  crystal: {
    bgTop: '#171f2e', bgBot: '#0e131e',
    wall: '#2f3d52', wallLit: '#485d7a', wallEdge: '#161f2c',
    moss: '#4ad0cc', accent: '#79ebe7',
  },
};

export function renderFireboyWorld(ctx, w, h, world, darkCanvas) {
  const th = THEMES[world.theme] || THEMES.forest;
  const tick = world.tick;

  // 1. Temple background gradient + subtle stone brickwork pattern
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, th.bgTop);
  bg.addColorStop(1, th.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    const off = ((y / 24) & 1) * 20;
    for (let x = off; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 24);
      ctx.stroke();
    }
  }

  // 2. Wind streams
  for (const wd of world.winds) {
    ctx.save();
    ctx.fillStyle = wd.active ? 'rgba(180, 235, 255, 0.14)' : 'rgba(120, 140, 150, 0.06)';
    ctx.fillRect(wd.x, wd.y, wd.w, wd.h);
    if (wd.active) {
      ctx.strokeStyle = 'rgba(220, 245, 255, 0.45)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        const px = wd.x + ((i + 0.5) / 4) * wd.w;
        const py = wd.y + wd.h - (((tick * 3 + i * 37) % Math.max(10, wd.h)));
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, Math.max(wd.y, py - 18));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 3. Exit Doors (behind characters)
  drawExitDoor(ctx, world.fireDoor.x, world.fireDoor.y, 'fire', world.fireBoyAtDoor);
  drawExitDoor(ctx, world.waterDoor.x, world.waterDoor.y, 'water', world.waterGirlAtDoor);

  // 4. Solid Blocks & Slopes
  if (world.stageMode) {
    for (const s of world.solids) {
      drawStoneBlock(ctx, s[0], s[1], s[2], s[3], th, false);
    }
    for (const ib of world.iceBlocks) {
      drawStoneBlock(ctx, ib[0], ib[1], ib[2], ib[3], th, true);
    }
    for (const cv of world.conveyors) {
      const r = cv.rect;
      drawStoneBlock(ctx, r[0], r[1], r[2], r[3], th, false);
      ctx.strokeStyle = '#f4c828';
      ctx.lineWidth = 2;
      const dir = Math.sign(cv.speed);
      const off = (tick * dir * 1.5) % 14;
      for (let x = r[0] + 6; x < r[0] + r[2] - 6; x += 14) {
        const cx = x + off;
        if (cx > r[0] + 2 && cx < r[0] + r[2] - 2) {
          ctx.beginPath();
          ctx.moveTo(cx - dir * 3, r[1] + 2);
          ctx.lineTo(cx + dir * 2, r[1] + 5);
          ctx.lineTo(cx - dir * 3, r[1] + 8);
          ctx.stroke();
        }
      }
    }
  } else {
    const tw = world.tileW;
    const thh = world.tileH;
    const ox = world.offsetX;
    const oy = world.offsetY;
    for (let r = 0; r < world.rows; r++) {
      for (let c = 0; c < world.cols; c++) {
        const v = world.grid[r]?.[c];
        const x = ox + c * tw;
        const y = oy + r * thh;
        if (v === 1 || v === 'i' || v === 'i1' || v === 'i2' || v === 'f') {
          drawStoneBlock(ctx, x, y, tw + 0.5, thh + 0.5, th, v === 'i' || v === 'i1' || v === 'i2');
        } else if (v === -1 || v === -2 || v === -3 || v === -4) {
          drawSlope(ctx, x, y, tw + 0.5, thh + 0.5, v, th);
        }
      }
    }
  }

  // 5. Elemental Pools (bubbling Water, Fire/Lava, Toxic Black/Green)
  for (const p of world.pools) {
    drawPool(ctx, p.x, p.y, p.w, p.h, p.kind, tick);
  }

  // 6. Bridges, Pulleys, Moving Platforms, Mirrors, Portals, Switches
  for (const br of world.bridges) {
    ctx.fillStyle = '#7c5c34';
    ctx.strokeStyle = '#2d1e0c';
    ctx.fillRect(br.x, br.y, br.w, br.h);
    ctx.strokeRect(br.x, br.y, br.w, br.h);
  }

  for (const pl of world.pulleys) {
    ctx.strokeStyle = '#a89f85';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pl.p1x, pl.p1y);
    ctx.lineTo(pl.a1x, pl.a1y);
    ctx.lineTo(pl.a2x, pl.a2y);
    ctx.lineTo(pl.p2x, pl.p2y);
    ctx.stroke();
    ctx.fillStyle = '#6f6556';
    ctx.fillRect(pl.p1x - pl.w1 / 2, pl.p1y - pl.h1 / 2, pl.w1, pl.h1);
    ctx.fillRect(pl.p2x - pl.w2 / 2, pl.p2y - pl.h2 / 2, pl.w2, pl.h2);
  }

  for (const plat of world.platforms) {
    const col = getMechColor(plat.color);
    ctx.fillStyle = '#31353f';
    ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(plat.x + 1, plat.y + 1, plat.w - 2, plat.h - 2);
    // Glowing indicator core
    ctx.fillStyle = col;
    ctx.fillRect(plat.x + plat.w * 0.25, plat.y + plat.h * 0.35, plat.w * 0.5, Math.max(2, plat.h * 0.3));
  }

  // Pushers (Buttons) & Levers
  for (const b of world.buttons) {
    const col = getMechColor(b.color);
    const py = b.pressed ? b.y + 2 : b.y - 2;
    ctx.fillStyle = '#25262b';
    ctx.fillRect(b.x - 12, b.y + 2, 24, 5);
    ctx.fillStyle = col;
    ctx.fillRect(b.x - 10, py - 2, 20, b.pressed ? 4 : 6);
  }

  for (const lv of world.levers) {
    const col = getMechColor(lv.color);
    ctx.save();
    ctx.translate(lv.x, lv.y + 4);
    ctx.fillStyle = '#2a2c33';
    ctx.fillRect(-10, -3, 20, 6);
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -1);
    const tilt = lv.on ? -0.6 : 0.6;
    ctx.lineTo(Math.sin(tilt) * 18, -Math.cos(tilt) * 18);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(Math.sin(tilt) * 18, -Math.cos(tilt) * 18, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Light switches (FB3 dark rooms)
  for (const ls of world.lightSwitches) {
    ctx.save();
    ctx.translate(ls.x, ls.y);
    ctx.fillStyle = world.lightsOn ? '#ffe875' : '#4a4d57';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Crystal Portals (FB4)
  for (const pt of world.portals) {
    drawPortal(ctx, pt.p1x, pt.p1y, getMechColor(pt.color), true, tick, pt.active !== false);
    drawPortal(ctx, pt.p2x, pt.p2y, getMechColor(pt.color), false, tick, pt.active !== false);
  }

  // MirrorSlider tracks (FB2 & FB4)
  for (const ms of world.mirrorSliders || []) {
    const col = getMechColor(ms.color);
    const half = ms.length / 2;
    ctx.save();
    ctx.fillStyle = '#1b1d24';
    ctx.fillRect(ms.px - half, ms.py - 3, ms.length, 6);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ms.px - half, ms.py - 3, ms.length, 6);
    ctx.fillStyle = col;
    ctx.fillRect(ms.px - half - 3, ms.py - 5, 4, 10);
    ctx.fillRect(ms.px + half - 1, ms.py - 5, 4, 10);
    // Movable slider knob
    ctx.fillStyle = '#f4efe3';
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ms.knobX, ms.py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Emitters, Mirrors, Light Pushers (FB2 & FB4)
  for (const em of world.emitters) {
    const col = getMechColor(em.color);
    const active = em.active !== false;
    ctx.save();
    ctx.translate(em.px, em.py);
    ctx.rotate(((em.rot || 0) * Math.PI) / 180);
    ctx.fillStyle = '#333642';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.fillStyle = active ? col : '#4a4e5a';
    ctx.fillRect(3, -4, 6, 8);
    ctx.restore();
  }
  for (const m of world.mirrors) {
    const mx = m.x ?? m.px;
    const my = m.y ?? m.py;
    ctx.save();
    ctx.translate(mx, my);
    if (m.type === 'MovingMirror') {
      const mw = m.w || 26;
      const mh = m.h || 26;
      ctx.fillStyle = 'rgba(139, 104, 59, 0.35)';
      ctx.strokeStyle = '#c4a168';
      ctx.lineWidth = 2;
      ctx.fillRect(-mw / 2, -mh / 2, mw, mh);
      ctx.strokeRect(-mw / 2, -mh / 2, mw, mh);
    }
    ctx.rotate(((m.rot || 0) * Math.PI) / 180);
    const len = m.halfLen || 16;
    ctx.strokeStyle = getMechColor(m.color || 5);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(len, 0);
    ctx.stroke();
    ctx.strokeStyle = '#c8f4ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-len, -2);
    ctx.lineTo(len, -2);
    ctx.stroke();
    ctx.restore();
  }
  for (const lp of world.lightPushers) {
    const col = getMechColor(lp.color);
    ctx.save();
    ctx.translate(lp.px, lp.py);
    ctx.fillStyle = lp.lit ? col : '#262830';
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Active light beams
  for (const seg of world.beamSegments) {
    ctx.save();
    ctx.strokeStyle = seg.color;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();
    ctx.restore();
  }

  // 7. Pushable Crates & Balls
  for (const cr of world.crates) {
    ctx.fillStyle = '#8b683b';
    ctx.strokeStyle = '#2d1e0c';
    ctx.lineWidth = 2;
    ctx.fillRect(cr.x - cr.w / 2, cr.y - cr.h / 2, cr.w, cr.h);
    ctx.strokeRect(cr.x - cr.w / 2, cr.y - cr.h / 2, cr.w, cr.h);
    ctx.beginPath();
    ctx.moveTo(cr.x - cr.w / 2, cr.y - cr.h / 2);
    ctx.lineTo(cr.x + cr.w / 2, cr.y + cr.h / 2);
    ctx.moveTo(cr.x + cr.w / 2, cr.y - cr.h / 2);
    ctx.lineTo(cr.x - cr.w / 2, cr.y + cr.h / 2);
    ctx.stroke();
  }
  for (const b of world.balls) {
    const grad = ctx.createRadialGradient(b.x - 3, b.y - 3, 2, b.x, b.y, b.w / 2);
    grad.addColorStop(0, '#c0c4cc');
    grad.addColorStop(1, '#4c525e');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.w / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1b1d24';
    ctx.stroke();
  }

  // 8. Diamonds
  for (const d of world.diamonds) {
    if (d.collected) continue;
    const bob = Math.sin(tick * 0.1 + d.x * 0.1) * 2;
    const col = d.kind === 'rd' ? '#ff4a28' : d.kind === 'bd' ? '#3ac0ff' : '#58e878';
    const light = d.kind === 'rd' ? '#ffaa88' : d.kind === 'bd' ? '#b0ecff' : '#c0ffcf';
    ctx.save();
    ctx.translate(d.x, d.y + bob);
    ctx.fillStyle = col;
    ctx.strokeStyle = light;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6.5, -1);
    ctx.lineTo(0, 7);
    ctx.lineTo(-6.5, -1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 9. Characters (Fireboy & Watergirl!)
  if (world.fireboy.alive) drawHero(ctx, world.fireboy, 'fire', tick);
  if (world.watergirl.alive) drawHero(ctx, world.watergirl, 'water', tick);

  // 10. Particles (splash, smoke, sparkle)
  for (const pt of world.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 11. Darkness Mask for Night / Dark Levels (FB2 & FB3!)
  if (world.isDark && !world.lightsOn && darkCanvas) {
    const dc = darkCanvas.getContext('2d');
    dc.globalCompositeOperation = 'source-over';
    dc.fillStyle = 'rgba(4, 6, 12, 0.94)';
    dc.fillRect(0, 0, w, h);
    dc.globalCompositeOperation = 'destination-out';

    const punch = (x, y, rad) => {
      const g = dc.createRadialGradient(x, y, rad * 0.15, x, y, rad);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      dc.fillStyle = g;
      dc.beginPath();
      dc.arc(x, y, rad, 0, Math.PI * 2);
      dc.fill();
    };
    punch(world.fireboy.x, world.fireboy.y, 105);
    punch(world.watergirl.x, world.watergirl.y, 105);
    punch(world.fireDoor.x, world.fireDoor.y, 65);
    punch(world.waterDoor.x, world.waterDoor.y, 65);
    for (const d of world.diamonds) if (!d.collected) punch(d.x, d.y, 40);
    for (const ls of world.lightSwitches) punch(ls.x, ls.y, 46);
    for (const seg of world.beamSegments) {
      punch(seg.x1, seg.y1, 45);
      punch((seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2, 55);
      punch(seg.x2, seg.y2, 55);
    }
    ctx.drawImage(darkCanvas, 0, 0);
  }
}

function drawStoneBlock(ctx, x, y, w, h, th, isIce) {
  ctx.fillStyle = isIce ? '#66b9dc' : th.wall;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = isIce ? '#b8efff' : th.wallLit;
  ctx.fillRect(x, y, w, Math.min(3.5, h * 0.25));
  ctx.fillStyle = isIce ? '#2d6885' : th.wallEdge;
  ctx.fillRect(x, y + h - Math.min(2.5, h * 0.2), w, Math.min(2.5, h * 0.2));
}

function drawSlope(ctx, x, y, w, h, code, th) {
  ctx.fillStyle = th.wall;
  ctx.beginPath();
  if (code === -1) {
    ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h);
  } else if (code === -2) {
    ctx.moveTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h);
  } else if (code === -3) {
    ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h);
  } else if (code === -4) {
    ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x, y + h);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = th.moss;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (code === -1) { ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); }
  else if (code === -2) { ctx.moveTo(x, y + h); ctx.lineTo(x + w, y); }
  ctx.stroke();
}

function drawPool(ctx, x, y, w, h, kind, tick) {
  const base = kind === 'fire' ? '#d93818' : kind === 'water' ? '#1a8fe0' : '#289e3c';
  const hi = kind === 'fire' ? '#ffaa33' : kind === 'water' ? '#7ce2ff' : '#7cf56c';
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = hi;
  for (let px = x + 2; px < x + w - 2; px += 8) {
    const wave = Math.sin(tick * 0.16 + px * 0.25) * 1.4;
    ctx.fillRect(px, y + wave, 5, 2.5);
  }
}

function drawExitDoor(ctx, x, y, kind, active) {
  const col = kind === 'fire' ? '#e84820' : '#2aa6f0';
  ctx.save();
  ctx.translate(x, y);
  // Arch frame
  ctx.fillStyle = '#333028';
  ctx.strokeStyle = col;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-15, 16);
  ctx.lineTo(-15, -8);
  ctx.arc(0, -8, 15, Math.PI, 0);
  ctx.lineTo(15, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner door glowing when hero stands inside
  ctx.fillStyle = active ? col : '#121318';
  ctx.beginPath();
  ctx.moveTo(-10, 15);
  ctx.lineTo(-10, -7);
  ctx.arc(0, -7, 10, Math.PI, 0);
  ctx.lineTo(10, 15);
  ctx.closePath();
  ctx.fill();

  // Emblem
  ctx.fillStyle = active ? '#fff' : col;
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(kind === 'fire' ? '♂' : '♀', 0, 2);
  ctx.restore();
}

function drawPortal(ctx, x, y, color, isWhiteSide, tick, active = true) {
  ctx.save();
  ctx.translate(x, y);
  if (!active) {
    ctx.globalAlpha = 0.35;
    ctx.setLineDash([4, 3]);
  }
  ctx.strokeStyle = active ? color : '#7b8294';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 9, 18, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = !active ? 'rgba(18,20,28,0.45)' : isWhiteSide ? 'rgba(255,255,255,0.62)' : 'rgba(18,20,28,0.8)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 6 + (active ? Math.sin(tick * 0.2) * 1.2 : 0), 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHero(ctx, h, kind, tick) {
  const isFire = kind === 'fire';
  const bodyCol = isFire ? '#e84320' : '#2fb0f0';
  const glowCol = isFire ? '#ffbe3d' : '#a8eeff';
  const stride = Math.abs(h.vx) > 0.3 && h.onGround ? Math.sin(tick * 0.45) * 4 : 0;

  ctx.save();
  ctx.translate(h.x, h.y);
  if (h.facing < 0) ctx.scale(-1, 1);

  // Legs
  ctx.strokeStyle = bodyCol;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2, 4); ctx.lineTo(-4 + stride, h.h / 2);
  ctx.moveTo(2, 4); ctx.lineTo(4 - stride, h.h / 2);
  ctx.stroke();

  // Torso
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.ellipse(0, 2, 6, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head + animated Flame / Water plume hair
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.arc(0, -8, 7.5, 0, Math.PI * 2);
  ctx.fill();

  const sway = Math.sin(tick * 0.3) * 2.5 - h.vx * 0.7;
  ctx.fillStyle = glowCol;
  ctx.beginPath();
  ctx.moveTo(-5, -12);
  ctx.quadraticCurveTo(sway, isFire ? -26 : -21, 5, -12);
  ctx.closePath();
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#111';
  ctx.fillRect(1, -10, 2.5, 3.2);
  ctx.fillRect(4.5, -10, 2.2, 3.2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(1.5, -9.8, 1, 1.2);
  ctx.fillRect(5, -9.8, 1, 1.2);

  ctx.restore();
}

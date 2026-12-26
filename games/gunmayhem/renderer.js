/**
 * Canvas 2D renderer for Gun Mayhem 1, 2 & Redux.
 * Supports Mirror Map horizontal flip, Redux stealth/stun/floating ammo box,
 * "金坷垃" supply bags (Redux), crate drop-zone arrow (GM1/GM2), off-screen
 * edge arrows with distance numbers, and authentic per-version HUD cards.
 */
export function renderWorld(ctx, world, mapImg) {
  const { w, h } = world;
  ctx.save();
  ctx.fillStyle = '#1b2028';
  ctx.fillRect(0, 0, w, h);

  const sx = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 1.4 : 0;
  const sy = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 1.4 : 0;
  ctx.translate(w / 2 + sx, h / 2 + sy);
  ctx.scale(world.camZoom, world.camZoom);
  ctx.translate(-world.camX, -world.camY);

  // Arena artwork background (horizontally flipped when Mirror Map is active)
  if (mapImg && mapImg.complete && mapImg.naturalWidth > 0) {
    if (world.mirrorMap) {
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(mapImg, 0, 0, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(mapImg, 0, 0, w, h);
    }
  }

  // Mystery Box (GM1/GM2)
  if (world.map.mysteryBox) {
    const [bx, by] = world.map.mysteryBox;
    const open = world.mysteryBoxState?.open;
    ctx.save();
    ctx.translate(bx, by);
    ctx.fillStyle = open ? '#49423a' : '#8b5a2b';
    ctx.strokeStyle = '#1e1610';
    ctx.lineWidth = 2.5;
    ctx.fillRect(-16, -26, 32, 26);
    ctx.strokeRect(-16, -26, 32, 26);
    ctx.fillStyle = open ? '#757069' : '#f0c243';
    ctx.font = 'bold 17px Chakra Petch, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(open ? '•' : '?', 0, -7);
    if (!open) {
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.fillStyle = '#f3eee4';
      ctx.fillText('↓ OPEN', 0, -32);
    }
    ctx.restore();
  }

  // Domination Flag (Redux)
  if (world.activeFlag) {
    const fl = world.activeFlag;
    ctx.save();
    ctx.translate(fl.x, fl.y);
    if (fl.owner) {
      ctx.beginPath();
      ctx.arc(0, -18, fl.radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(240, 194, 67, 0.55)';
      ctx.fillStyle = 'rgba(240, 194, 67, 0.08)';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#d8dce2';
    ctx.fillRect(-2, -62, 4, 62);
    ctx.fillStyle = fl.owner ? fl.owner.shirt : '#e89a2c';
    ctx.beginPath();
    ctx.moveTo(2, -62);
    ctx.lineTo(34, -50);
    ctx.lineTo(2, -38);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#14171c';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (fl.owner) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(-28, -78, 56, 8);
      ctx.fillStyle = '#f4c842';
      ctx.fillRect(-27, -77, 54 * Math.min(1, fl.pct / 100), 6);
    } else {
      ctx.font = 'bold 10px Chakra Petch, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#14171c';
      ctx.fillText('CAPTURE', 0, -68);
    }
    ctx.restore();
  }

  // GM2 Challenge Targets
  for (const tg of world.targets) {
    if (tg.dead) continue;
    const bob = Math.sin(world.elapsedFrames * 0.09 + tg.phase) * 3;
    ctx.save();
    ctx.translate(tg.x, tg.y + bob);
    for (const [r, col] of [[20, '#d9382b'], [14, '#f5f2eb'], [8, '#d9382b'], [3, '#f4c842']]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    }
    ctx.restore();
  }

  // Weapon Crates (GM1/GM2 yellow crates; Redux golden "金坷垃" fertilizer bag!)
  for (const c of world.crates) {
    ctx.save();
    ctx.translate(c.x, c.y);
    if (!c.landed) {
      ctx.strokeStyle = '#e8e2d4';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-12, -26); ctx.lineTo(-22, -50);
      ctx.moveTo(12, -26); ctx.lineTo(22, -50);
      ctx.stroke();
      ctx.fillStyle = '#f3eee4';
      ctx.beginPath();
      ctx.arc(0, -50, 22, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
    }
    if (world.isRedux) {
      // Golden supply sack "金坷垃"
      ctx.fillStyle = '#e5b53a';
      ctx.strokeStyle = '#24180d';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-15, -30, 30, 30, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c9382e';
      ctx.fillRect(-13, -21, 26, 13);
      ctx.fillStyle = '#fff5cf';
      ctx.font = 'bold 8.5px Noto Sans SC, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('金坷垃', 0, -14);
    } else {
      ctx.fillStyle = '#e8b63a';
      ctx.strokeStyle = '#24180d';
      ctx.lineWidth = 2.2;
      ctx.fillRect(-15, -24, 30, 24);
      ctx.strokeRect(-15, -24, 30, 24);
      ctx.fillStyle = '#996c14';
      ctx.beginPath();
      ctx.moveTo(0, -19); ctx.lineTo(-6, -11); ctx.lineTo(-2.5, -11); ctx.lineTo(-2.5, -5);
      ctx.lineTo(2.5, -5); ctx.lineTo(2.5, -11); ctx.lineTo(6, -11); ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Powerups (GM1/GM2)
  const pCols = ['#42b87c', '#9eb8cc', '#4aa8e0', '#f08b36', '#f4c842', '#e05882'];
  const pLabels = ['+1', 'INV', 'SHD', 'JET', 'SPD', 'MINI'];
  for (const u of world.powerups) {
    const hover = Math.sin(world.elapsedFrames * 0.14 + u.x) * 4;
    ctx.save();
    ctx.translate(u.x, u.y + hover);
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18, 22, 28, 0.86)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = pCols[u.kind] || '#fff';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9.5px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pLabels[u.kind], 0, 0.5);
    ctx.restore();
  }

  // Instagib/Sniper Tracers
  for (const tr of world.tracers) {
    ctx.save();
    ctx.globalAlpha = tr.life / tr.maxLife;
    ctx.strokeStyle = tr.color;
    ctx.lineWidth = tr.w;
    ctx.beginPath();
    ctx.moveTo(tr.x1, tr.y1);
    ctx.lineTo(tr.x2, tr.y2);
    ctx.stroke();
    ctx.restore();
  }

  // Slash arcs (Katana / Bat)
  for (const arc of world.slashArcs) {
    ctx.save();
    ctx.globalAlpha = arc.life / arc.maxLife;
    ctx.strokeStyle = arc.color;
    ctx.lineWidth = 7;
    ctx.beginPath();
    if (arc.dir >= 0) ctx.arc(arc.x - 14, arc.y, arc.r, -0.9, 0.9);
    else ctx.arc(arc.x + 14, arc.y, arc.r, Math.PI - 0.9, Math.PI + 0.9);
    ctx.stroke();
    ctx.restore();
  }

  // Fighters
  for (const p of world.players) {
    if (p.dead) continue;
    drawFighter(ctx, p, world.elapsedFrames, world.isRedux);
  }

  // Projectiles
  for (const b of world.projectiles) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.vy, b.vx));
    if (b.kind === 'homing') {
      ctx.fillStyle = '#3d4552';
      ctx.fillRect(-10, -4, 18, 8);
      ctx.fillStyle = '#d9432b';
      ctx.beginPath();
      ctx.moveTo(8, -4); ctx.lineTo(14, 0); ctx.lineTo(8, 4); ctx.fill();
    } else if (b.kind === 'arrow') {
      ctx.strokeStyle = '#6f4e37';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(10, 0); ctx.stroke();
      ctx.fillStyle = '#dce8f2';
      ctx.beginPath(); ctx.moveTo(10, -3); ctx.lineTo(16, 0); ctx.lineTo(10, 3); ctx.fill();
    } else if (b.kind === 'knife') {
      ctx.fillStyle = '#d8e4f0';
      ctx.beginPath(); ctx.moveTo(-7, -2.5); ctx.lineTo(10, 0); ctx.lineTo(-7, 2.5); ctx.fill();
    } else {
      ctx.fillStyle = b.color;
      ctx.fillRect(b.kind === 'sniper' ? -18 : -10, -2.2, b.kind === 'sniper' ? 28 : 16, 4.4);
    }
    ctx.restore();
  }

  // Grenades / Time Bombs
  for (const g of world.grenades) {
    ctx.save();
    ctx.translate(g.x, g.y);
    const blink = g.fuse < 20 && Math.floor(g.fuse / 3) % 2 === 0;
    ctx.fillStyle = blink ? '#e84836' : g.kind === 'bomb' ? '#252a33' : '#b83227';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, g.kind === 'bomb' ? 8 : 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = blink ? '#fff' : '#f4c842';
    ctx.fillRect(-1.5, -9, 3, 4);
    ctx.restore();
  }

  // Particles
  for (const p of world.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    if (p.kind === 'ring') {
      const r = p.size * (1.05 - a * 0.65);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 4 * a;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.kind === 'flash') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'shell') {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-3, -1.5, 6, 3);
    } else {
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.restore();
  }

  // Floating Texts
  for (const f of world.floatingTexts) {
    const a = Math.max(0, Math.min(1, f.life / (f.maxLife * 0.5)));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `700 ${Math.round(13 * f.scale)}px Chakra Petch, Noto Sans SC, sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3.5;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  }

  ctx.restore();

  // Falling crate circular ↓ drop-zone indicator (GM1/GM2)
  if (!world.isMenuDemo && !world.isRedux) {
    for (const c of world.crates) {
      if (c.y < 36) {
        ctx.save();
        const cx = Math.max(24, Math.min(w - 24, c.x));
        ctx.beginPath();
        ctx.arc(cx, 26, 15, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(232, 182, 58, 0.35)';
        ctx.fill();
        ctx.strokeStyle = '#f4c842';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('↓', cx, 27);
        ctx.restore();
      }
    }
  }

  // Off-screen player indicator arrows with distance numbers
  if (!world.isMenuDemo) {
    for (const p of world.players) {
      if (p.dead || p.isZombie) continue;
      if (p.x < 10 || p.x > w - 10 || p.y < 10 || p.y > h - 10) {
        const ax = Math.max(28, Math.min(w - 28, p.x));
        const ay = Math.max(30, Math.min(h - 72, p.y));
        const dist = Math.round(Math.hypot(p.x - ax, p.y - ay));
        const ang = Math.atan2(p.y - ay, p.x - ax);
        ctx.save();
        ctx.translate(ax, ay);
        ctx.save();
        ctx.rotate(ang);
        ctx.fillStyle = p.shirt;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(18, 0); ctx.lineTo(-10, -11); ctx.lineTo(-10, 11); ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 9.5px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 2.8;
        ctx.strokeText(String(dist), 0, 18);
        ctx.fillText(String(dist), 0, 18);
        ctx.restore();
      }
    }
  }

  if (!world.isMenuDemo) {
    if (world.data.version === '1') drawCornerHUD_GM1(ctx, world);
    else if (world.isRedux) drawBottomHUD_Redux(ctx, world);
    else drawBottomHUD_GM2(ctx, world);
    drawKillFeed(ctx, world);
  }
}

function drawFighter(ctx, p, frame, isRedux) {
  ctx.save();
  if (p.stealthed) ctx.globalAlpha = 0.16;
  else if (p.invisTimer > 0) ctx.globalAlpha = 0.25;
  else if (p.invulnTimer > 0 && Math.floor(frame / 4) % 2 === 0) ctx.globalAlpha = 0.6;
  ctx.translate(p.x, p.y);
  ctx.scale(p.scale, p.scale);

  if (p.grounded) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 1, 14, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (p.shieldTimer > 0) {
    ctx.strokeStyle = '#5ce1ff';
    ctx.fillStyle = 'rgba(92,225,255,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -28, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (p.jetFuel > 0) {
    ctx.fillStyle = '#5c6470';
    ctx.strokeStyle = '#14171c';
    ctx.lineWidth = 1.8;
    ctx.fillRect(-p.facing * 14 - 4, -36, 9, 20);
    ctx.strokeRect(-p.facing * 14 - 4, -36, 9, 20);
    ctx.fillStyle = '#f0a630';
    ctx.fillRect(-p.facing * 14 - 2, -18 - 14 * (p.jetFuel / 100), 5, 14 * (p.jetFuel / 100));
  }

  const swing = Math.sin(p.walkPhase) * 6;
  ctx.fillStyle = '#1f2329';
  ctx.beginPath(); ctx.ellipse(-5 + swing, -6, 5.5, 6.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(5 - swing, -6, 5.5, 6.5, 0, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = p.hurtFlash > 0 ? '#ffffff' : p.shirt;
  ctx.strokeStyle = '#14171c';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(-12, -34, 24, 25, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = p.hurtFlash > 0 ? '#ffe6e6' : p.color;
  ctx.beginPath();
  ctx.roundRect(-13, -56, 26, 24, 9);
  ctx.fill();
  ctx.stroke();

  const ex = p.facing * 4;
  ctx.fillStyle = '#14171c';
  ctx.fillRect(ex - 4, -46, 3.5, 4.5);
  ctx.fillRect(ex + 3, -46, 3.5, 4.5);

  drawHat(ctx, p.hat, p.facing, p.shirt);

  if (p.umbrellaTimer > 0) {
    ctx.fillStyle = '#d9432b';
    ctx.strokeStyle = '#14171c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.facing * 8, -56, 26, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
  }

  drawWeapon(ctx, p.weapon, p.facing, p.kickAnim, p.isZombie);

  // Stun spinning stars
  if (p.stunTimer > 0) {
    ctx.fillStyle = '#f4c842';
    for (let i = 0; i < 3; i++) {
      const a = frame * 0.25 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 16, -64 + Math.sin(a) * 4, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Overhead name + Redux floating white ammo box
  ctx.font = 'bold 10px Chakra Petch, sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#0e1116';
  ctx.lineWidth = 3;
  ctx.strokeText(p.name, 0, -68);
  ctx.fillStyle = '#fff';
  ctx.fillText(p.name, 0, -68);

  if (isRedux && !p.isZombie) {
    const ammoTxt = p.ammo >= 900 ? '∞' : String(p.ammo);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = '#14171c';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-12, -88, 24, 13);
    ctx.strokeRect(-12, -88, 24, 13);
    ctx.fillStyle = '#14171c';
    ctx.font = 'bold 9.5px JetBrains Mono, monospace';
    ctx.fillText(ammoTxt, 0, -78.5);
  }
  if (p.hitByKnives > 0) {
    ctx.fillStyle = '#ff6f5e';
    ctx.font = 'bold 9px JetBrains Mono, monospace';
    ctx.fillText(`+${p.hitByKnives * 50}% DMG`, 0, isRedux ? -94 : -80);
  }

  ctx.restore();
}

function drawHat(ctx, hatId, facing, shirt) {
  ctx.save();
  ctx.scale(facing, 1);
  ctx.strokeStyle = '#14171c';
  ctx.lineWidth = 1.8;
  const h = hatId % 8;
  if (hatId === 0) { ctx.restore(); return; }
  if (h === 1) {
    ctx.fillStyle = shirt;
    ctx.beginPath(); ctx.arc(0, -53, 13, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f3eee4'; ctx.fillRect(-13, -56, 26, 4); ctx.strokeRect(-13, -56, 26, 4);
  } else if (h === 2) {
    ctx.fillStyle = '#252c36';
    ctx.beginPath(); ctx.arc(0, -53, 12.5, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.fillRect(-2, -55, 20, 4); ctx.strokeRect(-2, -55, 20, 4);
  } else if (h === 3) {
    ctx.fillStyle = '#d93829';
    ctx.beginPath(); ctx.moveTo(-13, -54); ctx.lineTo(-4, -71); ctx.lineTo(13, -54); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(-14, -57, 28, 4.5);
  } else if (h === 4) {
    ctx.fillStyle = '#536251';
    ctx.beginPath(); ctx.arc(0, -54, 14, Math.PI, 0); ctx.fill(); ctx.stroke();
  } else if (h === 5) {
    ctx.fillStyle = '#2d3138';
    ctx.fillRect(-17, -56, 34, 4); ctx.fillRect(-10, -67, 20, 11); ctx.strokeRect(-10, -67, 20, 11);
  } else if (h === 6) {
    ctx.fillStyle = '#f0c243';
    ctx.beginPath(); ctx.moveTo(-12, -54); ctx.lineTo(-10, -66); ctx.lineTo(-3, -59); ctx.lineTo(0, -68); ctx.lineTo(4, -59); ctx.lineTo(11, -66); ctx.lineTo(12, -54); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillStyle = '#3a2c24';
    ctx.beginPath(); ctx.moveTo(-16, -54); ctx.lineTo(0, -68); ctx.lineTo(16, -54); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function drawWeapon(ctx, wep, facing, kick, isZombie) {
  if (isZombie || !wep) return;
  ctx.save();
  ctx.scale(facing, 1);
  ctx.translate(8 - kick * 6, -24);
  ctx.rotate(-kick * 0.25);
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.6;
  const cat = wep.category;
  if (wep.proj === 'katana') {
    ctx.fillStyle = '#593c28'; ctx.fillRect(-4, -2, 10, 4);
    ctx.fillStyle = '#dcebf5'; ctx.fillRect(6, -1.8, 32, 3.6); ctx.strokeRect(6, -1.8, 32, 3.6);
  } else if (wep.proj === 'bat') {
    ctx.fillStyle = '#c4904d'; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(28, -5); ctx.lineTo(28, 5); ctx.lineTo(0, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (cat === 'pistol') {
    ctx.fillStyle = '#39404a'; ctx.fillRect(0, -3, 14, 5); ctx.fillRect(0, 0, 5, 8);
  } else if (cat === 'shotgun') {
    ctx.fillStyle = '#6c4828'; ctx.fillRect(-4, -1, 12, 6);
    ctx.fillStyle = '#2d333c'; ctx.fillRect(6, -4, 24, 5.5); ctx.strokeRect(6, -4, 24, 5.5);
  } else if (cat === 'sniper' || wep.proj === 'arrow') {
    ctx.fillStyle = '#2e3830'; ctx.fillRect(-6, -3, 38, 4.5);
    ctx.fillStyle = '#14171c'; ctx.fillRect(8, -7, 10, 3.5);
  } else if (cat === 'lmg') {
    ctx.fillStyle = '#2c323b'; ctx.fillRect(-2, -5, 32, 10); ctx.strokeRect(-2, -5, 32, 10);
  } else if (cat === 'explosive') {
    ctx.fillStyle = '#485a3a'; ctx.fillRect(-6, -5, 34, 9); ctx.strokeRect(-6, -5, 34, 9);
  } else {
    ctx.fillStyle = '#303640'; ctx.fillRect(-4, -4, 26, 6); ctx.fillRect(8, 2, 4, 8);
  }
  ctx.restore();
}

// GM1: Corner-pinned tilted white cards with streak stars (FLAWLESS / ALMOST)
function drawCornerHUD_GM1(ctx, world) {
  const { w, h } = world;
  const shown = world.players.filter((p) => !p.isZombie).slice(0, 4);
  const positions = shown.length <= 2
    ? [[14, h - 62], [w - 208, h - 62]]
    : [[12, h - 62], [216, h - 62], [w - 410, h - 62], [w - 206, h - 62]];

  shown.forEach((p, i) => {
    const [x, y] = positions[i] || [14 + i * 204, h - 62];
    const cardW = 194;
    ctx.save();
    ctx.translate(x + cardW / 2, y + 26);
    ctx.transform(1, 0, i % 2 === 0 ? -0.1 : 0.1, 1, 0, 0);
    ctx.translate(-cardW / 2, -26);

    // Streak header ribbon
    const streak = p.deaths === 0 ? '★★★ FLAWLESS' : p.deaths === 1 ? '★ ALMOST' : `KO: ${p.kills}`;
    ctx.fillStyle = p.deaths === 0 ? '#d9432b' : '#2f3540';
    ctx.fillRect(6, -12, 112, 14);
    ctx.fillStyle = '#ffe596';
    ctx.font = 'bold 8.5px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(streak, 11, -2);

    ctx.fillStyle = p.dead ? 'rgba(200,200,200,0.45)' : 'rgba(244,242,236,0.94)';
    ctx.strokeStyle = p.shirt;
    ctx.lineWidth = 2.6;
    ctx.fillRect(0, 2, cardW, 48);
    ctx.strokeRect(0, 2, cardW, 48);

    ctx.fillStyle = '#14171c';
    ctx.font = 'bold 12px Chakra Petch, sans-serif';
    ctx.fillText(p.name.slice(0, 12), 10, 19);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c9382e';
    ctx.font = 'bold 14px Chakra Petch, monospace';
    ctx.fillText(world.mode === 4 ? `L${p.gunLevel + 1}` : `♥ ${p.lives}`, cardW - 10, 19);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#404854';
    ctx.font = 'bold 9.5px JetBrains Mono, monospace';
    ctx.fillText((p.weapon?.name || '').slice(0, 14), 10, 34);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#d9721e';
    ctx.fillText(p.ammo >= 900 ? '∞' : `${p.ammo} AMMO`, cardW - 10, 34);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#606875';
    ctx.fillText(world.mode === 2 ? '1-HIT KO' : `● ×${p.nadeAmmo}`, 10, 45);
    ctx.restore();
  });
}

// GM2: Bottom-center tilted light-grey cards
function drawBottomHUD_GM2(ctx, world) {
  const { w, h } = world;
  const shown = world.players.filter((p) => !p.isZombie).slice(0, 4);
  if (!shown.length) return;
  const cardW = Math.min(198, Math.floor((w - 40) / Math.max(2, shown.length) - 10));
  const totalW = shown.length * cardW + (shown.length - 1) * 10;
  let x = (w - totalW) / 2;
  const y = h - 54;

  for (const p of shown) {
    ctx.save();
    ctx.translate(x + cardW / 2, y + 23);
    ctx.transform(1, 0, -0.08, 1, 0, 0);
    ctx.translate(-cardW / 2, -23);
    ctx.fillStyle = p.dead ? 'rgba(60,64,70,0.55)' : 'rgba(226,229,234,0.92)';
    ctx.strokeStyle = p.dead ? '#6c727c' : p.shirt;
    ctx.lineWidth = 2.4;
    ctx.fillRect(0, 0, cardW, 46);
    ctx.strokeRect(0, 0, cardW, 46);

    ctx.fillStyle = '#181c22';
    ctx.font = 'bold 11.5px Chakra Petch, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(p.name.slice(0, 12), 10, 15);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c9382e';
    ctx.fillText((world.mode === 4 || world.mode === 6) ? `LVL ${p.gunLevel + 1}` : `♥ ${p.lives}`, cardW - 10, 15);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#3d4552';
    ctx.font = 'bold 9.5px JetBrains Mono, monospace';
    ctx.fillText((p.weapon?.name || '').slice(0, 13), 10, 30);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#d9721e';
    ctx.fillText(p.ammo >= 900 ? '∞' : p.ammo, cardW - 10, 30);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#555d69';
    ctx.fillText(world.mode === 2 ? '1-HIT KO' : `● ×${p.nadeAmmo}`, 10, 41);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#2d8a5e';
    ctx.fillText(`K:${p.kills}`, cardW - 10, 41);
    ctx.restore();
    x += cardW + 10;
  }
}

// Redux: Bottom-center clean white/steel cards w/ portrait swatch, ♥ lives, wide green HP bar, thin amber Special bar
function drawBottomHUD_Redux(ctx, world) {
  const { w, h } = world;
  const shown = world.players.filter((p) => !p.isZombie).slice(0, 4);
  if (!shown.length) return;
  const cardW = Math.min(208, Math.floor((w - 40) / Math.max(2, shown.length) - 10));
  const totalW = shown.length * cardW + (shown.length - 1) * 10;
  let x = (w - totalW) / 2;
  const y = h - 54;

  for (const p of shown) {
    ctx.save();
    ctx.fillStyle = p.dead ? 'rgba(30,34,40,0.6)' : 'rgba(248,247,244,0.95)';
    ctx.strokeStyle = p.dead ? 'rgba(255,255,255,0.16)' : p.shirt;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, 46, 5);
    ctx.fill();
    ctx.stroke();

    // Portrait swatch
    ctx.fillStyle = p.shirt;
    ctx.fillRect(x + 7, y + 7, 26, 32);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x + 20, y + 18, 9, 0, Math.PI * 2);
    ctx.fill();

    // Name & Lives/Flags
    ctx.fillStyle = p.dead ? '#6c727c' : '#14171c';
    ctx.font = 'bold 11.5px Chakra Petch, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(p.name.slice(0, 12), x + 40, y + 15);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c9382e';
    ctx.fillText(world.isDomination ? `⚑ ${p.flagsCaptured}/${world.pointsToWin}` : `${p.lives} ♥`, x + cardW - 9, y + 15);

    // Wide green HP bar
    const barW = cardW - 49;
    ctx.fillStyle = '#cfd4dc';
    ctx.fillRect(x + 40, y + 21, barW, 11);
    const hpPct = Math.max(0, Math.min(1, p.hp / p.maxHp));
    ctx.fillStyle = hpPct > 0.5 ? '#3da66b' : hpPct > 0.25 ? '#e89a2c' : '#d93829';
    ctx.fillRect(x + 40, y + 21, barW * hpPct, 11);

    // Thin amber Special (X) readiness bar
    ctx.fillStyle = '#dde1e7';
    ctx.fillRect(x + 40, y + 35, barW, 4.5);
    const spReady = p.specialMax > 0 ? 1 - Math.max(0, p.specialCooldown) / p.specialMax : 1;
    ctx.fillStyle = spReady >= 0.99 ? '#e89a2c' : '#8590a0';
    ctx.fillRect(x + 40, y + 35, barW * spReady, 4.5);
    ctx.restore();
    x += cardW + 10;
  }
}

function drawKillFeed(ctx, world) {
  let ky = 44;
  for (const k of world.killFeed) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, k.life / 40);
    ctx.font = 'bold 11px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(14,17,22,0.72)';
    const tw = ctx.measureText(k.text).width + 12;
    ctx.fillRect(10, ky - 11, tw, 17);
    ctx.fillStyle = '#f3eee4';
    ctx.fillText(k.text, 16, ky + 1);
    ctx.restore();
    ky += 20;
  }
}

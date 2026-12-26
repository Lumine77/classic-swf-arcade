/**
 * Authentic 2.5D Orthographic Boxhead Renderer & Entity Helpers
 * Reproduces Sean Cooper's iconic boxy block characters (Bambo, Bon, Bind, Bert,
 * Classic Green Hero, Zombies, Red Horned Devils), Barrels, Pickup Crates,
 * Fake Walls, Claymores, C4 ChargePacks, Explosions, Blood Decals, and HUD.
 */

export function drawBoxheadCharacter(ctx, ent) {
  const { x, y, angle, walkPhase, hitFlash, recoil, type, skin, weaponId, firingTimer, dying, deadTimer } = ent;
  ctx.save();
  ctx.translate(x, y);

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, 3, type === 'devil' ? 13 : 10, type === 'devil' ? 7 : 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Knockback / death tilt
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const facingSide = Math.abs(cosA) > 0.4;
  const facingBack = sinA < -0.35;

  if (dying) {
    const t = Math.min(1, deadTimer / 18);
    ctx.rotate((cosA >= 0 ? -1 : 1) * t * 1.45);
    ctx.translate(0, t * 6);
    ctx.globalAlpha = Math.max(0.25, 1 - Math.max(0, (deadTimer - 20) / 30));
  } else if (recoil > 0) {
    ctx.rotate((cosA >= 0 ? -1 : 1) * recoil * 0.25);
  }

  const scale = type === 'devil' ? 1.24 : 1.0;
  ctx.scale(scale, scale);

  const stride = Math.sin(walkPhase) * 3.5;

  // Palette per entity type
  let shirt, pants, headCol, hairCol, headband, hat, bowtie, vest;
  if (type === 'zombie') {
    shirt = '#d8dad5';
    pants = '#626660';
    headCol = '#202220';
    hairCol = '#141514';
  } else if (type === 'devil') {
    shirt = '#a81812';
    pants = '#5e0e0b';
    headCol = '#cc2218';
    hairCol = '#400806';
  } else {
    shirt = skin.shirt;
    pants = skin.pants;
    headCol = skin.skin;
    hairCol = skin.hair;
    headband = skin.headband;
    hat = skin.hat;
    bowtie = skin.bowtie;
    vest = skin.vest;
  }

  if (hitFlash > 0) {
    shirt = '#ffdddd';
    headCol = '#ffffff';
  }

  // Legs (animated blocky boots)
  ctx.fillStyle = pants;
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.2;
  ctx.fillRect(-5, -4 + stride * 0.5, 4.5, 8);
  ctx.strokeRect(-5, -4 + stride * 0.5, 4.5, 8);
  ctx.fillRect(0.5, -4 - stride * 0.5, 4.5, 8);
  ctx.strokeRect(0.5, -4 - stride * 0.5, 4.5, 8);

  // Blocky 2.5D Torso
  const torsoW = facingSide ? 11 : 13;
  const torsoH = 12;
  ctx.fillStyle = shirt;
  ctx.fillRect(-torsoW / 2, -16, torsoW, torsoH);
  ctx.strokeRect(-torsoW / 2, -16, torsoW, torsoH);

  // Subtle side shading on box torso
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(torsoW / 2 - 3, -16, 3, torsoH);

  // Bind tuxedo white shirt & bowtie
  if (vest && !facingBack) {
    ctx.fillStyle = vest;
    ctx.beginPath();
    ctx.moveTo(-2.5, -16);
    ctx.lineTo(2.5, -16);
    ctx.lineTo(0, -8);
    ctx.closePath();
    ctx.fill();
    if (bowtie) {
      ctx.fillStyle = bowtie;
      ctx.fillRect(-2.5, -15, 5, 2);
    }
  }

  // Zombie outstretched arms
  if (type === 'zombie' || type === 'devil') {
    const armLen = type === 'devil' ? 11 : 10;
    const ax = cosA * armLen;
    const ay = sinA * armLen * 0.72 - 12;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4.4;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(-3 * sinA, -12);
    ctx.lineTo(ax - 3 * sinA, ay);
    ctx.moveTo(3 * sinA, -12);
    ctx.lineTo(ax + 3 * sinA, ay);
    ctx.stroke();

    ctx.strokeStyle = type === 'devil' ? '#cc2218' : '#b8bcb4';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-3 * sinA, -12);
    ctx.lineTo(ax - 3 * sinA, ay);
    ctx.moveTo(3 * sinA, -12);
    ctx.lineTo(ax + 3 * sinA, ay);
    ctx.stroke();

    // Devil fireball glow when charging
    if (type === 'devil' && ent.charging > 0) {
      ctx.fillStyle = `rgba(255, ${120 + Math.sin(ent.charging * 0.6) * 80}, 20, 0.85)`;
      ctx.beginPath();
      ctx.arc(ax, ay, 4 + Math.sin(ent.charging * 0.5) * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Player aiming arm & iconic weapon silhouette
    drawPlayerWeapon(ctx, angle, weaponId, firingTimer, headCol);
  }

  // Blocky 2.5D Cube Head (Boxhead signature!)
  const hw = 13;
  const hh = 12;
  const hy = -28;
  // Front face
  ctx.fillStyle = headCol;
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.25;
  ctx.fillRect(-hw / 2, hy, hw, hh);
  ctx.strokeRect(-hw / 2, hy, hw, hh);

  // Top face of cube head (hair or helmet)
  ctx.fillStyle = hat || hairCol;
  ctx.fillRect(-hw / 2, hy - 3, hw, 4.5);
  ctx.strokeRect(-hw / 2, hy - 3, hw, 4.5);

  // Side shade on head
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(hw / 2 - 2.5, hy, 2.5, hh);

  // Headband (Bambo / Classic Hero)
  if (headband) {
    ctx.fillStyle = headband;
    ctx.fillRect(-hw / 2, hy + 1.5, hw, 2.6);
  }

  // Eyes (only when not facing straight away)
  if (!facingBack) {
    const ex = cosA * 2.5;
    ctx.fillStyle = type === 'devil' ? '#ffee33' : type === 'zombie' ? '#cc2222' : '#161616';
    ctx.fillRect(ex - 3.2, hy + 5.2, 2, 2.2);
    ctx.fillRect(ex + 1.2, hy + 5.2, 2, 2.2);
  }

  // Devil horns!
  if (type === 'devil') {
    ctx.fillStyle = '#f2e0c0';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-6, hy - 2);
    ctx.lineTo(-10, hy - 9);
    ctx.lineTo(-2.5, hy - 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6, hy - 2);
    ctx.lineTo(10, hy - 9);
    ctx.lineTo(2.5, hy - 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawPlayerWeapon(ctx, angle, weaponId, firingTimer, skinCol) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle) * 0.78;
  const shoulderY = -12;

  let len = 12;
  let thick = 2.6;
  let col = '#2a2a2e';
  if (weaponId === 'uzi') { len = 13; thick = 3.2; col = '#202226'; }
  else if (weaponId === 'shotgun') { len = 16; thick = 3.2; col = '#5a3a22'; }
  else if (weaponId === 'rocket') { len = 18; thick = 5.0; col = '#445a33'; }
  else if (weaponId === 'railgun') { len = 19; thick = 3.8; col = '#3c78b8'; }
  else if (weaponId === 'grenade' || weaponId === 'barrel' || weaponId === 'fakewall' || weaponId === 'mine' || weaponId === 'chargepack') {
    len = 9; thick = 3; col = '#444';
  }

  const endX = dx * len;
  const endY = shoulderY + dy * len;

  // Hand
  ctx.fillStyle = skinCol;
  ctx.beginPath();
  ctx.arc(dx * 6, shoulderY + dy * 6, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Barrel/gun body
  ctx.strokeStyle = '#0e0e0e';
  ctx.lineWidth = thick + 1.4;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(dx * 3, shoulderY + dy * 3);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  ctx.strokeStyle = col;
  ctx.lineWidth = thick;
  ctx.beginPath();
  ctx.moveTo(dx * 3, shoulderY + dy * 3);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  // Muzzle flash
  if (firingTimer > 0 && ['pistol', 'uzi', 'shotgun', 'rocket', 'railgun'].includes(weaponId)) {
    const mx = dx * (len + 4);
    const my = shoulderY + dy * (len + 4);
    ctx.save();
    ctx.translate(mx, my);
    ctx.fillStyle = weaponId === 'railgun' ? '#7fe0ff' : '#fff08a';
    ctx.beginPath();
    ctx.arc(0, 0, weaponId === 'shotgun' ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawBarrel(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 11, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cylinder body (iconic grey & crimson stripe explosive barrel)
  ctx.fillStyle = b.flash > 0 ? '#fff' : '#858585';
  ctx.strokeStyle = '#1b1b1b';
  ctx.lineWidth = 1.4;
  ctx.fillRect(-9, -18, 18, 20);
  ctx.strokeRect(-9, -18, 18, 20);

  // Red explosive middle band
  ctx.fillStyle = b.flash > 0 ? '#ffe070' : '#cc2218';
  ctx.fillRect(-8.5, -12, 17, 7);

  // Top ellipse rim
  ctx.fillStyle = '#a4a4a4';
  ctx.beginPath();
  ctx.ellipse(0, -18, 9, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner cap
  ctx.fillStyle = '#555';
  ctx.beginPath();
  ctx.ellipse(3, -18.5, 2, 1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawFakeWall(ctx, w) {
  ctx.save();
  ctx.translate(w.x, w.y);
  const dmgRatio = Math.max(0, w.hp / w.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(-13, -10, 28, 24);
  // 2.5D grey/beige block
  ctx.fillStyle = w.flash > 0 ? '#fff' : '#7f786d';
  ctx.strokeStyle = '#1c1916';
  ctx.lineWidth = 1.5;
  ctx.fillRect(-14, -14, 28, 26);
  ctx.strokeRect(-14, -14, 28, 26);
  // Top highlight face
  ctx.fillStyle = w.flash > 0 ? '#fff' : '#aba396';
  ctx.fillRect(-14, -22, 28, 12);
  ctx.strokeRect(-14, -22, 28, 12);
  // Crack lines when damaged
  if (dmgRatio < 0.7) {
    ctx.strokeStyle = '#2d241f';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-8, -16);
    ctx.lineTo(0, -11);
    ctx.lineTo(6, -15);
    if (dmgRatio < 0.4) {
      ctx.moveTo(-4, -8);
      ctx.lineTo(5, 4);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function drawPickupBox(ctx, p, tick) {
  const bob = Math.sin(tick * 0.1 + p.x) * 2;
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.ellipse(0, 5 - bob, 11, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Iconic red isometric Boxhead pickup crate with white cross/question
  ctx.fillStyle = '#c81f17';
  ctx.strokeStyle = '#180808';
  ctx.lineWidth = 1.5;
  ctx.fillRect(-10, -12, 20, 15);
  ctx.strokeRect(-10, -12, 20, 15);
  ctx.fillStyle = '#eb3b2e';
  ctx.fillRect(-10, -17, 20, 7);
  ctx.strokeRect(-10, -17, 20, 7);
  // White badge stripe
  ctx.fillStyle = '#fff';
  ctx.fillRect(-2, -10, 4, 10);
  ctx.fillRect(-5, -7, 10, 4);
  ctx.restore();
}

export function drawMine(ctx, m, tick) {
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.fillStyle = '#333b2e';
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 7, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Blinking armed LED
  const blink = m.armed && ((tick >> 3) & 1);
  ctx.fillStyle = blink ? '#ff2a1a' : '#5a1210';
  ctx.beginPath();
  ctx.arc(0, -1, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawChargePack(ctx, c, tick) {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.fillStyle = '#c4a668';
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.2;
  ctx.fillRect(-6, -4, 12, 8);
  ctx.strokeRect(-6, -4, 12, 8);
  ctx.fillStyle = '#333';
  ctx.fillRect(-2, -3, 4, 6);
  ctx.fillStyle = ((tick >> 2) & 1) ? '#00ff55' : '#084a1e';
  ctx.fillRect(-1, -1.5, 2, 2);
  ctx.restore();
}

/**
 * Draw authentic Sean Cooper top-center Score + Circular Multiplier Arc Gauge
 */
export function drawClassicScoreHud(ctx, canvasW, { score, multiplier, multTimer, multMaxTimer, digits, mode, p1Frags, p2Frags, dmTarget }) {
  ctx.save();
  if (mode === 'deathmatch') {
    // Death Match top frag scoreboard
    ctx.fillStyle = 'rgba(0,0,0,0.68)';
    ctx.fillRect(canvasW / 2 - 145, 6, 290, 32);
    ctx.strokeStyle = '#f4c828';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(canvasW / 2 - 145, 6, 290, 32);
    ctx.font = 'bold 16px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6fe892';
    ctx.fillText(`P1: ${p1Frags}`, canvasW / 2 - 80, 28);
    ctx.fillStyle = '#f4c828';
    ctx.fillText(`FIRST TO ${dmTarget}`, canvasW / 2, 28);
    ctx.fillStyle = '#ff7961';
    ctx.fillText(`P2: ${p2Frags}`, canvasW / 2 + 80, 28);
    ctx.restore();
    return;
  }

  const scoreStr = String(Math.floor(score)).padStart(digits, '0');
  const cx = canvasW / 2;

  // White outlined bold score (11 digits for v3/v4, 12 digits for v5)
  ctx.font = '900 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#000';
  ctx.strokeText(scoreStr, cx - 26, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(scoreStr, cx - 26, 28);

  // Iconic Circular Multiplier Gauge with orbiting red timer dot
  const gx = cx + 106;
  const gy = 22;
  const r = 15;
  ctx.fillStyle = 'rgba(16, 14, 14, 0.78)';
  ctx.beginPath();
  ctx.arc(gx, gy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#555';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(gx, gy, r, 0, Math.PI * 2);
  ctx.stroke();

  const ratio = multiplier > 1 && multMaxTimer > 0 ? Math.max(0, Math.min(1, multTimer / multMaxTimer)) : 0;
  if (ratio > 0) {
    const startA = -Math.PI / 2;
    const endA = startA + Math.PI * 2 * ratio;
    ctx.strokeStyle = '#e53928';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(gx, gy, r, startA, endA);
    ctx.stroke();

    // Red timer dot on arc tip
    ctx.fillStyle = '#ff3828';
    ctx.beginPath();
    ctx.arc(gx + Math.cos(endA) * r, gy + Math.sin(endA) * r, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.font = '900 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = multiplier > 1 ? '#f4c828' : '#ffffff';
  ctx.fillText(`x${Math.max(1, multiplier)}`, gx, gy + 0.5);
  ctx.restore();
}

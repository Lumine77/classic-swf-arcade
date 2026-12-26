// Dad 'n Me 2.5D Canvas renderer: seamless 15,200px neighborhood strips,
// Dan Paladin unmasked sprite atlases, Y-depth sorting, dynamic shadows,
// Jeep intro, particles, and authentic comic HUD.

import { CHECKPOINTS, WORLD_CONSTANTS } from './combat.js';

const STATE_FALLBACKS = {
  punch1_1: ['punch1_1', 'punch1', 'stand'],
  punch1_2: ['punch1_2', 'punch1', 'stand'],
  punch1_3: ['punch1_3', 'punch1', 'stand'],
  punch1_4: ['punch1_4', 'punch1_3', 'punch1', 'stand'],
  punch2_1: ['punch2_1', 'punch2', 'stand'],
  punch2_2: ['punch2_2', 'punch2', 'stand'],
  punch2_3: ['punch2_3', 'punch2', 'stand'],
  knife1: ['knife1', 'punch2_1', 'punch1_1', 'stand'],
  knife2: ['knife2', 'knife1', 'punch1_3', 'stand'],
  jugglehit1: ['jugglehit1', 'uppercut', 'punch2_1', 'stand'],
  jugglehit2: ['jugglehit2', 'uppercut', 'punch2_2', 'stand'],
  jugglehit3: ['jugglehit3', 'uppercut', 'punch2_3', 'stand'],
  uppercut: ['uppercut', 'punch2_3', 'stand'],
  dashslam: ['dashslam', 'dash', 'walk', 'stand'],
  dashpunch: ['dashpunch', 'dash', 'punch1_1', 'stand'],
  crazy: ['crazy', 'dashpunch', 'punch2_1', 'stand'],
  stomp: ['stomp', 'punch2_1', 'stand'],
  grab: ['grab', 'stand'],
  grabhit1: ['grabhit1', 'punch1_1', 'grab', 'stand'],
  grabhit2: ['grabhit2', 'punch1_2', 'grab', 'stand'],
  throw: ['throw', 'punch1_4', 'stand'],
  throw2: ['throw2', 'punch2_3', 'stand'],
  pickup_item: ['pickup_item', 'grab', 'stand'],
  throw_item: ['throw_item', 'throw', 'stand'],
  powerup: ['uppercut', 'stand'],
  flinch1: ['flinch1', 'hit1', 'stand'],
  hit1: ['hit1', 'stand'],
  hit2: ['hit2', 'hit1', 'stand'],
  hit3: ['hit3', 'hit1', 'stand'],
  hitground1: ['hitground1', 'bounce1', 'juggle1', 'hit1', 'stand'],
  bounce1: ['bounce1', 'juggle1', 'hit1', 'stand'],
  bounce2: ['bounce2', 'juggle1', 'hit1', 'stand'],
  juggle1: ['juggle1', 'hit1', 'stand'],
  grabbed: ['grabbed', 'hit1', 'stand'],
  thrown: ['thrown', 'juggle1', 'stand'],
  thrown2: ['thrown2', 'juggle1', 'stand'],
  sandbox: ['sandbox', 'stand'],
  sandboxcry: ['sandboxcry', 'sandbox', 'stand'],
  swing: ['swing', 'stand'],
  wait: ['wait', 'stand'],
  intro: ['intro', 'stand'],
  atv: ['atv', 'walk', 'stand'],
  jamesshoot: ['jamesshoot', 'punch1', 'stand'],
  gunshot: ['jamesshoot', 'punch1', 'stand'],
  reload: ['reload', 'stand'],
  frenzied: ['frenzied', 'hit1', 'stand'],
  frenzy: ['frenzy', 'crazy', 'punch2', 'stand'],
  dash: ['dash', 'walk', 'stand'],
  walk: ['walk', 'stand'],
  stand: ['stand'],
};

function resolveAnimFrames(atlasDef, entityState, animGroup = null) {
  if (!atlasDef) return null;
  const map = animGroup ? (atlasDef.anims?.[animGroup] || {}) : (atlasDef.anims || {});
  const candidates = STATE_FALLBACKS[entityState] || [entityState, 'stand'];
  for (const name of candidates) {
    if (map[name] && map[name].length > 0) return map[name];
  }
  const keys = Object.keys(map);
  return keys.length ? map[keys[0]] : null;
}

export class DadNMeRenderer {
  constructor(canvas, assets, data) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.assets = assets;
    this.data = data;
    this.tintCanvas = document.createElement('canvas');
    this.tintCanvas.width = 256;
    this.tintCanvas.height = 256;
    this.tintCtx = this.tintCanvas.getContext('2d');
  }

  drawFrame(state) {
    const ctx = this.ctx;
    const W = WORLD_CONSTANTS.WIDTH;
    const H = WORLD_CONSTANTS.HEIGHT;
    const camX = state.camX;
    const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 2 : 0;
    const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 2 : 0;

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    // 1. Parallax sky/clouds/distant skyline
    const pbg = this.assets.parallaxBg;
    if (pbg) {
      const px = -((camX * 0.14) % pbg.width);
      let drawX = px;
      while (drawX > 0) drawX -= pbg.width;
      for (; drawX < W; drawX += pbg.width) {
        ctx.drawImage(pbg, Math.floor(drawX), 0);
      }
    } else {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#6bb8eb');
      sky.addColorStop(1, '#c8e9fb');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.translate(Math.round(shakeX), Math.round(shakeY));

    // 2. Seamless stage strips covering world x0..x0+stripW*numStrips
    const wd = this.data.world;
    const visStart = Math.max(0, Math.floor((camX - wd.x0) / wd.stripW));
    const visEnd = Math.min(wd.numStrips - 1, Math.floor((camX + W - wd.x0) / wd.stripW));
    for (let i = visStart; i <= visEnd; i++) {
      const img = this.assets.strips[i];
      if (!img) continue;
      const sx = wd.x0 + i * wd.stripW - camX;
      ctx.drawImage(img, Math.round(sx), Math.round(wd.y0));
    }

    // 3. Sandbox visual overlay when crushed or intact
    this.drawSandboxFeatures(ctx, state, camX);

    // 4. Medkit pickup at WRX finale
    if (state.medkitActive && !state.medkitTaken) {
      const mx = WORLD_CONSTANTS.MEDKIT.x - camX;
      if (mx > -80 && mx < W + 80) {
        this.drawMedkit(ctx, mx, WORLD_CONSTANTS.MEDKIT.y, state.tick);
      }
    }

    // 5. Collect Y-sorted render list
    const list = [];

    // Static props from SWF (skip tiny collision rectangles / huge unscaled masks)
    const propMeta = this.data.atlases.props.frames;
    const SKIP_STATIC = new Set(['drugmart', 'drugmart_left', 'ghetto1', 'ghetto1_left', 'ghetto2', 'ghetto2_left', 'ghetto3', 'wrx_left', 'wrx_right', 'fence1', 'sandcastle']);
    for (const sp of this.data.staticProps) {
      if (SKIP_STATIC.has(sp.name)) continue;
      const sx = sp.x - camX;
      if (sx < -420 || sx > W + 420) continue;
      if (!propMeta[sp.sprite]) continue;
      list.push({ type: 'static', y: sp.y, sp });
    }

    // Interactive objects (trash cans, propane tanks, lawnmower, pelican, balls)
    for (const obj of state.objects) {
      if (!obj.active) continue;
      if (obj.heldBy) continue;
      const sx = obj.x - camX;
      if (sx < -160 || sx > W + 160) continue;
      list.push({ type: 'obj', y: obj.y, obj });
    }

    // Dad's Jeep during intro sequence
    if (state.jeep.active) {
      list.push({ type: 'jeep', y: state.jeep.y, jeep: state.jeep });
    }

    // Enemies
    for (const k of state.kids) {
      if (!k.alive && k.removeTimer <= 0) continue;
      list.push({ type: 'kid', y: k.y, k });
    }

    // Player
    if (state.player.alive) {
      list.push({ type: 'player', y: state.player.y, p: state.player });
    }

    // Darts / projectiles
    for (const d of state.darts) {
      list.push({ type: 'dart', y: d.y, d });
    }

    // UPS truck hazard in CP4
    if (state.upsTruck.active) {
      list.push({ type: 'ups', y: state.upsTruck.y, t: state.upsTruck });
    }

    list.sort((a, b) => a.y - b.y);

    // 6. Shadows pass first so bodies sit cleanly on top
    for (const it of list) {
      if (it.type === 'player') this.drawShadow(ctx, it.p.x - camX, it.p.y, it.p.z, 34);
      else if (it.type === 'kid') this.drawShadow(ctx, it.k.x - camX, it.k.y, it.k.z, it.k.atv ? 56 : it.k.isBoss ? 44 : 28);
      else if (it.type === 'obj') this.drawShadow(ctx, it.obj.x - camX, it.obj.y, it.obj.z, it.obj.w * 0.55);
      else if (it.type === 'dart') this.drawShadow(ctx, it.d.x - camX, it.d.y, it.d.z, 10);
    }

    // 7. Depth-sorted entities pass
    for (const it of list) {
      if (it.type === 'static') this.drawPropSprite(ctx, it.sp.sprite, it.sp.x - camX, it.sp.y, it.sp.sx < 0 ? -1 : 1, 0, 1);
      else if (it.type === 'obj') this.drawObject(ctx, it.obj, camX);
      else if (it.type === 'jeep') this.drawJeep(ctx, it.jeep, camX);
      else if (it.type === 'kid') this.drawKid(ctx, it.k, camX, state.tick);
      else if (it.type === 'player') this.drawPlayer(ctx, it.p, camX, state.tick);
      else if (it.type === 'dart') this.drawDart(ctx, it.d, camX);
      else if (it.type === 'ups') this.drawUpsTruck(ctx, it.t, camX);
    }

    // 8. Particles / impact starbursts / flames / rage smoke
    this.drawParticles(ctx, state.particles, camX);

    // 9. Screen flash on explosion / rage pop
    if (state.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 224, 150, ${state.flashAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();

    // 10. Authentic comic HUD (only during play / pause)
    if (state.mode === 'playing' || state.mode === 'paused') {
      this.drawHUD(ctx, state);
    }
  }

  drawSandboxFeatures(ctx, state, camX) {
    const sc = WORLD_CONSTANTS.SANDCASTLE;
    const sx = sc.x - camX;
    if (sx < -180 || sx > WORLD_CONSTANTS.WIDTH + 180) return;
    const sandFrame = this.data.atlases.props.frames['st_1704'];
    if (state.sandcastleCrushed) {
      ctx.save();
      ctx.fillStyle = '#c9a66b';
      ctx.strokeStyle = '#5c4324';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(sx, sc.y + 4, 38, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (sandFrame) {
      this.drawPropSprite(ctx, 'st_1704', sx, sc.y, 1, 0, 1);
    }
  }

  drawMedkit(ctx, mx, my, tick) {
    const bob = Math.sin(tick * 0.14) * 4;
    this.drawShadow(ctx, mx, my, bob, 20);
    const hasSprite = this.data.atlases.props.frames['medkit'];
    if (hasSprite) {
      this.drawPropSprite(ctx, 'medkit', mx, my + bob, 1, 0, 1);
    } else {
      ctx.save();
      ctx.translate(mx, my - 18 + bob);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#1b0f0a';
      ctx.lineWidth = 2;
      ctx.fillRect(-16, -12, 32, 24);
      ctx.strokeRect(-16, -12, 32, 24);
      ctx.fillStyle = '#d92b2b';
      ctx.fillRect(-4, -8, 8, 16);
      ctx.fillRect(-8, -4, 16, 8);
      ctx.restore();
    }
  }

  drawShadow(ctx, sx, sy, z, rad) {
    const scale = Math.max(0.15, 1 + z * 0.0025);
    ctx.save();
    ctx.fillStyle = 'rgba(18, 14, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2, rad * scale, Math.max(4, rad * 0.32 * scale), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawPropSprite(ctx, key, sx, sy, facing, rot, alpha = 1) {
    const f = this.data.atlases.props.frames[key];
    const img = this.assets.propsAtlas;
    if (!f || !img) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy);
    if (rot) ctx.rotate(rot);
    if (facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(img, f.x, f.y, f.w, f.h, -f.ox, -f.oy, f.w, f.h);
    ctx.restore();
  }

  drawObject(ctx, obj, camX) {
    const sx = obj.x - camX;
    const sy = obj.y + obj.z;
    if (obj.kind === 'soccerball') {
      ctx.save();
      ctx.translate(sx, sy - 16);
      ctx.rotate(obj.rot);
      ctx.fillStyle = '#f8f8f5';
      ctx.strokeStyle = '#140f0c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1b1b1b';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * 5.5, Math.sin(a) * 5.5);
        else ctx.lineTo(Math.cos(a) * 5.5, Math.sin(a) * 5.5);
      }
      ctx.closePath();
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 12.5, Math.sin(a) * 12.5, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    const f = this.data.atlases.props.frames[obj.kind];
    if (f && this.assets.propsAtlas) {
      let extraRot = obj.rot;
      if (obj.kind === 'pelican' && obj.bounceTimer > 0) {
        extraRot = Math.sin(obj.bounceTimer * 0.7) * 0.35;
      }
      this.drawPropSprite(ctx, obj.kind, sx, sy, 1, extraRot, 1);
    } else {
      ctx.save();
      ctx.translate(sx, sy - obj.h / 2);
      ctx.rotate(obj.rot);
      ctx.fillStyle = obj.kind === 'propane' ? '#e53935' : obj.kind === 'mower' ? '#d84315' : obj.kind === 'bball' ? '#ef6c00' : '#43a047';
      ctx.strokeStyle = '#140f0c';
      ctx.lineWidth = 2;
      ctx.fillRect(-obj.w / 2, -obj.h / 2, obj.w, obj.h);
      ctx.strokeRect(-obj.w / 2, -obj.h / 2, obj.w, obj.h);
      ctx.restore();
    }
  }

  drawJeep(ctx, jeep, camX) {
    const sx = jeep.x - camX;
    if (this.data.atlases.props.frames['dad_jeep']) {
      this.drawPropSprite(ctx, 'dad_jeep', sx, jeep.y + Math.sin(jeep.tick * 0.8) * 1.4, 1, 0, 1);
      return;
    }
    ctx.save();
    ctx.translate(sx, jeep.y);
    ctx.fillStyle = '#4e5b31';
    ctx.strokeStyle = '#1b0f0a';
    ctx.lineWidth = 3;
    ctx.fillRect(-115, -88, 230, 62);
    ctx.strokeRect(-115, -88, 230, 62);
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(-68, -18, 24, 0, Math.PI * 2);
    ctx.arc(68, -18, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2e8cf';
    ctx.fillRect(-20, -48, 42, 16);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DEAD', 1, -36);
    ctx.restore();
  }

  drawUpsTruck(ctx, t, camX) {
    const sx = t.x - camX;
    ctx.save();
    ctx.translate(sx, t.y);
    ctx.fillStyle = '#5c3c24';
    ctx.strokeStyle = '#1b0f0a';
    ctx.lineWidth = 3;
    ctx.fillRect(-72, -110, 144, 92);
    ctx.strokeRect(-72, -110, 144, 92);
    ctx.fillStyle = '#e0a92d';
    ctx.font = 'bold 28px Chakra Petch, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('UPS', 0, -56);
    ctx.fillStyle = '#1e1e1e';
    ctx.beginPath();
    ctx.arc(-44, -12, 16, 0, Math.PI * 2);
    ctx.arc(44, -12, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawPlayer(ctx, p, camX, tick) {
    const sx = p.x - camX;
    const sy = p.y + p.z;
    const isRage = p.rage >= p.rageGoal;

    // Fiery orange aura behind Me when at full RAGE
    if (isRage) {
      ctx.save();
      const pulse = 1 + Math.sin(tick * 0.5) * 0.14;
      const grd = ctx.createRadialGradient(sx, sy - 46, 8, sx, sy - 46, 56 * pulse);
      grd.addColorStop(0, 'rgba(255, 198, 66, 0.55)');
      grd.addColorStop(0.55, 'rgba(229, 76, 36, 0.28)');
      grd.addColorStop(1, 'rgba(229, 76, 36, 0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(sx, sy - 46, 56 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const keys = resolveAnimFrames(this.data.atlases.dude, p.state);
    const frameKey = keys ? keys[Math.floor(p.animTick / 3) % keys.length] : null;
    const f = frameKey ? this.data.atlases.dude.frames[frameKey] : null;

    if (f && this.assets.dudeAtlas) {
      ctx.save();
      ctx.translate(sx, sy);
      if (p.rot) ctx.rotate(p.rot);
      if (p.facing < 0) ctx.scale(-1, 1);
      if (p.invulnFlash > 0 && p.invulnFlash % 2 === 0) ctx.globalAlpha = 0.6;
      ctx.drawImage(this.assets.dudeAtlas, f.x, f.y, f.w, f.h, -f.ox, -f.oy, f.w, f.h);
      ctx.restore();
    }

    // Draw held object over Me's head
    if (p.item) {
      const fObj = this.data.atlases.props.frames[p.item.kind];
      if (fObj && this.assets.propsAtlas) {
        this.drawPropSprite(ctx, p.item.kind, sx + p.facing * 8, sy - 86, p.facing, 0, 1);
      }
    }
  }

  drawKid(ctx, k, camX, tick) {
    const sx = k.x - camX;
    const sy = k.y + k.z;
    const alpha = k.alive ? 1 : Math.max(0, k.removeTimer / 22);
    const group = k.kind;
    const keys = resolveAnimFrames(this.data.atlases.enemies, k.state, group);
    const frameKey = keys ? keys[Math.floor(k.animTick / 4) % keys.length] : null;
    const f = frameKey ? this.data.atlases.enemies.frames[frameKey] : null;

    if (f && this.assets.enemiesAtlas) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(sx, sy);
      if (k.rot) ctx.rotate(k.rot);
      if (k.facing < 0) ctx.scale(-1, 1);
      if (k.flashTick > 0) ctx.filter = 'brightness(1.7)';
      if (k.isBoss === 2 && k.state === 'crazy') {
        ctx.shadowColor = '#ff9800';
        ctx.shadowBlur = 16;
      }
      ctx.drawImage(this.assets.enemiesAtlas, f.x, f.y, f.w, f.h, -f.ox, -f.oy, f.w, f.h);
      ctx.restore();
    }

    // Boss telegraph exclamation / reload badge
    if (k.isBoss === 2 && k.reloading > 0) {
      ctx.save();
      ctx.fillStyle = '#ffdf5e';
      ctx.strokeStyle = '#1b0f0a';
      ctx.lineWidth = 3;
      ctx.font = 'bold 12px Chakra Petch, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('RELOAD!', sx, sy - 110);
      ctx.fillText('RELOAD!', sx, sy - 110);
      ctx.restore();
    }
    if (k.kidType === 5 && k.state === 'jamesshoot') {
      ctx.save();
      ctx.fillStyle = '#ff6b4a';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', sx, sy - 92 - Math.sin(tick * 0.4) * 3);
      ctx.restore();
    }
  }

  drawDart(ctx, d, camX) {
    const sx = d.x - camX;
    const sy = d.y + d.z;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(d.rot);
    ctx.fillStyle = '#e53935';
    ctx.strokeStyle = '#140f0c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-8, -5);
    ctx.lineTo(-8, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawParticles(ctx, particles, camX) {
    for (const pt of particles) {
      const sx = pt.x - camX;
      const sy = pt.y;
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      if (pt.kind === 'impact' || pt.kind === 'rageimpact') {
        const r = pt.size * (1.2 - a * 0.35);
        ctx.translate(sx, sy);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.kind === 'rageimpact' ? '#ff9d26' : '#ffe65c';
        ctx.strokeStyle = '#1b0f0a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const spikes = 7;
        for (let i = 0; i < spikes * 2; i++) {
          const rad = i % 2 === 0 ? r : r * 0.42;
          const ang = (i * Math.PI) / spikes;
          if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (pt.kind === 'blood') {
        ctx.fillStyle = '#c62828';
        ctx.beginPath();
        ctx.arc(sx, sy, pt.size * a, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'ragesmoke') {
        ctx.fillStyle = pt.color || '#2b1a14';
        ctx.beginPath();
        ctx.arc(sx, sy, pt.size * (1.5 - a * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'dust' || pt.kind === 'sand') {
        ctx.fillStyle = pt.kind === 'sand' ? '#e5c17d' : '#d8cfc0';
        ctx.beginPath();
        ctx.arc(sx, sy, pt.size * (1.4 - a * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'fire') {
        ctx.fillStyle = a > 0.5 ? '#ffeb3b' : '#f4511e';
        ctx.beginPath();
        ctx.arc(sx, sy, pt.size * a, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'text') {
        ctx.font = `900 ${pt.size}px Chakra Petch, sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#1b0f0a';
        ctx.lineWidth = 4;
        ctx.strokeText(pt.text, sx, sy);
        ctx.fillStyle = pt.color || '#ffdf5e';
        ctx.fillText(pt.text, sx, sy);
      } else if (pt.kind === 'shockwave') {
        ctx.strokeStyle = '#fff3cf';
        ctx.lineWidth = 3 * a;
        ctx.beginPath();
        ctx.ellipse(sx, sy, pt.size * (1.6 - a * 0.8), pt.size * 0.45 * (1.6 - a * 0.8), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawHUD(ctx, state) {
    const p = state.player;
    const isRage = p.rage >= p.rageGoal;
    const ragePct = Math.max(0, Math.min(1, p.rage / p.rageGoal));
    const hpPct = state.cfg.lockHp ? 1 : Math.max(0, Math.min(1, p.health / p.healthMax));

    // Top-left: Me portrait + RAGE bar + Yellow HP bar
    ctx.save();
    // Portrait frame (authentic orange glow on full rage, crimson/amber border)
    ctx.fillStyle = isRage ? '#ff8f1f' : '#261e1b';
    ctx.strokeStyle = '#140c08';
    ctx.lineWidth = 3;
    ctx.fillRect(12, 10, 56, 56);
    ctx.strokeRect(12, 10, 56, 56);

    // Draw Me's head cropped from stand frame inside portrait
    const standKeys = resolveAnimFrames(this.data.atlases.dude, 'stand');
    const sf = standKeys ? this.data.atlases.dude.frames[standKeys[0]] : null;
    if (sf && this.assets.dudeAtlas) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(14, 12, 52, 52);
      ctx.clip();
      ctx.drawImage(this.assets.dudeAtlas, sf.x, sf.y, sf.w, Math.min(sf.h, 66), 14, 10, 52, 56);
      ctx.restore();
    }

    // Name tag & HP bar
    ctx.font = '900 13px Chakra Petch, sans-serif';
    ctx.fillStyle = '#fff5e0';
    ctx.strokeStyle = '#140c08';
    ctx.lineWidth = 3;
    const label = state.cfg.version === 'god' ? 'ME · ∞ GOD' : 'ME';
    ctx.strokeText(label, 76, 23);
    ctx.fillText(label, 76, 23);

    // Yellow HP bar
    ctx.fillStyle = '#231814';
    ctx.fillRect(75, 27, 178, 16);
    ctx.fillStyle = state.cfg.lockHp ? '#ffdf42' : hpPct > 0.3 ? '#f6d03b' : '#e53935';
    ctx.fillRect(77, 29, Math.round(174 * hpPct), 12);
    ctx.strokeStyle = '#140c08';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(75, 27, 178, 16);

    // Rage bar directly beneath HP bar
    ctx.fillStyle = '#231814';
    ctx.fillRect(75, 47, 152, 14);
    const rg = ctx.createLinearGradient(75, 0, 227, 0);
    if (isRage) {
      rg.addColorStop(0, '#ff3d00');
      rg.addColorStop(0.5, '#ffab00');
      rg.addColorStop(1, '#fff176');
    } else {
      rg.addColorStop(0, '#b71c1c');
      rg.addColorStop(1, '#f57c00');
    }
    ctx.fillStyle = rg;
    ctx.fillRect(77, 49, Math.round(148 * ragePct), 10);
    ctx.strokeStyle = '#140c08';
    ctx.lineWidth = 2;
    ctx.strokeRect(75, 47, 152, 14);

    ctx.font = 'bold 9px Chakra Petch, sans-serif';
    ctx.fillStyle = isRage ? '#140c08' : '#ffe8be';
    ctx.fillText(isRage ? 'RAGE MAX!' : 'RAGE', 82, 57);
    ctx.restore();

    // Top-right: Active enemy target HUD (last hit or live boss)
    const target = state.hudTarget && state.hudTarget.alive ? state.hudTarget : state.kids.find((k) => k.isBoss && k.alive);
    if (target) {
      ctx.save();
      const ePct = Math.max(0, Math.min(1, target.health / target.healthMax));
      const bx = WORLD_CONSTANTS.WIDTH - 246;
      ctx.fillStyle = target.isBoss ? '#611914' : '#261e1b';
      ctx.strokeStyle = '#140c08';
      ctx.lineWidth = 3;
      ctx.fillRect(WORLD_CONSTANTS.WIDTH - 64, 10, 52, 52);
      ctx.strokeRect(WORLD_CONSTANTS.WIDTH - 64, 10, 52, 52);

      // Enemy portrait crop
      const ek = resolveAnimFrames(this.data.atlases.enemies, 'stand', target.kind);
      const ef = ek ? this.data.atlases.enemies.frames[ek[0]] : null;
      if (ef && this.assets.enemiesAtlas) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(WORLD_CONSTANTS.WIDTH - 62, 12, 48, 48);
        ctx.clip();
        ctx.drawImage(this.assets.enemiesAtlas, ef.x, ef.y, ef.w, Math.min(ef.h, 66), WORLD_CONSTANTS.WIDTH - 62, 12, 48, 48);
        ctx.restore();
      }

      ctx.font = '900 13px Chakra Petch, sans-serif';
      ctx.textAlign = 'right';
      ctx.strokeStyle = '#140c08';
      ctx.lineWidth = 3;
      ctx.fillStyle = target.isBoss ? '#ffcb43' : '#fff5e0';
      ctx.strokeText(target.name, WORLD_CONSTANTS.WIDTH - 72, 23);
      ctx.fillText(target.name, WORLD_CONSTANTS.WIDTH - 72, 23);

      ctx.fillStyle = '#231814';
      ctx.fillRect(bx, 27, 174, 16);
      ctx.fillStyle = target.isBoss ? '#e53935' : '#f39c12';
      ctx.fillRect(bx + 2, 29, Math.round(170 * ePct), 12);
      ctx.strokeStyle = '#140c08';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(bx, 27, 174, 16);

      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#140c08';
      ctx.strokeText(`${Math.max(0, Math.ceil(target.health))}/${target.healthMax}`, bx + 168, 55);
      ctx.fillStyle = '#fff3d1';
      ctx.fillText(`${Math.max(0, Math.ceil(target.health))}/${target.healthMax}`, bx + 168, 55);
      ctx.restore();
    }

    // Bottom-left: Comic splatter COMBO counter (>= 3 hits)
    if (state.comboCount >= 3) {
      ctx.save();
      ctx.translate(22, WORLD_CONSTANTS.HEIGHT - 36);
      ctx.rotate(-0.08);
      ctx.fillStyle = '#d92b2b';
      ctx.strokeStyle = '#140c08';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-8, -32, 148, 42, 10);
      ctx.fill();
      ctx.stroke();
      ctx.font = '900 28px Chakra Petch, sans-serif';
      ctx.fillStyle = '#ffdf42';
      ctx.strokeText(`${state.comboCount} COMBO`, 4, -2);
      ctx.fillText(`${state.comboCount} COMBO`, 4, -2);
      ctx.restore();
    }

    // Advance GO arrow when zone is cleared
    if (state.goArrowTimer > 0 && Math.floor(state.tick / 8) % 2 === 0) {
      ctx.save();
      ctx.translate(WORLD_CONSTANTS.WIDTH - 92, 122);
      ctx.fillStyle = '#ffca3a';
      ctx.strokeStyle = '#140c08';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-40, -16);
      ctx.lineTo(14, -16);
      ctx.lineTo(14, -30);
      ctx.lineTo(54, 0);
      ctx.lineTo(14, 30);
      ctx.lineTo(14, 16);
      ctx.lineTo(-40, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.font = '900 18px Chakra Petch, sans-serif';
      ctx.fillStyle = '#140c08';
      ctx.textAlign = 'center';
      ctx.fillText('GO!', -6, 6);
      ctx.restore();
    }

    // Bottom-right subtle checkpoint indicator
    const cp = CHECKPOINTS[Math.min(state.checkpoint, CHECKPOINTS.length - 1)];
    ctx.save();
    ctx.font = '700 11px JetBrains Mono, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(20, 14, 12, 0.72)';
    ctx.fillRect(WORLD_CONSTANTS.WIDTH - 208, WORLD_CONSTANTS.HEIGHT - 26, 198, 20);
    ctx.fillStyle = '#f3d8a0';
    ctx.fillText(`CP${cp.id} · ${cp.zh} · KO:${state.totalKills}`, WORLD_CONSTANTS.WIDTH - 14, WORLD_CONSTANTS.HEIGHT - 12);
    ctx.restore();
  }
}

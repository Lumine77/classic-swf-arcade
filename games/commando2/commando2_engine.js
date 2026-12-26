// Commando 2 (二战前线2.swf) — 590x400 @ 35Hz native HTML5 Run & Gun engine
// Authentic 2 playable heroes (Male/Female), 36 weapons with 6-slot loadout & Q/E switching,
// 4 themed chapters with distinct bosses (Iron General, Armored Gunship, Jungle Dreadnought, Panzer Overlord),
// 360-degree mouse aiming, jumping/crouching, grenades, crates/pickups, and eager preloading.

const W = 590;
const H = 400;

class SoundBank {
  constructor(baseUrl) { this.baseUrl = baseUrl; this.ctx = null; this.buffers = {}; this.muted = false; this.bgm = null; }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  async loadAll(manifest) {
    this.ensure();
    await Promise.all(Object.entries(manifest || {}).map(async ([k, f]) => {
      try {
        const r = await fetch(`${this.baseUrl}/${f}`);
        if (r.ok && this.ctx) this.buffers[k] = await this.ctx.decodeAudioData((await r.arrayBuffer()).slice(0));
      } catch (_) {}
    }));
  }
  play(name, vol = 0.25, rate = 1) {
    if (this.muted || !this.ctx || !this.buffers[name]) return;
    try {
      this.ensure();
      const s = this.ctx.createBufferSource();
      s.buffer = this.buffers[name]; s.playbackRate.value = rate;
      const g = this.ctx.createGain(); g.gain.value = vol;
      s.connect(g); g.connect(this.ctx.destination); s.start(0);
    } catch (_) {}
  }
  playBgm(name) {
    this.stopBgm();
    if (this.muted || !this.ctx || !this.buffers[name]) return;
    try {
      this.ensure();
      const s = this.ctx.createBufferSource();
      s.buffer = this.buffers[name]; s.loop = true;
      const g = this.ctx.createGain(); g.gain.value = 0.14;
      s.connect(g); g.connect(this.ctx.destination); s.start(0);
      this.bgm = { s, g };
    } catch (_) {}
  }
  stopBgm() { if (this.bgm) { try { this.bgm.s.stop(); } catch (_) {} this.bgm = null; } }
}

function loadImg(url) {
  return new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function rand(a, b) { return a + Math.random() * (b - a); }

export async function startCommando2({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="c2-screen"><div class="c2-logo">COMMANDO 2<small>二战前线 2 · LOADING ASSETS...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/commando2_data.json?v=2').then((r) => r.json()),
    fetch('data/commando2_sounds.json?v=1').then((r) => r.json()),
  ]);

  const assets = { atlas: null, stages: {} };
  await Promise.all([
    loadImg(data.atlas.img).then((i) => { assets.atlas = i; }),
    ...data.stages.map((st) => loadImg(`${st.bg.split('?')[0]}?v=3`).then((i) => { assets.stages[st.id] = i; })),
    sound.loadAll(sndMap),
  ]);

  let unlockAll = false;
  const cfg = {
    hero: 'player1', // player1 | player2
    diff: 'normal',
    stageId: 1,
    loadout: [1, 15, 22, 35, 43, 52],
    ownedWeapons: new Set([1, 15, 22, 30, 35, 43]),
    score: 0,
    cleared: new Set(),
  };

  const keys = new Set();
  const mouse = { x: W / 2 + 80, y: 260, down: false };
  const state = {
    screen: 'title',
    paused: false,
    stage: data.stages[0],
    camX: 0,
    tick: 0,
    bossWarnT: 0,
    bossSpawned: false,
    boss: null,
    player: null,
    enemies: [],
    bullets: [],
    grenades: [],
    crates: [],
    pickups: [],
    particles: [],
  };

  function getWeapon(id) {
    return data.weapons.find((w) => w.id === id) || data.weapons[0];
  }

  function startStage(stageId) {
    const st = data.stages.find((s) => s.id === stageId) || data.stages[0];
    cfg.stageId = st.id;
    state.stage = st;
    state.screen = 'play';
    state.paused = false;
    overlay.innerHTML = '';

    const diffMult = cfg.diff === 'easy' ? 0.8 : (cfg.diff === 'hard' ? 1.35 : 1.0);
    const ammoMap = {};
    cfg.loadout.forEach((wid) => {
      const w = getWeapon(wid);
      ammoMap[wid] = w.ammo < 0 ? -1 : w.ammo;
    });

    state.player = {
      x: 90, y: st.ground, vx: 0, vy: 0, onGround: true, crouch: false,
      facing: 1, hp: 100, maxHp: 100, grenades: 10, invuln: 30,
      slot: 1, fireCd: 0, grenCd: 0, ammoMap,
    };
    state.camX = 0; state.tick = 0; state.bossWarnT = 0; state.bossSpawned = false; state.boss = null;
    state.bullets = []; state.grenades = []; state.pickups = []; state.particles = [];

    // Populate scrolling stage waves & destructible crates
    state.enemies = [];
    const eCount = 14 + st.id * 4;
    for (let i = 0; i < eCount; i++) {
      const kind = st.enemies[i % st.enemies.length];
      const heavy = kind.includes('tank') || kind.includes('truck');
      state.enemies.push({
        kind, x: 340 + i * ((st.length - 700) / eCount), y: st.ground,
        hp: Math.round((heavy ? 180 : 48 + st.id * 10) * diffMult),
        maxHp: Math.round((heavy ? 180 : 48 + st.id * 10) * diffMult),
        heavy, fireCd: 30 + Math.floor(rand(0, 60)), facing: -1, dead: false,
      });
    }
    state.crates = [];
    for (let i = 0; i < 6; i++) {
      state.crates.push({ x: 420 + i * 380, y: st.ground - 16, hp: 30, kind: i % 2 === 0 ? 'hp' : 'ammo', dead: false });
    }
    sound.playBgm(st.bgm);
  }

  function shootPlayer() {
    const p = state.player;
    const wid = cfg.loadout[p.slot] || 15;
    const w = getWeapon(wid);
    if (p.fireCd > 0) return;
    if (p.ammoMap[wid] === 0) { sound.play('empty', 0.2); p.fireCd = 16; return; }
    if (p.ammoMap[wid] > 0) p.ammoMap[wid]--;
    p.fireCd = w.cd;

    const aimX = mouse.x + state.camX - p.x;
    const aimY = mouse.y - (p.y - 30);
    const ang = Math.atan2(aimY, aimX);
    p.facing = Math.cos(ang) >= 0 ? 1 : -1;

    if (w.kind === 'melee') {
      sound.play('knife', 0.28);
      state.enemies.concat(state.boss ? [state.boss] : []).forEach((e) => {
        if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < 70) damageEnemy(e, w.dmg * 1.5);
      });
      return;
    }
    if (w.kind === 'grenade') { throwGrenade(); return; }

    sound.play(w.kind === 'mg' ? 'mg1' : (w.kind === 'shotgun' ? 'shotgun' : (w.kind === 'rocket' ? 'cannon' : 'pistol')), 0.2, rand(0.95, 1.08));
    const pellets = w.kind === 'shotgun' ? 4 : 1;
    for (let i = 0; i < pellets; i++) {
      const a = ang + (pellets > 1 ? rand(-0.18, 0.18) : 0);
      const sp = w.kind === 'laser' ? 16 : (w.kind === 'rocket' ? 8.5 : (w.kind === 'flame' ? 5.8 : 11.5));
      state.bullets.push({
        friendly: true, kind: w.kind,
        x: p.x + Math.cos(a) * 18, y: p.y - 28 + Math.sin(a) * 18,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        dmg: w.dmg, life: w.kind === 'flame' ? 24 : 75,
        blast: w.kind === 'rocket' ? 68 : 0,
      });
    }
  }

  function throwGrenade() {
    const p = state.player;
    if (p.grenCd > 0 || p.grenades <= 0) return;
    p.grenades--; p.grenCd = 28;
    const aimX = mouse.x + state.camX - p.x;
    const spX = clamp(aimX * 0.045, -7.5, 7.5);
    state.grenades.push({ friendly: true, x: p.x, y: p.y - 34, vx: spX, vy: -6.5, fuse: 55 });
    sound.play('grenade', 0.25);
  }

  function explode(x, y, rad, dmg) {
    sound.play('cannon', 0.28, 0.85);
    for (let i = 0; i < 16; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(1, 5);
      state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1, r: rand(4, 10), life: 22, maxLife: 22, col: i % 2 ? '#ff922b' : '#ffe066' });
    }
    state.enemies.concat(state.boss ? [state.boss] : []).forEach((e) => {
      if (!e.dead && Math.hypot(e.x - x, e.y - y) < rad) damageEnemy(e, dmg);
    });
  }

  function damageEnemy(e, dmg) {
    e.hp -= dmg;
    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      cfg.score += e.isBoss ? 1500 : (e.heavy ? 350 : 120);
      explode(e.x, e.y - 24, e.isBoss ? 90 : 34, 0);
      if (Math.random() < 0.22 && !e.isBoss) state.pickups.push({ x: e.x, y: state.stage.ground - 10, kind: Math.random() < 0.5 ? 'hp' : 'ammo' });
      if (e.isBoss) {
        cfg.cleared.add(state.stage.id);
        sound.playBgm('win');
        state.screen = 'result';
        overlay.innerHTML = `
          <div class="c2-screen">
            <div class="c2-logo" style="color:#8bf0a0;">MISSION CLEAR!</div>
            <div style="font-size:13px;">章节 <b>${state.stage.name}</b> 通关 · 总得分 <b>${cfg.score}</b></div>
            <div style="display:flex;gap:10px;">
              ${state.stage.id < 4 ? `<button type="button" class="c2-btn primary" id="c2-next">下一关 →</button>` : ''}
              <button type="button" class="c2-btn" id="c2-menu">返回选关</button>
            </div>
          </div>`;
        const nx = overlay.querySelector('#c2-next');
        if (nx) nx.onclick = () => startStage(state.stage.id + 1);
        overlay.querySelector('#c2-menu').onclick = openSetup;
      }
    }
  }

  function step() {
    if (state.screen !== 'play' || state.paused) return;
    state.tick++;
    const p = state.player;
    if (p.fireCd > 0) p.fireCd--;
    if (p.grenCd > 0) p.grenCd--;
    if (p.invuln > 0) p.invuln--;
    if (state.bossWarnT > 0) state.bossWarnT--;

    p.crouch = keys.has('KeyS') || keys.has('ArrowDown');
    let mx = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    p.vx = mx * (p.crouch ? 1.8 : 4.2);
    p.x = clamp(p.x + p.vx, 24, state.stage.length - 40);

    if ((keys.has('KeyW') || keys.has('ArrowUp')) && p.onGround) { p.vy = -10.5; p.onGround = false; }
    p.vy += 0.58; p.y += p.vy;
    if (p.y >= state.stage.ground) { p.y = state.stage.ground; p.vy = 0; p.onGround = true; }

    if (mouse.down) shootPlayer();
    if (keys.has('Space') || keys.has('KeyF')) throwGrenade();

    // Camera follows player cleanly
    state.camX = clamp(p.x - W * 0.36, 0, Math.max(0, state.stage.length - W));

    // Spawn Boss at end of chapter
    if (!state.bossSpawned && p.x > state.stage.length - 540) {
      state.bossSpawned = true;
      state.bossWarnT = 105;
      sound.play('boss_alarm', 0.3);
      state.boss = {
        isBoss: true, kind: state.stage.boss.key, name: state.stage.boss.name,
        x: state.stage.length - 120, y: state.stage.ground,
        hp: state.stage.boss.hp, maxHp: state.stage.boss.hp,
        fireCd: 70, dir: -1, dead: false,
      };
    }

    // Update enemies
    state.enemies.forEach((e) => {
      if (e.dead) return;
      const dist = p.x - e.x;
      if (Math.abs(dist) < 520) {
        e.facing = dist >= 0 ? 1 : -1;
        if (!e.heavy && Math.abs(dist) > 130) e.x += Math.sign(dist) * 0.9;
        e.fireCd--;
        if (e.fireCd <= 0) {
          e.fireCd = e.heavy ? 75 : 90 + Math.floor(rand(0, 40));
          const a = Math.atan2(p.y - 24 - (e.y - 28), dist);
          state.bullets.push({ friendly: false, x: e.x, y: e.y - 28, vx: Math.cos(a) * 5.2, vy: Math.sin(a) * 5.2, dmg: e.heavy ? 12 : 7, life: 90 });
        }
      }
    });

    // Update boss
    if (state.boss && !state.boss.dead) {
      const b = state.boss;
      b.x += b.dir * 0.7;
      if (b.x < state.stage.length - 280) b.dir = 1;
      if (b.x > state.stage.length - 70) b.dir = -1;
      b.fireCd--;
      if (b.fireCd <= 0) {
        b.fireCd = 55;
        const a = Math.atan2(p.y - 28 - (b.y - 52), p.x - b.x);
        [-0.22, 0, 0.22].forEach((off) => state.bullets.push({ friendly: false, x: b.x - 40, y: b.y - 52, vx: Math.cos(a + off) * 5.8, vy: Math.sin(a + off) * 5.8, dmg: 10, life: 110 }));
      }
    }

    // Bullets
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.x += b.vx; b.y += b.vy; b.life--;
      let hit = b.life <= 0 || b.y > state.stage.ground + 12;
      if (!hit && b.friendly) {
        for (const cr of state.crates) {
          if (!cr.dead && Math.hypot(b.x - cr.x, b.y - cr.y) < 22) {
            cr.hp -= b.dmg; if (cr.hp <= 0) { cr.dead = true; state.pickups.push({ x: cr.x, y: state.stage.ground - 10, kind: cr.kind }); }
            hit = true; break;
          }
        }
        if (!hit) {
          for (const e of state.enemies.concat(state.boss && !state.boss.dead ? [state.boss] : [])) {
            if (!e.dead && Math.hypot(b.x - e.x, b.y - (e.y - (e.isBoss ? 52 : 26))) < (e.isBoss ? 58 : (e.heavy ? 36 : 22))) {
              if (b.blast) explode(b.x, b.y, b.blast, b.dmg);
              else damageEnemy(e, b.dmg);
              hit = true; break;
            }
          }
        }
      } else if (!hit && !b.friendly && p.invuln <= 0) {
        if (Math.hypot(b.x - p.x, b.y - (p.y - (p.crouch ? 16 : 26))) < 18) {
          p.hp -= b.dmg; p.invuln = 18; hit = true;
          if (p.hp <= 0) {
            sound.playBgm('lose');
            state.screen = 'result';
            overlay.innerHTML = `<div class="c2-screen"><div class="c2-logo" style="color:#ff7b6b;">MISSION FAILED</div><div style="display:flex;gap:10px;"><button type="button" class="c2-btn primary" id="c2-rst">重玩本关</button><button type="button" class="c2-btn" id="c2-mn">返回选关</button></div></div>`;
            overlay.querySelector('#c2-rst').onclick = () => startStage(state.stage.id);
            overlay.querySelector('#c2-mn').onclick = openSetup;
          }
        }
      }
      if (hit) state.bullets.splice(i, 1);
    }

    // Grenades
    for (let i = state.grenades.length - 1; i >= 0; i--) {
      const g = state.grenades[i];
      g.vy += 0.36; g.x += g.vx; g.y += g.vy; g.fuse--;
      if (g.y >= state.stage.ground) { g.y = state.stage.ground; g.vy *= -0.45; g.vx *= 0.7; }
      if (g.fuse <= 0) { explode(g.x, g.y - 8, 86, 110); state.grenades.splice(i, 1); }
    }

    // Pickups
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const pk = state.pickups[i];
      if (Math.hypot(pk.x - p.x, pk.y - p.y) < 30) {
        if (pk.kind === 'hp') p.hp = Math.min(p.maxHp, p.hp + 35);
        else { p.grenades += 4; Object.keys(p.ammoMap).forEach((id) => { if (p.ammoMap[id] >= 0) p.ammoMap[id] += 25; }); }
        sound.play('reload', 0.25);
        state.pickups.splice(i, 1);
      }
    }

    // Particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx; pt.y += pt.vy; pt.life--;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  function drawSpr(key, sx, bottomY, flip = false, scale = 1) {
    const fr = data.atlas.frames[key];
    if (!fr || !assets.atlas) return;
    ctx.save();
    ctx.translate(sx, bottomY);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(assets.atlas, fr.x, fr.y, fr.w, fr.h, (-fr.w * scale) / 2, -fr.h * scale, fr.w * scale, fr.h * scale);
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    const bg = assets.stages[state.stage.id];
    if (bg) {
      const off = ((-state.camX * 0.5) % bg.width + bg.width) % bg.width;
      for (let x = off - bg.width; x < W + bg.width; x += bg.width) ctx.drawImage(bg, x, 0, bg.width, H);
    } else {
      const gr = ctx.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, state.stage.sky[0]); gr.addColorStop(1, state.stage.sky[1]);
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    }
    if (state.screen === 'title' || state.screen === 'setup') return;

    // Ground strip
    ctx.fillStyle = 'rgba(42,34,26,0.86)';
    ctx.fillRect(0, state.stage.ground, W, H - state.stage.ground);
    ctx.fillStyle = '#735e46'; ctx.fillRect(0, state.stage.ground, W, 4);

    // Crates & pickups
    state.crates.forEach((cr) => {
      if (cr.dead) return;
      const sx = cr.x - state.camX;
      ctx.fillStyle = cr.kind === 'hp' ? '#c94a38' : '#78623d';
      ctx.strokeStyle = '#241a10'; ctx.lineWidth = 2;
      ctx.fillRect(sx - 14, cr.y - 12, 28, 28); ctx.strokeRect(sx - 14, cr.y - 12, 28, 28);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
      ctx.fillText(cr.kind === 'hp' ? '+' : 'A', sx, cr.y + 6); ctx.textAlign = 'left';
    });
    state.pickups.forEach((pk) => {
      const sx = pk.x - state.camX;
      ctx.fillStyle = pk.kind === 'hp' ? '#60d978' : '#ffd43b';
      ctx.beginPath(); ctx.arc(sx, pk.y, 9, 0, Math.PI * 2); ctx.fill();
    });

    // Enemies
    state.enemies.forEach((e) => {
      if (e.dead) return;
      const sx = e.x - state.camX;
      if (sx < -140 || sx > W + 140) return;
      drawSpr(e.kind, sx, e.y, e.facing > 0, e.heavy ? 0.85 : 0.95);
      if (e.hp < e.maxHp) {
        ctx.fillStyle = '#18100c'; ctx.fillRect(sx - 18, e.y - 68, 36, 4);
        ctx.fillStyle = '#ff4d3b'; ctx.fillRect(sx - 17, e.y - 67, 34 * clamp(e.hp / e.maxHp, 0, 1), 2);
      }
    });

    // Boss
    if (state.boss && !state.boss.dead) {
      drawSpr(state.boss.kind, state.boss.x - state.camX, state.boss.y, false, 0.92);
    }

    // Player
    const p = state.player;
    if (p) {
      if (p.invuln > 0 && state.tick % 4 < 2) ctx.globalAlpha = 0.5;
      drawSpr(cfg.hero, p.x - state.camX, p.y, p.facing < 0, p.crouch ? 0.78 : 0.92);
      ctx.globalAlpha = 1;
    }

    // Bullets / Grenades / Particles
    state.bullets.forEach((b) => {
      const sx = b.x - state.camX;
      ctx.fillStyle = b.friendly ? (b.kind === 'laser' ? '#66f2ff' : (b.kind === 'flame' ? '#ff922b' : '#ffe066')) : '#ff595e';
      ctx.beginPath(); ctx.arc(sx, b.y, b.kind === 'rocket' ? 5 : 3.2, 0, Math.PI * 2); ctx.fill();
    });
    state.grenades.forEach((g) => {
      ctx.fillStyle = '#405434'; ctx.beginPath(); ctx.arc(g.x - state.camX, g.y, 5, 0, Math.PI * 2); ctx.fill();
    });
    state.particles.forEach((pt) => {
      ctx.globalAlpha = pt.life / pt.maxLife;
      ctx.fillStyle = pt.col; ctx.beginPath(); ctx.arc(pt.x - state.camX, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    // HUD
    const wid = cfg.loadout[p.slot] || 15;
    const w = getWeapon(wid);
    const am = p.ammoMap[wid];
    ctx.fillStyle = 'rgba(20,15,12,0.85)'; ctx.fillRect(8, 8, 226, 44);
    ctx.strokeStyle = '#9c7d55'; ctx.strokeRect(8, 8, 226, 44);
    ctx.fillStyle = '#f5ead6'; ctx.font = 'bold 10px monospace';
    ctx.fillText(`HP ${Math.max(0, Math.round(p.hp))}/${p.maxHp} · GRN:${p.grenades}`, 14, 21);
    ctx.fillStyle = '#140e0b'; ctx.fillRect(14, 26, 130, 8);
    ctx.fillStyle = p.hp < 30 ? '#ff4d3b' : '#5bd672'; ctx.fillRect(15, 27, 128 * clamp(p.hp / p.maxHp, 0, 1), 6);
    ctx.fillStyle = '#ffd43b'; ctx.fillText(`[${p.slot + 1}] ${w.name} (${am < 0 ? '∞' : am})`, 14, 46);

    ctx.fillStyle = 'rgba(20,15,12,0.85)'; ctx.fillRect(W - 144, 8, 136, 30);
    ctx.strokeStyle = '#9c7d55'; ctx.strokeRect(W - 144, 8, 136, 30);
    ctx.fillStyle = '#ffd43b'; ctx.fillText(`SCORE ${cfg.score}`, W - 136, 22);
    ctx.fillStyle = '#c8bca6'; ctx.fillText(`STAGE ${state.stage.id}/4 [P]`, W - 136, 33);

    if (state.bossWarnT > 0 && state.tick % 10 < 6) {
      ctx.fillStyle = 'rgba(180,28,22,0.86)'; ctx.fillRect(0, 150, W, 38);
      ctx.fillStyle = '#fff59d'; ctx.font = 'bold 20px monospace'; ctx.textAlign = 'center';
      ctx.fillText('⚠ WARNING! BOSS APPROACHING ⚠', W / 2, 176); ctx.textAlign = 'left';
    }
    if (state.boss && !state.boss.dead) {
      ctx.fillStyle = 'rgba(20,12,10,0.88)'; ctx.fillRect(120, H - 28, 350, 18);
      ctx.fillStyle = '#ff4d3b'; ctx.fillRect(122, H - 26, 346 * clamp(state.boss.hp / state.boss.maxHp, 0, 1), 14);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
      ctx.fillText(`BOSS: ${state.boss.name} (${Math.max(0, Math.round(state.boss.hp))}/${state.boss.maxHp})`, W / 2, H - 15); ctx.textAlign = 'left';
    }
  }

  function openTitle() {
    sound.stopBgm();
    state.screen = 'title';
    overlay.innerHTML = `
      <div class="c2-screen">
        <div class="c2-logo">COMMANDO 2<small>二战前线 2 · 4 CHAPTERS · 36 WEAPONS</small></div>
        <div style="display:flex;gap:10px;">
          <button type="button" class="c2-btn primary" id="c2-play">▶ 开始战役 · PLAY</button>
          <button type="button" class="c2-btn amber" id="c2-quick">⚡ 直接突击 Stage 1</button>
        </div>
      </div>`;
    overlay.querySelector('#c2-play').onclick = openSetup;
    overlay.querySelector('#c2-quick').onclick = () => startStage(1);
  }

  function openSetup() {
    sound.stopBgm();
    state.screen = 'setup';
    const stHtml = data.stages.map((s) => `<button type="button" class="c2-st-btn ${cfg.stageId === s.id ? 'active' : ''}" data-st="${s.id}">${cfg.cleared.has(s.id) ? '✓ ' : ''}CH ${s.id}<br><span style="font-weight:400;font-size:8.5px;">${s.name.split('·')[1] || s.name}</span></button>`).join('');
    const wHtml = data.weapons.map((w) => {
      const idx = cfg.loadout.indexOf(w.id);
      return `<div class="c2-w-row ${idx >= 0 ? 'eq' : ''}">
        <span><b>${w.name}</b> <small style="color:#c8baa2;">(${w.kind} · ${w.ammo < 0 ? '∞' : w.ammo})</small></span>
        <button type="button" class="c2-btn sm" data-wid="${w.id}">${idx >= 0 ? `槽${idx + 1}` : '装备到槽' + ((cfg.loadout.length % 6) + 1)}</button>
      </div>`;
    }).join('');
    overlay.innerHTML = `
      <div class="c2-screen">
        <div class="c2-panel">
          <div class="c2-head">
            <h2>出击整备 · HERO, CHAPTER & 36 WEAPONS</h2>
            <button type="button" class="c2-btn sm" id="c2-back">← 主菜单</button>
          </div>
          <div class="c2-heroes">
            <button type="button" class="c2-hero-card ${cfg.hero === 'player1' ? 'active' : ''}" data-h="player1"><canvas width="40" height="44" id="c2-h1"></canvas><div style="text-align:left;font-size:11px;"><b>男特种兵 · Male Commando</b><div style="color:#d6c6ac;font-size:9.5px;">Balanced & Iconic</div></div></button>
            <button type="button" class="c2-hero-card ${cfg.hero === 'player2' ? 'active' : ''}" data-h="player2"><canvas width="40" height="44" id="c2-h2"></canvas><div style="text-align:left;font-size:11px;"><b>女特种兵 · Female Commando</b><div style="color:#d6c6ac;font-size:9.5px;">Agile & Sharp</div></div></button>
          </div>
          <div class="c2-stages">${stHtml}</div>
          <div class="c2-weapons-list">${wHtml}</div>
          <button type="button" class="c2-btn primary" id="c2-go" style="width:100%;">✈ DEPLOY MISSION ${cfg.stageId}!</button>
        </div>
      </div>`;
    [['#c2-h1', 'player1'], ['#c2-h2', 'player2']].forEach(([sel, k]) => {
      const cv = overlay.querySelector(sel), fr = data.atlas.frames[k];
      if (cv && fr && assets.atlas) {
        const g = cv.getContext('2d'), sc = Math.min(36 / fr.w, 40 / fr.h);
        g.drawImage(assets.atlas, fr.x, fr.y, fr.w, fr.h, (40 - fr.w * sc) / 2, (44 - fr.h * sc) / 2, fr.w * sc, fr.h * sc);
      }
    });
    overlay.querySelectorAll('[data-h]').forEach((b) => { b.onclick = () => { cfg.hero = b.dataset.h; openSetup(); }; });
    overlay.querySelectorAll('[data-st]').forEach((b) => { b.onclick = () => { cfg.stageId = parseInt(b.dataset.st, 10); openSetup(); }; });
    let nextReplaceSlot = 2;
    overlay.querySelectorAll('[data-wid]').forEach((b) => {
      b.onclick = () => {
        const wid = parseInt(b.dataset.wid, 10);
        if (!cfg.loadout.includes(wid)) { cfg.loadout[nextReplaceSlot % 6] = wid; nextReplaceSlot++; }
        openSetup();
      };
    });
    overlay.querySelector('#c2-back').onclick = openTitle;
    overlay.querySelector('#c2-go').onclick = () => startStage(cfg.stageId);
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (state.screen === 'play') {
      if (e.code === 'KeyQ') state.player.slot = (state.player.slot + 5) % 6;
      if (e.code === 'KeyE') state.player.slot = (state.player.slot + 1) % 6;
      if (e.code.startsWith('Digit')) {
        const n = parseInt(e.code.slice(5), 10);
        if (n >= 1 && n <= 6) state.player.slot = n - 1;
      }
      if (e.code === 'KeyP' || e.code === 'Escape') state.paused = !state.paused;
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width) * W;
    mouse.y = ((e.clientY - r.top) / r.height) * H;
  });
  canvas.addEventListener('mousedown', () => { mouse.down = true; });
  window.addEventListener('mouseup', () => { mouse.down = false; });

  unlockBtn.onclick = () => {
    unlockAll = !unlockAll;
    unlockBtn.classList.toggle('unlocked', unlockAll);
    unlockBtn.textContent = unlockAll ? '🔓 全武器解锁' : '🔒 经典进度';
    if (unlockAll) data.weapons.forEach((w) => cfg.ownedWeapons.add(w.id));
  };
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 音效关' : '🔊 音效开';
    if (sound.muted) sound.stopBgm();
  };

  let acc = 0, last = performance.now();
  function loop(now) {
    acc += Math.min(80, now - last); last = now;
    while (acc >= 1000 / 35) { step(); acc -= 1000 / 35; }
    render();
    requestAnimationFrame(loop);
  }
  openTitle();
  requestAnimationFrame(loop);
  return { openSetup, startStage };
}

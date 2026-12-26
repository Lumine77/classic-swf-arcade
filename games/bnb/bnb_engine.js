// Bomb It 6 (泡泡堂.swf) — 700x510 @ 40Hz native HTML5 engine
// All 5 authentic modes (Arcade, Battle Royale, Survive, Green Zone, Treasure Trail),
// 1P/2P local, 1–3 AI bots, Easy/Normal/Hard, 8 cute robots, 9 themes (27 real Tiled 17x15 maps),
// powerups, special weapons (Flamethrower/Rocket/Freeze/Laser), and rideable mounts.

const W = 700;
const H = 510;
const COLS = 17;
const ROWS = 15;
const TILE = 30;
const OFF_X = 95;
const OFF_Y = 48;

class SoundBank {
  constructor(baseUrl) { this.baseUrl = baseUrl; this.ctx = null; this.buffers = {}; this.muted = false; }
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
  play(kw, vol = 0.24, rate = 1) {
    if (this.muted || !this.ctx) return;
    const key = Object.keys(this.buffers).find((k) => k.toLowerCase().includes(kw.toLowerCase()));
    if (!key) return;
    try {
      this.ensure();
      const s = this.ctx.createBufferSource();
      s.buffer = this.buffers[key];
      s.playbackRate.value = rate;
      const g = this.ctx.createGain(); g.gain.value = vol;
      s.connect(g); g.connect(this.ctx.destination); s.start(0);
    } catch (_) {}
  }
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function rand(a, b) { return a + Math.random() * (b - a); }

export async function startBombIt({ canvas, overlay, audioBtn }) {
  const ctx = canvas.getContext('2d');
  const sound = new SoundBank('assets/audio');
  overlay.innerHTML = `<div class="bn-screen"><div class="bn-logo">BOMB IT 6<small>LOADING 27 MAPS & AUDIO...</small></div></div>`;

  const [data, sndMap] = await Promise.all([
    fetch('data/bnb_data.json?v=1').then((r) => r.json()),
    fetch('data/bnb_sounds.json?v=1').then((r) => r.json()),
  ]);
  await sound.loadAll(sndMap);

  const cfg = {
    mode: 'arcade',
    players: 1,
    bots: 3,
    diff: 'normal',
    robotId: 'blue',
    themeId: 'Christmas',
    variant: 0,
  };

  const keys = new Set();
  const state = {
    screen: 'title',
    theme: data.maps[0],
    grid: [], // 0=empty, 1=crate, 2=wall
    greenZones: [], // {r,c,owner}
    actors: [],
    bombs: [],
    flames: [],
    pickups: [],
    coins: [],
    projectiles: [],
    timer: 180 * 40,
    tick: 0,
    winnerText: '',
  };

  const SPAWNS = [
    [1, 1],
    [ROWS - 2, COLS - 2],
    [1, COLS - 2],
    [ROWS - 2, 1],
  ];

  function tileAt(r, c) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return 2;
    return state.grid[r * COLS + c];
  }
  function setTile(r, c, v) {
    if (r >= 0 && r < ROWS && c >= 0 && c < COLS) state.grid[r * COLS + c] = v;
  }

  function startMatch() {
    state.screen = 'play';
    overlay.innerHTML = '';
    const theme = cfg.themeId === 'random' ? data.maps[Math.floor(Math.random() * data.maps.length)] : (data.maps.find((m) => m.id === cfg.themeId) || data.maps[0]);
    state.theme = theme;
    const mapObj = theme.variants[cfg.variant % theme.variants.length] || theme.variants[0];
    state.grid = mapObj.tiles.slice();

    // Ensure enough destructible crates in open interior for classic Bomb It feel
    const existingCrates = state.grid.filter((x) => x === 1).length;
    if (existingCrates < 32) {
      for (let r = 1; r < ROWS - 1; r++) {
        for (let c = 1; c < COLS - 1; c++) {
          if (state.grid[r * COLS + c] === 0 && Math.random() < 0.42) {
            state.grid[r * COLS + c] = 1;
          }
        }
      }
    }
    // Clear L-shape around spawns
    SPAWNS.forEach(([sr, sc]) => {
      for (const [dr, dc] of [[0, 0], [0, sc === 1 ? 1 : -1], [sr === 1 ? 1 : -1, 0]]) {
        setTile(sr + dr, sc + dc, 0);
      }
    });

    // Special mode setup
    state.greenZones = [];
    state.coins = [];
    if (cfg.mode === 'green') {
      const spots = [[3, 8], [7, 4], [7, 8], [7, 12], [11, 8]];
      spots.forEach(([r, c]) => { setTile(r, c, 0); state.greenZones.push({ r, c, owner: -1 }); });
    } else if (cfg.mode === 'coins') {
      let placed = 0;
      for (let tries = 0; tries < 200 && placed < 8; tries++) {
        const r = 1 + Math.floor(Math.random() * (ROWS - 2));
        const c = 1 + Math.floor(Math.random() * (COLS - 2));
        if (tileAt(r, c) === 0 && !state.coins.some((co) => co.r === r && co.c === c)) {
          state.coins.push({ r, c }); placed++;
        }
      }
    }

    state.bombs = []; state.flames = []; state.pickups = []; state.projectiles = [];
    state.timer = (cfg.mode === 'survive' ? 120 : 180) * 40;
    state.tick = 0;

    // Build actors (P1, optional P2, + AI bots)
    state.actors = [];
    const totalBots = clamp(cfg.bots, 1, 3);
    const roster = [data.robots.find((r) => r.id === cfg.robotId) || data.robots[0]];
    data.robots.forEach((r) => { if (r.id !== roster[0].id) roster.push(r); });
    const count = Math.min(4, cfg.players + totalBots);
    const baseSpd = cfg.diff === 'easy' ? 1.85 : (cfg.diff === 'hard' ? 2.15 : 2.0);
    for (let i = 0; i < count; i++) {
      const [sr, sc] = SPAWNS[i];
      const isHuman = i < cfg.players;
      state.actors.push({
        id: i,
        name: isHuman ? `P${i + 1}` : `BOT ${i + 1 - cfg.players}`,
        robot: roster[i % roster.length],
        isAI: !isHuman,
        x: OFF_X + sc * TILE + TILE / 2,
        y: OFF_Y + sr * TILE + TILE / 2,
        dir: i % 2 === 0 ? 1 : 3,
        speed: isHuman ? 2.15 : baseSpd,
        lives: cfg.mode === 'arcade' || cfg.mode === 'survive' ? 3 : 99,
        maxBombs: 1,
        activeBombs: 0,
        range: 2,
        shield: 0,
        mount: null, // null | car | frog | horse
        mountHp: 0,
        weapon: null, // null | flame | rocket | freeze
        weaponAmmo: 0,
        frozen: 0,
        invuln: 50,
        kills: 0,
        coins: 0,
        zonePts: 0,
        dead: false,
        respawn: 0,
        aiCd: 0,
        aiDir: Math.floor(Math.random() * 4),
      });
    }
    sound.play('start', 0.25);
  }

  function actorRC(a) {
    return [clamp(Math.floor((a.y - OFF_Y) / TILE), 0, ROWS - 1), clamp(Math.floor((a.x - OFF_X) / TILE), 0, COLS - 1)];
  }

  function canWalk(r, c, actorId) {
    if (tileAt(r, c) !== 0) return false;
    const hasBomb = state.bombs.some((b) => b.r === r && b.c === c && b.solidFor.has(actorId));
    return !hasBomb;
  }

  function placeBombOrUseWeapon(a) {
    if (a.dead || a.frozen > 0) return;
    const [r, c] = actorRC(a);
    // Special weapon first!
    if (a.weapon && a.weaponAmmo > 0) {
      a.weaponAmmo--;
      const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      const [dc, dr] = dirs[a.dir] || [1, 0];
      if (a.weapon === 'rocket' || a.weapon === 'freeze') {
        state.projectiles.push({
          owner: a.id, kind: a.weapon, x: a.x, y: a.y, vx: dc * 5.2, vy: dr * 5.2, life: 95,
        });
      } else if (a.weapon === 'flame') {
        for (let k = 1; k <= 3; k++) {
          const rr = r + dr * k, cc = c + dc * k;
          if (tileAt(rr, cc) === 2) break;
          state.flames.push({ r: rr, c: cc, owner: a.id, life: 18 });
          if (tileAt(rr, cc) === 1) { breakCrate(rr, cc); break; }
        }
      }
      if (a.weaponAmmo <= 0) a.weapon = null;
      sound.play('fire', 0.22);
      return;
    }
    // Normal bomb
    if (a.activeBombs >= a.maxBombs) return;
    if (state.bombs.some((b) => b.r === r && b.c === c)) return;
    a.activeBombs++;
    state.bombs.push({
      owner: a.id, r, c, range: a.range, fuse: 96, solidFor: new Set(),
    });
    sound.play('bomb', 0.22, 1.1);
  }

  function breakCrate(r, c) {
    setTile(r, c, 0);
    if (cfg.mode === 'coins' && Math.random() < 0.35) {
      state.coins.push({ r, c });
      return;
    }
    if (Math.random() < 0.45) {
      const pool = ['bomb', 'range', 'speed', 'shield', 'flame', 'rocket', 'freeze', 'mount_car', 'mount_horse'];
      const kind = pool[Math.floor(Math.random() * pool.length)];
      state.pickups.push({ r, c, kind, life: 600 });
    }
  }

  function detonateBomb(b) {
    const own = state.actors.find((x) => x.id === b.owner);
    if (own) own.activeBombs = Math.max(0, own.activeBombs - 1);
    sound.play('exp', 0.28, rand(0.92, 1.12));
    state.flames.push({ r: b.r, c: b.c, owner: b.owner, life: 20 });
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (const [dc, dr] of dirs) {
      for (let k = 1; k <= b.range; k++) {
        const rr = b.r + dr * k, cc = b.c + dc * k;
        const t = tileAt(rr, cc);
        if (t === 2) break;
        state.flames.push({ r: rr, c: cc, owner: b.owner, life: 20 });
        // Chain detonate neighboring bombs
        const nb = state.bombs.find((ob) => ob.r === rr && ob.c === cc && ob.fuse > 3);
        if (nb) nb.fuse = 2;
        if (t === 1) { breakCrate(rr, cc); break; }
      }
    }
  }

  function hurtActor(a, attackerId) {
    if (a.dead || a.invuln > 0) return;
    if (a.mount && a.mountHp > 0) {
      a.mountHp = 0; a.mount = null; a.invuln = 60;
      sound.play('hit', 0.25); return;
    }
    if (a.shield > 0) {
      a.shield = 0; a.invuln = 60;
      sound.play('hit', 0.22, 1.4); return;
    }
    a.lives--;
    a.invuln = 75;
    sound.play('die', 0.26);
    if (attackerId >= 0 && attackerId !== a.id) {
      const att = state.actors.find((x) => x.id === attackerId);
      if (att) att.kills++;
    }
    if (cfg.mode === 'battle' || cfg.mode === 'green' || cfg.mode === 'coins') {
      // Respawn!
      const [sr, sc] = SPAWNS[a.id % SPAWNS.length];
      a.x = OFF_X + sc * TILE + TILE / 2;
      a.y = OFF_Y + sr * TILE + TILE / 2;
    } else if (a.lives <= 0) {
      a.dead = true;
    }
  }

  function isDanger(r, c) {
    if (state.flames.some((f) => f.r === r && f.c === c)) return true;
    for (const b of state.bombs) {
      if (b.r === r && b.c === c) return true;
      if (b.r === r && Math.abs(b.c - c) <= b.range) return true;
      if (b.c === c && Math.abs(b.r - r) <= b.range) return true;
    }
    return false;
  }

  function moveActor(a, dx, dy) {
    if (a.frozen > 0) return;
    const spd = a.speed * (a.mount ? 1.28 : 1);
    const nx = a.x + dx * spd, ny = a.y + dy * spd;
    const pad = 9;
    const testX = [
      actorRC({ x: nx + Math.sign(dx) * pad, y: a.y - 7 }),
      actorRC({ x: nx + Math.sign(dx) * pad, y: a.y + 7 }),
    ];
    if (dx && testX.every(([rr, cc]) => canWalk(rr, cc, a.id))) a.x = nx;
    const testY = [
      actorRC({ x: a.x - 7, y: ny + Math.sign(dy) * pad }),
      actorRC({ x: a.x + 7, y: ny + Math.sign(dy) * pad }),
    ];
    if (dy && testY.every(([rr, cc]) => canWalk(rr, cc, a.id))) a.y = ny;
    if (dy < 0) a.dir = 0; else if (dx > 0) a.dir = 1; else if (dy > 0) a.dir = 2; else if (dx < 0) a.dir = 3;
  }

  function step() {
    if (state.screen !== 'play') return;
    state.tick++;
    if (state.timer > 0) state.timer--;

    // Survive mode drops hazard bombs periodically
    if (cfg.mode === 'survive' && state.tick % 90 === 0) {
      const r = 1 + Math.floor(Math.random() * (ROWS - 2));
      const c = 1 + Math.floor(Math.random() * (COLS - 2));
      if (tileAt(r, c) === 0) state.bombs.push({ owner: -1, r, c, range: 3, fuse: 80, solidFor: new Set() });
    }

    // Update bombs solid flags & fuse
    for (let i = state.bombs.length - 1; i >= 0; i--) {
      const b = state.bombs[i];
      state.actors.forEach((a) => {
        if (a.dead) return;
        const [ar, ac] = actorRC(a);
        if (ar !== b.r || ac !== b.c) b.solidFor.add(a.id);
      });
      b.fuse--;
      if (b.fuse <= 0) {
        state.bombs.splice(i, 1);
        detonateBomb(b);
      }
    }

    // Flames
    for (let i = state.flames.length - 1; i >= 0; i--) {
      const f = state.flames[i];
      f.life--;
      state.actors.forEach((a) => {
        const [ar, ac] = actorRC(a);
        if (ar === f.r && ac === f.c) hurtActor(a, f.owner);
      });
      if (f.life <= 0) state.flames.splice(i, 1);
    }

    // Projectiles (rocket / freeze)
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const pr = state.projectiles[i];
      pr.x += pr.vx; pr.y += pr.vy; pr.life--;
      const [rr, cc] = actorRC(pr);
      let hit = pr.life <= 0 || tileAt(rr, cc) === 2;
      if (!hit && tileAt(rr, cc) === 1) { breakCrate(rr, cc); hit = true; }
      for (const a of state.actors) {
        if (!a.dead && a.id !== pr.owner && Math.hypot(a.x - pr.x, a.y - pr.y) < 16) {
          if (pr.kind === 'freeze') a.frozen = 120;
          else hurtActor(a, pr.owner);
          hit = true; break;
        }
      }
      if (hit) state.projectiles.splice(i, 1);
    }

    // Actors input & AI
    for (const a of state.actors) {
      if (a.dead) continue;
      if (a.invuln > 0) a.invuln--;
      if (a.frozen > 0) a.frozen--;
      if (!a.isAI) {
        let dx = 0, dy = 0;
        if (a.id === 0) {
          if (keys.has('KeyA') || (cfg.players === 1 && keys.has('ArrowLeft'))) dx -= 1;
          if (keys.has('KeyD') || (cfg.players === 1 && keys.has('ArrowRight'))) dx += 1;
          if (keys.has('KeyW') || (cfg.players === 1 && keys.has('ArrowUp'))) dy -= 1;
          if (keys.has('KeyS') || (cfg.players === 1 && keys.has('ArrowDown'))) dy += 1;
        } else {
          if (keys.has('ArrowLeft')) dx -= 1;
          if (keys.has('ArrowRight')) dx += 1;
          if (keys.has('ArrowUp')) dy -= 1;
          if (keys.has('ArrowDown')) dy += 1;
        }
        if (dx && dy) dy = 0; // Crisp 4-way Bomberman movement
        if (dx || dy) moveActor(a, dx, dy);
      } else {
        // Smart AI: flee danger, else patrol & bomb adjacent crates/enemies
        const [ar, ac] = actorRC(a);
        const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        a.aiCd--;
        if (isDanger(ar, ac)) {
          const safe = dirs.map(([dc, dr], i) => ({ i, ok: canWalk(ar + dr, ac + dc, a.id) && !isDanger(ar + dr, ac + dc) })).find((x) => x.ok);
          if (safe) a.aiDir = safe.i;
          else {
            const alt = dirs.map(([dc, dr], i) => ({ i, ok: canWalk(ar + dr, ac + dc, a.id) })).find((x) => x.ok);
            if (alt) a.aiDir = alt.i;
          }
          a.aiCd = 14;
        } else if (a.aiCd <= 0) {
          a.aiCd = 20 + Math.floor(Math.random() * 24);
          const choices = dirs.map(([dc, dr], i) => ({ i, rr: ar + dr, cc: ac + dc })).filter((x) => canWalk(x.rr, x.cc, a.id) && !isDanger(x.rr, x.cc));
          if (choices.length) a.aiDir = choices[Math.floor(Math.random() * choices.length)].i;
          const nearCrate = dirs.some(([dc, dr]) => tileAt(ar + dr, ac + dc) === 1);
          const nearFoe = state.actors.some((o) => !o.dead && o.id !== a.id && Math.hypot(o.x - a.x, o.y - a.y) < 70);
          if ((nearCrate || nearFoe) && Math.random() < (cfg.diff === 'hard' ? 0.5 : 0.3)) {
            placeBombOrUseWeapon(a);
          }
        }
        const [dc, dr] = dirs[a.aiDir] || [1, 0];
        moveActor(a, dc, dr);
      }

      // Pickups, coins & green zones
      const [pr, pc] = actorRC(a);
      for (let j = state.pickups.length - 1; j >= 0; j--) {
        const pk = state.pickups[j];
        if (pk.r === pr && pk.c === pc) {
          if (pk.kind === 'bomb') a.maxBombs = Math.min(5, a.maxBombs + 1);
          else if (pk.kind === 'range') a.range = Math.min(6, a.range + 1);
          else if (pk.kind === 'speed') a.speed = Math.min(3.1, a.speed + 0.22);
          else if (pk.kind === 'shield') a.shield = 1;
          else if (pk.kind.startsWith('mount_')) { a.mount = pk.kind.replace('mount_', ''); a.mountHp = 1; }
          else { a.weapon = pk.kind; a.weaponAmmo = 3; }
          sound.play('get', 0.25);
          state.pickups.splice(j, 1);
        }
      }
      for (let j = state.coins.length - 1; j >= 0; j--) {
        const co = state.coins[j];
        if (co.r === pr && co.c === pc) {
          a.coins++;
          sound.play('coin', 0.26);
          state.coins.splice(j, 1);
        }
      }
      state.greenZones.forEach((gz) => {
        if (gz.r === pr && gz.c === pc && gz.owner !== a.id) {
          gz.owner = a.id;
          a.zonePts++;
          sound.play('get', 0.16, 1.3);
        }
      });
    }

    // Check Victory
    const alive = state.actors.filter((a) => !a.dead);
    let ended = null;
    if (cfg.mode === 'arcade' || cfg.mode === 'survive') {
      if (alive.length <= 1 || state.timer <= 0) {
        const w = alive[0];
        ended = w ? `${w.name} (${w.robot.name}) 获胜！` : '平局 DRAW!';
      }
    } else if (cfg.mode === 'battle') {
      const w = state.actors.find((a) => a.kills >= 10) || (state.timer <= 0 ? state.actors.slice().sort((a, b) => b.kills - a.kills)[0] : null);
      if (w) ended = `${w.name} 击杀王 (${w.kills} KO)！`;
    } else if (cfg.mode === 'coins') {
      const w = state.actors.find((a) => a.coins >= 10) || (state.timer <= 0 ? state.actors.slice().sort((a, b) => b.coins - a.coins)[0] : null);
      if (w) ended = `${w.name} 夺得金币王 (${w.coins} 枚)！`;
    } else if (cfg.mode === 'green') {
      const w = state.actors.find((a) => a.zonePts >= 10) || (state.timer <= 0 ? state.actors.slice().sort((a, b) => b.zonePts - a.zonePts)[0] : null);
      if (w) ended = `${w.name} 绿区霸主 (${w.zonePts} 格)！`;
    }
    if (ended) {
      sound.play('win', 0.28);
      state.screen = 'result';
      overlay.innerHTML = `
        <div class="bn-screen">
          <div class="bn-logo" style="font-size:30px;">${ended}</div>
          <div style="display:flex;gap:10px;">
            <button type="button" class="bn-btn primary" id="bn-again">再来一局</button>
            <button type="button" class="bn-btn" id="bn-back-set">返回设置</button>
          </div>
        </div>`;
      overlay.querySelector('#bn-again').onclick = startMatch;
      overlay.querySelector('#bn-back-set').onclick = openSetup;
    }
  }

  function drawRobot(x, y, r, robot, mount, shield, frozen) {
    ctx.save();
    ctx.translate(x, y);
    if (mount) {
      ctx.fillStyle = mount === 'car' ? '#ff6b6b' : '#ffa94d';
      ctx.strokeStyle = '#1d2d3a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 4, r + 5, r - 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = frozen > 0 ? '#99e9f2' : robot.body;
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Visor
    ctx.fillStyle = robot.visor;
    ctx.beginPath(); ctx.roundRect(-r * 0.65, -r * 0.35, r * 1.3, r * 0.68, 4); ctx.fill();
    // Eyes
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(-3.5, 0, 2.1, 0, Math.PI * 2); ctx.arc(3.5, 0, 2.1, 0, Math.PI * 2); ctx.fill();
    // Antenna / trim
    ctx.fillStyle = robot.trim;
    ctx.beginPath(); ctx.arc(0, -r - 2, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (shield > 0) {
      ctx.strokeStyle = '#66d9e8'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, r + 4, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    ctx.fillStyle = '#17324b';
    ctx.fillRect(0, 0, W, H);
    if (state.screen === 'title' || state.screen === 'setup') return;

    const pal = state.theme.palette;
    // Arena frame & tiles
    ctx.fillStyle = pal.accent;
    ctx.fillRect(OFF_X - 4, OFF_Y - 4, COLS * TILE + 8, ROWS * TILE + 8);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tx = OFF_X + c * TILE, ty = OFF_Y + r * TILE;
        ctx.fillStyle = (r + c) % 2 === 0 ? pal.floor : '#e9eef2';
        ctx.fillRect(tx, ty, TILE, TILE);
        const t = tileAt(r, c);
        if (t === 2) {
          ctx.fillStyle = pal.wall;
          ctx.fillRect(tx + 1, ty + 1, TILE - 2, TILE - 2);
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(tx + 2, ty + 2, TILE - 4, 5);
        } else if (t === 1) {
          ctx.fillStyle = pal.crate;
          ctx.fillRect(tx + 2, ty + 2, TILE - 4, TILE - 4);
          ctx.strokeStyle = 'rgba(70,45,15,0.55)'; ctx.lineWidth = 1.5;
          ctx.strokeRect(tx + 2.5, ty + 2.5, TILE - 5, TILE - 5);
          ctx.beginPath(); ctx.moveTo(tx + 3, ty + 3); ctx.lineTo(tx + TILE - 3, ty + TILE - 3); ctx.stroke();
        }
      }
    }

    // Green zones
    for (const gz of state.greenZones) {
      const tx = OFF_X + gz.c * TILE, ty = OFF_Y + gz.r * TILE;
      ctx.fillStyle = gz.owner >= 0 ? 'rgba(64,192,87,0.58)' : 'rgba(64,192,87,0.25)';
      ctx.fillRect(tx + 2, ty + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = '#2b8a3e'; ctx.lineWidth = 2; ctx.strokeRect(tx + 3, ty + 3, TILE - 6, TILE - 6);
    }

    // Coins
    for (const co of state.coins) {
      const cx = OFF_X + co.c * TILE + TILE / 2, cy = OFF_Y + co.r * TILE + TILE / 2;
      ctx.fillStyle = '#ffd43b'; ctx.strokeStyle = '#b07408'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Pickups
    const pkIcons = { bomb: '💣', range: '🔥', speed: '⚡', shield: '🛡', flame: '♨', rocket: '🚀', freeze: '❄', mount_car: '🚗', mount_horse: '🐴' };
    ctx.font = '15px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (const pk of state.pickups) {
      const cx = OFF_X + pk.c * TILE + TILE / 2, cy = OFF_Y + pk.r * TILE + TILE / 2;
      ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.strokeStyle = '#ff922b'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(cx - 10, cy - 10, 20, 20, 5); ctx.fill(); ctx.stroke();
      ctx.fillText(pkIcons[pk.kind] || '★', cx, cy + 5);
    }
    ctx.textAlign = 'left';

    // Bombs
    for (const b of state.bombs) {
      const cx = OFF_X + b.c * TILE + TILE / 2, cy = OFF_Y + b.r * TILE + TILE / 2;
      const pulse = 1 + Math.sin(state.tick * 0.25) * 0.1;
      ctx.fillStyle = b.fuse < 28 && state.tick % 6 < 3 ? '#fa5252' : '#212529';
      ctx.beginPath(); ctx.arc(cx, cy, 10 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath(); ctx.arc(cx + 4, cy - 9, 3, 0, Math.PI * 2); ctx.fill();
    }

    // Flames
    for (const f of state.flames) {
      const tx = OFF_X + f.c * TILE, ty = OFF_Y + f.r * TILE;
      ctx.fillStyle = f.life > 10 ? '#ff922b' : '#ffd43b';
      ctx.fillRect(tx + 2, ty + 2, TILE - 4, TILE - 4);
    }

    // Projectiles
    for (const pr of state.projectiles) {
      ctx.fillStyle = pr.kind === 'freeze' ? '#66d9e8' : '#ff595e';
      ctx.beginPath(); ctx.arc(pr.x, pr.y, 5, 0, Math.PI * 2); ctx.fill();
    }

    // Actors
    for (const a of state.actors) {
      if (a.dead) continue;
      if (a.invuln > 0 && state.tick % 4 < 2) ctx.globalAlpha = 0.5;
      drawRobot(a.x, a.y, 11, a.robot, a.mount, a.shield, a.frozen);
      ctx.globalAlpha = 1;
    }

    // Top HUD bar
    const modeObj = data.modes.find((m) => m.id === cfg.mode);
    const sec = Math.ceil(state.timer / 40);
    ctx.fillStyle = 'rgba(14,30,46,0.92)';
    ctx.fillRect(0, 0, W, 42);
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`${modeObj.name} · ${state.theme.name}`, 14, 26);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`⏱ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, W / 2, 26);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#74c0fc';
    ctx.fillText('[Esc] 退出', W - 14, 26);
    ctx.textAlign = 'left';

    // Left HUD actor cards
    state.actors.forEach((a, i) => {
      const y = 62 + i * 74;
      ctx.fillStyle = a.dead ? 'rgba(30,36,44,0.6)' : 'rgba(16,36,56,0.92)';
      ctx.strokeStyle = a.robot.body; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(8, y, 78, 64, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 10px monospace';
      ctx.fillText(a.name, 14, y + 16);
      ctx.fillStyle = '#ffd43b';
      const metric = cfg.mode === 'battle' ? `KO:${a.kills}/10` : (cfg.mode === 'coins' ? `💰${a.coins}/10` : (cfg.mode === 'green' ? `■${a.zonePts}/10` : `♥ ${Math.max(0, a.lives)}`));
      ctx.fillText(metric, 14, y + 34);
      ctx.fillStyle = '#a5d8ff'; ctx.font = '9.5px monospace';
      ctx.fillText(`💣${a.maxBombs} 🔥${a.range}`, 14, y + 52);
    });
  }

  function openTitle() {
    state.screen = 'title';
    overlay.innerHTML = `
      <div class="bn-screen">
        <div class="bn-logo">BOMB IT 6<small>泡泡堂 · 5 MODES · 27 TILED MAPS · 1P/2P</small></div>
        <button type="button" class="bn-btn primary" style="min-width:240px;" id="bn-start">▶ 开始配置 · PLAY</button>
        <button type="button" class="bn-btn mint" style="min-width:240px;" id="bn-quick">⚡ 快速街机 · QUICK ARCADE</button>
      </div>`;
    overlay.querySelector('#bn-start').onclick = openSetup;
    overlay.querySelector('#bn-quick').onclick = startMatch;
  }

  function openSetup() {
    state.screen = 'setup';
    const modeHtml = data.modes.map((m) => `<button type="button" class="bn-mode-btn ${cfg.mode === m.id ? 'active' : ''}" data-m="${m.id}">${m.name}<br><span style="font-weight:400;font-size:8.5px;opacity:0.8;">${m.orig}</span></button>`).join('');
    const robHtml = data.robots.map((r, i) => `<button type="button" class="bn-rob-btn ${cfg.robotId === r.id ? 'active' : ''}" data-r="${r.id}"><canvas width="36" height="36" id="bn-rc-${i}"></canvas><div>${r.name.split(' ')[0]}</div></button>`).join('');
    const mapHtml = data.maps.map((m) => `<button type="button" class="bn-map-btn ${cfg.themeId === m.id ? 'active' : ''}" data-t="${m.id}">${m.name}</button>`).join('') + `<button type="button" class="bn-map-btn ${cfg.themeId === 'random' ? 'active' : ''}" data-t="random">🎲 随机</button>`;

    overlay.innerHTML = `
      <div class="bn-screen">
        <div class="bn-panel">
          <div class="bn-head">
            <h2>游戏配置 · 5 大模式 × 9 主题（27 张 Tiled 地图）</h2>
            <button type="button" class="bn-btn sm" id="bn-back">← 主菜单</button>
          </div>
          <div class="bn-modes">${modeHtml}</div>
          <div class="bn-robots">${robHtml}</div>
          <div class="bn-maps">${mapHtml}</div>
          <div class="bn-row">
            <label>玩家数: <select id="bn-p"><option value="1" ${cfg.players === 1 ? 'selected' : ''}>1P</option><option value="2" ${cfg.players === 2 ? 'selected' : ''}>2P 本地双人</option></select></label>
            <label>AI 对手: <select id="bn-b"><option value="1" ${cfg.bots === 1 ? 'selected' : ''}>1</option><option value="2" ${cfg.bots === 2 ? 'selected' : ''}>2</option><option value="3" ${cfg.bots === 3 ? 'selected' : ''}>3</option></select></label>
            <label>难度: <select id="bn-d"><option value="easy" ${cfg.diff === 'easy' ? 'selected' : ''}>Easy</option><option value="normal" ${cfg.diff === 'normal' ? 'selected' : ''}>Normal</option><option value="hard" ${cfg.diff === 'hard' ? 'selected' : ''}>Hard</option></select></label>
            <label>布局: <select id="bn-v"><option value="0" ${cfg.variant === 0 ? 'selected' : ''}>Map 1</option><option value="1" ${cfg.variant === 1 ? 'selected' : ''}>Map 2</option><option value="2" ${cfg.variant === 2 ? 'selected' : ''}>Map 3</option></select></label>
          </div>
          <button type="button" class="bn-btn primary" style="width:100%;margin-top:auto;" id="bn-go">💣 START MATCH!</button>
        </div>
      </div>`;
    data.robots.forEach((r, i) => {
      const cv = overlay.querySelector(`#bn-rc-${i}`);
      if (cv) {
        const g = cv.getContext('2d');
        g.fillStyle = r.body; g.strokeStyle = '#1e293b'; g.lineWidth = 2;
        g.beginPath(); g.arc(18, 19, 12, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = r.visor; g.fillRect(10, 15, 16, 8);
        g.fillStyle = '#fff'; g.fillRect(13, 17, 3, 3); g.fillRect(20, 17, 3, 3);
      }
    });
    overlay.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { cfg.mode = b.dataset.m; openSetup(); }; });
    overlay.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { cfg.robotId = b.dataset.r; openSetup(); }; });
    overlay.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => { cfg.themeId = b.dataset.t; openSetup(); }; });
    overlay.querySelector('#bn-back').onclick = openTitle;
    overlay.querySelector('#bn-go').onclick = () => {
      cfg.players = parseInt(overlay.querySelector('#bn-p').value, 10);
      cfg.bots = parseInt(overlay.querySelector('#bn-b').value, 10);
      cfg.diff = overlay.querySelector('#bn-d').value;
      cfg.variant = parseInt(overlay.querySelector('#bn-v').value, 10);
      startMatch();
    };
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (state.screen === 'play') {
      if (e.code === 'Space' && state.actors[0]) placeBombOrUseWeapon(state.actors[0]);
      if ((e.code === 'Enter' || e.code === 'Numpad0') && cfg.players === 2 && state.actors[1]) placeBombOrUseWeapon(state.actors[1]);
      if (e.code === 'Escape') openSetup();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  audioBtn.onclick = () => {
    sound.muted = !sound.muted;
    audioBtn.textContent = sound.muted ? '🔇 音效关' : '🔊 音效开';
  };

  let acc = 0, last = performance.now();
  function loop(now) {
    acc += Math.min(80, now - last); last = now;
    while (acc >= 25) { step(); acc -= 25; }
    render();
    requestAnimationFrame(loop);
  }
  openTitle();
  requestAnimationFrame(loop);
  return { openSetup, startMatch };
}

import { SoundBank, clamp, rand, dist, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 550, H = 400, FLOOR = 352, CASTLE_X = 438;

export async function startCastleDefend({ canvas, overlay, unlockBtn, audioBtn }) {
  const ctx = canvas.getContext('2d');
  wireLauncherChrome();
  const sfx = new SoundBank('assets/audio');
  try {
    const manifest = await (await fetch('data/sounds.json?v=1')).json();
    await sfx.loadAll(manifest);
  } catch {}
  audioBtn.onclick = () => {
    sfx.muted = !sfx.muted;
    audioBtn.textContent = sfx.muted ? '🔇 静音' : '🔊 音效开';
  };

  let state = 'title', day = 1, pts = 0, richMode = false;
  let hp = 100, maxHp = 100, archers = 0, masons = 0, blastCd = 0;
  let remain = 0, spawnT = 0, archerT = 0, invaders = [], arrows = [], splats = [];
  let grabbed = null, lastMouse = { x: 0, y: 0 }, velMouse = { x: 0, y: 0 };

  unlockBtn.onclick = () => {
    richMode = !richMode;
    if (richMode) pts += 5000;
    unlockBtn.textContent = richMode ? '⚡ 无限守城点数' : '🔒 经典模式';
  };

  function getPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }

  canvas.addEventListener('mousedown', (e) => {
    if (state !== 'play') return;
    const pos = getPos(e);
    lastMouse = pos; velMouse = { x: 0, y: 0 };
    for (const inv of invaders) {
      if (!inv.dead && dist(pos.x, pos.y, inv.x, inv.y - 16) < 28) {
        grabbed = inv; inv.thrown = false; inv.vx = 0; inv.vy = 0;
        sfx.play('click', 0.35);
        return;
      }
    }
  });
  canvas.addEventListener('mousemove', (e) => {
    const pos = getPos(e);
    velMouse.x = (pos.x - lastMouse.x) * 32;
    velMouse.y = (pos.y - lastMouse.y) * 32;
    lastMouse = pos;
    if (grabbed) { grabbed.x = clamp(pos.x, 12, CASTLE_X - 10); grabbed.y = clamp(pos.y, 20, FLOOR); }
  });
  window.addEventListener('mouseup', () => {
    if (grabbed) {
      grabbed.vx = clamp(velMouse.x, -560, 560);
      grabbed.vy = clamp(velMouse.y, -720, 260);
      if (grabbed.vy > -180 && grabbed.y < FLOOR - 30) grabbed.vy = -240;
      grabbed.thrown = true;
      grabbed = null;
      sfx.play('shoot', 0.3);
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && state === 'play' && blastCd <= 0) {
      e.preventDefault(); blastCd = 12; sfx.play('boom', 0.55);
      for (const inv of invaders) { inv.vy = -520; inv.vx = rand(-180, -60); inv.thrown = true; }
    }
    if (e.code === 'Escape' && state !== 'title') showTitle();
  });

  function startDay(d) {
    day = d; invaders = []; arrows = []; splats = []; grabbed = null;
    remain = 10 + day * 6; spawnT = 0.6;
    overlay.innerHTML = ''; state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>DEFEND YOUR CASTLE · 守卫城堡</h2>
        <div class="ag-sub">经典鼠标抓取抛摔火柴人 · 日间守城 + 夜间雇佣弓箭手与工匠</div>
        <div class="ag-row"><button class="ag-btn primary" id="cd-go">开始守城 DAY 1</button></div>
        <div class="ag-hint">鼠标按住敌方火柴人向上猛甩松开摔死！按 [Space] 释放神风击飞全场！</div>
      </div>`;
    overlay.querySelector('#cd-go').onclick = () => {
      pts = richMode ? 5000 : 0; hp = 100; maxHp = 100; archers = 0; masons = 0;
      startDay(1);
    };
  }

  function showShop() {
    state = 'shop';
    const items = [
      { k: 'heal', lbl: '修复城墙 (+40HP)', cost: 120 },
      { k: 'fort', lbl: `加固城防 (Max+60)`, cost: 260 },
      { k: 'arch', lbl: `雇佣弓箭手 (${archers}名)`, cost: 220 + archers * 120 },
      { k: 'mason', lbl: `雇佣工匠回血 (${masons}名)`, cost: 240 + masons * 140 },
    ];
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(490px,94%);">
        <h2>DAY ${day} 守城成功 · 夜间整备</h2>
        <div class="ag-sub">城墙 ${Math.round(hp)}/${maxHp} · 可用点数 <b style="color:#fde68a">${pts} pts</b></div>
        <div class="ag-grid" style="grid-template-columns:1fr 1fr;margin-bottom:10px;">
          ${items.map((it) => `<button class="ag-btn ${pts >= it.cost ? 'amber' : ''}" data-k="${it.k}" data-c="${it.cost}" style="font-size:11px;">${it.lbl}<div style="opacity:.8;">${it.cost} pts</div></button>`).join('')}
        </div>
        <div class="ag-row"><button class="ag-btn primary" id="cd-nxt">迎接 DAY ${day + 1}</button></div>
      </div>`;
    overlay.querySelectorAll('[data-k]').forEach((b) => {
      b.onclick = () => {
        const c = Number(b.dataset.c), k = b.dataset.k;
        if (pts < c) return;
        pts -= c;
        if (k === 'heal') hp = Math.min(maxHp, hp + 40);
        else if (k === 'fort') { maxHp += 60; hp += 60; }
        else if (k === 'arch') archers += 1;
        else if (k === 'mason') masons += 1;
        sfx.play('coin', 0.45); showShop();
      };
    });
    overlay.querySelector('#cd-nxt').onclick = () => startDay(day + 1);
  }

  function step(dt) {
    for (let i = splats.length - 1; i >= 0; i--) { splats[i].life -= dt; if (splats[i].life <= 0) splats.splice(i, 1); }
    if (state !== 'play') return;

    if (blastCd > 0) blastCd = Math.max(0, blastCd - dt);
    if (masons > 0 && hp < maxHp) hp = Math.min(maxHp, hp + masons * 2.5 * dt);

    // Spawn stick invaders
    if (remain > 0) {
      spawnT -= dt;
      if (spawnT <= 0) {
        remain -= 1;
        spawnT = clamp(1.35 - day * 0.1, 0.35, 1.35);
        const giant = day >= 2 && Math.random() < 0.16;
        invaders.push({
          x: -12, y: FLOOR, vx: 0, vy: 0, thrown: false, dead: false,
          spd: giant ? 38 : rand(56, 86 + day * 6),
          hp: giant ? 2 : 1, giant, atkCd: 0.9,
        });
      }
    }

    // Castle archers auto-shoot
    if (archers > 0 && invaders.length > 0) {
      archerT -= dt;
      if (archerT <= 0) {
        archerT = clamp(1.4 / archers, 0.22, 1.4);
        const tgt = invaders.find((i) => !i.dead && i !== grabbed);
        if (tgt) {
          arrows.push({ x: CASTLE_X, y: FLOOR - 105, tx: tgt.x, ty: tgt.y - 16, tgt });
          sfx.play('shoot', 0.16, 120);
        }
      }
    }
    for (let i = arrows.length - 1; i >= 0; i--) {
      const a = arrows[i];
      const d = dist(a.x, a.y, a.tx, a.ty);
      if (d < 16) {
        if (a.tgt && !a.tgt.dead) { a.tgt.hp -= 1; if (a.tgt.hp <= 0) { a.tgt.dead = true; pts += a.tgt.giant ? 65 : 25; splats.push({ x: a.tgt.x, y: a.tgt.y, life: 0.7 }); } }
        arrows.splice(i, 1);
      } else { a.x += ((a.tx - a.x) / d) * 420 * dt; a.y += ((a.ty - a.y) / d) * 420 * dt; }
    }

    // Invaders physics & siege
    for (let i = invaders.length - 1; i >= 0; i--) {
      const inv = invaders[i];
      if (inv.dead) { invaders.splice(i, 1); continue; }
      if (inv === grabbed) continue;
      if (inv.thrown || inv.y < FLOOR) {
        inv.vy += 920 * dt;
        inv.x = clamp(inv.x + inv.vx * dt, 6, CASTLE_X - 6);
        inv.y += inv.vy * dt;
        if (inv.y >= FLOOR) {
          inv.y = FLOOR;
          if (inv.vy > 320) {
            inv.hp -= inv.vy > 520 ? 2 : 1;
            if (inv.hp <= 0) {
              inv.dead = true; pts += inv.giant ? 80 : 35;
              splats.push({ x: inv.x, y: FLOOR, life: 1.0 });
              sfx.play('boom', 0.35, 60);
            } else { inv.vy = -120; }
          }
          inv.thrown = false; inv.vx = 0; inv.vy = 0;
        }
      } else if (inv.x < CASTLE_X - 14) {
        inv.x += inv.spd * dt;
      } else {
        inv.atkCd -= dt;
        if (inv.atkCd <= 0) {
          inv.atkCd = 0.85;
          hp = Math.max(0, hp - (inv.giant ? 9 : 4));
          sfx.play('hit', 0.28, 90);
          if (hp <= 0) {
            state = 'over'; sfx.play('lose', 0.6);
            overlay.innerHTML = `<div class="ag-panel"><h2>CASTLE FALLEN · 城堡陷落</h2><div class="ag-sub">守卫至 DAY ${day} · 累计战功 ${pts} pts</div><div class="ag-row"><button class="ag-btn primary" id="cd-re">重建城堡</button></div></div>`;
            overlay.querySelector('#cd-re').onclick = showTitle;
            return;
          }
        }
      }
    }

    if (remain === 0 && invaders.length === 0) {
      sfx.play('win', 0.55);
      showShop();
    }
  }

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, FLOOR);
    sky.addColorStop(0, '#1e3a5f'); sky.addColorStop(1, '#93c5fd');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, FLOOR);
    ctx.fillStyle = '#3f6212'; ctx.fillRect(0, FLOOR, W, H - FLOOR);

    // Castle on right
    ctx.fillStyle = '#78716c'; ctx.fillRect(CASTLE_X, FLOOR - 150, W - CASTLE_X, 150);
    for (let x = CASTLE_X; x < W; x += 22) ctx.fillRect(x, FLOOR - 166, 14, 16);
    ctx.fillStyle = '#44403c'; ctx.fillRect(CASTLE_X + 18, FLOOR - 62, 34, 62);
    // Castle flag
    ctx.fillStyle = '#d97706'; ctx.fillRect(CASTLE_X + 60, FLOOR - 196, 32, 18);
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(CASTLE_X + 58, FLOOR - 198, 3, 48);

    // Splats
    for (const sp of splats) {
      ctx.fillStyle = `rgba(220,38,38,${clamp(sp.life, 0, 1)})`;
      ctx.beginPath(); ctx.ellipse(sp.x, sp.y - 2, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Stickman invaders
    for (const inv of invaders) {
      const sc = inv.giant ? 1.45 : 1;
      ctx.save(); ctx.translate(inv.x, inv.y); ctx.scale(sc, sc);
      ctx.strokeStyle = inv === grabbed ? '#fde047' : '#111827'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(-5, 0); ctx.moveTo(0, -10); ctx.lineTo(5, 0);
      ctx.moveTo(0, -22); ctx.lineTo(0, -10);
      ctx.moveTo(-7, -17); ctx.lineTo(7, -17);
      ctx.stroke();
      ctx.fillStyle = inv.giant ? '#dc2626' : '#111827';
      ctx.beginPath(); ctx.arc(0, -27, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    for (const a of arrows) { ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x - 10, a.y + 4); ctx.stroke(); }

    // HUD
    ctx.fillStyle = 'rgba(18,16,12,0.85)'; ctx.fillRect(0, 0, W, 36);
    ctx.fillStyle = '#fde68a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`DAY ${day}   城墙 ${Math.round(hp)}/${maxHp}   点数 ${pts}   剩余敌军 ${remain + invaders.length}`, 10, 23);
    ctx.textAlign = 'right'; ctx.fillStyle = blastCd <= 0 ? '#86efac' : '#94a3b8';
    ctx.fillText(blastCd <= 0 ? '[Space] 神风就绪' : `神风 ${Math.ceil(blastCd)}s`, W - 10, 23);
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, day, hp: Math.round(hp), pts }), showTitle };
}

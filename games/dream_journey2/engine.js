import { SoundBank, clamp, rand, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 640, H = 480, FLOOR = 398;

const HEROES = [
  { id: 'wukong', name: '孙悟空', weapon: '如意金箍棒', col: '#f59e0b', robe: '#dc2626', hp: 220, mp: 120, atk: 24, spd: 230, s1: '烈焰闪', s2: '升龙斩', s3: '火魔斩' },
  { id: 'sanzang', name: '唐三藏', weapon: '九环锡杖', col: '#38bdf8', robe: '#f8fafc', hp: 185, mp: 180, atk: 20, spd: 205, s1: '玄冰破', s2: '水魔爆', s3: '紧箍咒' },
  { id: 'bajie', name: '猪八戒', weapon: '九齿钉耙', col: '#22c55e', robe: '#1e293b', hp: 290, mp: 105, atk: 28, spd: 188, s1: '圣盾', s2: '战争怒吼', s3: '旋滚球' },
];

const STAGES = [
  { name: '第一关 · 鬼门关', sky1: '#141a24', sky2: '#2d3b4e', floor: '#3e3a36', boss: '牛头马面', bossCol: '#ea580c', bossHp: 420, loot: '枯叶灵衫 (+60HP)' },
  { name: '第二关 · 奈何桥', sky1: '#122229', sky2: '#224752', floor: '#384647', boss: '孟婆', bossCol: '#0ea5e9', bossHp: 560, loot: '宣花袍 (+10ATK)' },
  { name: '第三关 · 望乡台', sky1: '#23171d', sky2: '#4d2b3a', floor: '#47363c', boss: '黑白无常', bossCol: '#e2e8f0', bossHp: 720, loot: '混元珍珠伞 (+80HP)' },
  { name: '第四关 · 判官殿', sky1: '#1d1a12', sky2: '#4a3d1f', floor: '#4d4430', boss: '崔判官', bossCol: '#f59e0b', bossHp: 900, loot: '紫金铃 (+15ATK)' },
  { name: '第五关 · 轮回殿', sky1: '#240f0f', sky2: '#5c1e1e', floor: '#3d2424', boss: '阎罗王', bossCol: '#ef4444', bossHp: 1180, loot: '十殿阎罗印 (通关)' },
];

export async function startDreamJourney2({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', heroIdx = 0, stageIdx = 0, unlockedStages = 1, unlimitedMp = false;
  let camX = 0, stageLen = 1720, souls = 0, level = 1, xp = 0, potions = 3, bonusAtk = 0, bonusHp = 0;
  let player = null, enemies = [], projs = [], particles = [], floats = [], spawnedWaves = new Set();
  const keys = {}, justPressed = {};

  unlockBtn.onclick = () => {
    unlimitedMp = !unlimitedMp;
    unlockedStages = unlimitedMp ? STAGES.length : Math.max(unlockedStages, 1);
    unlockBtn.textContent = unlimitedMp ? '⚡ 全关无限蓝' : '🔒 经典模式';
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
    if (e.code === 'Escape' && state !== 'title') showMap();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function addFloat(x, y, txt, col = '#fde047') {
    floats.push({ x, y, txt, col, life: 0.75 });
  }

  function burst(x, y, col, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(50, 210);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.18, 0.45), col, r: rand(2, 5) });
    }
  }

  function showTitle() {
    state = 'title';
    const cards = HEROES.map((h, i) => `
      <button class="ag-btn ${i === heroIdx ? 'primary' : ''}" data-hi="${i}">
        ${h.name}<div style="font-size:10px;opacity:.8;">${h.s1}·${h.s2}·${h.s3}</div>
      </button>`).join('');
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(510px,94%);">
        <h2>造梦西游 2 · 十殿阎罗篇</h2>
        <div class="ag-sub">横版西游动作 RPG · 升级仙术 · 收集法宝 · 决战地府 BOSS</div>
        <div class="ag-row" style="margin-bottom:10px;">${cards}</div>
        <div class="ag-row">
          <button class="ag-btn primary" id="dj-go">踏入地府 (开始游戏)</button>
        </div>
        <div class="ag-hint">A/D 移动 · W/K 跳 · J 攻击 · U/I/O 释放三大仙术 · H 喝回血丹</div>
      </div>`;
    overlay.querySelectorAll('[data-hi]').forEach((b) => {
      b.onclick = () => { heroIdx = Number(b.dataset.hi); sfx.play('click', 0.35); showTitle(); };
    });
    overlay.querySelector('#dj-go').onclick = () => {
      level = 1; xp = 0; souls = 0; potions = 3; bonusAtk = 0; bonusHp = 0;
      showMap();
    };
  }

  function showMap() {
    state = 'map';
    const btns = STAGES.map((st, i) => {
      const locked = i >= unlockedStages && !unlimitedMp;
      return `<button class="ag-btn ${locked ? '' : i === stageIdx ? 'primary' : 'amber'}" data-st="${i}" ${locked ? 'disabled style="opacity:.45;"' : ''}>${st.name} ${locked ? '🔒' : ''}</button>`;
    }).join('');
    overlay.innerHTML = `
      <div class="ag-panel" style="width:min(520px,94%);">
        <h2>地府关卡地图 · ${HEROES[heroIdx].name} Lv.${level}</h2>
        <div class="ag-sub">灵魂 ${souls} · 仙丹 ${potions} · 攻击加成 +${bonusAtk} · 生命加成 +${bonusHp}</div>
        <div class="ag-grid" style="grid-template-columns:1fr 1fr;margin-bottom:10px;">${btns}</div>
        <div class="ag-row">
          <button class="ag-btn" id="dj-buy">灵魂强化 (50魂 → +5攻/+1丹)</button>
          <button class="ag-btn" id="dj-home">重选角色</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-st]').forEach((b) => {
      b.onclick = () => startStage(Number(b.dataset.st));
    });
    overlay.querySelector('#dj-buy').onclick = () => {
      if (souls >= 50) { souls -= 50; bonusAtk += 5; potions += 1; sfx.play('coin', 0.45); showMap(); }
    };
    overlay.querySelector('#dj-home').onclick = showTitle;
  }

  function spawnWave(wx, isBoss) {
    const st = STAGES[stageIdx];
    if (isBoss) {
      enemies.push({
        boss: true, name: st.boss, x: wx + 170, y: FLOOR, vx: 0, vy: 0, facing: -1,
        hp: st.bossHp, maxHp: st.bossHp, col: st.bossCol, spd: 96 + stageIdx * 10,
        dmg: 22 + stageIdx * 5, cd: 1.1, hurtT: 0,
      });
      return;
    }
    const cnt = 3 + stageIdx;
    for (let i = 0; i < cnt; i++) {
      const ranged = i % 3 === 0;
      enemies.push({
        boss: false, ranged, x: wx + rand(120, 280), y: FLOOR, vx: 0, vy: 0, facing: -1,
        hp: (ranged ? 65 : 95) + stageIdx * 28, maxHp: (ranged ? 65 : 95) + stageIdx * 28,
        col: ranged ? '#38bdf8' : '#64748b', spd: ranged ? 72 : 95 + stageIdx * 8,
        dmg: 12 + stageIdx * 3, cd: rand(0.7, 1.5), hurtT: 0,
      });
    }
  }

  function startStage(idx) {
    stageIdx = idx;
    camX = 0; enemies = []; projs = []; particles = []; floats = []; spawnedWaves = new Set();
    const h = HEROES[heroIdx];
    const maxHp = h.hp + (level - 1) * 32 + bonusHp;
    const maxMp = h.mp + (level - 1) * 18;
    player = {
      def: h, x: 90, y: FLOOR, vx: 0, vy: 0, facing: 1,
      hp: maxHp, maxHp, mp: maxMp, maxMp,
      atk: h.atk + (level - 1) * 5 + bonusAtk,
      atkT: 0, hitDone: false, invuln: 0, shieldT: 0, skillT: 0, skillKind: '',
    };
    spawnWave(360, false);
    spawnedWaves.add(0);
    overlay.innerHTML = '';
    state = 'play';
    sfx.play('super', 0.4);
  }

  function gainXp(amt, soulAmt) {
    xp += amt; souls += soulAmt;
    const need = level * 90;
    if (xp >= need) {
      xp -= need; level += 1;
      player.maxHp += 32; player.hp = player.maxHp;
      player.maxMp += 18; player.mp = player.maxMp;
      player.atk += 5;
      addFloat(player.x, player.y - 72, `LEVEL UP! Lv.${level}`, '#22c55e');
      sfx.play('win', 0.5);
    }
  }

  function hitEnemiesInBox(x1, x2, dmg, knock, col) {
    for (const e of enemies) {
      if (e.x >= x1 && e.x <= x2 && Math.abs(e.y - player.y) < 75) {
        e.hp -= dmg;
        e.hurtT = 0.18;
        e.x += player.facing * knock;
        addFloat(e.x, e.y - 54, `-${Math.round(dmg)}`, col);
        burst(e.x, e.y - 30, col, 7);
        sfx.play('hit', 0.4);
      }
    }
  }

  function step(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      floats[i].life -= dt; floats[i].y -= 36 * dt;
      if (floats[i].life <= 0) floats.splice(i, 1);
    }

    if (state !== 'play') {
      for (const k in justPressed) delete justPressed[k];
      return;
    }

    const p = player;
    p.mp = unlimitedMp ? p.maxMp : Math.min(p.maxMp, p.mp + dt * 9);
    if (p.invuln > 0) p.invuln -= dt;
    if (p.shieldT > 0) p.shieldT -= dt;
    if (p.skillT > 0) p.skillT -= dt;

    // Movement
    const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (mx !== 0) p.facing = mx;
    p.x = clamp(p.x + mx * p.def.spd * dt, 26, stageLen - 26);

    if ((justPressed.KeyW || justPressed.KeyK || justPressed.Space) && p.y >= FLOOR - 1) {
      p.vy = -470;
      sfx.play('jump', 0.35);
    }
    p.vy += 1260 * dt;
    p.y += p.vy * dt;
    if (p.y > FLOOR) { p.y = FLOOR; p.vy = 0; }

    // Potion
    if (justPressed.KeyH && potions > 0 && p.hp < p.maxHp) {
      potions -= 1;
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.45));
      addFloat(p.x, p.y - 68, '+HP 仙丹', '#22c55e');
      sfx.play('coin', 0.45);
    }

    // Basic Attack
    if (justPressed.KeyJ && p.atkT <= 0) {
      p.atkT = 0.24; p.hitDone = false;
      sfx.play('shoot', 0.35);
    }
    if (p.atkT > 0) {
      p.atkT -= dt;
      if (!p.hitDone && p.atkT < 0.14) {
        p.hitDone = true;
        if (p.def.id === 'sanzang') {
          projs.push({ friendly: true, x: p.x + p.facing * 24, y: p.y - 34, vx: p.facing * 390, dmg: p.atk, col: '#38bdf8', r: 8, life: 1.0 });
        } else {
          const x1 = p.facing > 0 ? p.x : p.x - 74;
          const x2 = p.facing > 0 ? p.x + 74 : p.x;
          hitEnemiesInBox(x1, x2, p.atk, 16, '#fde047');
        }
      }
    }

    // Skills U / I / O
    if (justPressed.KeyU && (p.mp >= 22 || unlimitedMp)) {
      if (!unlimitedMp) p.mp -= 22;
      p.skillT = 0.28; p.skillKind = 's1';
      if (p.def.id === 'wukong') {
        p.x = clamp(p.x + p.facing * 120, 26, stageLen - 26);
        p.invuln = 0.35;
        hitEnemiesInBox(p.x - 80, p.x + 80, p.atk * 1.5, 18, '#f97316');
      } else if (p.def.id === 'sanzang') {
        projs.push({ friendly: true, x: p.x + p.facing * 26, y: p.y - 36, vx: p.facing * 440, dmg: p.atk * 1.7, col: '#7dd3fc', r: 15, life: 1.2, pierce: true });
      } else {
        p.shieldT = 4.0;
        addFloat(p.x, p.y - 68, '圣盾护体!', '#22c55e');
      }
      sfx.play('super', 0.45);
    }
    if (justPressed.KeyI && (p.mp >= 35 || unlimitedMp)) {
      if (!unlimitedMp) p.mp -= 35;
      p.skillT = 0.36; p.skillKind = 's2';
      p.vy = -340;
      hitEnemiesInBox(p.x - 95, p.x + 95, p.atk * 2.1, 24, p.def.col);
      burst(p.x, p.y - 32, p.def.col, 16);
      sfx.play('super', 0.5);
    }
    if (justPressed.KeyO && (p.mp >= 55 || unlimitedMp)) {
      if (!unlimitedMp) p.mp -= 55;
      p.skillT = 0.48; p.skillKind = 's3';
      hitEnemiesInBox(p.x - 165, p.x + 165, p.atk * 3.1, 36, '#ef4444');
      burst(p.x, p.y - 40, '#ef4444', 24);
      addFloat(p.x, p.y - 78, `${p.def.s3}!!`, '#f97316');
      sfx.play('boom', 0.55);
    }
    for (const k in justPressed) delete justPressed[k];

    // Wave triggers
    const triggers = [360, 760, 1140, 1440];
    triggers.forEach((tx, idx) => {
      if (!spawnedWaves.has(idx) && p.x > tx - 140) {
        spawnedWaves.add(idx);
        spawnWave(tx, idx === 3);
      }
    });

    camX = clamp(p.x - W * 0.42, 0, stageLen - W);

    // Projectiles
    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      pr.life -= dt; pr.x += pr.vx * dt;
      if (pr.friendly) {
        for (const e of enemies) {
          if (Math.abs(pr.x - e.x) < (e.boss ? 34 : 22) && Math.abs(pr.y - (e.y - 32)) < 42) {
            e.hp -= pr.dmg; e.hurtT = 0.16;
            addFloat(e.x, e.y - 54, `-${Math.round(pr.dmg)}`, pr.col);
            burst(e.x, e.y - 30, pr.col, 6);
            sfx.play('hit', 0.35);
            if (!pr.pierce) { pr.life = 0; break; }
          }
        }
      } else {
        if (Math.abs(pr.x - p.x) < 20 && Math.abs(pr.y - (p.y - 32)) < 36 && p.invuln <= 0) {
          const dmg = p.shieldT > 0 ? Math.round(pr.dmg * 0.3) : pr.dmg;
          p.hp = Math.max(0, p.hp - dmg);
          p.invuln = 0.55; pr.life = 0;
          addFloat(p.x, p.y - 58, `-${dmg}`, '#ef4444');
          sfx.play('hit', 0.45);
        }
      }
      if (pr.life <= 0) projs.splice(i, 1);
    }

    // Enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hp <= 0) {
        gainXp(e.boss ? 140 : 32, e.boss ? 90 : 18);
        burst(e.x, e.y - 28, '#f59e0b', e.boss ? 24 : 10);
        sfx.play('boom', 0.45);
        enemies.splice(i, 1);
        continue;
      }
      if (e.hurtT > 0) { e.hurtT -= dt; continue; }
      const dx = p.x - e.x;
      e.facing = dx >= 0 ? 1 : -1;
      const distX = Math.abs(dx);
      const pref = e.ranged ? 190 : (e.boss ? 50 : 36);
      if (distX > pref) e.x += e.facing * e.spd * dt;
      else {
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd = e.boss ? 1.15 : 1.35;
          if (e.ranged || (e.boss && Math.random() < 0.45)) {
            projs.push({ friendly: false, x: e.x + e.facing * 20, y: e.y - 34, vx: e.facing * 260, dmg: e.dmg, col: '#f43f5e', r: 9, life: 1.4 });
            sfx.play('shoot', 0.35);
          } else if (distX < 62 && Math.abs(p.y - e.y) < 42 && p.invuln <= 0) {
            const dmg = p.shieldT > 0 ? Math.round(e.dmg * 0.35) : e.dmg;
            p.hp = Math.max(0, p.hp - dmg);
            p.invuln = 0.65;
            addFloat(p.x, p.y - 58, `-${dmg}`, '#ef4444');
            sfx.play('hit', 0.45);
          }
        }
      }
    }

    if (p.hp <= 0) {
      state = 'over';
      sfx.play('lose', 0.5);
      overlay.innerHTML = `<div class="ag-panel"><h2>魂飞魄散 · 挑战失败</h2><div class="ag-sub">可在地府地图消耗灵魂强化属性后继续挑战！</div><div class="ag-row"><button class="ag-btn primary" id="dj-re">再闯本关</button><button class="ag-btn" id="dj-map">返回地图</button></div></div>`;
      overlay.querySelector('#dj-re').onclick = () => startStage(stageIdx);
      overlay.querySelector('#dj-map').onclick = showMap;
      return;
    }

    if (spawnedWaves.has(3) && enemies.length === 0) {
      const st = STAGES[stageIdx];
      unlockedStages = Math.max(unlockedStages, Math.min(STAGES.length, stageIdx + 2));
      if (stageIdx % 2 === 0) bonusHp += 60; else bonusAtk += 10;
      potions += 1;
      state = 'clear';
      sfx.play('win', 0.6);
      const doneAll = stageIdx === STAGES.length - 1;
      overlay.innerHTML = `<div class="ag-panel"><h2>${doneAll ? '🏆 大闹地府 · 全关通关!' : `${st.name} 通关!`}</h2><div class="ag-sub">击败 ${st.boss} · 获得法宝：${st.loot}</div><div class="ag-row">${doneAll ? '' : '<button class="ag-btn primary" id="dj-nxt">下一关</button>'}<button class="ag-btn amber" id="dj-map">返回地府地图</button></div></div>`;
      const nxt = overlay.querySelector('#dj-nxt');
      if (nxt) nxt.onclick = () => startStage(stageIdx + 1);
      overlay.querySelector('#dj-map').onclick = showMap;
    }
  }

  function draw() {
    const st = STAGES[stageIdx];
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, st.sky1); g.addColorStop(0.8, st.sky2); g.addColorStop(1, '#100d0b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // Underworld lanterns / arches
    for (let x = -((camX * 0.5) % 160); x < W + 80; x += 160) {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(x, 120, 18, FLOOR - 120);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath(); ctx.arc(x + 9, 155, 8, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = st.floor;
    ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = '#e59224';
    ctx.fillRect(0, FLOOR, W, 3);

    if (player) {
      // Enemies
      for (const e of enemies) {
        const sx = e.x - camX, sc = e.boss ? 1.55 : 1;
        ctx.save();
        ctx.translate(sx, e.y);
        ctx.scale(e.facing * sc, sc);
        ctx.fillStyle = e.hurtT > 0 ? '#fff' : e.col;
        ctx.fillRect(-12, -46, 24, 38);
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath(); ctx.arc(0, -54, 10, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#1f2937'; ctx.fillRect(sx - 18 * sc, e.y - 72 * sc, 36 * sc, 5);
        ctx.fillStyle = '#ef4444'; ctx.fillRect(sx - 18 * sc, e.y - 72 * sc, 36 * sc * clamp(e.hp / e.maxHp, 0, 1), 5);
        if (e.boss) {
          ctx.fillStyle = '#ffe09c'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(e.name, sx, e.y - 120);
        }
      }

      // Player
      const sx = player.x - camX;
      ctx.save();
      ctx.translate(sx, player.y);
      if (player.invuln > 0 && Math.floor(player.invuln * 15) % 2 === 0) ctx.globalAlpha = 0.5;
      if (player.shieldT > 0) {
        ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, -32, 30, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.scale(player.facing, 1);
      ctx.fillStyle = player.def.robe; ctx.fillRect(-11, -46, 22, 34);
      ctx.fillStyle = '#fde2c4'; ctx.beginPath(); ctx.arc(0, -54, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = player.def.col; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -58, 10, Math.PI, 0); ctx.stroke();
      // Weapon
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4;
      const sw = player.atkT > 0 ? 0.15 : -0.9;
      ctx.beginPath(); ctx.moveTo(4, -30); ctx.lineTo(4 + Math.cos(sw) * 44, -30 + Math.sin(sw) * 44); ctx.stroke();
      if (player.skillT > 0) {
        ctx.strokeStyle = player.def.col; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(10, -32, 46, -1.3, 1.3); ctx.stroke();
      }
      ctx.restore();

      for (const pr of projs) {
        ctx.fillStyle = pr.col;
        ctx.beginPath(); ctx.arc(pr.x - camX, pr.y, pr.r, 0, Math.PI * 2); ctx.fill();
      }
      for (const pt of particles) {
        ctx.fillStyle = pt.col;
        ctx.beginPath(); ctx.arc(pt.x - camX, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
      }
      for (const fl of floats) {
        ctx.fillStyle = fl.col; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(fl.txt, fl.x - camX, fl.y);
      }

      // HUD top-left + skill hotbar bottom
      ctx.fillStyle = 'rgba(15,12,10,0.85)'; ctx.fillRect(10, 10, 260, 56);
      ctx.strokeStyle = '#e59224'; ctx.lineWidth = 1.5; ctx.strokeRect(10, 10, 260, 56);
      ctx.fillStyle = '#ffe09c'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`${player.def.name} Lv.${level}  魂:${souls}  丹:${potions}`, 18, 27);
      ctx.fillStyle = '#374151'; ctx.fillRect(18, 33, 240, 10);
      ctx.fillStyle = '#dc2626'; ctx.fillRect(18, 33, 240 * clamp(player.hp / player.maxHp, 0, 1), 10);
      ctx.fillStyle = '#374151'; ctx.fillRect(18, 47, 240, 10);
      ctx.fillStyle = '#2563eb'; ctx.fillRect(18, 47, 240 * clamp(player.mp / player.maxMp, 0, 1), 10);

      ctx.fillStyle = 'rgba(15,12,10,0.85)'; ctx.fillRect(W - 210, 10, 200, 30);
      ctx.fillStyle = '#fde68a'; ctx.textAlign = 'right';
      ctx.fillText(st.name, W - 18, 30);

      // Bottom skill bar
      ctx.fillStyle = 'rgba(15,12,10,0.86)'; ctx.fillRect(110, H - 46, W - 220, 36);
      ctx.strokeStyle = '#523e24'; ctx.strokeRect(110, H - 46, W - 220, 36);
      ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`[U] ${player.def.s1}(22蓝)   [I] ${player.def.s2}(35蓝)   [O] ${player.def.s3}(55蓝)   [H] 仙丹(${potions})`, W / 2, H - 24);
    }
  }

  showTitle();
  startLoop(step, draw);
  return { getState: () => ({ state, stageIdx, level, souls }), showTitle };
}

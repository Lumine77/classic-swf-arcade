import { SoundBank, wireLauncherChrome, startLoop } from '../../js/arcade_shell.js?v=1';

const W = 570, H = 410, CELL = 34, MX = 178, MY = 18;

const MONSTERS = {
  g: { name: '绿史莱姆', hp: 50, atk: 20, def: 1, gold: 4, xp: 3, col: '#22c55e' },
  r: { name: '红史莱姆', hp: 70, atk: 24, def: 3, gold: 7, xp: 5, col: '#ef4444' },
  b: { name: '小蝙蝠', hp: 100, atk: 32, def: 6, gold: 10, xp: 8, col: '#64748b' },
  k: { name: '骷髅士兵', hp: 140, atk: 44, def: 10, gold: 16, xp: 12, col: '#e2e8f0' },
  o: { name: '兽人武士', hp: 260, atk: 68, def: 22, gold: 28, xp: 20, col: '#15803d' },
  m: { name: '黑袍法师', hp: 220, atk: 92, def: 26, gold: 38, xp: 28, col: '#38bdf8' },
  d: { name: '金甲骑士', hp: 420, atk: 125, def: 48, gold: 65, xp: 45, col: '#eab308' },
  Z: { name: '红衣魔王', hp: 1250, atk: 185, def: 78, gold: 500, xp: 200, col: '#dc2626' },
};

// 8-floor tightly tuned classic Magic Tower campaign (11x11 grids)
// Legend: # wall, . floor, U up, D down, y/u/e yellow/blue/red key, Y/U/E doors,
// 1/2 red/blue potion, A/V red/blue gem, W sword, H shield, S shop altar, P princess, monsters g/r/b/k/o/m/d/Z
const RAW_FLOORS = [
  [
    '###########',
    '#U..y#A1y.#',
    '#.##Y#.##.#',
    '#.g..#.r.g#',
    '#.####.##Y#',
    '#1.g.y...y#',
    '#####Y#####',
    '#.V..g..y.#',
    '#.##.###.##',
    '#1..y@.y.S#',
    '###########',
  ],
  [
    '###########',
    '#D.y.#.W.U#',
    '#.##Y#.##.#',
    '#.r.g#.k.r#',
    '#.####.##Y#',
    '#1A..y.b.1#',
    '#.##Y######',
    '#.b..y.V.u#',
    '#.####.##.#',
    '#y.1.g..2.#',
    '###########',
  ],
  [
    '###########',
    '#U.u.#.H.D#',
    '#.##U#.##.#',
    '#.k.b#.b.r#',
    '#.####.##Y#',
    '#2A..k..1y#',
    '#####Y#####',
    '#.V.r.g.y.#',
    '#.##.###.##',
    '#S..y..A.1#',
    '###########',
  ],
  [
    '###########',
    '#D..y#.2.U#',
    '#.##Y#.##.#',
    '#.o.k#.o.b#',
    '#.####.##U#',
    '#A.V.u.k.2#',
    '#.##Y######',
    '#.m..y.A.e#',
    '#.####.##.#',
    '#2.y.k..V.#',
    '###########',
  ],
  [
    '###########',
    '#U.2.#.W.D#',
    '#.##E#.##.#',
    '#.d.m#.o.k#',
    '#.####.##U#',
    '#A2..o..2u#',
    '#####Y#####',
    '#.V.m.b.A.#',
    '#.##.###.##',
    '#S.2.o..y.#',
    '###########',
  ],
  [
    '###########',
    '#D.y.#.H.U#',
    '#.##U#.##.#',
    '#.d.o#.d.m#',
    '#.####.##E#',
    '#2A.V.e.m2#',
    '#.##Y######',
    '#.d..u.A.V#',
    '#.####.##.#',
    '#2.o.m..2.#',
    '###########',
  ],
  [
    '###########',
    '#####P#####',
    '#####Z#####',
    '##2.A.V.2##',
    '##.d.E.d.##',
    '##.#...#.##',
    '##.m.U.m.##',
    '##.##Y##.##',
    '##2..S..2##',
    '##...D...##',
    '###########',
  ],
];

export async function startMagicTower({ canvas, overlay, unlockBtn, audioBtn }) {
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

  let state = 'title', godMode = false, floor = 0, maxFloor = 0, msg = '方向键/WASD 探索魔塔 · [L]怪物手册 · [S]祭坛商店';
  let maps = [], hero = null;

  unlockBtn.onclick = () => {
    godMode = !godMode;
    unlockBtn.textContent = godMode ? '⚡ 圣剑神装' : '🔒 经典模式';
    if (hero && godMode) { hero.hp += 2000; hero.atk += 120; hero.def += 80; hero.yk += 5; hero.bk += 5; hero.rk += 3; }
  };

  function calcLoss(mon) {
    const hDmg = hero.atk - mon.def;
    if (hDmg <= 0) return Infinity;
    const turns = Math.ceil(mon.hp / hDmg) - 1;
    const mDmg = Math.max(0, mon.atk - hero.def);
    return turns * mDmg;
  }

  function findTile(fl, ch) {
    for (let r = 0; r < 11; r++) for (let c = 0; c < 11; c++) if (maps[fl][r][c] === ch) return { r, c };
    return { r: 9, c: 5 };
  }

  function startGame() {
    maps = RAW_FLOORS.map((f) => f.map((row) => row.split('')));
    for (let fl = 0; fl < maps.length; fl++) {
      for (let r = 2; r < 10; r++) for (let c = 1; c < 10; c++) if (maps[fl][r][c] === 'U') maps[fl][r][c] = 'B';
    }
    floor = 0; maxFloor = 0;
    const sp = findTile(0, '@');
    maps[0][sp.r][sp.c] = '.';
    hero = {
      r: sp.r, c: sp.c, hp: godMode ? 3000 : 1000, atk: godMode ? 140 : 18, def: godMode ? 90 : 12,
      gold: 30, xp: 0, lv: 1, yk: godMode ? 6 : 2, bk: godMode ? 6 : 1, rk: godMode ? 3 : 0,
    };
    msg = '欢迎来到魔塔！收集钥匙宝石强化自己，击败顶层红衣魔王解救公主！';
    overlay.innerHTML = ''; state = 'play';
    sfx.play('super', 0.4);
  }

  function showTitle() {
    state = 'title';
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>MAGIC TOWER · 魔塔经典版</h2>
        <div class="ag-sub">零随机精确数值回合 RPG · 三色钥匙门 · 圣光徽损血计算 · 金币祭坛加点</div>
        <div class="ag-row"><button class="ag-btn primary" id="mt-go">踏入魔塔 1F</button></div>
        <div class="ag-hint">WASD/方向键移动战斗 · [L] 圣光徽(怪物图鉴) · [B] 祭坛加点 · [F] 风之罗盘跳层</div>
      </div>`;
    overlay.querySelector('#mt-go').onclick = startGame;
  }

  function openBook() {
    state = 'modal';
    const seen = new Set();
    maps[floor].forEach((row) => row.forEach((ch) => { if (MONSTERS[ch]) seen.add(ch); }));
    const rows = [...seen].map((ch) => {
      const m = MONSTERS[ch], loss = calcLoss(m);
      return `<div style="display:flex;justify-content:space-between;font-size:12px;border-bottom:1px solid rgba(255,255,255,0.08);padding:4px 0;">
        <span style="color:${m.col};font-weight:700;">${m.name}</span>
        <span>血${m.hp} 攻${m.atk} 防${m.def} 金${m.gold}</span>
        <span style="color:${loss === Infinity ? '#ef4444' : loss === 0 ? '#22c55e' : '#fde047'};font-weight:700;">${loss === Infinity ? '无法破防' : `损血 ${loss}`}</span>
      </div>`;
    }).join('') || '<div class="ag-sub">本层已无怪物！</div>';
    overlay.innerHTML = `<div class="ag-panel"><h2>圣光徽 · 第 ${floor + 1} 层怪物图鉴</h2>${rows}<div class="ag-row"><button class="ag-btn primary" id="mt-cls">关闭 [Esc]</button></div></div>`;
    overlay.querySelector('#mt-cls').onclick = () => { overlay.innerHTML = ''; state = 'play'; };
  }

  function openShop() {
    state = 'modal';
    const gCost = 25 + floor * 5;
    overlay.innerHTML = `
      <div class="ag-panel">
        <h2>贪婪之神祭坛 · 金币 ${hero.gold} / 经验 ${hero.xp}</h2>
        <div class="ag-grid" style="grid-template-columns:1fr 1fr;">
          <button class="ag-btn amber" id="sh-hp">生命 +450 (${gCost}金)</button>
          <button class="ag-btn amber" id="sh-atk">攻击 +6 (${gCost}金)</button>
          <button class="ag-btn amber" id="sh-def">防御 +6 (${gCost}金)</button>
          <button class="ag-btn primary" id="sh-xp">经验升1级 (30经 → +400血+5攻+5防)</button>
        </div>
        <div class="ag-row"><button class="ag-btn" id="sh-cls">离开祭坛</button></div>
      </div>`;
    overlay.querySelector('#sh-hp').onclick = () => { if (hero.gold >= gCost) { hero.gold -= gCost; hero.hp += 450; sfx.play('coin', 0.4); openShop(); } };
    overlay.querySelector('#sh-atk').onclick = () => { if (hero.gold >= gCost) { hero.gold -= gCost; hero.atk += 6; sfx.play('coin', 0.4); openShop(); } };
    overlay.querySelector('#sh-def').onclick = () => { if (hero.gold >= gCost) { hero.gold -= gCost; hero.def += 6; sfx.play('coin', 0.4); openShop(); } };
    overlay.querySelector('#sh-xp').onclick = () => { if (hero.xp >= 30) { hero.xp -= 30; hero.lv += 1; hero.hp += 400; hero.atk += 5; hero.def += 5; sfx.play('win', 0.45); openShop(); } };
    overlay.querySelector('#sh-cls').onclick = () => { overlay.innerHTML = ''; state = 'play'; };
  }

  function openWarp() {
    state = 'modal';
    const btns = Array.from({ length: maxFloor + 1 }, (_, i) => `<button class="ag-btn ${i === floor ? 'primary' : 'amber'}" data-fl="${i}">${i + 1}F</button>`).join('');
    overlay.innerHTML = `<div class="ag-panel"><h2>风之罗盘 · 楼层传送</h2><div class="ag-row">${btns}</div><div class="ag-row"><button class="ag-btn" id="wp-cls">取消</button></div></div>`;
    overlay.querySelectorAll('[data-fl]').forEach((b) => {
      b.onclick = () => {
        floor = Number(b.dataset.fl);
        const pos = findTile(floor, floor === 0 ? 'U' : 'D');
        hero.r = pos.r; hero.c = pos.c;
        overlay.innerHTML = ''; state = 'play'; sfx.play('super', 0.35);
      };
    });
    overlay.querySelector('#wp-cls').onclick = () => { overlay.innerHTML = ''; state = 'play'; };
  }

  function tryMove(dr, dc) {
    const nr = hero.r + dr, nc = hero.c + dc;
    if (nr < 0 || nr >= 11 || nc < 0 || nc >= 11) return;
    const ch = maps[floor][nr][nc];
    if (ch === '#') return;

    if (ch === 'S') { openShop(); return; }
    if (ch === 'U') {
      if (floor < maps.length - 1) {
        floor += 1; maxFloor = Math.max(maxFloor, floor);
        const dPos = findTile(floor, 'D'); hero.r = dPos.r; hero.c = dPos.c;
        msg = `登上了第 ${floor + 1} 层！`; sfx.play('jump', 0.35);
      }
      return;
    }
    if (ch === 'D') {
      if (floor > 0) {
        floor -= 1;
        const uPos = findTile(floor, 'U'); hero.r = uPos.r; hero.c = uPos.c;
        msg = `返回第 ${floor + 1} 层。`; sfx.play('jump', 0.3);
      }
      return;
    }
    if (ch === 'Y') { if (hero.yk > 0) { hero.yk -= 1; maps[floor][nr][nc] = '.'; msg = '开启了黄门！'; sfx.play('click', 0.4); } else { msg = '缺少黄钥匙！'; return; } }
    if (ch === 'B') { if (hero.bk > 0) { hero.bk -= 1; maps[floor][nr][nc] = '.'; msg = '开启了蓝门！'; sfx.play('click', 0.4); } else { msg = '缺少蓝钥匙！'; return; } }
    if (ch === 'E') { if (hero.rk > 0) { hero.rk -= 1; maps[floor][nr][nc] = '.'; msg = '开启了红门！'; sfx.play('click', 0.4); } else { msg = '缺少红钥匙！'; return; } }

    if (MONSTERS[ch]) {
      const m = MONSTERS[ch];
      const loss = calcLoss(m);
      if (loss >= hero.hp) {
        msg = `打不过 ${m.name}！(需损血 ${loss === Infinity ? '∞' : loss})`; sfx.play('lose', 0.35); return;
      }
      hero.hp -= loss; hero.gold += m.gold; hero.xp += m.xp;
      maps[floor][nr][nc] = '.'; hero.r = nr; hero.c = nc;
      msg = `击败 ${m.name}！损血 ${loss}，获得 ${m.gold}金 ${m.xp}经验！`;
      sfx.play('hit', 0.45);
      return;
    }

    if (ch === 'P') {
      state = 'win'; sfx.play('win', 0.65);
      overlay.innerHTML = `<div class="ag-panel"><h2>🏆 魔塔通关 · 成功救出公主!</h2><div class="ag-sub">剩余生命 ${hero.hp} · 攻击 ${hero.atk} · 防御 ${hero.def} · 等级 Lv.${hero.lv}</div><div class="ag-row"><button class="ag-btn primary" id="mt-again">再闯魔塔</button></div></div>`;
      overlay.querySelector('#mt-again').onclick = startGame;
      return;
    }

    if (ch === 'y') { hero.yk += 1; msg = '获得黄钥匙 +1'; sfx.play('coin', 0.4); }
    else if (ch === 'u') { hero.bk += 1; msg = '获得蓝钥匙 +1'; sfx.play('coin', 0.4); }
    else if (ch === 'e') { hero.rk += 1; msg = '获得红钥匙 +1'; sfx.play('coin', 0.4); }
    else if (ch === '1') { hero.hp += 220; msg = '饮用红血瓶：生命 +220'; sfx.play('coin', 0.4); }
    else if (ch === '2') { hero.hp += 520; msg = '饮用蓝血瓶：生命 +520'; sfx.play('coin', 0.45); }
    else if (ch === 'A') { hero.atk += 8; msg = '拾取红宝石：攻击 +8'; sfx.play('super', 0.4); }
    else if (ch === 'V') { hero.def += 8; msg = '拾取蓝宝石：防御 +8'; sfx.play('super', 0.4); }
    else if (ch === 'W') { hero.atk += 28; msg = '装备圣光铁剑：攻击 +28！'; sfx.play('win', 0.5); }
    else if (ch === 'H') { hero.def += 26; msg = '装备皇家铁盾：防御 +26！'; sfx.play('win', 0.5); }

    maps[floor][nr][nc] = '.';
    hero.r = nr; hero.c = nc;
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (state === 'modal' && (e.code === 'Escape' || e.code === 'KeyL' || e.code === 'KeyS' || e.code === 'KeyF')) {
      overlay.innerHTML = ''; state = 'play'; return;
    }
    if (state !== 'play') return;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') tryMove(-1, 0);
    else if (e.code === 'KeyS' && e.shiftKey) openShop();
    else if (e.code === 'KeyS' || e.code === 'ArrowDown') tryMove(1, 0);
    else if (e.code === 'KeyA' || e.code === 'ArrowLeft') tryMove(0, -1);
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') tryMove(0, 1);
    else if (e.code === 'KeyL') openBook();
    else if (e.code === 'KeyB') openShop();
    else if (e.code === 'KeyF') openWarp();
    else if (e.code === 'Escape') showTitle();
  });

  canvas.addEventListener('click', (e) => {
    if (state !== 'play') return;
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (W / r.width), my = (e.clientY - r.top) * (H / r.height);
    if (mx < 168) {
      if (my > 276 && my < 312) openBook();
      else if (my > 318 && my < 354) openShop();
      else if (my > 360 && my < 396) openWarp();
    }
  });

  function draw() {
    ctx.fillStyle = '#181412'; ctx.fillRect(0, 0, W, H);
    // Left stat panel
    ctx.fillStyle = '#241e19'; ctx.fillRect(10, 12, 156, H - 24);
    ctx.strokeStyle = '#b45309'; ctx.lineWidth = 2; ctx.strokeRect(10, 12, 156, H - 24);

    if (hero) {
      ctx.fillStyle = '#fde68a'; ctx.font = '900 16px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`魔塔 第 ${floor + 1} 层`, 88, 38);
      ctx.textAlign = 'left'; ctx.font = 'bold 12px monospace';
      const stats = [
        [`等级`, `Lv.${hero.lv}`, '#f8fafc'], [`生命`, `${hero.hp}`, '#22c55e'],
        [`攻击`, `${hero.atk}`, '#f97316'], [`防御`, `${hero.def}`, '#38bdf8'],
        [`金币`, `${hero.gold}`, '#fde047'], [`经验`, `${hero.xp}`, '#a3e635'],
        [`黄钥匙`, `×${hero.yk}`, '#facc15'], [`蓝钥匙`, `×${hero.bk}`, '#38bdf8'], [`红钥匙`, `×${hero.rk}`, '#ef4444'],
      ];
      stats.forEach(([k, v, c], i) => {
        ctx.fillStyle = '#a8a29e'; ctx.fillText(k, 22, 66 + i * 22);
        ctx.fillStyle = c; ctx.textAlign = 'right'; ctx.fillText(v, 154, 66 + i * 22); ctx.textAlign = 'left';
      });
      [['[L] 怪物手册', 278], ['[B] 祭坛加点', 320], ['[F] 楼层传送', 362]].forEach(([lbl, y]) => {
        ctx.fillStyle = '#3b2e22'; ctx.fillRect(20, y, 136, 32);
        ctx.strokeStyle = '#d97706'; ctx.strokeRect(20, y, 136, 32);
        ctx.fillStyle = '#fde68a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(lbl, 88, y + 20);
      });

      // 11x11 Dungeon Grid
      const grid = maps[floor];
      for (let r = 0; r < 11; r++) {
        for (let c = 0; c < 11; c++) {
          const x = MX + c * CELL, y = MY + r * CELL, ch = grid[r][c];
          ctx.fillStyle = ch === '#' ? '#44403c' : '#292524';
          ctx.fillRect(x, y, CELL - 1, CELL - 1);
          if (ch === '#') { ctx.strokeStyle = '#57534e'; ctx.strokeRect(x + 2, y + 2, CELL - 5, CELL - 5); continue; }
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
          if (ch === 'U' || ch === 'D') { ctx.fillStyle = '#cbd5e1'; ctx.fillRect(x + 5, y + 5, 23, 23); ctx.fillStyle = '#111'; ctx.fillText(ch === 'U' ? '上' : '下', x + 17, y + 21); }
          else if (ch === 'Y' || ch === 'B' || ch === 'E') { ctx.fillStyle = ch === 'Y' ? '#eab308' : ch === 'B' ? '#2563eb' : '#dc2626'; ctx.fillRect(x + 3, y + 3, 27, 27); ctx.fillStyle = '#fff'; ctx.fillText('门', x + 17, y + 21); }
          else if (ch === 'y' || ch === 'u' || ch === 'e') { ctx.fillStyle = ch === 'y' ? '#facc15' : ch === 'u' ? '#38bdf8' : '#ef4444'; ctx.fillText('🗝', x + 17, y + 22); }
          else if (ch === '1' || ch === '2') { ctx.fillStyle = ch === '1' ? '#ef4444' : '#38bdf8'; ctx.beginPath(); ctx.arc(x + 17, y + 18, 8, 0, Math.PI * 2); ctx.fill(); }
          else if (ch === 'A' || ch === 'V') { ctx.fillStyle = ch === 'A' ? '#f97316' : '#38bdf8'; ctx.beginPath(); ctx.moveTo(x + 17, y + 6); ctx.lineTo(x + 26, y + 17); ctx.lineTo(x + 17, y + 28); ctx.lineTo(x + 8, y + 17); ctx.closePath(); ctx.fill(); }
          else if (ch === 'W' || ch === 'H') { ctx.fillStyle = '#fde047'; ctx.fillText(ch === 'W' ? '剑' : '盾', x + 17, y + 22); }
          else if (ch === 'S') { ctx.fillStyle = '#d97706'; ctx.fillRect(x + 4, y + 4, 25, 25); ctx.fillStyle = '#fff'; ctx.fillText('店', x + 17, y + 21); }
          else if (ch === 'P') { ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.arc(x + 17, y + 17, 11, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText('主', x + 17, y + 21); }
          else if (MONSTERS[ch]) {
            const m = MONSTERS[ch];
            ctx.fillStyle = m.col; ctx.beginPath(); ctx.arc(x + 17, y + 17, 11, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#111'; ctx.font = 'bold 10px sans-serif'; ctx.fillText(m.name[0], x + 17, y + 21);
          }
        }
      }

      // Hero sprite
      const hx = MX + hero.c * CELL + 17, hy = MY + hero.r * CELL + 17;
      ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(hx, hy, 11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#b45309'; ctx.font = '900 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('勇', hx, hy + 4);

      // Message ticker
      ctx.fillStyle = '#fde68a'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(msg, MX, H - 5);
    }
  }

  showTitle();
  startLoop(() => {}, draw);
  return { getState: () => ({ state, floor, hp: hero?.hp, atk: hero?.atk, def: hero?.def }), showTitle };
}

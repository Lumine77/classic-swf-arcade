/**
 * Fireboy & Watergirl Authentic Title Screen, Interactive Temple Level Map,
 * In-Game HUD, Pause, Game Over, and Rank Complete screens.
 */
export class FireboyMenuController {
  constructor(app) {
    this.app = app;
    this.overlay = app.overlay;
    this.data = app.data;
  }

  _theme() {
    return `fb-theme-${this.data.theme || 'forest'}`;
  }

  clear() {
    this.overlay.innerHTML = '';
  }

  showTitle() {
    const info = {
      '1': { sub: 'IN THE FOREST TEMPLE · 森林神殿 (32 LEVELS)', desc: '经典双人协作解谜 · 滑梯/拉杆/踏板/滚球/滑轮机关' },
      '2': { sub: 'IN THE LIGHT TEMPLE · 光明神殿 (41 LEVELS)', desc: '全新光线发射器、可旋转/滑动镜面、光感开关与黑暗神殿关卡' },
      '3': { sub: 'FOREST TEMPLE III · 森林圣殿3/冰火中文版 (31 LEVELS)', desc: '800×600 大屏 · 倒置下潜关卡、溜冰惯性、黑暗开灯开关、传送带与风机' },
      '4': { sub: 'IN THE CRYSTAL TEMPLE · 水晶神殿 (41 LEVELS)', desc: '成对白/黑水晶传送门 · 瞬间传送角色、箱子、球体与激光光线' },
    }[this.app.version];

    this.overlay.innerHTML = `
      <div class="fb-screen fb-title-screen ${this._theme()}" id="fb-title-screen">
        <div class="fb-main-title">
          <span class="fb-logo-fire">FIREBOY</span>
          <span style="color:#d6ccb2;font-size:0.7em;"> &amp; </span>
          <span class="fb-logo-water">WATERGIRL</span>
        </div>
        <div class="fb-sub-title">${info.sub}</div>
        <div style="font-size:13px;color:#d6ccb2;max-width:460px;">${info.desc}</div>
        <div style="display:flex;gap:12px;margin-top:6px;">
          <button type="button" class="fb-btn accent" id="fb-btn-play">PLAY</button>
          <button type="button" class="fb-btn" id="fb-btn-quick-lv1">直接第 1 关</button>
        </div>
        <div style="font-size:11px;color:#a89e8c;font-family:'JetBrains Mono',monospace;">
          火娃: ← → ↑ &nbsp;|&nbsp; 冰娃: A D W &nbsp;|&nbsp; R 重开 &nbsp;|&nbsp; P 暂停
        </div>
      </div>`;

    this.overlay.querySelector('#fb-btn-play').onclick = () => this.showMap();
    this.overlay.querySelector('#fb-btn-quick-lv1').onclick = () => this.app.startLevel(this.app.version === '4' ? 28 : 0);
  }

  showMap() {
    const levels = this.data.levels;
    const nodes = this.data.nodes || [];
    const edges = this.data.edges || [];
    const prog = this.app.progress;
    const vw = this.app.canvas.width;
    const vh = this.app.canvas.height;

    const linesSvg = edges.map(([a, b]) => {
      const p1 = nodes[a];
      const p2 = nodes[b];
      if (!p1 || !p2) return '';
      const lit = prog.unlocked.includes(a) && prog.unlocked.includes(b);
      return `<line x1="${p1[0]}" y1="${p1[1]}" x2="${p2[0]}" y2="${p2[1]}" stroke="${lit ? '#e8cf72' : '#555246'}" stroke-width="${lit ? 2.5 : 1.5}" stroke-opacity="${lit ? 0.85 : 0.45}"/>`;
    }).join('');

    const nodesSvg = levels.map((lv, i) => {
      const pt = nodes[i] || [vw / 2, vh / 2];
      const unlocked = prog.unlocked.includes(i);
      const rank = prog.ranks[i];
      const fill = rank === 'A' ? '#46d86e' : rank === 'B' ? '#f4c828' : rank === 'C' ? '#e87f35' : unlocked ? '#2c313d' : '#1b1d22';
      const stroke = lv.isDark ? '#64dfd8' : lv.isSpeed ? '#ff9f43' : lv.isDiamond ? '#4fc3f7' : '#e8cf72';
      const r = 13;

      let shape;
      if (lv.isDiamond) {
        shape = `<polygon class="fb-node-shape" points="${pt[0]},${pt[1]-r-2} ${pt[0]+r+2},${pt[1]} ${pt[0]},${pt[1]+r+2} ${pt[0]-r-2},${pt[1]}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
      } else if (lv.isSpeed) {
        shape = `<polygon class="fb-node-shape" points="${pt[0]},${pt[1]-r-2} ${pt[0]+r+2},${pt[1]+r-2} ${pt[0]-r-2},${pt[1]+r-2}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
      } else if (lv.isDark) {
        shape = `<rect class="fb-node-shape" x="${pt[0]-r}" y="${pt[1]-r}" width="${r*2}" height="${r*2}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
      } else {
        shape = `<polygon class="fb-node-shape" points="${pt[0]-r*0.6},${pt[1]-r} ${pt[0]+r*0.6},${pt[1]-r} ${pt[0]+r},${pt[1]} ${pt[0]+r*0.6},${pt[1]+r} ${pt[0]-r*0.6},${pt[1]+r} ${pt[0]-r},${pt[1]}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
      }

      return `
        <g class="fb-node-group ${unlocked ? '' : 'fb-node-locked'}" data-idx="${i}" id="fb-node-${i}">
          ${shape}
          <text x="${pt[0]}" y="${pt[1] + 4}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" font-weight="800" fill="${rank ? '#111' : '#fff'}">${i + 1}</text>
        </g>`;
    }).join('');

    this.overlay.innerHTML = `
      <div class="fb-screen fb-map-screen ${this._theme()}" id="fb-map-screen">
        <div class="fb-map-header">
          <div style="font-size:18px;font-weight:900;color:#e8cf72;">${this.data.zhTitle}</div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="fb-btn small" id="fb-unlock-all">解锁全部关卡</button>
            <button type="button" class="fb-btn small" id="fb-map-back">返回标题</button>
          </div>
        </div>
        <div class="fb-map-canvas-wrap">
          <svg class="fb-map-svg" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid meet">
            ${linesSvg}
            ${nodesSvg}
          </svg>
        </div>
        <div class="fb-map-legend">
          <span><i class="fb-leg-dot" style="background:#2c313d;border-color:#e8cf72;"></i>普通协作关</span>
          <span><i class="fb-leg-dot" style="background:#2c313d;border-color:#4fc3f7;transform:rotate(45deg);"></i>同步宝石关</span>
          <span><i class="fb-leg-dot" style="background:#2c313d;border-color:#ff9f43;"></i>竞速关</span>
          <span><i class="fb-leg-dot" style="background:#2c313d;border-color:#64dfd8;"></i>黑暗/夜关</span>
          <span><i class="fb-leg-dot" style="background:#46d86e;"></i>A级完成</span>
        </div>
      </div>`;

    this.overlay.querySelectorAll('.fb-node-group').forEach((g) => {
      g.onclick = () => {
        const idx = Number(g.dataset.idx);
        if (!prog.unlocked.includes(idx)) return;
        this.app.startLevel(idx);
      };
    });
    this.overlay.querySelector('#fb-unlock-all').onclick = () => {
      this.app.unlockAllLevels();
      this.showMap();
    };
    this.overlay.querySelector('#fb-map-back').onclick = () => this.showTitle();
  }

  mountInGameHud(lvIdx, totalLevels) {
    this.overlay.innerHTML = `
      <div class="fb-hud-top">
        <div class="fb-hud-pill">
          <span style="color:#e8cf72;">LV ${lvIdx + 1}/${totalLevels}</span>
          <span id="fb-hud-time">00:00</span>
          <span style="color:#ff6233;" id="fb-hud-rd">♦ 0/0</span>
          <span style="color:#4cc2ff;" id="fb-hud-bd">♦ 0/0</span>
          <span style="color:#58e878;display:none;" id="fb-hud-gr">♦ 0/0</span>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="fb-hud-btn" id="fb-hud-retry">↻ 重开 (R)</button>
          <button type="button" class="fb-hud-btn" id="fb-hud-pause">|| 暂停</button>
          <button type="button" class="fb-hud-btn" id="fb-hud-map">⌂ 选关</button>
        </div>
      </div>`;
    this.overlay.querySelector('#fb-hud-retry').onclick = () => this.app.restartLevel();
    this.overlay.querySelector('#fb-hud-pause').onclick = () => this.app.togglePause();
    this.overlay.querySelector('#fb-hud-map').onclick = () => this.app.returnToMap();
  }

  updateHud({ timeSec, rd, rdTotal, bd, bdTotal, gr, grTotal }) {
    const mm = String(Math.floor(timeSec / 60)).padStart(2, '0');
    const ss = String(Math.floor(timeSec % 60)).padStart(2, '0');
    const tEl = this.overlay.querySelector('#fb-hud-time');
    const rEl = this.overlay.querySelector('#fb-hud-rd');
    const bEl = this.overlay.querySelector('#fb-hud-bd');
    const gEl = this.overlay.querySelector('#fb-hud-gr');
    if (tEl) tEl.textContent = `${mm}:${ss}`;
    if (rEl) rEl.textContent = `♦ ${rd}/${rdTotal}`;
    if (bEl) bEl.textContent = `♦ ${bd}/${bdTotal}`;
    if (gEl) {
      gEl.style.display = grTotal > 0 ? 'inline' : 'none';
      gEl.textContent = `♦ ${gr}/${grTotal}`;
    }
  }

  showPause() {
    if (this.overlay.querySelector('#fb-pause-modal')) return;
    const el = document.createElement('div');
    el.className = 'fb-modal-backdrop';
    el.id = 'fb-pause-modal';
    el.innerHTML = `
      <div class="fb-modal">
        <h2>PAUSED</h2>
        <div class="fb-modal-actions">
          <button type="button" class="fb-btn small accent" id="fb-p-resume">继续</button>
          <button type="button" class="fb-btn small" id="fb-p-retry">重开</button>
          <button type="button" class="fb-btn small" id="fb-p-map">返回选关</button>
        </div>
      </div>`;
    el.querySelector('#fb-p-resume').onclick = () => this.app.togglePause();
    el.querySelector('#fb-p-retry').onclick = () => this.app.restartLevel();
    el.querySelector('#fb-p-map').onclick = () => this.app.returnToMap();
    this.overlay.appendChild(el);
  }

  showGameOver(reason) {
    const el = document.createElement('div');
    el.className = 'fb-modal-backdrop';
    el.id = 'fb-gameover-modal';
    el.innerHTML = `
      <div class="fb-modal">
        <h2 style="color:#ff6233;">GAME OVER</h2>
        <div style="font-size:13px;color:#ddd;">${reason || '冰火娃误入了克制的水池！'}</div>
        <div class="fb-modal-actions">
          <button type="button" class="fb-btn small accent" id="fb-go-retry">重试 (R)</button>
          <button type="button" class="fb-btn small" id="fb-go-map">返回选关</button>
        </div>
      </div>`;
    el.querySelector('#fb-go-retry').onclick = () => this.app.restartLevel();
    el.querySelector('#fb-go-map').onclick = () => this.app.returnToMap();
    this.overlay.appendChild(el);
  }

  showWin({ rank, timeSec, parTime, rd, rdTotal, bd, bdTotal, gr, grTotal, hasNext }) {
    const rankBg = rank === 'A' ? '#46d86e' : rank === 'B' ? '#f4c828' : '#e87f35';
    const el = document.createElement('div');
    el.className = 'fb-modal-backdrop';
    el.id = 'fb-win-modal';
    el.innerHTML = `
      <div class="fb-modal">
        <h2>LEVEL CLEAR!</h2>
        <div class="fb-rank-badge" style="background:${rankBg};"><span>${rank}</span></div>
        <div class="fb-stat-grid">
          <div>用时: <b>${timeSec.toFixed(1)}s</b> (目标 ${parTime}s)</div>
          <div>火钻石: <b style="color:#ff6233;">${rd}/${rdTotal}</b> · 冰钻石: <b style="color:#4cc2ff;">${bd}/${bdTotal}</b></div>
          ${grTotal > 0 ? `<div>绿宝石: <b style="color:#52e06e;">${gr}/${grTotal}</b></div>` : ''}
        </div>
        <div class="fb-modal-actions">
          ${hasNext ? `<button type="button" class="fb-btn small accent" id="fb-win-next">下一关 ▶</button>` : ''}
          <button type="button" class="fb-btn small" id="fb-win-retry">刷新成绩</button>
          <button type="button" class="fb-btn small" id="fb-win-map">返回选关</button>
        </div>
      </div>`;
    const nextBtn = el.querySelector('#fb-win-next');
    if (nextBtn) nextBtn.onclick = () => this.app.startLevel(this.app.currentLevelIdx + 1);
    el.querySelector('#fb-win-retry').onclick = () => this.app.restartLevel();
    el.querySelector('#fb-win-map').onclick = () => this.app.returnToMap();
    this.overlay.appendChild(el);
  }
}

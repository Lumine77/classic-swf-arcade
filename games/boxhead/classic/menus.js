/**
 * Authentic version-specific menus, Options modal, Controls rebinding modal,
 * Highscore viewer, Pause + 3-125 Upgrade List overlay, and Debrief screens
 * for Boxhead 5 (The Rooms), Boxhead 4 (More Rooms), and Boxhead 3 (2Play Rooms).
 */
import { CLASSIC_CHARACTERS, DIFFICULTIES, CLASSIC_UPGRADES } from './weapons.js';
import { formatKeyCode } from '../../../js/core/input.js';
import { Storage } from '../../../js/core/storage.js';

export const DEFAULT_CONTROLS = {
  p1: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', fire: 'Slash', prev: 'Comma', next: 'Period' },
  p2: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', fire: 'Space', prev: 'KeyQ', next: 'KeyE' },
};

export function loadControls() {
  const saved = Storage.get('bh3_controls');
  if (!saved) return structuredClone(DEFAULT_CONTROLS);
  return {
    p1: { ...DEFAULT_CONTROLS.p1, ...(saved.p1 || {}) },
    p2: { ...DEFAULT_CONTROLS.p2, ...(saved.p2 || {}) },
  };
}

export class ClassicMenuController {
  constructor(app) {
    this.app = app;
    this.overlay = app.overlay;
    this.ver = app.version; // '5' | '4' | '3'
  }

  clear() {
    this.overlay.innerHTML = '';
  }

  showMainMenu() {
    const { ver, app } = this;
    app.playClick();
    if (ver === '5') {
      this._renderMainV5();
    } else if (ver === '4') {
      this._renderMainV4();
    } else {
      this._renderMainV3();
    }
  }

  _renderMainV5() {
    const preview = this.app.maps[0]?.image || '';
    this.overlay.innerHTML = `
      <div class="bh-screen bh-classic-main" id="bh-main-menu">
        <div class="bh-classic-sidebar">
          <div class="bh-logo-block">
            <div class="bh-logo-main">BOXHEAD</div>
            <div class="bh-logo-sub">THE ROOMS</div>
            <div class="bh-author">A SEAN COOPER GAME · 僵尸危机 5</div>
          </div>
          <button type="button" class="bh-menu-btn primary" id="btn-play-single">
            PLAY
            <span class="bh-menu-btn-sub">进入 5 张经典房间生存战</span>
          </button>
          <button type="button" class="bh-menu-btn" id="btn-instructions">
            INSTRUCTIONS
            <span class="bh-menu-btn-sub">操作方式与 8 种武器说明</span>
          </button>
          <button type="button" class="bh-menu-btn" id="btn-highscores">
            HIGHSCORES
            <span class="bh-menu-btn-sub">本地最高分记录</span>
          </button>
        </div>
        <div class="bh-classic-hero">
          <div class="bh-hero-preview">
            <img src="classic/${preview}" alt="Boxhead The Rooms" />
            <div class="bh-hero-overlay">
              <span class="bh-hero-badge">ORIGINAL 2006 CLASSIC · 5 ARENAS</span>
              <div style="font-size:18px;font-weight:800;">5 张经典竞技场 · 8 种武器连杀解锁</div>
              <div style="font-size:12px;color:#ccc;">Columns / Box / Bridge / Tunnels / Tomb · 12 位计分与原版砖地提示文字</div>
            </div>
          </div>
          <div class="bh-version-foot">
            <span>BOXHEAD: THE ROOMS (僵尸危机 5)</span>
            <span>SINGLE PLAYER · 1–8 WEAPONS</span>
          </div>
        </div>
      </div>`;

    this.overlay.querySelector('#btn-play-single').onclick = () => {
      this.app.mode = 'single';
      this.showSelectRoom();
    };
    this.overlay.querySelector('#btn-instructions').onclick = () => this.showInstructionsModal();
    this.overlay.querySelector('#btn-highscores').onclick = () => this.showHighscoresModal();
  }

  _renderMainV4() {
    const preview = this.app.maps[0]?.image || '';
    this.overlay.innerHTML = `
      <div class="bh-screen bh-classic-main" id="bh-main-menu">
        <div class="bh-classic-sidebar">
          <div class="bh-logo-block">
            <div class="bh-logo-main">BOXHEAD</div>
            <div class="bh-logo-sub">MORE ROOMS</div>
            <div class="bh-author">A SEAN COOPER GAME · 僵尸危机 4</div>
          </div>
          <button type="button" class="bh-menu-btn primary" id="btn-play-single">
            PLAY
            <span class="bh-menu-btn-sub">8 张地图 · 4 档难度 · 恶魔降临</span>
          </button>
          <button type="button" class="bh-menu-btn" id="btn-instructions">
            INSTRUCTIONS
            <span class="bh-menu-btn-sub">10 种武器与 3–125 升级机制</span>
          </button>
          <button type="button" class="bh-menu-btn" id="btn-highscores">
            HIGHSCORES
            <span class="bh-menu-btn-sub">本地各房间高分榜</span>
          </button>
        </div>
        <div class="bh-classic-hero">
          <div class="bh-hero-preview">
            <img src="classic/${preview}" alt="Boxhead More Rooms" />
            <div class="bh-hero-overlay">
              <span class="bh-hero-badge">FINAL VERSION 1.1 (17/02/2007)</span>
              <div style="font-size:18px;font-weight:800;">8 张房间地图 · 10 种武器 · 90+ 连杀升级</div>
              <div style="font-size:12px;color:#ccc;">新增红恶魔喷火敌人、4 档难度、C4 遥控炸弹与电磁轨道炮 (Railgun)</div>
            </div>
          </div>
          <div class="bh-version-foot">
            <span>BOXHEAD: MORE ROOMS (僵尸危机 4)</span>
            <span>Final version 1.1 (17/02/2007)</span>
          </div>
        </div>
      </div>`;

    this.overlay.querySelector('#btn-play-single').onclick = () => {
      this.app.mode = 'single';
      this.showSelectRoom();
    };
    this.overlay.querySelector('#btn-instructions').onclick = () => this.showInstructionsModal();
    this.overlay.querySelector('#btn-highscores').onclick = () => this.showHighscoresModal();
  }

  _renderMainV3() {
    const preview = this.app.maps[8]?.image || this.app.maps[0]?.image || '';
    this.overlay.innerHTML = `
      <div class="bh-screen bh-classic-main" id="bh-main-menu">
        <div class="bh-classic-sidebar">
          <div class="bh-logo-block">
            <div class="bh-logo-main">BOXHEAD</div>
            <div class="bh-logo-sub">2PLAY ROOMS</div>
            <div class="bh-author">A SEAN COOPER GAME · 僵尸危机 3</div>
          </div>
          <button type="button" class="bh-menu-btn primary" id="btn-play-single">
            SINGLE PLAY
            <span class="bh-menu-btn-sub">单人生存 · KILL ZOMBIES</span>
          </button>
          <button type="button" class="bh-menu-btn" id="btn-play-coop">
            COOPERATIVE
            <span class="bh-menu-btn-sub">双人合作 · 2P CO-OP</span>
          </button>
          <button type="button" class="bh-menu-btn" id="btn-play-dm">
            DEATH MATCH
            <span class="bh-menu-btn-sub">双人对战 · KILL EACH OTHER</span>
          </button>
          <button type="button" class="bh-menu-btn" id="btn-instructions">
            INSTRUCTIONS
            <span class="bh-menu-btn-sub">规则、武器与双人操作说明</span>
          </button>
        </div>
        <div class="bh-classic-hero">
          <div class="bh-hero-preview">
            <img src="classic/${preview}" alt="Boxhead 2Play Rooms" />
            <div class="bh-hero-overlay">
              <span class="bh-hero-badge">FINAL 1.00110 (16/05/2007) · 18 ROOMS</span>
              <div style="font-size:18px;font-weight:800;">三大模式 · 4 名角色 · 18 张滚动大地图</div>
              <div style="font-size:12px;color:#ccc;">支持单人、双人合作、双人死斗（先胜 5/10/20/50 局）、完整 Options 与自由改键</div>
            </div>
          </div>
          <div class="bh-version-foot">
            <span>BOXHEAD 2PLAY ROOMS (僵尸危机 3)</span>
            <span>BAMBO · BON · BIND · BERT</span>
          </div>
        </div>
      </div>`;

    this.overlay.querySelector('#btn-play-single').onclick = () => {
      this.app.mode = 'single';
      this.app.selectedMapIdx = 8; // 9/18 BIG BOXY default in Single Play!
      this.showSelectRoom();
    };
    this.overlay.querySelector('#btn-play-coop').onclick = () => {
      this.app.mode = 'coop';
      this.app.selectedMapIdx = 0; // 1/18 BOXY default in Co-op!
      this.showSelectRoom();
    };
    this.overlay.querySelector('#btn-play-dm').onclick = () => {
      this.app.mode = 'deathmatch';
      this.app.selectedMapIdx = 0; // 1/18 BOXY default in Death Match!
      this.showSelectRoom();
    };
    this.overlay.querySelector('#btn-instructions').onclick = () => this.showInstructionsModal();
  }

  showSelectRoom() {
    this.app.playClick();
    if (this.ver === '5') this._renderSelectV5();
    else if (this.ver === '4') this._renderSelectV4();
    else this._renderSelectV3();
  }

  _renderSelectV5() {
    const cards = this.app.maps.map((m, i) => `
      <div class="bh-map-card" data-idx="${i}" id="map-card-${i + 1}">
        <img src="classic/${m.image}" alt="${m.name}" />
        <div class="bh-map-card-name">${i + 1}. ${m.name}</div>
      </div>`).join('');

    this.overlay.innerHTML = `
      <div class="bh-screen bh-select-screen" id="bh-select-screen">
        <div class="bh-select-header">
          <span class="bh-select-title">SELECT ARENA — BOXHEAD THE ROOMS</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="bh-small-btn" id="btn-view-hs">VIEW HIGHSCORES</button>
            <button type="button" class="bh-small-btn" id="btn-back-main">BACK</button>
          </div>
        </div>
        <div class="bh-v5-grid">${cards}</div>
        <div style="text-align:center;font-size:12px;color:#b5ab9c;">点击任意竞技场立即开战 · 方向键移动，空格射击，1–8 切换武器</div>
      </div>`;

    this.overlay.querySelectorAll('.bh-map-card').forEach((el) => {
      el.onclick = () => {
        this.app.selectedMapIdx = Number(el.dataset.idx);
        this.app.startMatch();
      };
    });
    this.overlay.querySelector('#btn-view-hs').onclick = () => this.showHighscoresModal();
    this.overlay.querySelector('#btn-back-main').onclick = () => this.showMainMenu();
  }

  _renderSelectV4() {
    const cards = this.app.maps.map((m, i) => `
      <div class="bh-map-card ${i === this.app.selectedMapIdx ? 'selected' : ''}" data-idx="${i}" id="map-card-${i + 1}">
        <img src="classic/${m.image}" alt="${m.name}" />
        <div class="bh-map-card-name">${m.name}</div>
      </div>`).join('');

    const diffs = DIFFICULTIES.map((d) => `
      <button type="button" class="bh-small-btn ${this.app.options.difficulty === d.id ? 'active' : ''}" data-diff="${d.id}" id="diff-${d.id}">${d.name}</button>
    `).join('');

    this.overlay.innerHTML = `
      <div class="bh-screen bh-select-screen" id="bh-select-screen">
        <div class="bh-select-header">
          <span class="bh-select-title">SELECT ROOM — MORE ROOMS (8 MAPS)</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="bh-small-btn" id="btn-view-hs">VIEW HIGHSCORES</button>
            <button type="button" class="bh-small-btn" id="btn-back-main">BACK</button>
          </div>
        </div>
        <div class="bh-v4-grid">${cards}</div>
        <div class="bh-diff-row">
          <span style="font-size:11px;color:#b5ab9c;font-weight:700;">DIFFICULTY:</span>
          ${diffs}
        </div>
      </div>`;

    this.overlay.querySelectorAll('.bh-map-card').forEach((el) => {
      el.onclick = () => {
        this.app.selectedMapIdx = Number(el.dataset.idx);
        this.app.startMatch();
      };
    });
    this.overlay.querySelectorAll('[data-diff]').forEach((btn) => {
      btn.onclick = () => {
        this.app.options.difficulty = btn.dataset.diff;
        this.showSelectRoom();
      };
    });
    this.overlay.querySelector('#btn-view-hs').onclick = () => this.showHighscoresModal();
    this.overlay.querySelector('#btn-back-main').onclick = () => this.showMainMenu();
  }

  _renderSelectV3() {
    const m = this.app.maps[this.app.selectedMapIdx] || this.app.maps[0];
    const modeTitle = this.app.mode === 'single' ? 'SINGLE PLAY' : this.app.mode === 'coop' ? 'COOPERATIVE (2P)' : 'DEATH MATCH (2P PvP)';
    const objective = this.app.mode === 'deathmatch'
      ? `KILL EACH OTHER · FIRST TO ${this.app.options.dmGames} · 拾取红箱解锁全武器！`
      : 'KILL ZOMBIES · 连杀解锁 10 种武器与 90+ 强力升级！';

    const renderCharPicker = (playerNum, currentId) => `
      <div class="bh-panel-box">
        <div class="bh-panel-label">PLAYER ${playerNum} CHARACTER</div>
        <div class="bh-char-grid">
          ${CLASSIC_CHARACTERS.map((c) => `
            <button type="button" class="bh-char-btn ${c.id === currentId ? 'selected' : ''}" data-p="${playerNum}" data-cid="${c.id}" id="p${playerNum}-char-${c.id}">
              <span class="bh-swatch" style="background:${c.headband || c.hat || c.shirt};"></span>
              <span>${c.name}</span>
            </button>`).join('')}
        </div>
      </div>`;

    this.overlay.innerHTML = `
      <div class="bh-screen bh-select-screen" id="bh-select-screen">
        <div class="bh-select-header">
          <div>
            <span class="bh-select-title">${modeTitle}</span>
            <span style="font-size:11px;color:#b5ab9c;margin-left:10px;">${objective}</span>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="bh-small-btn" id="btn-options">OPTIONS</button>
            <button type="button" class="bh-small-btn" id="btn-controls">CONTROLS</button>
            <button type="button" class="bh-small-btn" id="btn-back-main">BACK</button>
          </div>
        </div>

        <div class="bh-v3-layout">
          <div class="bh-v3-map-stage">
            <div class="bh-v3-map-nav">
              <button type="button" class="bh-small-btn" id="btn-prev-map">◀ PREV</button>
              <div style="text-align:center;">
                <span style="font-size:16px;font-weight:800;color:#f4c828;" id="selected-map-title">${m.index}/${this.app.maps.length} ${m.name}</span>
                <button type="button" class="bh-small-btn" id="btn-view-hs" style="margin-left:8px;font-size:10px;padding:2px 7px;">HIGHSCORES</button>
              </div>
              <button type="button" class="bh-small-btn" id="btn-next-map">NEXT ▶</button>
            </div>
            <div class="bh-v3-map-img-wrap" id="btn-start-map">
              <img src="classic/${m.image}" alt="${m.name}" />
              <div class="bh-v3-click-hint">CLICK TO PLAY LEVEL</div>
            </div>
          </div>

          <div class="bh-v3-side">
            ${renderCharPicker(1, this.app.p1Char)}
            ${this.app.mode !== 'single' ? renderCharPicker(2, this.app.p2Char) : ''}
            <div class="bh-panel-box" style="font-size:11px;color:#ccc;line-height:1.5;">
              <div class="bh-panel-label">CURRENT SETTINGS</div>
              <div>难度: <b style="color:#fff;">${this.app.options.difficulty.toUpperCase()}</b></div>
              <div>速度: <b style="color:#fff;">${this.app.options.gameSpeed.toUpperCase()}</b></div>
              <div>碰撞: <b style="color:#fff;">${this.app.options.objectCollision ? 'ON' : 'OFF'}</b> · 恶魔: <b style="color:#fff;">${this.app.options.devils ? 'ON' : 'OFF'}</b></div>
              ${this.app.mode === 'coop' ? `<div>友伤: <b style="color:#fff;">${this.app.options.friendlyFire ? 'ON' : 'OFF'}</b></div>` : ''}
              ${this.app.mode === 'deathmatch' ? `<div>胜局目标: <b style="color:#f4c828;">FIRST TO ${this.app.options.dmGames}</b></div>` : ''}
            </div>
            <button type="button" class="bh-menu-btn primary" id="btn-play-now" style="text-align:center;align-items:center;margin-top:auto;">
              PLAY LEVEL ▶
            </button>
          </div>
        </div>
      </div>`;

    this.overlay.querySelector('#btn-prev-map').onclick = () => {
      this.app.selectedMapIdx = (this.app.selectedMapIdx - 1 + this.app.maps.length) % this.app.maps.length;
      this.showSelectRoom();
    };
    this.overlay.querySelector('#btn-next-map').onclick = () => {
      this.app.selectedMapIdx = (this.app.selectedMapIdx + 1) % this.app.maps.length;
      this.showSelectRoom();
    };
    this.overlay.querySelector('#btn-start-map').onclick = () => this.app.startMatch();
    this.overlay.querySelector('#btn-play-now').onclick = () => this.app.startMatch();
    this.overlay.querySelector('#btn-back-main').onclick = () => this.showMainMenu();
    this.overlay.querySelector('#btn-options').onclick = () => this.showOptionsModal();
    this.overlay.querySelector('#btn-controls').onclick = () => this.showControlsModal();
    this.overlay.querySelector('#btn-view-hs').onclick = () => this.showHighscoresModal();

    this.overlay.querySelectorAll('.bh-char-btn').forEach((btn) => {
      btn.onclick = () => {
        if (btn.dataset.p === '1') this.app.p1Char = btn.dataset.cid;
        else this.app.p2Char = btn.dataset.cid;
        this.showSelectRoom();
      };
    });
  }

  showOptionsModal() {
    const opt = this.app.options;
    const modal = document.createElement('div');
    modal.className = 'bh-modal-backdrop';
    modal.id = 'bh-options-modal';
    const render = () => {
      modal.innerHTML = `
        <div class="bh-modal">
          <h2><span>OPTIONS</span><button type="button" class="bh-small-btn accent" id="opt-close">DONE</button></h2>
          <div class="bh-opt-row">
            <div><b>Difficulty</b><div style="font-size:10px;color:#999;">提升初始波次速度与升级节奏</div></div>
            <div class="bh-opt-choices">
              ${DIFFICULTIES.map((d) => `<button type="button" class="bh-small-btn ${opt.difficulty === d.id ? 'active' : ''}" data-k="difficulty" data-v="${d.id}">${d.name}</button>`).join('')}
            </div>
          </div>
          <div class="bh-opt-row">
            <div><b>Object Collision</b><div style="font-size:10px;color:#f59;">OFF 会取消高分榜资格 (Forfeits hiscore!)</div></div>
            <div class="bh-opt-choices">
              <button type="button" class="bh-small-btn ${opt.objectCollision ? 'active' : ''}" data-k="objectCollision" data-v="true">ON</button>
              <button type="button" class="bh-small-btn ${!opt.objectCollision ? 'active' : ''}" data-k="objectCollision" data-v="false">OFF</button>
            </div>
          </div>
          <div class="bh-opt-row">
            <div><b>Devils (喷火恶魔)</b><div style="font-size:10px;color:#f59;">OFF 会取消高分榜资格</div></div>
            <div class="bh-opt-choices">
              <button type="button" class="bh-small-btn ${opt.devils ? 'active' : ''}" data-k="devils" data-v="true">ON</button>
              <button type="button" class="bh-small-btn ${!opt.devils ? 'active' : ''}" data-k="devils" data-v="false">OFF</button>
            </div>
          </div>
          <div class="bh-opt-row">
            <div><b>Friendly Fire (双人友伤)</b><div style="font-size:10px;color:#999;">油桶爆炸始终造成伤害</div></div>
            <div class="bh-opt-choices">
              <button type="button" class="bh-small-btn ${opt.friendlyFire ? 'active' : ''}" data-k="friendlyFire" data-v="true">ON</button>
              <button type="button" class="bh-small-btn ${!opt.friendlyFire ? 'active' : ''}" data-k="friendlyFire" data-v="false">OFF</button>
            </div>
          </div>
          <div class="bh-opt-row">
            <div><b>Game Speed</b><div style="font-size:10px;color:#999;">SLOW (0.5×) / NORMAL (1×) / FAST (2×)</div></div>
            <div class="bh-opt-choices">
              ${['slow', 'normal', 'fast'].map((s) => `<button type="button" class="bh-small-btn ${opt.gameSpeed === s ? 'active' : ''}" data-k="gameSpeed" data-v="${s}">${s.toUpperCase()}</button>`).join('')}
            </div>
          </div>
          <div class="bh-opt-row">
            <div><b>Number of Games (Death Match)</b></div>
            <div class="bh-opt-choices">
              ${[5, 10, 20, 50].map((n) => `<button type="button" class="bh-small-btn ${opt.dmGames === n ? 'active' : ''}" data-k="dmGames" data-v="${n}">FIRST TO ${n}</button>`).join('')}
            </div>
          </div>
        </div>`;

      modal.querySelectorAll('[data-k]').forEach((b) => {
        b.onclick = () => {
          const k = b.dataset.k;
          const v = b.dataset.v;
          if (v === 'true' || v === 'false') opt[k] = v === 'true';
          else if (k === 'dmGames') opt[k] = Number(v);
          else opt[k] = v;
          render();
        };
      });
      modal.querySelector('#opt-close').onclick = () => {
        modal.remove();
        this.showSelectRoom();
      };
    };
    render();
    this.overlay.appendChild(modal);
  }

  showControlsModal() {
    const ctrl = this.app.controls;
    const modal = document.createElement('div');
    modal.className = 'bh-modal-backdrop';
    modal.id = 'bh-controls-modal';
    const actions = [
      ['up', 'Up (上)'], ['down', 'Down (下)'], ['left', 'Left (左)'], ['right', 'Right (右)'],
      ['fire', 'Fire / Use (开火)'], ['prev', 'Prev Weapon (上一武器)'], ['next', 'Next Weapon (下一武器)'],
    ];
    let listening = null;

    const render = () => {
      modal.innerHTML = `
        <div class="bh-modal">
          <h2><span>CONTROLS (点击按键重新绑定)</span><div style="display:flex;gap:6px;"><button type="button" class="bh-small-btn" id="ctrl-reset">RESET DEFAULTS</button><button type="button" class="bh-small-btn accent" id="ctrl-close">DONE</button></div></h2>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
            ${['p1', 'p2'].map((p) => `
              <div>
                <div class="bh-panel-label">${p === 'p1' ? 'PLAYER 1' : 'PLAYER 2'}</div>
                ${actions.map(([act, label]) => {
                  const isWait = listening && listening.p === p && listening.act === act;
                  return `<div class="bh-opt-row">
                    <span>${label}</span>
                    <button type="button" class="bh-small-btn ${isWait ? 'active' : ''}" data-p="${p}" data-act="${act}">
                      ${isWait ? 'PRESS KEY...' : formatKeyCode(ctrl[p][act])}
                    </button>
                  </div>`;
                }).join('')}
              </div>`).join('')}
          </div>
          <div style="font-size:11px;color:#aaa;">单人模式下亦可使用 Space 射击与 1–0 数字键直接切枪，按 P 随时暂停查看升级表。</div>
        </div>`;

      modal.querySelectorAll('[data-act]').forEach((b) => {
        b.onclick = () => {
          listening = { p: b.dataset.p, act: b.dataset.act };
          render();
          this.app.input.waitForNextKey((code) => {
            ctrl[listening.p][listening.act] = code;
            Storage.set('bh3_controls', ctrl);
            listening = null;
            render();
          });
        };
      });
      modal.querySelector('#ctrl-reset').onclick = () => {
        const def = structuredClone(DEFAULT_CONTROLS);
        this.app.controls.p1 = def.p1;
        this.app.controls.p2 = def.p2;
        Storage.set('bh3_controls', this.app.controls);
        listening = null;
        render();
      };
      modal.querySelector('#ctrl-close').onclick = () => {
        this.app.input.captureCallback = null;
        modal.remove();
      };
    };
    render();
    this.overlay.appendChild(modal);
  }

  showInstructionsModal() {
    const modal = document.createElement('div');
    modal.className = 'bh-modal-backdrop';
    modal.innerHTML = `
      <div class="bh-modal">
        <h2><span>INSTRUCTIONS · 游戏指南</span><button type="button" class="bh-small-btn accent" id="inst-close">CLOSE</button></h2>
        <div style="font-size:12px;line-height:1.65;color:#ddd;">
          <p><b>核心玩法</b>：在封闭房间内击杀涌来的僵尸与喷火恶魔。连续快速击杀可累积顶部圆形<b>连杀倍率（x1 → x125+）</b>，每达到特定倍率即可自动解锁新武器与双倍伤害/射速/大爆炸升级！</p>
          <p><b>油桶与障碍</b>：射击红灰油桶可引发<b>连锁爆炸</b>；假墙（6）可阻挡并改变僵尸寻路路线；阔剑地雷（7）自动感应引爆；遥控炸药 C4（9）按一次放置、再按一次全部引爆！</p>
          <p><b>红箱补给</b>：走过地图上的红色补给箱可补充已解锁武器的弹药（在 3 代死斗模式中则是解锁随机新武器）。</p>
          <p><b>操作按键</b>：单人使用 <b>方向键</b> 移动 + <b>空格 / 斜杠</b> 射击 + <b>1–${this.ver === '5' ? '8' : '0'}</b> 切枪 + <b>P</b> 暂停。3 代双人模式中 P2 使用 <b>WASD + Space + Q/E</b>。</p>
        </div>
      </div>`;
    modal.querySelector('#inst-close').onclick = () => modal.remove();
    this.overlay.appendChild(modal);
  }

  showHighscoresModal() {
    const map = this.app.maps[this.app.selectedMapIdx] || this.app.maps[0];
    const key = `bh_${this.ver}_${map.index}`;
    const list = Storage.getHighScores(key);
    const modal = document.createElement('div');
    modal.className = 'bh-modal-backdrop';
    modal.innerHTML = `
      <div class="bh-modal">
        <h2><span>HIGHSCORES — ${map.name}</span><button type="button" class="bh-small-btn accent" id="hs-close">CLOSE</button></h2>
        ${list.length ? `
          <div style="font-family:'JetBrains Mono',monospace;font-size:12px;">
            ${list.slice(0, 10).map((r, i) => `
              <div class="bh-opt-row">
                <span>#${i + 1} ${r.mode?.toUpperCase() || 'SINGLE'} (${r.diff || 'NORMAL'})</span>
                <span style="color:#f4c828;font-weight:700;">${String(r.score).padStart(11, '0')} · ${r.kills} KILLS · MAX x${r.maxMult}</span>
              </div>`).join('')}
          </div>` : `<div style="padding:20px;text-align:center;color:#999;">暂无本地记录，进入战场创造第一个最高分吧！</div>`}
      </div>`;
    modal.querySelector('#hs-close').onclick = () => modal.remove();
    this.overlay.appendChild(modal);
  }

  showPauseOverlay(unlockedUpgradesSet) {
    // Authentic difference: v5 (The Rooms) pauses silently without the big Upgrade List overlay!
    if (this.ver === '5') {
      this.overlay.innerHTML = `
        <div style="position:absolute;top:52px;left:50%;transform:translateX(-50%);background:rgba(10,10,10,0.88);border:2px solid #f4c828;border-radius:6px;padding:10px 18px;text-align:center;" id="bh-pause-v5">
          <div style="font-size:18px;font-weight:900;color:#f4c828;margin-bottom:6px;">PAUSED (PRESS P TO RESUME)</div>
          <div style="display:flex;gap:8px;justify-content:center;">
            <button type="button" class="bh-small-btn accent" id="btn-resume">RESUME</button>
            <button type="button" class="bh-small-btn" id="btn-quit">QUIT TO MENU</button>
          </div>
        </div>`;
      this.overlay.querySelector('#btn-resume').onclick = () => this.app.togglePause();
      this.overlay.querySelector('#btn-quit').onclick = () => this.app.quitToMenu();
      return;
    }

    // Authentic v4 & v3 PAUSED! + 3-column 3..125 UPGRADE LIST
    const items = CLASSIC_UPGRADES.map((u) => {
      const key = u.target === 'player' ? `player:${u.prop}` : `${u.target}:${u.prop}`;
      const isUnlocked = unlockedUpgradesSet.has(key);
      const isWeapon = u.target === 'player';
      return `<div class="bh-upg-item ${isUnlocked ? 'unlocked' : ''} ${isWeapon ? 'weapon' : ''}">${String(u.mult).padStart(3, ' ')}: ${u.name}</div>`;
    }).join('');

    this.overlay.innerHTML = `
      <div class="bh-modal-backdrop" id="bh-pause-overlay">
        <div class="bh-modal" style="max-width:616px;">
          <h2>
            <span>PAUSED! — UPGRADE LIST (x3 ~ x125)</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="bh-small-btn accent" id="btn-resume">RESUME (P)</button>
              <button type="button" class="bh-small-btn" id="btn-quit">QUIT?</button>
            </div>
          </h2>
          <div class="bh-upgrades-grid">${items}</div>
        </div>
      </div>`;

    this.overlay.querySelector('#btn-resume').onclick = () => this.app.togglePause();
    this.overlay.querySelector('#btn-quit').onclick = () => this.app.quitToMenu();
  }

  showDebrief({ score, kills, maxMult, level, mode, winner, p1Frags, p2Frags, mapName, forfeit }) {
    const title = mode === 'deathmatch'
      ? `PLAYER ${winner} WINS!`
      : 'GAME OVER — DEBRIEFING';

    this.overlay.innerHTML = `
      <div class="bh-modal-backdrop" id="bh-debrief-screen">
        <div class="bh-modal" style="max-width:440px;text-align:center;">
          <h2 style="justify-content:center;font-size:24px;">${title}</h2>
          <div style="font-size:13px;color:#b5ab9c;">MAP: ${mapName} · MODE: ${mode.toUpperCase()}</div>
          ${mode === 'deathmatch' ? `
            <div style="font-size:22px;font-weight:900;margin:8px 0;">
              <span style="color:#6fe892;">P1: ${p1Frags}</span> — <span style="color:#ff7961;">P2: ${p2Frags}</span>
            </div>` : `
            <div style="background:#100f0e;border:1px solid #35302d;border-radius:6px;padding:12px;font-family:'JetBrains Mono',monospace;font-size:13px;display:flex;flex-direction:column;gap:6px;">
              <div>FINAL SCORE: <b style="color:#f4c828;font-size:18px;">${String(Math.floor(score)).padStart(this.ver === '5' ? 12 : 11, '0')}</b></div>
              <div>ZOMBIES KILLED: <b style="color:#fff;">${kills}</b> · LEVEL REACHED: <b style="color:#fff;">${level}</b></div>
              <div>MAX MULTIPLIER: <b style="color:#ff7e67;">x${maxMult}</b></div>
              ${forfeit ? `<div style="color:#f66;font-size:11px;">自定义关闭了碰撞/恶魔/友伤，本局未计入高分榜</div>` : `<div style="color:#7bf19a;font-size:11px;">已记录到本地高分榜！</div>`}
            </div>`}
          <div style="display:flex;gap:8px;justify-content:center;margin-top:6px;">
            <button type="button" class="bh-small-btn accent" id="btn-retry">PLAY AGAIN</button>
            <button type="button" class="bh-small-btn" id="btn-rooms">SELECT ROOM</button>
            <button type="button" class="bh-small-btn" id="btn-menu">MAIN MENU</button>
          </div>
        </div>
      </div>`;

    this.overlay.querySelector('#btn-retry').onclick = () => this.app.startMatch();
    this.overlay.querySelector('#btn-rooms').onclick = () => this.showSelectRoom();
    this.overlay.querySelector('#btn-menu').onclick = () => this.showMainMenu();
  }
}

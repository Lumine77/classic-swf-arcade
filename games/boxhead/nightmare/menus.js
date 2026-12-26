/**
 * Version-accurate frontend menus for Boxhead: The Nightmare
 * - v6: Bambo & Binny (12 battlefields, Bambo/Binny + roster, Customize loadout)
 * - vxmas: X-MAS v2.2 (5 snowy battlefields, Santa/Elf, instant deploy like original + optional shop)
 * - v7: Biever & Baby v3.94 (6 battlefields, Baby/Beaver, full Character Training + 6-slot Weapon Loadout)
 */
import { Storage } from '../../../js/core/storage.js';

export class NightmareMenuController {
  constructor(app) {
    this.app = app;
    this.overlay = app.overlay;
    this.ver = app.version; // '6' | 'xmas' | '7'
  }

  clear() {
    this.overlay.innerHTML = '';
  }

  _themeClass() {
    return this.ver === 'xmas' ? 'nm-screen xmas-theme' : 'nm-screen';
  }

  showMainMenu() {
    const meta = {
      '6': { sub: 'BAMBO & BINNY · 僵尸危机 6', badge: '12 BATTLEFIELDS · DEFENCE & BOSSES', hero: this.app.battlefields[0]?.mapObj?.image },
      'xmas': { sub: 'X-MAS SPECIAL v2.2 · 僵尸危机圣诞版', badge: '5 SNOWY BATTLEFIELDS · SANTA & ELF · TURRETS', hero: this.app.battlefields[0]?.mapObj?.image },
      '7': { sub: 'BIEVER & BABY v3.94 · 僵尸危机 7', badge: 'CHARACTER TRAINING · 6-SLOT LOADOUT · BOSSES', hero: this.app.battlefields[0]?.mapObj?.image },
    }[this.ver];

    this.overlay.innerHTML = `
      <div class="bh-screen bh-classic-main" id="nm-main-menu" style="${this.ver === 'xmas' ? 'background:radial-gradient(circle at 70% 45%,#1a384c 0%,#0b151e 65%,#060a0e 100%);' : ''}">
        <div class="bh-classic-sidebar" style="${this.ver === 'xmas' ? 'border-right-color:#4ab3d6;' : ''}">
          <div class="bh-logo-block">
            <div class="bh-logo-main" style="font-size:28px;">BOXHEAD</div>
            <div class="bh-logo-sub">THE NIGHTMARE</div>
            <div class="bh-author">${meta.sub}</div>
          </div>
          <button type="button" class="bh-menu-btn primary" id="nm-btn-play">
            PLAY
            <span class="bh-menu-btn-sub">选择战场与角色出击</span>
          </button>
          <button type="button" class="bh-menu-btn" id="nm-btn-guide">
            GAMEGUIDE
            <span class="bh-menu-btn-sub">360° 瞄准、炮塔、空袭与操作指南</span>
          </button>
          <button type="button" class="bh-menu-btn" id="nm-btn-hs">
            HIGHSCORES
            <span class="bh-menu-btn-sub">本地最高分与击杀纪录</span>
          </button>
          <div class="nm-coins" style="margin-top:auto;justify-content:center;">
            <span>🪙 BOINS:</span>
            <span id="nm-main-coins">${this.app.profile.coins.toLocaleString()}</span>
          </div>
        </div>
        <div class="bh-classic-hero">
          <div class="bh-hero-preview">
            ${meta.hero ? `<img src="nightmare/${meta.hero}" alt="Boxhead Nightmare" />` : ''}
            <div class="bh-hero-overlay">
              <span class="bh-hero-badge">${meta.badge}</span>
              <div style="font-size:20px;font-weight:900;">1:1 原版 WAD 数值表 + FL3D 多向精灵渲染</div>
              <div style="font-size:12px;color:#d6d0c8;">WASD 移动 · 鼠标 360° 瞄准射击 · 1–6 / 滚轮 / Z X 切枪 · 自动炮塔与空袭支援</div>
            </div>
          </div>
          <div class="bh-version-foot">
            <span>A SEAN COOPER GAME · BXHNM ENGINE</span>
            <span>${this.ver === 'xmas' ? '45° ISOMETRIC SNOW EDITION' : 'ISOMETRIC SURVIVAL & DEFENCE'}</span>
          </div>
        </div>
      </div>`;

    this.overlay.querySelector('#nm-btn-play').onclick = () => this.showBattlefieldSelect();
    this.overlay.querySelector('#nm-btn-guide').onclick = () => this.showGuideModal();
    this.overlay.querySelector('#nm-btn-hs').onclick = () => this.showHighscoresModal();
  }

  showBattlefieldSelect() {
    const bfs = this.app.battlefields;
    const colsClass = bfs.length <= 6 ? 'cols-3' : '';

    const cards = bfs.map((bf, idx) => {
      const unlocked = this.app.profile.unlockedMaps.includes(bf.id);
      const selected = this.app.selectedBfId === bf.id;
      const cost = bf._bollars || 500;
      return `
        <div class="nm-bf-card ${selected ? 'selected' : ''}" data-bf="${bf.id}" id="bf-card-${bf.id}">
          <div class="nm-bf-thumb">
            ${bf.mapObj?.image ? `<img src="nightmare/${bf.mapObj.image}" alt="${bf._title}" />` : ''}
            <span class="nm-bf-tag">${unlocked ? 'UNLOCKED' : `🪙 ${cost}`}</span>
          </div>
          <div class="nm-bf-info">
            <div class="nm-bf-name">${idx + 1}. ${bf._title || bf.name}</div>
            <div class="nm-bf-mode">${bf._subtitle || 'Survival'} · ★${bf._difficulty || 1}</div>
            <div class="nm-bf-desc">${bf._description || ''}</div>
          </div>
        </div>`;
    }).join('');

    this.overlay.innerHTML = `
      <div class="bh-screen ${this._themeClass()}" id="nm-bf-screen">
        <div class="nm-header">
          <div>
            <div class="nm-title">Choose BATTLEFIELD</div>
            <div class="nm-subtitle">${bfs.length} 张原版战场（点击锁定地图可用 Boins 直接解锁）</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="nm-coins">🪙 ${this.app.profile.coins.toLocaleString()}</div>
            <button type="button" class="bh-small-btn" id="nm-unlock-all-bf">解锁全部测试</button>
          </div>
        </div>

        <div class="nm-bf-grid ${colsClass}">${cards}</div>

        <div class="nm-footer-nav">
          <button type="button" class="bh-small-btn" id="nm-bf-back">◀ BACK</button>
          <button type="button" class="bh-small-btn accent" id="nm-bf-next">NEXT: CHOOSE CHARACTER ▶</button>
        </div>
      </div>`;

    this.overlay.querySelectorAll('.nm-bf-card').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.bf;
        const bf = bfs.find((b) => b.id === id);
        if (!this.app.profile.unlockedMaps.includes(id)) {
          const cost = bf._bollars || 500;
          if (this.app.profile.coins >= cost) {
            this.app.profile.coins -= cost;
            this.app.profile.unlockedMaps.push(id);
            this.app.saveProfile();
          } else {
            return;
          }
        }
        this.app.selectedBfId = id;
        this.showBattlefieldSelect();
      };
    });

    this.overlay.querySelector('#nm-unlock-all-bf').onclick = () => {
      for (const b of bfs) {
        if (!this.app.profile.unlockedMaps.includes(b.id)) this.app.profile.unlockedMaps.push(b.id);
      }
      this.app.saveProfile();
      this.showBattlefieldSelect();
    };
    this.overlay.querySelector('#nm-bf-back').onclick = () => this.showMainMenu();
    this.overlay.querySelector('#nm-bf-next').onclick = () => this.showCharacterSelect();
  }

  showCharacterSelect() {
    const chars = this.app.characters;
    const cards = chars.map((ch) => {
      const unlocked = this.app.profile.unlockedChars.includes(ch.id);
      const selected = this.app.selectedCharId === ch.id;
      const cost = ch._bollars || 300;
      const starts = (ch.startWeapons || []).join(', ');
      return `
        <div class="nm-char-card ${selected ? 'selected' : ''}" data-ch="${ch.id}" id="char-card-${ch.id}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:17px;font-weight:900;color:#f4c828;">${ch._title || ch.name}</span>
            <span class="mono-tag">${unlocked ? 'OWNED' : `🪙 ${cost}`}</span>
          </div>
          <div style="font-size:11px;color:#ff8e72;font-weight:700;">${ch._subtitle || 'Survivor'}</div>
          <div style="font-size:11px;color:#ccc;line-height:1.4;">${ch._description || ''}</div>
          <div style="margin-top:auto;font-size:10px;color:#9e9485;font-family:'JetBrains Mono',monospace;">初始武器: ${starts}</div>
        </div>`;
    }).join('');

    const isXmas = this.ver === 'xmas';
    this.overlay.innerHTML = `
      <div class="bh-screen ${this._themeClass()}" id="nm-char-screen">
        <div class="nm-header">
          <div>
            <div class="nm-title">Choose CHARACTER</div>
            <div class="nm-subtitle">战场: ${this.app.getSelectedBattlefield()?._title || ''}</div>
          </div>
          <div class="nm-coins">🪙 ${this.app.profile.coins.toLocaleString()}</div>
        </div>

        <div class="nm-char-grid">${cards}</div>

        <div class="nm-footer-nav">
          <button type="button" class="bh-small-btn" id="nm-ch-back">◀ BACK</button>
          <div style="display:flex;gap:8px;">
            ${isXmas ? `<button type="button" class="bh-small-btn" id="nm-ch-shop">CUSTOMIZE WEAPONS</button>` : ''}
            <button type="button" class="bh-small-btn accent" id="nm-ch-next">
              ${isXmas ? 'PLAY THE GAME ▶' : 'NEXT: CUSTOMIZE LOADOUT ▶'}
            </button>
          </div>
        </div>
      </div>`;

    this.overlay.querySelectorAll('.nm-char-card').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.ch;
        const ch = chars.find((c) => c.id === id);
        if (!this.app.profile.unlockedChars.includes(id)) {
          const cost = ch._bollars || 300;
          if (this.app.profile.coins >= cost) {
            this.app.profile.coins -= cost;
            this.app.profile.unlockedChars.push(id);
            this.app.saveProfile();
          } else {
            return;
          }
        }
        this.app.selectedCharId = id;
        this.app.ensureLoadoutForChar(id);
        this.showCharacterSelect();
      };
    });

    this.overlay.querySelector('#nm-ch-back').onclick = () => this.showBattlefieldSelect();
    if (isXmas) {
      this.overlay.querySelector('#nm-ch-shop').onclick = () => this.showCustomizeScreen();
      // Authentic X-MAS flow: clicking NEXT launches straight into snowy combat!
      this.overlay.querySelector('#nm-ch-next').onclick = () => this.app.startMatch();
    } else {
      this.overlay.querySelector('#nm-ch-next').onclick = () => this.showCustomizeScreen();
    }
  }

  showCustomizeScreen() {
    const ch = this.app.getSelectedCharacter();
    const prof = this.app.profile;
    this.app.ensureLoadoutForChar(ch.id);
    const loadout = prof.loadouts[ch.id];
    const allowedIds = ch.weaponsAllowed || [];
    const weaponList = allowedIds
      .map((wid) => this.app.weaponMap.get(wid))
      .filter(Boolean);

    const slotsHtml = [0, 1, 2, 3, 4, 5].map((i) => {
      const wid = loadout[i];
      const w = wid ? this.app.weaponMap.get(wid) : null;
      return `<div class="nm-slot ${w ? 'filled' : ''}">${i + 1}. ${w ? (w._title || w.id) : 'EMPTY'}</div>`;
    }).join('');

    const weaponsHtml = weaponList.map((w) => {
      const owned = prof.ownedWeapons.includes(w.id);
      const equippedIdx = loadout.indexOf(w.id);
      const upgLv = prof.weaponUpgrades[w.id] || 0;
      const buyCost = Math.min(800, w._bollars || 250);
      const upgCost = 300 * (upgLv + 1);
      return `
        <div class="nm-weapon-row ${equippedIdx !== -1 ? 'equipped' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <b>${w._title || w.id} ${w._subtitle ? `<span style="color:#aaa;font-weight:500;">${w._subtitle}</span>` : ''}</b>
            <span class="mono-tag">LV.${upgLv + 1}</span>
          </div>
          <div style="font-size:10px;color:#b5ab9c;">${w._description || ''}</div>
          <div style="display:flex;gap:5px;margin-top:auto;">
            ${!owned
              ? `<button type="button" class="bh-small-btn accent" data-buy="${w.id}">BUY 🪙${buyCost}</button>`
              : `<button type="button" class="bh-small-btn ${equippedIdx !== -1 ? 'active' : ''}" data-equip="${w.id}">${equippedIdx !== -1 ? `SLOT ${equippedIdx + 1} ✓` : 'EQUIP'}</button>
                 <button type="button" class="bh-small-btn" data-upg="${w.id}" ${upgLv >= 4 ? 'disabled' : ''}>${upgLv >= 4 ? 'MAX' : `UPG 🪙${upgCost}`}</button>`}
          </div>
        </div>`;
    }).join('');

    this.overlay.innerHTML = `
      <div class="bh-screen ${this._themeClass()}" id="nm-customize-screen">
        <div class="nm-header">
          <div>
            <div class="nm-title">Customize CHARACTER / WEAPON</div>
            <div class="nm-subtitle">${ch._title} · ${this.app.getSelectedBattlefield()?._title}</div>
          </div>
          <div class="nm-coins">🪙 ${prof.coins.toLocaleString()}</div>
        </div>

        <div class="nm-slot-bar">${slotsHtml}</div>

        <div class="nm-customize-grid">
          <div class="nm-cust-panel">
            <div class="bh-panel-label">CHARACTER TRAINING</div>
            <div style="font-size:13px;">LIVES (生命数): <b style="color:#7bf19a;">${prof.lives} / 5</b></div>
            <button type="button" class="bh-small-btn accent" id="nm-add-life" ${prof.lives >= 5 ? 'disabled' : ''}>
              ${prof.lives >= 5 ? 'MAX LIVES' : 'ADD LIFE (+1) · 🪙 1,000'}
            </button>
            <div style="font-size:13px;margin-top:8px;">CHARACTER LEVEL: <b style="color:#f4c828;">LV.${prof.charLevel + 1}</b></div>
            <div style="font-size:11px;color:#aaa;">每升 1 级提升 +15% 最大生命与 +8% 移动速度</div>
            <button type="button" class="bh-small-btn" id="nm-upg-char" ${prof.charLevel >= 5 ? 'disabled' : ''}>
              ${prof.charLevel >= 5 ? 'MAX TRAINING' : `CHARACTER UPGRADE · 🪙 ${500 * (prof.charLevel + 1)}`}
            </button>
            <div style="margin-top:auto;font-size:11px;color:#9e9485;line-height:1.5;">
              点击右侧武器可装备至 1–6 号快捷槽，战斗中可击杀怪物赚取更多 Boins 升级炮塔与重武器！
            </div>
          </div>

          <div class="nm-cust-panel">
            <div class="bh-panel-label">WEAPON TRAINING &amp; ACTIVE WEAPONS (最多装备 6 件)</div>
            <div class="nm-weapon-list">${weaponsHtml}</div>
          </div>
        </div>

        <div class="nm-footer-nav">
          <button type="button" class="bh-small-btn" id="nm-cust-back">◀ BACK</button>
          <button type="button" class="bh-small-btn accent" id="nm-play-game" style="font-size:14px;padding:7px 20px;">Play THE GAME ▶</button>
        </div>
      </div>`;

    this.overlay.querySelector('#nm-add-life').onclick = () => {
      if (prof.lives < 5 && prof.coins >= 1000) {
        prof.coins -= 1000;
        prof.lives++;
        this.app.saveProfile();
        this.showCustomizeScreen();
      }
    };
    this.overlay.querySelector('#nm-upg-char').onclick = () => {
      const cost = 500 * (prof.charLevel + 1);
      if (prof.charLevel < 5 && prof.coins >= cost) {
        prof.coins -= cost;
        prof.charLevel++;
        this.app.saveProfile();
        this.showCustomizeScreen();
      }
    };
    this.overlay.querySelectorAll('[data-buy]').forEach((b) => {
      b.onclick = () => {
        const wid = b.dataset.buy;
        const w = this.app.weaponMap.get(wid);
        const cost = Math.min(800, w?._bollars || 250);
        if (prof.coins >= cost) {
          prof.coins -= cost;
          prof.ownedWeapons.push(wid);
          if (loadout.length < 6 && !loadout.includes(wid)) loadout.push(wid);
          this.app.saveProfile();
          this.showCustomizeScreen();
        }
      };
    });
    this.overlay.querySelectorAll('[data-equip]').forEach((b) => {
      b.onclick = () => {
        const wid = b.dataset.equip;
        const idx = loadout.indexOf(wid);
        if (idx !== -1) {
          if (loadout.length > 1) loadout.splice(idx, 1);
        } else {
          if (loadout.length < 6) loadout.push(wid);
          else loadout[5] = wid;
        }
        this.app.saveProfile();
        this.showCustomizeScreen();
      };
    });
    this.overlay.querySelectorAll('[data-upg]').forEach((b) => {
      b.onclick = () => {
        const wid = b.dataset.upg;
        const lv = prof.weaponUpgrades[wid] || 0;
        const cost = 300 * (lv + 1);
        if (lv < 4 && prof.coins >= cost) {
          prof.coins -= cost;
          prof.weaponUpgrades[wid] = lv + 1;
          this.app.saveProfile();
          this.showCustomizeScreen();
        }
      };
    });
    this.overlay.querySelector('#nm-cust-back').onclick = () => this.showCharacterSelect();
    this.overlay.querySelector('#nm-play-game').onclick = () => this.app.startMatch();
  }

  mountInGameControls() {
    this.overlay.innerHTML = `
      <div class="nm-hud-bar">
        <div class="nm-hud-group"></div>
        <div class="nm-hud-group">
          <button type="button" class="nm-hud-btn" id="nm-hud-pause">|| PAUSE</button>
          <button type="button" class="nm-hud-btn" id="nm-hud-config">⚙ CONFIG</button>
          <button type="button" class="nm-hud-btn" id="nm-hud-quit">✕ QUIT</button>
        </div>
      </div>`;
    this.overlay.querySelector('#nm-hud-pause').onclick = () => this.app.togglePause();
    this.overlay.querySelector('#nm-hud-config').onclick = () => this.showConfigModal();
    this.overlay.querySelector('#nm-hud-quit').onclick = () => this.showQuitConfirm();
  }

  showPauseModal() {
    const modal = document.createElement('div');
    modal.className = 'bh-modal-backdrop';
    modal.id = 'nm-pause-modal';
    modal.innerHTML = `
      <div class="bh-modal" style="max-width:380px;text-align:center;">
        <h2 style="justify-content:center;">GAME PAUSED</h2>
        <div style="font-size:12px;color:#ccc;">按 P 或点击继续回到战场</div>
        <div style="display:flex;gap:8px;justify-content:center;">
          <button type="button" class="bh-small-btn accent" id="nm-p-resume">RESUME</button>
          <button type="button" class="bh-small-btn" id="nm-p-quit">QUIT TO MENU</button>
        </div>
      </div>`;
    modal.querySelector('#nm-p-resume').onclick = () => this.app.togglePause();
    modal.querySelector('#nm-p-quit').onclick = () => this.app.quitToMenu();
    this.overlay.appendChild(modal);
  }

  showQuitConfirm() {
    const wasPlaying = this.app.state === 'playing';
    if (wasPlaying) this.app.state = 'paused';
    const modal = document.createElement('div');
    modal.className = 'bh-modal-backdrop';
    modal.id = 'nm-quit-modal';
    modal.innerHTML = `
      <div class="bh-modal" style="max-width:340px;text-align:center;">
        <h2 style="justify-content:center;">Quit GAME ?</h2>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button type="button" class="bh-small-btn accent" id="nm-q-yes">YES</button>
          <button type="button" class="bh-small-btn" id="nm-q-no">NO</button>
        </div>
      </div>`;
    modal.querySelector('#nm-q-yes').onclick = () => this.app.quitToMenu();
    modal.querySelector('#nm-q-no').onclick = () => {
      modal.remove();
      if (wasPlaying) this.app.state = 'playing';
    };
    this.overlay.appendChild(modal);
  }

  showConfigModal() {
    const wasPlaying = this.app.state === 'playing';
    if (wasPlaying) this.app.state = 'paused';
    const modal = document.createElement('div');
    modal.className = 'bh-modal-backdrop';
    const render = () => {
      modal.innerHTML = `
        <div class="bh-modal" style="max-width:420px;">
          <h2><span>CONFIG</span><button type="button" class="bh-small-btn accent" id="nm-cfg-close">DONE</button></h2>
          <div class="bh-opt-row">
            <span>WASD 移动方向模式</span>
            <div class="bh-opt-choices">
              <button type="button" class="bh-small-btn ${this.app.isoMove ? 'active' : ''}" id="cfg-iso">45° 等距视角</button>
              <button type="button" class="bh-small-btn ${!this.app.isoMove ? 'active' : ''}" id="cfg-std">标准屏幕方向</button>
            </div>
          </div>
          <div class="bh-opt-row">
            <span>音效与背景音乐</span>
            <button type="button" class="bh-small-btn" id="cfg-mute">${this.app.sound.muted ? '已静音 (点击开启)' : '开启中 (点击静音)'}</button>
          </div>
        </div>`;
      modal.querySelector('#cfg-iso').onclick = () => { this.app.isoMove = true; render(); };
      modal.querySelector('#cfg-std').onclick = () => { this.app.isoMove = false; render(); };
      modal.querySelector('#cfg-mute').onclick = () => { this.app.sound.toggleMute(); render(); };
      modal.querySelector('#nm-cfg-close').onclick = () => {
        modal.remove();
        if (wasPlaying) this.app.state = 'playing';
      };
    };
    render();
    this.overlay.appendChild(modal);
  }

  showGameOver({ victory, score, kills, maxMult, wave, coinsEarned, mapTitle }) {
    this.overlay.innerHTML = `
      <div class="bh-modal-backdrop" id="nm-gameover-screen">
        <div class="bh-modal" style="max-width:440px;text-align:center;">
          <h2 style="justify-content:center;font-size:24px;color:${victory ? '#7bf19a' : '#ff6b57'};">
            ${victory ? 'BATTLEFIELD CLEARED!' : 'GAME OVER'}
          </h2>
          <div style="font-size:13px;color:#b5ab9c;">${mapTitle} · WAVE ${wave}</div>
          <div style="background:#100f0e;border:1px solid #35302d;border-radius:6px;padding:12px;font-family:'JetBrains Mono',monospace;font-size:13px;display:flex;flex-direction:column;gap:5px;">
            <div>SCORE: <b style="color:#f4c828;font-size:18px;">${String(Math.floor(score)).padStart(8, '0')}</b></div>
            <div>KILLS: <b style="color:#fff;">${kills}</b> · MAX CHAIN: <b style="color:#ff7e67;">x${maxMult}</b></div>
            <div>COINS EARNED: <b style="color:#7bf19a;">+🪙 ${coinsEarned.toLocaleString()}</b></div>
          </div>
          <div style="display:flex;gap:8px;justify-content:center;">
            <button type="button" class="bh-small-btn accent" id="nm-go-retry">PLAY AGAIN</button>
            <button type="button" class="bh-small-btn" id="nm-go-cust">CUSTOMIZE</button>
            <button type="button" class="bh-small-btn" id="nm-go-menu">BATTLEFIELDS</button>
          </div>
        </div>
      </div>`;
    this.overlay.querySelector('#nm-go-retry').onclick = () => this.app.startMatch();
    this.overlay.querySelector('#nm-go-cust').onclick = () => this.showCustomizeScreen();
    this.overlay.querySelector('#nm-go-menu').onclick = () => this.showBattlefieldSelect();
  }

  showGuideModal() {
    const modal = document.createElement('div');
    modal.className = 'bh-modal-backdrop';
    modal.innerHTML = `
      <div class="bh-modal">
        <h2><span>GAMEGUIDE · Nightmare 玩法说明</span><button type="button" class="bh-small-btn accent" id="nm-g-close">CLOSE</button></h2>
        <div style="font-size:12px;line-height:1.65;color:#ddd;">
          <p><b>360° 瞄准操控</b>：使用 <b>WASD</b> 或方向键移动，<b>鼠标</b> 360° 精准瞄准，<b>左键</b> 开火/挥砍/放置，<b>1–6</b> / <b>滚轮</b> / <b>Z X</b> / <b>Q E</b> 切换 6 格装备栏武器。</p>
          <p><b>基地防守与自动炮塔</b>：防守模式地图自带沙袋、木箱、铁丝网与 <b>自动机枪/激光/迫击炮/轨道炮塔</b>，你可以击杀怪物赚取 Boins 购买更多炮塔与空袭！</p>
          <p><b>多元敌人与 Boss</b>：普通僵尸、圣诞帽僵尸、鲁道夫冲锋兵、木乃伊、吸血鬼、狼人、自爆兵（靠近爆炸！）、喷火恶魔（留下焦黑火线）、巨型巨魔/雪人、以及双机枪重甲 Boss <b>ED-206</b>！</p>
        </div>
      </div>`;
    modal.querySelector('#nm-g-close').onclick = () => modal.remove();
    this.overlay.appendChild(modal);
  }

  showHighscoresModal() {
    const list = Storage.getHighScores(`bh_nm_${this.ver}`);
    const modal = document.createElement('div');
    modal.className = 'bh-modal-backdrop';
    modal.innerHTML = `
      <div class="bh-modal">
        <h2><span>HIGHSCORES — NIGHTMARE ${this.ver.toUpperCase()}</span><button type="button" class="bh-small-btn accent" id="nm-hs-close">CLOSE</button></h2>
        ${list.length ? list.slice(0, 10).map((r, i) => `
          <div class="bh-opt-row" style="font-family:'JetBrains Mono',monospace;">
            <span>#${i + 1} ${r.map} (${r.char})</span>
            <span style="color:#f4c828;font-weight:700;">${String(r.score).padStart(8, '0')} · ${r.kills} KILLS · W${r.wave}</span>
          </div>`).join('') : '<div style="padding:20px;text-align:center;color:#999;">暂无本地记录</div>'}
      </div>`;
    modal.querySelector('#nm-hs-close').onclick = () => modal.remove();
    this.overlay.appendChild(modal);
  }
}

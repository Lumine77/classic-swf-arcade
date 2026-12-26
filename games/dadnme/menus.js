// Dad 'n Me HTML overlay menus (Title, Instructions, Pause + Zone Jump, Game Over, Ending, Loader)

import { CHECKPOINTS } from './combat.js';

export function showLoading(overlay, pct, msg) {
  overlay.innerHTML = `
    <div class="dm-overlay-screen dm-loading">
      <div class="dm-title-logo" style="position:relative;top:0;transform:none;margin-bottom:8px;">
        <span class="main" style="font-size:44px;">DAD 'N ME</span>
        <span class="sub">狂扁小豆豆 · LOADING</span>
      </div>
      <div class="dm-loading-bar"><div class="dm-loading-fill" style="width:${Math.round(pct)}%"></div></div>
      <div class="dm-loading-msg">${msg}</div>
    </div>`;
}

export function clearOverlay(overlay) {
  overlay.innerHTML = '';
}

export function showTitle(overlay, cfg, onStart, onInstructions) {
  const isGod = cfg.version === 'god';
  overlay.innerHTML = `
    <div class="dm-overlay-screen dm-title-ui">
      <div class="dm-title-logo">
        <span class="main">DAD 'N ME</span>
        <span class="sub">${isGod ? '狂扁小豆豆 无敌版 · FULL RAGE' : '狂扁小豆豆 · ALMOND HANDS PARK'}</span>
      </div>
      <button type="button" class="dm-menu-btn" id="dm-btn-start">▶ START</button>
      <button type="button" class="dm-menu-btn secondary" id="dm-btn-instructions">INSTRUCTIONS · 操作</button>
    </div>`;
  overlay.querySelector('#dm-btn-start').addEventListener('click', onStart);
  overlay.querySelector('#dm-btn-instructions').addEventListener('click', onInstructions);
}

export function showInstructions(overlay, onBack) {
  overlay.innerHTML = `
    <div class="dm-modal">
      <div>
        <h2>INSTRUCTIONS · 操作说明</h2>
        <div class="dm-ctrl-list">
          <div class="dm-ctrl-item"><b>← → ↑ ↓</b> 八向移动</div>
          <div class="dm-ctrl-item"><b>双击 ←← / →→</b> 疾跑冲刺（撞飞小朋友）</div>
          <div class="dm-ctrl-item"><b>A</b> 轻拳 / 擒抱殴打 / 拾取投掷</div>
          <div class="dm-ctrl-item"><b>S</b> 重拳 / 强力投掷 / 终结击</div>
          <div class="dm-ctrl-item"><b>A→A→A→A</b> 轻拳四连击</div>
          <div class="dm-ctrl-item"><b>A→S→A</b> 拔刀斩二连击</div>
          <div class="dm-ctrl-item"><b>A×4→S×3</b> 浮空七连击</div>
          <div class="dm-ctrl-item"><b>A+S 同时</b> 升龙上勾拳</div>
          <div class="dm-ctrl-item"><b>疾跑+A / 疾跑+S</b> 飞扑 / 滑行旋击</div>
          <div class="dm-ctrl-item"><b>贴近敌人 + 方向+A/S</b> 擒抱投摔（满怒扯骨）</div>
          <div class="dm-ctrl-item"><b>篮球 + ↑+A/S</b> 投篮灌篮得分</div>
          <div class="dm-ctrl-item"><b>P / Esc</b> 暂停与跳关测试</div>
        </div>
      </div>
      <div style="text-align:center;margin-top:10px;">
        <button type="button" class="dm-menu-btn secondary" id="dm-btn-back">← BACK</button>
      </div>
    </div>`;
  overlay.querySelector('#dm-btn-back').addEventListener('click', onBack);
}

export function showPause(overlay, currentCp, onResume, onRestart, onJump) {
  const btns = CHECKPOINTS.map(
    (c) => `<button type="button" data-cp="${c.id}" style="${c.id === currentCp ? 'border-color:#ffcb3a;background:#7f251b;' : ''}">CP${c.id} ${c.zh}</button>`
  ).join('');
  overlay.innerHTML = `
    <div class="dm-overlay-screen dm-pause-overlay">
      <h2>PAUSED</h2>
      <div style="display:flex;gap:10px;">
        <button type="button" class="dm-menu-btn" id="dm-btn-resume">▶ RESUME</button>
        <button type="button" class="dm-menu-btn secondary" id="dm-btn-restart">↻ RESTART</button>
      </div>
      <div class="dm-pause-zones">${btns}</div>
    </div>`;
  overlay.querySelector('#dm-btn-resume').addEventListener('click', onResume);
  overlay.querySelector('#dm-btn-restart').addEventListener('click', onRestart);
  overlay.querySelector('.dm-pause-zones').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cp]');
    if (b) onJump(parseInt(b.dataset.cp, 10));
  });
}

export function showGameOver(overlay, kills, cp, onPlayAgain) {
  overlay.innerHTML = `
    <div class="dm-overlay-screen dm-gameover-ui">
      <h2>GAME OVER</h2>
      <div class="dm-stat-pill">DEFEATED: ${kills} KIDS · ZONE CP${cp}</div>
      <button type="button" class="dm-menu-btn" id="dm-btn-again">▶ PLAY AGAIN</button>
    </div>`;
  overlay.querySelector('#dm-btn-again').addEventListener('click', onPlayAgain);
}

export function showEnding(overlay, kills, onPlayAgain) {
  overlay.innerHTML = `
    <div class="dm-overlay-screen dm-ending-ui">
      <h2>VICTORY!</h2>
      <div class="dm-stat-pill">ALMOND HANDS PARK CLEARED · ${kills} KIDS KO'd</div>
      <button type="button" class="dm-menu-btn" id="dm-btn-victory-again">▶ PLAY AGAIN</button>
    </div>`;
  overlay.querySelector('#dm-btn-victory-again').addEventListener('click', onPlayAgain);
}

// Menus for The Fight for Glorton (疯狂小人战斗.swf) — 600x400 Smash-style brawler

const STAGE_LABELS = {
  Rooftop: 'LL HEADQUARTERS',
  Mogadishu: 'MOGADISHU',
  B52: 'B-52 BOMBER',
  Space: 'SPACE',
};

export function showGlLoading(overlay, pct, msg) {
  overlay.innerHTML = `
    <div class="cf-screen cf-loading">
      <div class="gl-logo" style="font-size:26px;">THE FIGHT FOR GLORTON<small>疯狂小人战斗 · LOADING</small></div>
      <div class="cf-loading-bar"><div class="cf-loading-fill" style="width:${Math.round(pct)}%"></div></div>
      <div class="cf-loading-msg">${msg}</div>
    </div>`;
}

export function showGlMain(overlay, cbs) {
  overlay.innerHTML = `
    <div class="cf-screen gl-title">
      <div class="gl-logo">THE FIGHT FOR GLORTON<small>LOCKLEGION · 疯狂小人战斗</small></div>
      <button type="button" class="gl-btn primary" id="gl-btn-single">Single Player Mode</button>
      <button type="button" class="gl-btn" id="gl-btn-multi">Multi Player Mode</button>
      <button type="button" class="gl-btn" id="gl-btn-tut">How to Play (Tutorial)</button>
      <button type="button" class="gl-btn" id="gl-btn-ctrl">Controls</button>
      <button type="button" class="gl-btn" id="gl-btn-opt">Options</button>
    </div>`;
  overlay.querySelector('#gl-btn-single').onclick = cbs.onSingle;
  overlay.querySelector('#gl-btn-multi').onclick = cbs.onMulti;
  overlay.querySelector('#gl-btn-tut').onclick = cbs.onTutorial;
  overlay.querySelector('#gl-btn-ctrl').onclick = cbs.onControls;
  overlay.querySelector('#gl-btn-opt').onclick = cbs.onOptions;
}

export function showGlSingle(overlay, bestEndurance, cbs) {
  overlay.innerHTML = `
    <div class="cf-screen gl-title" style="justify-content:center;">
      <div class="gl-panel" style="align-items:center;">
        <h2 style="margin:0;color:#ffca4d;">SINGLE PLAYER MODE</h2>
        <button type="button" class="gl-btn primary" id="gl-quick">Quick Fight (1P vs 3 CPU)</button>
        <button type="button" class="gl-btn" id="gl-1v1">One on One (1P vs 1 CPU)</button>
        <button type="button" class="gl-btn" id="gl-endur">Endurance Test (Best: ${bestEndurance} KO)</button>
        <button type="button" class="gl-btn" id="gl-back" style="margin-top:6px;">← Back</button>
      </div>
    </div>`;
  overlay.querySelector('#gl-quick').onclick = () => cbs.onPick('quick');
  overlay.querySelector('#gl-1v1').onclick = () => cbs.onPick('oneonone');
  overlay.querySelector('#gl-endur').onclick = () => cbs.onPick('endurance');
  overlay.querySelector('#gl-back').onclick = cbs.onBack;
}

export function showGlFighterSelect(overlay, data, atlasImg, cfg, onConfirm, onBack) {
  const fHtml = data.fighters.map((f, i) => `
    <button type="button" class="gl-card ${cfg.p1Fighter === f.id ? 'selected' : ''}" data-fid="${f.id}">
      <canvas width="64" height="58" id="gl-fc-${i}"></canvas>
      <div style="font-weight:700;">${f.name}</div>
      <div style="font-size:9px;color:#aeb8ca;">W:${Math.round(f.weight * 10)} S:${Math.round(f.speed * 10)} P:${Math.round(f.power * 10)}</div>
    </button>`).join('');
  overlay.innerHTML = `
    <div class="cf-screen gl-title" style="justify-content:center;">
      <div class="gl-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3 style="margin:0;color:#ffca4d;">CHOOSE YOUR FIGHTER (${cfg.mode.toUpperCase()})</h3>
          <button type="button" class="gl-btn" style="min-width:auto;padding:3px 10px;font-size:12px;" id="gl-back">← Back</button>
        </div>
        <div class="gl-roster-grid">${fHtml}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;gap:8px;flex-wrap:wrap;">
          <label>规则:
            <select id="gl-limit-mode">
              <option value="stock" ${cfg.limitMode === 'stock' ? 'selected' : ''}>STOCK (Lives)</option>
              <option value="time" ${cfg.limitMode === 'time' ? 'selected' : ''}>TIME (Minutes)</option>
            </select>
          </label>
          <label>数值: <input type="number" id="gl-limit-val" min="1" max="15" value="${cfg.limitVal}" style="width:48px;" /></label>
          <label>AI Lv: <input type="number" id="gl-ai-lv" min="1" max="20" value="${cfg.aiLevel}" style="width:48px;" /></label>
          ${cfg.mode === 'vsmode' ? `<label><input type="checkbox" id="gl-p2-human" ${cfg.p2Human ? 'checked' : ''}/> P2 人类</label>` : ''}
        </div>
        <button type="button" class="gl-btn primary" style="width:100%;" id="gl-next">GO! 选择舞台 →</button>
      </div>
    </div>`;

  data.fighters.forEach((f, i) => {
    const cv = overlay.querySelector(`#gl-fc-${i}`);
    const fr = data.atlas.frames[f.poseKey];
    if (cv && fr && atlasImg) {
      const ctx = cv.getContext('2d');
      const sc = Math.min(58 / fr.w, 54 / fr.h);
      const dw = fr.w * sc, dh = fr.h * sc;
      ctx.drawImage(atlasImg, fr.x, fr.y, fr.w, fr.h, (64 - dw) / 2, (58 - dh) / 2, dw, dh);
    }
  });

  overlay.querySelectorAll('.gl-card').forEach((btn) => {
    btn.onclick = () => {
      cfg.p1Fighter = btn.dataset.fid;
      overlay.querySelectorAll('.gl-card').forEach((b) => b.classList.toggle('selected', b === btn));
    };
  });
  overlay.querySelector('#gl-back').onclick = onBack;
  overlay.querySelector('#gl-next').onclick = () => {
    cfg.limitMode = overlay.querySelector('#gl-limit-mode').value;
    cfg.limitVal = Math.max(1, Math.min(15, parseInt(overlay.querySelector('#gl-limit-val').value, 10) || 5));
    cfg.aiLevel = Math.max(1, Math.min(20, parseInt(overlay.querySelector('#gl-ai-lv').value, 10) || 7));
    const p2c = overlay.querySelector('#gl-p2-human');
    if (p2c) cfg.p2Human = p2c.checked;
    onConfirm();
  };
}

export function showGlStageSelect(overlay, data, thumbImgs, onPickStage, onBack) {
  const sHtml = data.stages.map((st, i) => `
    <button type="button" class="gl-stage-card" data-sid="${st.id}">
      <canvas width="180" height="105" id="gl-st-${i}"></canvas>
      <span>${STAGE_LABELS[st.id] || st.id}</span>
    </button>`).join('');
  overlay.innerHTML = `
    <div class="cf-screen gl-title" style="justify-content:center;">
      <div class="gl-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3 style="margin:0;color:#ffca4d;">CHOOSE A STAGE</h3>
          <button type="button" class="gl-btn" style="min-width:auto;padding:3px 10px;font-size:12px;" id="gl-back">← Back</button>
        </div>
        <div class="gl-stage-grid">${sHtml}</div>
      </div>
    </div>`;
  data.stages.forEach((st, i) => {
    const cv = overlay.querySelector(`#gl-st-${i}`);
    const im = thumbImgs?.[st.id];
    if (cv && im) {
      cv.getContext('2d').drawImage(im, 0, 0, 180, 105);
    }
  });
  overlay.querySelectorAll('.gl-stage-card').forEach((b) => {
    b.onclick = () => onPickStage(b.dataset.sid);
  });
  overlay.querySelector('#gl-back').onclick = onBack;
}

export function showGlControls(overlay, onBack) {
  overlay.innerHTML = `
    <div class="cf-screen gl-title" style="justify-content:center;">
      <div class="gl-panel" style="font-size:13px;">
        <h3 style="margin:0;color:#ffca4d;">CONTROLS SETUP</h3>
        <div><b>Player 1:</b> A/D 左右 · W 跳跃(二段) · S 下落 · J 拳击 · K 特技 · Shift 防护罩</div>
        <div><b>Player 2:</b> ←/→ 左右 · ↑ 跳跃 · ↓ 下落 · Num0/, 拳击 · Num1/. 特技 · Num2// 防护罩</div>
        <div style="color:#b8c2d4;">技巧：按住防护罩可格挡伤害与击飞，护罩会逐渐缩小；敌方伤害百分比 <b>%</b> 越高，击飞越远！</div>
        <button type="button" class="gl-btn" id="gl-back">← Back</button>
      </div>
    </div>`;
  overlay.querySelector('#gl-back').onclick = onBack;
}

export function showGlOptions(overlay, opts, onSave, onBack) {
  overlay.innerHTML = `
    <div class="cf-screen gl-title" style="justify-content:center;">
      <div class="gl-panel">
        <h3 style="margin:0;color:#ffca4d;">OPTIONS</h3>
        <label style="font-size:14px;">Item Frequency (道具频率 0–5):
          <input type="range" id="gl-ifreq" min="0" max="5" value="${opts.itemFreq}" />
          <b id="gl-ifreq-v">${opts.itemFreq}</b>
        </label>
        <div style="display:flex;gap:8px;">
          <button type="button" class="gl-btn primary" id="gl-save">Save</button>
          <button type="button" class="gl-btn" id="gl-back">← Back</button>
        </div>
      </div>
    </div>`;
  const r = overlay.querySelector('#gl-ifreq');
  const v = overlay.querySelector('#gl-ifreq-v');
  r.oninput = () => { v.textContent = r.value; };
  overlay.querySelector('#gl-save').onclick = () => { opts.itemFreq = parseInt(r.value, 10); onSave(); };
  overlay.querySelector('#gl-back').onclick = onBack;
}

export function showGlPause(overlay, onResume, onQuit) {
  overlay.innerHTML = `
    <div class="cf-screen" style="background:rgba(12,14,18,0.72);gap:12px;">
      <h2 style="font-size:36px;color:#ffca4d;margin:0;">PAUSED</h2>
      <button type="button" class="gl-btn primary" id="gl-resume">Resume</button>
      <button type="button" class="gl-btn" id="gl-quit">End Match → Menu</button>
    </div>`;
  overlay.querySelector('#gl-resume').onclick = onResume;
  overlay.querySelector('#gl-quit').onclick = onQuit;
}

export function showGlGameOver(overlay, summary, onReplay, onMenu) {
  overlay.innerHTML = `
    <div class="cf-screen" style="background:rgba(10,12,16,0.82);gap:10px;">
      <h2 style="font-size:38px;color:#ffca4d;margin:0;">GAME SET!</h2>
      <div style="font-size:15px;color:#f4efe6;">${summary}</div>
      <div style="display:flex;gap:10px;">
        <button type="button" class="gl-btn primary" id="gl-replay">Rematch</button>
        <button type="button" class="gl-btn" id="gl-menu">Main Menu</button>
      </div>
    </div>`;
  overlay.querySelector('#gl-replay').onclick = onReplay;
  overlay.querySelector('#gl-menu').onclick = onMenu;
}

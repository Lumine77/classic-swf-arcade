// Shared runtime utilities for Classic SWF Arcade HTML5 ports:
// Eager asset/audio preloading, WebAudio soundbank + retro synth fallback, safe rAF loop, and modal chrome.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

export function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export class SoundBank {
  constructor(base = 'assets/audio') {
    this.base = base;
    this.buf = {};
    this.muted = false;
    this.ctx = null;
    this.last = {};
  }

  async loadAll(map) {
    const entries = Object.entries(map || {});
    await Promise.all(entries.map(async ([k, f]) => {
      try {
        const res = await fetch(`${this.base}/${f}?v=1`);
        if (res.ok) this.buf[k] = await res.arrayBuffer();
      } catch {}
    }));
  }

  _ensureCtx() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  play(key, vol = 0.42, throttle = 65) {
    if (this.muted) return;
    const now = performance.now();
    if (this.last[key] && now - this.last[key] < throttle) return;
    this.last[key] = now;
    if (this.buf[key]) {
      try {
        const ctx = this._ensureCtx();
        ctx.decodeAudioData(this.buf[key].slice(0), (b) => {
          const s = ctx.createBufferSource();
          const g = ctx.createGain();
          g.gain.value = vol;
          s.buffer = b;
          s.connect(g).connect(ctx.destination);
          s.start();
        }, () => {});
        return;
      } catch {}
    }
    this.beep(key, vol * 0.45);
  }

  beep(kind = 'hit', vol = 0.16) {
    if (this.muted) return;
    try {
      const ctx = this._ensureCtx();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t = ctx.currentTime;
      const presets = {
        shoot: ['square', 520, 180, 0.08],
        hit: ['sawtooth', 240, 80, 0.09],
        boom: ['sawtooth', 140, 40, 0.22],
        jump: ['triangle', 260, 520, 0.11],
        coin: ['sine', 660, 990, 0.12],
        win: ['triangle', 440, 880, 0.24],
        lose: ['sawtooth', 260, 95, 0.28],
        click: ['sine', 520, 420, 0.05],
        super: ['sawtooth', 320, 760, 0.22],
      };
      const [type, f0, f1, dur] = presets[kind] || presets.click;
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur);
    } catch {}
  }
}

export function wireLauncherChrome({ stageId = 'ag-stage', helpModalId = 'ag-help-modal', helpBtnId = 'ag-help-btn', helpCloseId = 'ag-help-close', fsBtnId = 'ag-fs-btn' } = {}) {
  const hm = document.getElementById(helpModalId);
  const hb = document.getElementById(helpBtnId);
  const hc = document.getElementById(helpCloseId);
  const fs = document.getElementById(fsBtnId);
  if (hb && hm) hb.onclick = () => { hm.hidden = false; };
  if (hc && hm) hc.onclick = () => { hm.hidden = true; };
  if (fs) {
    fs.onclick = () => {
      const el = document.getElementById(stageId);
      if (!document.fullscreenElement) el?.requestFullscreen?.();
      else document.exitFullscreen?.();
    };
  }
}

export function startLoop(stepFn, drawFn) {
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    stepFn(dt);
    drawFn();
  }
  requestAnimationFrame(frame);
}

/**
 * Shared polyphonic Web Audio engine for original extracted SWF sound effects & music.
 */
export class SoundManager {
  constructor(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.ctx = null;
    this.buffers = new Map();
    this.rawBuffers = new Map();
    this._fetchingRaw = new Map();
    this.soundMap = {};
    this.muted = localStorage.getItem('arcade_muted') === '1';
    this.sfxVolume = Number(localStorage.getItem('arcade_sfx_vol') ?? 0.65);
    this.bgmVolume = Number(localStorage.getItem('arcade_bgm_vol') ?? 0.35);
    this.bgmSource = null;
    this.bgmGain = null;
    this.bgmKey = null;
    this._loading = new Map();
    this._lastPlayTime = new Map();
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async loadManifest(manifestUrl) {
    try {
      const res = await fetch(manifestUrl);
      if (res.ok) {
        this.soundMap = await res.json();
      }
    } catch (_) {}
  }

  async _fetchRaw(key) {
    if (this.rawBuffers.has(key)) return this.rawBuffers.get(key);
    const filename = this.soundMap[key];
    if (!filename) return null;
    if (this._fetchingRaw.has(key)) return this._fetchingRaw.get(key);
    const p = fetch(`${this.baseUrl}/${filename}`)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buf) => {
        if (buf) this.rawBuffers.set(key, buf);
        this._fetchingRaw.delete(key);
        return buf;
      })
      .catch(() => {
        this._fetchingRaw.delete(key);
        return null;
      });
    this._fetchingRaw.set(key, p);
    return p;
  }

  async preload(keys) {
    const list = keys || Object.keys(this.soundMap);
    await Promise.allSettled(list.map((k) => this._fetchRaw(k)));
  }

  async _loadBuffer(key) {
    if (this.buffers.has(key)) return this.buffers.get(key);
    const filename = this.soundMap[key];
    if (!filename) return null;
    if (this._loading.has(key)) return this._loading.get(key);
    const ctx = this.ensureContext();
    if (!ctx) return null;
    const p = (this.rawBuffers.has(key) ? Promise.resolve(this.rawBuffers.get(key)) : this._fetchRaw(key))
      .then((buf) => (buf ? ctx.decodeAudioData(buf.slice(0)) : null))
      .then((decoded) => {
        if (decoded) this.buffers.set(key, decoded);
        this._loading.delete(key);
        return decoded;
      })
      .catch(() => {
        this._loading.delete(key);
        return null;
      });
    this._loading.set(key, p);
    return p;
  }

  play(key, volume = 1.0, minIntervalMs = 35) {
    if (this.muted) return;
    const now = performance.now();
    const prev = this._lastPlayTime.get(key) || 0;
    if (now - prev < minIntervalMs) return;
    this._lastPlayTime.set(key, now);

    const ctx = this.ensureContext();
    if (!ctx) return;
    const buf = this.buffers.get(key);
    if (!buf) {
      this._loadBuffer(key).then((decoded) => {
        if (decoded && !this.muted) this._playDecoded(decoded, volume);
      });
      return;
    }
    this._playDecoded(buf, volume);
  }

  _playDecoded(buf, volume) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    try {
      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      src.buffer = buf;
      gain.gain.value = Math.max(0, Math.min(1.2, volume * this.sfxVolume));
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(0);
    } catch (_) {}
  }

  playMusic(key) {
    this.bgmKey = key;
    if (this.muted) return;
    this.stopMusic();
    const ctx = this.ensureContext();
    if (!ctx) return;
    this._loadBuffer(key).then((buf) => {
      if (!buf || this.muted || this.bgmKey !== key) return;
      if (ctx.state !== 'running') return;
      try {
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = buf;
        src.loop = true;
        gain.gain.value = this.bgmVolume;
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0);
        this.bgmSource = src;
        this.bgmGain = gain;
      } catch (_) {}
    });
  }

  stopMusic() {
    if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch (_) {}
      this.bgmSource = null;
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    localStorage.setItem('arcade_muted', this.muted ? '1' : '0');
    if (this.muted) {
      this.stopMusic();
    } else if (this.bgmKey) {
      this.playMusic(this.bgmKey);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }
}

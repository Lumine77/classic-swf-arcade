/**
 * Shared LocalStorage persistence for high scores, unlocks, coins, upgrades, and keybinds.
 */
const PREFIX = 'classic_swf_arcade_v1_';

export const Storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (_) {}
  },
  recordHighScore(gameKey, entry) {
    const list = this.get(`hs_${gameKey}`, []);
    list.push({ ...entry, ts: Date.now() });
    list.sort((a, b) => (b.score || 0) - (a.score || 0));
    const trimmed = list.slice(0, 15);
    this.set(`hs_${gameKey}`, trimmed);
    return trimmed;
  },
  getHighScores(gameKey) {
    return this.get(`hs_${gameKey}`, []);
  },
};

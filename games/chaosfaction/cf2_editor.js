// Chaos Faction 2 Custom Level Editor (4 localStorage slots, 15 backgrounds,
// draggable platforms/walls/6 spawns, center-line rule validation, instant Play/Test!)

const STORAGE_KEY = 'cf2_custom_levels_v1';

export function loadCustomSlots() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === 4) return parsed;
    }
  } catch { /* ignore */ }
  return [0, 1, 2, 3].map((i) => ({
    slot: i + 1,
    name: i === 0 ? 'My Custom Arena' : `<Empty Slot ${i + 1}>`,
    changed: false,
    bg: 1,
    plats: [{ name: 'f1', x: 220, y: 420, w: 360, h: 18 }],
    walls: [],
    spawns: [
      { name: 'pmark1', x: 280, y: 380 },
      { name: 'pmark2', x: 520, y: 380 },
      { name: 'pmark3', x: 340, y: 380 },
      { name: 'pmark4', x: 460, y: 380 },
      { name: 'pmark5', x: 400, y: 380 },
      { name: 'pmark6', x: 310, y: 380 },
    ],
  }));
}

export function saveCustomSlots(slots) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(slots));
}

export function openCf2Editor({ canvas, overlay, data, arenaImgs, slots, onTestLevel, onExit, toast }) {
  let activeSlot = 0;
  let tool = 'plat'; // plat | wall | delete
  let cur = JSON.parse(JSON.stringify(slots[activeSlot]));
  let centerOk = true;
  let dragObj = null;

  const ctx = canvas.getContext('2d');
  let running = true;

  function checkCenter() {
    centerOk = cur.plats.some((p) => p.x <= 400 && p.x + p.w >= 400);
    return centerOk;
  }

  function renderUI() {
    const bgOpts = data.arenas.map((a) => `<option value="${a.id}" ${cur.bg === a.id ? 'selected' : ''}>${a.id}. ${a.name}</option>`).join('');
    overlay.innerHTML = `
      <div class="cf2-editor-bar">
        <select id="le-slot">
          ${slots.map((s, i) => `<option value="${i}" ${i === activeSlot ? 'selected' : ''}>Slot ${i + 1}: ${s.name}</option>`).join('')}
        </select>
        <input id="le-name" value="${cur.name}" style="width:110px;" />
        <select id="le-bg">${bgOpts}</select>
        <button type="button" id="le-tool-plat" class="${tool === 'plat' ? 'active' : ''}">+ 平台</button>
        <button type="button" id="le-tool-wall" class="${tool === 'wall' ? 'active' : ''}">+ 墙体</button>
        <button type="button" id="le-tool-del" class="${tool === 'delete' ? 'active' : ''}">× 删除</button>
        <button type="button" id="le-save" style="background:#2f7d44;">💾 SAVE</button>
        <button type="button" id="le-test" style="background:#d94c24;border-color:#ffcb3b;">▶ TEST</button>
        <button type="button" id="le-exit">← EXIT</button>
      </div>`;
    overlay.querySelector('#le-slot').onchange = (e) => {
      activeSlot = +e.target.value;
      cur = JSON.parse(JSON.stringify(slots[activeSlot]));
      renderUI();
    };
    overlay.querySelector('#le-name').oninput = (e) => { cur.name = e.target.value; };
    overlay.querySelector('#le-bg').onchange = (e) => { cur.bg = +e.target.value; };
    overlay.querySelector('#le-tool-plat').onclick = () => { tool = 'plat'; renderUI(); };
    overlay.querySelector('#le-tool-wall').onclick = () => { tool = 'wall'; renderUI(); };
    overlay.querySelector('#le-tool-del').onclick = () => { tool = 'delete'; renderUI(); };
    overlay.querySelector('#le-save').onclick = () => {
      if (!checkCenter()) { toast('需有一块平台穿过画面正中红线！'); return; }
      cur.changed = true;
      slots[activeSlot] = JSON.parse(JSON.stringify(cur));
      saveCustomSlots(slots);
      toast(`已保存到 Slot ${activeSlot + 1}`);
      renderUI();
    };
    overlay.querySelector('#le-test').onclick = () => {
      if (!checkCenter()) { toast('请先放置穿过中轴红线的平台！'); return; }
      cur.changed = true;
      slots[activeSlot] = JSON.parse(JSON.stringify(cur));
      saveCustomSlots(slots);
      cleanup();
      onTestLevel(cur);
    };
    overlay.querySelector('#le-exit').onclick = () => { cleanup(); onExit(); };
  }

  function toCanvasCoords(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * (800 / r.width), y: (ev.clientY - r.top) * (600 / r.height) };
  }

  function onDown(ev) {
    const pt = toCanvasCoords(ev);
    if (pt.y < 42) return;
    if (tool === 'delete') {
      const pi = cur.plats.findIndex((p) => pt.x >= p.x && pt.x <= p.x + p.w && pt.y >= p.y - 6 && pt.y <= p.y + p.h + 6);
      if (pi >= 0) { cur.plats.splice(pi, 1); return; }
      const wi = cur.walls.findIndex((w) => pt.x >= w.x - 6 && pt.x <= w.x + w.w + 6 && pt.y >= w.y && pt.y <= w.y + w.h);
      if (wi >= 0) cur.walls.splice(wi, 1);
      return;
    }
    const existing = cur.plats.find((p) => pt.x >= p.x && pt.x <= p.x + p.w && pt.y >= p.y - 6 && pt.y <= p.y + p.h + 6);
    if (existing) { dragObj = { obj: existing, ox: pt.x - existing.x, oy: pt.y - existing.y }; return; }
    if (tool === 'plat') {
      cur.plats.push({ name: `f${cur.plats.length + 1}`, x: Math.round(pt.x - 80), y: Math.round(pt.y - 9), w: 160, h: 18 });
    } else if (tool === 'wall') {
      cur.walls.push({ name: `w${cur.walls.length + 1}`, x: Math.round(pt.x - 14), y: Math.round(pt.y - 45), w: 28, h: 90 });
    }
  }
  function onMove(ev) {
    if (!dragObj) return;
    const pt = toCanvasCoords(ev);
    dragObj.obj.x = Math.round(pt.x - dragObj.ox);
    dragObj.obj.y = Math.round(pt.y - dragObj.oy);
  }
  function onUp() { dragObj = null; }

  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);

  function draw() {
    if (!running) return;
    ctx.clearRect(0, 0, 800, 600);
    const bg = arenaImgs[cur.bg];
    if (bg) ctx.drawImage(bg, 0, 0, 800, 600);
    else { ctx.fillStyle = '#1f2530'; ctx.fillRect(0, 0, 800, 600); }

    // Center red line validator
    const ok = checkCenter();
    ctx.save();
    ctx.strokeStyle = ok ? 'rgba(92,214,117,0.45)' : 'rgba(255,60,60,0.85)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(400, 42); ctx.lineTo(400, 600); ctx.stroke();
    ctx.restore();

    for (const p of cur.plats) {
      ctx.fillStyle = '#5c667a'; ctx.strokeStyle = '#ffcb3b'; ctx.lineWidth = 2;
      ctx.fillRect(p.x, p.y, p.w, p.h); ctx.strokeRect(p.x, p.y, p.w, p.h);
    }
    for (const w of cur.walls) {
      ctx.fillStyle = '#3d4452'; ctx.strokeStyle = '#f59c38'; ctx.lineWidth = 2;
      ctx.fillRect(w.x, w.y, w.w, w.h); ctx.strokeRect(w.x, w.y, w.w, w.h);
    }
    cur.spawns.forEach((s, i) => {
      ctx.fillStyle = i === 0 ? '#5cd675' : '#e74c3c';
      ctx.beginPath(); ctx.arc(s.x, s.y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
      ctx.fillText(`P${i + 1}`, s.x, s.y + 3);
    });
    requestAnimationFrame(draw);
  }

  function cleanup() {
    running = false;
    canvas.removeEventListener('mousedown', onDown);
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  }

  renderUI();
  requestAnimationFrame(draw);
  return cleanup;
}

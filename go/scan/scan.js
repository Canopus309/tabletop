/* 사진 문제: 사진 고르기 → 판 확인·고치기 → 풀기
 * - 판 읽기: recog.js, 문제 만들기: setup.js, 정확한 판정: worker.js(사활 계산기), 큰 문제: KataGo(katago.js)
 * - 정확한 계산으로 정해진 시간 안에 못 풀면 AI 가 판정한다 (화면에 'AI 판단'으로 표시)
 */
'use strict';
const N = 19, COLS = 'ABCDEFGHJKLMNOPQRST', STORE = 'go-scan';
const settings = load('baduk-settings', { sound: true, model: 'b10' });
function soundEnabled() { return settings.sound !== false; }
const colName = c => c === BLACK ? '흑' : '백';
const dot = c => `<span class="dot ${c === BLACK ? 'b' : 'w'}"></span>`;
const spin = '<span class="spin"><i></i><i></i><i></i></span>';
let saved = load(STORE, { list: [] });
const saveStore = () => store(STORE, saved);

// ================= 문제 (보이는 창 기준) =================
// P = { id, cols, rows, grid(Uint8Array), edges{t,b,l,r}, toPlay, target[i,j]|null, region(Set 창 칸 번호)|null, unsure(Set), photo, t, done }
let P = null;
function winOf(p) {
  const e = { ...p.edges };
  if (e.l && e.r && p.cols < N) e.r = false;
  if (e.t && e.b && p.rows < N) e.b = false;
  const x0 = e.l ? 0 : e.r ? N - p.cols : Math.max(0, (N - p.cols) >> 1), y0 = e.t ? 0 : e.b ? N - p.rows : Math.max(0, (N - p.rows) >> 1);
  return { x0, y0, x1: x0 + p.cols - 1, y1: y0 + p.rows - 1 };
}
function stOf(p) {
  const w = winOf(p), st = new Uint8Array(N * N);
  for (let j = 0; j < p.rows; j++) for (let i = 0; i < p.cols; i++) st[(w.y0 + j) * N + w.x0 + i] = p.grid[j * p.cols + i];
  return st;
}
const wIdx = (p, k) => { const w = winOf(p), x = k % N - w.x0, y = (k / N | 0) - w.y0; return x >= 0 && y >= 0 && x < p.cols && y < p.rows ? y * p.cols + x : -1; };
const bK = (p, i) => { const w = winOf(p); return (w.y0 + (i / p.cols | 0)) * N + w.x0 + i % p.cols; };
// 노릴 돌 (없거나 빈칸이면 추측)
function targetOf(p) {
  const w = winOf(p), st = stOf(p);
  if (p.target) { const [i, j] = p.target; if (i < p.cols && j < p.rows && p.grid[j * p.cols + i]) return [w.x0 + i, w.y0 + j]; }
  return ScanSetup.guess(st, w);
}
function regionOf(p, target) {
  const st = stOf(p), w = winOf(p);
  if (p.region) { const s = new Set(); for (const i of p.region) if (!p.grid[i]) s.add(bK(p, i)); return s; }
  if (!target) return new Set();
  return ScanSetup.autoRegion(st, w, st[target[1] * N + target[0]]);
}
function defOf(p) {
  const target = targetOf(p);
  return { st: Array.from(stOf(p)), win: winOf(p), target, toPlay: p.toPlay, region: p.region ? [...regionOf(p, target)] : null };
}
function goalText(p, D, U) { return D === U ? `${colName(D)}을 살리세요` : `${colName(D)}을 잡으세요`; }

// ================= 판 그리기 (보이는 창만) =================
const cv = $('#cv'), ctx = cv.getContext('2d'), bw = $('#bw');
let V = { x0: 0, y0: 0, x1: 8, y1: 8 }, G = { cell: 0 };
// D: 그릴 판과 표시들
let D = { b: null };
function setD(b, o = {}) { D = Object.assign({ b, nums: new Map(), hints: [], targets: [], bad: -1, last: -1, ghost: new Set(), dim: new Set(), reg: null, unsure: [] }, o); }
function setView(w) {
  V = { ...w };
  const k = 0.62, c = 0.5, lb = 0.62;
  V.colSide = V.y0 !== 0 && V.y1 === N - 1 ? 'b' : 't'; V.rowSide = V.x0 !== 0 && V.x1 === N - 1 ? 'r' : 'l';
  const ml = (V.x0 === 0 ? k : c) + (V.rowSide === 'l' ? lb : 0), mr = (V.x1 === N - 1 ? k : c) + (V.rowSide === 'r' ? lb : 0),
    mt = (V.y0 === 0 ? k : c) + (V.colSide === 't' ? lb : 0), mb = (V.y1 === N - 1 ? k : c) + (V.colSide === 'b' ? lb : 0);
  V.m = { ml, mr, mt, mb, lb };
  bw.style.aspectRatio = `${V.x1 - V.x0 + ml + mr} / ${V.y1 - V.y0 + mt + mb}`;
  resize();
}
function resize() {
  const w = bw.clientWidth; if (!w || !V.m) return;
  const ar = (V.x1 - V.x0 + V.m.ml + V.m.mr) / (V.y1 - V.y0 + V.m.mt + V.m.mb);
  const maxH = Math.max(260, window.innerHeight - (window.innerWidth <= 860 ? 330 : 110));
  bw.style.maxWidth = Math.round(maxH * ar) + 'px';
  const ww = bw.clientWidth, hh = ww / ar, dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(ww * dpr); cv.height = Math.round(hh * dpr);
  const cell = ww / (V.x1 - V.x0 + V.m.ml + V.m.mr);
  G = { cell, ox: V.m.ml * cell, oy: V.m.mt * cell, w: ww, h: hh, dpr }; draw();
}
new ResizeObserver(resize).observe(bw);
const PX = x => G.ox + (x - V.x0) * G.cell, PY = y => G.oy + (y - V.y0) * G.cell;
function draw() {
  const b = D.b; if (!b || !G.cell) return;
  const { cell, w, h, dpr } = G, r = cell * 0.48;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  const L = V.m.lb * cell, lx0 = V.x0 === 0 ? PX(0) : V.rowSide === 'l' ? L : 0, lx1 = V.x1 === N - 1 ? PX(N - 1) : V.rowSide === 'r' ? w - L : w,
    ly0 = V.y0 === 0 ? PY(0) : V.colSide === 't' ? L : 0, ly1 = V.y1 === N - 1 ? PY(N - 1) : V.colSide === 'b' ? h - L : h;
  // 문제 영역 밖 빈칸은 옅게 가린다
  if (D.dim.size) {
    ctx.fillStyle = 'rgba(70,55,30,.16)';
    for (const p of D.dim) { const [x, y] = b.xy(p); if (b.c[p] === EMPTY && x >= V.x0 && x <= V.x1 && y >= V.y0 && y <= V.y1) ctx.fillRect(PX(x) - cell / 2, PY(y) - cell / 2, cell, cell); }
  }
  ctx.strokeStyle = 'rgba(40,28,10,.82)'; ctx.lineWidth = Math.max(1, cell * 0.03);
  ctx.beginPath();
  for (let y = V.y0; y <= V.y1; y++) { const v = Math.round(PY(y) * dpr) / dpr + 0.5 / dpr; ctx.moveTo(lx0, v); ctx.lineTo(lx1, v); }
  for (let x = V.x0; x <= V.x1; x++) { const v = Math.round(PX(x) * dpr) / dpr + 0.5 / dpr; ctx.moveTo(v, ly0); ctx.lineTo(v, ly1); }
  ctx.stroke();
  ctx.lineWidth = Math.max(1.5, cell * 0.055); ctx.beginPath();
  if (V.y0 === 0) { ctx.moveTo(lx0, PY(0)); ctx.lineTo(lx1, PY(0)); }
  if (V.y1 === N - 1) { ctx.moveTo(lx0, PY(N - 1)); ctx.lineTo(lx1, PY(N - 1)); }
  if (V.x0 === 0) { ctx.moveTo(PX(0), ly0); ctx.lineTo(PX(0), ly1); }
  if (V.x1 === N - 1) { ctx.moveTo(PX(N - 1), ly0); ctx.lineTo(PX(N - 1), ly1); }
  ctx.stroke();
  ctx.fillStyle = 'rgba(40,28,10,.72)'; ctx.font = `600 ${cell * 0.3}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const cy = V.colSide === 't' ? L / 2 : h - L / 2, rx = V.rowSide === 'l' ? L / 2 : w - L / 2;
  for (let x = V.x0; x <= V.x1; x++) ctx.fillText(COLS[x], PX(x), cy);
  for (let y = V.y0; y <= V.y1; y++) ctx.fillText(String(N - y), rx, PY(y));
  ctx.fillStyle = 'rgba(40,28,10,.9)';
  for (const a of [3, 9, 15]) for (const c of [3, 9, 15]) if (a >= V.x0 && a <= V.x1 && c >= V.y0 && c <= V.y1) { ctx.beginPath(); ctx.arc(PX(a), PY(c), Math.max(2, cell * 0.1), 0, 7); ctx.fill(); }
  // 문제 영역 고르기: 영역 빈칸에 초록 점
  if (D.reg) { ctx.fillStyle = 'rgba(47,140,110,.75)'; for (const p of D.reg) { const [x, y] = b.xy(p); if (b.c[p] === EMPTY) { ctx.beginPath(); ctx.arc(PX(x), PY(y), cell * 0.12, 0, 7); ctx.fill(); } } }
  for (let y = V.y0; y <= V.y1; y++) for (let x = V.x0; x <= V.x1; x++) {
    const p = b.pt(x, y), v = b.c[p]; if (v !== BLACK && v !== WHITE) continue;
    drawStone(PX(x), PY(y), r, v, D.ghost.has(p) ? 0.32 : 1);
    if (D.nums.has(p)) {
      ctx.fillStyle = v === BLACK ? '#f2f2f2' : '#1a1a1a'; const t = String(D.nums.get(p));
      ctx.font = `600 ${cell * (t.length > 1 ? 0.4 : 0.46)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t, PX(x), PY(y) + cell * 0.02);
    } else if (D.targets.includes(p)) {
      ctx.fillStyle = '#e0463f'; const q = cell * 0.17; ctx.beginPath(); ctx.moveTo(PX(x), PY(y) - q); ctx.lineTo(PX(x) + q * 0.95, PY(y) + q * 0.65); ctx.lineTo(PX(x) - q * 0.95, PY(y) + q * 0.65); ctx.closePath(); ctx.fill();
    }
  }
  for (const p of D.unsure) { const [x, y] = b.xy(p); ctx.strokeStyle = 'rgba(230,140,20,.95)'; ctx.lineWidth = Math.max(2, cell * 0.07); ctx.setLineDash([cell * 0.12, cell * 0.08]); ctx.beginPath(); ctx.arc(PX(x), PY(y), r * 1.02, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (D.last >= 0 && (b.c[D.last] === BLACK || b.c[D.last] === WHITE) && !D.nums.has(D.last)) {
    const [x, y] = b.xy(D.last); ctx.strokeStyle = b.c[D.last] === BLACK ? '#fff' : '#222'; ctx.lineWidth = Math.max(1.5, cell * 0.06);
    ctx.beginPath(); ctx.arc(PX(x), PY(y), r * 0.42, 0, 7); ctx.stroke();
  }
  if (D.bad >= 0 && b.c[D.bad] !== EMPTY) { const [x, y] = b.xy(D.bad); ctx.strokeStyle = '#e0463f'; ctx.lineWidth = Math.max(2, cell * 0.08); ctx.beginPath(); ctx.arc(PX(x), PY(y), r * 1.02, 0, 7); ctx.stroke(); }
  for (const p of D.hints) { const [x, y] = b.xy(p); ctx.fillStyle = 'rgba(47,140,110,.85)'; ctx.beginPath(); ctx.arc(PX(x), PY(y), r * 0.55, 0, 7); ctx.fill(); }
}
function drawStone(x, y, r, col, alpha) {
  ctx.save(); ctx.globalAlpha = alpha;
  if (alpha === 1) { ctx.beginPath(); ctx.arc(x + r * 0.07, y + r * 0.12, r, 0, 7); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fill(); }
  const g = ctx.createRadialGradient(x - r * .35, y - r * .4, r * .08, x, y, r);
  if (col === BLACK) { g.addColorStop(0, '#5d5d5d'); g.addColorStop(.55, '#202020'); g.addColorStop(1, '#060606'); }
  else { g.addColorStop(0, '#ffffff'); g.addColorStop(.65, '#eeeeec'); g.addColorStop(1, '#c4c4c0'); }
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = g; ctx.fill();
  ctx.restore();
}
function pointAt(e) {
  const rc = cv.getBoundingClientRect(), fx = (e.clientX - rc.left - G.ox) / G.cell + V.x0, fy = (e.clientY - rc.top - G.oy) / G.cell + V.y0;
  const x = Math.round(fx), y = Math.round(fy);
  if (x < V.x0 || x > V.x1 || y < V.y0 || y > V.y1) return -1;
  if ((fx - x) ** 2 + (fy - y) ** 2 > 0.3) return -1;
  return D.b.pt(x, y);
}
let onBoard = null;
cv.addEventListener('click', e => { const p = pointAt(e); if (p >= 0 && onBoard) onBoard(p); });
// 작은 그림 (저장한 문제 목록)
function thumb(p) {
  const c = document.createElement('canvas'), S = 128; c.width = c.height = S;
  const g = c.getContext('2d'), n = Math.max(p.cols, p.rows), cell = S / (n + 0.6), ox = (S - (p.cols - 1) * cell) / 2, oy = (S - (p.rows - 1) * cell) / 2;
  g.fillStyle = '#e2b56a'; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(40,28,10,.6)'; g.lineWidth = 1; g.beginPath();
  for (let j = 0; j < p.rows; j++) { g.moveTo(ox, oy + j * cell); g.lineTo(ox + (p.cols - 1) * cell, oy + j * cell); }
  for (let i = 0; i < p.cols; i++) { g.moveTo(ox + i * cell, oy); g.lineTo(ox + i * cell, oy + (p.rows - 1) * cell); }
  g.stroke();
  for (let j = 0; j < p.rows; j++) for (let i = 0; i < p.cols; i++) {
    const v = p.grid[j * p.cols + i]; if (!v) continue;
    g.beginPath(); g.arc(ox + i * cell, oy + j * cell, cell * 0.47, 0, 7); g.fillStyle = v === 1 ? '#151515' : '#fafafa'; g.fill();
    if (v === 2) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.stroke(); }
  }
  return c;
}

// ================= 화면 전환 =================
function show(view) {
  $('#homeView').classList.toggle('hidden', view !== 'home');
  $('#stageView').classList.toggle('hidden', view === 'home');
  $('#editPanel').classList.toggle('hidden', view !== 'edit');
  $('#solvePanel').classList.toggle('hidden', view !== 'solve');
  $('#back').href = view === 'home' ? '../learn/' : '#';
  $('#hTitle').textContent = view === 'edit' ? '판 확인' : view === 'solve' ? '사진 문제 풀기' : '사진 문제';
  if (view !== 'solve') stopSolve();
  window.scrollTo(0, 0);
}
function route() {
  const h = location.hash.slice(1);
  if (!P || (h !== 'edit' && h !== 'solve')) { show('home'); renderSaved(); return; }
  if (h === 'edit') openEdit(); else startSolve();
}
window.addEventListener('hashchange', route);
const go = h => { if (location.hash.slice(1) === h) route(); else location.hash = h; };

// ================= 목록 =================
function renderSaved() {
  const box = $('#saved'); box.innerHTML = '';
  if (!saved.list.length) { box.innerHTML = '<p class="empty">아직 없어요. 사진을 골라 풀어 보면 여기에 모입니다.</p>'; return; }
  saved.list.forEach((s, idx) => {
    const p = unpack(s), row = document.createElement('div');
    row.className = 'srow' + (s.done ? ' done' : '');
    row.appendChild(thumb(p));
    const tg = targetOf(p), st = stOf(p), Dc = tg ? st[tg[1] * N + tg[0]] : 0;
    const d = new Date(s.t), when = `${d.getMonth() + 1}월 ${d.getDate()}일`;
    row.insertAdjacentHTML('beforeend', `<span class="t"><b>${colName(p.toPlay)} 차례 · ${Dc ? goalText(p, Dc, p.toPlay) : '문제'}</b><small>${when} · 돌 ${p.grid.filter(v => v).length}개</small></span><button class="del" aria-label="지우기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg></button>`);
    row.onclick = e => {
      if (e.target.closest('.del')) { ask('문제 지우기', '저장한 이 문제를 목록에서 지울까요?', '지우기').then(ok => { if (ok) { saved.list.splice(idx, 1); saveStore(); renderSaved(); } }); return; }
      P = p; go('edit');
    };
    box.appendChild(row);
  });
}
const pack = p => ({ id: p.id, t: p.t, cols: p.cols, rows: p.rows, grid: Array.from(p.grid).join(''), edges: p.edges, toPlay: p.toPlay, target: p.target, region: p.region ? [...p.region] : null, photo: p.photo || null, done: p.done || 0 });
const unpack = s => ({ ...s, grid: Uint8Array.from(s.grid, ch => +ch), region: s.region ? new Set(s.region) : null, unsure: new Set() });
function persist() {
  P.t = P.t || Date.now();
  const i = saved.list.findIndex(s => s.id === P.id), rec = pack(P);
  if (i >= 0) saved.list[i] = rec; else saved.list.unshift(rec);
  saved.list = saved.list.slice(0, 60);
  try { localStorage.setItem(STORE, JSON.stringify(saved)); }
  catch (e) { rec.photo = null; saved.list = saved.list.map(s => ({ ...s, photo: null })); saveStore(); } // 저장 공간이 모자라면 사진은 뺀다
}

// ================= 사진 읽기 =================
$('#file').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (!f) return;
  toast('사진을 읽는 중…');
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, w, h);
    const r = ScanRecog.recognize(g.getImageData(0, 0, w, h));
    // 목록에 보일 작은 사진
    const k2 = Math.min(1, 480 / Math.max(w, h)), t = document.createElement('canvas'); t.width = Math.round(w * k2); t.height = Math.round(h * k2);
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    const photo = t.toDataURL('image/jpeg', 0.7);
    if (!r.ok) { toast('바둑판을 찾지 못했어요. 빈 판에 직접 놓아 주세요.'); P = blank(); P.photo = photo; go('edit'); return; }
    let { cols, rows, st } = r;
    // 19줄보다 많으면 판 끝 쪽을 남긴다
    if (cols > N || rows > N) {
      const c0 = cols > N ? (r.edges.r && !r.edges.l ? cols - N : 0) : 0, r0 = rows > N ? (r.edges.b && !r.edges.t ? rows - N : 0) : 0, nc = Math.min(N, cols), nr = Math.min(N, rows), g2 = new Uint8Array(nc * nr);
      for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) g2[j * nc + i] = st[(j + r0) * cols + i + c0];
      st = g2; cols = nc; rows = nr;
    }
    P = { id: 's' + Date.now().toString(36), cols, rows, grid: st, edges: r.edges, toPlay: BLACK, target: null, region: null, unsure: new Set(r.unsure), photo, t: Date.now(), done: 0 };
    if (!r.edges.t && !r.edges.b && !r.edges.l && !r.edges.r) toast('판 끝을 찾지 못했어요. 아래에서 판 끝을 골라 주세요.');
    go('edit');
  } catch (err) { console.error(err); toast('사진을 읽지 못했어요: ' + err.message); }
});
function blank() { return { id: 's' + Date.now().toString(36), cols: 10, rows: 8, grid: new Uint8Array(80), edges: { t: true, r: true, b: false, l: false }, toPlay: BLACK, target: null, region: null, unsure: new Set(), photo: null, t: Date.now(), done: 0 }; }
$('#bBlank').onclick = () => { P = blank(); go('edit'); };

// ================= 판 확인·고치기 =================
let tool = 'stone';
const HELP = {
  stone: '돌을 누르면 빈칸 → 흑 → 백 순서로 바뀝니다. 주황 테두리는 읽기가 애매했던 곳이에요.',
  target: '살리거나 잡을 돌(▲)을 누르세요. 처음에는 판 끝에 붙은 쪽을 짐작해 골라 둡니다.',
  region: '초록 점이 수를 둘 수 있는 문제 영역이에요. 빈칸을 눌러 넣거나 뺄 수 있어요. 영역 밖은 공격하는 쪽이 막고 있다고 봅니다.',
};
function openEdit() {
  show('edit');
  if (P.photo) $('#photo').src = P.photo;
  $('#photoCard').classList.toggle('hidden', !P.photo);
  setView(winOf(P)); renderEdit();
}
function renderEdit() {
  const w = winOf(P), st = stOf(P), b = new Board(N);
  for (let k = 0; k < N * N; k++) if (st[k]) b.place(b.pt(k % N, k / N | 0), st[k]);
  const tg = targetOf(P);
  const targets = tg ? ScanSetup.groupAt(st, tg[0], tg[1]).map(([x, y]) => b.pt(x, y)) : [];
  const unsure = [...P.unsure].map(i => { const k = bK(P, i); return b.pt(k % N, k / N | 0); });
  let reg = null, dim = new Set();
  if (tool === 'region' && tg) {
    const R = regionOf(P, tg); reg = [...R].map(k => b.pt(k % N, k / N | 0));
    for (let y = w.y0; y <= w.y1; y++) for (let x = w.x0; x <= w.x1; x++) if (!st[y * N + x] && !R.has(y * N + x)) dim.add(b.pt(x, y));
  }
  setD(b, { targets, unsure: tool === 'stone' ? unsure : [], reg, dim });
  if (V.x0 !== w.x0 || V.y0 !== w.y0 || V.x1 !== w.x1 || V.y1 !== w.y1) setView(w); else draw();
  $('#tools').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.tool === tool));
  $('#toolHelp').textContent = HELP[tool];
  $('#turnSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.c === P.toPlay));
  $('#edges').querySelectorAll('button').forEach(x => x.classList.toggle('on', !!P.edges[x.dataset.e]));
  const Dc = tg ? st[tg[1] * N + tg[0]] : 0;
  $('#goal').innerHTML = Dc ? `${dot(P.toPlay)} ${colName(P.toPlay)} 차례 · ${goalText(P, Dc, P.toPlay)}` : '<span style="color:var(--muted);font-weight:600">돌을 놓아 문제를 만드세요</span>';
  onBoard = editTap;
}
function editTap(p) {
  const b = D.b, [x, y] = b.xy(p), w = winOf(P), i = (y - w.y0) * P.cols + (x - w.x0);
  if (tool === 'stone') {
    P.grid[i] = (P.grid[i] + 1) % 3; P.unsure.delete(i);
    if (P.target && P.target[0] + P.target[1] * P.cols === i) P.target = null;
    sound('stone');
  } else if (tool === 'target') {
    if (!P.grid[i]) { toast('돌을 눌러 주세요'); return; }
    P.target = [x - w.x0, y - w.y0];
  } else if (tool === 'region') {
    if (P.grid[i]) { toast('빈칸을 눌러 주세요'); return; }
    if (!P.region) { const tg = targetOf(P); P.region = new Set([...regionOf(P, tg)].map(k => wIdx(P, k)).filter(v => v >= 0)); }
    if (P.region.has(i)) P.region.delete(i); else P.region.add(i);
  }
  renderEdit();
}
$('#tools').onclick = e => { const t = e.target.closest('button'); if (!t) return; tool = t.dataset.tool; renderEdit(); };
$('#turnSeg').onclick = e => { const t = e.target.closest('button'); if (!t) return; P.toPlay = +t.dataset.c; renderEdit(); };
$('#edges').onclick = e => {
  const t = e.target.closest('button'); if (!t) return;
  const k = t.dataset.e, opp = { t: 'b', b: 't', l: 'r', r: 'l' }[k];
  P.edges = { ...P.edges, [k]: !P.edges[k] };
  // 반대쪽과 둘 다 판 끝이려면 19줄이어야 한다
  if (P.edges[k] && P.edges[opp] && ((k === 't' || k === 'b') ? P.rows : P.cols) < N) P.edges[opp] = false;
  renderEdit();
};
$('#bSolve').onclick = () => {
  const tg = targetOf(P);
  if (!tg) { toast('돌을 놓아 문제를 만드세요'); return; }
  persist(); go('solve');
};
$('#bEditHome').onclick = () => go('');

// ================= 풀기 =================
// S: 푸는 상태. mode = 'exact'(사활 계산기) | 'ai'(KataGo) | 'free'(판정 없음)
let S = null, worker = null, wid = 0;
const pending = new Map();
function W(cmd, extra = {}) {
  if (!worker) {
    worker = new Worker('worker.js');
    worker.onmessage = e => { const f = pending.get(e.data.id); if (f) { pending.delete(e.data.id); f(e.data); } };
    worker.onerror = e => { console.error(e); pending.forEach(f => f({ error: '계산 오류' })); pending.clear(); };
  }
  const id = ++wid;
  return new Promise(res => { pending.set(id, res); worker.postMessage({ id, cmd, def: S.def, moves: S.moves.slice(), koFree: S.kf, limit: 150000, ...extra }); });
}
function stopSolve() {
  if (worker) { worker.terminate(); worker = null; }
  pending.forEach(f => f({ cancelled: true })); pending.clear();
  if (S) S.gen++;
  if (typeof Kata !== 'undefined' && Kata.stopPonder) Kata.stopPonder();
}
const alive = g => S && S.gen === g;
function msg(t, cls) { const m = $('#sMsg'); m.innerHTML = t; m.className = 'msg' + (cls ? ' ' + cls : ''); }
function tags() {
  const t = [];
  if (S.mode === 'exact') t.push('<span class="exact">정확한 계산</span>');
  if (S.mode === 'ai') t.push('<span class="ai">AI 판단 · 틀릴 수 있어요</span>');
  if (S.kind === 'ko') t.push('<span>패가 정답</span>');
  $('#sTags').innerHTML = t.join('');
}
function startSolve() {
  stopSolve();
  show('solve');
  const def = defOf(P);
  let r;
  try { r = ScanSetup.build({ ...def, region: def.region ? new Set(def.region) : null }); }
  catch (e) { toast(e.message); go('edit'); return; }
  const pr = r.pr, U = P.toPlay, Dc = 3 - pr.attacker;
  S = { gen: (S ? S.gen : 0) + 1, def, r, pr, U, comp: 3 - U, kf: 0, mode: 'exact', kind: '', moves: [], win: new Set(), phase: 'wait', failed: false, helped: false, ana: null, kb: null, no: 0 };
  // 보이는 창 안의 가정한 벽 돌은 흐리게, 영역 밖 빈칸은 옅게 가린다
  const w = def.win, ghost = new Set(r.frame.map(k => pr.board.pt(k % N, k / N | 0))), dim = new Set();
  for (let y = w.y0; y <= w.y1; y++) for (let x = w.x0; x <= w.x1; x++) { const k = y * N + x; if (!def.st[k] && !r.region.has(k)) dim.add(pr.board.pt(x, y)); }
  S.ghost = ghost; S.dim = dim;
  S.targets = ScanSetup.groupAt(def.st, def.target[0], def.target[1]).map(([x, y]) => pr.board.pt(x, y));
  setView(w);
  resetBoard();
  $('#sTitle').textContent = '사진 문제';
  $('#sPrompt').innerHTML = `${dot(U)} ${colName(U)} 차례 · ${goalText(P, Dc, U)}`;
  $('#sTags').innerHTML = '';
  judgeStart();
}
function resetBoard() {
  S.moves = []; S.no = 0;
  setD(S.pr.board.clone(), { ghost: S.ghost, dim: S.dim, targets: S.targets });
  if (S.kb) S.kb.cur = S.kb.board.clone();
  onBoard = tap; draw();
}
async function judgeStart() {
  const g = S.gen;
  S.phase = 'wait'; msg('정답을 계산하는 중' + spin);
  // 다시 풀 때는 처음 계산을 그대로 쓴다
  const res = S.startRes || await W('start', { limit: 300000, limit2: 200000 });
  if (!alive(g) || res.cancelled) return;
  if (!res.error) S.startRes = res;
  if (res.error) { msg('계산 중 오류가 났어요: ' + res.error, 'bad'); return; }
  if (res.kind === 'strict' || res.kind === 'ko' || res.kind === 'normal') {
    S.mode = 'exact'; S.kind = res.kind; S.kf = res.koFree; S.win = new Set(res.moves); S.first = res.moves.slice();
    tags(); S.phase = 'play'; kataWarm();
    msg(res.kind === 'ko' ? '패 없이는 안 되고, <b>패를 내는 것</b>이 최선인 문제예요. 정답이라고 생각하는 곳에 두세요.' : res.kind === 'normal' ? '정답이라고 생각하는 곳에 두세요. (패는 양쪽 모두 팻감이 없다고 보고 판정해요)' : '정답이라고 생각하는 곳에 두세요.');
  } else if (res.kind === 'none') {
    S.mode = 'free'; S.kind = 'none'; tags(); S.phase = 'cont';
    const Dc = 3 - S.pr.attacker;
    msg(`이 조건으로는 ${colName(S.U)}이 어떻게 두어도 ${colName(Dc)}을 ${Dc === S.U ? '살릴' : '잡을'} 수 없어요. 차례나 노릴 돌(▲)이 맞는지 <b>판 고치기</b>에서 확인해 보세요. 그대로 두어 볼 수도 있어요.`, 'bad');
  } else await startAI();
}

// ---------- 정확한 계산 모드 ----------
function legalHere(p) {
  const b = D.b;
  if (b.c[p] !== EMPTY) { toast('이미 돌이 있습니다'); return false; }
  const ko = b.ko; if (b.turn === S.kf) b.ko = 0;
  const ok = b.isLegal(p, b.turn); b.ko = ko;
  if (!ok) { toast('둘 수 없는 자리입니다'); return false; }
  if (S.mode !== 'ai' && !S.pr.region.includes(p)) { toast('문제 영역 밖이에요 (흐린 곳)'); return false; }
  return true;
}
function put(p, mine) {
  const b = D.b, before = b.caps[1] + b.caps[2];
  const nb = Tsumego.after({ ...S.pr, koFree: S.kf }, b, p);
  S.moves.push(p);
  if (S.kb && S.mode === 'ai') { const kb = S.kb.cur; if (p === PASS || kb.c[p] !== EMPTY) kb.play(PASS); else kb.play(p); }
  D.b = nb; D.hints = [];
  if (p === PASS) { toast(`${colName(3 - nb.turn)}은 받지 않고 손을 뺍니다`); sound('pass'); draw(); return; }
  const cap = nb.caps[1] + nb.caps[2] - before;
  sound(cap ? 'cap' : 'stone', cap);
  D.last = p; D.nums.set(p, ++S.no); draw();
}
async function tap(p) {
  if (!S) return;
  if (S.phase === 'play') return S.mode === 'ai' ? aiPlay(p) : exactPlay(p);
  if (S.phase === 'cont') return contPlay(p);
}
async function exactPlay(p) {
  if (!legalHere(p)) return;
  const g = S.gen;
  if (!S.win.has(p)) return wrongMove(p);
  put(p); D.bad = -1;
  S.phase = 'wait'; msg('…');
  const st = await W('settled', { limit: 80000 });
  if (!alive(g) || st.cancelled) return;
  if (st.settled) return solved();
  const t = await W('tough', { limit: 80000 });
  if (!alive(g) || t.cancelled) return;
  const c = await pickTough(t); if (!alive(g)) return;
  await sleep(150); if (!alive(g)) return;
  put(c.move);
  let next = c.next;
  if (next.aborted) { msg('계산하는 중' + spin); next = await W('win', { limit: 400000 }); if (!alive(g) || next.cancelled) return; }
  if (next.aborted) { S.mode = 'free'; tags(); S.phase = 'cont'; msg('여기부터는 계산이 너무 길어 판정 없이 두어 볼 수 있어요.'); return; }
  if (!next.moves.length) { S.failed = true; return endCont(false); }
  S.win = new Set(next.moves); S.phase = 'play';
  msg('좋아요. 계속 두세요.');
}
async function wrongMove(p) {
  const g = S.gen;
  S.failed = true; put(p); D.bad = p; draw();
  S.phase = 'wait'; msg('…');
  const r = await W('best', { limit: 150000 });
  if (!alive(g) || r.cancelled) return;
  r.move = await pickWin(r); if (!alive(g)) return;
  await sleep(200); if (!alive(g)) return;
  // 컴퓨터의 반박이 패를 바로 되따내는 수면(팻감이 끝없다고 친 계산), 패가 나는 수라고 알린다
  if (r.move !== PASS && !D.b.isLegal(r.move, D.b.turn)) { sound('bad'); S.phase = 'wrong'; msg('패가 나는 수예요. 패 없이 해결하는 수가 있어요. <b>다시</b>를 눌러 보세요.', 'bad'); return; }
  put(r.move); sound('bad');
  S.phase = 'cont';
  msg(failText() + '<br><span style="color:var(--muted);font-weight:500">계속 두어 보면 컴퓨터가 끝까지 받습니다.</span>', 'bad');
}
const failText = () => S.pr.attacker === S.U ? `실패 — ${colName(S.comp)}이 이 수로 삽니다.` : `실패 — ${colName(S.comp)}이 이 수로 잡습니다.`;
// 실패한 뒤(또는 판정 없이) 계속 두기: 컴퓨터는 이기는 수를 찾아 둔다
async function contPlay(p) {
  if (!legalHere(p)) return;
  const g = S.gen, pr = S.pr;
  put(p); D.bad = -1;
  let t = Tsumego.terminal(pr, D.b);
  if (t !== null) return endCont(t === (pr.attacker === S.U));
  S.phase = 'wait'; msg('…');
  if (S.mode === 'ai') return aiReply(g, false);
  const st = await W('settled', { limit: 60000 });
  if (!alive(g) || st.cancelled) return;
  if (st.settled) return endCont(true);
  const r = await W('best', { limit: 120000 });
  if (!alive(g) || r.cancelled) return;
  r.move = await pickWin(r); if (!alive(g)) return;
  await sleep(150); if (!alive(g)) return;
  let m = r.move;
  if (m !== PASS && !D.b.isLegal(m, D.b.turn) && D.b.turn !== S.kf) m = PASS;
  put(m);
  t = Tsumego.terminal(pr, D.b);
  if (t !== null) return endCont(t === (pr.attacker === S.U));
  const st2 = await W('settled', { limit: 60000 });
  if (!alive(g) || st2.cancelled) return;
  if (st2.settled) return endCont(false);
  S.phase = 'cont';
  msg((S.failed ? failText() + '<br>' : '') + '<span style="color:var(--muted);font-weight:500">계속 두어 보세요.</span>', S.failed ? 'bad' : '');
}
function endCont(win) {
  S.phase = 'done';
  if (win) { sound('win'); markDone(2); msg(S.mode === 'free' ? '해냈어요!' : '해냈어요! 처음 수와는 다른 길이었지만 결과는 성공입니다.', 'ok'); }
  else { sound('bad'); msg((S.pr.attacker === S.U ? `${colName(S.comp)}이 살았어요.` : `${colName(S.U)}이 잡혔어요.`) + ' <b>다시</b>를 눌러 처음부터 풀어 보세요.', 'bad'); }
}
function solved() {
  S.phase = 'done'; draw();
  markDone(S.helped || S.failed ? 2 : 1);
  sound('win'); msg(S.kind === 'ko' ? '정답입니다! 패를 내는 것이 최선이에요.' : '정답입니다!', 'ok');
}
function markDone(v) { if (!P.done || v < P.done) { P.done = v; persist(); } }

// ---------- 컴퓨터 응수 고르기 ----------
// 사활 계산기는 맞고 틀림만 정하고, 똑같이 좋은 수가 여럿이면 KataGo 정책(사람이 둘 법한 수)으로 고른다.
// KataGo 를 못 쓰면(불러오는 중·실패) 계산기 쪽에서 고른 수를 그대로 쓴다
function kataWarm() {
  if (typeof Kata === 'undefined' || S.kataTried) return;
  S.kataTried = true;
  Kata.load(() => { }, modelPref()).catch(() => { });
}
function kataPos() {
  if (!S.kbx) S.kbx = ScanSetup.kataFrame(S.pr.board, S.r.region, 3 - S.pr.attacker);
  const b = S.kbx.board.clone();
  for (const m of S.moves) b.play(m === PASS || b.c[m] !== EMPTY ? PASS : m);
  return b;
}
async function policyPick(moves, fallback) {
  if (moves.length < 2 || typeof Kata === 'undefined' || !Kata.ready || !Kata.policyBoard) return fallback;
  try {
    const b = kataPos();
    const r = await Promise.race([Kata.policyBoard(b, S.kbx.komi), sleep(2500).then(() => null)]);
    if (!r) return fallback;
    let best = fallback, bp = -1;
    for (const m of moves) { const p = r.priors.get(m) || 0; if (p > bp) { bp = p; best = m; } }
    return best;
  } catch (e) { return fallback; }
}
// 지고 있는 쪽 응수: 손 빼기(패스)는 다른 수가 없을 때만
async function pickTough(t) {
  const cands = (t.cands || []).filter(c => !c.win);
  if (!cands.length || (t.cands || []).some(c => c.win)) return t;
  const pool = cands.filter(c => c.move !== PASS);
  const m = await policyPick((pool.length ? pool : cands).map(c => c.move), t.move);
  return cands.find(c => c.move === m) || t;
}
// 이기는 쪽 응수: 패를 바로 되따내는 수(팻감이 끝없다고 친 계산)는 다른 수가 없을 때만
async function pickWin(r) {
  const wins = (r.wins || []).filter(m => m !== PASS);
  if (!r.winning || wins.length < 2) return r.move;
  const legal = wins.filter(m => D.b.isLegal(m, D.b.turn));
  return policyPick(legal.length ? legal : wins, legal.length && !legal.includes(r.move) ? legal[0] : r.move);
}

// ---------- AI 판정 모드 ----------
const modelPref = () => settings.model === 'b15' ? 'b15' : 'b10';
async function startAI() {
  const g = S.gen;
  S.mode = 'ai'; S.kind = ''; tags();
  msg('문제가 커서 정확한 계산 대신 <b>AI</b>가 판정해요. AI를 불러오는 중' + spin);
  try { await Kata.load(s => { if (alive(g)) msg('문제가 커서 AI가 판정해요. ' + s + spin); }, modelPref()); }
  catch (e) { if (!alive(g)) return; S.mode = 'free'; tags(); S.phase = 'cont'; msg('AI를 불러오지 못했어요 (' + e.message + '). 판정 없이 두어 볼 수 있어요.', 'bad'); return; }
  if (!alive(g)) return;
  S.kb = ScanSetup.kataFrame(S.pr.board, S.r.region, 3 - S.pr.attacker);
  S.kb.cur = S.kb.board.clone();
  S.moves.forEach(m => S.kb.cur.play(m === PASS || S.kb.cur.c[m] !== EMPTY ? PASS : m));
  msg('AI가 읽는 중' + spin);
  S.ana = await aiRead(); if (!alive(g)) return;
  S.phase = 'play';
  // AI 가 보기에 어떻게 두어도 안 되는 문제면 미리 알린다 (노릴 돌·차례가 잘못 읽혔을 수도 있다)
  if (S.ana.bestWr < 0.35) msg(`AI가 보기엔 ${S.pr.attacker === S.U ? `${colName(S.comp)}을 잡기` : `${colName(S.U)}을 살리기`} 어려운 문제예요. 패가 나는 문제이거나, 노릴 돌·차례가 다를 수 있어요 (<b>판 고치기</b>).<br><span style="color:var(--muted);font-weight:500">그래도 두어 보면 AI가 판정해요.</span>`);
  else if (S.ana.easy >= 3) msg('AI가 보기엔 여러 수가 다 통하는 쉬운 상황이에요. 노릴 돌이 맞는지 확인해 보세요 (<b>판 고치기</b>).<br><span style="color:var(--muted);font-weight:500">그대로 두어 봐도 돼요.</span>');
  else msg('정답이라고 생각하는 곳에 두세요.');
}
// 지금 국면을 AI 로 읽기: { best(수), stats, wr(두는 쪽 승률) }
async function aiRead(visits) {
  const be = Kata.backend, fast = be === 'webgpu' || be === 'webgl';
  // 정해진 시간 동안 될 수 있는 만큼 읽는다 (빠른 기기일수록 더 많이 읽어 더 정확해진다)
  const an = await Kata.analyzeBoard(S.kb.cur, S.kb.komi, { visits: visits || 1200, time: fast ? 4000 : 6000, batch: fast ? 16 : 8 });
  const win = S.def.win, inWin = p => { if (p === PASS) return false; const [x, y] = S.kb.cur.xy(p); return x >= win.x0 && x <= win.x1 && y >= win.y0 && y <= win.y1; };
  const stats = an.stats.filter(s => s.visits > 0);
  const top = stats[0];
  const bestWr = top ? top.winrate : an.rootWinrate;
  // 최선과 거의 같은 값의 수가 몇 개인지 (많으면 문제가 너무 쉽게 잡힌 것)
  const easy = bestWr >= 0.9 ? stats.filter(s => s.move !== PASS && inWin(s.move) && s.visits >= top.visits * 0.1 && s.winrate >= bestWr - 0.05).length : 0;
  return { stats, wr: an.rootWinrate, best: top && inWin(top.move) ? top.move : PASS, bestWr, easy };
}
async function aiPlay(p) {
  if (!legalHere(p)) return;
  const g = S.gen, pre = S.ana;
  put(p); D.bad = -1;
  S.phase = 'wait'; msg('AI가 읽는 중' + spin);
  const an = await aiRead(); if (!alive(g)) return;
  // 판정: 두기 전에 이 수를 충분히 읽어 두었으면 그 값을, 아니면 두고 난 뒤 다시 읽은 값을 AI 의 최선과 견준다
  const wu = 1 - an.wr, preBest = pre ? pre.bestWr : 0.5;
  const top = pre && pre.stats[0], ps = pre && pre.stats.find(s => s.move === p);
  const judged = ps && top && ps.visits >= Math.max(30, top.visits * 0.15) ? ps.winrate : wu;
  const ok = (pre && pre.best === p) || judged >= preBest - 0.1;
  const t = Tsumego.terminal(S.pr, D.b);
  if (t !== null) return t === (S.pr.attacker === S.U) ? aiSolved() : endCont(false);
  if (!ok) {
    S.failed = true; D.bad = p; draw();
    await sleep(200); if (!alive(g)) return;
    put(an.best); sound('bad'); S.phase = 'cont';
    msg(`AI가 보기엔 좋지 않은 수예요.<br><span style="color:var(--muted);font-weight:500">계속 두어 보면 AI가 끝까지 받습니다.</span>`, 'bad');
    S.ana = null; return;
  }
  // AI 가 더 둘 곳이 없다고 보면 결판: 사용자 쪽이 유리하면 성공
  if (an.best === PASS) return wu >= 0.5 ? aiSolved() : endCont(false);
  await sleep(200); if (!alive(g)) return;
  put(an.best);
  // 문제가 작아졌으면 정확한 계산으로 넘긴다
  if (await tryExact(g)) return;
  msg('AI가 읽는 중' + spin);
  S.ana = await aiRead(); if (!alive(g)) return;
  S.phase = 'play';
  msg('AI가 보기에 괜찮은 수예요. 계속 두세요.');
}
async function aiReply(g) {
  const an = await aiRead(); if (!alive(g)) return;
  await sleep(150); if (!alive(g)) return;
  put(an.best);
  const t = Tsumego.terminal(S.pr, D.b);
  if (t !== null) return endCont(t === (S.pr.attacker === S.U));
  S.phase = 'cont';
  msg('<span style="color:var(--muted);font-weight:500">계속 두어 보세요. (AI가 받습니다)</span>');
}
// AI 로 두다가 남은 문제가 작아지면 사활 계산기로 정확히 판정한다
async function tryExact(g) {
  const w = await W('win', { koFree: 0, limit: 100000 });
  if (!alive(g) || w.cancelled || w.aborted) return false;
  if (!w.moves.length) { S.failed = true; endCont(false); return true; }
  S.mode = 'exact'; S.kf = 0; S.win = new Set(w.moves); tags(); S.phase = 'play';
  msg('좋아요. 여기부터는 정확히 계산해 판정해요. 계속 두세요.');
  return true;
}
function aiSolved() {
  S.phase = 'done'; draw(); markDone(S.helped || S.failed ? 2 : 1);
  sound('win'); msg('AI 판단으로 성공이에요!', 'ok');
}

// ---------- 힌트 · 정답 · 다시 ----------
$('#bRetry').onclick = () => { if (!S) return; const g = ++S.gen; stopWorkerOnly(); S.gen = g; resetBoard(); S.failed = false; S.phase = 'wait'; S.kf = 0; S.kind = ''; S.mode = 'exact'; tags(); judgeStart(); };
function stopWorkerOnly() { if (worker) { worker.terminate(); worker = null; } pending.forEach(f => f({ cancelled: true })); pending.clear(); }
$('#bHint').onclick = async () => {
  if (!S || S.phase !== 'play') { toast('지금은 힌트를 볼 수 없어요'); return; }
  S.helped = true;
  if (S.mode === 'exact') { D.hints = [...S.win]; draw(); msg('초록 점이 정답 자리입니다.'); return; }
  if (S.mode === 'ai' && S.ana) { D.hints = S.ana.best === PASS ? [] : [S.ana.best]; draw(); msg('초록 점이 AI가 고른 자리입니다.'); }
};
$('#bShow').onclick = () => showAnswer();
async function showAnswer() {
  if (!S || (S.mode !== 'exact' && S.mode !== 'ai')) { toast('정답을 계산하지 못한 문제예요'); return; }
  const g = ++S.gen; stopWorkerOnly(); S.gen = g;
  S.helped = true; S.failed = false;
  const mode0 = S.mode;
  resetBoard(); S.phase = 'demo'; msg('정답 수순' + spin);
  if (mode0 === 'ai' || !S.first) return aiDemo(g);
  let win = S.first;
  for (let ply = 0; ply < 16 && win.length; ply++) {
    await sleep(ply ? 500 : 250); if (!alive(g)) return;
    put(win[0]);
    const st = await W('settled', { limit: 80000 }); if (!alive(g) || st.cancelled) return;
    if (st.settled) break;
    const t = await W('tough', { limit: 60000 }); if (!alive(g) || t.cancelled) return;
    const c = await pickTough(t); if (!alive(g)) return;
    await sleep(400); if (!alive(g)) return;
    put(c.move);
    win = c.next.moves;
  }
  S.phase = 'demo'; msg('정답 수순이에요' + (S.kind === 'ko' ? ' (패가 납니다)' : '') + '. <b>다시</b>를 눌러 직접 풀어 보세요.');
}
async function aiDemo(g) {
  S.mode = 'ai';
  for (let ply = 0; ply < 12; ply++) {
    const an = await aiRead(); if (!alive(g)) return;
    if (an.best === PASS) break;
    await sleep(300); if (!alive(g)) return;
    put(an.best);
  }
  msg('AI가 고른 수순이에요 (AI 판단이라 틀릴 수 있어요). <b>다시</b>를 눌러 직접 풀어 보세요.');
}
$('#bEdit').onclick = () => go('edit');
$('#bHome').onclick = () => go('');

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('../../sw.js').catch(() => { });
route();

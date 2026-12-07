/* 사진 문제: 읽어 낸 판(보이는 창 안의 돌)을 사활 계산기(tsumego.js)가 풀 수 있는 문제로 만든다.
 *
 * 사진에는 판의 일부만 보인다. 사활 문제 그림의 약속대로 '그림 밖은 공격하는 쪽이 막고 있다'고 보고
 *  1) 문제 영역: 수비 돌 가까이(공격 돌을 지나지 않고 두 칸 안) 이거나, 그런 칸으로 둘러싸여 바깥과 이어지지 않는 빈칸
 *  2) 영역 바로 바깥 빈칸에는 공격 돌을 채워 벽을 만든다 (그 밖의 빈칸은 아무도 둘 수 없는 칸으로 남아 벽의 활로가 된다)
 *  3) 영역에 닿은 돌은 그룹째 영역에 넣는다 (따이면 그 자리에 다시 둘 수 있게)
 * 판 좌표: x 0..18 (왼쪽→오른쪽), y 0..18 (위→아래, 0 = 19줄). 돌 배열 st[y*19+x] = 0 빈칸 · 1 흑 · 2 백
 * 창 win = {x0,y0,x1,y1} (사진에 보이는 줄). 창이 판 끝에 닿지 않은 쪽은 잘린 쪽
 */
'use strict';
const ScanSetup = (() => {
  const N = 19, NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const inWin = (w, x, y) => x >= w.x0 && x <= w.x1 && y >= w.y0 && y <= w.y1;
  const onBoard = (x, y) => x >= 0 && x < N && y >= 0 && y < N;

  // 돌 그룹 (같은 색으로 이어진 돌들)
  function groupAt(st, x, y) {
    const c = st[y * N + x], out = [], seen = new Set([y * N + x]), q = [[x, y]];
    while (q.length) {
      const [a, b] = q.pop(); out.push([a, b]);
      for (const [dx, dy] of NB) { const u = a + dx, v = b + dy; if (onBoard(u, v) && st[v * N + u] === c && !seen.has(v * N + u)) { seen.add(v * N + u); q.push([u, v]); } }
    }
    return out;
  }
  function groups(st, w) {
    const seen = new Set(), out = [];
    for (let y = w.y0; y <= w.y1; y++) for (let x = w.x0; x <= w.x1; x++) {
      const c = st[y * N + x]; if (!c || seen.has(y * N + x)) continue;
      const g = groupAt(st, x, y); g.forEach(([a, b]) => seen.add(b * N + a)); out.push({ c, stones: g });
    }
    return out;
  }

  // 수비 돌에서의 거리 (공격 돌은 지나가지 못한다. 창 안에서만)
  function distFrom(st, w, D) {
    const dist = new Int32Array(N * N).fill(1e9), q = [];
    for (let y = w.y0; y <= w.y1; y++) for (let x = w.x0; x <= w.x1; x++) if (st[y * N + x] === D) { dist[y * N + x] = 0; q.push([x, y]); }
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i], d0 = dist[y * N + x];
      for (const [dx, dy] of NB) {
        const u = x + dx, v = y + dy; if (!inWin(w, u, v)) continue;
        const k = v * N + u; if (st[k] === 3 - D || dist[k] <= d0 + 1) continue;
        dist[k] = st[k] === D ? 0 : d0 + 1; q.push([u, v]);
      }
    }
    return dist;
  }

  // 문제 영역 (빈칸만): 바깥(잘린 쪽)에서 '수비 돌과 세 칸 이상 떨어진 빈칸'으로만 이어 들어올 수 있는 곳을 빼고,
  // 수비 돌에서 공격 돌을 지나지 않고 닿을 수 있는 빈칸
  function autoRegion(st, w, D) {
    const dist = distFrom(st, w, D), far = k => st[k] === 0 && dist[k] >= 3;
    const out = new Uint8Array(N * N), q = [];
    const seed = (x, y) => { const k = y * N + x; if (far(k) && !out[k]) { out[k] = 1; q.push([x, y]); } };
    for (let x = w.x0; x <= w.x1; x++) { if (w.y0 > 0) seed(x, w.y0); if (w.y1 < N - 1) seed(x, w.y1); }
    for (let y = w.y0; y <= w.y1; y++) { if (w.x0 > 0) seed(w.x0, y); if (w.x1 < N - 1) seed(w.x1, y); }
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      for (const [dx, dy] of NB) { const u = x + dx, v = y + dy; if (inWin(w, u, v)) seed(u, v); }
    }
    const reg = new Set();
    for (let y = w.y0; y <= w.y1; y++) for (let x = w.x0; x <= w.x1; x++) {
      const k = y * N + x;
      if (st[k] === 0 && !out[k] && dist[k] < 1e9) reg.add(k);
    }
    return reg;
  }

  // 수비 쪽 추측: 판 끝(귀·변)에 더 가까이 붙은 색. 목표는 그 색에서 가장 큰 그룹
  function guess(st, w) {
    const edgeD = (x, y) => Math.min(w.x0 === 0 ? x : 99, w.x1 === N - 1 ? N - 1 - x : 99, w.y0 === 0 ? y : 99, w.y1 === N - 1 ? N - 1 - y : 99);
    const sum = [0, 0, 0], cnt = [0, 0, 0];
    for (let y = w.y0; y <= w.y1; y++) for (let x = w.x0; x <= w.x1; x++) { const c = st[y * N + x]; if (c) { sum[c] += Math.min(edgeD(x, y), 9); cnt[c]++; } }
    if (!cnt[1] && !cnt[2]) return null;
    const avg = c => cnt[c] ? sum[c] / cnt[c] : 99, D = avg(1) <= avg(2) ? 1 : 2;
    const gs = groups(st, w).filter(g => g.c === D).sort((a, b) => b.stones.length - a.stones.length);
    return gs.length ? gs[0].stones[0] : null;
  }

  // 문제 만들기. region 을 주면(빈칸 k 의 Set) 그것을 쓴다
  // 돌려줌: { pr (tsumego 문제), region: Set(k), frame: [k] (채운 공격 돌), leak: 수비 쪽이 영역 밖 빈칸에 닿는 칸 수 }
  function build({ st, win, target, toPlay, region }) {
    const [tx, ty] = target, D = st[ty * N + tx], A = 3 - D;
    if (!D) throw new Error('목표 돌이 없습니다');
    const reg = region ? new Set(region) : autoRegion(st, win, D);
    const s2 = Uint8Array.from(st);
    // 영역 바로 바깥 빈칸에 공격 돌로 벽 (창 밖 포함). 수비 돌 옆이면 채우지 않는다
    const frame = [];
    for (const k of reg) {
      const x = k % N, y = k / N | 0;
      for (const [dx, dy] of NB) {
        const u = x + dx, v = y + dy; if (!onBoard(u, v)) continue;
        const j = v * N + u; if (s2[j] || reg.has(j)) continue;
        if (NB.some(([ex, ey]) => onBoard(u + ex, v + ey) && s2[(v + ey) * N + u + ex] === D)) continue;
        s2[j] = A; frame.push(j);
      }
    }
    const b = new Board(N), P = k => b.pt(k % N, k / N | 0);
    for (let k = 0; k < N * N; k++) if (s2[k]) b.place(P(k), s2[k]);
    // 활로 없는 벽 돌은 빼낸다 (벽이 영역에 갇힌 경우)
    for (let i = frame.length - 1; i >= 0; i--) {
      const p = P(frame[i]);
      if (b.c[p] === A && b.libs(p, 1) === 0) { b.c[p] = EMPTY; b.addE(p); s2[frame[i]] = 0; frame.splice(i, 1); }
    }
    // 영역: 빈칸 + 영역에 닿은 돌 그룹 전부
    const regPts = new Set();
    for (const k of reg) {
      regPts.add(k);
      const x = k % N, y = k / N | 0;
      for (const [dx, dy] of NB) {
        const u = x + dx, v = y + dy; if (!onBoard(u, v) || !s2[v * N + u] || regPts.has(v * N + u)) continue;
        if (frame.includes(v * N + u)) continue;
        for (const [a, c] of groupAt(s2, u, v)) regPts.add(c * N + a);
      }
    }
    for (const [a, c] of groupAt(s2, tx, ty)) regPts.add(c * N + a);
    // 새는 곳: 수비 돌이나 영역 빈칸 옆의, 영역 밖 빈칸 (거기 닿으면 영영 잡히지 않는다)
    let leak = 0;
    for (const k of regPts) {
      if (!(s2[k] === 0 || s2[k] === D)) continue;
      const x = k % N, y = k / N | 0;
      for (const [dx, dy] of NB) { const u = x + dx, v = y + dy; if (onBoard(u, v) && !s2[v * N + u] && !regPts.has(v * N + u)) leak++; }
    }
    b.turn = toPlay === 2 ? WHITE : BLACK;
    const pts = [...regPts].sort((a, c) => a - c).map(P);
    const empties = [...reg].filter(k => !s2[k]).length;
    // 읽는 깊이: 빈칸 수의 두 배 남짓 (돌 자리까지 세면 너무 깊어 느리다)
    const pr = { id: 'scan', board: b, attacker: A, target: P(ty * N + tx), region: pts, zone: pts, ladder: false, escapeLibs: 0, depth: Math.max(24, empties * 2 + 12), toPlay: b.turn, koFree: 0 };
    return { pr, region: reg, frame, leak, empties };
  }

  // KataGo 로 판정할 때 쓰는 판: 문제(영역·벽·창 안 돌) 밖 빈 곳을 모두 채워, 집 계산이 이 사활로만 갈리게 한다
  //  - 문제와 가까운 곳은 공격 쪽 돌 (벽을 두껍게), 먼 곳은 수비 쪽 돌. 각자 듬성듬성 빈 점(집)을 남겨 둘 다 산 돌로
  //  - 수비가 죽으면 공격 쪽이 약 4.5집 이기고, 수비가 살면(집 3 이상) 수비 쪽이 이기도록 양을 맞춘다
  // b: build() 가 만든 문제 판 (Board), reg: 영역 빈칸(k) Set. 돌려줌: { board (새 Board), komi }
  function kataFrame(b, reg, D) {
    const A = 3 - D, n = b.n, P = k => b.pt(k % N, k / N | 0), out = b.clone();
    const rest = [];
    for (let k = 0; k < N * N; k++) if (out.c[P(k)] === EMPTY && !reg.has(k)) rest.push(k);
    // 문제에서의 거리 (빈 곳만 따라)
    const dist = new Int32Array(N * N).fill(1e9), q = [];
    for (let k = 0; k < N * N; k++) if (!(out.c[P(k)] === EMPTY && !reg.has(k))) { dist[k] = 0; q.push(k); }
    for (let i = 0; i < q.length; i++) {
      const k = q[i], x = k % N, y = k / N | 0;
      for (const [dx, dy] of NB) { const u = x + dx, v = y + dy; if (!onBoard(u, v)) continue; const j = v * N + u; if (dist[j] > dist[k] + 1) { dist[j] = dist[k] + 1; q.push(j); } }
    }
    const order = rest.slice().sort((a, c) => dist[c] - dist[a] || a - c);
    const nDef = Math.max(0, Math.min(order.length - 1, Math.floor((N * N - 5) / 2)));
    const col = new Uint8Array(N * N);
    order.forEach((k, i) => { col[k] = i < nDef && dist[k] > 2 ? D : A; });
    // 수비 쪽 문제 돌 옆이면 공격 쪽으로 (먼 수비 돌과 이어져 살아 버리지 않게)
    for (const k of rest) { const x = k % N, y = k / N | 0; if (col[k] === D && NB.some(([dx, dy]) => onBoard(x + dx, y + dy) && out.c[P((y + dy) * N + x + dx)] === D)) col[k] = A; }
    for (const k of rest) out.place(P(k), col[k]);
    // 집: 서로 붙지 않는 격자 점 중 네 이웃이 모두 같은 색 채움 돌인 곳
    const isFill = k => col[k] !== 0;
    for (const k of rest) {
      const x = k % N, y = k / N | 0; if ((x + 2 * y) % 5) continue;
      if (NB.every(([dx, dy]) => !onBoard(x + dx, y + dy) || (isFill((y + dy) * N + x + dx) && col[(y + dy) * N + x + dx] === col[k]))) { const p = P(k); out.c[p] = EMPTY; out.addE(p); }
    }
    out.ko = 0; out.passes = 0; out.last = -1;
    return { board: out, komi: A === 1 ? 0.5 : -0.5 };
  }

  return { N, autoRegion, guess, build, groups, groupAt, distFrom, kataFrame };
})();
if (typeof module !== 'undefined') module.exports = ScanSetup;

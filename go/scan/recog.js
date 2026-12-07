/* 사진 문제: 사진(화면 캡처·책 사진)에서 바둑판 줄과 돌을 읽는다. 브라우저·Node 어디서나 도는 순수 함수.
 *
 * 입력 img = { width, height, data: RGBA 바이트 }  (너무 크면 부르는 쪽이 줄여서 준다)
 * 1) 가는 어두운 선 찾기: 위아래(또는 좌우) 몇 칸보다 어두운 화소 = 가로(세로) 줄 화소. 돌 속처럼 넓게 어두운 곳은 걸리지 않는다
 * 2) 줄 화소를 행·열마다 세어, 같은 간격으로 되풀이되는 간격·위치를 찾는다 (가로·세로 같은 간격)
 * 3) 바깥 줄 밖으로 줄이 더 뻗어 있으면 잘린 쪽, 아니면 판 끝
 * 4) 교차점마다: 넓게 어두우면 흑, 줄이 지나가면 빈칸, 줄이 가려져 있고 밝으면(또는 둥근 테가 있으면) 백
 * 돌려줌: { cols, rows, xs[], ys[], s(간격), edges{t,b,l,r}, st[rows*cols] (0 빈칸 1 흑 2 백), unsure[] (확신 낮은 칸 번호) }
 */
'use strict';
const ScanRecog = (() => {
  function lum(img) {
    const { width: w, height: h, data: d } = img, L = new Float32Array(w * h), C = new Float32Array(w * h);
    for (let i = 0, j = 0; i < w * h; i++, j += 4) {
      const r = d[j], g = d[j + 1], b = d[j + 2];
      L[i] = 0.299 * r + 0.587 * g + 0.114 * b;
      C[i] = Math.max(r, g, b) - Math.min(r, g, b);
    }
    return { L, C, w, h };
  }
  // 가는 줄 세기: 위아래(가로 줄) 또는 좌우(세로 줄) k 칸 떨어진 곳보다 얼마나 어두운가 (k = 1..3 중 가장 큰 값)
  function ridges(L, w, h) {
    const H = new Float32Array(w * h), V = new Float32Array(w * h);
    for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
      const i = y * w + x, v = L[i];
      let bh = 0, bv = 0;
      for (let k = 1; k <= 3; k++) {
        const a = Math.min(L[i - k * w], L[i + k * w]) - v; if (a > bh) bh = a;
        const b = Math.min(L[i - k], L[i + k]) - v; if (b > bv) bv = b;
      }
      H[i] = bh; V[i] = bv;
    }
    return { H, V };
  }
  const median = a => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };

  // 같은 간격 s 로 되풀이되는 위치: 위상 o 를 바꿔 가며 평균 세기가 가장 큰 것
  function bestPhase(P, s) {
    let best = { o: 0, m: -1 };
    for (let o = 0; o < s; o += 0.5) {
      let sum = 0, k = 0;
      for (let p = o; p < P.length; p += s) { sum += P[Math.round(p)] || 0; k++; }
      if (k >= 2 && sum / k > best.m) best = { o, m: sum / k };
    }
    return best;
  }
  function recognize(img) {
    const { L, C, w, h } = lum(img), { H, V } = ridges(L, w, h);
    // 줄 화소 문턱: 판 바탕 밝기에 맞춘다
    const T = Math.max(14, median(Array.from({ length: 4000 }, () => L[(Math.random() * w * h) | 0])) * 0.1);
    // 줄 화소 중 줄 방향으로 길게(RUN 이상) 이어진 것만 센다: 글자·단추 같은 화면의 다른 것은 짧다
    const RUN = Math.max(12, Math.round(Math.min(w, h) / 60)), PH = new Float32Array(h), PV = new Float32Array(w);
    for (let y = 0; y < h; y++) { let run = 0; for (let x = 0; x <= w; x++) { if (x < w && H[y * w + x] > T) run++; else { if (run >= RUN) PH[y] += run; run = 0; } } }
    for (let x = 0; x < w; x++) { let run = 0; for (let y = 0; y <= h; y++) { if (y < h && V[y * w + x] > T) run++; else { if (run >= RUN) PV[x] += run; run = 0; } } }
    // 1화소 어긋남을 견디게 ±1 최대값으로 편다
    const smooth = P => P.map((v, i) => Math.max(v, P[i - 1] || 0, P[i + 1] || 0));
    const SH = smooth(PH), SV = smooth(PV);
    // 간격: 두 방향 평균 세기의 합이 가장 큰 s (배수 간격도 같은 값이 나오므로, 최고의 90% 이상인 것 중 가장 작은 s)
    const lo = 10, hi = Math.min(w, h) / 2.2, cand = [];
    for (let s = lo; s <= hi; s += 0.25) cand.push({ s, v: bestPhase(SH, s).m / w + bestPhase(SV, s).m / h });
    // 가장 센 간격이 진짜 간격의 배수일 수 있다 (돌이 적게 가린 줄만 골라 밟는 경우): 1/2~1/5 간격도 충분히 세면 그쪽
    let pick = cand.reduce((m, c) => c.v > m.v ? c : m);
    for (let k = 5; k >= 2; k--) {
      const sub = cand.filter(c => Math.abs(c.s - pick.s / k) <= 1.5);
      if (!sub.length) continue;
      const bs = sub.reduce((m, c) => c.v > m.v ? c : m);
      if (bs.v >= pick.v * 0.55) { pick = bs; break; }
    }
    const s = pick.s;
    const lines = (P, S, len, other) => {
      const ph = bestPhase(S, s), pos = [];
      for (let p = ph.o; p < len; p += s) {
        // 근처 최댓값으로 다듬기
        let bp = Math.round(p), bv = -1;
        for (let q = Math.round(p - s * 0.15); q <= Math.round(p + s * 0.15); q++) if (q >= 0 && q < len && P[q] > bv) { bv = P[q]; bp = q; }
        pos.push({ p: bp, v: bv });
      }
      const strong = median(pos.map(e => e.v).filter(v => v > 0).sort((a, b) => b - a).slice(0, Math.max(1, pos.length >> 1)));
      // 있는 줄: 세기가 강한 줄의 30% 이상. 처음과 끝 사이는 모두 줄로 본다 (돌이 많이 가린 줄)
      const ok = pos.map(e => e.v >= strong * 0.3 && e.v >= other * 0.08);
      const a = ok.indexOf(true), b = ok.lastIndexOf(true);
      return a < 0 ? [] : pos.slice(a, b + 1).map(e => e.p);
    };
    const ys = lines(PH, SH, h, w), xs = lines(PV, SV, w, h);
    if (xs.length < 2 || ys.length < 2) return { ok: false, why: '바둑판 줄을 찾지 못했습니다' };

    // 판 끝: 바깥 줄 밖(간격의 0.15~0.45)으로 직각 줄이 이어지는지
    const runFrac = (isV, at, from, to) => { // isV: 세로 줄을 (x=at) y 범위에서 / 아니면 가로 줄을 (y=at) x 범위에서
      const a = Math.round(Math.min(from, to)), b = Math.round(Math.max(from, to));
      let n = 0, hit = 0;
      for (let t = a; t <= b; t++) {
        if (t < 3 || t >= (isV ? h : w) - 3) continue;
        n++;
        let on = false;
        for (let e = -2; e <= 2 && !on; e++) { const u = at + e; if (u < 0 || u >= (isV ? w : h)) continue; const i = isV ? t * w + u : u * w + t; if ((isV ? V : H)[i] > T) on = true; }
        if (on) hit++;
      }
      return n >= Math.max(3, (b - a + 1) * 0.5) ? hit / n : -1; // 사진 밖이면 -1
    };
    const sideExt = (isV, perpList, edgePos, dir) => {
      let n = 0, ext = 0;
      for (const q of perpList) {
        const f = runFrac(isV, q, edgePos + dir * s * 0.15, edgePos + dir * s * 0.45);
        if (f < 0) continue; n++; if (f > 0.7) ext++;
      }
      return n ? ext / n : -1;
    };
    const ext = { t: sideExt(true, xs, ys[0], -1), b: sideExt(true, xs, ys[ys.length - 1], 1), l: sideExt(false, ys, xs[0], -1), r: sideExt(false, ys, xs[xs.length - 1], 1) };
    // 사진 끝에 딱 붙어 판단할 수 없으면 잘린 쪽으로 본다
    const edges = {}; for (const k in ext) edges[k] = ext[k] >= 0 && ext[k] < 0.3;

    // 바탕: 칸 가운데(돌이 없는 곳) 밝기·채도
    const cells = [], cellsC = [];
    for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
      const cx = Math.round((xs[i] + xs[i + 1]) / 2), cy = Math.round((ys[j] + ys[j + 1]) / 2);
      if (cx >= 0 && cx < w && cy >= 0 && cy < h) { cells.push(L[cy * w + cx]); cellsC.push(C[cy * w + cx]); }
    }
    const bgL = median(cells), bgC = median(cellsC);
    const rows = ys.length, cols = xs.length, st = new Uint8Array(rows * cols), unsure = [], feat = [];
    const armFrac = (cx, cy, dx, dy) => {
      let n = 0, hit = 0;
      for (let t = Math.round(s * 0.14); t <= Math.round(s * 0.4); t++) {
        const x = cx + dx * t, y = cy + dy * t;
        if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3) continue;
        n++;
        let on = false;
        for (let e = -2; e <= 2 && !on; e++) { const i = dx ? (y + e) * w + x : y * w + x + e; if ((dx ? H : V)[i] > T) on = true; }
        if (on) hit++;
      }
      return n >= s * 0.12 ? hit / n : -1;
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const cx = xs[i], cy = ys[j], r = s * 0.32;
      let n = 0, dark = 0, light = 0; const ls = [];
      for (let y = Math.round(cy - r); y <= cy + r; y++) for (let x = Math.round(cx - r); x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
        const v = L[y * w + x]; n++; ls.push(v);
        if (v < bgL * 0.5) dark++;
        if (v > bgL + 12 && C[y * w + x] < Math.max(30, bgC * 0.5)) light++;
      }
      // 둥근 테 (책 그림의 흰 돌): 반지름 0.4~0.5 에서 바탕보다 꽤 어두운 화소 비율
      let rn = 0, rd = 0;
      for (let a = 0; a < 48; a++) {
        const th = a / 48 * Math.PI * 2;
        let on = false, inImg = false;
        for (let rr = s * 0.38; rr <= s * 0.52; rr += 1) { const x = Math.round(cx + Math.cos(th) * rr), y = Math.round(cy + Math.sin(th) * rr); if (x < 0 || y < 0 || x >= w || y >= h) continue; inImg = true; if (L[y * w + x] < bgL - 50) on = true; }
        if (inImg) { rn++; if (on) rd++; }
      }
      const arms = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => armFrac(cx, cy, dx, dy));
      const armsOn = arms.filter(f => f > 0.6).length, armsKnown = arms.filter(f => f >= 0).length;
      const fd = n ? dark / n : 0, fl = n ? light / n : 0, ring = rn ? rd / rn : 0, mL = median(ls);
      let c = 0, sure = true;
      if (fd > 0.55) c = 1;
      else if (armsOn >= 2 || (armsKnown <= 2 && armsOn >= 1)) { c = 0; if (fd > 0.3) sure = false; }
      else if (fl > 0.5 || (ring > 0.6 && mL > bgL * 0.8)) c = 2;
      else { c = 0; sure = false; }
      if (fd > 0.4 && fd <= 0.55) sure = false;
      st[j * cols + i] = c; if (!sure) unsure.push(j * cols + i);
      feat.push({ fd: +fd.toFixed(2), fl: +fl.toFixed(2), ring: +ring.toFixed(2), arms: armsOn });
    }
    return { ok: true, cols, rows, xs, ys, s, edges, ext, st, unsure, bgL, feat };
  }
  return { recognize };
})();
if (typeof module !== 'undefined') module.exports = ScanRecog;

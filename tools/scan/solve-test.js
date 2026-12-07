// 시험: 샘플 문제를 영역 자동 추측으로 만들어 사활 계산기로 풀어 본다
// 사용: node tools/scan/solve-test.js [번호...] [--limit 400000] [--target B:Q18]
const L = require('./load.js'), SAMPLES = require('./samples.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ids = process.argv.slice(2).filter(a => /^\d+$/.test(a) && !process.argv[process.argv.indexOf(a) - 1].startsWith('--')).map(Number);
const N = 19, LIMIT = +arg('limit', 400000);
for (const s of SAMPLES) {
  if (ids.length && !ids.includes(s.id)) continue;
  const st = new Uint8Array(N * N);
  for (const [c, list] of [[1, s.B], [2, s.W]]) for (const t of list.split(' ')) { const [x, y] = L.xyOf(t); st[y * N + x] = c; }
  const [a, b] = s.win.split(':').map(L.xyOf), win = { x0: a[0], y0: a[1], x1: b[0], y1: b[1] };
  const tg = arg('target', null);
  const target = tg && ids.length === 1 ? L.xyOf(tg) : L.S.guess(st, win);
  const toPlay = s.toPlay === 'W' ? 2 : 1;
  const r = L.S.build({ st, win, target, toPlay });
  const { pr } = r, B0 = pr.board, nm = p => L.name(B0, p);
  // 그림
  const rows = [];
  for (let y = win.y0; y <= Math.min(18, win.y1 + 1); y++) { let row = ''; for (let x = win.x0; x <= Math.min(18, win.x1 + 1); x++) { const k = y * N + x, p = B0.pt(x, y), c = B0.c[p]; row += c === 1 ? (r.frame.includes(k) ? 'x' : 'X') : c === 2 ? (r.frame.includes(k) ? 'o' : 'O') : r.region.has(k) ? '.' : ' '; row += ' '; } rows.push(row); }
  console.log(`\n#${s.id} ${s.toPlay === 'W' ? '백' : '흑'}선 · 목표 ${nm(pr.target)} (${pr.attacker === 1 ? '흑이 공격' : '백이 공격'}) · 영역 빈칸 ${r.empties} · 새는 곳 ${r.leak}`);
  console.log(rows.join('\n'));
  const me = B0.turn, opp = 3 - me;
  for (const [lab, kf] of [['패 없이', opp], ['패 포함', 0]]) {
    const t0 = Date.now(), w = L.T.winningMoves(pr, B0, { koFree: kf, limit: LIMIT });
    console.log(`  ${lab}: ${w.aborted ? '계산 한도 초과' : w.moves.length ? w.moves.map(nm).join(' ') : '정답 없음'} · ${w.nodes} 노드 · ${Date.now() - t0}ms`);
  }
}

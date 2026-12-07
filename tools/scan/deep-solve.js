// 오래 걸려도 정확한 답을 구해 두기 (AI 판정 시험용 기준). 사용: node --max-old-space-size=8000 tools/scan/deep-solve.js <번호> [한도=20000000] [koFree: 0|opp]
const L = require('./load.js'), SAMPLES = require('./samples.js');
const N = 19, id = +process.argv[2], LIMIT = +(process.argv[3] || 2e7), KF = process.argv[4] || '0';
const s = SAMPLES.find(x => x.id === id), st = new Uint8Array(N * N);
for (const [c, list] of [[1, s.B], [2, s.W]]) for (const t of list.split(' ')) { const [x, y] = L.xyOf(t); st[y * N + x] = c; }
const [a, b] = s.win.split(':').map(L.xyOf), win = { x0: a[0], y0: a[1], x1: b[0], y1: b[1] };
const r = L.S.build({ st, win, target: L.S.guess(st, win), toPlay: s.toPlay === 'W' ? 2 : 1 });
const B0 = r.pr.board, kf = KF === 'opp' ? 3 - B0.turn : 0, t0 = Date.now();
const w = L.T.winningMoves(r.pr, B0, { koFree: kf, limit: LIMIT, depth: 200 });
console.log(`#${id} ${kf ? '패없이' : '패포함'} 영역빈칸 ${r.empties}: ${w.aborted ? '한도 초과' : w.moves.map(p => L.name(B0, p)).join(' ') || '정답 없음'} · ${w.nodes} 노드 · ${Math.round((Date.now() - t0) / 1000)}초`);

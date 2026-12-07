// 회귀 시험: 바꾼 사활 계산기(go/learn/tsumego.js)가 예전 것(인자로 준 파일)과 학습 문제 전부에서 같은 답을 내는지
// 사용: node tools/scan/regress.js <예전 tsumego.js>
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '../..');
function load(tsFile) {
  const ctx = { console, Map, Set, Int32Array, Uint8Array, Int16Array, Math, Error }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'go/board.js'), 'utf8') + '\n' + fs.readFileSync(tsFile, 'utf8').replace(/if \(typeof module[^\n]*/, '') + '\nthis.T=Tsumego;this.Board=Board;', ctx);
  return ctx;
}
const NEW = load(path.join(ROOT, 'go/learn/tsumego.js')), OLD = load(process.argv[2]);
const LC = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'go/learn/problems.js'), 'utf8').replace('const LEARN', 'var LEARN'), LC); const LEARN = LC.LEARN;
let same = 0, diff = 0, tN = 0, tO = 0;
for (const s of LEARN.sets) for (const it of s.items) {
  if (!it.rows) continue;
  const def = { id: it.id, rows: it.rows, at: it.at, escapeLibs: it.esc, depth: it.dp, ladder: it.lad };
  const res = L => { const pr = L.T.fromDiagram(def), t0 = Date.now(); const out = [0, 2].map(kf => L.T.winningMoves(pr, pr.board, { koFree: kf, limit: 300000 })); return { s: out.map(w => w.moves.join(',') + (w.aborted ? '!' : '') + '/' + w.nodes).join(' '), ms: Date.now() - t0 }; };
  const a = res(NEW), b = res(OLD); tN += a.ms; tO += b.ms;
  if (a.s === b.s) same++; else { diff++; console.log('다름', it.id, a.s, '|', b.s); }
}
console.log(`같음 ${same} · 다름 ${diff} · 새 ${tN}ms · 예전 ${tO}ms`);

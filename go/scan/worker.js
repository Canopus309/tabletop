/* 사진 문제: 사활 계산기를 화면과 따로 돌리는 일꾼 (계산하는 동안 화면이 멈추지 않게)
 * 받는 말: { id, cmd, def, moves, ... }  def = { st:[361], win, target:[x,y], toPlay, region:[k]|null }
 *   moves: 문제 처음부터 둔 수 (판 좌표 p, 손 빼기 0)
 * cmd
 *  - 'start'  : 문제 판정. 패 없이 정답 → 없으면 패 포함 정답. { kind:'strict'|'ko'|'none'|'big', moves }
 *  - 'win'    : 지금 국면에서 두는 쪽이 이기는 수들 { moves, aborted }
 *  - 'tough'  : 지고 있는 쪽(컴퓨터)의 가장 끈질긴 응수와, 그 뒤 사용자의 정답 수들 { move, next:{moves,aborted} }
 *  - 'best'   : 이기는 쪽(컴퓨터)의 수 (없으면 tough 와 같게) { move }
 *  - 'settled': 방금 둔 쪽이 결판을 냈나 { settled, aborted }
 */
'use strict';
importScripts('../board.js', '../learn/tsumego.js', 'setup.js');
let cache = { key: '', r: null };
function problem(def) {
  const key = JSON.stringify(def);
  if (cache.key !== key) cache = { key, r: ScanSetup.build({ st: def.st, win: def.win, target: def.target, toPlay: def.toPlay, region: def.region ? new Set(def.region) : null }) };
  return cache.r.pr;
}
function position(pr, moves, kf) {
  let b = pr.board.clone();
  for (const m of moves) b = Tsumego.after({ ...pr, koFree: kf }, b, m);
  return b;
}
onmessage = e => {
  const q = e.data, pr = problem(q.def), kf = q.koFree || 0, lim = q.limit || 200000;
  const b = position(pr, q.moves || [], kf), O = { koFree: kf, limit: lim };
  let out;
  try {
    if (q.cmd === 'start') {
      // 먼저 팻감이 없다고 보고(보통 규칙) 풀고, 그다음 '상대 팻감이 끝없을 때'도 되는지 본다 (이쪽이 훨씬 오래 걸린다)
      const me = b.turn, opp = 3 - me;
      const n = Tsumego.winningMoves(pr, b, { koFree: 0, limit: q.limit || 300000 });
      if (n.aborted) out = { kind: 'big' };
      else if (!n.moves.length) out = { kind: 'none' };
      else {
        const s = Tsumego.winningMoves(pr, b, { koFree: opp, limit: q.limit2 || 200000 });
        out = s.aborted ? { kind: 'normal', moves: n.moves, koFree: 0 }
          : s.moves.length ? { kind: 'strict', moves: s.moves, normal: n.moves, koFree: opp }
          : { kind: 'ko', moves: n.moves, koFree: 0 };
      }
    } else if (q.cmd === 'win') {
      const w = Tsumego.winningMoves(pr, b, O); out = { moves: w.moves, aborted: w.aborted };
    } else if (q.cmd === 'tough') {
      // 지고 있는 쪽(컴퓨터)의 응수 후보들과, 응수마다 남는 사용자의 정답 수. 3초 안에 본 데까지.
      // 화면 쪽에서 KataGo 로 가장 자연스러운 후보를 고르고, 못 쓰면 여기서 고른 move 를 쓴다:
      // 정답이 적게 남는 응수 · 단수에 스스로 들어가는 수(먹여치기 등)는 뒤로 (아무 뜻 없이 던지는 수처럼 보이므로)
      const t0 = Date.now(), comp = b.turn, P0 = pr0(pr, kf), cands = [];
      for (const m of [...Tsumego.orderedMoves(P0, b, comp), PASS]) {
        const nb = Tsumego.after(P0, b, m), t = Tsumego.terminal(pr, nb);
        if (t !== null) { if (t === (comp === pr.attacker)) { cands.length = 0; cands.push({ move: m, next: { moves: [], aborted: false }, score: -1 }); break; } continue; }
        const w = Tsumego.winningMoves(pr, nb, { koFree: kf, limit: Math.min(lim, 60000) });
        if (!w.aborted && !w.moves.length) { cands.length = 0; cands.push({ move: m, next: { moves: [], aborted: false }, score: -1 }); break; }
        const sa = m !== PASS && nb.caps[comp] === b.caps[comp] && nb.libs(m, 2) === 1;
        cands.push({ move: m, next: { moves: w.moves, aborted: w.aborted }, score: (w.aborted ? 6 : w.moves.length) + (sa ? 4 : 0) + (m === PASS ? 3 : 0) });
        if (Date.now() - t0 > 3000) break;
      }
      const best = cands.slice().sort((a, c) => a.score - c.score)[0];
      out = best ? { move: best.move, next: best.next, cands: cands.map(c => ({ move: c.move, next: c.next, win: c.score === -1 })) } : { move: PASS, next: { moves: [], aborted: true }, cands: [] };
    } else if (q.cmd === 'best') {
      // 이기는 쪽(컴퓨터)의 수: 이기는 수를 모두 찾아 화면 쪽에서 KataGo 로 고르게 하고, 여기서는 따내는 수 · 방금 둔 수 옆을 먼저
      const w = Tsumego.winningMoves(pr, b, O), last = (q.moves || []).length ? q.moves[q.moves.length - 1] : 0;
      if (!w.aborted && w.moves.length) {
        const comp = b.turn, rank = m => { const nb = Tsumego.after(pr0(pr, kf), b, m); return (nb.caps[comp] - b.caps[comp]) * 10 + (last && b.d.some(d => m + d === last) ? 5 : 0); };
        const pick = w.moves.slice().sort((a, c) => rank(c) - rank(a))[0];
        out = { move: pick, wins: w.moves, winning: true };
      } else {
        const m = Tsumego.bestReply(pr, b, O);
        out = { move: m === null ? Tsumego.toughestReply(pr, b, { koFree: kf, limit: 30000 }) : m, wins: m === null ? [] : [m], winning: m !== null };
      }
    } else if (q.cmd === 'settled') {
      out = Tsumego.settledEx(pr, b, O);
    }
  } catch (err) { out = { error: String(err && err.message || err) }; }
  postMessage({ id: q.id, ...out });
};
const pr0 = (pr, kf) => ({ ...pr, koFree: kf });

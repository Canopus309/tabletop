// 브라우저 코드(go/board.js, go/learn/tsumego.js, go/scan/*.js)를 Node 에서 불러온다
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const ctx = { console, Map, Set, Int32Array, Uint8Array, Int16Array, Float32Array, Uint8ClampedArray, Math, Error, Date };
vm.createContext(ctx);
const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/if \(typeof module !== 'undefined'\) module\.exports = \w+;/, '');
vm.runInContext([src('go/board.js'), src('go/learn/tsumego.js'), src('go/scan/setup.js'), 'this.T=Tsumego;this.Board=Board;this.S=ScanSetup;this.BLACK=BLACK;this.WHITE=WHITE;this.EMPTY=EMPTY;this.PASS=PASS;'].join('\n'), ctx);
const COLS = 'ABCDEFGHJKLMNOPQRST';
ctx.name = (b, p) => p === 0 ? '패스' : (([x, y]) => COLS[x] + (b.n - y))(b.xy(p));
ctx.xyOf = s => [COLS.indexOf(s[0]), 19 - +s.slice(1)];
module.exports = ctx;

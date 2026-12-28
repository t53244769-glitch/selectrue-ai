const test = require('node:test'), assert = require('node:assert/strict'), R = require('./reader.js'), F = require('./foods.js');
// 표를 직접 그려 칸 나누기를, 가짜 인식 결과로 식단 짜기를 확인한다
const xs = [20, 120, 240, 360, 480, 600, 700], ys = [40, 60, 130, 150, 170, 240, 260];
function table() {
  const w = 720, h = 300, g = new Uint8Array(w * h).fill(255);
  for (const x of xs) for (let y = 40; y <= 260; y++) g[y * w + x] = 0;
  for (const y of ys) for (let x = 20; x <= 700; x++) g[y * w + x] = 0;
  return { w, h, g, r: new Uint8Array(w * h) };
}
test('표를 칸으로 나눈다', () => { assert.equal(R.cells(table()).length, 36); });
test('날짜는 이어지는 순서로 바로잡고, 번호를 제 음식에 붙인다', () => {
  const im = table(), cs = R.cells(im), L = [], reads = [];
  const text = (c, r) => c === 0 ? [['일자/요일'], ['중식'], ['열량/단백질']][r % 3] : r % 3 === 0 ? [`${3 + c + (r ? 7 : 0)}일(${'월화수목금'[c - 1]})`] : r % 3 === 1 ? ['쌀밥', '바송송달걀국'] : ['576/24'];
  for (const c of cs) {
    const r = ys.indexOf(c.y0 - 1), t = text(c.c, r); c.nums = []; c.ink = { w: c.x1 - c.x0 + 1 };
    c.lines = t.map((s, i) => { const l = { y0: 2 + i * 14, y1: 13 + i * 14, x0: 10, x1: 60 }; L.push(l); reads.push([s, s, s]); return l; });
    if (r % 3 === 1 && c.c) c.nums = [{ x: c.x0 + 70, y: c.y0 + 22, k: 1, p: 1 }, { x: c.x0 + 82, y: c.y0 + 22, k: 5, p: 1 }];
  }
  reads[L.indexOf(cs.find(c => c.c === 2 && c.y0 === 41).lines[0])] = ['12()4$day', '5일화)', '8일(화)'];
  const s = R.assemble({ im, cells: cs, first: 0, L }, reads, ['2027년 1월 식단표', '<만 3-5세 유아 중식 일반형>'], F, F.dict());
  assert.deepEqual([s.month, s.type, Object.keys(s.days).join()], ['2027-01', '만 3-5세 중식', '4,5,6,7,8,11,12,13,14,15']);
  const asks = R.asks(s);
  assert.equal(asks.length, 0);
  assert.deepEqual(s.days[5].meals, [{ s: '중식', i: [{ n: '쌀밥', a: [] }, { n: '파송송달걀국', a: [1, 5] }] }]);
  assert.equal(s.days[11].k, '576/24');
});

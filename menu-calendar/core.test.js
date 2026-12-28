// 실행: node --test menu-calendar/
const test = require('node:test'), assert = require('node:assert/strict'), M = require('./core.js');
test('음식과 알레르기 번호', () => {
  assert.deepEqual(M.parseItem('!쨈토스트①②⑤⑥&매실차'), { n: '쨈토스트&매실차', a: [1, 2, 5, 6], r: true });
  assert.deepEqual(M.parseItem('달걀국(1, 5,6)'), { n: '달걀국', a: [1, 5, 6] });
  assert.deepEqual(M.parseItem('1/3쌀밥'), { n: '1/3쌀밥', a: [] });
  assert.deepEqual(M.parseItem('주스(200)'), { n: '주스(200)', a: [] });
  assert.equal(M.parseItem(' '), null);
});
const text = `{"month":"2027-02","type":"이유식"}
{"d":1,"w":"월","meals":[{"s":"초기","i":["무미음"],"k":"27/0.5"},{"s":"중기","i":["두부죽⑤"],"k":"62/2"}]}
{"d":2,"w":"수","meals":[{"s":"중기","i":["닭죽⑮"]}]}
{"d":3,"w":"수","me`;
test('응답 해석, 잘린 줄, 이유식 단계, 요일 검사', () => {
  const p = M.parseLines(text);
  assert.equal(p.bad, 1);
  const s = M.splitStages(p);
  assert.deepEqual(s.map(x => x.type), ['이유식 초기', '이유식 중기']);
  assert.deepEqual(Object.keys(s[0].days), ['1']);
  assert.equal(s[1].days[1].k, '62/2');
  assert.ok(M.check(s[1]).some(x => x.includes('요일이 맞지 않습니다: 2일')));
  assert.equal(M.check({ month: '', days: {} }).length, 1);
});
test('알레르기 표시', () => {
  assert.equal(M.risk(M.parseItem('두부죽⑤'), [5]).lv, 'hit');
  assert.equal(M.risk(M.parseItem('!크림소스'), [2]).lv, 'maybe');
  assert.equal(M.risk(M.parseItem('!구운김'), [2]).lv, 'none');
  assert.equal(M.risk(M.parseItem('사과'), [2]), null);
  assert.equal(M.risk(M.parseItem('두부죽⑤'), []), null);
});
test('확인된 재료가 있어도 번호 누락 의심을 함께 보인다', () => {
  const r = M.dayRisk(['달걀찜①', '!크림소스'].map(M.parseItem), [1, 2]);
  assert.equal(M.riskText(r), '난류·우유?');
});
test('고치기 글을 왕복해도 같다', () => {
  const meals = [{ s: '중식', i: ['!콩자반', '국⑤⑥'].map(M.parseItem) }];
  assert.deepEqual(M.textToMeals(M.mealsToText(meals)), meals);
});
test('캘린더 파일', () => {
  const s = M.splitStages(M.parseLines(text))[1], ics = M.toICS([s], [5], new Date(0));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(ics, /DTSTART;VALUE=DATE:20270201\r\nDTEND;VALUE=DATE:20270202/);
  assert.match(ics, /주의 대두/);
  assert.ok(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
});

test('이름과 번호 대조', () => {
  assert.deepEqual(M.risk(M.parseItem('새우볶음⑤'), [9]), { lv: 'hit', k: [9], q: [], m: [9] });
  assert.deepEqual(M.risk(M.parseItem('새우볶음⑨'), [9]).m, []);
  assert.equal(M.risk(M.parseItem('새송이버섯나물⑤⑥'), [9]), null);
  assert.deepEqual(M.unprinted(M.parseItem('조개국⑤')), [18]);
  assert.deepEqual(M.named('콩나물무침'), []);
});
test('저녁 알림 내용', () => {
  const n = M.notices([{ month: '2027-01', type: '만 3-5세 중식', days: { 4: { meals: [{ s: '오후간식', i: [M.parseItem('우유②')] }, { s: '중식', i: ['쌀밥', '새우국⑨', '깍두기⑨'].map(M.parseItem) }] } } }], [9])['2027-01-04'];
  assert.equal(n.title, '내일 식단 1월 4일 (월)');
  assert.equal(n.warn, '주의: 새우');
  assert.deepEqual(n.tray, { s: '중식', rice: [{ n: '쌀밥', r: '' }], soup: [{ n: '새우국', r: 'hit' }], side: [{ n: '깍두기', r: 'hit' }] });
});

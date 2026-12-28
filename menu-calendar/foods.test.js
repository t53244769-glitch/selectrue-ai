const test = require('node:test'), assert = require('node:assert/strict'), F = require('./foods.js'), D = F.dict();
test('비슷하게 잘못 읽은 이름을 바로잡는다', () => {
  for (const r of ['바송송달걀국', '파쏭쏭날걀국']) assert.deepEqual([F.decide([r], D).t, F.decide([r], D).sure], ['파송송달걀국', true]);
  assert.equal(F.decide(['무나을', '무나물', '무나울'], D).t, '무나물');
});
test('사전에 통째로 없어도 재료와 조리법이 이어지면 받아들인다', () => {
  const r = F.decide(['연근들깨조림', '연근들깨조림', '연근들깨조림'], D);
  assert.deepEqual([r.t, r.sure], ['연근들깨조림', true]);
});
test('한 글자 낱말로 우연히 이어진 이름은 믿지 않는다', () => {
  const r = F.decide(['안매운김차볶음밥', '안매운김차볶음밥', '안매운김치볶음밥'], D);
  assert.equal(r.t, '안매운김치볶음밥');
  assert.equal(F.decide(['김차찌개', '김차찌개', '김차찌개'], D).t, '김치찌개');
});
test('알 수 없는 이름은 확정하지 않는다', () => {
  assert.equal(F.decide(['동그당행후하잡'], D).sure, false);
  assert.equal(F.decide(['돈물금기9'], D).sure, false);
  assert.equal(F.decide([], D).sure, false);
});
test('사람이 고친 이름을 다음부터 알아본다', () => {
  assert.equal(F.decide(['뚝딱이특식', '뚝딱이특식'], D).sure, false);
  assert.equal(F.decide(['뚝딱이특식', '뚝딱이특식'], F.dict(['뚝딱이특식'])).sure, true);
});
test('여러 번 어긋나게 읽혀도 같은 달 다른 식단표의 이름으로 특정한다', () => {
  const r = ['파응흐날살국', '파풍날살국', '파응뚱날살국'];
  assert.equal(F.decide(r, D, new Set(['파송송달걀국', '쌀밥'])).t, '파송송달걀국');
});
test('끝말이 잘려 읽힌 이름은 확정하지 않는다', () => {
  assert.equal(F.decide(['부추훈제오리셈', '부추훈제오리셈', '부추훈제오리'], D).t === '부추훈제오리' && F.decide(['부추훈제오리셈', '부추훈제오리셈', '부추훈제오리'], D).sure, false);
});
test('글자가 훨씬 가까운 이름이 있으면 지난 이름에 기대지 않는다', () => {
  const b = '흰살생선브로콜무른밥';
  assert.equal(F.decide(['흰살생선로콜무른밥', b, b], D, new Set(['흰살생선버섯무른밥'])).t, '흰살생선브로콜리무른밥');
});

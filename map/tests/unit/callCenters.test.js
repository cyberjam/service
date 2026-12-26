import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findCallCenter } from '../../site/static/js/domain/callCenters.js';

test('실종 위치의 시·도 민원 전화를 지역번호와 함께 찾는다', () => {
  assert.deepEqual(findCallCenter('경기 수원시'), {
    name: '경기 민원 전화',
    tel: '031-120',
    hours: '24시간',
    isAlwaysAnswered: true,
  });
  assert.equal(findCallCenter('서울').tel, '02-120');
  assert.equal(findCallCenter('세종 세종시').tel, '044-120');
});

test('전남광주는 통합 전의 시·도로 나눠 찾는다', () => {
  const nameFor = (district) => findCallCenter(district).name;
  assert.equal(nameFor('전남광주 광산구'), '광주 민원 전화');
  assert.equal(nameFor('전남광주 광주'), '광주 민원 전화');
  assert.equal(nameFor('전남광주 순천시'), '전남 민원 전화');
});

test('확인한 번호가 없는 지역과 알 수 없는 지역에는 없다', () => {
  assert.equal(findCallCenter('충북 청주시'), null);
  assert.equal(findCallCenter('전북 전주시'), null);
  assert.equal(findCallCenter(''), null);
  ['constructor', 'toString', '__proto__'].forEach((district) =>
    assert.equal(findCallCenter(district), null, district),
  );
});

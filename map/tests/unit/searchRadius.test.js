import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { PLACE_TYPE } from '../../site/static/js/domain/place.js';
import { chooseRadius } from '../../site/static/js/domain/searchRadius.js';
import {
  createCatalog,
  createRecord,
  createState,
  freezeToday,
  TODAY,
  YEONNAM,
} from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const choose = (records, state) =>
  chooseRadius(
    createCatalog(records),
    createState({ place: YEONNAM, preferredRadiusKm: 5, ...state }),
  );

test('선택한 반경에 공고가 있으면 그대로 쓴다', () => {
  assert.deepEqual(choose([createRecord({ northKm: 2 })]), {
    radiusKm: 5,
    expandedFromKm: 0,
  });
});

test('공고가 없으면 나오는 단계까지 넓히고 원래 반경을 알려 준다', () => {
  assert.deepEqual(choose([createRecord({ northKm: 20 })]), {
    radiusKm: 30,
    expandedFromKm: 5,
  });
});

test('고양이는 10km 보다 멀리 넓히지 않는다', () => {
  const farCat = createRecord({ northKm: 20, species: 'cat' });
  assert.deepEqual(choose([farCat], { species: 'cat' }), {
    radiusKm: 5,
    expandedFromKm: 0,
  });
});

test('어디에도 공고가 없으면 선택한 반경을 유지한다', () => {
  assert.deepEqual(choose([]), { radiusKm: 5, expandedFromKm: 0 });
});

test('넓은 읍·면은 지역 전체를 덮는 반경으로 시작한다', () => {
  const place = { ...YEONNAM, sizeKm: 6 };
  const { radiusKm } = choose([createRecord()], { place });
  assert.equal(radiusKm, 10);
});

test('반경을 직접 선택했으면 지역 크기로 키우지 않지만, 공고가 없으면 넓힌다', () => {
  const chosen = { place: { ...YEONNAM, sizeKm: 6 }, isRadiusChosen: true };
  assert.deepEqual(choose([createRecord()], chosen), {
    radiusKm: 5,
    expandedFromKm: 0,
  });
  assert.deepEqual(choose([createRecord({ northKm: 20 })], chosen), {
    radiusKm: 30,
    expandedFromKm: 5,
  });
});

test('시·군·구 검색은 지역 크기로 반경을 키우지 않는다', () => {
  const place = { ...YEONNAM, type: PLACE_TYPE.DISTRICT, sizeKm: 20 };
  const { radiusKm } = choose([createRecord()], { place });
  assert.equal(radiusKm, 5);
});

test('실종 직후에는 멀리 있는 공고가 있어도 넓히지 않는다', () => {
  const record = createRecord({ northKm: 20, foundDay: TODAY });
  const radiusFor = (lostDay) => choose([record], { lostDay }).radiusKm;
  assert.equal(radiusFor('20261223'), 30);
  assert.equal(radiusFor('20261224'), 5);
  assert.equal(radiusFor(TODAY), 5);
});

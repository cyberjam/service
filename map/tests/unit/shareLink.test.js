import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  fromShareHash,
  toShareHash,
} from '../../site/static/js/state/shareLink.js';
import { createState, YEONNAM } from './support/fixtures.js';

test('공유 링크로 실종 조건을 그대로 전달한다', () => {
  const state = createState({
    place: YEONNAM,
    lostDay: '20261220',
    species: 'dog',
    preferredRadiusKm: 5,
  });
  const shared = fromShareHash(toShareHash(state));
  assert.deepEqual(shared.place, YEONNAM);
  assert.equal(shared.lostDay, '20261220');
  assert.equal(shared.species, 'dog');
  assert.equal(shared.preferredRadiusKm, 5);
  assert.equal(toShareHash(shared), toShareHash(state));
});

test('반경을 직접 선택했는지도 전달하되, 크기가 없는 위치에서는 구분하지 않는다', () => {
  const hashOf = (place, isRadiusChosen) =>
    toShareHash(createState({ place, isRadiusChosen }));
  assert.equal(fromShareHash(hashOf(YEONNAM, true)).isRadiusChosen, true);
  assert.equal(fromShareHash(hashOf(YEONNAM, false)).isRadiusChosen, false);
  const station = { ...YEONNAM, sizeKm: 0 };
  assert.equal(hashOf(station, true), hashOf(station, false));
});

test('실종 위치가 없으면 주소에 아무것도 담지 않는다', () => {
  assert.equal(toShareHash(createState()), '');
});

test('응답과 외형 조건은 링크에 담지 않는다', () => {
  const state = createState({ place: YEONNAM, verdicts: { 123: 'candidate' } });
  assert.ok(!toShareHash(state).includes('123'));
});

test('실종 위치가 없거나 잘못된 주소는 무시한다', () => {
  ['', '#', '#section', '#place=연남동', '#lng=126.9&lat=37.5'].forEach(
    (hash) => assert.equal(fromShareHash(hash), null),
  );
});

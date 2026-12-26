import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  fromShareHash,
  hasSameSearch,
  toShareHash,
} from '../../site/static/js/state/shareLink.js';
import { createState, YEONNAM } from './support/fixtures.js';

const hashOf = (conditions) =>
  toShareHash(createState({ place: YEONNAM, ...conditions }));

const candidateIdsIn = (hash) => fromShareHash(hash).candidateIds;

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
  assert.equal(hasSameSearch(shared, state), true);
});

test('실종일을 이전으로만 지정했는지도 전달한다', () => {
  const exact = hashOf({ lostDay: '20261118' });
  const earlier = hashOf({ lostDay: '20261118', isLostEarlier: true });
  assert.equal(fromShareHash(exact).isLostEarlier, false);
  assert.equal(fromShareHash(earlier).isLostEarlier, true);
  assert.equal(
    hasSameSearch(fromShareHash(exact), fromShareHash(earlier)),
    false,
  );
});

test('반경을 직접 선택했는지는 지명보다 좁은 반경일 때만 전달한다', () => {
  const hashFor = (place, isRadiusChosen) =>
    hashOf({ place, preferredRadiusKm: 5, isRadiusChosen });
  const largeTown = { ...YEONNAM, sizeKm: 6 };
  assert.equal(fromShareHash(hashFor(largeTown, true)).isRadiusChosen, true);
  assert.equal(fromShareHash(hashFor(largeTown, false)).isRadiusChosen, false);
  assert.equal(hashFor(YEONNAM, true), hashFor(YEONNAM, false));
});

test('실종 위치가 없으면 주소에 아무것도 담지 않는다', () => {
  assert.equal(toShareHash(createState()), '');
  const verdicts = { 123: 'candidate' };
  assert.equal(toShareHash(createState({ verdicts })), '');
});

test('응답 중에서는 우리 아이 후보만 링크에 담는다', () => {
  const verdicts = { 123: 'candidate', 456: 'rejected', 789: 'held' };
  const hash = hashOf({ verdicts });
  assert.deepEqual(candidateIdsIn(hash), ['123']);
  assert.doesNotMatch(hash, /456|789/);
});

test('후보가 많으면 최근에 표시한 10건만 링크에 담는다', () => {
  const ids = Array.from({ length: 12 }, (_, index) =>
    String(999999999999999 - index),
  );
  const verdicts = Object.fromEntries(ids.map((id) => [id, 'candidate']));
  assert.deepEqual(candidateIdsIn(hashOf({ verdicts })), ids.slice(2));
});

test('다른 동물을 찾으며 표시한 후보는 링크에 담지 않는다', () => {
  const verdicts = { 123: 'candidate', 456: 'candidate' };
  const otherSearchCandidateIds = ['123'];
  const hash = hashOf({ verdicts, otherSearchCandidateIds });
  assert.deepEqual(candidateIdsIn(hash), ['456']);
});

test('후보를 담지 않은 예전 링크에서는 실종 조건만 읽는다', () => {
  const hash =
    '#place=%EC%97%B0%EB%82%A8%EB%8F%99&lng=126.92&lat=37.56&type=town' +
    '&district=&size=0.8&radius=5&lost=20261220&species=dog';
  const { place, preferredRadiusKm, lostDay } = fromShareHash(hash);
  assert.deepEqual(
    [place.name, preferredRadiusKm, lostDay],
    ['연남동', 5, '20261220'],
  );
  assert.deepEqual(candidateIdsIn(hash), []);
});

test('실종 조건이 같은지 비교할 때 우리 아이 후보는 보지 않는다', () => {
  const state = createState({ place: YEONNAM });
  const verdicts = { 123: 'candidate' };
  assert.equal(hasSameSearch({ ...state, verdicts }, state), true);
  assert.equal(hasSameSearch({ ...state, lostDay: '20261220' }, state), false);
});

test('실종 위치가 없거나 잘못된 주소는 무시한다', () => {
  ['', '#', '#section', '#place=연남동', '#lng=126.9&lat=37.5'].forEach(
    (hash) => assert.equal(fromShareHash(hash), null),
  );
});

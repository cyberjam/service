import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  describeAppliedLink,
  describeKeptSearch,
} from '../../site/static/js/ui/linkText.js';
import { createState, YEONNAM } from './support/fixtures.js';

const LINKED = createState({
  place: YEONNAM,
  lostDay: '20261220',
  species: 'dog',
});

/** LINKED 를 담은 북마크로 열었을 때의 알림. 보이지 않는 문자는 뺀다 */
const keptText = (saved) =>
  describeKeptSearch(saved, LINKED).replace('\u2060', '');

test('북마크와 다른 저장된 조건만 알린다', () => {
  const keep = (changes) => keptText({ ...LINKED, ...changes });
  assert.equal(
    keep({ lostDay: '20261218', radiusKm: 5 }),
    '저장된 조건(12월 18일 실종, 5km)으로 열었어요',
  );
  assert.equal(keep({ species: 'cat' }), '저장된 조건(고양이)으로 열었어요');
  assert.equal(
    keep({ species: null, lostDay: '' }),
    '저장된 조건(종류 미지정, 실종일 미지정)으로 열었어요',
  );
  assert.equal(keep({}), '');
});

test('날짜가 같아도 하루를 지정한 것과 이전으로 지정한 것은 다른 조건이다', () => {
  assert.equal(
    keptText({ ...LINKED, isLostEarlier: true }),
    '저장된 조건(12월 20일 이전 실종)으로 열었어요',
  );
});

test('공고가 없어도 직접 선택한 반경은 북마크와 다른 조건이 아니다', () => {
  const chosen = { ...LINKED, preferredRadiusKm: 3, radiusKm: 3 };
  const expanded = { ...chosen, radiusKm: 10, expandedFromKm: 3 };
  assert.equal(describeKeptSearch(chosen, expanded), '');
});

test('북마크와 실종 위치가 다르면 위치만 알린다', () => {
  const place = { ...YEONNAM, name: '서울 마포구 망원동', lat: 37.55 };
  assert.equal(
    keptText({ ...LINKED, place, radiusKm: 5 }),
    '저장된 조건(망원동)으로 열었어요',
  );
});

test('링크로 바뀐 내용을 알리고, 바뀐 것이 없으면 알리지 않는다', () => {
  const previous = createState({ place: YEONNAM, verdicts: { 1: 'held' } });
  const verdicts = { ...previous.verdicts, 2: 'candidate', 3: 'candidate' };
  assert.equal(
    describeAppliedLink(previous, { ...LINKED, verdicts }),
    '링크의 실종 조건을 적용했어요',
  );
  assert.equal(
    describeAppliedLink(previous, { ...previous, verdicts }),
    '링크의 우리 아이 후보 2마리를 추가했어요',
  );
  assert.equal(describeAppliedLink(previous, previous), '');
});

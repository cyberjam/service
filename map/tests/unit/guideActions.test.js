import assert from 'node:assert/strict';
import { test } from 'node:test';

import { OFFICIAL_LINKS } from '../../site/static/js/config.js';
import { VERDICT } from '../../site/static/js/domain/verdict.js';
import {
  areActionsBelowTodo,
  listActions,
} from '../../site/static/js/ui/sheet/guideActions.js';
import { STAGE } from '../../site/static/js/ui/sheet/guideSituation.js';
import { createSituation } from './support/guideSituation.js';

const actionsFor = (changes) => listActions(createSituation(changes));
const labelsFor = (changes) => actionsFor(changes).map(({ label }) => label);
const primaryLabelsFor = (changes) =>
  actionsFor(changes)
    .filter(({ isPrimary }) => isPrimary)
    .map(({ label }) => label);

const widerSearch = { radiusKm: 30, count: 8, beforeLossCount: 0 };
const missingPeriod = '11월 20일~11월 24일';

test('해당하는 동작만 우선순위가 높은 순서로 제안한다', () => {
  assert.deepEqual(labelsFor(), []);
  assert.deepEqual(labelsFor({ heldCount: 1 }), ['보류한 1마리 다시 보기']);
  assert.deepEqual(
    labelsFor({
      candidateCount: 1,
      unansweredCount: 3,
      missingPeriod,
      heldCount: 2,
    }),
    [
      '연락처 보기',
      '공고 확인하기',
      '공식 사이트에서 조회',
      '보류한 2마리 다시 보기',
    ],
  );
  assert.deepEqual(labelsFor({ missingPeriod, widerSearch }), [
    '공식 사이트에서 조회',
    '반경 30km로 확대 · 8마리 추가',
  ]);
  assert.deepEqual(labelsFor({ widerSearch, isStale: true }), [
    '반경 30km로 확대 · 8마리 추가',
    '공식 사이트에서 최신 공고 확인',
  ]);
});

test('최신 공고가 없을 때만 공식 사이트를 제안하고 같은 링크를 반복하지 않는다', () => {
  const latest = ['공식 사이트에서 최신 공고 확인'];
  assert.deepEqual(labelsFor({ stage: STAGE.NOT_COLLECTED }), latest);
  assert.deepEqual(labelsFor({ isStale: true }), latest);
  assert.deepEqual(labelsFor({ isStale: true, missingPeriod }), [
    '공식 사이트에서 조회',
  ]);
  const [action] = actionsFor({ isStale: true });
  assert.equal(action.href, OFFICIAL_LINKS.home);
  assert.match(action.note, /‘보호센터 보호동물’ 메뉴/);
});

test('강조색은 우선순위가 가장 높은 동작 하나에만 쓴다', () => {
  assert.deepEqual(
    primaryLabelsFor({ candidateCount: 1, unansweredCount: 3, heldCount: 2 }),
    ['연락처 보기'],
  );
  assert.deepEqual(primaryLabelsFor({ widerSearch, isStale: true }), [
    '반경 30km로 확대 · 8마리 추가',
  ]);
});

test('실종 직후이거나 보류한 공고만 남았으면 강조하지 않는다', () => {
  const justLost = { unansweredCount: 3, isFieldSearchFirst: true };
  assert.deepEqual(primaryLabelsFor(justLost), []);
  assert.deepEqual(primaryLabelsFor({ heldCount: 2 }), []);
});

test('반경 확대 버튼은 실종일 이전 발견분이 섞여 있으면 함께 알린다', () => {
  const labelFor = (count, beforeLossCount) =>
    labelsFor({ widerSearch: { radiusKm: 30, count, beforeLossCount } })[0];
  assert.equal(labelFor(1200, 0), '반경 30km로 확대 · 1,200마리 추가');
  assert.equal(
    labelFor(8, 2),
    '반경 30km로 확대 · 8마리 추가 (2마리는 실종일 이전 발견)',
  );
  assert.equal(
    labelFor(2, 2),
    '반경 30km로 확대 · 2마리 추가 (전부 실종일 이전 발견)',
  );
});

test('버튼을 누르면 해당하는 화면을 연다', () => {
  const calls = [];
  const app = {
    openMarked: (verdict) => calls.push(verdict),
    openNearby: () => calls.push('인근 공고'),
    expandRadius: (radiusKm) => calls.push(`반경 ${radiusKm}km`),
  };
  actionsFor({
    candidateCount: 1,
    unansweredCount: 3,
    widerSearch,
    heldCount: 2,
  }).forEach(({ onSelect }) => onSelect(app));
  assert.deepEqual(calls, [
    VERDICT.CANDIDATE,
    '인근 공고',
    '반경 30km',
    VERDICT.HELD,
  ]);
});

test('실종 직후에는 버튼을 체크리스트 아래에, 수집 전이면 위에 둔다', () => {
  const isBelow = (changes) => areActionsBelowTodo(createSituation(changes));
  assert.equal(isBelow(), false);
  assert.equal(isBelow({ isFieldSearchFirst: true }), true);
  assert.equal(
    isBelow({ isFieldSearchFirst: true, stage: STAGE.NOT_COLLECTED }),
    false,
  );
});

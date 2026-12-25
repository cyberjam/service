import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import {
  hasAppearance,
  matchesAppearance,
  NO_APPEARANCE,
  similarity,
} from '../../site/static/js/domain/appearance.js';
import {
  createCatalog,
  createRecord,
  freezeToday,
} from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const createNotice = (overrides) =>
  createCatalog([createRecord(overrides)]).notices[0];
const wanted = (changes) => ({ ...NO_APPEARANCE, ...changes });

test('조건을 고르지 않으면 모든 공고가 통과하고 점수는 0이다', () => {
  assert.equal(hasAppearance(NO_APPEARANCE), false);
  assert.equal(matchesAppearance(createNotice(), NO_APPEARANCE), true);
  assert.equal(similarity(createNotice(), NO_APPEARANCE), 0);
});

test('필터는 다른 값만 제외하고, 공고에 없는 값은 통과시킨다', () => {
  const isListed = (overrides, changes) =>
    matchesAppearance(createNotice(overrides), wanted(changes));
  assert.equal(isListed({ weightKg: 8 }, { size: 'large' }), false);
  assert.equal(isListed({ weightKg: null }, { size: 'large' }), true);
  assert.equal(isListed({ sex: 'female' }, { sex: 'male' }), false);
  assert.equal(isListed({ sex: 'unknown' }, { sex: 'male' }), true);
  assert.equal(isListed({ colorGroups: [] }, { color: 'white' }), true);
});

test('삼색은 흰색, 검정, 갈색이 모두 있어야 한다', () => {
  const calico = createNotice({ colorGroups: ['white', 'black', 'brown'] });
  const twoColors = createNotice({ colorGroups: ['white', 'black'] });
  assert.equal(matchesAppearance(calico, wanted({ color: 'calico' })), true);
  assert.equal(
    matchesAppearance(twoColors, wanted({ color: 'calico' })),
    false,
  );
});

test('작년에 태어난 동물은 두 나이 조건에 모두 해당한다', () => {
  const isAge = (overrides, age) =>
    matchesAppearance(createNotice(overrides), wanted({ age }));
  assert.equal(isAge({ birthYear: 2026 }, 'adult'), false);
  assert.equal(isAge({ birthYear: 2025 }, 'adult'), true);
  assert.equal(isAge({ birthYear: 2025 }, 'young'), true);
  assert.equal(isAge({ birthYear: 2020 }, 'young'), false);
  assert.equal(isAge({ birthYear: null, isNewborn: true }, 'adult'), false);
  assert.equal(isAge({ birthYear: null }, 'adult'), true);
});

test('유사도는 일치, 비슷함, 불일치 순으로 높다', () => {
  const scoreOf = (weightKg) =>
    similarity(createNotice({ weightKg }), wanted({ size: 'medium' }));
  assert.ok(scoreOf(12) > scoreOf(8));
  assert.ok(scoreOf(8) > scoreOf(3));
  assert.equal(scoreOf(8), scoreOf(null));
});

test('품종을 특정하지 않은 공고에도 점수를 준다', () => {
  const scoreOf = (breed) =>
    similarity(createNotice({ breed }), wanted({ breed: '푸들' }));
  assert.ok(scoreOf('토이 푸들') > scoreOf('믹스견'));
  assert.ok(scoreOf('믹스견') > scoreOf('말티즈'));
});

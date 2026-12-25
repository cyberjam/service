import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import {
  criteriaFor,
  hasAppearance,
  isSelectable,
  keepForSpecies,
  matchesAppearance,
  NO_APPEARANCE,
  similarity,
} from '../../site/static/js/domain/appearance.js';
import {
  createCatalog,
  createClosedRecord,
  createRecord,
  freezeToday,
} from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const createNotice = (overrides) =>
  createCatalog([createRecord(overrides)]).notices[0];
const wanted = (changes) => ({ ...NO_APPEARANCE, ...changes });

/** 한 조건만 골랐을 때의 유사도 점수 */
const scoreOf = (overrides, changes) =>
  similarity(createNotice(overrides), wanted(changes));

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

test('일치하면 2점, 비슷하거나 모르면 1점, 다르면 0점이다', () => {
  const sizeScoreOf = (weightKg) => scoreOf({ weightKg }, { size: 'medium' });
  assert.deepEqual([12, 8, null, 3].map(sizeScoreOf), [2, 1, 1, 0]);
  const breedScoreOf = (breed) => scoreOf({ breed }, { breed: '푸들' });
  assert.deepEqual(
    ['토이 푸들', '믹스견', '말티즈'].map(breedScoreOf),
    [2, 1, 0],
  );
});

test('성별은 일치해도 다른 조건보다 점수가 낮다', () => {
  const sexScoreOf = (sex) => scoreOf({ sex }, { sex: 'male' });
  assert.deepEqual(['male', 'unknown', 'female'].map(sexScoreOf), [1.5, 1, 0]);
});

test('유사도는 고른 조건의 점수를 더한 값이다', () => {
  const changes = { color: 'brown', size: 'small', sex: 'female' };
  assert.equal(scoreOf({}, changes), 2 + 2 + 0);
});

test('보호 종료 공고에는 출생 연도가 없어 나이를 모르는 것으로 본다', async () => {
  const closed = [createClosedRecord()];
  const catalog = createCatalog([], { more: { closed, officialShelters: [] } });
  const [notice] = (await catalog.loadMore()).closedNotices;
  assert.equal(similarity(notice, wanted({ age: 'young' })), 1);
});

test('고양이에게만 크기를 묻지 않는다', () => {
  const namesFor = (species) => criteriaFor(species).map(({ name }) => name);
  const all = ['color', 'size', 'age', 'sex', 'breed'];
  [null, 'dog', 'other'].forEach((species) =>
    assert.deepEqual(namesFor(species), all),
  );
  assert.deepEqual(namesFor('cat'), ['color', 'age', 'sex', 'breed']);
});

test('종류를 바꾸면 품종과, 바꾼 종류에게 묻지 않는 조건을 지운다', () => {
  const appearance = {
    color: 'white',
    size: 'small',
    age: 'young',
    sex: 'male',
    breed: '푸들',
  };
  assert.deepEqual(keepForSpecies(appearance, 'dog'), {
    ...appearance,
    breed: '',
  });
  assert.deepEqual(keepForSpecies(appearance, 'cat'), {
    ...appearance,
    breed: '',
    size: '',
  });
});

test('정해진 선택지에 없는 값은 고를 수 없고, 품종은 공고에 따라 달라져 모두 허용한다', () => {
  const canSelect = (name, value) =>
    isSelectable(
      criteriaFor(null).find((criterion) => criterion.name === name),
      value,
    );
  assert.equal(canSelect('color', 'calico'), true);
  assert.equal(canSelect('size', 'middle'), false);
  assert.equal(canSelect('breed', '시바'), true);
});

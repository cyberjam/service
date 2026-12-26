import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import {
  describeSelection,
  listAppearanceCriteria,
  listSpeciesFilters,
} from '../../site/static/js/ui/panel/filterOptions.js';
import {
  createCatalog,
  createRecord,
  createState,
  YEONNAM,
} from './support/fixtures.js';

const catalog = createCatalog([
  createRecord({ breed: '말티즈' }),
  createRecord({ breed: '푸들' }),
  createRecord({ breed: '토이 푸들' }),
  createRecord({ species: 'cat', breed: '한국 고양이' }),
]);

const speciesFilters = (state) =>
  listSpeciesFilters({ catalog, state: createState(state) });
const criteria = (state) =>
  listAppearanceCriteria({ catalog, state: createState(state) });
const breedOptions = (state) =>
  criteria(state).find(({ name }) => name === 'breed').options;

test('종류마다 공고 수를 센다', () => {
  assert.deepEqual(
    speciesFilters().map(({ label, count }) => [label, count]),
    [
      ['전체', 4],
      ['강아지', 3],
      ['고양이', 1],
      ['그 외', 0],
    ],
  );
});

test('전체는 종류와 외형 조건이 모두 없을 때만 선택된 것으로 본다', () => {
  const selectedLabels = (state) =>
    speciesFilters(state)
      .filter(({ isSelected }) => isSelected)
      .map(({ label }) => label);
  assert.deepEqual(selectedLabels(), ['전체']);
  assert.deepEqual(selectedLabels({ appearance: { color: 'white' } }), []);
  assert.deepEqual(selectedLabels({ species: 'cat' }), ['고양이']);
});

test('외형 조건은 정해진 순서로 묻고 고양이에게는 크기를 묻지 않는다', () => {
  const labels = (state) => criteria(state).map(({ label }) => label);
  assert.deepEqual(labels(), ['색상', '크기', '나이', '성별', '품종']);
  assert.deepEqual(labels({ species: 'cat' }), [
    '색상',
    '나이',
    '성별',
    '품종',
  ]);
});

test('품종은 고른 종류에서 공고가 많은 순으로 나열한다', () => {
  assert.deepEqual(breedOptions({ species: 'dog' }), [
    { value: '푸들', label: '푸들', count: 2 },
    { value: '말티즈', label: '말티즈', count: 1 },
  ]);
});

test('고른 품종의 공고가 모두 내려가도 선택은 남긴다', () => {
  const options = breedOptions({ appearance: { breed: '시바' } });
  assert.deepEqual(options.at(-1), { value: '시바', label: '시바' });
});

const messageFor = (name, value, overrides) => {
  const state = createState(overrides);
  const finder = new NoticeFinder(catalog, state);
  return describeSelection({ state, finder }, { name, value });
};

test('전체 보기에서 품종을 고르면 믹스로 등록됐을 수 있다고 알린다', () => {
  assert.equal(messageFor('breed', '푸들'), '믹스로 등록됐을 수도 있어요');
  ['믹스견', '한국 고양이·믹스', '기타', ''].forEach((breed) =>
    assert.equal(messageFor('breed', breed), ''),
  );
  assert.equal(messageFor('color', 'white'), '');
});

test('실종 위치를 지정한 뒤에는 특징이 순서에만 쓰인다고 알린다', () => {
  const place = YEONNAM;
  assert.equal(
    messageFor('color', 'white', { place }),
    '모든 공고를 비슷한 순으로 보여 드려요',
  );
  assert.equal(messageFor('color', 'white', { place, species: 'cat' }), '');
});

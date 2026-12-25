import assert from 'node:assert/strict';
import { test } from 'node:test';

import { placeLabels } from '../../site/static/js/map/labelPlacement.js';

const createLabel = (overrides) => ({
  name: '연남동',
  x: 200,
  y: 200,
  width: 40,
  shifts: [0, 20, -20, 36],
  ...overrides,
});

const positions = (labels, pins = []) =>
  placeLabels(labels, pins).map(({ name, x, y }) => [name, x, y]);

test('겹치지 않는 이름은 제자리에 놓는다', () => {
  const labels = [createLabel(), createLabel({ name: '서교동', x: 300 })];
  assert.deepEqual(positions(labels), [
    ['연남동', 200, 200],
    ['서교동', 300, 200],
  ]);
});

test('먼저 놓은 이름과 겹치면 위아래로 옮긴다', () => {
  const labels = ['연남동', '서교동', '동교동'].map((name) =>
    createLabel({ name }),
  );
  assert.deepEqual(positions(labels), [
    ['연남동', 200, 200],
    ['서교동', 200, 220],
    ['동교동', 200, 180],
  ]);
});

test('핀 사진을 피해 핀 아래로 옮긴다', () => {
  assert.deepEqual(positions([createLabel()], [{ x: 200, y: 205 }]), [
    ['연남동', 200, 220],
  ]);
});

test('옮길 수 없는 이름은 자리가 없으면 뺀다', () => {
  const station = createLabel({
    name: '홍대입구역',
    shifts: [0],
    hasDot: true,
  });
  assert.deepEqual(positions([createLabel(), station]), [['연남동', 200, 200]]);
});

test('역 이름은 점 오른쪽 자리를 차지한다', () => {
  const station = createLabel({
    name: '홍대입구역',
    shifts: [0],
    hasDot: true,
  });
  const onLeft = createLabel({ name: '연희동', x: 160 });
  const onRight = createLabel({ name: '서교동', x: 260 });
  assert.deepEqual(positions([station, onLeft, onRight]), [
    ['홍대입구역', 200, 200],
    ['연희동', 160, 200],
    ['서교동', 260, 220],
  ]);
});

test('가까이 있는 같은 이름은 한 번만 표시한다', () => {
  const near = createLabel({ x: 400 });
  const far = createLabel({ x: 700 });
  assert.deepEqual(positions([createLabel(), near, far]), [
    ['연남동', 200, 200],
    ['연남동', 700, 200],
  ]);
});

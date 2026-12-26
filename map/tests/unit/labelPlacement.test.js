import assert from 'node:assert/strict';
import { test } from 'node:test';

import { placeLabels } from '../../site/static/js/map/labelPlacement.js';

const NO_SHIFT = [{ x: 0, y: 0 }];

const createLabel = (overrides) => ({
  name: '연남동',
  x: 200,
  y: 200,
  width: 40,
  shifts: [0, 20, -20, 36].map((y) => ({ x: 0, y })),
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

test('핀 위에 놓을 수 있는 이름도 빈자리가 있으면 핀을 피한다', () => {
  const city = createLabel({ name: '수원시', canCoverPins: true });
  assert.deepEqual(positions([city], [{ x: 200, y: 205 }]), [
    ['수원시', 200, 220],
  ]);
});

test('핀 위에 놓을 수 있는 이름은 빈자리가 없으면 사진 위에 남긴다', () => {
  const pins = [{ x: 200, y: 225, isGroup: true }];
  const town = createLabel({ shifts: NO_SHIFT });
  const city = { ...town, name: '수원시', canCoverPins: true };
  assert.deepEqual(positions([town, city], pins), [['수원시', 200, 200]]);
});

test('핀 위에 놓을 수 있는 이름도 핀에 적힌 글자는 가리지 않는다', () => {
  const city = createLabel({
    name: '수원시',
    shifts: NO_SHIFT,
    canCoverPins: true,
  });
  const isPlacedOn = (pin) => placeLabels([city], [pin]).length === 1;
  const overCount = { x: 200, y: 250 };
  const overDeadline = { x: 200, y: 210 };
  assert.equal(isPlacedOn({ ...overCount, isGroup: true }), false);
  assert.equal(isPlacedOn({ ...overCount, isGroup: false }), true);
  assert.equal(isPlacedOn({ ...overDeadline, isGroup: true }), true);
  assert.equal(isPlacedOn({ ...overDeadline, isGroup: false }), false);
});

test('옮길 수 없는 이름은 자리가 없으면 뺀다', () => {
  const station = createLabel({
    name: '홍대입구역',
    shifts: NO_SHIFT,
    hasDot: true,
  });
  assert.deepEqual(positions([createLabel(), station]), [['연남동', 200, 200]]);
});

test('역 이름은 점 오른쪽 자리를 차지한다', () => {
  const station = createLabel({
    name: '홍대입구역',
    shifts: NO_SHIFT,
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

test('시·도와 이름이 같은 시도 가까이에 다시 표시하지 않는다', () => {
  const province = createLabel({ name: '세종' });
  const city = createLabel({ name: '세종시', x: 300 });
  assert.deepEqual(positions([province, city]), [['세종', 200, 200]]);
});

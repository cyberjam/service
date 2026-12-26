import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DoubleTap } from '../../site/static/js/map/doubleTap.js';

/** 탭할 때마다 더블 탭으로 판단했는지 차례로 돌려준다 */
const judge = (...taps) => {
  const doubleTap = new DoubleTap();
  return taps.map(([x, y, time]) => doubleTap.record({ x, y, time }));
};

test('가까운 곳을 빠르게 두 번 누르면 더블 탭이다', () => {
  assert.deepEqual(judge([100, 200, 0], [110, 195, 250]), [false, true]);
});

test('느리거나 떨어진 곳을 누르면 따로 누른 것이다', () => {
  assert.deepEqual(judge([100, 200, 0], [100, 200, 900]), [false, false]);
  assert.deepEqual(judge([100, 200, 0], [160, 200, 250]), [false, false]);
});

test('세 번째 탭은 새로 센다', () => {
  const taps = [0, 200, 400, 600].map((time) => [100, 200, time]);
  assert.deepEqual(judge(...taps), [false, true, false, true]);
});

test('탭한 자리를 곧바로 다시 누르기 시작하면 두 번째 탭이다', () => {
  const doubleTap = new DoubleTap();
  const press = { x: 105, y: 205, time: 200 };
  assert.equal(doubleTap.isSecondPress(press), false);
  doubleTap.record({ x: 100, y: 200, time: 0 });
  assert.equal(doubleTap.isSecondPress(press), true);
  assert.equal(doubleTap.isSecondPress({ ...press, x: 160 }), false);
  assert.equal(doubleTap.isSecondPress({ ...press, time: 400 }), false);
});

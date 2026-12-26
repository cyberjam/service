import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  hasMoved,
  isDownward,
  isPulledEnough,
  isReversed,
} from '../../site/static/js/ui/sheet/pullDistance.js';

const START = { x: 200, y: 300 };
const movedBy = (moveX, moveY) => ({ x: START.x + moveX, y: START.y + moveY });

/** 카드의 높이와 비슷하게 */
const height = 480;

test('누르면서 조금 움직인 것은 쓸어내린 것으로 보지 않는다', () => {
  assert.equal(hasMoved(START, movedBy(3, 5)), false);
  assert.equal(hasMoved(START, movedBy(0, 12)), true);
});

test('위로 스크롤하거나 옆으로 스와이프하는 것과 구분한다', () => {
  assert.equal(isDownward(START, movedBy(10, 30)), true);
  assert.equal(isDownward(START, movedBy(30, 10)), false);
  assert.equal(isDownward(START, movedBy(0, -30)), false);
});

test('천천히 내리면 높이의 4분의 1을 넘어야 닫는다', () => {
  const durationMs = 1000;
  assert.equal(isPulledEnough({ distance: 110, durationMs, height }), false);
  assert.equal(isPulledEnough({ distance: 130, durationMs, height }), true);
});

test('빠르게 쓸어내리면 조금만 내려도 닫지만, 스친 정도로는 닫지 않는다', () => {
  const durationMs = 50;
  assert.equal(isPulledEnough({ distance: 60, durationMs, height }), true);
  assert.equal(isPulledEnough({ distance: 30, durationMs, height }), false);
});

test('위로 되돌리는 중에 놓은 것을 구분한다', () => {
  assert.equal(isReversed({ distance: 180, maxDistance: 300 }), true);
  assert.equal(isReversed({ distance: 297, maxDistance: 300 }), false);
});

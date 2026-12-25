import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DIRECTION } from '../../site/static/js/domain/reviewSession.js';
import {
  listenToSwipe,
  swipeDirection,
} from '../../site/static/js/ui/sheet/swipe.js';

const { PREVIOUS, NEXT } = DIRECTION;
const START = { x: 200, y: 400 };

const moveBy = (x, y) => ({ x: START.x + x, y: START.y + y });

/** 브라우저의 touchstart, touchend 이벤트를 흉내 낸다 */
const touch = (type, { x, y }, touchCount = 1) => {
  const point = { clientX: x, clientY: y };
  return Object.assign(new Event(type), {
    touches: Array.from({ length: touchCount }, () => point),
    changedTouches: [point],
  });
};

const createSwipeArea = (allowedDirections) => {
  const node = new EventTarget();
  const swipes = [];
  listenToSwipe(node, {
    allowedDirections,
    onSwipe: (direction) => swipes.push(direction),
  });
  return { node, swipes };
};

test('왼쪽으로 스와이프하면 다음, 오른쪽이면 이전이다', () => {
  assert.equal(swipeDirection(START, moveBy(-80, 10)), NEXT);
  assert.equal(swipeDirection(START, moveBy(80, -10)), PREVIOUS);
});

test('짧은 이동과 세로 스크롤은 스와이프로 보지 않는다', () => {
  assert.equal(swipeDirection(START, moveBy(-56, 0)), null);
  assert.equal(swipeDirection(START, moveBy(-80, 60)), null);
  assert.equal(swipeDirection(START, moveBy(0, 300)), null);
});

test('터치를 시작할 때 허용된 방향만 알린다', () => {
  let allowed = [NEXT];
  const { node, swipes } = createSwipeArea(() => allowed);
  node.dispatchEvent(touch('touchstart', START));
  allowed = [];
  node.dispatchEvent(touch('touchend', moveBy(-80, 0)));
  node.dispatchEvent(touch('touchstart', START));
  node.dispatchEvent(touch('touchend', moveBy(-80, 0)));
  assert.deepEqual(swipes, [NEXT]);
});

test('두 손가락 제스처는 무시한다', () => {
  const { node, swipes } = createSwipeArea(() => [PREVIOUS, NEXT]);
  node.dispatchEvent(touch('touchstart', START, 2));
  node.dispatchEvent(touch('touchend', moveBy(-120, 0)));
  assert.deepEqual(swipes, []);
});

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

/** 브라우저의 touchstart, touchmove, touchend 이벤트를 흉내 낸다 */
const touch = (type, { x, y }, touchCount = 1) => {
  const point = { clientX: x, clientY: y };
  return Object.assign(new Event(type, { cancelable: true }), {
    touches: Array.from({ length: touchCount }, () => point),
    changedTouches: [point],
  });
};

const createSwipeArea = (allowedDirections, { isScroller = false } = {}) => {
  const node = Object.assign(new EventTarget(), { contains: () => true });
  const swipes = [];
  listenToSwipe(node, {
    allowedDirections,
    scrollsSideways: () => isScroller,
    onSwipe: (direction) => swipes.push(direction),
  });
  return { node, swipes };
};

/** 터치한 채 옮기고, 브라우저의 스크롤을 막았는지 돌려준다 */
const dragTo = (node, position) => {
  const event = touch('touchmove', position);
  node.dispatchEvent(event);
  return event.defaultPrevented;
};

test('왼쪽으로 스와이프하면 다음, 오른쪽이면 이전이다', () => {
  assert.equal(swipeDirection(START, moveBy(-80, 10)), NEXT);
  assert.equal(swipeDirection(START, moveBy(80, -10)), PREVIOUS);
});

test('짧거나 비스듬한 스와이프도 인식한다', () => {
  assert.equal(swipeDirection(START, moveBy(-40, 0)), NEXT);
  assert.equal(swipeDirection(START, moveBy(-60, 45)), NEXT);
});

test('더 짧은 이동과 세로 스크롤은 스와이프로 보지 않는다', () => {
  assert.equal(swipeDirection(START, moveBy(-39, 0)), null);
  assert.equal(swipeDirection(START, moveBy(-60, 60)), null);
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

test('세로로 스크롤하다가 옆에서 손을 떼면 스와이프로 보지 않는다', () => {
  const { node, swipes } = createSwipeArea(() => [PREVIOUS, NEXT]);
  node.dispatchEvent(touch('touchstart', START));
  dragTo(node, moveBy(-10, -120));
  dragTo(node, moveBy(-55, -10));
  node.dispatchEvent(touch('touchend', moveBy(-55, -10)));
  assert.deepEqual(swipes, []);
});

test('가로로 움직이는 동안에만 브라우저의 스크롤을 막는다', () => {
  const { node } = createSwipeArea(() => [NEXT]);
  node.dispatchEvent(touch('touchstart', START));
  assert.equal(dragTo(node, moveBy(-3, 0)), false);
  assert.equal(dragTo(node, moveBy(-30, 5)), true);
  node.dispatchEvent(touch('touchstart', START));
  assert.equal(dragTo(node, moveBy(-5, 30)), false);
});

test('좌우로 스크롤되는 사진과 스와이프할 수 없는 곳에서는 스크롤을 막지 않는다', () => {
  const photo = createSwipeArea(() => [NEXT], { isScroller: true });
  const buttons = createSwipeArea(() => []);
  [photo, buttons].forEach(({ node }) => {
    node.dispatchEvent(touch('touchstart', START));
    assert.equal(dragTo(node, moveBy(-30, 5)), false);
  });
});

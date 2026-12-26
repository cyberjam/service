import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LongPress } from '../../site/static/js/map/longPress.js';

const START = { x: 100, y: 200, time: 5000 };

const beginPress = () => {
  const press = new LongPress();
  press.begin(START);
  return press;
};

test('0.6초 이상 누르고 있다가 손을 떼면 길게 누르기로 본다', () => {
  assert.equal(beginPress().isCompletedAt(5599), false);
  assert.equal(beginPress().isCompletedAt(5600), true);
});

test('누르는 동안 손가락이 10px 넘게 움직이면 제자리로 돌아와도 길게 누르기가 아니다', () => {
  const shaken = beginPress();
  shaken.move({ x: 106, y: 208 });
  assert.equal(shaken.isCompletedAt(6000), true);

  const dragged = beginPress();
  dragged.move({ x: 100, y: 211 });
  dragged.move(START);
  assert.equal(dragged.isCompletedAt(6000), false);
});

test('다른 손가락이 닿으면 손을 떼고 다시 누를 때까지 길게 누르기가 아니다', () => {
  const press = beginPress();
  press.cancel();
  press.move(START);
  assert.equal(press.isCompletedAt(6000), false);

  press.begin({ ...START, time: 7000 });
  assert.equal(press.isCompletedAt(7600), true);
});

test('빠르게 이어진 탭은 손을 뗀 것이 늦게 전달돼도 길게 누르기로 보지 않는다', () => {
  const press = beginPress();
  assert.equal(press.isCompletedAt(5060), false);
  press.begin({ ...START, time: 5200 });
  assert.equal(press.isCompletedAt(6100), false);

  press.begin({ ...START, time: 6400 });
  assert.equal(press.isCompletedAt(7000), true);
});

test('브라우저가 길게 누르기로 판단했으면 시간이나 앞의 탭과 관계없이 따른다', () => {
  const press = beginPress();
  press.isCompletedAt(5060);
  press.begin({ ...START, time: 5200 });
  press.recognize();
  assert.equal(press.isCompletedAt(5700), true);

  press.begin({ ...START, time: 8000 });
  assert.equal(press.isCompletedAt(8100), false);
});

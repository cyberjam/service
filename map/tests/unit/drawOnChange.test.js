import assert from 'node:assert/strict';
import { test } from 'node:test';

import { drawOnChange } from '../../site/static/js/ui/drawOnChange.js';

/** 그리기를 요청한 내용 가운데 실제로 그린 것만 모은다 */
const drawAll = (contents, toKey) => {
  const drawn = [];
  const draw = drawOnChange((content) => drawn.push(content), toKey);
  contents.forEach((content) => draw(content));
  return drawn;
};

test('직전과 내용이 같으면 다시 그리지 않는다', () => {
  const play = { label: '2주' };
  const stop = { label: '정지' };
  assert.deepEqual(drawAll([play, { ...play }, stop, stop, play]), [
    play,
    stop,
    play,
  ]);
});

test('비교할 값을 따로 정할 수 있다', () => {
  const before = { id: 'a', photo: '받는 중' };
  const after = { id: 'a', photo: '받음' };
  const toId = ({ id }) => id;
  assert.deepEqual(drawAll([before, after], toId), [before]);
});

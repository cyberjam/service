import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  countsAsAfterLoss,
  earliestFoundDay,
  isMisdated,
} from '../../site/static/js/domain/foundDay.js';

test('실종 전날 발견분까지 실종된 뒤에 발견한 것으로 본다', () => {
  assert.equal(earliestFoundDay('20261201'), '20261130');
  assert.deepEqual([1, 0, -1, -2].map(countsAsAfterLoss), [
    true,
    true,
    true,
    false,
  ]);
});

test('실종일보다 이르지만 포함하는 발견일만 잘못 적은 것으로 본다', () => {
  assert.deepEqual([1, 0, -1, -2].map(isMisdated), [false, false, true, false]);
});

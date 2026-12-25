import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { listLostDayOptions } from '../../site/static/js/ui/panel/lostDayOptions.js';
import { freezeToday, TODAY } from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const COLLECTED = { firstDay: '20261125', lastDay: TODAY };

test('오늘부터 수집 범위 일주일 전까지 고를 수 있다', () => {
  const labels = listLostDayOptions(COLLECTED, '').map(({ label }) => label);
  assert.deepEqual(labels.slice(0, 5), [
    '실종일 미지정',
    '12월 25일 (오늘)',
    '12월 24일 (어제)',
    '12월 23일 (그저께)',
    '12월 22일',
  ]);
  assert.equal(labels.at(-1), '11월 18일');
});

test('마지막 수집 뒤에 날짜가 바뀌어도 오늘을 고를 수 있다', () => {
  const collected = { ...COLLECTED, lastDay: '20261224' };
  const [, latest] = listLostDayOptions(collected, '');
  assert.deepEqual(latest, { value: TODAY, label: '12월 25일 (오늘)' });
});

test('목록보다 오래된 실종일이 지정돼 있으면 끝에 더한다', () => {
  const daysFor = (lostDay) =>
    listLostDayOptions(COLLECTED, lostDay).map(({ value }) => value);
  assert.equal(daysFor('20261101').at(-1), '20261101');
  assert.deepEqual(daysFor('20261220'), daysFor(''));
});

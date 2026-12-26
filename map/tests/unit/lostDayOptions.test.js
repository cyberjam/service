import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import {
  listLostDayOptions,
  lostDayLabel,
} from '../../site/static/js/ui/panel/lostDayOptions.js';
import { freezeToday, TODAY } from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const COLLECTED = { firstDay: '20261125', lastDay: TODAY };

test('오늘부터 수집 범위 일주일 전까지 하루씩, 그 이전은 하나로 묶어 나열한다', () => {
  const labels = listLostDayOptions(COLLECTED, '').map(({ label }) => label);
  assert.deepEqual(labels.slice(0, 5), [
    '실종일 미지정',
    '12월 25일 (오늘)',
    '12월 24일 (어제)',
    '12월 23일 (그저께)',
    '12월 22일',
  ]);
  assert.deepEqual(labels.slice(-2), ['11월 18일', '11월 17일 이전']);
});

test('마지막 수집 뒤에 날짜가 바뀌어도 오늘을 고를 수 있다', () => {
  const collected = { ...COLLECTED, lastDay: '20261224' };
  const [, latest] = listLostDayOptions(collected, '');
  assert.deepEqual(latest, { value: TODAY, label: '12월 25일 (오늘)' });
});

test('목록보다 오래된 실종일이 지정돼 있으면 마지막 항목이 그 날짜다', () => {
  const lastOptionFor = (lostDay) =>
    listLostDayOptions(COLLECTED, lostDay).at(-1);
  assert.equal(lastOptionFor('').value, '20261117');
  assert.equal(lastOptionFor('20261220').value, '20261117');
  assert.deepEqual(lastOptionFor('20261101'), {
    value: '20261101',
    label: '11월 1일 이전',
  });
});

test('버튼에는 지정한 실종일을 짧게 적는다', () => {
  assert.equal(lostDayLabel(COLLECTED, ''), '실종일');
  assert.equal(lostDayLabel(COLLECTED, '20261118'), '11/18 실종');
  assert.equal(lostDayLabel(COLLECTED, '20261117'), '11/17 이전 실종');
});

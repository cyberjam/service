import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';

import {
  addDays,
  dayRange,
  daysBetween,
  formatMonthDay,
  formatShortDay,
  hoursSince,
  today,
} from '../../site/static/js/domain/dates.js';

afterEach(() => mock.timers.reset());

const setClock = (timestamp) =>
  mock.timers.enable({ apis: ['Date'], now: Date.parse(timestamp) });

test('오늘은 기기 시간대와 무관하게 한국 날짜다', () => {
  setClock('2026-12-24T14:59:00Z');
  assert.equal(today(), '20261224');
  mock.timers.setTime(Date.parse('2026-12-24T15:00:00Z'));
  assert.equal(today(), '20261225');
});

test('날짜 계산은 월과 연도를 넘어간다', () => {
  assert.equal(addDays('20261231', 1), '20270101');
  assert.equal(addDays('20270301', -1), '20270228');
  assert.equal(daysBetween('20261225', '20270102'), 8);
  assert.equal(daysBetween('20261225', '20261224'), -1);
  assert.deepEqual(dayRange('20261230', '20270101'), [
    '20261230',
    '20261231',
    '20270101',
  ]);
  assert.deepEqual(dayRange('20270101', '20261230'), []);
});

test('날짜 표기에는 앞자리 0을 붙이지 않는다', () => {
  assert.equal(formatMonthDay('20260105'), '1월 5일');
  assert.equal(formatShortDay('20260105'), '1/5');
});

test('수집 시각은 한국 시간으로 해석한다', () => {
  setClock('2026-12-25T12:00:00Z');
  assert.equal(hoursSince('2026-12-25 07:30'), 13.5);
});

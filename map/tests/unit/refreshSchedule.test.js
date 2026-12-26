import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { REFRESH_SCHEDULE } from '../../site/static/js/config.js';
import {
  describeFirstRefresh,
  describeSchedule,
  staleAfterHours,
} from '../../site/static/js/domain/refreshSchedule.js';

const TIMER = new URL(
  '../../../.github/workflows/map-timer.yml',
  import.meta.url,
);

const EVERY_THREE_HOURS = { firstHour: 6, lastHour: 21, intervalHours: 3 };

test('화면에서 안내하는 갱신 시간대는 타이머의 설정과 같다', () => {
  const timer = readFileSync(TIMER, 'utf8');
  const readHour = (name) => Number(timer.match(`${name}: (\\d+)`)[1]);
  assert.equal(REFRESH_SCHEDULE.firstHour, readHour('FIRST_HOUR'));
  assert.equal(REFRESH_SCHEDULE.lastHour, readHour('LAST_HOUR'));
});

test('갱신 시각을 오전과 오후로 나눠 적는다', () => {
  assert.equal(
    describeSchedule(EVERY_THREE_HOURS),
    '매일 오전 6시부터 오후 9시까지 약 3시간마다',
  );
});

test('첫 갱신 시간대가 정오를 지나면 오전과 오후를 모두 적는다', () => {
  const describeFrom = (firstHour) =>
    describeFirstRefresh({ firstHour, intervalHours: 2 });
  assert.deepEqual([7, 10, 11, 12].map(describeFrom), [
    '오전 7~9시',
    '오전 10시~오후 12시',
    '오전 11시~오후 1시',
    '오후 12~2시',
  ]);
});

test('밤에 쉬는 9시간에 두 번 거른 6시간까지는 지연으로 보지 않는다', () => {
  assert.equal(staleAfterHours(EVERY_THREE_HOURS), 15);
});

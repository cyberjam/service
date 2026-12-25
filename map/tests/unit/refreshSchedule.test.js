import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { REFRESH_SCHEDULE } from '../../site/static/js/config.js';
import {
  describeSchedule,
  staleAfterHours,
} from '../../site/static/js/domain/refreshSchedule.js';

const WORKFLOW = new URL('../../../.github/workflows/map.yml', import.meta.url);
const HOURLY_CRON = /cron: '\d+ (\d+)-(\d+)\/(\d+) \* \* \*'/;

const EVERY_THREE_HOURS = { firstHour: 6, lastHour: 21, intervalHours: 3 };

test('화면에서 안내하는 갱신 시각은 워크플로의 예약 시각과 같다', () => {
  const [, start, end, intervalHours] = readFileSync(WORKFLOW, 'utf8')
    .match(HOURLY_CRON)
    .map(Number);
  assert.deepEqual(REFRESH_SCHEDULE, {
    firstHour: start,
    lastHour: end - ((end - start) % intervalHours),
    intervalHours,
  });
});

test('갱신 시각을 오전과 오후로 나눠 적는다', () => {
  assert.equal(
    describeSchedule(EVERY_THREE_HOURS),
    '매일 오전 6시부터 오후 9시까지 약 3시간마다',
  );
});

test('밤에 쉬는 9시간에 두 번 거른 6시간까지는 지연으로 보지 않는다', () => {
  assert.equal(staleAfterHours(EVERY_THREE_HOURS), 15);
});

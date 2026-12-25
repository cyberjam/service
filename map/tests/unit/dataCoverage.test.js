import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { DataCoverage } from '../../site/static/js/domain/dataCoverage.js';
import { freezeToday } from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const META = {
  collectedAt: '2026-12-25 09:17',
  firstDay: '20261125',
  lastDay: '20261225',
};
const coverage = (lostDay = '', meta = {}) =>
  new DataCoverage({ ...META, ...meta }, lostDay);

test('수집 시각을 문구로 바꾼다', () => {
  assert.equal(coverage().collectedText, '12월 25일 09:17');
  assert.equal(coverage().collectedTime, '09:17');
});

test('밤새 갱신하지 않은 것은 정상, 하루 넘게 갱신하지 않으면 지연으로 본다', () => {
  const isStaleAt = (collectedAt) => coverage('', { collectedAt }).isStale;
  assert.equal(isStaleAt('2026-12-24 21:17'), false);
  assert.equal(isStaleAt('2026-12-23 21:17'), true);
});

test('수집 범위보다 먼저 실종됐으면 볼 수 없는 기간을 알려 준다', () => {
  assert.equal(coverage('20261120').missingPeriod, '11월 20일~11월 24일');
  assert.equal(coverage('20261124').missingPeriod, '11월 24일');
  assert.equal(coverage('20261125').missingPeriod, '');
  assert.equal(coverage('').missingPeriod, '');
});

test('실종일과 오늘의 관계를 구분한다', () => {
  assert.equal(coverage('20261224').isJustLost, true);
  assert.equal(coverage('20261223').isJustLost, false);
  assert.equal(coverage('').isJustLost, false);
  assert.equal(coverage('20261220').daysSinceLost, 5);
  assert.equal(coverage('').daysSinceLost, null);
});

test('마지막 수집일 다음 날 실종되면 아직 공고가 있을 수 없다', () => {
  const yesterdayData = { lastDay: '20261224' };
  assert.equal(coverage('20261225', yesterdayData).isLostAfterCollection, true);
  assert.equal(
    coverage('20261224', yesterdayData).isLostAfterCollection,
    false,
  );
  assert.equal(coverage('', yesterdayData).isLostAfterCollection, false);
});

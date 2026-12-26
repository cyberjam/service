import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import {
  listLostDayOptions,
  lostDayLabel,
  lostDayValue,
} from '../../site/static/js/ui/panel/lostDayOptions.js';
import { createState, freezeToday, TODAY } from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const COLLECTED = { firstDay: '20261125', lastDay: TODAY };

const listOptions = (conditions, collected = COLLECTED) =>
  listLostDayOptions(collected, createState(conditions));

/** 마지막 두 선택지의 이름 */
const lastLabels = (conditions) =>
  listOptions(conditions)
    .slice(-2)
    .map(({ label }) => label);

test('오늘부터 수집 범위 일주일 전까지 하루씩, 그 이전은 하나로 묶어 나열한다', () => {
  const labels = listOptions().map(({ label }) => label);
  assert.deepEqual(labels.slice(0, 5), [
    '실종일 미지정',
    '12월 25일 (오늘)',
    '12월 24일 (어제)',
    '12월 23일 (그저께)',
    '12월 22일',
  ]);
  assert.deepEqual(lastLabels(), ['11월 18일', '11월 17일 이전']);
});

test('마지막 수집 뒤에 날짜가 바뀌어도 오늘을 고를 수 있다', () => {
  const [, latest] = listOptions({}, { ...COLLECTED, lastDay: '20261224' });
  assert.equal(latest.lostDay, TODAY);
  assert.equal(latest.label, '12월 25일 (오늘)');
});

test('링크로 받은 실종일이 목록보다 오래됐으면 그 날짜를 따로 나열한다', () => {
  assert.deepEqual(lastLabels({ lostDay: '20261101' }), [
    '11월 1일',
    '11월 17일 이전',
  ]);
  assert.deepEqual(lastLabels({ lostDay: '20261118' }), [
    '11월 18일',
    '11월 17일 이전',
  ]);
});

test('이전으로 지정한 날짜는 목록의 첫날이 바뀌어도 유지한다', () => {
  const earlier = { lostDay: '20261110', isLostEarlier: true };
  assert.deepEqual(lastLabels(earlier), ['11월 18일', '11월 10일 이전']);
});

test('같은 날짜여도 그날 하루와 그날 이전은 다른 선택지다', () => {
  const conditions = { lostDay: '20261117' };
  const [exact, earlier] = listOptions(conditions).slice(-2);
  assert.deepEqual([exact.lostDay, exact.isLostEarlier], ['20261117', false]);
  assert.deepEqual(
    [earlier.lostDay, earlier.isLostEarlier],
    ['20261117', true],
  );
  assert.equal(lostDayValue(createState(conditions)), exact.value);
  assert.notEqual(exact.value, earlier.value);
});

test('버튼에는 지정한 실종일을 짧게 적는다', () => {
  const labelFor = (conditions) => lostDayLabel(createState(conditions));
  assert.equal(labelFor(), '실종일');
  assert.equal(labelFor({ lostDay: '20261118' }), '11/18 실종');
  assert.equal(
    labelFor({ lostDay: '20261117', isLostEarlier: true }),
    '11/17 이전 실종',
  );
});

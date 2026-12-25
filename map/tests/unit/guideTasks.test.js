import assert from 'node:assert/strict';
import { test } from 'node:test';

import { REFRESH_SCHEDULE_TEXT } from '../../site/static/js/domain/refreshSchedule.js';
import {
  describeFieldSearch,
  describeLossReport,
  describeRecheck,
} from '../../site/static/js/ui/sheet/guideTasks.js';
import { createSituation } from './support/guideSituation.js';

test('고양이는 이동 거리가 짧아 건물 내부와 주변부터 수색하게 한다', () => {
  const titleFor = (species) => describeFieldSearch({ species }).title;
  assert.equal(titleFor('cat'), '건물 내부와 주변 수색');
  assert.equal(titleFor('dog'), '실종 지점 주변 수색');
  assert.equal(titleFor(null), '실종 지점 주변 수색');
});

test('분실신고 기한이 지났으면 지금이라도 신고하도록 안내한다', () => {
  const overdue = /10일이 지났어도 지금 신고하세요/;
  const textAfter = (daysSinceLost) =>
    describeLossReport({ daysSinceLost }).text;
  assert.match(textAfter(10), overdue);
  assert.doesNotMatch(textAfter(9), overdue);
  assert.doesNotMatch(textAfter(null), overdue);
});

test('재확인 항목은 갱신 주기와 다시 방문하는 방법을 안내한다', () => {
  const { text } = describeRecheck(createSituation());
  assert.ok(text.includes(`${REFRESH_SCHEDULE_TEXT} 갱신돼요`));
  assert.match(text, /북마크하거나 홈 화면에 추가하면/);
});

test('공식 사이트 링크는 위쪽 버튼에 없을 때만 넣는다', () => {
  const labelsFor = (changes) =>
    describeRecheck(createSituation(changes)).links.map(({ label }) => label);
  assert.deepEqual(labelsFor(), ['공식 사이트 열기']);
  assert.deepEqual(labelsFor({ isStale: true }), []);
  assert.deepEqual(labelsFor({ missingPeriod: '11월 24일' }), []);
});

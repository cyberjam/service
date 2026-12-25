import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  describeClosedNotices,
  describeOutcome,
} from '../../site/static/js/ui/sheet/guideClosedText.js';
import { createSituation } from './support/guideSituation.js';

const createClosedNotice = (changes) => ({
  foundDay: '20261218',
  placeLabel: '연남동',
  outcome: 'released',
  ...changes,
});

test('보호 종료 동물은 사유별로 집계하고 모두 반환됐으면 한 문장으로 알린다', () => {
  const summaryOf = (outcomes) =>
    describeClosedNotices(
      outcomes.map((outcome) => createClosedNotice({ outcome })),
      createSituation(),
    );
  assert.equal(
    summaryOf(['died', 'returned', 'adopted', 'returned']),
    '12월 17일 이후 인근에서 발견되어 보호가 종료된 강아지 4마리: 반환 2마리, 입양 1마리, 보호 중 사망 1마리',
  );
  assert.equal(
    summaryOf(['returned', 'returned']),
    '12월 17일 이후 인근에서 발견되어 보호가 종료된 강아지 2마리는 모두 소유자에게 반환됐어요.',
  );
});

test('발견일, 발견 위치, 종료 사유를 적는다', () => {
  assert.equal(
    describeOutcome(createClosedNotice()),
    '12월 18일 연남동 인근 발견 · 발견 장소 인근에 방사됐어요',
  );
});

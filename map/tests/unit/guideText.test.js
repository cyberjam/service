import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FIRST_REFRESH_TEXT } from '../../site/static/js/domain/refreshSchedule.js';
import { STAGE } from '../../site/static/js/ui/sheet/guideSituation.js';
import {
  guideLead,
  guideNotes,
  guideTitle,
} from '../../site/static/js/ui/sheet/guideText.js';
import { createSituation } from './support/guideSituation.js';

const headlineOf = (changes) => {
  const situation = createSituation(changes);
  return [guideTitle(situation), guideLead(situation)];
};

test('단계에 따라 제목과 첫 문장이 달라진다', () => {
  assert.deepEqual(headlineOf({ stage: STAGE.NOT_COLLECTED }), [
    '실종일 공고는 아직 없어요',
    `당일 공고는 ${FIRST_REFRESH_TEXT}부터 반영돼요. (12월 25일 09:17 기준)`,
  ]);
  const delayed = { stage: STAGE.NOT_COLLECTED, isStale: true };
  assert.equal(
    guideLead(createSituation(delayed)),
    '12월 25일 09:17 기준 데이터예요. 이후 공고는 다음 갱신 때 반영돼요.',
  );
  assert.deepEqual(
    headlineOf({ stage: STAGE.UNANSWERED, unansweredCount: 5 }),
    [
      '실종 대응 방법',
      '연남동 반경 10km 안에 확인하지 않은 강아지가 5마리 있어요.',
    ],
  );
  assert.deepEqual(headlineOf(), [
    '확인 완료',
    '연남동 반경 10km 내 강아지 3마리를 모두 확인했어요.',
  ]);
});

test('검색 결과가 없으면 언제 발견된 동물까지 찾았는지 알린다', () => {
  const stage = STAGE.NO_RESULTS;
  assert.deepEqual(headlineOf({ stage }), [
    '검색 결과 없음',
    '연남동 반경 10km 내에 12월 17일 이후 발견되어 보호 중인 강아지가 없어요. (12월 25일 09:17 기준)',
  ]);
  assert.deepEqual(headlineOf({ stage, animal: '동물', hasLostDay: false }), [
    '검색 결과 없음',
    '연남동 반경 10km 내 보호 중인 동물이 없어요. (12월 25일 09:17 기준)',
  ]);
});

test('위치가 불명확한 공고를 확인했으면 그 수를 함께 알린다', () => {
  assert.deepEqual(headlineOf({ vagueAnsweredCount: 2 }), [
    '확인 완료',
    '연남동 반경 10km 내 강아지 3마리를 모두 확인했어요. (정확한 위치를 모르는 2마리 포함)',
  ]);
});

test('데이터에 없는 기간과 갱신 지연은 해당할 때만 알린다', () => {
  const advice = '보호소 입소 전이거나 시민이 임시보호 중일 수 있어요.';
  assert.deepEqual(guideNotes(createSituation()), [advice]);
  assert.deepEqual(guideNotes(createSituation({ hasLostDay: false })), [
    '11월 25일 이후에 발견된 동물만 있어요. 실종일이 그 이전이면 공식 사이트에서 조회하세요.',
    advice,
  ]);
  assert.deepEqual(
    guideNotes(
      createSituation({ missingPeriod: '11월 24일 이전', isStale: true }),
    ),
    [
      '11월 24일 이전에 발견된 동물은 데이터에 없어요. 공식 사이트에서 반드시 조회하세요.',
      '갱신이 지연되고 있어요. 12월 25일 09:17 이후 공고는 공식 사이트에서 확인하세요.',
      advice,
    ],
  );
});

test('우리 아이 후보가 있으면 연락을, 실종 직후면 수색을 먼저 권한다', () => {
  const adviceFor = (changes) => guideNotes(createSituation(changes)).at(-1);
  assert.match(adviceFor({ candidateCount: 2 }), /2건 있어요. 보호소에 먼저/);
  assert.match(
    adviceFor({ isFieldSearchFirst: true }),
    /주변 수색을 우선하세요/,
  );
  assert.equal(
    adviceFor({ stage: STAGE.UNANSWERED, unansweredCount: 5 }),
    '남은 공고를 확인하면서 아래 순서대로 대응하세요.',
  );
});

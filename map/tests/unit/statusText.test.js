import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { DataCoverage } from '../../site/static/js/domain/dataCoverage.js';
import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import { FIRST_REFRESH_TEXT } from '../../site/static/js/domain/refreshSchedule.js';
import { VERDICT } from '../../site/static/js/domain/verdict.js';
import {
  candidateLabel,
  heldLabel,
  leadText,
  missingConditionText,
  nearbyStatus,
  nextActions,
  shortHeldLabel,
  summarizeNearby,
} from '../../site/static/js/ui/panel/statusText.js';
import {
  createCatalog,
  createRecord,
  createState,
  freezeToday,
  TODAY,
  YEONNAM,
} from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const META = {
  collectedAt: '2026-12-25 09:17',
  firstDay: '20261125',
  lastDay: TODAY,
};
const LAST_NIGHT = { collectedAt: '2026-12-24 21:17', lastDay: '20261224' };
const DELAYED = { collectedAt: '2026-12-24 08:36', lastDay: '20261224' };

/** 확인할 공고가 12건 있고 따로 알릴 일은 없는 상황에서 시작한다 */
const statusOf = ({ lostDay = '', meta = {}, ...facts } = {}) =>
  nearbyStatus({
    expandedFromKm: 0,
    lostDay,
    firstDay: META.firstDay,
    coverage: new DataCoverage({ ...META, ...meta }, lostDay),
    unansweredCount: 12,
    newCount: 0,
    urgentCount: 0,
    answeredCount: 0,
    isTooEarly: false,
    hasNoNews: false,
    ...facts,
  });

test('따로 알릴 일이 없으면 기준 시각만 적는다', () => {
  assert.equal(statusOf(), '09:17 기준');
});

test('신규와 공고 종료 임박을 먼저 알린다', () => {
  assert.equal(
    statusOf({ newCount: 3, urgentCount: 2 }),
    '신규 3마리 · 공고 종료 임박 2마리 · 09:17 기준',
  );
});

test('다시 방문했는데 신규 공고가 없으면 없다고 알린다', () => {
  const status = '지난 방문 이후 신규 없음 · 09:17 기준';
  assert.equal(statusOf({ hasNoNews: true }), status);
});

test('반경을 자동으로 넓혔으면 이유를 알린다', () => {
  assert.equal(
    statusOf({ expandedFromKm: 5 }),
    '5km 내 결과가 없어 반경 확대 · 09:17 기준',
  );
});

test('두 줄을 넘기는 내용은 뺀다', () => {
  const lostDay = '20261120';
  assert.equal(
    statusOf({ lostDay, newCount: 3, urgentCount: 2, expandedFromKm: 5 }),
    '신규 3마리 · 11월 24일 이전 공고는 미포함 · 공고 종료 임박 2마리',
  );
});

test('갱신이 지연되면 언제 데이터인지 날짜까지 적는다', () => {
  assert.equal(statusOf({ meta: DELAYED }), '갱신 지연 · 12월 24일 08:36 기준');
});

test('마지막 수집 이후에 실종됐으면 공고가 언제 반영되는지 알린다', () => {
  assert.equal(
    statusOf({ lostDay: TODAY, meta: LAST_NIGHT, urgentCount: 2 }),
    `당일 공고는 ${FIRST_REFRESH_TEXT}부터 반영돼요`,
  );
  assert.equal(
    statusOf({ lostDay: TODAY, meta: DELAYED }),
    '갱신 지연 · 12월 24일 08:36 기준 · 이후 공고는 다음 갱신 때 반영돼요',
  );
});

test('실종 직후에는 아직 공고가 없을 수 있다고 알린다', () => {
  const status = '실종 직후라 아직 공고가 없을 수 있어요 · 09:17 기준';
  assert.equal(statusOf({ isTooEarly: true }), status);
  assert.equal(statusOf({ isTooEarly: true, unansweredCount: 0 }), status);
});

test('확인할 공고가 없으면 이유를 먼저 알린다', () => {
  const emptyStatus = (facts) => statusOf({ unansweredCount: 0, ...facts });
  assert.equal(
    emptyStatus({ answeredCount: 7, expandedFromKm: 5 }),
    '7마리 확인 완료 · 09:17 기준',
  );
  assert.equal(
    emptyStatus({ lostDay: '20261220' }),
    '12월 19일 이후 발견되어 보호 중인 동물 없음 · 09:17 기준',
  );
  assert.equal(
    emptyStatus(),
    '11월 25일 이후 발견되어 보호 중인 동물 없음 · 09:17 기준',
  );
});

const summarize = (records, overrides) => {
  const catalog = createCatalog(records);
  const state = createState({ place: YEONNAM, ...overrides });
  return summarizeNearby({
    state,
    catalog,
    finder: new NoticeFinder(catalog, state),
    coverage: new DataCoverage(catalog.meta, state.lostDay),
    hasNoNews: false,
  });
};

test('주변 현황은 응답하지 않은 공고를 기준으로 센다', () => {
  const noticeEnd = '20261226';
  const known = createRecord();
  const endingSoon = createRecord({ noticeEnd });
  const rejected = createRecord({ noticeEnd });
  const farAway = createRecord({ northKm: 30 });
  const summary = summarize([known, endingSoon, rejected, farAway], {
    radiusKm: 5,
    verdicts: { [rejected.id]: VERDICT.REJECTED },
    knownNoticeIds: [known.id, rejected.id],
  });
  assert.equal(summary.unansweredCount, 2);
  assert.equal(summary.newCount, 1);
  assert.equal(summary.urgentCount, 1);
  assert.equal(summary.answeredCount, 1);
});

test('실종 직후에 실종 전 발견 공고만 있으면 아직 이른 것으로 본다', () => {
  const beforeLoss = createRecord({ foundDay: '20261224' });
  const afterLoss = createRecord({ foundDay: TODAY });
  const isTooEarly = (records, overrides) =>
    summarize(records, { lostDay: TODAY, ...overrides }).isTooEarly;
  assert.equal(isTooEarly([]), true);
  assert.equal(isTooEarly([beforeLoss]), true);
  assert.equal(isTooEarly([beforeLoss, afterLoss]), false);
  assert.equal(isTooEarly([beforeLoss], { lostDay: '20261220' }), false);
  const verdicts = { [beforeLoss.id]: VERDICT.HELD };
  assert.equal(isTooEarly([beforeLoss], { verdicts }), false);
});

test('아직 고르지 않은 실종 조건만 묻는다', () => {
  const lostDay = '20261220';
  assert.equal(
    missingConditionText({ species: null, lostDay: '' }),
    '동물 종류와 실종일을 선택하세요',
  );
  assert.equal(
    missingConditionText({ species: null, lostDay }),
    '동물 종류를 선택하세요',
  );
  assert.equal(
    missingConditionText({ species: 'dog', lostDay: '' }),
    '실종일을 선택하세요',
  );
  assert.equal(missingConditionText({ species: 'dog', lostDay }), '');
});

/** 버튼에 적은 문구. 두 번째 버튼이 없으면 하나만 */
const buttonsFor = (facts) => {
  const nearby = {
    unansweredCount: 12,
    newCount: 0,
    resumeIndex: 0,
    ...facts,
  };
  const { primary, secondary } = nextActions(nearby);
  return [primary, secondary].filter(Boolean).map((action) => ({
    ...action,
    label: action.label.replaceAll('\u00a0', ' '),
  }));
};

test('확인할 공고가 있으면 공고 확인을 먼저 권한다', () => {
  assert.deepEqual(buttonsFor(), [
    { label: '공고 확인하기', opensGuide: false },
    {
      label: '관할 보호소 연락처·대응 방법',
      dockLabel: '보호소 연락처',
      opensGuide: true,
    },
  ]);
});

test('확인할 공고가 없거나 실종 직후면 대응 방법을 먼저 권한다', () => {
  const guide = { label: '연락처·대응 방법', opensGuide: true };
  assert.deepEqual(buttonsFor({ unansweredCount: 0 }), [guide]);
  assert.deepEqual(buttonsFor({ isTooEarly: true }), [
    guide,
    { label: '공고 12건 확인', opensGuide: false },
  ]);
});

test('공고 확인 버튼은 어떤 공고부터 보여 주는지 알린다', () => {
  const reviewLabel = (facts) => buttonsFor(facts)[0].label;
  assert.equal(reviewLabel({ newCount: 3 }), '신규 3마리 확인');
  assert.equal(reviewLabel({ isSimilarFirst: true }), '비슷한 순 보기');
  assert.equal(reviewLabel({ resumeIndex: 9 }), '이어서 확인 (10 / 12)');
  assert.equal(
    reviewLabel({ isSimilarFirst: true, resumeIndex: 9 }),
    '이어서 확인 (10 / 12)',
  );
  assert.equal(
    reviewLabel({ isSimilarFirst: true, resumeIndex: 9, newCount: 3 }),
    '신규 3마리 확인',
  );
});

test('실종 직후에도 신규 공고와 보던 공고가 있으면 버튼에 알린다', () => {
  const secondLabel = (facts) =>
    buttonsFor({ isTooEarly: true, ...facts })[1].label;
  assert.equal(secondLabel({ newCount: 3 }), '신규 3마리 확인');
  assert.equal(secondLabel({ resumeIndex: 9 }), '이어서 확인 (10 / 12)');
});

test('지도에서 빠진 공고가 있으면 후보와 보류 버튼에 함께 알린다', () => {
  const noVanished = { totalCount: 3, vanishedCount: 0 };
  const oneVanished = { totalCount: 3, vanishedCount: 1 };
  const allVanished = { totalCount: 3, vanishedCount: 3 };
  assert.deepEqual(
    [noVanished, oneVanished, allVanished].map(candidateLabel),
    ['', '1마리 상태 확인 필요', '상태 확인 필요'].map((note) => ({
      prefix: '우리 아이 ',
      text: '후보 3마리',
      note,
    })),
  );
  assert.deepEqual(heldLabel(oneVanished), {
    text: '보류한 3마리 다시 보기',
    note: '1마리 상태 확인 필요',
  });
  assert.deepEqual(
    [noVanished, oneVanished].map(shortHeldLabel),
    ['', '상태 확인'].map((note) => ({ text: '보류 3마리', note })),
  );
});

test('안내문은 갱신이 지연될 때만 바뀐다', () => {
  const leadAt = (meta) => leadText(new DataCoverage({ ...META, ...meta }, ''));
  const guidance = '보호소에 있는 동물을 발견 위치에 표시했어요';
  assert.equal(leadAt({}), guidance);
  assert.equal(leadAt(LAST_NIGHT), guidance);
  assert.equal(
    leadAt(DELAYED),
    '갱신이 지연되고 있어요. 12월 24일 08:36 기준 데이터예요',
  );
});

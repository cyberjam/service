import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { DataCoverage } from '../../site/static/js/domain/dataCoverage.js';
import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import { PLACE_TYPE } from '../../site/static/js/domain/place.js';
import { VERDICT } from '../../site/static/js/domain/verdict.js';
import {
  leadText,
  missingConditionText,
  nearbyStatus,
  reviewButtonLabel,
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
    place: YEONNAM,
    expandedFromKm: 0,
    lostDay,
    firstDay: META.firstDay,
    coverage: new DataCoverage({ ...META, ...meta }, lostDay),
    unansweredCount: 12,
    newCount: 0,
    urgentCount: 0,
    vagueCount: 0,
    answeredCount: 0,
    ...facts,
  });

test('따로 알릴 일이 없으면 기준 시각과 상위 지역만 적는다', () => {
  assert.equal(statusOf(), '09:17 기준 · 서울 마포구');
});

test('지도에서 지정한 위치와 시·도는 상위 지역을 적지 않는다', () => {
  const point = { name: '연남동 근처', type: PLACE_TYPE.POINT };
  const province = { name: '서울', type: PLACE_TYPE.DISTRICT };
  assert.equal(statusOf({ place: point }), '09:17 기준');
  assert.equal(statusOf({ place: province }), '09:17 기준');
});

test('신규와 공고 종료 임박을 먼저 알린다', () => {
  assert.equal(
    statusOf({ newCount: 3, urgentCount: 2 }),
    '신규 3마리 · 공고 종료 임박 2마리 · 09:17 기준 · 서울 마포구',
  );
});

test('반경을 자동으로 넓혔거나 위치가 불명확한 공고가 있으면 이유를 알린다', () => {
  assert.equal(
    statusOf({ expandedFromKm: 5, vagueCount: 4 }),
    '5km 내 결과가 없어 반경 확대 · 09:17 기준 · 위치 불명확 4마리 포함',
  );
});

test('두 줄을 넘기는 내용은 뺀다', () => {
  const status = statusOf({
    lostDay: '20261120',
    newCount: 3,
    urgentCount: 2,
    vagueCount: 4,
  });
  assert.equal(
    status,
    '신규 3마리 · 11월 20일~11월 24일 발견분 데이터 없음 · 09:17 기준',
  );
});

test('갱신이 지연되면 언제 데이터인지 날짜까지 적는다', () => {
  assert.equal(
    statusOf({ meta: DELAYED }),
    '갱신 지연 · 12월 24일 08:36 기준 · 서울 마포구',
  );
});

test('마지막 수집 이후에 실종됐으면 다음 갱신을 안내한다', () => {
  assert.equal(
    statusOf({ lostDay: TODAY, meta: LAST_NIGHT, urgentCount: 2 }),
    '12월 24일 21:17 기준 · 이후 공고는 다음 갱신 때 반영돼요',
  );
  assert.equal(
    statusOf({ lostDay: TODAY, meta: DELAYED }),
    '갱신 지연 · 12월 24일 08:36 기준 · 이후 공고는 다음 갱신 때 반영돼요',
  );
});

test('확인할 공고가 없으면 이유를 먼저 알린다', () => {
  const emptyStatus = (facts) => statusOf({ unansweredCount: 0, ...facts });
  assert.equal(
    emptyStatus({ answeredCount: 7, expandedFromKm: 5 }),
    '7마리 확인 완료 · 09:17 기준 · 서울 마포구',
  );
  assert.equal(
    emptyStatus({ lostDay: '20261220' }),
    '보호 중인 동물 없음 · 09:17 기준 · 서울 마포구',
  );
  assert.equal(
    emptyStatus(),
    '11월 25일 이후 발견분 중 결과 없음 · 09:17 기준 · 서울 마포구',
  );
});

const summarize = (records, overrides) => {
  const catalog = createCatalog(records);
  const state = createState(overrides);
  return summarizeNearby({
    state,
    catalog,
    finder: new NoticeFinder(catalog, state),
    coverage: new DataCoverage(catalog.meta, state.lostDay),
  });
};

test('주변 현황은 응답하지 않은 공고를 기준으로 센다', () => {
  const noticeEnd = '20261226';
  const known = createRecord();
  const endingSoon = createRecord({ noticeEnd });
  const vague = createRecord({ northKm: 8, errorKm: 5 });
  const rejected = createRecord({ noticeEnd });
  const farAway = createRecord({ northKm: 30 });
  const records = [known, endingSoon, vague, rejected, farAway];
  const summary = summarize(records, {
    place: YEONNAM,
    radiusKm: 5,
    verdicts: { [rejected.id]: VERDICT.REJECTED },
    knownNoticeIds: [known.id, vague.id, rejected.id],
  });
  assert.equal(summary.unansweredCount, 3);
  assert.equal(summary.newCount, 1);
  assert.equal(summary.urgentCount, 1);
  assert.equal(summary.vagueCount, 1);
  assert.equal(summary.answeredCount, 1);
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

test('버튼은 다음에 할 일을 알려 준다', () => {
  assert.equal(
    reviewButtonLabel({ unansweredCount: 12, newCount: 3 }),
    '신규 3마리 확인',
  );
  assert.equal(
    reviewButtonLabel({ unansweredCount: 12, newCount: 0 }),
    '공고 확인하기',
  );
  assert.equal(
    reviewButtonLabel({ unansweredCount: 0, newCount: 0 }),
    '연락처·대응 방법',
  );
});

test('특징을 고르면 버튼이 비슷한 순서로 확인한다는 것을 알린다', () => {
  const similarFirst = { unansweredCount: 12, isSimilarFirst: true };
  assert.equal(
    reviewButtonLabel({ ...similarFirst, newCount: 0 }),
    '비슷한 순 보기',
  );
  assert.equal(
    reviewButtonLabel({ ...similarFirst, newCount: 3 }),
    '신규 3마리 확인',
  );
});

test('안내문은 갱신이 지연될 때만 바뀐다', () => {
  const leadAt = (meta) => leadText(new DataCoverage({ ...META, ...meta }, ''));
  const guidance =
    '실종 위치를 지정하면 인근 공고와 관할 보호소 연락처를 볼 수 있어요';
  assert.equal(leadAt({}), guidance);
  assert.equal(leadAt(LAST_NIGHT), guidance);
  assert.equal(
    leadAt(DELAYED),
    '갱신이 지연되고 있어요. 12월 24일 08:36 기준 데이터예요',
  );
});

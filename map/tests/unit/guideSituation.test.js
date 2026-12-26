import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { DataCoverage } from '../../site/static/js/domain/dataCoverage.js';
import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import { VERDICT } from '../../site/static/js/domain/verdict.js';
import {
  hasReviewedAll,
  readSituation,
  STAGE,
} from '../../site/static/js/ui/sheet/guideSituation.js';
import {
  createCatalog,
  createRecord,
  createState,
  freezeToday,
  YEONNAM,
} from './support/fixtures.js';
import { createSituation } from './support/guideSituation.js';

/** 홈 화면에서 열었는지 확인하는 브라우저 기능. Node 에는 없다 */
globalThis.window = { matchMedia: () => ({ matches: false }) };

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const readFrom = (records, conditions = {}, meta = {}) => {
  const catalog = createCatalog(records, { meta });
  const state = createState({ place: YEONNAM, radiusKm: 5, ...conditions });
  return readSituation({
    state,
    catalog,
    finder: new NoticeFinder(catalog, state),
    coverage: new DataCoverage(catalog.meta, state.lostDay),
  });
};

const answerAll = (records, verdict) =>
  Object.fromEntries(records.map(({ id }) => [id, verdict]));

test('확인할 공고가 남았는지, 모두 확인했는지, 처음부터 없었는지 구분한다', () => {
  const records = [createRecord(), createRecord({ northKm: 5.5, errorKm: 3 })];
  const verdicts = answerAll(records, VERDICT.REJECTED);

  const unanswered = readFrom(records);
  assert.equal(unanswered.stage, STAGE.UNANSWERED);
  assert.equal(unanswered.unansweredCount, 2);
  assert.equal(hasReviewedAll(unanswered), false);

  const reviewed = readFrom(records, { verdicts });
  assert.equal(reviewed.stage, STAGE.REVIEWED);
  assert.equal(reviewed.answeredCount, 2);
  assert.equal(hasReviewedAll(reviewed), true);

  const [firstRecord] = records;
  const partial = answerAll([firstRecord], VERDICT.REJECTED);
  const inProgress = readFrom(records, { verdicts: partial });
  assert.equal(inProgress.stage, STAGE.UNANSWERED);
  assert.equal(hasReviewedAll(inProgress), false);

  const empty = readFrom([]);
  assert.equal(empty.stage, STAGE.NO_RESULTS);
  assert.equal(hasReviewedAll(empty), false);
});

test('위치 불명확 수는 카드의 표시와 맞게 반경 안의 공고도 센다', () => {
  const records = [
    createRecord(),
    createRecord({ errorKm: 3 }),
    createRecord({ northKm: 5.5, errorKm: 3 }),
  ];
  const verdicts = answerAll(records, VERDICT.REJECTED);
  assert.equal(readFrom(records, { verdicts }).vagueAnsweredCount, 2);
});

test('마지막 수집 이후에 실종됐으면 공고 확인 여부와 무관하게 수집 전으로 본다', () => {
  const records = [createRecord({ foundDay: '20261224' })];
  const readBeforeCollection = (conditions) =>
    readFrom(
      records,
      { lostDay: '20261225', ...conditions },
      { lastDay: '20261224' },
    );
  const unanswered = readBeforeCollection();
  assert.equal(unanswered.stage, STAGE.NOT_COLLECTED);
  assert.equal(unanswered.widerSearch, null);
  assert.equal(hasReviewedAll(unanswered), false);

  const verdicts = answerAll(records, VERDICT.REJECTED);
  const reviewed = readBeforeCollection({ verdicts });
  assert.equal(reviewed.stage, STAGE.NOT_COLLECTED);
  assert.equal(hasReviewedAll(reviewed), true);
});

test('공고가 새로 나타나는 가장 가까운 반경을 제안한다', () => {
  const records = [
    createRecord({ northKm: 20 }),
    createRecord({ northKm: 25, foundDay: '20261219' }),
  ];
  const { widerSearch } = readFrom(records, { lostDay: '20261220' });
  assert.deepEqual(widerSearch, {
    radiusKm: 30,
    count: 2,
    beforeLossCount: 1,
  });
});

test('확인할 공고가 남았거나 더 넓혀도 공고가 없으면 반경을 제안하지 않는다', () => {
  const near = createRecord();
  const far = createRecord({ northKm: 20 });
  assert.equal(readFrom([near, far]).widerSearch, null);
  assert.equal(readFrom([createRecord({ northKm: 40 })]).widerSearch, null);

  const verdicts = answerAll([near], VERDICT.HELD);
  assert.equal(readFrom([near], { verdicts }).widerSearch, null);
});

test('실종 직후에는 주변 수색이 먼저지만 우리 아이 후보가 있으면 연락이 먼저다', () => {
  const record = createRecord({ foundDay: '20261225' });
  const lostDay = '20261225';
  const verdicts = answerAll([record], VERDICT.CANDIDATE);
  assert.equal(readFrom([record], { lostDay }).isFieldSearchFirst, true);
  assert.equal(
    readFrom([record], { lostDay, verdicts }).isFieldSearchFirst,
    false,
  );
  assert.equal(
    readFrom([record], { lostDay: '20261220' }).isFieldSearchFirst,
    false,
  );
});

test('표시한 공고는 현황판과 같게 지도에서 빠진 공고까지 센다', () => {
  const candidate = createRecord();
  const { candidateCount, heldCount } = readFrom([candidate], {
    verdicts: {
      [candidate.id]: VERDICT.CANDIDATE,
      '사라진 후보': VERDICT.CANDIDATE,
      '사라진 보류': VERDICT.HELD,
    },
  });
  assert.deepEqual([candidateCount, heldCount], [2, 1]);
});

test('실종일을 지정하면 그 전날부터, 지정하지 않으면 수집 범위의 첫날부터 검색한다', () => {
  const startOf = (lostDay) => readFrom([], { lostDay }).searchStartText;
  assert.equal(startOf('20261218'), '12월 17일');
  assert.equal(startOf(''), '11월 25일');
});

test('동물 종류와 관할 이름을 문장에 쓸 수 있게 바꾼다', () => {
  const nameOf = (district) =>
    readFrom([], { place: { ...YEONNAM, district } }).shortDistrictName;
  assert.equal(readFrom([]).animal, '동물');
  assert.equal(readFrom([], { species: 'cat' }).animal, '고양이');
  assert.equal(nameOf('서울 마포구'), '마포구');
  assert.equal(nameOf('세종 세종시'), '세종');
  assert.equal(nameOf(''), '해당 지역');
});

test('문구 테스트에 쓰는 가상 상황은 실제로 계산한 상황과 항목이 같다', () => {
  assert.deepEqual(
    Object.keys(createSituation()).sort(),
    Object.keys(readFrom([])).sort(),
  );
});

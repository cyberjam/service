import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import { VERDICT } from '../../site/static/js/domain/verdict.js';
import { describePin } from '../../site/static/js/map/pinContent.js';
import {
  createCatalog,
  createRecord,
  createState,
  freezeToday,
  YEONNAM,
} from './support/fixtures.js';

/** 기본 반경 10km 밖이지만 가장 넓은 반경 30km 안 */
const OUT_OF_RANGE_KM = 20;

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

/** 주어진 공고가 모두 한 핀에 묶였을 때의 표시 내용 */
const describeRecords = (records, { state, selectedId } = {}) => {
  const catalog = createCatalog(records);
  const [representative] = catalog.notices;
  const finder = new NoticeFinder(catalog, createState(state));
  const selectedNotice =
    catalog.notices.find(({ id }) => id === selectedId) ?? null;
  const cluster = { representative, notices: catalog.notices };
  const hasPlace = Boolean(state?.place);
  return describePin(cluster, { finder, selectedNotice, hasPlace });
};

const activeClasses = ({ classes }) =>
  Object.keys(classes).filter((name) => classes[name]);

test('공고 하나인 핀은 품종, 위치, 남은 기간을 읽어 준다', () => {
  const content = describeRecords([createRecord({ noticeEnd: '20261227' })]);
  assert.equal(content.ariaLabel, '믹스견, 예시동, 2일 남음');
  assert.equal(content.deadlineLabel, '2일 남음');
  assert.equal(content.countLabel, '');
  assert.deepEqual(activeClasses(content), ['urgent']);
});

test('종료까지 여유가 있으면 남은 기간을 표시하지 않는다', () => {
  const content = describeRecords([createRecord({ noticeEnd: '20270102' })]);
  assert.equal(content.ariaLabel, '믹스견, 예시동');
  assert.equal(content.deadlineLabel, '');
  assert.deepEqual(activeClasses(content), []);
});

test('종료된 공고와 상세 위치를 모르는 공고를 구분한다', () => {
  const content = describeRecords([
    createRecord({ noticeEnd: '20261224', errorKm: 5 }),
  ]);
  assert.equal(content.deadlineLabel, '보호 중');
  assert.deepEqual(activeClasses(content), ['ended', 'vague']);
});

test('묶인 핀은 공고 수만 표시하고 공고별 상태는 표시하지 않는다', () => {
  const urgent = { noticeEnd: '20261225', errorKm: 5 };
  const content = describeRecords([createRecord(urgent), createRecord(urgent)]);
  assert.equal(content.countLabel, '2');
  assert.equal(content.deadlineLabel, '');
  assert.equal(content.ariaLabel, '예시동 인근 2마리 보기');
  assert.deepEqual(activeClasses(content), []);
});

test('실종 위치를 지정하면 검색 범위 안의 종료 임박을 묶인 핀에도 표시한다', () => {
  const urgent = createRecord({ noticeEnd: '20261227' });
  const farUrgent = createRecord({
    noticeEnd: '20261227',
    northKm: OUT_OF_RANGE_KM,
  });
  const describe = (records) =>
    describeRecords(records, { state: { place: YEONNAM } });

  const content = describe([urgent, farUrgent, createRecord()]);
  assert.deepEqual(activeClasses(content), ['urgent']);
  assert.equal(content.deadlineLabel, '');
  assert.equal(
    content.ariaLabel,
    '예시동 인근 3마리 보기, 공고 종료 임박 1마리',
  );
  assert.deepEqual(activeClasses(describe([farUrgent, createRecord()])), []);
});

test('공고가 많이 모일수록 핀이 커진다', () => {
  const sizeOf = (count) =>
    describeRecords(Array.from({ length: count }, () => createRecord())).sizePx;
  assert.deepEqual([1, 9].map(sizeOf), [41, 41]);
  assert.deepEqual([10, 29].map(sizeOf), [44, 44]);
  assert.deepEqual([30, 99].map(sizeOf), [47, 47]);
  assert.equal(sizeOf(100), 50);
});

test('묶인 공고의 응답을 표시하고, 우리 아이 후보가 보류보다 앞선다', () => {
  const [held, candidate] = [createRecord(), createRecord()];
  const classesFor = (verdicts) =>
    activeClasses(describeRecords([held, candidate], { state: { verdicts } }));
  assert.deepEqual(classesFor({ [held.id]: VERDICT.HELD }), ['held']);
  assert.deepEqual(
    classesFor({
      [held.id]: VERDICT.HELD,
      [candidate.id]: VERDICT.CANDIDATE,
    }),
    ['candidate'],
  );
});

test('검색 범위 안에 공고가 하나도 없는 핀만 흐리게 표시한다', () => {
  const near = createRecord({ northKm: 1 });
  const far = createRecord({ northKm: OUT_OF_RANGE_KM });
  const state = { place: YEONNAM };
  assert.deepEqual(activeClasses(describeRecords([near, far], { state })), []);
  assert.deepEqual(activeClasses(describeRecords([far], { state })), [
    'outside',
  ]);
  assert.deepEqual(activeClasses(describeRecords([far])), []);
});

test('검색 범위 안에서 지난 방문 이후 등록된 공고만 신규로 표시한다', () => {
  const known = createRecord();
  const added = createRecord();
  const outOfRange = createRecord({ northKm: OUT_OF_RANGE_KM });
  const state = { place: YEONNAM, knownNoticeIds: [known.id] };
  const classesFor = (record) =>
    activeClasses(describeRecords([record], { state }));
  assert.deepEqual(classesFor(known), []);
  assert.deepEqual(classesFor(added), ['new']);
  assert.deepEqual(classesFor(outOfRange), ['outside']);
});

test('남은 기간을 적은 핀에는 신규를 표시하지 않고, 묶인 핀에는 함께 표시한다', () => {
  const urgent = createRecord({ noticeEnd: '20261227' });
  const state = { place: YEONNAM, knownNoticeIds: [] };
  const classesFor = (records) =>
    activeClasses(describeRecords(records, { state }));
  assert.deepEqual(classesFor([urgent]), ['urgent']);
  assert.deepEqual(classesFor([urgent, createRecord()]), ['urgent', 'new']);
});

test('상세 화면에 열린 공고의 원래 핀은 숨긴다', () => {
  const [selected, other] = [createRecord(), createRecord()];
  const options = { selectedId: selected.id };
  assert.deepEqual(activeClasses(describeRecords([selected], options)), [
    'covered',
  ]);
  assert.deepEqual(
    activeClasses(describeRecords([selected, other], options)),
    [],
  );
});

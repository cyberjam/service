import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import { PLACE_TYPE } from '../../site/static/js/domain/place.js';
import {
  afterPeriodNote,
  composeShareMessage,
  describeAnimal,
  describeDaysLeft,
  describeDistance,
  describeFoundDay,
  describeLastNotice,
  describePeriod,
  describeRemark,
  foundDayNote,
  pinAccuracyNote,
  reasonToCall,
} from '../../site/static/js/ui/sheet/noticeText.js';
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

const createNotice = (overrides) =>
  createCatalog([createRecord(overrides)]).notices[0];

const searchFrom = (place, lostDay = '') => createState({ place, lostDay });

test('발견일은 실종일을 기준으로 알려 준다', () => {
  const describe = (foundDay) =>
    describeFoundDay(
      createNotice({ foundDay }),
      searchFrom(YEONNAM, '20261220'),
    );
  assert.equal(describe('20261222'), '실종 2일 후 발견');
  assert.equal(describe('20261220'), '실종 당일 발견');
  assert.equal(describe('20261219'), '실종 전날 발견으로 표기');
  assert.equal(describe('20261215'), '실종 5일 전 발견');
});

test('실종 위치나 실종일이 없으면 발견한 날짜를 그대로 알려 준다', () => {
  const notice = createNotice({ foundDay: '20261222' });
  assert.equal(describeFoundDay(notice, searchFrom(YEONNAM)), '12월 22일 발견');
  assert.equal(
    describeFoundDay(notice, searchFrom(null, '20261220')),
    '12월 22일 발견',
  );
});

test('실종일을 이전으로만 지정했으면 지난 일수를 알 수 없어 발견한 날짜를 알려 준다', () => {
  const notice = createNotice({ foundDay: '20261210' });
  const state = createState({
    place: YEONNAM,
    lostDay: '20261118',
    isLostEarlier: true,
  });
  assert.equal(describeFoundDay(notice, state), '12월 10일 발견');
  assert.equal(foundDayNote(notice, state), '');
});

test('전날 발견된 공고에만 포함한 이유를 덧붙인다', () => {
  const noteFor = (foundDay, lostDay = '20261220') =>
    foundDayNote(createNotice({ foundDay }), searchFrom(YEONNAM, lostDay));
  assert.match(noteFor('20261219'), /실종 전날 공고도 보여 드려요/);
  assert.equal(noteFor('20261218'), '');
  assert.equal(noteFor('20261220'), '');
  assert.equal(noteFor('20261219', ''), '');
});

test('실종 위치에서의 거리는 지점으로 검색했을 때만 알려 준다', () => {
  const describe = (notice, place) => {
    const state = searchFrom(place);
    const finder = new NoticeFinder(createCatalog([]), state);
    return describeDistance(notice, { state, finder });
  };
  const notice = createNotice({ northKm: 3 });
  const district = { ...YEONNAM, type: PLACE_TYPE.DISTRICT };
  assert.equal(describe(notice, YEONNAM), '약 3.0km');
  assert.equal(describe(notice, district), '');
  assert.equal(describe(notice, null), '');
  const vague = createNotice({ errorKm: 5 });
  assert.equal(describe(vague, YEONNAM), '정확한 위치 모름');
});

test('외형 정보는 값이 있는 항목만 잇는다', () => {
  const full = createNotice({ neutered: false });
  const unknown = createNotice({
    sex: 'unknown',
    birthYear: null,
    weightKg: null,
  });
  const newborn = createNotice({ neutered: true, isNewborn: true });
  assert.equal(
    describeAnimal(full),
    '갈색 · 수컷 · 중성화 미완료 · 2022년생 추정 · 8kg',
  );
  assert.equal(describeAnimal(unknown), '갈색 · 성별 미상');
  assert.match(describeAnimal(newborn), /중성화 완료 · 생후 60일 미만/);
});

test('내용이 없는 특이사항은 빼고, 비공개 처리한 특이사항은 알려 준다', () => {
  const describe = (overrides) => describeRemark(createNotice(overrides));
  assert.equal(describe({ remark: '빨간 목줄' }), '빨간 목줄');
  assert.equal(describe({ remark: '목줄 없음' }), '목줄 없음');
  ['', '-', '없음', '특이사항 없음.', '해당없음', '특징없슴'].forEach(
    (remark) => assert.equal(describe({ remark }), '', remark),
  );
  assert.match(describe({ isRemarkHidden: true }), /비공개 처리/);
});

test('핀 위치가 실제 발견 장소와 다를 수 있으면 이유를 알려 준다', () => {
  const noteFor = (overrides) => pinAccuracyNote(createNotice(overrides));
  assert.equal(noteFor({ errorKm: 0.6 }), '');
  assert.equal(noteFor({ errorKm: 0.7 }), '핀은 예시동 인근 위치예요.');
  assert.match(noteFor({ errorKm: 5 }), /예시동 중심에 표시/);
  assert.match(noteFor({ errorKm: 0.3, isHandedOver: true }), /인계된 장소/);
});

test('공고 종료가 임박했거나 이미 종료됐으면 전화를 재촉한다', () => {
  const describe = (noticeEnd) => {
    const notice = createNotice({ noticeEnd });
    return [describeDaysLeft(notice), reasonToCall(notice, TODAY)];
  };
  assert.deepEqual(describe('20261228'), ['공고 기간 3일 남음', '']);
  assert.deepEqual(describe('20261227'), [
    '공고 기간 2일 남음',
    '본인 반려동물로 보이면 바로 전화하세요.',
  ]);
  assert.deepEqual(describe('20261225'), [
    '공고 기간 오늘 종료',
    '본인 반려동물로 보이면 바로 전화하세요.',
  ]);
  assert.deepEqual(describe('20261224'), [
    '공고 종료 · 아직 보호 중',
    '12월 25일 기준 보호 중이에요. 바로 전화하세요.',
  ]);
});

test('입양 예정인 공고는 기간이 남아 있어도 전화를 재촉한다', () => {
  const notice = createNotice({
    noticeEnd: '20261230',
    isAdoptionPending: true,
  });
  assert.match(reasonToCall(notice, TODAY), /^입양 예정으로 표기된 공고예요/);
});

test('공고 기간에 여유가 있으면 기간이 지난 뒤의 절차를 알려 준다', () => {
  const noteFor = (noticeEnd) => afterPeriodNote(createNotice({ noticeEnd }));
  assert.match(noteFor('20261228'), /기간이 지나면 입양될 수 있어요/);
  assert.equal(noteFor('20261227'), '');
  assert.equal(noteFor('20261224'), '');
});

test('공고 기간은 시작일과 종료일로 적는다', () => {
  const notice = createNotice({
    noticeStart: '20261223',
    noticeEnd: '20270102',
  });
  assert.equal(describePeriod(notice), '12월 23일 ~ 1월 2일');
});

test('마지막 공고에서는 답하지 않은 공고가 남았는지 알려 준다', () => {
  assert.equal(
    describeLastNotice(3),
    '마지막 공고예요. 답하지 않은 공고가 3마리 있어요',
  );
  assert.equal(describeLastNotice(0), '마지막 공고예요');
});

test('공유 메시지에 공고를 찾는 데 필요한 정보를 모두 담는다', () => {
  const notice = createNotice({ id: '100000000000001', noticeNo: '예시-1' });
  assert.deepEqual(composeShareMessage(notice).split('\n'), [
    '우리 아이와 비슷한 공고예요. 확인 부탁드려요.',
    '믹스견 · 갈색 · 수컷 · 8kg',
    '12월 22일 서울 마포구 예시로 1에서 발견',
    '공고번호 예시-1',
    '예시 보호소 000-0000-0000',
    'https://www.animal.go.kr/front/awtis/protection/protectionDtl.do?desertionNo=100000000000001',
  ]);
});

test('발견 장소에 이미 있는 시·군·구 이름은 공유 메시지에서 반복하지 않는다', () => {
  const notice = createNotice({ foundPlace: '마포구 연남동 1' });
  assert.match(
    composeShareMessage(notice),
    /12월 22일 마포구 연남동 1에서 발견/,
  );
});

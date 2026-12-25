import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import { PLACE_TYPE } from '../../site/static/js/domain/place.js';
import { VERDICT } from '../../site/static/js/domain/verdict.js';
import {
  createCatalog,
  createRecord,
  createState,
  freezeToday,
  YEONNAM,
} from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const createFinder = (records, state) =>
  new NoticeFinder(createCatalog(records), createState(state));
const idsOf = (items) => items.map(({ id }) => id);

test('실종 전날 발견분까지 포함하고 그 이전은 제외한다', () => {
  const dayBefore = createRecord({ foundDay: '20261219' });
  const twoDaysBefore = createRecord({ foundDay: '20261218' });
  const finder = createFinder([dayBefore, twoDaysBefore], {
    place: YEONNAM,
    lostDay: '20261220',
  });
  assert.deepEqual(idsOf(finder.nearby()), [dayBefore.id]);
  assert.equal(finder.isFoundBeforeLoss(dayBefore), true);
});

test('외형 조건은 실종 위치가 없을 때만 공고를 걸러 낸다', () => {
  const female = createRecord({ sex: 'female' });
  const appearance = { sex: 'male' };
  assert.equal(createFinder([female], { appearance }).listed().length, 0);
  const searching = createFinder([female], { appearance, place: YEONNAM });
  assert.equal(searching.listed().length, 1);
});

test('반경은 거리로 판단하되 위치가 불명확한 공고는 오차만큼 넉넉히 본다', () => {
  const near = createRecord({ northKm: 4 });
  const far = createRecord({ northKm: 8 });
  const vague = createRecord({ northKm: 8, errorKm: 5 });
  const finder = createFinder([near, far, vague], {
    place: YEONNAM,
    radiusKm: 5,
  });
  const nearby = finder.nearby();
  assert.deepEqual(new Set(idsOf(nearby)), new Set([near.id, vague.id]));
  assert.equal(finder.countVague(nearby), 1);
});

test('시·군·구로 검색하면 거리와 무관하게 해당 시·군·구를 포함한다', () => {
  const sameDistrict = createRecord({ northKm: 40 });
  const otherDistrict = createRecord({
    northKm: 40,
    district: '경기도 고양시',
  });
  const place = { ...YEONNAM, name: '서울 마포구', type: PLACE_TYPE.DISTRICT };
  const finder = createFinder([sameDistrict, otherDistrict], {
    place,
    radiusKm: 3,
  });
  assert.deepEqual(idsOf(finder.nearby()), [sameDistrict.id]);
});

test('광주 전체로 검색하면 자치구의 공고를 모두 포함한다', () => {
  const inGwangju = createRecord({ district: '전남광주통합특별시 북구' });
  const inJeonnam = createRecord({ district: '전남광주통합특별시 해남군' });
  const place = {
    ...YEONNAM,
    name: '전남광주 광주',
    type: PLACE_TYPE.DISTRICT,
    district: '전남광주 광주',
  };
  const catalog = createCatalog([inGwangju, inJeonnam]);
  const finder = new NoticeFinder(catalog, createState({ place }));
  const ownNotices = catalog.notices.filter((notice) =>
    finder.isOwnDistrict(notice),
  );
  assert.deepEqual(idsOf(ownNotices), [inGwangju.id]);
});

test('응답한 공고는 확인 목록에서 빠지고 종류별로 다시 볼 수 있다', () => {
  const [rejected, held, candidate, open] = Array.from({ length: 4 }, () =>
    createRecord(),
  );
  const finder = createFinder([rejected, held, candidate, open], {
    place: YEONNAM,
    verdicts: {
      [rejected.id]: VERDICT.REJECTED,
      [held.id]: VERDICT.HELD,
      [candidate.id]: VERDICT.CANDIDATE,
    },
  });
  assert.deepEqual(idsOf(finder.unanswered()), [open.id]);
  assert.deepEqual(idsOf(finder.held()), [held.id]);
  assert.deepEqual(idsOf(finder.candidates()), [candidate.id]);
  assert.equal(finder.answeredNearby().length, 3);
  assert.equal(finder.nearby().length, 3);
  assert.equal(finder.rejectedCount(), 1);
});

test('확인 순서는 신규, 유사도, 거리 순이다', () => {
  const near = createRecord({ northKm: 1 });
  const similar = createRecord({ northKm: 3, colorGroups: ['white'] });
  const fresh = createRecord({ northKm: 4 });
  const finder = createFinder([near, similar, fresh], {
    place: YEONNAM,
    appearance: { color: 'white' },
    knownNoticeIds: [near.id, similar.id],
  });
  assert.deepEqual(idsOf(finder.unanswered()), [fresh.id, similar.id, near.id]);
  assert.deepEqual(idsOf(finder.newOnes()), [fresh.id]);
});

test('신규 표시는 가장 넓은 검색 반경 안의 공고에만 한다', () => {
  const near = createRecord({ northKm: 25 });
  const far = createRecord({ northKm: 45, district: '경기도 고양시' });
  const catalog = createCatalog([near, far]);
  const finder = new NoticeFinder(
    catalog,
    createState({ place: YEONNAM, knownNoticeIds: [] }),
  );
  const newIds = catalog.notices.filter((notice) => finder.isNew(notice));
  assert.deepEqual(idsOf(newIds), [near.id]);
});

test('첫 방문에는 신규 표시를 하지 않는다', () => {
  const record = createRecord();
  const finder = createFinder([record], {
    place: YEONNAM,
    knownNoticeIds: null,
  });
  assert.equal(finder.newOnes().length, 0);
});

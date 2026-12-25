import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { NoticeCatalog } from '../../site/static/js/domain/noticeCatalog.js';
import {
  createCatalog,
  createClosedRecord,
  createRecord,
  freezeToday,
} from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

test('사진이 보이는 공고와 먼저 올라온 공고가 앞에 온다', () => {
  const later = createRecord({ noticeStart: '20261224' });
  const earlier = createRecord({ noticeStart: '20261220' });
  const withoutPhoto = createRecord({ noticeStart: '20261210', photos: [] });
  const catalog = createCatalog([later, withoutPhoto, earlier]);
  assert.deepEqual(
    catalog.notices.map(({ id }) => id),
    [earlier.id, later.id, withoutPhoto.id],
  );
});

test('제주 공고는 발견 위치로 관할 시를 정한다', () => {
  const [notice] = createCatalog([
    createRecord({ district: '제주특별자치도', lng: 126.5, lat: 33.5 }),
  ]).notices;
  assert.equal(notice.districtKey, '제주 제주시');
});

test('추가 자료는 한 번만 받고, 실패하면 다음에 다시 받는다', async () => {
  const responses = [
    () => Promise.reject(new Error('연결 끊김')),
    () => Promise.resolve({ closed: [], officialShelters: [] }),
  ];
  let requestCount = 0;
  const catalog = new NoticeCatalog({
    core: { meta: {}, shelters: [], notices: [] },
    regionIndex: null,
    loadMoreRecords: () => {
      requestCount += 1;
      return responses.shift()();
    },
  });
  await assert.rejects(catalog.loadMore(), /연결 끊김/);
  await catalog.loadMore();
  await catalog.loadMore();
  assert.equal(requestCount, 2);
});

test('보호 종료 공고는 처리 결과를 갖고 사진과 공고 기간은 갖지 않는다', async () => {
  const closed = [createClosedRecord({ outcome: 'returned' })];
  const catalog = createCatalog([], { more: { closed, officialShelters: [] } });
  const [notice] = (await catalog.loadMore()).closedNotices;
  assert.equal(notice.outcome, 'returned');
  assert.equal(notice.districtKey, '서울 마포구');
  assert.equal(notice.shelter.name, '예시 보호소');
  assert.equal(notice.summary, '믹스견 · 갈색 · 수컷 · 8kg');
  ['hasPhoto', 'isPhotoHidden', 'photoList', 'daysLeft', 'deadline'].forEach(
    (member) => assert.equal(member in notice, false, member),
  );
});

test('공식 보호소의 관할 이름을 공고와 같은 형태로 바꾼다', async () => {
  const official = { district: '경기도 고양시', name: '예시', tel: '000-0000' };
  const catalog = createCatalog([], {
    more: { closed: [], officialShelters: [official] },
  });
  const { officialShelters } = await catalog.loadMore();
  assert.equal(officialShelters[0].districtKey, '경기 고양시');
});

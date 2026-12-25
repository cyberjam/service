import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { DataCoverage } from '../../site/static/js/domain/dataCoverage.js';
import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import {
  describeNearby,
  describeOverview,
} from '../../site/static/js/ui/panel/headline.js';
import { summarizeNearby } from '../../site/static/js/ui/panel/statusText.js';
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

const YESTERDAY = '20261224';

const createApp = ({ state, replay }) => {
  const catalog = createCatalog([
    createRecord({ noticeStart: '20261223' }),
    createRecord({ noticeStart: YESTERDAY }),
    createRecord({ noticeStart: YESTERDAY, species: 'cat' }),
    createRecord({ noticeStart: TODAY }),
  ]);
  const fullState = createState(state);
  return {
    state: fullState,
    catalog,
    replay,
    finder: new NoticeFinder(catalog, fullState),
    coverage: new DataCoverage(catalog.meta, fullState.lostDay),
  };
};

test('처음 화면에는 대표 날짜의 신규 공고 수와 전체 수를 적는다', () => {
  const replay = { mode: 'idle', featuredDay: YESTERDAY };
  assert.deepEqual(describeOverview(createApp({ replay })), {
    title: '어제 신규 공고',
    status: '전체 4마리 · 09:17 기준',
    count: 2,
  });
  const dogsOnly = createApp({ replay, state: { species: 'dog' } });
  assert.deepEqual(describeOverview(dogsOnly), {
    title: '어제 신규 공고',
    status: '전체 3마리 · 09:17 기준',
    count: 1,
  });
});

test('신규 공고 제목은 오늘과 어제만 이름으로 부른다', () => {
  const titleOn = (featuredDay) =>
    describeOverview(createApp({ replay: { mode: 'idle', featuredDay } }))
      .title;
  assert.equal(titleOn(TODAY), '오늘 신규 공고');
  assert.equal(titleOn(YESTERDAY), '어제 신규 공고');
  assert.equal(titleOn('20261223'), '12월 23일 신규 공고');
});

test('인트로에는 방금 표시한 공고와 지금까지 표시한 수를 적는다', () => {
  const replay = { mode: 'intro', featuredDay: TODAY, introCount: 0 };
  const started = createApp({ replay: { ...replay, introNotice: null } });
  assert.deepEqual(describeOverview(started), {
    title: '오늘 신규 공고',
    status: '발견 위치에 표시 중',
    count: 0,
  });
  const introNotice = { district: '경기도 고양시', breedLabel: '믹스견' };
  const running = createApp({
    replay: { ...replay, introNotice, introCount: 7 },
  });
  assert.deepEqual(describeOverview(running), {
    title: '오늘 신규 공고',
    status: '경기 고양시 · 믹스견',
    count: 7,
  });
});

test('재생 중에는 그날의 신규 공고와 그날까지의 누적 수를 적는다', () => {
  const replay = { mode: 'playback', currentDay: YESTERDAY };
  assert.deepEqual(describeOverview(createApp({ replay })), {
    title: '12월 24일 신규 공고 2건',
    status: '누적 공고',
    count: 3,
  });
});

test('실종 위치를 지정하면 검색 범위와 확인할 공고 수를 적는다', () => {
  const app = createApp({ state: { place: YEONNAM, radiusKm: 5 } });
  assert.deepEqual(describeNearby(summarizeNearby(app)), {
    title: '연남동 반경 5km',
    status: '09:17 기준 · 서울 마포구',
    count: 4,
  });
});

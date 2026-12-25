import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { EVENTS, Metrics } from '../../site/static/js/state/metrics.js';
import { freezeToday } from './support/fixtures.js';
import { MemoryStorage } from './support/memoryStorage.js';

const DAY_MS = 24 * 60 * 60 * 1000;
let requests;

/** 브라우저의 Image 요청을 기록만 하는 가짜 */
class FakeImage {
  set src(url) {
    this.url = url;
    requests.push(new URL(url));
  }
}

beforeEach(() => {
  freezeToday();
  requests = [];
  globalThis.Image = FakeImage;
  globalThis.document = { referrer: '' };
});
afterEach(() => {
  mock.timers.reset();
  delete globalThis.Image;
  delete globalThis.document;
});

const createMetrics = ({ siteCode = 'example', search = '', storage } = {}) =>
  new Metrics({ siteCode, search, storage: storage ?? new MemoryStorage() });
const sentPaths = () => requests.map((url) => url.searchParams.get('p'));

test('같은 사건은 하루에 한 번만 보낸다', () => {
  const metrics = createMetrics();
  metrics.track(EVENTS.CALL);
  metrics.track(EVENTS.CALL);
  assert.deepEqual(sentPaths(), ['call']);
  mock.timers.tick(DAY_MS);
  metrics.track(EVENTS.CALL);
  assert.deepEqual(sentPaths(), ['call', 'call']);
});

test('다음 날 다시 열면 재방문으로 센다', () => {
  const storage = new MemoryStorage();
  createMetrics({ storage }).trackVisit();
  createMetrics({ storage }).trackVisit();
  assert.deepEqual(sentPaths(), ['/', '/']);
  mock.timers.tick(DAY_MS);
  createMetrics({ storage }).trackVisit();
  assert.deepEqual(sentPaths(), ['/', '/', '/', 'return-visit']);
});

test('실종 위치와 날짜를 입력하고 서로 다른 공고 3건을 확인하면 실사용자로 센다', () => {
  const metrics = createMetrics();
  const searchState = { place: { name: '연남동' }, lostDay: '20261220' };
  ['1', '2', '2'].forEach((id) => metrics.trackNoticeView({ id }, searchState));
  metrics.trackNoticeView({ id: '3' }, { ...searchState, lostDay: '' });
  assert.deepEqual(sentPaths(), []);
  metrics.trackNoticeView({ id: '3' }, searchState);
  assert.deepEqual(sentPaths(), ['active-user']);
});

test('제작자의 기기는 한 번 지정하면 계속 제외한다', () => {
  const storage = new MemoryStorage();
  createMetrics({ storage, search: '?me=1' }).trackVisit();
  createMetrics({ storage }).trackVisit();
  assert.equal(requests.length, 0);
  createMetrics({ storage, search: '?me=0' }).trackVisit();
  assert.equal(requests.length, 1);
});

test('유입 경로를 함께 보낸다', () => {
  createMetrics({ search: '?utm_campaign=vet-qr' }).trackVisit();
  assert.equal(requests[0].searchParams.get('q'), '?utm_campaign=vet-qr');
});

test('집계 코드가 없거나 잘못되면 아무것도 보내지 않는다', () => {
  createMetrics({ siteCode: '' }).trackVisit();
  createMetrics({ siteCode: 'example.com/x' }).trackVisit();
  assert.equal(requests.length, 0);
});

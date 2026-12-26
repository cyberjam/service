import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  clusterBySearchArea,
  clusterNotices,
  findSplitZoom,
} from '../../site/static/js/map/noticeClusters.js';

const ZOOM = 10;
const WORLD_SIZE_PX = 256 * 2 ** ZOOM;
const CLUSTER_RADIUS_PX = 48;

/** 확대 수준 10 에서 (x, y) 픽셀에 놓이는 가상 공고 */
const noticeAt = (id, x, y) => ({
  id,
  mapX: x / WORLD_SIZE_PX,
  mapY: y / WORLD_SIZE_PX,
});

/** 묶음마다 공고 id 를 잇는다. ['a+b', 'c'] */
const summarize = (clusters) =>
  clusters.map(({ notices }) => notices.map(({ id }) => id).join('+'));

const distanceBetween = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** 매번 같은 값을 내는 의사 난수. 0 이상 1 미만 */
const createRandom = (seed) => {
  let value = seed;
  return () => {
    value = (value * 1103515245 + 12345) % 2 ** 31;
    return value / 2 ** 31;
  };
};

test('대표 공고에서 48px 보다 가까운 공고만 한 핀으로 묶는다', () => {
  const notices = [
    noticeAt('a', 100, 100),
    noticeAt('b', 147, 100),
    noticeAt('c', 100, 148),
  ];
  assert.deepEqual(summarize(clusterNotices(notices, ZOOM)), ['a+b', 'c']);
});

test('확대하면 묶인 공고가 나뉜다', () => {
  const notices = [noticeAt('a', 100, 100), noticeAt('b', 130, 100)];
  assert.deepEqual(summarize(clusterNotices(notices, ZOOM)), ['a+b']);
  assert.deepEqual(summarize(clusterNotices(notices, ZOOM + 1)), ['a', 'b']);
});

test('묶인 공고가 처음 나뉘는 줌을 찾는다', () => {
  const range = { zoom: ZOOM, maxZoom: 15 };
  const notices = [noticeAt('a', 100, 100), noticeAt('b', 130, 100)];
  // 30px 떨어진 공고는 한 단계 확대해야 48px 넘게 벌어진다
  assert.equal(findSplitZoom(notices, range), ZOOM + 1);

  const lastZoom = { zoom: ZOOM, maxZoom: ZOOM + 1 };
  assert.equal(findSplitZoom(notices, lastZoom), ZOOM + 1);

  const farther = [...notices, noticeAt('c', 140, 100)];
  assert.equal(findSplitZoom(farther, range), ZOOM + 0.5);
});

test('같은 자리에 있거나 더 확대할 수 없으면 나뉘는 줌이 없다', () => {
  const samePlace = [noticeAt('a', 100, 100), noticeAt('b', 100, 100)];
  assert.equal(findSplitZoom(samePlace, { zoom: ZOOM, maxZoom: 15 }), null);

  const nearby = [noticeAt('a', 100, 100), noticeAt('b', 130, 100)];
  assert.equal(findSplitZoom(nearby, { zoom: ZOOM, maxZoom: ZOOM }), null);
});

test('목록에서 앞선 공고가 묶음의 대표가 된다', () => {
  const notices = [noticeAt('b', 130, 100), noticeAt('a', 100, 100)];
  const [cluster] = clusterNotices(notices, ZOOM);
  assert.equal(cluster.representative.id, 'b');
  assert.equal(cluster.notices[0], cluster.representative);
});

test('색인 칸의 경계를 사이에 둔 공고도 묶는다', () => {
  const corner = CLUSTER_RADIUS_PX * 3;
  const notices = [
    noticeAt('center', corner + 1, corner + 1),
    noticeAt('upper-left', corner - 5, corner - 5),
    noticeAt('upper-right', corner + 30, corner - 5),
    noticeAt('lower-left', corner - 5, corner + 30),
  ];
  assert.equal(clusterNotices(notices, ZOOM).length, 1);
});

test('가까운 묶음이 여럿이면 가장 가까운 묶음에 넣는다', () => {
  const notices = [
    noticeAt('left', 100, 100),
    noticeAt('right', 160, 100),
    noticeAt('near-left', 125, 100),
    noticeAt('near-right', 135, 100),
  ];
  assert.deepEqual(summarize(clusterNotices(notices, ZOOM)), [
    'left+near-left',
    'right+near-right',
  ]);
});

test('공고가 많아도 빠뜨리거나 두 번 넣지 않고, 핀끼리 겹치지 않는다', () => {
  const random = createRandom(7);
  const notices = Array.from({ length: 2000 }, (_, index) =>
    noticeAt(`${index}`, random() * 1500, random() * 1500),
  );
  const clusters = clusterNotices(notices, ZOOM);

  const clusteredIds = clusters.flatMap((cluster) =>
    cluster.notices.map(({ id }) => id),
  );
  assert.equal(clusteredIds.length, notices.length);
  assert.equal(new Set(clusteredIds).size, notices.length);

  const hasOverlap = clusters.some((cluster, index) =>
    clusters
      .slice(index + 1)
      .some(
        ({ position }) =>
          distanceBetween(position, cluster.position) < CLUSTER_RADIUS_PX,
      ),
  );
  assert.equal(hasOverlap, false);
});

test('검색 범위 안과 밖의 공고는 가까워도 따로 묶는다', () => {
  const notices = [
    noticeAt('outside', 100, 100),
    noticeAt('inside', 110, 100),
    noticeAt('another-inside', 120, 100),
  ];
  const isInside = ({ id }) => id !== 'outside';
  const clusters = clusterBySearchArea(notices, { zoom: ZOOM, isInside });
  assert.deepEqual(summarize(clusters), ['inside+another-inside', 'outside']);
});

test('공고가 없으면 묶음도 없다', () => {
  assert.deepEqual(clusterNotices([], ZOOM), []);
});

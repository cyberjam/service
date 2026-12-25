import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  distanceKm,
  formatDistance,
  mercatorX,
  mercatorY,
} from '../../site/static/js/domain/geo.js';

const SEOUL_STATION = { lng: 126.9707, lat: 37.5547 };
const BUSAN_STATION = { lng: 129.0415, lat: 35.1151 };

test('두 지점의 직선거리를 구한다', () => {
  const distance = distanceKm(SEOUL_STATION, BUSAN_STATION);
  assert.ok(Math.abs(distance - 328) < 3, `${distance}`);
  assert.equal(distanceKm(SEOUL_STATION, SEOUL_STATION), 0);
});

test('메르카토르 좌표는 0과 1 사이에서 동쪽과 남쪽으로 커진다', () => {
  assert.equal(mercatorX(0), 0.5);
  assert.ok(Math.abs(mercatorY(0) - 0.5) < 1e-12);
  assert.ok(mercatorX(BUSAN_STATION.lng) > mercatorX(SEOUL_STATION.lng));
  assert.ok(mercatorY(BUSAN_STATION.lat) > mercatorY(SEOUL_STATION.lat));
});

test('거리는 멀수록 덜 자세히 표시한다', () => {
  assert.equal(formatDistance(0.02), '약 100m');
  assert.equal(formatDistance(0.34), '약 300m');
  assert.equal(formatDistance(1.24), '약 1.2km');
  assert.equal(formatDistance(15.4), '약 15km');
});

import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { bundleIdOf, TileSource } from '../../site/static/js/map/tileSource.js';

/** 레이어가 없는 타일 */
const EMPTY_TILE = 'AA==';

/** 상세 묶음 218_99 에 속하는 타일들 */
const FAR_TILE = { x: 218, y: 99, z: 8 };
const NEAR_TILE = { x: 1746, y: 793, z: 11 };
const NEAR_TILE_CHILD = { x: 3493, y: 1586, z: 12 };
const MISSING_NEAR_TILE = { x: 1747, y: 793, z: 11 };

const NAMES = [['홍대입구역', 126.9244, 37.5571, 3]];

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
afterEach(() => mock.timers.reset());

/** 약속에 이어 붙인 처리가 끝날 때까지 기다린다 */
const settle = () => Promise.resolve().then(() => {});

const createSource = (loadNear) => {
  const events = [];
  const load = mock.fn(loadNear);
  const source = new TileSource(
    {
      far: { '218_99': EMPTY_TILE, o54_24: EMPTY_TILE },
      regions: { nearTiles: ['218_99'] },
      loadNear: load,
    },
    {
      onBundleChange: (bundleId) => events.push(bundleId),
      onNamesLoaded: (names) => events.push(names),
    },
  );
  return { source, events, load };
};

const loadBundle = async () => ({
  tiles: { '1746_793': EMPTY_TILE },
  names: NAMES,
});

const describePieces = (source, tile) =>
  source.piecesFor(tile).map((piece) => [piece.source, piece.area]);

test('상세 묶음은 상세 자료로 그리는 줌에만 있다', () => {
  assert.equal(bundleIdOf({ x: 436, y: 198, z: 9 }), null);
  assert.equal(bundleIdOf({ x: 873, y: 396, z: 10 }), '218_99');
  assert.equal(bundleIdOf(NEAR_TILE_CHILD), '218_99');
});

test('넓은 줌은 넓은 타일로 덮고, 없는 구역은 한국 바깥 타일을 잘라 쓴다', () => {
  const { source } = createSource(loadBundle);
  const outerTile = { x: 54, y: 24, z: 6 };
  const pieces = describePieces(source, { x: 109, y: 49, z: 7 });
  assert.equal(pieces.length, 4);
  assert.deepEqual(pieces[0], [outerTile, { x: 218, y: 98, z: 8 }]);
  assert.deepEqual(pieces[1], [FAR_TILE, FAR_TILE]);
});

test('자료가 없는 구역은 조각에서 뺀다', () => {
  const { source } = createSource(loadBundle);
  assert.deepEqual(source.piecesFor({ x: 0, y: 0, z: 8 }), []);
});

test('상세 묶음을 받는 동안에는 넓은 타일을 잘라 쓴다', async () => {
  const { source, events } = createSource(loadBundle);
  source.request(NEAR_TILE_CHILD);
  assert.deepEqual(describePieces(source, NEAR_TILE_CHILD), [
    [FAR_TILE, NEAR_TILE],
  ]);
  await settle();
  assert.deepEqual(events, ['218_99', NAMES]);
  assert.deepEqual(describePieces(source, NEAR_TILE_CHILD), [
    [NEAR_TILE, NEAR_TILE],
  ]);
});

test('묶음을 받아도 없는 상세 타일은 넓은 타일로 채운다', async () => {
  const { source } = createSource(loadBundle);
  source.request(MISSING_NEAR_TILE);
  await settle();
  assert.deepEqual(describePieces(source, MISSING_NEAR_TILE), [
    [FAR_TILE, MISSING_NEAR_TILE],
  ]);
});

test('묶음은 한 번만 요청하고, 상세 자료가 없는 지역은 요청하지 않는다', () => {
  const { source, load } = createSource(loadBundle);
  source.request(NEAR_TILE);
  source.request(NEAR_TILE_CHILD);
  source.request(FAR_TILE);
  source.request({ x: 1600, y: 793, z: 11 });
  assert.deepEqual(
    load.mock.calls.map((call) => call.arguments),
    [['218_99']],
  );
});

test('묶음을 받지 못하면 4초 뒤에 다시 그리게 해서 다시 요청할 수 있게 한다', async () => {
  const { source, events, load } = createSource(async () => {
    throw new Error('연결 끊김');
  });
  source.request(NEAR_TILE);
  await settle();
  mock.timers.tick(3999);
  source.request(NEAR_TILE);
  assert.equal(load.mock.callCount(), 1);
  mock.timers.tick(1);
  assert.deepEqual(events, ['218_99']);
  source.request(NEAR_TILE);
  assert.equal(load.mock.callCount(), 2);
});

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  decodeTile,
  LAYER,
  TILE_GRID,
  TileSet,
} from '../../site/static/js/map/tileDecoder.js';

const BASE_DATA_URL = new URL('../../site/static/base/', import.meta.url);

/** 이웃 타일과 이어져 보이도록 자료를 타일 밖까지 조금 넘겨 만든 폭 */
const TILE_BLEED = 16;

/** Path2D 대신 링마다 점을 기록한다 */
class RecordedPath {
  rings = [];

  closedCount = 0;

  moveTo(x, y) {
    this.rings.push([[x, y]]);
  }

  lineTo(x, y) {
    this.rings.at(-1).push([x, y]);
  }

  closePath() {
    this.closedCount += 1;
  }
}

const decode = (tile) => decodeTile(tile, () => new RecordedPath());

const readBaseData = (name) =>
  JSON.parse(readFileSync(new URL(name, BASE_DATA_URL), 'utf8'));

const readNearTiles = () =>
  readdirSync(new URL('near/', BASE_DATA_URL)).flatMap((name) =>
    Object.values(readBaseData(`near/${name}`).tiles),
  );

const toVarint = (value) =>
  value < 128
    ? [value]
    : [(value % 128) + 128, ...toVarint(Math.floor(value / 128))];

const toZigzag = (delta) => (delta < 0 ? -2 * delta - 1 : 2 * delta);

const encode = (integers) =>
  btoa(String.fromCharCode(...integers.flatMap(toVarint)));

/** 링 하나: 점 수와 증분 */
const ring = (...deltas) => [deltas.length, ...deltas.flat().map(toZigzag)];

const isInsideTile = ([x, y]) =>
  [x, y].every(
    (value) => value >= -TILE_BLEED && value <= TILE_GRID + TILE_BLEED,
  );

test('증분을 더해 점을 잇고 선은 닫지 않는다', () => {
  const line = ring([10, 20], [300, -5], [-1, 0]);
  const layers = decode(encode([1, LAYER.MOTORWAY, 1, 1, ...line]));
  const path = layers.get(LAYER.MOTORWAY);
  assert.deepEqual(path.rings, [
    [
      [10, 20],
      [310, 15],
      [309, 15],
    ],
  ]);
  assert.equal(path.closedCount, 0);
});

test('면은 내부 링까지 닫고, 레이어마다 경로를 나눈다', () => {
  const outline = ring([0, 0], [900, 0], [0, 900]);
  const hole = ring([400, 200], [200, 0], [0, 200]);
  const lake = [LAYER.WATER, 1, 2, ...outline, ...hole];
  const river = [LAYER.RIVER, 1, 1, ...ring([5, 5], [1, 1])];
  const layers = decode(encode([2, ...lake, ...river]));
  assert.deepEqual([...layers.keys()], [LAYER.WATER, LAYER.RIVER]);
  assert.equal(layers.get(LAYER.WATER).closedCount, 2);
  assert.deepEqual(layers.get(LAYER.WATER).rings[1][0], [400, 200]);
  assert.equal(layers.get(LAYER.RIVER).rings.length, 1);
});

test('실제 타일은 알려진 레이어만 담고 모든 점이 타일 안에 있다', () => {
  const tiles = [
    ...Object.values(readBaseData('far.json')),
    ...readNearTiles(),
  ];
  const knownLayers = Object.values(LAYER);
  assert.ok(tiles.length > 600);
  tiles.forEach((tile) =>
    decode(tile).forEach((path, layer) => {
      assert.ok(knownLayers.includes(layer), `알 수 없는 레이어 ${layer}`);
      assert.ok(path.rings.length > 0);
      assert.ok(path.rings.flat().every(isInsideTile));
    }),
  );
});

test('한국 바깥 타일에는 바다의 모양만 있다', () => {
  const outerTiles = Object.entries(readBaseData('far.json')).filter(([name]) =>
    name.startsWith('o'),
  );
  assert.ok(outerTiles.length > 0);
  outerTiles.forEach(([, tile]) =>
    assert.deepEqual([...decode(tile).keys()], [LAYER.WATER]),
  );
});

test('타일 묶음은 같은 타일을 한 번만 해석하고, 없는 타일은 undefined 다', (context) => {
  globalThis.Path2D = RecordedPath;
  context.after(() => delete globalThis.Path2D);
  const tileSet = new TileSet({ '1_2': encode([0]) });
  assert.ok(tileSet.get('1_2') instanceof Map);
  assert.equal(tileSet.get('1_2'), tileSet.get('1_2'));
  assert.equal(tileSet.get('3_4'), undefined);
});

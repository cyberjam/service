import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createStrokes, widthAt } from '../../site/static/js/map/lineStyles.js';
import { LAYER } from '../../site/static/js/map/tileDecoder.js';

const findStrokes = (zoom, layer) =>
  createStrokes(zoom).filter((stroke) => stroke.layer === layer);

test('표에 없는 줌의 두께는 앞뒤 값에 비례해서 정한다', () => {
  const widths = { 9: 1, 12: 2.5, 15: 5 };
  assert.equal(widthAt(widths, 12), 2.5);
  assert.equal(widthAt(widths, 10), 1.5);
  assert.equal(widthAt(widths, 8), 0);
  assert.equal(widthAt(widths, 16), 5);
});

test('표의 첫 줌보다 낮은 줌에서는 선을 그리지 않는다', () => {
  assert.deepEqual(createStrokes(5), []);
  assert.deepEqual(findStrokes(10, LAYER.TOWN_BOUNDARY), []);
  assert.equal(findStrokes(11, LAYER.TOWN_BOUNDARY).length, 1);
});

test('가는 도로는 테두리 색 선 하나로, 굵은 도로는 테두리 위에 겹쳐 그린다', () => {
  const colorsAt = (zoom) =>
    findStrokes(zoom, LAYER.MOTORWAY).map(({ color }) => color);
  assert.deepEqual(colorsAt(6), ['highwayEdge']);
  assert.deepEqual(colorsAt(9), ['highwayEdge', 'highway']);
});

test('도로 테두리는 모든 도로의 표면보다 먼저 그린다', () => {
  const colors = createStrokes(15).map(({ color }) => color);
  const lastEdge = colors.findLastIndex((color) => color.endsWith('Edge'));
  const firstSurface = colors.findIndex((color) =>
    ['road', 'highway'].includes(color),
  );
  assert.ok(lastEdge < firstSurface);
});

test('철도와 시·군·구 경계는 줌 12부터 점선이다', () => {
  [LAYER.RAIL, LAYER.DISTRICT_BOUNDARY].forEach((layer) => {
    const [before] = findStrokes(11, layer);
    const [after] = findStrokes(12, layer);
    assert.deepEqual(before.dash, []);
    assert.equal(after.dash.length, 2);
  });
});

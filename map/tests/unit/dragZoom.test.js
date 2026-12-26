import assert from 'node:assert/strict';
import { test } from 'node:test';

import { gapAfterDrag } from '../../site/static/js/map/dragZoom.js';

test('아래로 끌면 확대되고, 같은 만큼 위로 끌면 그 비율로 축소된다', () => {
  const start = gapAfterDrag(0);
  assert.ok(gapAfterDrag(100) > start);
  assert.ok(gapAfterDrag(-100) < start);
  assert.equal(
    Math.round((gapAfterDrag(100) * gapAfterDrag(-100)) / start),
    start,
  );
});

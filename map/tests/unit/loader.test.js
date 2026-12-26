import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { loadBaseData } from '../../site/static/js/data/loader.js';

afterEach(() => mock.restoreAll());

/** 여러 조각으로 나눠 보내는 응답 */
const respondInChunks = (...texts) => {
  const encoder = new TextEncoder();
  const body = ReadableStream.from(texts.map((text) => encoder.encode(text)));
  mock.method(globalThis, 'fetch', async () => new Response(body));
};

test('자료를 조금씩 받을 때마다 기록을 남긴다', async () => {
  respondInChunks('{"name":', '"연남동"}');
  const mark = mock.method(performance, 'mark', () => {});

  assert.deepEqual(await loadBaseData('labels.json'), { name: '연남동' });
  await setImmediate();
  assert.equal(mark.mock.callCount(), 2);
});

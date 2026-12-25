import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Store } from '../../site/static/js/state/store.js';
import { YEONNAM } from './support/fixtures.js';
import { MemoryStorage } from './support/memoryStorage.js';

test('바뀐 상태를 저장한 뒤에 알린다', () => {
  const storage = new MemoryStorage();
  const store = new Store(storage);
  const notified = [];
  store.subscribe(() =>
    notified.push([store.state.species, storage.read().species]),
  );
  store.update({ place: YEONNAM, species: 'dog' });
  assert.deepEqual(notified, [['dog', 'dog']]);
  assert.equal(new Store(storage).state.species, 'dog');
});

test('실종 조건을 초기화해도 공고별 응답은 남는다', () => {
  const store = new Store(new MemoryStorage());
  store.update({ place: YEONNAM, verdicts: { 1: 'rejected' } });
  store.resetSearch();
  assert.equal(store.state.place, null);
  assert.deepEqual(store.state.verdicts, { 1: 'rejected' });
});

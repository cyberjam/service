import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isKnownAddress } from '../../site/static/js/state/knownAddresses.js';
import { toShareHash } from '../../site/static/js/state/shareLink.js';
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

test('저장소가 막혀 있으면 저장하지 못했다고 알리고 상태는 그대로 쓴다', () => {
  const saving = new Store(new MemoryStorage());
  saving.update({ place: YEONNAM });
  assert.equal(saving.isSaved, true);

  const blocked = new Store({ read: () => null, write: () => false });
  blocked.update({ place: YEONNAM });
  assert.equal(blocked.isSaved, false);
  assert.deepEqual(blocked.state.place, YEONNAM);
});

test('조건을 바꿀 때마다 주소창에 표시할 주소를 기억한다', () => {
  const store = new Store(new MemoryStorage());
  store.update({ place: YEONNAM });
  const bookmark = toShareHash(store.state);
  store.update({ preferredRadiusKm: 5 });
  assert.notEqual(toShareHash(store.state), bookmark);
  assert.equal(isKnownAddress(store.state, bookmark), true);
});

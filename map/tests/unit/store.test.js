import assert from 'node:assert/strict';
import { test } from 'node:test';

import { VERDICT } from '../../site/static/js/domain/verdict.js';
import { isKnownAddress } from '../../site/static/js/state/knownAddresses.js';
import {
  fromShareHash,
  toShareHash,
} from '../../site/static/js/state/shareLink.js';
import { Store } from '../../site/static/js/state/store.js';
import {
  clearPlace,
  recordVerdict,
} from '../../site/static/js/state/transitions.js';
import { createCatalog, createRecord, YEONNAM } from './support/fixtures.js';
import { MemoryStorage } from './support/memoryStorage.js';

const ANSWERS = { 1: VERDICT.REJECTED, 2: VERDICT.HELD };

/** 연남동에서 약 1km 떨어진 다른 위치 */
const NEXT_TOWN = { ...YEONNAM, name: '옆 동네', lat: YEONNAM.lat + 0.009 };

/** 저장소 하나를 함께 쓰는 탭 두 개 */
const openTabs = () => {
  const storage = new MemoryStorage();
  return { storage, tab: new Store(storage), otherTab: new Store(storage) };
};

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

test('다른 탭에서 한 응답을 가져오면 이 탭에서 저장해도 없어지지 않는다', () => {
  const { storage, tab, otherTab } = openTabs();
  const [notice] = createCatalog([createRecord()]).notices;
  const answers = recordVerdict(otherTab.state, notice, VERDICT.CANDIDATE);
  otherTab.update(answers);
  assert.equal(tab.syncAnswers(), true);
  tab.update({ place: YEONNAM });
  const { verdicts, candidateDetails } = storage.read();
  assert.deepEqual({ verdicts, candidateDetails }, answers);
  assert.equal(isKnownAddress(tab.state, toShareHash(tab.state)), true);

  tab.update({ verdicts: {}, candidateDetails: {} });
  assert.equal(otherTab.syncAnswers(), true);
  assert.deepEqual(otherTab.state.verdicts, {});
});

test('다른 탭의 실종 조건은 가져오지 않는다', () => {
  const { tab, otherTab } = openTabs();
  tab.update({ place: YEONNAM, species: 'dog' });
  otherTab.update({ species: 'cat', verdicts: ANSWERS });
  tab.syncAnswers();
  const { place, species, verdicts } = tab.state;
  assert.deepEqual([place, species, verdicts], [YEONNAM, 'dog', ANSWERS]);
});

test('실종 위치가 다른 탭에서 표시한 후보는 가져오되 이 탭의 주소에는 담지 않는다', () => {
  /** 다른 탭에서 후보를 표시한 뒤, 연남동을 찾는 탭의 주소에 담기는 후보 */
  const sharedAfter = (otherState, ownState = {}) => {
    const { tab, otherTab } = openTabs();
    tab.update({ place: YEONNAM, ...ownState });
    otherTab.update({ verdicts: { 1: VERDICT.CANDIDATE }, ...otherState });
    tab.syncAnswers();
    assert.deepEqual(tab.state.verdicts, otherTab.state.verdicts);
    return fromShareHash(toShareHash(tab.state)).candidateIds;
  };
  const separated = { otherSearchCandidateIds: ['1'] };
  assert.deepEqual(sharedAfter({ place: NEXT_TOWN }), []);
  assert.deepEqual(sharedAfter({ place: YEONNAM, ...separated }), []);
  assert.deepEqual(sharedAfter({ place: YEONNAM }), ['1']);
  assert.deepEqual(sharedAfter({ place: null }), ['1']);
  // 위치가 같은 탭에서 다시 표시하면 이 탭에서 찾는 동물의 후보가 된다
  assert.deepEqual(sharedAfter({ place: YEONNAM }, separated), ['1']);
  // 이 탭에서 먼저 표시한 후보는 계속 담는다
  const own = { 2: VERDICT.CANDIDATE };
  const both = { ...own, 1: VERDICT.CANDIDATE };
  assert.deepEqual(
    sharedAfter({ place: NEXT_TOWN, verdicts: both }, { verdicts: own }),
    ['2'],
  );
  // 다른 탭의 응답을 다시 가져와도, 전에 구분한 후보는 담지 않는다
  assert.deepEqual(
    sharedAfter(
      { place: YEONNAM, verdicts: both },
      { verdicts: own, otherSearchCandidateIds: ['2'] },
    ),
    ['1'],
  );
});

test('다른 위치를 찾던 탭이 초기화한 뒤에도 그 탭의 후보는 담지 않는다', () => {
  const { tab, otherTab } = openTabs();
  tab.update({ place: YEONNAM, knownNoticeIds: [] });
  otherTab.update({
    place: NEXT_TOWN,
    knownNoticeIds: [],
    verdicts: { 1: VERDICT.CANDIDATE },
  });
  otherTab.update(clearPlace(otherTab.state));
  tab.syncAnswers();
  assert.deepEqual(fromShareHash(toShareHash(tab.state)).candidateIds, []);
});

test('가져온 응답은 한 번만 알리고 저장하지 않아, 두 탭이 번갈아 저장하지 않는다', () => {
  const { storage, tab, otherTab } = openTabs();
  const notified = [];
  tab.subscribe(() => notified.push(tab.state.verdicts));
  otherTab.update({ verdicts: ANSWERS });
  const saved = storage.read();
  assert.equal(tab.syncAnswers(), true);
  assert.equal(tab.syncAnswers(), false);
  assert.deepEqual(notified, [ANSWERS]);
  assert.equal(storage.read(), saved);
});

test('저장된 응답이 없거나 손상됐으면 이 탭의 응답을 유지한다', () => {
  const { storage, tab } = openTabs();
  tab.update({ verdicts: ANSWERS });
  [
    null,
    '손상된 값',
    {},
    { verdicts: '손상된 값', candidateDetails: {} },
    { verdicts: { 1: '없는 응답' }, candidateDetails: {} },
    { verdicts: {}, candidateDetails: [] },
  ].forEach((saved) => {
    storage.write(saved);
    assert.equal(tab.syncAnswers(), false);
    assert.deepEqual(tab.state.verdicts, ANSWERS);
  });
});

test('저장하지 못한 응답을 저장소의 이전 응답으로 바꾸지 않는다', () => {
  const { storage, tab } = openTabs();
  tab.update({ verdicts: { 1: VERDICT.HELD } });
  storage.write = () => false;
  tab.update({ verdicts: ANSWERS });
  assert.equal(tab.syncAnswers(), false);
  assert.deepEqual(tab.state.verdicts, ANSWERS);
});

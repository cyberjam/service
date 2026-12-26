import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { NO_APPEARANCE } from '../../site/static/js/domain/appearance.js';
import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import { VERDICT } from '../../site/static/js/domain/verdict.js';
import {
  fromShareHash,
  toShareHash,
} from '../../site/static/js/state/shareLink.js';
import {
  acknowledgeNotice,
  applySharedSearch,
  clearFilters,
  clearRejected,
  recordVerdict,
  resumeVisit,
  selectPlace,
  selectRadius,
  selectSpecies,
} from '../../site/static/js/state/transitions.js';
import {
  createCatalog,
  createRecord,
  createState,
  freezeToday,
  YEONNAM,
} from './support/fixtures.js';

/** 연남동에서 약 1km 떨어진 다른 위치 */
const NEXT_TOWN = { ...YEONNAM, name: '옆 동네', lat: YEONNAM.lat + 0.009 };

/** 연남동을 지정한 뒤 공고가 한 건 더 올라온 상황 */
const createNextVisit = () => {
  const known = createRecord();
  const added = createRecord();
  const firstVisit = createCatalog([known]);
  const saved = createState(selectPlace(firstVisit, createState(), YEONNAM));
  const catalog = createCatalog([known, added]);
  const newIdsAfter = (changes) =>
    new NoticeFinder(catalog, { ...saved, ...changes })
      .newOnes()
      .map(({ id }) => id);
  return { catalog, saved, added, newIdsAfter };
};

/** 이 상태의 주소를 북마크하거나 공유했다가 다시 연 것 */
const reopenLink = (state) => fromShareHash(toShareHash(createState(state)));

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

test('다음 방문에서 그사이 올라온 공고만 신규가 된다', () => {
  const { catalog, saved, added, newIdsAfter } = createNextVisit();
  const resumed = resumeVisit(catalog, saved);
  assert.deepEqual(newIdsAfter(resumed), [added.id]);

  const seen = acknowledgeNotice({ ...saved, ...resumed }, added);
  assert.deepEqual(newIdsAfter(seen), []);
});

test('같은 위치를 다시 지정하거나 링크로 열어도 신규 표시가 남는다', () => {
  const { catalog, saved, added, newIdsAfter } = createNextVisit();
  const select = (place) => selectPlace(catalog, saved, place);
  const open = (state) => applySharedSearch(catalog, saved, reopenLink(state));

  assert.deepEqual(newIdsAfter(select(YEONNAM)), [added.id]);
  assert.deepEqual(
    newIdsAfter(open({ place: YEONNAM, preferredRadiusKm: 5 })),
    [added.id],
  );
  assert.deepEqual(newIdsAfter(select(NEXT_TOWN)), []);
  assert.deepEqual(newIdsAfter(open({ place: NEXT_TOWN })), []);
});

/** 실종 조건을 저장해 둔 기기에서 링크를 열면 남는 조건 */
const openLinkOn = (saved, link) => {
  const changes = applySharedSearch(createCatalog([]), saved, reopenLink(link));
  const { species, lostDay, appearance } = { ...saved, ...changes };
  return { species, lostDay, ...appearance };
};

test('위치가 같은 링크는 담긴 조건만 바꾸고, 위치가 다르면 모두 바꾼다', () => {
  const kept = { species: 'dog', lostDay: '20261224' };
  const appearance = { color: 'white', size: 'small', age: '', sex: '' };
  const poodle = { ...appearance, breed: '푸들' };
  const saved = createState({ place: YEONNAM, ...kept, appearance: poodle });

  assert.deepEqual(openLinkOn(saved, { place: YEONNAM }), {
    ...kept,
    ...poodle,
  });
  assert.deepEqual(openLinkOn(saved, { place: YEONNAM, species: 'cat' }), {
    ...kept,
    ...poodle,
    species: 'cat',
    size: '',
    breed: '',
  });
  assert.deepEqual(openLinkOn(saved, { place: NEXT_TOWN }), {
    species: null,
    lostDay: '',
    ...NO_APPEARANCE,
  });
});

test('목록에서 사라진 공고는 기억에서 지운다', () => {
  const state = createState({
    place: YEONNAM,
    knownNoticeIds: ['사라진 공고'],
  });
  const { knownNoticeIds } = resumeVisit(createCatalog([]), state);
  assert.deepEqual(knownNoticeIds, []);
});

test('종류를 바꾸면 품종 조건을 지우고, 고양이는 크기 조건도 지운다', () => {
  const catalog = createCatalog([]);
  const appearance = { color: 'white', size: 'small', breed: '푸들' };
  const state = createState({ appearance });
  const dog = selectSpecies(catalog, state, 'dog').appearance;
  assert.deepEqual([dog.color, dog.size, dog.breed], ['white', 'small', '']);
  const cat = selectSpecies(catalog, state, 'cat').appearance;
  assert.deepEqual([cat.color, cat.size, cat.breed], ['white', '', '']);
  const all = clearFilters(catalog, state);
  assert.equal(all.species, null);
  assert.equal(all.appearance.color, '');
});

test('직접 선택한 반경은 실종 위치를 바꾸기 전까지 지명의 크기보다 우선한다', () => {
  const catalog = createCatalog([createRecord()]);
  const place = { ...YEONNAM, sizeKm: 6 };
  const apply = (state, changes) => ({ ...state, ...changes });

  const selected = createState(selectPlace(catalog, createState(), place));
  assert.equal(selected.radiusKm, 10);
  const chosen = apply(selected, selectRadius(3));
  assert.equal(chosen.radiusKm, 3);
  const filtered = apply(chosen, selectSpecies(catalog, chosen, 'dog'));
  assert.equal(filtered.radiusKm, 3);

  const moved = apply(chosen, selectPlace(catalog, chosen, place));
  assert.equal(moved.preferredRadiusKm, 3);
  assert.equal(moved.radiusKm, 10);
});

test('응답을 기록하고 지운다', () => {
  const notice = { id: '1' };
  const recorded = createState(
    recordVerdict(createState(), notice, VERDICT.HELD),
  );
  assert.deepEqual(recorded.verdicts, { 1: 'held' });
  assert.deepEqual(recordVerdict(recorded, notice, undefined).verdicts, {});
});

test('제외한 공고만 복원하고 보류와 우리 아이 후보는 유지한다', () => {
  const state = createState({
    verdicts: { 1: 'rejected', 2: 'held', 3: 'candidate' },
  });
  assert.deepEqual(clearRejected(state).verdicts, {
    2: 'held',
    3: 'candidate',
  });
});

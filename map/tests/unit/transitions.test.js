import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import { VERDICT } from '../../site/static/js/domain/verdict.js';
import {
  acknowledgeNotice,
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

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

test('다음 방문에서 그사이 올라온 공고만 신규가 된다', () => {
  const known = createRecord();
  const added = createRecord();
  const firstVisit = createCatalog([known]);
  const saved = createState(selectPlace(firstVisit, createState(), YEONNAM));

  const nextVisit = createCatalog([known, added]);
  const resumed = { ...saved, ...resumeVisit(nextVisit, saved) };
  const newIds = (state) =>
    new NoticeFinder(nextVisit, state).newOnes().map(({ id }) => id);

  assert.deepEqual(newIds(resumed), [added.id]);
  const afterSeen = { ...resumed, ...acknowledgeNotice(resumed, added) };
  assert.deepEqual(newIds(afterSeen), []);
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

test('직접 고른 반경은 지명의 크기보다 우선한다', () => {
  const state = createState({ place: { ...YEONNAM, radiusKm: 8 } });
  const changes = selectRadius(state, 3);
  assert.equal(changes.radiusKm, 3);
  assert.equal(changes.preferredRadiusKm, 3);
  assert.equal(changes.place.radiusKm, 0);
});

test('응답을 기록하고 지운다', () => {
  const notice = { id: '1' };
  const recorded = createState(
    recordVerdict(createState(), notice, VERDICT.HELD),
  );
  assert.deepEqual(recorded.verdicts, { 1: 'held' });
  assert.deepEqual(recordVerdict(recorded, notice, undefined).verdicts, {});
});

test('제외한 공고만 복원하고 보류와 문의 후보는 유지한다', () => {
  const state = createState({
    verdicts: { 1: 'rejected', 2: 'held', 3: 'candidate' },
  });
  assert.deepEqual(clearRejected(state).verdicts, {
    2: 'held',
    3: 'candidate',
  });
});

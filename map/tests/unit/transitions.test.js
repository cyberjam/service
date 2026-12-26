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
  addSharedCandidates,
  answerNotice,
  applySharedSearch,
  clearFilters,
  clearPlace,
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

/** 연남동에서 약 1km, 2km, 3km 떨어진 다른 위치 */
const [NEXT_TOWN, SECOND_TOWN, THIRD_TOWN] = [1, 2, 3].map((distanceKm) => ({
  ...YEONNAM,
  name: '옆 동네',
  lat: YEONNAM.lat + distanceKm * 0.009,
}));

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

/** 위치를 차례로 옮긴 상태. null 이면 초기화한다 */
const visit = (catalog, state, places) =>
  places.reduce(
    (current, place) => ({
      ...current,
      ...(place ? selectPlace(catalog, current, place) : clearPlace(current)),
    }),
    state,
  );

test('다른 지역을 보거나 초기화한 뒤 돌아와도 신규 표시가 남는다', () => {
  const { catalog, saved, added, newIdsAfter } = createNextVisit();
  const newIdsVia = (...places) =>
    newIdsAfter(visit(catalog, saved, [...places, YEONNAM]));
  assert.deepEqual(newIdsVia(NEXT_TOWN), [added.id]);
  assert.deepEqual(newIdsVia(null), [added.id]);
  assert.deepEqual(newIdsVia(null, NEXT_TOWN, SECOND_TOWN), [added.id]);
  assert.deepEqual(newIdsVia(NEXT_TOWN, SECOND_TOWN, THIRD_TOWN), []);
});

test('다른 위치에서 확인한 신규 공고는 돌아와도 신규로 표시하지 않는다', () => {
  const { catalog, saved, added, newIdsAfter } = createNextVisit();
  const moved = visit(catalog, saved, [NEXT_TOWN]);
  const seen = { ...moved, ...acknowledgeNotice(moved, added) };
  assert.deepEqual(newIdsAfter(visit(catalog, seen, [YEONNAM])), []);
});

test('실종 위치를 초기화하면 응답은 남기고 조건과 주소 기록은 지운다', () => {
  const kept = {
    verdicts: { 1: 'candidate' },
    candidateDetails: { 1: { noticeNo: '예시-1' } },
    otherSearchCandidateIds: ['1'],
  };
  const state = createState({
    ...kept,
    place: YEONNAM,
    lostDay: '20261220',
    lastViewed: { noticeId: '1', searchKey: 1 },
    knownAddresses: [1, 2],
  });
  assert.deepEqual(clearPlace(state), createState(kept));
});

/** 실종 조건을 저장해 둔 기기에서 링크를 연 뒤의 상태 */
const openLinkOn = (saved, link) => ({
  ...saved,
  ...applySharedSearch(createCatalog([]), saved, reopenLink(link)),
});

const searchConditionsOf = ({ species, lostDay, appearance }) => ({
  species,
  lostDay,
  ...appearance,
});

test('위치가 같은 링크는 담긴 조건만 바꾸고, 위치가 다르면 모두 바꾼다', () => {
  const kept = { species: 'dog', lostDay: '20261224' };
  const appearance = { color: 'white', size: 'small', age: '', sex: '' };
  const poodle = { ...appearance, breed: '푸들' };
  const saved = createState({ place: YEONNAM, ...kept, appearance: poodle });
  const open = (link) => searchConditionsOf(openLinkOn(saved, link));

  assert.deepEqual(open({ place: YEONNAM }), { ...kept, ...poodle });
  assert.deepEqual(open({ place: YEONNAM, species: 'cat' }), {
    ...kept,
    ...poodle,
    species: 'cat',
    size: '',
    breed: '',
  });
  assert.deepEqual(open({ place: NEXT_TOWN }), {
    species: null,
    lostDay: '',
    ...NO_APPEARANCE,
  });
});

test('링크의 실종일은 이전으로만 지정했는지까지 함께 적용한다', () => {
  const earlier = { lostDay: '20261118', isLostEarlier: true };
  const saved = createState({ place: YEONNAM, ...earlier });
  const open = (link) => {
    const { lostDay, isLostEarlier } = openLinkOn(saved, link);
    return { lostDay, isLostEarlier };
  };
  const exact = { lostDay: '20261220', isLostEarlier: false };
  assert.deepEqual(open({ place: YEONNAM }), earlier);
  assert.deepEqual(open({ place: YEONNAM, ...exact }), exact);
  assert.deepEqual(open({ place: NEXT_TOWN, ...earlier }), earlier);
  assert.deepEqual(open({ place: NEXT_TOWN }), {
    lostDay: '',
    isLostEarlier: false,
  });
});

/** 이 상태의 주소에 담기는 우리 아이 후보 */
const sharedCandidateIds = (state) => reopenLink(state).candidateIds;

test('다른 위치의 링크를 열면 그 전에 표시한 후보는 남기되 주소에는 담지 않는다', () => {
  const saved = createState({
    place: YEONNAM,
    verdicts: { 1: 'candidate', 2: 'candidate' },
  });
  const opened = openLinkOn(saved, {
    place: NEXT_TOWN,
    verdicts: { 2: 'candidate' },
  });
  assert.deepEqual(opened.verdicts, saved.verdicts);
  assert.deepEqual(sharedCandidateIds(opened), ['2']);
  // 받은 링크를 다시 열거나 위치를 조정해도 섞이지 않는다
  assert.deepEqual(
    sharedCandidateIds(openLinkOn(opened, { place: NEXT_TOWN })),
    ['2'],
  );
  assert.deepEqual(
    sharedCandidateIds(visit(createCatalog([]), opened, [SECOND_TOWN])),
    ['2'],
  );
});

test('실종 위치를 직접 바꾸거나 같은 위치의 링크를 열면 후보를 계속 주소에 담는다', () => {
  const saved = createState({ place: YEONNAM, verdicts: { 1: 'candidate' } });
  const moved = visit(createCatalog([]), saved, [NEXT_TOWN]);
  assert.deepEqual(sharedCandidateIds(moved), ['1']);
  const reopened = openLinkOn(saved, { place: YEONNAM });
  assert.deepEqual(sharedCandidateIds(reopened), ['1']);
});

test('실종 위치가 없을 때 연 링크는 마지막으로 지정했던 위치와 비교한다', () => {
  const marked = createState({ verdicts: { 1: 'candidate' } });
  const cleared = visit(createCatalog([]), marked, [YEONNAM, null]);
  const openLink = (saved, place) =>
    sharedCandidateIds(openLinkOn(saved, { place }));
  assert.deepEqual(openLink(cleared, NEXT_TOWN), []);
  assert.deepEqual(openLink(cleared, YEONNAM), ['1']);
  // 한 번도 지정하지 않았으면 같은 동물을 찾는 것으로 본다
  assert.deepEqual(openLink(marked, YEONNAM), ['1']);
});

test('다른 위치의 링크를 열기 전에 표시한 후보도 다시 표시하면 주소에 담는다', () => {
  const [notice] = createCatalog([createRecord()]).notices;
  const state = createState({
    place: YEONNAM,
    verdicts: { [notice.id]: VERDICT.CANDIDATE },
    otherSearchCandidateIds: [notice.id],
  });
  const answer = (verdict) => ({
    ...state,
    ...answerNotice(state, notice, verdict),
  });
  assert.deepEqual(sharedCandidateIds(answer(VERDICT.CANDIDATE)), [notice.id]);
  // 다른 답으로 바꿨다가 되돌린 것은 다시 표시한 것이 아니다
  const rejected = answer(VERDICT.REJECTED);
  const undone = recordVerdict(rejected, notice, VERDICT.CANDIDATE);
  assert.deepEqual(sharedCandidateIds({ ...rejected, ...undone }), []);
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
    recordVerdict(createState(), notice, VERDICT.REJECTED),
  );
  assert.deepEqual(recorded.verdicts, { 1: 'rejected' });
  assert.deepEqual(recordVerdict(recorded, notice, undefined).verdicts, {});
});

/** 우리 아이 후보나 보류로 표시할 때 함께 저장하는 정보 */
const detailsOf = ({ id }) => ({
  [id]: {
    noticeNo: `예시-${Number(id.slice(-6))}`,
    breedLabel: '믹스견',
    foundDay: '20261222',
    shelter: { name: '예시 보호소', tel: '000-0000-0000' },
  },
});

test('우리 아이 후보나 보류로 표시하면 연락에 필요한 정보를 함께 저장한다', () => {
  const [notice] = createCatalog([createRecord()]).notices;
  const answer = (state, verdict) => ({
    ...state,
    ...recordVerdict(state, notice, verdict),
  });
  [VERDICT.CANDIDATE, VERDICT.HELD].forEach((verdict) => {
    const marked = answer(createState(), verdict);
    assert.deepEqual(marked.candidateDetails, detailsOf(notice));
    const rejected = answer(marked, VERDICT.REJECTED);
    assert.deepEqual(rejected.candidateDetails, {});
  });
});

test('id 만 저장하던 때의 후보와 보류는 다시 방문할 때 정보를 채운다', () => {
  const [candidate, held, rejected] = Array.from({ length: 3 }, () =>
    createRecord(),
  );
  const vanished = { 1: { noticeNo: '예시-1' } };
  const state = createState({
    verdicts: {
      [candidate.id]: VERDICT.CANDIDATE,
      [held.id]: VERDICT.HELD,
      [rejected.id]: VERDICT.REJECTED,
      1: VERDICT.CANDIDATE,
      2: VERDICT.HELD,
    },
    candidateDetails: vanished,
  });
  const catalog = createCatalog([candidate, held, rejected]);
  assert.deepEqual(resumeVisit(catalog, state).candidateDetails, {
    ...vanished,
    ...detailsOf(candidate),
    ...detailsOf(held),
  });
});

test('링크의 후보는 응답하지 않은 보호 중인 공고만 더한다', () => {
  const [shared, rejected] = [createRecord(), createRecord()];
  const catalog = createCatalog([shared, rejected]);
  const state = createState({ verdicts: { [rejected.id]: VERDICT.REJECTED } });
  const ids = [shared.id, rejected.id, '사라진 공고', '__proto__'];
  assert.deepEqual(addSharedCandidates(catalog, state, ids), {
    verdicts: {
      [rejected.id]: VERDICT.REJECTED,
      [shared.id]: VERDICT.CANDIDATE,
    },
    candidateDetails: detailsOf(shared),
  });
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

/** 부산처럼 연남동에서 먼 위치 */
const FAR_TOWN = { ...YEONNAM, name: '먼 동네', lat: YEONNAM.lat - 2 };

/** 후보로 표시할 공고 두 건과, 상태를 차례로 바꾸는 함수들 */
const createSharing = () => {
  const catalog = createCatalog([createRecord(), createRecord()]);
  const [own, received] = catalog.notices;
  const change = (state, changes) => createState({ ...state, ...changes });
  return {
    catalog,
    own,
    received,
    search: (state, place) => change(state, selectPlace(catalog, state, place)),
    mark: (state, notice) =>
      change(state, answerNotice(state, notice, VERDICT.CANDIDATE)),
    open: (state, link) => {
      const shared = fromShareHash(toShareHash(createState(link)));
      return change(state, {
        ...applySharedSearch(catalog, state, shared),
        ...addSharedCandidates(catalog, state, shared.candidateIds),
      });
    },
  };
};

const sharedIds = (state) => fromShareHash(toShareHash(state)).candidateIds;

test('다른 가족의 링크로 받은 후보는 먼 곳을 검색한 뒤의 주소에 담지 않는다', () => {
  const { own, received, search, mark, open } = createSharing();
  const link = mark(search(createState(), FAR_TOWN), received);
  const opened = open(createState(), link);
  assert.deepEqual(sharedIds(opened), [received.id]);
  assert.deepEqual(sharedIds(search(opened, YEONNAM)), []);

  // 직접 표시한 후보는 위치를 옮겨도 담는다
  const answered = mark(mark(opened, own), received);
  const moved = sharedIds(search(answered, YEONNAM));
  assert.deepEqual(moved.sort(), [own.id, received.id].sort());
});

test('다른 가족의 링크를 보고 돌아오면 그 위치에서 표시한 후보만 주소에 담는다', () => {
  const { own, received, search, mark, open } = createSharing();
  const bookmark = search(createState(), YEONNAM);
  const mine = mark(bookmark, own);
  const link = mark(search(createState(), FAR_TOWN), received);
  const opened = open(mine, link);
  assert.deepEqual(sharedIds(opened), [received.id]);
  assert.deepEqual(sharedIds(search(opened, YEONNAM)), [own.id]);
  assert.deepEqual(sharedIds(open(opened, bookmark)), [own.id]);
});

test('위치만 조금 고친 가족의 링크를 열어도 내 후보를 계속 담는다', () => {
  const { own, search, mark, open } = createSharing();
  const mine = mark(search(createState(), YEONNAM), own);
  const corrected = { ...YEONNAM, lat: YEONNAM.lat + 0.003 };
  const link = search(createState(), corrected);
  assert.deepEqual(sharedIds(open(mine, link)), [own.id]);
  assert.deepEqual(
    sharedIds(open({ ...mine, species: 'cat' }, { ...link, species: 'dog' })),
    [],
  );
});

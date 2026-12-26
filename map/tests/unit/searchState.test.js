import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createInitialState,
  restoreState,
} from '../../site/static/js/state/searchState.js';
import { createState, YEONNAM } from './support/fixtures.js';

const CANDIDATE_DETAILS = {
  noticeNo: '예시-3',
  breedLabel: '믹스견',
  foundDay: '20261222',
  shelter: { name: '예시 보호소', tel: '000-0000-0000' },
};

test('저장된 상태를 그대로 되살린다', () => {
  const state = createState({
    place: YEONNAM,
    lostDay: '20261118',
    isLostEarlier: true,
    species: 'dog',
    radiusKm: 30,
    preferredRadiusKm: 30,
    isRadiusChosen: true,
    appearance: { color: 'white', breed: '시바' },
    verdicts: { 1: 'rejected', 2: 'held', 3: 'candidate' },
    candidateDetails: { 3: CANDIDATE_DETAILS },
    otherSearchCandidateIds: ['3'],
    knownNoticeIds: ['1', '2'],
    visitedPlaces: [{ placeKey: 1, knownNoticeIds: ['1'] }],
  });
  const restored = restoreState(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(restored, state);
});

test('저장된 값이 없거나 깨졌으면 처음 상태로 시작한다', () => {
  [null, 'text', [], { place: 3 }, { place: { name: '' } }].forEach((saved) =>
    assert.deepEqual(restoreState(saved), createInitialState()),
  );
});

test('실종 위치가 없으면 응답만 유지한다', () => {
  const answers = {
    verdicts: { 1: 'candidate' },
    otherSearchCandidateIds: ['1'],
  };
  assert.deepEqual(restoreState({ species: 'cat', ...answers }), {
    ...createInitialState(),
    ...answers,
  });
});

test('허용하지 않는 값은 기본값으로 바꾼다', () => {
  const restored = restoreState({
    place: YEONNAM,
    lostDay: '2026-12-20',
    species: 'dragon',
    preferredRadiusKm: 7,
    verdicts: { 1: 'unknown', 2: 'held' },
  });
  assert.equal(restored.lostDay, '');
  assert.equal(restoreState({ place: YEONNAM, lostDay: 20261220 }).lostDay, '');
  assert.equal(restored.species, null);
  assert.equal(restored.preferredRadiusKm, 10);
  assert.deepEqual(restored.verdicts, { 2: 'held' });
});

test('실종일이 없으면 이전으로만 지정했다는 표시도 지운다', () => {
  const isLostEarlier = (saved) =>
    restoreState({ place: YEONNAM, ...saved }).isLostEarlier;
  assert.equal(
    isLostEarlier({ lostDay: '20261118', isLostEarlier: true }),
    true,
  );
  assert.equal(isLostEarlier({ lostDay: '', isLostEarlier: true }), false);
  assert.equal(
    isLostEarlier({ lostDay: '20261118', isLostEarlier: 'yes' }),
    false,
  );
});

test('위치별 기록과 후보 정보에서는 형식이 맞는 것만 되살린다', () => {
  const visited = { placeKey: 1, knownNoticeIds: ['1'] };
  const restored = restoreState({
    place: YEONNAM,
    visitedPlaces: [
      null,
      'text',
      { placeKey: 2 },
      { ...visited, placeKey: '1' },
      visited,
    ],
    candidateDetails: {
      1: null,
      2: { noticeNo: '예시-2' },
      3: CANDIDATE_DETAILS,
      4: { ...CANDIDATE_DETAILS, shelter: { name: '예시 보호소' } },
    },
  });
  assert.deepEqual(restored.visitedPlaces, [visited]);
  assert.deepEqual(restored.candidateDetails, { 3: CANDIDATE_DETAILS });
});

test('선택지에 없는 외형 조건은 지우고 나머지는 되살린다', () => {
  const appearance = {
    color: 'calico',
    size: 'middle',
    age: 3,
    sex: 'unknown',
    breed: '시바',
  };
  const restored = restoreState({ place: YEONNAM, appearance });
  assert.deepEqual(restored.appearance, {
    color: 'calico',
    size: '',
    age: '',
    sex: '',
    breed: '시바',
  });
});

test('한국 밖의 좌표는 실종 위치로 받지 않는다', () => {
  const abroad = { ...YEONNAM, lng: 139.7, lat: 35.7 };
  assert.equal(restoreState({ place: abroad }).place, null);
});

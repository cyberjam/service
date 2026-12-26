import { keepForSpecies, NO_APPEARANCE } from '../domain/appearance.js';
import { pruneKnownIds } from '../domain/noticeHistory.js';
import { isSamePosition } from '../domain/place.js';
import { chooseRadius } from '../domain/searchRadius.js';
import { idsAnswered, VERDICT } from '../domain/verdict.js';
import {
  refreshCandidateDetails,
  toCandidateDetails,
} from './candidateDetails.js';
import { createInitialState } from './searchState.js';
import {
  enterPlace,
  isOtherPlace,
  leavePlace,
  updateKnownIds,
} from './visitedPlaces.js';

/**
 * 사용자 동작에 따른 상태 변화를 계산하는 순수 함수 모음.
 * 바뀔 필드만 담은 객체를 돌려주고, 적용은 Store.update 가 한다.
 */

/** 실종 조건이 바뀌면 조건에 맞는 반경도 다시 정한다 */
const withRadius = (catalog, state, changes) => ({
  ...changes,
  ...chooseRadius(catalog, { ...state, ...changes }),
});

/** 종류를 바꾸면 외형 조건은 새 종류에도 의미가 있는 것만 남긴다 */
const appearanceFor = (state, species) =>
  species === state.species
    ? state.appearance
    : keepForSpecies(state.appearance, species);

export const selectPlace = (catalog, state, place) =>
  withRadius(catalog, state, {
    place,
    isRadiusChosen: false,
    ...enterPlace(catalog, state, place),
  });

/** 실종 조건을 처음 상태로 돌린다. 공고별 응답과 위치별 신규 판단 기준은 유지한다 */
export const clearPlace = (state) => ({
  ...createInitialState(),
  verdicts: state.verdicts,
  candidateDetails: state.candidateDetails,
  otherSearchCandidateIds: state.otherSearchCandidateIds,
  visitedPlaces: leavePlace(state),
});

/**
 * 링크를 연 뒤에 주소에 담지 않을 후보.
 * 여러 가족의 링크를 차례로 연 사용자가 공유할 때 서로의 후보가 섞이지 않게 한다.
 */
const separateCandidates = (state, { place, candidateIds }) => {
  const separatedIds = isOtherPlace(state, place)
    ? idsAnswered(state.verdicts, VERDICT.CANDIDATE)
    : state.otherSearchCandidateIds;
  return separatedIds.filter((id) => !candidateIds.includes(id));
};

/**
 * 공유 링크나 북마크에 담긴 실종 조건을 적용한다.
 * 위치만 지정하고 북마크한 뒤에 다른 조건을 선택했을 수 있어, 같은 위치면 링크에 없는
 * 조건은 지금 값을 유지한다.
 */
export const applySharedSearch = (catalog, state, shared) => {
  const { candidateIds, ...conditions } = shared;
  const isSamePlace = isSamePosition(state.place, conditions.place);
  const kept = isSamePlace ? state : createInitialState();
  const { lostDay, isLostEarlier } = conditions.lostDay ? conditions : kept;
  const species = conditions.species ?? kept.species;
  return withRadius(catalog, state, {
    ...conditions,
    lostDay,
    isLostEarlier,
    species,
    appearance: appearanceFor(kept, species),
    otherSearchCandidateIds: separateCandidates(state, shared),
    ...enterPlace(catalog, state, conditions.place),
  });
};

/** 다시 방문했을 때, 그사이 바뀐 공고에 맞춰 저장된 상태를 정리한다 */
export const resumeVisit = (catalog, state) =>
  withRadius(catalog, state, {
    ...updateKnownIds(state, (ids) => pruneKnownIds(catalog, ids)),
    candidateDetails: refreshCandidateDetails(catalog, state),
  });

export const selectSpecies = (catalog, state, species) =>
  withRadius(catalog, state, {
    species,
    appearance: appearanceFor(state, species),
  });

/** 동물 종류와 외형 조건을 모두 해제한다 */
export const clearFilters = (catalog, state) =>
  withRadius(catalog, state, { species: null, appearance: NO_APPEARANCE });

/** @param {{ lostDay: string, isLostEarlier: boolean }} selection */
export const selectLostDay = (catalog, state, { lostDay, isLostEarlier }) =>
  withRadius(catalog, state, { lostDay, isLostEarlier });

/** 사용자가 선택한 반경을 그대로 적용한다 */
export const selectRadius = (radiusKm) => ({
  radiusKm,
  preferredRadiusKm: radiusKm,
  isRadiusChosen: true,
  expandedFromKm: 0,
});

/** 공고에 대한 응답을 기록한다. verdict 가 없으면 응답을 지운다 */
export const recordVerdict = (state, notice, verdict) => {
  const { id } = notice;
  const { [id]: previousVerdict, ...verdicts } = state.verdicts;
  const { [id]: previousDetails, ...details } = state.candidateDetails;
  if (verdict) verdicts[id] = verdict;
  if (verdict === VERDICT.CANDIDATE) details[id] = toCandidateDetails(notice);
  return { verdicts, candidateDetails: details };
};

/** 사용자가 공고에 답한다. 다른 위치의 링크를 열기 전에 표시한 후보도 다시 표시하면 지금 찾는 동물의 후보가 된다 */
export const answerNotice = (state, notice, verdict) => {
  const { otherSearchCandidateIds } = state;
  return {
    ...recordVerdict(state, notice, verdict),
    otherSearchCandidateIds:
      verdict === VERDICT.CANDIDATE
        ? otherSearchCandidateIds.filter((id) => id !== notice.id)
        : otherSearchCandidateIds,
  };
};

/** 링크에 담긴 우리 아이 후보를 더한다. 이미 응답한 공고와 지금 자료에 없는 공고는 제외한다 */
export const addSharedCandidates = (catalog, state, noticeIds) => {
  const addedIds = noticeIds.filter(
    (id) => catalog.has(id) && !state.verdicts[id],
  );
  const added = addedIds.map((id) => [id, VERDICT.CANDIDATE]);
  const verdicts = { ...state.verdicts, ...Object.fromEntries(added) };
  const candidateDetails = refreshCandidateDetails(catalog, {
    ...state,
    verdicts,
  });
  return { verdicts, candidateDetails };
};

export const clearRejected = (state) => ({
  verdicts: Object.fromEntries(
    Object.entries(state.verdicts).filter(
      ([, verdict]) => verdict !== VERDICT.REJECTED,
    ),
  ),
});

/** 카드로 확인한 공고는 더 이상 신규로 표시하지 않는다. 실종 위치를 바꿔도 같다 */
export const acknowledgeNotice = (state, { id }) =>
  updateKnownIds(state, (ids) => [...new Set([...ids, id])]);

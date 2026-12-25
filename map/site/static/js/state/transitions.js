import { keepForSpecies, NO_APPEARANCE } from '../domain/appearance.js';
import { pruneKnownIds, snapshotNearbyIds } from '../domain/noticeHistory.js';
import { chooseRadius } from '../domain/searchRadius.js';
import { VERDICT } from '../domain/verdict.js';
import { createInitialState } from './searchState.js';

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

const isSamePosition = (place, other) =>
  place?.lng === other.lng && place.lat === other.lat;

/** 같은 위치를 다시 지정했으면 그동안 확인하지 않은 신규 공고를 계속 신규로 표시한다 */
const knownIdsAt = (catalog, state, place) =>
  state.knownNoticeIds && isSamePosition(state.place, place)
    ? state.knownNoticeIds
    : snapshotNearbyIds(catalog, place);

export const selectPlace = (catalog, state, place) =>
  withRadius(catalog, state, {
    place,
    isRadiusChosen: false,
    knownNoticeIds: knownIdsAt(catalog, state, place),
  });

/**
 * 공유 링크나 북마크에 담긴 실종 조건을 적용한다.
 * 위치만 지정하고 북마크한 뒤에 다른 조건을 선택했을 수 있어, 같은 위치면 링크에 없는
 * 조건은 지금 값을 유지한다.
 */
export const applySharedSearch = (catalog, state, shared) => {
  const isSamePlace = isSamePosition(state.place, shared.place);
  const kept = isSamePlace ? state : createInitialState();
  const species = shared.species ?? kept.species;
  return withRadius(catalog, state, {
    ...shared,
    species,
    lostDay: shared.lostDay || kept.lostDay,
    appearance: appearanceFor(kept, species),
    knownNoticeIds: knownIdsAt(catalog, state, shared.place),
  });
};

/** 다시 방문했을 때, 그사이 바뀐 공고에 맞춰 저장된 상태를 정리한다 */
export const resumeVisit = (catalog, state) =>
  withRadius(catalog, state, {
    knownNoticeIds: pruneKnownIds(catalog, state.knownNoticeIds),
  });

export const selectSpecies = (catalog, state, species) =>
  withRadius(catalog, state, {
    species,
    appearance: appearanceFor(state, species),
  });

/** 동물 종류와 외형 조건을 모두 해제한다 */
export const clearFilters = (catalog, state) =>
  withRadius(catalog, state, { species: null, appearance: NO_APPEARANCE });

export const selectLostDay = (catalog, state, lostDay) =>
  withRadius(catalog, state, { lostDay });

/** 사용자가 선택한 반경을 그대로 적용한다 */
export const selectRadius = (radiusKm) => ({
  radiusKm,
  preferredRadiusKm: radiusKm,
  isRadiusChosen: true,
  expandedFromKm: 0,
});

/** 공고에 대한 응답을 기록한다. verdict 가 없으면 응답을 지운다 */
export const recordVerdict = (state, notice, verdict) => {
  const { [notice.id]: previousVerdict, ...others } = state.verdicts;
  return { verdicts: verdict ? { ...others, [notice.id]: verdict } : others };
};

export const clearRejected = (state) => ({
  verdicts: Object.fromEntries(
    Object.entries(state.verdicts).filter(
      ([, verdict]) => verdict !== VERDICT.REJECTED,
    ),
  ),
});

/** 카드로 확인한 공고는 더 이상 신규로 표시하지 않는다 */
export const acknowledgeNotice = (state, notice) => ({
  knownNoticeIds: [...state.knownNoticeIds, notice.id],
});

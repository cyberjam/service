import { NO_APPEARANCE } from '../domain/appearance.js';
import { SPECIES } from '../domain/notice.js';
import { pruneKnownIds, snapshotNearbyIds } from '../domain/noticeHistory.js';
import { chooseRadius } from '../domain/searchRadius.js';
import { VERDICT } from '../domain/verdict.js';

/**
 * 사용자 동작에 따른 상태 변화를 계산하는 순수 함수 모음.
 * 바뀔 필드만 담은 객체를 돌려주고, 적용은 Store.update 가 한다.
 */

/** 실종 조건이 바뀌면 조건에 맞는 반경도 다시 정한다 */
const withRadius = (catalog, state, changes) => ({
  ...changes,
  ...chooseRadius(catalog, { ...state, ...changes }),
});

export const selectPlace = (catalog, state, place) =>
  withRadius(catalog, state, {
    place,
    knownNoticeIds: snapshotNearbyIds(catalog, place),
  });

/** 공유 링크에 담긴 실종 조건을 적용한다 */
export const applySharedSearch = (catalog, state, shared) =>
  withRadius(catalog, state, {
    ...shared,
    appearance: NO_APPEARANCE,
    knownNoticeIds: snapshotNearbyIds(catalog, shared.place),
  });

/** 다시 방문했을 때, 그사이 바뀐 공고에 맞춰 저장된 상태를 정리한다 */
export const resumeVisit = (catalog, state) =>
  withRadius(catalog, state, {
    knownNoticeIds: pruneKnownIds(catalog, state.knownNoticeIds),
  });

/** 다른 종류의 품종, 고양이에게 의미 없는 크기 조건은 남기지 않는다 */
export const selectSpecies = (catalog, state, species) =>
  withRadius(catalog, state, {
    species,
    appearance: {
      ...state.appearance,
      breed: '',
      size: species === SPECIES.CAT ? '' : state.appearance.size,
    },
  });

/** 동물 종류와 외형 조건을 모두 해제한다 */
export const clearFilters = (catalog, state) =>
  withRadius(catalog, state, { species: null, appearance: NO_APPEARANCE });

export const selectLostDay = (catalog, state, lostDay) =>
  withRadius(catalog, state, { lostDay });

/** 사용자가 고른 반경을 그대로 적용한다. 지명의 크기에 맞춘 자동 확대는 끈다 */
export const selectRadius = (state, radiusKm) => ({
  radiusKm,
  preferredRadiusKm: radiusKm,
  expandedFromKm: 0,
  place: state.place && { ...state.place, radiusKm: 0 },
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

/** 실종 위치마다 이미 올라와 있던 공고. 다른 지역을 보고 돌아와도 그사이 올라온 공고를 신규로 알아본다 */
import { toFingerprint } from '../domain/fingerprint.js';
import { distanceKm } from '../domain/geo.js';
import { snapshotNearbyIds } from '../domain/noticeHistory.js';
import { idsAnswered, VERDICT } from '../domain/verdict.js';

/**
 * 전에 지정한 실종 위치의 기록
 * @typedef {object} VisitedPlace
 * @property {number} placeKey  위치의 지문
 * @property {string[]} knownNoticeIds  그 위치에서 신규가 아닌 공고 id
 * @property {string[]} [candidateIds]  그 위치에서 찾던 동물의 후보. 다른 검색의 링크로 떠났을 때만 적는다
 */

/** 같은 동물을 찾으며 위치만 고친 것으로 볼 거리 */
const CORRECTION_KM = 1;

/** 지금 위치까지 더하면 세 곳을 기억한다 */
const MAX_COUNT = 2;

/** 저장된 값을 VisitedPlace 로 쓸 수 있는지 */
export const isVisitedPlace = (value) =>
  Number.isInteger(value?.placeKey) &&
  Array.isArray(value.knownNoticeIds) &&
  Array.isArray(value.candidateIds ?? []);

const toPlaceKey = ({ lng, lat }) => toFingerprint(`${lng},${lat}`);

/** 초기화한 뒤에는 마지막 위치를 쓴다. 지정한 적이 없으면 undefined */
const latestKeyOf = ({ place, visitedPlaces = [] }) =>
  place ? toPlaceKey(place) : visitedPlaces[0]?.placeKey;

/** 두 상태의 실종 위치가 다른지. 한쪽이라도 위치를 지정한 적이 없으면 false */
export const isOtherPlace = (state, other) => {
  const keys = [state, other].map(latestKeyOf);
  return !keys.includes(undefined) && keys[0] !== keys[1];
};

const isCompatible = (value, other) => !value || !other || value === other;

const isCorrected = (state, other) =>
  Boolean(state.place && other.place) &&
  distanceKm(state.place, other.place) < CORRECTION_KM &&
  isCompatible(state.lostDay, other.lostDay) &&
  isCompatible(state.species, other.species);

/** 다른 동물을 찾는 검색인지. 실종일과 종류가 어긋나지 않고 위치만 조금 다르면 같은 검색으로 본다 */
export const isOtherSearch = (state, other) =>
  isOtherPlace(state, other) && !isCorrected(state, other);

/** 지금 위치의 기록을 맨 앞에 더한 목록 */
const withCurrentPlace = ({ place, knownNoticeIds, visitedPlaces }) =>
  knownNoticeIds
    ? [{ placeKey: toPlaceKey(place), knownNoticeIds }, ...visitedPlaces]
    : visitedPlaces;

/** 실종 위치를 초기화한 뒤에 남길 기록 */
export const leavePlace = (state) =>
  withCurrentPlace(state).slice(0, MAX_COUNT);

/** 떠나는 위치에 그 위치의 후보를 적어 둔다 */
const recordCandidates = (state, [latest, ...others]) => {
  const { verdicts, otherSearchCandidateIds } = state;
  const candidateIds = idsAnswered(verdicts, VERDICT.CANDIDATE).filter(
    (id) => !otherSearchCandidateIds.includes(id),
  );
  return latest ? [{ ...latest, candidateIds }, ...others] : [];
};

/** 후보를 적어 둔 위치로 돌아오면 그 후보만 지금 찾는 동물의 후보로 되돌린다 */
const restoreCandidates = ({ verdicts }, revisited) => {
  if (!revisited?.candidateIds) return {};
  const otherIds = idsAnswered(verdicts, VERDICT.CANDIDATE).filter(
    (id) => !revisited.candidateIds.includes(id),
  );
  return { otherSearchCandidateIds: otherIds };
};

/**
 * 실종 위치를 바꾼 뒤의 기록. 최근에 지정했던 위치면 그때의 기록을 이어서 쓴다.
 * @param {{ place: Place, isOther?: boolean }} next  isOther 는 다른 동물을 찾는 링크로 옮기는지
 */
export const enterPlace = (catalog, state, { place, isOther = false }) => {
  const placeKey = toPlaceKey(place);
  const records = withCurrentPlace(state);
  const revisited = records.find((record) => record.placeKey === placeKey);
  const isLeaving = revisited !== records[0];
  const isSwitched = isLeaving && (isOther || Boolean(revisited?.candidateIds));
  const kept = isSwitched ? recordCandidates(state, records) : records;
  return {
    knownNoticeIds:
      revisited?.knownNoticeIds ?? snapshotNearbyIds(catalog, place),
    visitedPlaces: kept
      .filter((record) => record.placeKey !== placeKey)
      .slice(0, MAX_COUNT),
    ...(isSwitched && restoreCandidates(state, revisited)),
  };
};

/** 지금 위치와 전에 지정한 위치의 기록을 함께 고친다 */
export const updateKnownIds = ({ knownNoticeIds, visitedPlaces }, change) => ({
  knownNoticeIds: change(knownNoticeIds),
  visitedPlaces: visitedPlaces.map((record) => ({
    ...record,
    knownNoticeIds: change(record.knownNoticeIds),
  })),
});

/** 실종 위치마다 이미 올라와 있던 공고. 다른 지역을 보고 돌아와도 그사이 올라온 공고를 신규로 알아본다 */
import { toFingerprint } from '../domain/fingerprint.js';
import { snapshotNearbyIds } from '../domain/noticeHistory.js';

/**
 * 전에 지정한 실종 위치의 기록
 * @typedef {object} VisitedPlace
 * @property {number} placeKey  위치의 지문
 * @property {string[]} knownNoticeIds  그 위치에서 신규가 아닌 공고 id
 */

/** 지금 위치까지 더하면 세 곳을 기억한다 */
const MAX_COUNT = 2;

const toPlaceKey = ({ lng, lat }) => toFingerprint(`${lng},${lat}`);

/** 지금 위치의 기록을 맨 앞에 더한 목록 */
const withCurrentPlace = ({ place, knownNoticeIds, visitedPlaces }) =>
  knownNoticeIds
    ? [{ placeKey: toPlaceKey(place), knownNoticeIds }, ...visitedPlaces]
    : visitedPlaces;

/** 실종 위치를 초기화한 뒤에 남길 기록 */
export const leavePlace = (state) =>
  withCurrentPlace(state).slice(0, MAX_COUNT);

/** 실종 위치를 바꾼 뒤의 기록. 최근에 지정했던 위치면 그때의 기록을 이어서 쓴다 */
export const enterPlace = (catalog, state, place) => {
  const placeKey = toPlaceKey(place);
  const records = withCurrentPlace(state);
  const revisited = records.find((record) => record.placeKey === placeKey);
  return {
    knownNoticeIds:
      revisited?.knownNoticeIds ?? snapshotNearbyIds(catalog, place),
    visitedPlaces: records
      .filter((record) => record !== revisited)
      .slice(0, MAX_COUNT),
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

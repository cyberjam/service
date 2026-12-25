import { LARGEST_RADIUS_KM } from '../config.js';
import { NO_APPEARANCE } from './appearance.js';
import { NoticeFinder } from './noticeFinder.js';

/**
 * 실종 위치를 처음 지정했을 때의 기준. 이미 올라와 있던 주변 공고를 모두 기억해 두고,
 * 다음 방문 때 여기에 없는 공고를 '신규'로 표시한다.
 */
export const snapshotNearbyIds = (catalog, place) => {
  const finder = new NoticeFinder(catalog, {
    place,
    lostDay: '',
    species: null,
    radiusKm: LARGEST_RADIUS_KM,
    appearance: NO_APPEARANCE,
    verdicts: {},
    knownNoticeIds: null,
  });
  return finder.nearby().map(({ id }) => id);
};

/** 공고 목록에서 사라진 id 를 버린다. 저장 공간이 계속 늘어나는 것을 막는다 */
export const pruneKnownIds = (catalog, knownNoticeIds) =>
  knownNoticeIds && knownNoticeIds.filter((id) => catalog.has(id));

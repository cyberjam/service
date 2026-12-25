import { RADIUS_STEPS_KM } from '../config.js';
import { SPECIES } from './notice.js';
import { NoticeFinder } from './noticeFinder.js';
import { isDistrict } from './place.js';

/** 읍·면·동으로 검색하면 최소한 그 지역은 덮도록 반경을 잡는다 */
const PLACE_SIZE_MARGIN = 1.3;
const MAX_PLACE_SIZE_KM = 10;
/** 고양이는 이동 거리가 짧아 이보다 멀리 자동으로 넓히지 않는다 */
const MAX_CAT_RADIUS_KM = 10;

const startingRadius = ({ place, preferredRadiusKm }) => {
  const placeSizeKm = isDistrict(place)
    ? 0
    : Math.min(MAX_PLACE_SIZE_KM, place.radiusKm * PLACE_SIZE_MARGIN);
  const requiredKm = Math.max(preferredRadiusKm, placeSizeKm);
  return RADIUS_STEPS_KM.find((step) => step >= requiredKm);
};

const widerSteps = ({ species }, radiusKm) => {
  const limitKm = species === SPECIES.CAT ? MAX_CAT_RADIUS_KM : Infinity;
  return RADIUS_STEPS_KM.filter((step) => step > radiusKm && step <= limitKm);
};

/** 적용할 반경을 정한다. 선택한 반경에 공고가 없으면 공고가 나오는 단계까지 넓힌다 */
export const chooseRadius = (catalog, state) => {
  if (!state.place) return { radiusKm: state.radiusKm, expandedFromKm: 0 };

  const radiusKm = startingRadius(state);
  const finder = new NoticeFinder(catalog, { ...state, radiusKm });
  const isLostAfterCollection = state.lostDay > catalog.meta.lastDay;
  const hasNotices =
    finder.nearby().length > 0 || finder.answeredNearby().length > 0;
  if (isLostAfterCollection || hasNotices)
    return { radiusKm, expandedFromKm: 0 };

  const widerKm = widerSteps(state, radiusKm).find(
    (step) => finder.unanswered(step).length > 0,
  );
  return widerKm
    ? { radiusKm: widerKm, expandedFromKm: radiusKm }
    : { radiusKm, expandedFromKm: 0 };
};

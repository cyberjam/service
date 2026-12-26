/** 실종일과 비교해 발견일을 판정하는 규칙. daysAfterLoss 는 실종일부터 발견일까지의 일수다 */
import { addDays } from './dates.js';

/** 발견일을 하루 빠르게 적는 보호소가 있어 실종 전날 발견분까지 포함한다 */
const FOUND_DAY_TOLERANCE = 1;

/** 검색에 포함하는 가장 이른 발견일. 수집 범위의 첫날(firstDay)보다 이를 수 없다 */
export const findSearchStart = (lostDay, firstDay) => {
  if (!lostDay) return firstDay;
  const earliestDay = addDays(lostDay, -FOUND_DAY_TOLERANCE);
  return earliestDay > firstDay ? earliestDay : firstDay;
};

/** 실종된 뒤에 발견한 것으로 볼 수 있는지 */
export const countsAsAfterLoss = (daysAfterLoss) =>
  daysAfterLoss >= -FOUND_DAY_TOLERANCE;

/** 실종일보다 이르지만 잘못 적은 것으로 보고 포함하는 발견일인지 */
export const isMisdated = (daysAfterLoss) =>
  daysAfterLoss < 0 && countsAsAfterLoss(daysAfterLoss);

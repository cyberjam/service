/** 실종일 선택 목록에 나열할 날짜 */
import {
  addDays,
  dayRange,
  daysBetween,
  formatMonthDay,
  today,
} from '../../domain/dates.js';

/** 수집 범위보다 이만큼 이른 날짜까지 실종일로 고를 수 있다 */
const EXTRA_DAYS = 7;

const RECENT_DAY_NAMES = ['오늘', '어제', '그저께'];

/** '12월 25일 (오늘)', '12월 20일' */
const labelDay = (day) => {
  const recentDayName = RECENT_DAY_NAMES[daysBetween(day, today())];
  const suffix = recentDayName ? ` (${recentDayName})` : '';
  return formatMonthDay(day) + suffix;
};

/**
 * 최근 날짜부터 나열한다.
 * 예전에 지정한 실종일이 목록보다 오래됐으면 끝에 더해 선택을 유지한다.
 * @param {{ firstDay: string, lastDay: string }} collected  공고를 수집한 기간
 * @param {string} lostDay  지정한 실종일. 없으면 ''
 */
export const listLostDayOptions = ({ firstDay, lastDay }, lostDay) => {
  const oldestDay = addDays(firstDay, -EXTRA_DAYS);
  const latestDay = lastDay > today() ? lastDay : today();
  const recentFirst = dayRange(oldestDay, latestDay).reverse();
  const isListed = !lostDay || recentFirst.includes(lostDay);
  const days = isListed ? recentFirst : [...recentFirst, lostDay];
  return [
    { value: '', label: '실종일 미지정' },
    ...days.map((day) => ({ value: day, label: labelDay(day) })),
  ];
};

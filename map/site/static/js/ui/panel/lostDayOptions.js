/** 실종일 선택 목록에 나열할 날짜 */
import {
  addDays,
  dayRange,
  daysBetween,
  formatMonthDay,
  formatShortDay,
  today,
} from '../../domain/dates.js';

/** 수집 범위보다 이만큼 이른 날짜까지 하루씩 나열한다 */
const EXTRA_DAYS = 7;

const RECENT_DAY_NAMES = ['오늘', '어제', '그저께'];

const oldestListedDay = ({ firstDay }) => addDays(firstDay, -EXTRA_DAYS);

/** '12월 25일 (오늘)', '12월 20일' */
const labelDay = (day) => {
  const recentDayName = RECENT_DAY_NAMES[daysBetween(day, today())];
  const suffix = recentDayName ? ` (${recentDayName})` : '';
  return formatMonthDay(day) + suffix;
};

/** 하루씩 나열하지 않는 날짜는 하나로 묶는다. 예전에 지정한 실종일이 더 오래됐으면 그 날짜를 쓴다 */
const createOlderOption = (oldestDay, lostDay) => {
  const isOlder = lostDay !== '' && lostDay < oldestDay;
  const day = isOlder ? lostDay : addDays(oldestDay, -1);
  return { value: day, label: `${formatMonthDay(day)} 이전` };
};

/**
 * 최근 날짜부터 나열한다.
 * @param {{ firstDay: string, lastDay: string }} collected  공고를 수집한 기간
 * @param {string} lostDay  지정한 실종일. 없으면 ''
 */
export const listLostDayOptions = (collected, lostDay) => {
  const oldestDay = oldestListedDay(collected);
  const { lastDay } = collected;
  const latestDay = lastDay > today() ? lastDay : today();
  const recentFirst = dayRange(oldestDay, latestDay).reverse();
  return [
    { value: '', label: '실종일 미지정' },
    ...recentFirst.map((day) => ({ value: day, label: labelDay(day) })),
    createOlderOption(oldestDay, lostDay),
  ];
};

/** 버튼에 적을 실종일. '12/25 실종', 목록보다 이르면 '11/18 이전 실종' */
export const lostDayLabel = (collected, lostDay) => {
  if (!lostDay) return '실종일';
  const isOlder = lostDay < oldestListedDay(collected);
  return `${formatShortDay(lostDay)}${isOlder ? ' 이전' : ''} 실종`;
};

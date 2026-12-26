/** 실종일 선택 목록에 나열할 날짜 */
import {
  addDays,
  dayRange,
  daysBetween,
  formatMonthDay,
  formatShortDay,
  today,
} from '../../domain/dates.js';
import { describeLostDay } from '../lostDayText.js';

/** 수집 범위보다 이만큼 이른 날짜까지 하루씩 나열한다 */
const EXTRA_DAYS = 7;

const RECENT_DAY_NAMES = ['오늘', '어제', '그저께'];

/** '11월 17일 이전' 선택지의 값. 날짜를 값으로 쓰면 11월 17일 하루를 뜻하는 선택지와 겹칠 수 있다 */
const EARLIER = 'earlier';

/** '12월 25일 (오늘)', '12월 20일' */
const labelDay = (day) => {
  const recentDayName = RECENT_DAY_NAMES[daysBetween(day, today())];
  const suffix = recentDayName ? ` (${recentDayName})` : '';
  return formatMonthDay(day) + suffix;
};

/** select 에서 실종일을 나타내는 값 */
export const lostDayValue = ({ lostDay, isLostEarlier }) =>
  isLostEarlier ? EARLIER : lostDay;

const createOption = (selection, label) => ({
  ...selection,
  value: lostDayValue(selection),
  label,
});

const createDayOption = (lostDay) =>
  createOption({ lostDay, isLostEarlier: false }, labelDay(lostDay));

/** 하루씩 나열하지 않는 날짜를 하나로 묶은 선택지. 이미 선택했으면 그때의 날짜를 유지한다 */
const createEarlierOption = (oldestDay, state) => {
  const lostDay = state.isLostEarlier ? state.lostDay : addDays(oldestDay, -1);
  const selection = { lostDay, isLostEarlier: true };
  return createOption(selection, describeLostDay(selection));
};

/**
 * 최근 날짜부터 나열한다. 저장되거나 링크로 받은 날짜가 목록보다 오래됐으면 그 날짜도 더해 선택을 유지한다.
 * @param {{ firstDay: string, lastDay: string }} collected  공고를 수집한 기간
 * @param {{ lostDay: string, isLostEarlier: boolean }} state
 */
export const listLostDayOptions = ({ firstDay, lastDay }, state) => {
  const { lostDay, isLostEarlier } = state;
  const oldestDay = addDays(firstDay, -EXTRA_DAYS);
  const latestDay = lastDay > today() ? lastDay : today();
  const recentFirst = dayRange(oldestDay, latestDay).reverse();
  const isListed = !lostDay || isLostEarlier || recentFirst.includes(lostDay);
  const days = isListed ? recentFirst : [...recentFirst, lostDay];
  return [
    createOption({ lostDay: '', isLostEarlier: false }, '실종일 미지정'),
    ...days.map(createDayOption),
    createEarlierOption(oldestDay, state),
  ];
};

/** 버튼에 적을 실종일. '12/25 실종', '11/18 이전 실종' */
export const lostDayLabel = (state) =>
  state.lostDay ? `${describeLostDay(state, formatShortDay)} 실종` : '실종일';

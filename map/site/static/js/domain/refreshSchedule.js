/** 공고를 갱신하는 시각과 주기의 문구, 갱신이 멈췄다고 보는 기준 */
import { REFRESH_SCHEDULE } from '../config.js';

const HOURS_PER_DAY = 24;
/** 아침 첫 갱신은 한 주기까지 늦어질 수 있고, 한 번 실패할 수도 있다 */
const TOLERATED_INTERVALS = 2;

const halfOfDay = (hour) => (hour < 12 ? '오전' : '오후');

const clockHour = (hour) => (hour > 12 ? hour - 12 : hour);

/** 7 → '오전 7시', 21 → '오후 9시' */
const formatHour = (hour) => `${halfOfDay(hour)} ${clockHour(hour)}시`;

/** '매일 오전 7시부터 오후 9시까지 약 2시간마다' */
export const describeSchedule = ({ firstHour, lastHour, intervalHours }) =>
  `매일 ${formatHour(firstHour)}부터 ${formatHour(lastHour)}까지 약 ${intervalHours}시간마다`;

/**
 * 그날 공고가 처음 반영되는 시간대. 첫 갱신은 한 주기까지 늦어질 수 있다.
 * '오전 7~9시', 정오를 지나면 '오전 11시~오후 1시'
 */
export const describeFirstRefresh = ({ firstHour, intervalHours }) => {
  const latestHour = firstHour + intervalHours;
  const half = halfOfDay(firstHour);
  return half === halfOfDay(latestHour)
    ? `${half} ${clockHour(firstHour)}~${clockHour(latestHour)}시`
    : `${formatHour(firstHour)}~${formatHour(latestHour)}`;
};

/** 밤에 쉬는 시간보다 넉넉하게 잡는다 */
export const staleAfterHours = ({ firstHour, lastHour, intervalHours }) =>
  HOURS_PER_DAY - (lastHour - firstHour) + TOLERATED_INTERVALS * intervalHours;

export const REFRESH_SCHEDULE_TEXT = describeSchedule(REFRESH_SCHEDULE);

export const FIRST_REFRESH_TEXT = describeFirstRefresh(REFRESH_SCHEDULE);

/** 마지막 갱신에서 이보다 오래 지나면 갱신이 멈춘 것으로 본다 */
export const STALE_AFTER_HOURS = staleAfterHours(REFRESH_SCHEDULE);

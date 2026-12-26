/** 공고를 갱신하는 시각과 주기의 문구, 갱신이 멈췄다고 보는 기준 */
import { REFRESH_SCHEDULE } from '../config.js';

const HOURS_PER_DAY = 24;
/** 아침 첫 갱신은 한 주기까지 늦어질 수 있고, 한 번 실패할 수도 있다 */
const TOLERATED_INTERVALS = 2;

/** 7 → '오전 7시', 21 → '오후 9시' */
const formatHour = (hour) =>
  hour < 12 ? `오전 ${hour}시` : `오후 ${hour === 12 ? 12 : hour - 12}시`;

/** '매일 오전 7시부터 오후 9시까지 약 2시간마다' */
export const describeSchedule = ({ firstHour, lastHour, intervalHours }) =>
  `매일 ${formatHour(firstHour)}부터 ${formatHour(lastHour)}까지 약 ${intervalHours}시간마다`;

/** '오전 7~9시'. 그날 공고가 처음 반영되는 시간대로, 첫 갱신은 한 주기까지 늦어질 수 있다 */
export const describeFirstRefresh = ({ firstHour, intervalHours }) =>
  `오전 ${firstHour}~${firstHour + intervalHours}시`;

/** 밤에 쉬는 시간보다 넉넉하게 잡는다 */
export const staleAfterHours = ({ firstHour, lastHour, intervalHours }) =>
  HOURS_PER_DAY - (lastHour - firstHour) + TOLERATED_INTERVALS * intervalHours;

export const REFRESH_SCHEDULE_TEXT = describeSchedule(REFRESH_SCHEDULE);

export const FIRST_REFRESH_TEXT = describeFirstRefresh(REFRESH_SCHEDULE);

/** 마지막 갱신에서 이보다 오래 지나면 갱신이 멈춘 것으로 본다 */
export const STALE_AFTER_HOURS = staleAfterHours(REFRESH_SCHEDULE);

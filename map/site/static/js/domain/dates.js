/**
 * 날짜는 모두 한국 시간 기준 'YYYYMMDD' 문자열로 다룬다.
 * 문자열 비교가 곧 날짜 비교가 되고, 기기의 시간대 설정에 영향을 받지 않는다.
 */
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const KST_OFFSET_MS = 9 * HOUR_MS;

const monthOf = (day) => Number(day.slice(4, 6));
const dateOf = (day) => Number(day.slice(6, 8));

const toEpoch = (day) =>
  Date.UTC(Number(day.slice(0, 4)), monthOf(day) - 1, dateOf(day));

const fromEpoch = (epoch) =>
  new Date(epoch).toISOString().slice(0, 10).replaceAll('-', '');

export const today = () => fromEpoch(Date.now() + KST_OFFSET_MS);

export const addDays = (day, count) => fromEpoch(toEpoch(day) + count * DAY_MS);

/** from 부터 to 까지의 일수. to 가 더 이르면 음수 */
export const daysBetween = (from, to) =>
  Math.round((toEpoch(to) - toEpoch(from)) / DAY_MS);

/** first 부터 last 까지의 모든 날짜 */
export const dayRange = (first, last) =>
  Array.from(
    { length: Math.max(0, daysBetween(first, last) + 1) },
    (_, index) => addDays(first, index),
  );

/** '12월 24일' */
export const formatMonthDay = (day) => `${monthOf(day)}월 ${dateOf(day)}일`;

/** '12/24' */
export const formatShortDay = (day) => `${monthOf(day)}/${dateOf(day)}`;

/** 한국 시간 'YYYY-MM-DD HH:MM' 이후 지난 시간 */
export const hoursSince = (timestamp) => {
  const epoch = Date.parse(`${timestamp.replace(' ', 'T')}:00+09:00`);
  return (Date.now() - epoch) / HOUR_MS;
};

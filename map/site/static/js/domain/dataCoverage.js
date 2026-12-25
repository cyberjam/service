import {
  addDays,
  daysBetween,
  formatMonthDay,
  hoursSince,
  today,
} from './dates.js';

/** 야간에는 약 10시간 갱신하지 않는다. 이보다 오래되면 갱신이 멈춘 것으로 본다 */
const STALE_AFTER_HOURS = 14;
const JUST_LOST_DAYS = 1;

/** 수집한 공고의 기간과 실종일의 관계 */
export class DataCoverage {
  #meta;

  #lostDay;

  constructor(meta, lostDay) {
    this.#meta = meta;
    this.#lostDay = lostDay;
  }

  /** '08:36' */
  get collectedTime() {
    return this.#meta.collectedAt.slice(-5);
  }

  /** '12월 25일 08:36' */
  get collectedText() {
    return `${formatMonthDay(this.#meta.lastDay)} ${this.collectedTime}`;
  }

  get isStale() {
    return hoursSince(this.#meta.collectedAt) > STALE_AFTER_HOURS;
  }

  /** 실종일이 수집 범위보다 이르면 공고를 볼 수 없는 기간. 없으면 '' */
  get missingPeriod() {
    const { firstDay } = this.#meta;
    if (!this.#lostDay || this.#lostDay >= firstDay) return '';
    const lastMissingDay = addDays(firstDay, -1);
    const start = formatMonthDay(this.#lostDay);
    return this.#lostDay === lastMissingDay
      ? start
      : `${start}~${formatMonthDay(lastMissingDay)}`;
  }

  /** 마지막 수집일보다 나중에 실종된 경우. 아직 공고가 있을 수 없다 */
  get isLostAfterCollection() {
    return this.#lostDay > this.#meta.lastDay;
  }

  get daysSinceLost() {
    return this.#lostDay ? daysBetween(this.#lostDay, today()) : null;
  }

  get isJustLost() {
    return this.#lostDay !== '' && this.daysSinceLost <= JUST_LOST_DAYS;
  }
}

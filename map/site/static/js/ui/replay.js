/** 공고를 시간순으로 보여 주는 두 가지 연출: 첫 화면의 신규 공고 소개(인트로)와 최근 2주 재생 */
import { addDays, dayRange } from '../domain/dates.js';
import { prefersReducedMotion } from './dom.js';
import { REPLAY_MODE } from './replayMode.js';

const PLAYBACK_DAYS = 14;
const DAY_INTERVAL_MS = 1250;
const LAST_DAY_HOLD_MS = 1800;

/** 그날 올라온 공고를 강조하는 효과의 최대 개수와 간격 */
const PLAYBACK_BUBBLES = { limit: 16, intervalMs: 55 };
const SEEK_BUBBLES = { limit: 10, intervalMs: 30 };

/** 이른 아침에는 그날 공고가 거의 없으므로, 이만큼 모인 날을 신규 공고의 기준으로 삼는다 */
const MIN_FEATURED_COUNT = 10;

const INTRO_START_DELAY_MS = 650;
const INTRO_END_HOLD_MS = 900;
/** 처음과 마지막 몇 건은 알아볼 수 있게 한 건씩 천천히 보여 준다 */
const INTRO_OPENING = { noticeCount: 5, intervalMs: 240 };
const INTRO_CLOSING = { noticeCount: 4, intervalMs: 150 };
/** 중간은 빠르게 보여 주고, 공고가 많은 날은 여러 건씩 묶어 약 11초 안에 끝낸다 */
const INTRO_MIDDLE = { maxSteps: 150, intervalMs: 50 };

/** 인트로의 다음 단계에 함께 보여 줄 공고 */
const nextIntroNotices = (notices, shownCount) => {
  const closingStart = notices.length - INTRO_CLOSING.noticeCount;
  const isMiddle =
    shownCount >= INTRO_OPENING.noticeCount && shownCount < closingStart;
  if (!isMiddle) return [notices[shownCount]];

  const middleCount = closingStart - INTRO_OPENING.noticeCount;
  const noticesPerStep = Math.ceil(middleCount / INTRO_MIDDLE.maxSteps);
  const stepEnd = Math.min(shownCount + noticesPerStep, closingStart);
  return notices.slice(shownCount, stepEnd);
};

const introIntervalMs = ({ shownCount, waitingCount }) => {
  if (shownCount <= INTRO_OPENING.noticeCount) return INTRO_OPENING.intervalMs;
  if (waitingCount <= INTRO_CLOSING.noticeCount) {
    return INTRO_CLOSING.intervalMs;
  }
  return INTRO_MIDDLE.intervalMs;
};

const findFeaturedDay = (catalog, days) =>
  [...days]
    .reverse()
    .find((day) => catalog.countOnDay(day) >= MIN_FEATURED_COUNT) ??
  catalog.meta.lastDay;

/** 진행 상황을 관리하고, 바뀔 때마다 핀과 현황판을 다시 그리게 한다 */
export class Replay {
  #app;

  #mode = REPLAY_MODE.IDLE;

  #timer = null;

  #dayIndex = 0;

  /** 인트로에서 보여 줄 공고 전체 */
  #introNotices = [];

  /** 그중 아직 차례가 오지 않아 지도에서 감춘 공고 */
  #waitingNotices = new Set();

  constructor(app) {
    this.#app = app;
    const { lastDay } = app.catalog.meta;
    /** 재생할 날짜. 오래된 날부터 */
    this.days = dayRange(addDays(lastDay, 1 - PLAYBACK_DAYS), lastDay);
    /** 신규 공고 수를 보여 줄 날 */
    this.featuredDay = findFeaturedDay(app.catalog, this.days);
  }

  get mode() {
    return this.#mode;
  }

  /** 재생 중이면 true, 일시정지했으면 false */
  get isPlaying() {
    return this.#mode === REPLAY_MODE.PLAYBACK && this.#timer !== null;
  }

  get dayIndex() {
    return this.#dayIndex;
  }

  get currentDay() {
    return this.days[this.#dayIndex];
  }

  /** 인트로에서 지금까지 보여 준 공고 수 */
  get introCount() {
    return this.#introNotices.length - this.#waitingNotices.size;
  }

  /** 인트로에서 마지막으로 보여 준 공고. 아직 없으면 null */
  get introNotice() {
    return this.#introNotices[this.introCount - 1] ?? null;
  }

  /** 지금 지도에 표시할 차례가 된 공고인지 */
  isVisible(notice) {
    return this.#mode === REPLAY_MODE.PLAYBACK
      ? notice.noticeStart <= this.currentDay
      : !this.#waitingNotices.has(notice);
  }

  /** 신규 공고를 차례로 보여 준다. 실종 위치를 지정한 사용자에게는 결과를 바로 보여 준다 */
  startIntro() {
    if (this.#app.state.place || prefersReducedMotion()) return;
    const notices = this.#noticesStartedOn(this.featuredDay);
    if (notices.length === 0) return;
    this.#mode = REPLAY_MODE.INTRO;
    this.#introNotices = notices;
    this.#waitingNotices = new Set(notices);
    this.#schedule(() => this.#showNextNotices(), INTRO_START_DELAY_MS);
    this.#refresh({ pop: false });
  }

  /** 일시정지한 재생은 다음 날부터 잇고, 끝까지 봤으면 처음부터 다시 시작한다 */
  togglePlayback() {
    if (this.isPlaying) {
      this.pause();
      return;
    }
    if (this.#mode === REPLAY_MODE.INTRO) this.end();
    const canResume = this.#mode === REPLAY_MODE.PLAYBACK && !this.#isLastDay;
    this.#playDay(canResume ? this.#dayIndex + 1 : 0);
  }

  /** 날짜 막대에서 고른 날로 옮기고 그대로 멈춘다 */
  seek(index) {
    const isForward = index > this.#dayIndex;
    this.#cancelTimer();
    this.#moveTo(index);
    this.#refresh({ bump: true });
    if (isForward) this.#showDayBubbles(SEEK_BUBBLES);
  }

  /** 재생은 그 날짜에서 멈추고, 인트로는 끝낸다 */
  pause() {
    if (this.#mode === REPLAY_MODE.INTRO) {
      this.end();
      return;
    }
    if (!this.isPlaying) return;
    this.#cancelTimer();
    this.#app.statusPanel.render();
  }

  /** 전체 공고를 보여 주는 화면으로 돌아간다 */
  end() {
    if (this.#mode === REPLAY_MODE.IDLE) return;
    this.#cancelTimer();
    this.#mode = REPLAY_MODE.IDLE;
    this.#introNotices = [];
    this.#waitingNotices = new Set();
    this.#refresh({ pop: false });
  }

  // ── 인트로 ─────────────────────────────────────────────

  #showNextNotices() {
    const notices = nextIntroNotices(this.#introNotices, this.introCount);
    notices.forEach((notice) => this.#waitingNotices.delete(notice));
    this.#scheduleNextNotices();
    this.#refresh({ bump: true });
    notices.forEach((notice) => this.#app.pins.showBubble(notice));
  }

  #scheduleNextNotices() {
    const waitingCount = this.#waitingNotices.size;
    if (waitingCount === 0) {
      this.#schedule(() => this.end(), INTRO_END_HOLD_MS);
      return;
    }
    const progress = { shownCount: this.introCount, waitingCount };
    this.#schedule(() => this.#showNextNotices(), introIntervalMs(progress));
  }

  // ── 2주 재생 ───────────────────────────────────────────

  get #isLastDay() {
    return this.#dayIndex === this.days.length - 1;
  }

  #moveTo(dayIndex) {
    this.#mode = REPLAY_MODE.PLAYBACK;
    this.#dayIndex = dayIndex;
  }

  #playDay(dayIndex) {
    this.#moveTo(dayIndex);
    // 현황판은 다음 날이 예약돼 있어야 재생 중으로 표시한다
    this.#scheduleNextDay();
    this.#refresh({ bump: true });
    this.#showDayBubbles(PLAYBACK_BUBBLES);
  }

  #scheduleNextDay() {
    if (this.#isLastDay) {
      this.#schedule(() => this.end(), LAST_DAY_HOLD_MS);
      return;
    }
    this.#schedule(() => this.#playDay(this.#dayIndex + 1), DAY_INTERVAL_MS);
  }

  /** 그날 올라온 공고 가운데 화면에 보이는 것을 강조한다 */
  #showDayBubbles({ limit, intervalMs }) {
    const { mapView, pins } = this.#app;
    this.#noticesStartedOn(this.currentDay)
      .filter((notice) => mapView.contains(notice))
      .slice(0, limit)
      .forEach((notice, order) => pins.showBubble(notice, order * intervalMs));
  }

  // ── 공통 ───────────────────────────────────────────────

  #noticesStartedOn(day) {
    return this.#app.finder
      .listed()
      .filter(({ noticeStart }) => noticeStart === day);
  }

  #refresh(pinAnimation) {
    this.#app.renderPins(pinAnimation);
    this.#app.statusPanel.render();
  }

  #schedule(action, delayMs) {
    this.#cancelTimer();
    this.#timer = setTimeout(action, delayMs);
  }

  #cancelTimer() {
    clearTimeout(this.#timer);
    this.#timer = null;
  }
}

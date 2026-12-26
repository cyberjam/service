import { VERDICT } from './verdict.js';

/** 목록에서 넘기는 방향 */
export const DIRECTION = { PREVIOUS: -1, NEXT: 1 };

/** 썸네일은 앞뒤로 이만큼만 만든다. 목록이 수백 건일 때 사진 요청이 몰리는 것을 막는다 */
const NEIGHBOR_RANGE = 20;

const indexOrNull = (index) => (index < 0 ? null : index);

/** 공고 목록을 한 건씩 확인하는 과정. 현재 순번과 되돌리기에 쓸 응답 이력을 관리한다 */
export class ReviewSession {
  #notices;

  #verdictOf;

  #index = 0;

  #answers = [];

  /**
   * @param {Notice[]} notices
   * @param {string} title  '거리순', '우리 아이 후보'
   * @param {(notice: Notice) => string|undefined} verdictOf  현재 응답을 조회하는 함수
   */
  constructor(notices, title, verdictOf) {
    this.#notices = notices;
    this.#verdictOf = verdictOf;
    this.title = title;
  }

  get index() {
    return this.#index;
  }

  get total() {
    return this.#notices.length;
  }

  get unansweredCount() {
    return this.#notices.filter((notice) => !this.#verdictOf(notice)).length;
  }

  get current() {
    return this.#notices[this.#index];
  }

  /** 응답하지 않고 넘겼을 때 보게 될 공고. 없으면 null */
  get upcoming() {
    const index = this.step(DIRECTION.NEXT);
    return index === null ? null : this.#notices[index];
  }

  get canUndo() {
    return this.#answers.length > 0;
  }

  /** 현재 공고와 그 앞뒤의 공고. 제외한 공고는 빠진다 */
  get neighbors() {
    const start = Math.max(0, this.#index - NEIGHBOR_RANGE);
    return this.#notices
      .slice(start, this.#index + NEIGHBOR_RANGE + 1)
      .map((notice, offset) => ({
        notice,
        index: start + offset,
        isCurrent: start + offset === this.#index,
        verdict: this.#verdictOf(notice),
      }))
      .filter(
        ({ isCurrent, verdict }) => isCurrent || verdict !== VERDICT.REJECTED,
      );
  }

  /** 응답 없이 넘길 때 보여 줄 순번. 제외한 공고는 건너뛰고, 더 없으면 null */
  step(direction) {
    const isReachable = (notice, index) =>
      Math.sign(index - this.#index) === direction &&
      this.#verdictOf(notice) !== VERDICT.REJECTED;
    return indexOrNull(
      direction === DIRECTION.NEXT
        ? this.#notices.findIndex(isReachable)
        : this.#notices.findLastIndex(isReachable),
    );
  }

  moveTo(index) {
    this.#index = index;
  }

  /** 현재 공고에 응답했음을 기록한다. 이전 응답이 없었으면 undefined 를 받는다 */
  recordAnswer(previousVerdict) {
    this.#answers.push({ index: this.#index, previousVerdict });
  }

  /** 마지막으로 응답한 공고로 돌아가고, 복원할 응답을 알려 준다 */
  undo() {
    const { index, previousVerdict } = this.#answers.pop();
    this.#index = index;
    return { notice: this.current, previousVerdict };
  }

  /**
   * 다음 공고로 이동한다. 끝까지 갔으면 응답하지 않고 넘긴 공고로 돌아간다.
   * 더 볼 공고가 없으면 이동하지 않고 false
   */
  advance() {
    const nextIndex = this.step(DIRECTION.NEXT) ?? this.#firstUnanswered();
    if (nextIndex === null) return false;
    this.moveTo(nextIndex);
    return true;
  }

  #firstUnanswered() {
    return indexOrNull(
      this.#notices.findIndex((notice) => !this.#verdictOf(notice)),
    );
  }
}

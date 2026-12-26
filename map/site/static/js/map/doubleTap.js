/** 두 탭의 간격과 거리가 이보다 짧으면 더블 탭으로 본다 */
const MAX_INTERVAL_MS = 500;
const MAX_DISTANCE_PX = 30;
/** 두 번째 탭을 누르기까지. 빠르게 탭하고 바로 지도를 끄는 것과 구분한다 */
const MAX_PRESS_DELAY_MS = 300;

/** 잇따른 탭이 더블 탭인지 판단한다 */
export class DoubleTap {
  #previous = null;

  /**
   * 탭을 기록한다. 세 번째 탭은 새로 센다.
   * @param {{ x: number, y: number, time: number }} tap  화면 좌표(px)와 시각(ms)
   * @returns {boolean} 이번 탭으로 더블 탭이 되었는지
   */
  record(tap) {
    const isDoubleTap = this.#previous !== null && this.#followsPrevious(tap);
    this.#previous = isDoubleTap ? null : tap;
    return isDoubleTap;
  }

  /** 앞의 탭에 이어 같은 자리를 다시 누르기 시작했는지. 기록하지는 않는다 */
  isSecondPress(press) {
    return (
      this.#previous !== null &&
      this.#followsPrevious(press) &&
      press.time - this.#previous.time <= MAX_PRESS_DELAY_MS
    );
  }

  #followsPrevious({ x, y, time }) {
    const { x: previousX, y: previousY, time: previousTime } = this.#previous;
    const distance = Math.hypot(x - previousX, y - previousY);
    return (
      time - previousTime <= MAX_INTERVAL_MS && distance <= MAX_DISTANCE_PX
    );
  }
}

/** 두 탭의 간격과 거리가 이보다 짧으면 더블 탭으로 본다 */
const MAX_INTERVAL_MS = 500;
const MAX_DISTANCE_PX = 30;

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

  #followsPrevious({ x, y, time }) {
    const { x: previousX, y: previousY, time: previousTime } = this.#previous;
    const distance = Math.hypot(x - previousX, y - previousY);
    return (
      time - previousTime <= MAX_INTERVAL_MS && distance <= MAX_DISTANCE_PX
    );
  }
}

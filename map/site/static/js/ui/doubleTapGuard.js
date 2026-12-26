import { positionOf } from './touch.js';

/** 화면이 바뀐 뒤 이 시간 안에 들어온 탭은 바뀌기 전 화면을 다시 누른 것으로 본다 */
const DOUBLE_TAP_MS = 800;
const SAME_PLACE_PX = 48;

const isNear = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < SAME_PLACE_PX;

const cancel = (event) => {
  event.preventDefault();
  event.stopPropagation();
};

/** 눌러서 화면이 바뀐 직후의 탭을 무시한다. 두 번째 탭이 새 화면의 버튼까지 누르는 것을 막는다 */
export class DoubleTapGuard {
  #lastTap = { x: 0, y: 0 };

  /** 이 시각까지 들어온 탭을 무시한다 */
  #endsAt = 0;

  #guardedArea = null;

  /** 두 번째 탭으로 알림의 '되돌리기'가 사라지지 않게 다른 처리보다 먼저 확인한다 */
  constructor() {
    const listen = (type, onEvent) =>
      window.addEventListener(type, onEvent, { capture: true });
    listen('click', (event) => this.#onClick(event));
    listen('mousedown', (event) => this.#onMouseDown(event));
  }

  /**
   * 화면이 바뀔 때 호출한다. 잠시 같은 자리의 탭을 무시한다.
   * 느린 기기에서는 렌더링 전의 탭이 나중에 전달되므로, 렌더링이 끝난 시점부터 시간을 잰다.
   * @param {string|null} [guardedArea]  자리와 관계없이 탭을 무시할 요소의 선택자
   */
  start(guardedArea = null) {
    this.#guardedArea = guardedArea;
    this.#endsAt = Infinity;
    requestAnimationFrame(() => setTimeout(() => this.#startCountdown()));
  }

  stop() {
    this.#endsAt = 0;
  }

  /** 렌더링하는 사이에 stop() 을 호출했으면 그대로 둔다 */
  #startCountdown() {
    if (this.#endsAt !== Infinity) return;
    this.#endsAt = performance.now() + DOUBLE_TAP_MS;
  }

  #onClick(event) {
    if (this.#isRepeated(event)) cancel(event);
    else this.#lastTap = positionOf(event);
  }

  /** 선택 목록은 click 보다 먼저 오는 mousedown 에서 열린다 */
  #onMouseDown(event) {
    const isSelect = event.target.closest('select') !== null;
    if (isSelect && this.#isRepeated(event)) cancel(event);
  }

  #isRepeated(event) {
    if (event.timeStamp >= this.#endsAt) return false;
    const isInArea =
      this.#guardedArea !== null &&
      event.target.closest(this.#guardedArea) !== null;
    // 키보드로 누른 click 은 좌표가 늘 (0, 0)이라 자리를 비교할 수 없다
    const isKeyboard = event.detail === 0;
    return (
      isInArea || (!isKeyboard && isNear(this.#lastTap, positionOf(event)))
    );
  }
}

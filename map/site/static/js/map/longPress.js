/** 길게 누르기. 손을 뗄 때 누른 요소에 contextmenu 를 보내, 마우스 오른쪽 클릭과 한 곳에서 처리하게 한다 */

const MIN_HOLD_MS = 600;
/** 누르는 동안 손가락이 이보다 많이 움직이면 지도를 끄는 것으로 본다 */
const MAX_MOVE_PX = 10;
/** 앞의 탭에서 이보다 짧은 간격으로 누르기 시작하면 빠르게 이어진 탭으로 본다 */
const MIN_GAP_MS = 300;

/** 누르기 시작해서 손을 뗄 때까지가 길게 누르기인지 판단한다 */
export class LongPress {
  /** 누르기 시작한 위치와 시각. 끌거나 다른 손가락이 닿으면 null */
  #start = null;

  /** 앞의 탭에서 손을 뗀 시각 */
  #releasedAt = -Infinity;

  #isRecognized = false;

  /** @param {{ x: number, y: number, time: number }} start  화면 좌표(px)와 시각(ms) */
  begin(start) {
    this.#start = start;
    this.#isRecognized = false;
  }

  move({ x, y }) {
    if (!this.#start) return;
    const { x: startX, y: startY } = this.#start;
    if (Math.hypot(x - startX, y - startY) > MAX_MOVE_PX) this.cancel();
  }

  cancel() {
    this.#start = null;
  }

  /** 브라우저가 먼저 길게 누르기로 판단했을 때. 그러면 손을 떼도 click 을 보내지 않는다 */
  recognize() {
    this.#isRecognized = true;
  }

  /**
   * 이 시각에 손을 뗐을 때 길게 누른 것이면 true.
   * 화면이 느리면 손을 뗀 것이 늦게 전달될 수 있어, 빠르게 이어진 탭은 시간만으로 판단하지 않는다.
   */
  isCompletedAt(time) {
    if (!this.#start) return false;
    const isHeld = time - this.#start.time >= MIN_HOLD_MS;
    const isRepeated = this.#start.time - this.#releasedAt < MIN_GAP_MS;
    this.#start = null;
    this.#releasedAt = time;
    return this.#isRecognized || (isHeld && !isRepeated);
  }
}

const positionOf = ({ clientX, clientY }) => ({ x: clientX, y: clientY });

/** 누르는 동안 핀이 새로 그려졌으면 실종 위치를 바꾸지 않게 그 자리를 탭한 것으로 처리한다 */
const sendPress = ({ target, clientX, clientY }) => {
  const options = { bubbles: true, cancelable: true, clientX, clientY };
  if (target.isConnected) {
    target.dispatchEvent(new MouseEvent('contextmenu', options));
    return;
  }
  const replacement = document.elementFromPoint(clientX, clientY);
  replacement.dispatchEvent(new MouseEvent('click', options));
};

const finish = (event) => {
  // iOS 가 이어서 보내는 click 을 막는다. 그러면 입력창의 초점도 남으므로 직접 해제한다
  event.preventDefault();
  document.activeElement.blur();
  const [touch] = event.changedTouches;
  // Leaflet 이 손을 뗀 것을 마저 처리한 뒤라야 지도를 옮길 수 있다
  setTimeout(() => sendPress(touch));
};

/**
 * 지도를 길게 누르고 손을 떼면 contextmenu 를 보낸다.
 * Leaflet 의 tapHold 는 손을 떼기 전에 알려, 누른 채 지도를 끌어도 길게 누른 것으로 본다.
 */
export const listenToLongPress = (container) => {
  const press = new LongPress();
  let isTouching = false;

  const onTouchStart = ({ touches, timeStamp }) => {
    isTouching = true;
    press.begin({ ...positionOf(touches[0]), time: timeStamp });
    if (touches.length > 1) press.cancel();
  };
  const onTouchMove = ({ touches }) => press.move(positionOf(touches[0]));
  const onTouchCancel = () => {
    isTouching = false;
    press.cancel();
  };
  const onTouchEnd = (event) => {
    isTouching = false;
    // 크롬은 15px 안에서 움직이는 동안 touchmove 를 보내지 않는다
    press.move(positionOf(event.changedTouches[0]));
    if (press.isCompletedAt(event.timeStamp)) finish(event);
  };
  /** 안드로이드는 손을 떼기 전에 contextmenu 를 보낸다 */
  const onContextMenu = (event) => {
    if (!isTouching) return;
    event.preventDefault();
    event.stopPropagation();
    press.recognize();
  };
  container.addEventListener('touchstart', onTouchStart, { passive: true });
  container.addEventListener('touchmove', onTouchMove, { passive: true });
  container.addEventListener('touchcancel', onTouchCancel);
  container.addEventListener('touchend', onTouchEnd);
  window.addEventListener('contextmenu', onContextMenu, { capture: true });
};

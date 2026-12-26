/** 더블 탭한 손가락을 떼지 않고 위아래로 끌어 확대·축소하기. 한 손으로 쥔 채 엄지로 쓸 수 있다 */
import { positionOf, SLOP_PX } from '../ui/touch.js';

/** 이만큼 끌면 줌이 1 바뀐다 */
const PX_PER_ZOOM = 110;
const START_GAP_PX = 200;

/** 아래로 끌면 벌어지고 위로 끌면 좁아지는 두 손가락의 간격 */
export const gapAfterDrag = (distance) =>
  START_GAP_PX * 2 ** (distance / PX_PER_ZOOM);

/**
 * 두 손가락의 가운데가 처음 누른 자리에 머무르는 터치 이벤트를 만들어 보낸다.
 * 그러면 확대와 마무리를 Leaflet 의 두 손가락 확대가 그대로 처리한다.
 */
const sendPinch = (type, { x, y }, { node, target, gap }) => {
  const touches = [-gap / 2, gap / 2].map((shift) => ({
    clientX: x + shift,
    clientY: y,
    target,
  }));
  const event = new Event(type, { bubbles: true, cancelable: true });
  node.dispatchEvent(Object.assign(event, { touches }));
};

export class DragZoom {
  #container;

  #isSecondPress;

  /** 두 번째로 누른 위치. 한 손가락 확대가 아니면 null */
  #start = null;

  /** 확대하기 시작한 높이. 아직 끌지 않았으면 null */
  #originY = null;

  /**
   * @param {HTMLElement} container  지도
   * @param {(press: { x: number, y: number, time: number }) => boolean} isSecondPress
   *   화면 좌표와 시각을 받아, 앞의 탭에 이어 같은 자리를 눌렀는지 알려 주는 함수
   */
  constructor(container, isSecondPress) {
    this.#container = container;
    this.#isSecondPress = isSecondPress;
  }

  listen() {
    // Leaflet 과 길게 누르기보다 먼저 받는다. 직접 만들어 보낸 이벤트는 처리하지 않는다
    const listen = (type, onEvent, passive) =>
      this.#container.addEventListener(
        type,
        (event) => event.isTrusted && onEvent(event),
        { capture: true, passive },
      );
    listen('touchstart', (event) => this.#onTouchStart(event), true);
    listen('touchmove', (event) => this.#onTouchMove(event), true);
    listen('touchend', (event) => this.#onTouchEnd(event), false);
    listen('touchcancel', (event) => this.#onTouchEnd(event), false);
    listen('contextmenu', (event) => this.#onContextMenu(event), false);
  }

  get #isZooming() {
    return this.#originY !== null;
  }

  /** 지도 끌기나 길게 누르기로 처리되지 않게 한다. 끌지 않고 떼면 click 이 이어져 더블 탭이 된다 */
  #onTouchStart(event) {
    if (!this.#isZooming) this.#start = this.#findStart(event);
    if (this.#start) event.stopPropagation();
  }

  #findStart({ touches, timeStamp: time }) {
    const position = positionOf(touches[0]);
    const isStarting =
      touches.length === 1 && this.#isSecondPress({ ...position, time });
    return isStarting ? position : null;
  }

  #onTouchMove(event) {
    if (!this.#start) return;
    event.stopPropagation();
    const { y } = positionOf(event.touches[0]);
    if (!this.#isZooming) {
      if (Math.abs(y - this.#start.y) < SLOP_PX) return;
      this.#originY = y;
      this.#sendPinch('touchstart', this.#container, 0);
    }
    this.#sendPinch('touchmove', document, y - this.#originY);
  }

  /** 손을 뗀 이벤트는 그대로 전달되어 Leaflet 이 확대를 마친다. 이어지는 click 만 막는다 */
  #onTouchEnd(event) {
    if (this.#isZooming && event.cancelable) event.preventDefault();
    this.#start = null;
    this.#originY = null;
  }

  /** 안드로이드는 누르고 있으면 손을 떼기 전에 contextmenu 를 보낸다. 실종 위치로 지정되지 않게 한다 */
  #onContextMenu(event) {
    if (!this.#start) return;
    event.preventDefault();
    event.stopPropagation();
  }

  #sendPinch(type, node, distance) {
    sendPinch(type, this.#start, {
      node,
      target: this.#container,
      gap: gapAfterDrag(distance),
    });
  }
}

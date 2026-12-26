/** 지도에 닿은 손가락을 센다 */

const TOUCH_EVENTS = ['touchstart', 'touchend', 'touchcancel'];

export class MapTouches {
  #container;

  #releaseActions = [];

  /** 지도에 닿은 손가락 수 */
  count = 0;

  constructor(container) {
    this.#container = container;
    TOUCH_EVENTS.forEach((type) =>
      window.addEventListener(type, (event) => this.#onTouch(event), {
        capture: true,
        passive: true,
      }),
    );
    this.#pinchBesideMap();
  }

  /**
   * 지도에서 손가락을 모두 뗀 뒤에 실행한다. 손가락이 닿은 핀을 지우면 손을 뗀 것이 Leaflet 에
   * 전달되지 않아 확대나 이동이 멈춘다.
   */
  runAfterRelease(action) {
    if (this.count === 0) action();
    else this.#releaseActions.push(action);
  }

  #onTouch({ touches }) {
    this.count = this.#countOnMap(touches);
    // Leaflet 이 touchend 를 처리한 뒤에 실행한다
    if (this.count === 0) setTimeout(() => this.#runReleaseActions());
  }

  #runReleaseActions() {
    const actions = this.#releaseActions;
    this.#releaseActions = [];
    actions.forEach((action) => this.runAfterRelease(action));
  }

  /**
   * 한 손가락은 지도에, 다른 손가락은 현황판이나 검색창에 닿아도 두 손가락 확대로 처리한다.
   * 그대로 두면 확대되지 않고, 지도에 닿은 손가락이 길게 누르기로 인식된다.
   */
  #pinchBesideMap() {
    const onTouchStart = (event) => {
      const { touches } = event;
      const isPinch = touches.length === 2 && this.#countOnMap(touches) > 0;
      if (!isPinch || this.#isOnMap(event)) return;
      this.#container.dispatchEvent(
        Object.assign(new Event('touchstart'), { touches }),
      );
    };
    window.addEventListener('touchstart', onTouchStart, { passive: true });
  }

  #countOnMap(touches) {
    return [...touches].filter((touch) => this.#isOnMap(touch)).length;
  }

  #isOnMap({ target }) {
    return this.#container.contains(target);
  }
}

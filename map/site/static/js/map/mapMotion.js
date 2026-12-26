/** 지도를 옮기고 확대한다 */
import { prefersReducedMotion } from '../ui/dom.js';
import { L } from './leaflet.js';

/** 코드로 옮길 때는 movestart 를 알리지 않아 사용자가 옮긴 것과 구분한다 */
const SILENT_MOVE = { pan: { noMoveStart: true }, zoom: { noMoveStart: true } };

/**
 * 지도를 움직이는 요청을 차례로 처리한다.
 * Leaflet 은 확대하는 움직임이 끝날 때까지 다른 요청을 무시하고, 시작하기 전에 또 요청하면 둘을 섞는다.
 * 그래서 한 프레임에 받은 요청 중 마지막 것만 넘기고, 넘기기 전에 앞의 움직임을 끝낸다.
 *
 * @typedef {object} View
 * @property {L.LatLng} center
 * @property {number} zoom
 */
export class MapMotion {
  #map;

  /** 지도가 움직이는 중이면 도착할 View. 도착하면 null */
  #destination = null;

  #frameRequest = 0;

  constructor(map) {
    this.#map = map;
    map.on('moveend', () => {
      this.#destination = null;
    });
    map
      .getContainer()
      .addEventListener('pointerdown', () => this.#finishZoom(), {
        capture: true,
        passive: true,
      });
  }

  /** 지도의 중심과 줌. 움직이는 중이면 도착할 곳이다 */
  get view() {
    const current = {
      center: this.#map.getCenter(),
      zoom: this.#map.getZoom(),
    };
    return this.#destination ?? current;
  }

  /**
   * 시스템에서 '동작 줄이기'를 켠 사용자에게는 애니메이션 없이 바로 보여 준다.
   * @param {View} view
   * @param {{ animate?: boolean }} [motion]
   */
  moveTo(view, { animate = true } = {}) {
    this.#request(view, { animate, ...SILENT_MOVE });
  }

  /** 사용자가 버튼이나 더블 탭으로 확대·축소할 때. 화면의 한 점은 제자리에 있다 */
  zoomAround(point, zoomChange) {
    const { center, zoom } = this.view;
    const targetZoom = this.#limitZoom(zoom + zoomChange);
    if (targetZoom === zoom) return;
    const map = this.#map;
    const distance = L.point(point).subtract(map.getSize().divideBy(2));
    const shift = distance.multiplyBy(1 - map.getZoomScale(zoom, targetZoom));
    const newCenter = map.project(center, zoom).add(shift);
    const newView = {
      center: map.unproject(newCenter, zoom),
      zoom: targetZoom,
    };
    this.#request(newView, { animate: true });
  }

  #limitZoom(zoom) {
    return Math.min(
      this.#map.getMaxZoom(),
      Math.max(this.#map.getMinZoom(), zoom),
    );
  }

  /** @param {{ animate: boolean }} options  Leaflet 의 setView 에 전달한다 */
  #request(view, options) {
    cancelAnimationFrame(this.#frameRequest);
    if (!options.animate || prefersReducedMotion()) {
      this.#go(view, { ...options, animate: false });
      return;
    }
    this.#destination = view;
    this.#frameRequest = requestAnimationFrame(() => this.#go(view, options));
  }

  #go(view, options) {
    this.#skipZoomAnimation();
    this.#stopPan();
    this.#destination = view;
    this.#map.setView(view.center, view.zoom, options);
  }

  /** 확대되는 도중에 지도를 만져도 바로 끌거나 두 손가락으로 확대할 수 있게 한다 */
  #finishZoom() {
    this.#skipZoomAnimation();
    if (this.view.zoom === this.#map.getZoom()) return;
    cancelAnimationFrame(this.#frameRequest);
    this.#go(this.view, { animate: false, ...SILENT_MOVE });
  }

  #skipZoomAnimation() {
    // eslint-disable-next-line no-underscore-dangle -- 같은 일을 하는 공개 API 가 없다
    this.#map._onZoomTransitionEnd();
  }

  /** setView 가 앞의 이동을 멈추면 moveend 가 와서 새로 정한 도착지가 지워진다. 그래서 먼저 멈춘다 */
  #stopPan() {
    // eslint-disable-next-line no-underscore-dangle -- 공개된 stop 은 줌까지 다시 맞춘다
    this.#map._stop();
  }
}

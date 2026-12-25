/** 지도 화면. 보이는 범위를 맞추고, 사용자가 지도를 조작하면 알린다 */
import { METERS_PER_KM } from '../domain/geo.js';
import { prefersReducedMotion } from '../ui/dom.js';
import { BaseMapLayer, MAX_ZOOM } from './baseMapLayer.js';
import { L } from './leaflet.js';
import { onMapThemeChange, readMapTheme } from './mapTheme.js';
import { clusterNotices } from './noticeClusters.js';
import { PlaceNameLayer } from './placeNameLayer.js';
import {
  centerOffset,
  countryPadding,
  searchAreaPadding,
} from './visibleArea.js';

const MAP_OPTIONS = {
  zoomControl: false,
  attributionControl: false,
  minZoom: 5.5,
  maxZoom: MAX_ZOOM,
  zoomSnap: 0.5,
  wheelPxPerZoomLevel: 90,
  /** 한국 주변을 벗어나지 않게 한다. 더 좁히면 현황판을 피해 전국을 맞출 수 없어 제주도가 가려진다 */
  maxBounds: [
    [28, 110],
    [42.5, 139],
  ],
  maxBoundsViscosity: 0.7,
  /** 길게 누르기. 기본값은 iOS Safari 에서만 인식한다 */
  tapHold: true,
};

/** 남서쪽과 북동쪽 모서리의 [위도, 경도] */
const COUNTRY_BOUNDS = [
  [33.15, 126],
  [38.45, 129.5],
];

/** 검색 범위가 좁아도 주변 지명이 보이게 이보다 확대하지 않는다 */
const SEARCH_AREA_MAX_ZOOM = 14;

/** 확대·축소 버튼을 한 번 누를 때 바뀌는 줌 */
const ZOOM_BUTTON_STEP = 1;
/** 겹친 핀을 눌렀을 때 최소한 이만큼은 확대한다 */
const MIN_ZOOM_STEP = 1.5;
/** 나뉜 핀이 현황판에 가리지 않게 두는 여백 [가로, 세로] */
const PINS_PADDING = [90, 260];
const PINS_ZOOM_SECONDS = 0.55;

/** 지도가 이보다 낮으면 여백을 빼고 남는 자리가 없어 범위를 제대로 맞출 수 없다 */
const MIN_FIT_HEIGHT = 300;

const TOUCH_EVENTS = ['touchstart', 'touchend', 'touchcancel'];
const MOVE_START_EVENTS = ['pointerdown', 'wheel'];

/** 시스템에서 '동작 줄이기'를 켠 사용자에게는 애니메이션 없이 바로 보여 준다 */
const motionOptions = () => ({ animate: !prefersReducedMotion() });

export class MapView {
  #panel;

  #sheet;

  #placeNames;

  /** 터치 중인 손가락 수 */
  #touchCount = 0;

  /** 창이 너무 작을 때 맞춘 범위를 다시 맞추는 함수 */
  #pendingFit = null;

  /** 공고 상세가 열려 있는 동안 가리지 않게 유지할 위치 */
  #focus = null;

  /**
   * @param {object} options
   * @param {HTMLElement} options.container
   * @param {HTMLElement} options.panel  지도를 가리는 현황판
   * @param {HTMLElement} options.sheet  지도를 가리는 공고 상세
   * @param {object} options.baseMap     { labels, far, regions, loadNear }
   */
  constructor({ container, panel, sheet, baseMap }) {
    this.#panel = panel;
    this.#sheet = sheet;
    this.leaflet = L.map(container, MAP_OPTIONS);
    this.#addLayers(baseMap);
    this.#trackTouches();
    this.leaflet.on('resize', () => this.#onResize());
  }

  get zoom() {
    return this.leaflet.getZoom();
  }

  /**
   * 지금 지도에 보이는 위치인지 확인한다.
   * @param {number} padRatio  화면보다 사방으로 넓혀 볼 비율
   */
  contains(point, padRatio = 0) {
    return this.leaflet.getBounds().pad(padRatio).contains(point);
  }

  /** 검색창이나 상세 화면에 가리지 않고 보이는 위치인지 */
  isUncovered(point) {
    const { x, y } = this.leaflet.latLngToContainerPoint(point);
    const topmost = document.elementFromPoint(x, y);
    return this.leaflet.getContainer().contains(topmost);
  }

  // ── 보이는 범위 ────────────────────────────────────────────

  /** 한국 전체가 보이게 맞춘다 */
  showCountry() {
    this.#refitWhenLarger(() => this.showCountry());
    this.leaflet.fitBounds(COUNTRY_BOUNDS, {
      ...countryPadding(this.#screen),
      ...motionOptions(),
    });
  }

  /**
   * 검색 반경과 extraPoints 가 모두 보이게 맞춘다.
   * @param {{ place: Place, radiusKm: number, extraPoints?: {lng, lat}[] }} area
   */
  showSearchArea(area, { animate = true } = {}) {
    this.#refitWhenLarger(() => this.showSearchArea(area));
    const { place, radiusKm, extraPoints = [] } = area;
    const diameter = 2 * radiusKm * METERS_PER_KM;
    const bounds = L.latLng(place).toBounds(diameter);
    extraPoints.forEach((point) => bounds.extend(point));
    this.leaflet.fitBounds(bounds, {
      ...searchAreaPadding(this.#screen),
      maxZoom: SEARCH_AREA_MAX_ZOOM,
      animate: animate && !prefersReducedMotion(),
    });
  }

  /**
   * 공고 상세에 가리지 않는 영역의 가운데로 옮긴다.
   * @param {{ lng: number, lat: number }} point
   * @param {object} options
   * @param {number} [options.zoom]     이 줌으로 바꾼다
   * @param {number} [options.minZoom]  지금 줌이 이보다 낮을 때만 확대한다
   */
  focusOn(point, { zoom, minZoom = 0 }) {
    this.#focus = { point, options: { zoom, minZoom } };
    const targetZoom = zoom ?? Math.max(this.zoom, minZoom);
    const center = this.leaflet
      .project(point, targetZoom)
      .add(centerOffset(this.#screen));
    this.leaflet.setView(
      this.leaflet.unproject(center, targetZoom),
      targetZoom,
      motionOptions(),
    );
  }

  /** 겹친 핀이 나뉘게 확대한다. 최대로 확대해도 나뉘지 않으면 그대로 두고 false 를 돌려준다 */
  zoomToFit(notices) {
    const isSeparable = clusterNotices(notices, MAX_ZOOM).length > 1;
    if (!isSeparable) return false;
    const bounds = L.latLngBounds(notices);
    const fittingZoom = this.leaflet.getBoundsZoom(
      bounds,
      false,
      L.point(PINS_PADDING),
    );
    const zoom = Math.max(this.zoom + MIN_ZOOM_STEP, fittingZoom);
    this.leaflet.flyTo(bounds.getCenter(), Math.min(MAX_ZOOM, zoom), {
      duration: PINS_ZOOM_SECONDS,
      ...motionOptions(),
    });
    return true;
  }

  zoomIn() {
    this.leaflet.zoomIn(ZOOM_BUTTON_STEP, motionOptions());
  }

  zoomOut() {
    this.leaflet.zoomOut(ZOOM_BUTTON_STEP, motionOptions());
  }

  // ── 지명 ───────────────────────────────────────────────────

  /** @param {{ mapX: number, mapY: number }[]} pinAnchors  지명이 가리지 않게 할 핀의 위치 */
  renderPlaceNames(pinAnchors) {
    this.#placeNames.render(pinAnchors);
  }

  // ── 지도 조작 알림 ─────────────────────────────────────────

  /** 한 프레임에 여러 번 움직임이 끝나도 한 번만 알린다 */
  onMoveEnd(listener) {
    let frameRequest = 0;
    this.leaflet.on('moveend', () => {
      cancelAnimationFrame(frameRequest);
      frameRequest = requestAnimationFrame(() => listener());
    });
  }

  /** 확대나 축소가 시작될 때 */
  onZoomStart(listener) {
    this.leaflet.on('zoomstart', () => listener());
  }

  /** 핀이 아닌 곳을 눌렀을 때 */
  onBackgroundTap(listener) {
    this.leaflet.on('click', () => listener());
  }

  /** 터치, 마우스, 휠로 지도를 움직이기 시작했을 때 */
  onUserMove(listener) {
    const container = this.leaflet.getContainer();
    MOVE_START_EVENTS.forEach((type) =>
      container.addEventListener(type, () => listener(), { passive: true }),
    );
  }

  /**
   * 길게 누르거나 오른쪽 버튼으로 눌렀을 때.
   * 손가락을 떼기 전에 지도가 움직이면 다음 길게 누르기가 인식되지 않으므로,
   * 지도를 움직이는 일은 listener 가 받는 afterRelease 에 넘긴다.
   * @param {(point: {lng, lat}, afterRelease: (action: () => void) => void) => void} listener
   */
  onLongPress(listener) {
    this.leaflet.on('contextmenu', ({ latlng: { lng, lat } }) =>
      listener({ lng, lat }, (action) => this.#runAfterRelease(action)),
    );
  }

  /** Leaflet 이 touchend 를 처리한 뒤에 실행한다 */
  #runAfterRelease(action) {
    if (this.#touchCount === 0) {
      action();
      return;
    }
    window.addEventListener('touchend', () => setTimeout(action), {
      once: true,
      capture: true,
    });
  }

  #trackTouches() {
    TOUCH_EVENTS.forEach((type) =>
      window.addEventListener(
        type,
        ({ touches }) => {
          this.#touchCount = touches.length;
        },
        { capture: true, passive: true },
      ),
    );
  }

  // ── 레이어와 화면 크기 ─────────────────────────────────────

  #addLayers(baseMap) {
    const theme = readMapTheme();
    this.#placeNames = new PlaceNameLayer({
      map: this.leaflet,
      labels: baseMap.labels,
      theme,
    });
    const baseLayer = new BaseMapLayer({
      map: this.leaflet,
      baseMap,
      theme,
      onNamesLoaded: (names) => this.#placeNames.addLabels(names),
    });
    onMapThemeChange((newTheme) => {
      baseLayer.setTheme(newTheme);
      this.#placeNames.setTheme(newTheme);
    });
  }

  /** visibleArea.js 가 계산에 쓰는 화면 치수 */
  get #screen() {
    const { x: width, y: height } = this.leaflet.getSize();
    return {
      width,
      height,
      panelTop: this.#panel.offsetTop,
      panelRight: this.#panel.offsetLeft + this.#panel.offsetWidth,
      sheetWidth: this.#sheet.offsetWidth,
      sheetHeight: this.#sheet.offsetHeight,
    };
  }

  get #isTooSmallToFit() {
    return this.leaflet.getSize().y < MIN_FIT_HEIGHT;
  }

  /** 창이 너무 작을 때 맞춘 범위는 창이 커지면 한 번 다시 맞춘다 */
  #refitWhenLarger(fit) {
    this.#pendingFit = this.#isTooSmallToFit ? fit : null;
  }

  #onResize() {
    if (this.#pendingFit && !this.#isTooSmallToFit) this.#pendingFit();
    this.#placeNames.redraw();
    if (this.#focus && !this.#sheet.hidden) {
      this.focusOn(this.#focus.point, this.#focus.options);
    }
  }
}

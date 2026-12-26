/** 지도 화면. 보이는 범위를 맞추고, 사용자가 지도를 조작하면 알린다 */
import { METERS_PER_KM } from '../domain/geo.js';
import { prefersReducedMotion } from '../ui/dom.js';
import { watchPageZoom } from '../ui/pageZoom.js';
import { BaseMapLayer, MAX_ZOOM } from './baseMapLayer.js';
import { DoubleTap } from './doubleTap.js';
import { L } from './leaflet.js';
import { onMapThemeChange, readMapTheme } from './mapTheme.js';
import { clusterNotices } from './noticeClusters.js';
import { PlaceNameLayer } from './placeNameLayer.js';
import {
  centerOffset,
  countryPadding,
  searchAreaPadding,
  uncoveredCenter,
} from './visibleArea.js';

const MAP_OPTIONS = {
  zoomControl: false,
  attributionControl: false,
  minZoom: 5.5,
  maxZoom: MAX_ZOOM,
  zoomSnap: 0.5,
  /** 기본값(4)이면 묶음 핀을 눌러 그보다 많이 확대할 때 움직임 없이 화면이 바로 바뀐다 */
  zoomAnimationThreshold: MAX_ZOOM,
  wheelPxPerZoomLevel: 90,
  /**
   * 더블 탭은 직접 판단한다(#zoomOnDoubleTap). iOS 는 touch-action 을 끈 요소에 dblclick 을 보내지 않고,
   * 탭을 마우스 클릭으로 알려 Leaflet 의 더블 탭 인식도 동작하지 않는다.
   */
  doubleClickZoom: false,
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

/** 버튼을 한 번 누르거나 지도를 더블 탭할 때 바뀌는 줌 */
const ZOOM_STEP = 1;
const limitZoom = (zoom) =>
  Math.min(MAP_OPTIONS.maxZoom, Math.max(MAP_OPTIONS.minZoom, zoom));

/** 겹친 핀을 눌렀을 때 최소한 이만큼은 확대한다 */
const MIN_PINS_ZOOM_STEP = 1.5;
/** 나뉜 핀이 현황판에 가리지 않게 두는 여백 [가로, 세로] */
const PINS_PADDING = [90, 260];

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

  /** 요청했지만 아직 시작하지 않은 확대 { point, zoom }. Leaflet 은 다음 프레임에 시작한다 */
  #pendingZoom = null;

  /** 지도에 닿은 손가락 수 */
  #touchCount = 0;

  /** 손가락을 모두 떼면 할 일 */
  #releaseActions = [];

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
    this.#zoomOnDoubleTap();
    this.#touchWhileZooming();
    this.#pinchBesideMap();
    this.#pinchZoomedPage();
    this.onZoomStart(() => {
      this.#pendingZoom = null;
    });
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
    this.#finishZoomAnimation();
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
    this.#finishZoomAnimation();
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
    this.#finishZoomAnimation();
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
    this.#finishZoomAnimation();
    const bounds = L.latLngBounds(notices);
    const fittingZoom = this.leaflet.getBoundsZoom(
      bounds,
      false,
      L.point(PINS_PADDING),
    );
    const zoom = Math.max(this.zoom + MIN_PINS_ZOOM_STEP, fittingZoom);
    this.leaflet.setView(bounds.getCenter(), zoom, motionOptions());
    return true;
  }

  zoomIn() {
    this.#zoomAround(uncoveredCenter(this.#screen), ZOOM_STEP);
  }

  zoomOut() {
    this.#zoomAround(uncoveredCenter(this.#screen), -ZOOM_STEP);
  }

  /** 화면의 한 점이 제자리에 있도록 zoomChange 만큼 확대하거나 축소한다 */
  #zoomAround(point, zoomChange) {
    this.#finishZoomAnimation();
    const zoom = limitZoom(this.zoom + zoomChange);
    if (zoom === this.zoom) return;
    this.#pendingZoom = { point: L.point(point), zoom };
    this.leaflet.setZoomAround(L.point(point), zoom, motionOptions());
  }

  /**
   * 요청한 확대를 바로 끝낸다. Leaflet 은 확대하는 움직임이 끝날 때까지 지도를 옮기거나 확대하는 요청을
   * 무시하고, 시작하기 전에 또 요청하면 앞의 요청을 버린다. 그래서 지도를 움직이기 전에 부른다.
   */
  #finishZoomAnimation() {
    // eslint-disable-next-line no-underscore-dangle -- 같은 일을 하는 공개 API 가 없다
    this.leaflet._onZoomTransitionEnd();
    if (!this.#pendingZoom) return;
    const { point, zoom } = this.#pendingZoom;
    this.leaflet.setZoomAround(point, zoom, { animate: false });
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

  /** 지도를 끌거나 두 손가락으로 확대하기 시작했을 때. 버튼으로 확대할 때는 알리지 않는다 */
  onDragStart(listener) {
    this.leaflet.on('dragstart', () => listener());
    this.leaflet.on('zoomstart', () => {
      if (this.#touchCount > 1) listener();
    });
  }

  /**
   * 길게 누르거나 오른쪽 버튼으로 눌렀을 때.
   * @param {(point: {lng, lat}) => void} listener
   */
  onLongPress(listener) {
    this.leaflet.on('contextmenu', ({ latlng: { lng, lat } }) =>
      listener({ lng, lat }),
    );
  }

  /**
   * 지도에서 손가락을 모두 뗀 뒤에 실행한다. 손가락이 닿은 핀을 지우면 손을 뗀 것이 Leaflet 에
   * 전달되지 않아 확대나 이동이 멈추고, 지도를 움직이면 다음 길게 누르기가 인식되지 않는다.
   */
  runAfterRelease(action) {
    if (this.#touchCount === 0) action();
    else this.#releaseActions.push(action);
  }

  #runReleaseActions() {
    const actions = this.#releaseActions;
    this.#releaseActions = [];
    actions.forEach((action) => this.runAfterRelease(action));
  }

  #zoomOnDoubleTap() {
    const doubleTap = new DoubleTap();
    this.leaflet.on('click', ({ containerPoint, originalEvent }) => {
      const { x, y } = containerPoint;
      const isDoubleTap = doubleTap.record({
        x,
        y,
        time: originalEvent.timeStamp,
      });
      if (isDoubleTap) this.#zoomAround([x, y], ZOOM_STEP);
    });
  }

  /** 확대되는 도중에 지도를 만져도 바로 끌거나 두 손가락으로 확대할 수 있게 한다 */
  #touchWhileZooming() {
    const container = this.leaflet.getContainer();
    container.addEventListener(
      'pointerdown',
      () => this.#finishZoomAnimation(),
      { capture: true, passive: true },
    );
  }

  /** 사진을 확대한 채 카드를 닫으면 화면 전체가 확대되어 있다. 지도에서도 오므려 되돌릴 수 있게 한다 */
  #pinchZoomedPage() {
    const { touchZoom } = this.leaflet;
    watchPageZoom((isZoomed) => {
      if (isZoomed) touchZoom.disable();
      else touchZoom.enable();
    });
  }

  /**
   * 한 손가락은 지도에, 다른 손가락은 현황판이나 검색창에 닿아도 두 손가락 확대로 처리한다.
   * 그대로 두면 확대되지 않고, 지도에 닿은 손가락이 길게 누르기로 인식되어 실종 위치가 바뀐다.
   */
  #pinchBesideMap() {
    window.addEventListener(
      'touchstart',
      (event) => {
        const { touches } = event;
        const isPinch = touches.length === 2 && this.#countOnMap(touches) > 0;
        if (!isPinch || this.#isOnMap(event)) return;
        this.leaflet
          .getContainer()
          .dispatchEvent(Object.assign(new Event('touchstart'), { touches }));
      },
      { passive: true },
    );
  }

  #trackTouches() {
    const onTouch = ({ touches }) => {
      this.#touchCount = this.#countOnMap(touches);
      // Leaflet 이 touchend 를 처리한 뒤에 실행한다
      if (this.#touchCount === 0) setTimeout(() => this.#runReleaseActions());
    };
    TOUCH_EVENTS.forEach((type) =>
      window.addEventListener(type, onTouch, { capture: true, passive: true }),
    );
  }

  #countOnMap(touches) {
    return [...touches].filter((touch) => this.#isOnMap(touch)).length;
  }

  #isOnMap({ target }) {
    return this.leaflet.getContainer().contains(target);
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

/** 지도 화면. 보이는 범위를 맞추고, 사용자가 지도를 조작하면 알린다 */
import { METERS_PER_KM } from '../domain/geo.js';
import { BaseMapLayer, MAX_ZOOM } from './baseMapLayer.js';
import { DoubleTap } from './doubleTap.js';
import { DragZoom } from './dragZoom.js';
import { L } from './leaflet.js';
import { listenToLongPress } from './longPress.js';
import { MapMotion } from './mapMotion.js';
import { onMapThemeChange, readMapTheme } from './mapTheme.js';
import { MapTouches } from './mapTouches.js';
import { findSplitZoom } from './noticeClusters.js';
import { PlaceNameLayer } from './placeNameLayer.js';
import {
  centerOffset,
  countryPadding,
  isFitOutdated,
  pinsPadding,
  searchAreaPadding,
  zoomAnchor,
} from './visibleArea.js';

const MAP_OPTIONS = {
  zoomControl: false,
  attributionControl: false,
  minZoom: 5.5,
  maxZoom: MAX_ZOOM,
  /** 검색 범위를 남은 자리에 맞춰 크게 보여 준다. 간격이 넓으면 몇 px 만 모자라도 반경 원이 확 작아진다 */
  zoomSnap: 0.25,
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
  /** 길게 누르기는 손을 뗄 때 판단한다(longPress.js) */
  tapHold: false,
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

const PRESS_EVENTS = ['pointerdown', 'wheel'];

/** 지도를 다시 맞춰 달라고 알리는 이벤트 */
const REFIT_NEEDED = 'refitneeded';

export class MapView {
  #panel;

  #sheet;

  #placeNames;

  #motion;

  #touches;

  /** 마지막으로 맞춘 범위나 위치와 그때의 화면 크기, 줌 */
  #fitted = null;

  /** 공고 상세가 열려 있는 동안 가리지 않게 유지할 위치. 그 뒤에 지도를 옮기면 null */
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
    this.#motion = new MapMotion(this.leaflet);
    this.#touches = new MapTouches(container);
    this.#addLayers(baseMap);
    listenToLongPress(container);
    this.#zoomOnDoubleTap();
    this.onUserMove(() => {
      this.#focus = null;
    });
    this.leaflet.on('resize', (event) => this.#onResize(event));
  }

  get zoom() {
    return this.leaflet.getZoom();
  }

  /** 지도의 중심, 줌, 화면 크기. 움직이는 중이면 도착할 곳이다 */
  get view() {
    return { ...this.#motion.view, size: this.leaflet.getSize() };
  }

  /** focusOn 으로 맞춘 그대로인지. 사용자가 그사이 지도를 움직였으면 false */
  get isFocused() {
    return this.#focus !== null;
  }

  /**
   * 지금 지도에 보이는 위치인지 확인한다.
   * @param {number} padRatio  화면보다 사방으로 넓혀 볼 비율
   */
  contains(point, padRatio = 0) {
    return this.leaflet.getBounds().pad(padRatio).contains(point);
  }

  // ── 보이는 범위 ────────────────────────────────────────────

  /** 저장해 둔 view 로 돌아간다. 그사이 휴대폰을 돌렸으면 가리는 자리가 달라 새로 맞춘다 */
  showView(view) {
    if (this.#isOutdated(view)) this.#requestRefit();
    else this.#moveTo(view);
  }

  /** 한국 전체가 보이게 맞춘다 */
  showCountry(motion) {
    const bounds = L.latLngBounds(COUNTRY_BOUNDS);
    const padding = countryPadding(this.#screen);
    this.#fit(bounds, this.#viewFitting(bounds, padding), motion);
  }

  /**
   * 검색 반경과 extraPoints 가 모두 보이게 맞춘다.
   * @param {{ place: Place, radiusKm: number, extraPoints?: {lng, lat}[] }} area
   * @param {{ animate: boolean }} [motion]
   */
  showSearchArea({ place, radiusKm, extraPoints = [] }, motion) {
    const diameter = 2 * radiusKm * METERS_PER_KM;
    const bounds = L.latLng(place).toBounds(diameter);
    extraPoints.forEach((point) => bounds.extend(point));
    const padding = searchAreaPadding(this.#screen);
    const limits = { maxZoom: SEARCH_AREA_MAX_ZOOM };
    this.#fit(place, this.#viewFitting(bounds, padding, limits), motion);
  }

  #fit(target, view, motion) {
    this.#fitted = { target, size: this.leaflet.getSize(), zoom: view.zoom };
    this.#moveTo(view, motion);
  }

  /** 한 핀에 묶인 공고를 확대해서 나눌 수 있는지 */
  canSplit(notices) {
    return this.#findSplitZoom(notices) !== null;
  }

  /** 한 핀에 묶인 공고가 여러 핀으로 나뉘어 모두 보이게 확대한다 */
  zoomToSplit(notices) {
    const bounds = L.latLngBounds(notices);
    const padding = pinsPadding(this.#screen);
    const limits = { minZoom: this.#findSplitZoom(notices) };
    this.#moveTo(this.#viewFitting(bounds, padding, limits));
  }

  #findSplitZoom(notices) {
    return findSplitZoom(notices, { zoom: this.zoom, maxZoom: MAX_ZOOM });
  }

  /**
   * 공고 상세에 가리지 않는 영역의 가운데로 옮긴다.
   * @param {{ lng: number, lat: number }} point
   * @param {object} options
   * @param {number} [options.zoom]     이 줌으로 바꾼다
   * @param {number} [options.minZoom]  지금 줌이 이보다 낮을 때만 확대한다
   */
  focusOn(point, { zoom, minZoom = 0 }) {
    const targetZoom = zoom ?? Math.max(this.view.zoom, minZoom);
    const center = this.leaflet
      .project(point, targetZoom)
      .add(centerOffset(this.#screen));
    this.#moveTo(this.#viewAt(center, targetZoom));
    this.#focus = { point, options: { zoom, minZoom } };
  }

  /**
   * 여백을 뺀 자리에 bounds 가 들어오는 중심과 줌.
   * @param {L.LatLngBounds} bounds
   * @param {object} padding  visibleArea.js 가 계산한 여백
   * @param {{ minZoom?: number, maxZoom?: number }} [limits]
   * @returns {View}
   */
  #viewFitting(bounds, padding, { minZoom = 0, maxZoom = MAX_ZOOM } = {}) {
    const topLeft = L.point(padding.paddingTopLeft);
    const bottomRight = L.point(padding.paddingBottomRight);
    const fittingZoom = this.leaflet.getBoundsZoom(
      bounds,
      false,
      topLeft.add(bottomRight),
    );
    const zoom = Math.max(minZoom, Math.min(maxZoom, fittingZoom));
    const corners = [bounds.getSouthWest(), bounds.getNorthEast()];
    const center = L.bounds(
      corners.map((corner) => this.leaflet.project(corner, zoom)),
    ).getCenter();
    const offset = bottomRight.subtract(topLeft).divideBy(2);
    return this.#viewAt(center.add(offset), zoom);
  }

  /** @param {L.Point} center  zoom 에서의 픽셀 좌표 */
  #viewAt(center, zoom) {
    return { center: this.leaflet.unproject(center, zoom), zoom };
  }

  #moveTo(view, motion) {
    this.#focus = null;
    this.#motion.moveTo(view, motion);
  }

  /** @param {{ lng: number, lat: number }|null} place  실종 위치 */
  zoomIn(place) {
    this.#zoomByButton(place, ZOOM_STEP);
  }

  zoomOut(place) {
    this.#zoomByButton(place, -ZOOM_STEP);
  }

  #zoomByButton(place, zoomChange) {
    const lostPoint = place && this.#pointOf(place);
    this.#motion.zoomAround(zoomAnchor(this.#screen, lostPoint), zoomChange);
  }

  /** 지도가 움직이는 중이면 멈춘 뒤에 놓일 화면 좌표(px) */
  #pointOf(position) {
    const { center, zoom, size } = this.view;
    return this.leaflet
      .project(position, zoom)
      .subtract(this.leaflet.project(center, zoom))
      .add(size.divideBy(2));
  }

  // ── 지명 ───────────────────────────────────────────────────

  /** 인수는 PlaceNameLayer.render 와 같다 */
  renderPlaceNames(pinAnchors, situation) {
    this.#placeNames.render(pinAnchors, situation);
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

  onZoomEnd(listener) {
    this.leaflet.on('zoomend', () => listener());
  }

  /** 창 크기가 바뀌어, 보이던 실종 위치나 전국을 다시 맞춰야 할 때 */
  onRefitNeeded(listener) {
    this.leaflet.on(REFIT_NEEDED, () => listener());
  }

  /** 핀이 아닌 곳을 눌렀을 때 */
  onBackgroundTap(listener) {
    this.leaflet.on('click', () => listener());
  }

  /** 손가락이나 마우스가 지도에 닿았을 때. 지도가 아직 움직이지 않았어도 알린다 */
  onPress(listener) {
    const container = this.leaflet.getContainer();
    PRESS_EVENTS.forEach((type) =>
      container.addEventListener(type, () => listener(), { passive: true }),
    );
  }

  /** 사용자가 지도를 끌거나 확대·축소하기 시작했을 때. 코드로 옮길 때는 알리지 않는다(mapMotion.js) */
  onUserMove(listener) {
    this.leaflet.on('movestart', () => listener());
  }

  /** 지도를 끌거나 두 손가락으로 확대하기 시작했을 때. 버튼으로 확대할 때는 알리지 않는다 */
  onDragStart(listener) {
    this.leaflet.on('dragstart', () => listener());
    this.leaflet.on('zoomstart', () => {
      if (this.#touches.count > 1) listener();
    });
  }

  /**
   * 핀이 아닌 곳을 길게 누르거나 오른쪽 버튼으로 눌렀을 때
   * @param {(point: {lng, lat}) => void} listener
   */
  onLongPress(listener) {
    this.leaflet.on('contextmenu', ({ latlng: { lng, lat } }) =>
      listener({ lng, lat }),
    );
  }

  /** 지도에서 손가락을 모두 뗀 뒤에 실행한다 */
  runAfterRelease(action) {
    this.#touches.runAfterRelease(action);
  }

  /** PC 에서는 Shift 를 누른 채 더블 클릭하면 축소한다 */
  #zoomOnDoubleTap() {
    const doubleTap = new DoubleTap();
    this.leaflet.on('click', ({ containerPoint, originalEvent }) => {
      const { x, y } = containerPoint;
      const { timeStamp: time, shiftKey } = originalEvent;
      if (!doubleTap.record({ x, y, time })) return;
      this.#motion.zoomAround([x, y], shiftKey ? -ZOOM_STEP : ZOOM_STEP);
    });
    const container = this.leaflet.getContainer();
    const isSecondPress = (press) => doubleTap.isSecondPress(press);
    new DragZoom(container, isSecondPress).listen();
  }

  // ── 레이어와 화면 크기 ─────────────────────────────────────

  #addLayers(baseMap) {
    const theme = readMapTheme();
    this.#placeNames = new PlaceNameLayer({
      map: this.leaflet,
      labels: baseMap.labels,
      districts: baseMap.regions.districts,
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

  #onResize({ oldSize }) {
    this.#placeNames.redraw();
    if (this.#focus) {
      this.focusOn(this.#focus.point, this.#focus.options);
      return;
    }
    const isOutdated = this.#isOutdated({ ...this.view, size: oldSize });
    // 크기가 여러 번에 나뉘어 바뀌므로 마지막 크기에 한 번만 맞춘다
    if (this.#sheet.hidden && isOutdated) {
      this.leaflet.once('moveend', this.#requestRefit);
    }
  }

  #requestRefit = () => this.leaflet.fire(REFIT_NEEDED);

  /** 창 크기가 바뀌어 맞춘 자리가 어긋났는지. 사용자가 줌을 바꿨거나 맞춘 범위가 바뀌기 전에도 뒤에도 보이지 않으면 그대로 둔다 */
  #isOutdated({ center, zoom, size: before }) {
    const { target, size: fitted, zoom: fittedZoom } = this.#fitted;
    if (zoom !== fittedZoom) return false;
    const now = this.leaflet.getSize();
    if (!isFitOutdated({ fitted, before, now })) return false;
    const middle = this.leaflet.project(center, zoom);
    const half = L.point(
      Math.max(before.x, now.x) / 2,
      Math.max(before.y, now.y) / 2,
    );
    const corners = [middle.subtract(half), middle.add(half)];
    return L.latLngBounds(
      corners.map((corner) => this.leaflet.unproject(corner, zoom)),
    ).contains(target);
  }
}

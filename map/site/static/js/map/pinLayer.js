/** 지도의 공고 핀. 가까이 겹치는 공고는 한 핀에 모으고, 확대하면 나눈다 */
import { prefersReducedMotion, setChildren } from '../ui/dom.js';
import { L } from './leaflet.js';
import { clusterBySearchArea } from './noticeClusters.js';
import { createBubble, createSelectedMarker, Pin } from './pin.js';
import { describePin } from './pinContent.js';

/** 지도를 조금 옮겨도 빈 곳이 보이지 않게 화면 밖 30%까지 핀을 만든다 */
const RENDER_PADDING = 0.3;
const BUBBLE_PADDING = 0.05;

/** 새 핀은 차례로 나타나되, 핀이 많아도 오래 기다리지 않게 한다 */
const POP_INTERVAL_MS = 22;
const MAX_POP_DELAY_MS = 420;

/** map.css 의 pin-gone, pin-bubble 애니메이션이 끝난 뒤 요소를 지운다 */
const FADE_OUT_MS = 240;
const BUBBLE_MS = 1080;

/** Leaflet 의 핀 레이어(600)보다 위 */
const BUBBLE_PANE_Z_INDEX = 650;

/** 화면에 필요한 핀만 만들고, 이미 있는 핀은 다시 쓴다 */
export class PinLayer {
  #app;

  /** 대표 공고 id 별 Pin */
  #pins = new Map();

  #selectedMarker = null;

  #bubblePane;

  constructor(app) {
    this.#app = app;
    this.#bubblePane = this.#leaflet.createPane('bubbles');
    this.#bubblePane.style.zIndex = BUBBLE_PANE_Z_INDEX;
    this.#bubblePane.style.pointerEvents = 'none';
    // 떠 있는 사진은 확대를 따라 움직이지 않아 위치가 어긋난다
    app.mapView.onZoomStart(() => setChildren(this.#bubblePane));
  }

  /** 핀이 놓인 위치와 여러 공고가 묶인 핀인지. 지명을 겹치지 않게 적을 때 쓴다 */
  get anchors() {
    return [...this.#pins.values()].map(({ cluster }) => {
      const { mapX, mapY } = cluster.representative;
      return { mapX, mapY, isGroup: cluster.notices.length > 1 };
    });
  }

  /**
   * @param {object} [animation]
   * @param {boolean} [animation.pop]   새로 생긴 핀이 튀어나온다
   * @param {boolean} [animation.bump]  공고가 늘어난 핀이 잠깐 커진다
   */
  render({ pop = true, bump = false } = {}) {
    const clusters = this.#visibleClusters();
    const added = clusters.filter((cluster) => !this.#pinOf(cluster));
    const grown = clusters.filter((cluster) => this.#hasGrown(cluster));

    this.#removePinsExcept(clusters);
    added.forEach((cluster) => this.#addPin(cluster));
    this.#updatePins(clusters);

    if (prefersReducedMotion()) return;
    if (pop) this.#popFromCenter(added);
    if (bump) grown.forEach((cluster) => this.#pinOf(cluster).bump());
  }

  /** 상세 화면에 열린 공고를 큰 핀으로 표시한다 */
  select(notice) {
    this.#fadeOutSelection();
    this.#selectedMarker = createSelectedMarker(notice).addTo(this.#leaflet);
  }

  clearSelection() {
    this.#selectedMarker?.remove();
    this.#selectedMarker = null;
  }

  /** 발견 위치에 공고 사진이 잠깐 떠올랐다 사라진다 */
  showBubble(notice, delayMs = 0) {
    const isInView = this.#app.mapView.contains(notice, BUBBLE_PADDING);
    if (prefersReducedMotion() || !isInView) return;
    const bubble = createBubble(notice, delayMs);
    L.DomUtil.setPosition(bubble, this.#leaflet.latLngToLayerPoint(notice));
    this.#bubblePane.append(bubble);
    setTimeout(() => bubble.remove(), BUBBLE_MS + delayMs);
  }

  get #leaflet() {
    return this.#app.mapView.leaflet;
  }

  #visibleClusters() {
    const { finder, mapView, replay } = this.#app;
    const notices = finder
      .listed()
      .filter((notice) => replay.isVisible(notice));
    return clusterBySearchArea(notices, {
      zoom: mapView.zoom,
      isInside: (notice) => finder.isInside(notice),
    }).filter(({ representative }) =>
      mapView.contains(representative, RENDER_PADDING),
    );
  }

  #pinOf({ representative }) {
    return this.#pins.get(representative.id);
  }

  #hasGrown(cluster) {
    const pin = this.#pinOf(cluster);
    if (!pin) return false;
    return cluster.notices.length > pin.cluster.notices.length;
  }

  #removePinsExcept(clusters) {
    const visibleIds = new Set(
      clusters.map(({ representative }) => representative.id),
    );
    this.#pins.forEach((pin, id) => {
      if (visibleIds.has(id)) return;
      pin.remove();
      this.#pins.delete(id);
    });
  }

  #addPin({ representative }) {
    const pin = new Pin(representative, {
      map: this.#leaflet,
      onSelect: () => this.#open(representative),
    });
    this.#pins.set(representative.id, pin);
  }

  #updatePins(clusters) {
    const { finder, sheet, state } = this.#app;
    const context = {
      finder,
      selectedNotice: sheet.currentNotice,
      hasPlace: state.place !== null,
    };
    clusters.forEach((cluster) =>
      this.#pinOf(cluster).show(cluster, describePin(cluster, context)),
    );
  }

  /** 지도 중심에서 가까운 핀부터 차례로 나타난다 */
  #popFromCenter(clusters) {
    const center = this.#leaflet.getCenter();
    const distanceFromCenter = ({ representative }) =>
      center.distanceTo(representative);
    [...clusters]
      .sort((a, b) => distanceFromCenter(a) - distanceFromCenter(b))
      .forEach((cluster, order) => {
        const delayMs = Math.min(order * POP_INTERVAL_MS, MAX_POP_DELAY_MS);
        this.#pinOf(cluster).pop(delayMs);
      });
  }

  #open(representative) {
    this.#app.replay.end();
    // 재생이 끝나면 같은 핀에 공고가 더 모이거나 핀이 없어질 수 있어 다시 찾는다
    const pin = this.#pins.get(representative.id);
    const notices = pin ? pin.cluster.notices : [representative];
    if (notices.length === 1) this.#app.openNotice(representative);
    else this.#app.openCluster(notices);
  }

  #fadeOutSelection() {
    const marker = this.#selectedMarker;
    if (!marker) return;
    marker.getElement().firstChild.classList.add('fading');
    setTimeout(() => marker.remove(), FADE_OUT_MS);
  }
}

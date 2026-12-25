/** 지명 레이어. 한 화면에 수백 개가 나오므로 요소를 만들지 않고 캔버스 한 장에 그린다 */
import { mercatorX, mercatorY } from '../domain/geo.js';
import { DOT_TEXT_OFFSET, placeLabels } from './labelPlacement.js';
import { L } from './leaflet.js';
import { canvasPixelRatio } from './mapTheme.js';

/** 핀이나 다른 이름과 겹칠 때 위아래로 옮겨 볼 거리. 역과 마을은 위치가 정확해야 해서 옮기지 않는다 */
const AREA_SHIFTS = [0, 20, -20, 36];
const NO_SHIFT = [0];

const PROVINCE = { font: '700 16px', maxZoom: 8.7, shifts: AREA_SHIFTS };
const DISTRICT = {
  font: '600 13.5px',
  minZoom: 8,
  maxZoom: 12.3,
  shifts: AREA_SHIFTS,
};
const TOWN = { font: '500 12.5px', minZoom: 11, shifts: AREA_SHIFTS };
const STATION = {
  font: '500 12px',
  minZoom: 12.5,
  shifts: NO_SHIFT,
  hasDot: true,
};
const VILLAGE = {
  font: '500 12px',
  minZoom: 12.9,
  shifts: NO_SHIFT,
  opacity: 0.8,
};

/** 자료에 적힌 종류 번호의 순서. 앞에 있는 종류가 먼저 자리를 차지한다 */
const KINDS = [PROVINCE, DISTRICT, TOWN, STATION, VILLAGE];

/** 드래그하는 동안 가장자리에도 지명이 보이게 화면보다 사방으로 30% 넓게 그린다 */
const CANVAS_PADDING = 0.3;
/** 위치가 캔버스 밖이어도 글자 일부가 보일 수 있는 거리(px) */
const LABEL_REACH = { x: 60, y: 20 };

const HALO_WIDTH = 3.5;
const DOT_RADIUS = 3;

/** 실종 반경(400)보다 위, 핀(600)보다 아래 */
const PANE_Z_INDEX = 420;

/** 자료 한 줄: [이름, 경도, 위도, 종류 번호] */
const toLabel = ([name, lng, lat, kind]) => ({
  name,
  mapX: mercatorX(lng),
  mapY: mercatorY(lat),
  kind,
});

/** 지도 좌표(0~1)를 캔버스 좌표로 바꾼다 */
const locate = ({ mapX, mapY }, { worldSize, origin }) => ({
  x: mapX * worldSize - origin.x,
  y: mapY * worldSize - origin.y,
});

const isShownAt = (zoom, { minZoom = 0, maxZoom = Infinity }) =>
  zoom >= minZoom && zoom < maxZoom;

const isWithinReach = ({ x, y }, { width, height }) =>
  x >= -LABEL_REACH.x &&
  x <= width + LABEL_REACH.x &&
  y >= -LABEL_REACH.y &&
  y <= height + LABEL_REACH.y;

export class PlaceNameLayer {
  #map;

  #canvas;

  #context;

  #theme;

  /** 종류 번호 순서로 정렬해 둔다 */
  #labels;

  #pinAnchors = [];

  #isZooming = false;

  /** 마지막으로 그린 조건. 비어 있으면 다음 redraw 에서 반드시 다시 그린다 */
  #drawnScene = '';

  /** @param {{ map: L.Map, labels: Array[], theme: object }} options */
  constructor({ map, labels, theme }) {
    const pane = map.createPane('names');
    pane.style.zIndex = PANE_Z_INDEX;
    this.#map = map;
    this.#canvas = L.DomUtil.create(
      'canvas',
      'names-canvas leaflet-zoom-hide',
      pane,
    );
    this.#context = this.#canvas.getContext('2d');
    this.#theme = theme;
    this.#labels = labels.map(toLabel);
    // 지도 위치가 정해져 처음 render 할 때까지 숨긴다
    this.#canvas.hidden = true;
    this.#hideWhileZooming();
  }

  /** 새 색으로 다시 그린다 */
  setTheme(theme) {
    this.#theme = theme;
    this.#drawnScene = '';
    this.redraw();
  }

  /** 상세 지도와 함께 받은 역과 마을 이름을 더한다 */
  addLabels(labels) {
    this.#labels = [...this.#labels, ...labels.map(toLabel)].sort(
      (a, b) => a.kind - b.kind,
    );
    this.#drawnScene = '';
    this.redraw();
  }

  /** @param {{ mapX: number, mapY: number }[]} pinAnchors  핀 위치. 핀에 가리지 않게 그린다 */
  render(pinAnchors) {
    this.#pinAnchors = pinAnchors;
    if (this.#isZooming) return;
    this.#canvas.hidden = false;
    this.redraw();
  }

  /** 상태가 바뀔 때마다 불리므로 지도와 핀이 그대로면 다시 그리지 않는다 */
  redraw() {
    if (this.#canvas.hidden) return;
    const view = this.#readView();
    const pins = this.#pinAnchors.map((anchor) => locate(anchor, view));
    const scene = JSON.stringify([view, pins]);
    if (scene === this.#drawnScene) return;
    this.#drawnScene = scene;
    this.#draw(view, pins);
  }

  /** 확대하는 동안에는 자리가 맞지 않는다. 확대가 끝나면 지도가 render 를 다시 부른다 */
  #hideWhileZooming() {
    this.#map.on('zoomstart', () => {
      this.#isZooming = true;
      this.#canvas.hidden = true;
    });
    this.#map.on('zoomend', () => {
      this.#isZooming = false;
    });
  }

  /** 캔버스가 덮을 영역. corner 와 origin 은 왼쪽 위 모서리의 레이어 좌표와 세계 지도 좌표(px)다 */
  #readView() {
    const zoom = this.#map.getZoom();
    const size = this.#map.getSize();
    const padding = size.multiplyBy(CANVAS_PADDING);
    const { x: width, y: height } = size.add(padding.multiplyBy(2)).round();
    const corner = this.#map.containerPointToLayerPoint(padding.multiplyBy(-1));
    const origin = this.#map.getPixelOrigin().add(corner);
    const worldSize = this.#map.options.crs.scale(zoom);
    return { zoom, width, height, corner, origin, worldSize };
  }

  #draw(view, pins) {
    this.#fitCanvas(view);
    const labels = this.#measureLabels(view);
    placeLabels(labels, pins).forEach((label) => this.#drawLabel(label));
  }

  /** 크기를 바꾸면 캔버스의 내용과 그리기 설정이 모두 지워지므로 다시 정한다 */
  #fitCanvas({ width, height, corner }) {
    const pixelRatio = canvasPixelRatio();
    L.DomUtil.setPosition(this.#canvas, corner);
    this.#canvas.width = width * pixelRatio;
    this.#canvas.height = height * pixelRatio;
    this.#canvas.style.width = `${width}px`;
    this.#canvas.style.height = `${height}px`;
    this.#context.scale(pixelRatio, pixelRatio);
    this.#context.textBaseline = 'middle';
    this.#context.lineJoin = 'round';
    this.#context.lineWidth = HALO_WIDTH;
    this.#context.strokeStyle = this.#theme.labelHalo;
    this.#context.fillStyle = this.#theme.label;
  }

  /** 캔버스에 들어오는 이름에 모양, 위치, 글자 폭을 붙인다 */
  #measureLabels(view) {
    const isShown = (label) =>
      isShownAt(view.zoom, KINDS[label.kind]) &&
      isWithinReach(locate(label, view), view);
    return this.#labels.filter(isShown).map((label) => {
      const style = KINDS[label.kind];
      const width = this.#measureWidth(label.name, style.font);
      return { ...style, ...locate(label, view), name: label.name, width };
    });
  }

  #measureWidth(name, font) {
    this.#setFont(font);
    return this.#context.measureText(name).width;
  }

  #setFont(font) {
    this.#context.font = `${font} ${this.#theme.fontFamily}`;
  }

  #drawLabel({ name, x, y, font, hasDot = false, opacity = 1 }) {
    const context = this.#context;
    context.globalAlpha = opacity;
    if (hasDot) this.#drawDot(x, y);
    this.#setFont(font);
    context.textAlign = hasDot ? 'left' : 'center';
    const textX = hasDot ? x + DOT_TEXT_OFFSET : x;
    context.strokeText(name, textX, y);
    context.fillText(name, textX, y);
  }

  #drawDot(x, y) {
    this.#context.beginPath();
    this.#context.arc(x, y, DOT_RADIUS, 0, 2 * Math.PI);
    this.#context.stroke();
    this.#context.fill();
  }
}

/** 바탕 지도의 선 모양. 줌에 맞는 두께와 점선을 계산한다. 길이의 단위는 CSS 픽셀이다 */
import { LAYER } from './tileDecoder.js';

/** 이 줌부터 경계선과 철도를 점선으로, 도로 테두리를 굵게 그린다 */
const CLOSE_UP_ZOOM = 12;

/** 색은 mapTheme.js 의 이름, 두께는 { 줌: 두께 } 로 적는다. 앞에 있는 선이 아래에 깔린다 */
const LINE_STYLES = [
  {
    layer: LAYER.RIVER,
    color: 'sea',
    widths: { 6: 0.5, 9: 1, 12: 2, 15: 5 },
  },
  {
    layer: LAYER.TOWN_BOUNDARY,
    color: 'boundary',
    widths: { 11: 0.6, 15: 1 },
    opacity: 0.5,
    dash: [3, 3],
  },
  {
    layer: LAYER.DISTRICT_BOUNDARY,
    color: 'boundary',
    widths: { 6: 0.4, 8: 0.8, 11: 1.2, 15: 1.6 },
    opacity: 0.6,
    dash: [7, 4],
    dashFromZoom: CLOSE_UP_ZOOM,
  },
  {
    layer: LAYER.PROVINCE_BOUNDARY,
    color: 'boundary',
    widths: { 6: 1, 9: 1.5, 15: 2.2 },
    opacity: 0.95,
  },
  {
    layer: LAYER.RAIL,
    color: 'rail',
    widths: { 9: 0.6, 12: 1.2, 15: 2.2 },
    opacity: 0.8,
    dash: [6, 4],
    dashFromZoom: CLOSE_UP_ZOOM,
  },
];

const ROAD_COLORS = { color: 'road', edgeColor: 'roadEdge' };
const HIGHWAY_COLORS = { color: 'highway', edgeColor: 'highwayEdge' };

/** 큰 도로가 위에 오도록 작은 도로부터 적는다 */
const ROAD_STYLES = [
  {
    layer: LAYER.TERTIARY_ROAD,
    ...ROAD_COLORS,
    widths: { 11: 0.4, 12: 1.1, 13: 2.2, 14: 4, 15: 6.5 },
  },
  {
    layer: LAYER.SECONDARY_ROAD,
    ...ROAD_COLORS,
    widths: { 9: 0.4, 10: 1, 12: 2.2, 13: 3.4, 14: 6, 15: 9 },
  },
  {
    layer: LAYER.PRIMARY_ROAD,
    ...ROAD_COLORS,
    widths: { 8: 0.5, 9: 0.9, 11: 2, 12: 3, 13: 4.4, 14: 7.5, 15: 11 },
  },
  {
    layer: LAYER.TRUNK_ROAD,
    ...HIGHWAY_COLORS,
    widths: {
      6: 0.5,
      7: 0.8,
      9: 1.4,
      11: 2.6,
      12: 3.6,
      13: 5.2,
      14: 8.5,
      15: 12,
    },
  },
  {
    layer: LAYER.MOTORWAY,
    ...HIGHWAY_COLORS,
    widths: { 6: 0.8, 7: 1.1, 9: 1.8, 11: 3, 12: 4.2, 13: 6, 14: 9.5, 15: 13 },
  },
];

/** 이보다 가는 도로는 테두리를 구분할 수 없어 테두리 색 선 하나로 그린다 */
const MIN_EDGED_ROAD_WIDTH = 1;
const hasEdge = ({ width }) => width > MIN_EDGED_ROAD_WIDTH;

/** 도로 양쪽 테두리 두께의 합 */
const edgeWidthAt = (zoom) => (zoom >= CLOSE_UP_ZOOM ? 1.8 : 1);

/** 표에 없는 줌은 앞뒤 값에 비례해서 정한다. 표의 첫 줌보다 낮으면 그리지 않는다(0) */
export const widthAt = (widths, zoom) => {
  if (zoom in widths) return widths[zoom];
  const stops = Object.keys(widths).map(Number);
  const lower = stops.filter((stop) => stop < zoom).pop();
  const upper = stops.find((stop) => stop > zoom);
  if (lower === undefined) return 0;
  if (upper === undefined) return widths[lower];
  const progress = (zoom - lower) / (upper - lower);
  return widths[lower] + (widths[upper] - widths[lower]) * progress;
};

const createLineStrokes = (zoom) =>
  LINE_STYLES.map(
    ({ layer, color, widths, opacity = 1, dash = [], dashFromZoom = 0 }) => ({
      layer,
      color,
      width: widthAt(widths, zoom),
      opacity,
      dash: zoom >= dashFromZoom ? dash : [],
    }),
  );

const SOLID = { opacity: 1, dash: [] };

/** 테두리를 모두 먼저 그려야 교차로에서 도로가 이어져 보인다 */
const createRoadStrokes = (zoom) => {
  const roads = ROAD_STYLES.map((style) => ({
    ...style,
    width: widthAt(style.widths, zoom),
  }));
  const edges = roads.filter(hasEdge).map(({ layer, edgeColor, width }) => ({
    ...SOLID,
    layer,
    color: edgeColor,
    width: width + edgeWidthAt(zoom),
  }));
  const surfaces = roads.map((road) => ({
    ...SOLID,
    layer: road.layer,
    color: hasEdge(road) ? road.color : road.edgeColor,
    width: road.width,
  }));
  return [...edges, ...surfaces];
};

/**
 * @typedef {object} Stroke
 * @property {number} layer    레이어 번호
 * @property {string} color    mapTheme.js 의 색 이름
 * @property {number} width
 * @property {number} opacity
 * @property {number[]} dash   점선 간격. 실선이면 빈 배열
 */

/**
 * 이 줌에서 그릴 선의 목록. 앞에 있는 선이 아래에 깔린다.
 * @returns {Stroke[]}
 */
export const createStrokes = (zoom) =>
  [...createLineStrokes(zoom), ...createRoadStrokes(zoom)].filter(
    ({ width }) => width > 0,
  );

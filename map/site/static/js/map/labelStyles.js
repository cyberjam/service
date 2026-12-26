/** 지명의 종류. 글꼴, 표시할 줌, 겹칠 때 옮겨 볼 자리, 핀 위에 적어도 되는지를 정한다 */

/** 핀이나 다른 이름과 겹칠 때 옮겨 볼 거리. 역과 마을은 위치가 정확해야 해서 옮기지 않는다 */
const AREA_SHIFTS = [0, 20, -20, 36].map((y) => ({ x: 0, y }));
const NO_SHIFT = [{ x: 0, y: 0 }];

/**
 * 시·도와 시·군은 핀 사이의 좁은 자리도 찾도록 조금씩 옮겨 본다.
 * 핀의 사진은 가리키는 위치보다 위에 있으므로, 제자리 다음에는 위쪽부터 찾아야 다른 지역의 핀에 이름이 붙지 않는다.
 */
const CITY_SHIFTS = [
  ...NO_SHIFT,
  ...[0, 10, -10, 20, -20]
    .flatMap((x) => [0, 10, -10, -20, -30].map((y) => ({ x, y })))
    .sort((a, b) => Math.hypot(a.x, a.y + 10) - Math.hypot(b.x, b.y + 10)),
];

/**
 * @typedef {object} LabelStyle
 * @property {string} font
 * @property {number} [minZoom]  이 줌부터 maxZoom 전까지 표시한다
 * @property {number} [maxZoom]
 * @property {{ x: number, y: number }[]} shifts  겹칠 때 옮겨 볼 거리
 * @property {boolean} [hasDot]   위치에 점을 찍고 이름을 오른쪽에 표시하는지
 * @property {number} [opacity]
 * @property {(situation: Situation) => boolean} [canCoverPins]  핀을 피할 자리가 없으면 핀 위에 적는지
 *
 * @typedef {object} Situation
 * @property {boolean} hasPlace     실종 위치를 지정했는지
 * @property {boolean} isSheetOpen  공고 상세가 열려 있는지. 이때는 선택한 핀을 가리지 않는다
 */

/** 실종 위치를 지정한 뒤에 다른 지역까지 보려고 축소했을 때도 어디인지 알 수 있어야 한다 */
const PROVINCE = {
  font: '700 16px',
  maxZoom: 8.7,
  shifts: CITY_SHIFTS,
  canCoverPins: ({ isSheetOpen }) => !isSheetOpen,
};
/**
 * 읍·면·동 이름이 나오는 줌부터는 시·군 이름이 없어도 어디인지 알 수 있다.
 * 실종 위치를 지정한 뒤에는 이름보다 공고 사진이 중요하다
 */
const LARGE_CITY = {
  font: '700 14px',
  minZoom: 8,
  maxZoom: 11,
  shifts: CITY_SHIFTS,
  canCoverPins: ({ hasPlace, isSheetOpen }) => !hasPlace && !isSheetOpen,
};
const CITY = { ...LARGE_CITY, minZoom: 9 };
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

/** @type {Record<string, LabelStyle>} */
export const LABEL_STYLE = {
  PROVINCE,
  LARGE_CITY,
  CITY,
  DISTRICT,
  TOWN,
  STATION,
  VILLAGE,
};

/** 앞에 있는 종류가 먼저 자리를 차지한다 */
const PRIORITY = [PROVINCE, LARGE_CITY, CITY, DISTRICT, TOWN, STATION, VILLAGE];

export const priorityOf = (style) => PRIORITY.indexOf(style);

export const isShownAt = (zoom, { minZoom = 0, maxZoom = Infinity }) =>
  zoom >= minZoom && zoom < maxZoom;

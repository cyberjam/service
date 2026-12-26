/**
 * 검색창, 현황판, 공고 상세에 가리지 않고 지도가 보이는 영역을 계산한다. 단위는 CSS 픽셀이다.
 *
 * @typedef {object} Screen
 * @property {number} width
 * @property {number} height
 * @property {number} panelTop     현황판의 위쪽 끝
 * @property {number} panelRight   현황판의 오른쪽 끝
 * @property {number} sheetWidth   공고 상세의 크기. 닫혀 있으면 0
 * @property {number} sheetHeight
 */

/** CSS 의 화면 구분과 같다. 두 화면에서는 현황판이 왼쪽에, 나머지에서는 아래쪽에 있다 */
const isLandscapePhone = ({ width, height }) => width >= 560 && height <= 520;
export const isWide = ({ width, height }) => width >= 820 && height > 520;

/**
 * 지도를 맞출 때 현황판, 화면 가장자리와 두는 간격.
 * 핀은 가리키는 위치보다 위에 그려지므로, 휴대폰에서 top 은 칩의 아래쪽 끝(118px)보다 크게 둔다.
 * 실종 위치를 지정한 휴대폰에는 칩이 없어 검색창의 아래쪽 끝(64px)보다 크게 둔다.
 */
const COUNTRY_MARGIN = {
  wide: { panel: 24, vertical: 24, right: 40 },
  landscape: { panel: 12, top: 150, maxTopRatio: 0.4, right: 70, bottom: 16 },
  phone: {
    panel: 18,
    side: 14,
    top: 150,
    maxTopRatio: 0.3,
    maxBottomRatio: 0.3,
  },
};
const SEARCH_MARGIN = {
  wide: { panel: 24, vertical: 40, right: 60 },
  landscape: { panel: 12, top: 128, maxTopRatio: 0.34, right: 70, bottom: 6 },
  phone: {
    panel: 4,
    side: 22,
    top: 78,
    maxTopRatio: 0.22,
    maxBottomRatio: 0.56,
  },
};
/** 나뉜 핀이 모두 보이게 핀의 높이와 폭의 절반을 더한다 */
const PINS_MARGIN = {
  wide: { panel: 48, vertical: 80, right: 84 },
  landscape: { panel: 36, top: 184, maxTopRatio: 0.5, right: 94, bottom: 8 },
  phone: {
    panel: 8,
    side: 46,
    top: 184,
    maxTopRatio: 0.34,
    maxBottomRatio: 0.56,
  },
};

const widePadding = ({ panelRight }, margin) => ({
  paddingTopLeft: [panelRight + margin.panel, margin.vertical],
  paddingBottomRight: [margin.right, margin.vertical],
});

/** 낮은 화면에서 여백이 지도를 다 차지하지 않게 높이의 비율로 제한한다 */
const landscapePadding = ({ height, panelRight }, margin) => ({
  paddingTopLeft: [
    panelRight + margin.panel,
    Math.min(margin.top, height * margin.maxTopRatio),
  ],
  paddingBottomRight: [margin.right, margin.bottom],
});

const phonePadding = ({ height, panelTop }, margin) => {
  const bottom = height - panelTop + margin.panel;
  return {
    paddingTopLeft: [
      margin.side,
      Math.min(margin.top, height * margin.maxTopRatio),
    ],
    paddingBottomRight: [
      margin.side,
      Math.min(bottom, height * margin.maxBottomRatio),
    ],
  };
};

const createPadding = (screen, margin) => {
  if (isLandscapePhone(screen)) {
    return landscapePadding(screen, margin.landscape);
  }
  if (isWide(screen)) return widePadding(screen, margin.wide);
  return phonePadding(screen, margin.phone);
};

/** 한국 전체를 맞출 때 Leaflet fitBounds 에 넘기는 여백 */
export const countryPadding = (screen) => createPadding(screen, COUNTRY_MARGIN);

/** 검색 범위를 맞출 때 Leaflet fitBounds 에 넘기는 여백 */
export const searchAreaPadding = (screen) =>
  createPadding(screen, SEARCH_MARGIN);

/** 묶인 핀을 눌러 나눌 때의 여백 */
export const pinsPadding = (screen) => createPadding(screen, PINS_MARGIN);

/** 검색창과 현황판에 가리지 않은 영역의 가운데. 실종 위치를 지정하면 이 자리에 놓인다 */
const uncoveredCenter = (screen) => {
  const {
    paddingTopLeft: [left, top],
    paddingBottomRight: [right, bottom],
  } = searchAreaPadding(screen);
  return {
    x: (left + screen.width - right) / 2,
    y: (top + screen.height - bottom) / 2,
  };
};

/** 실종 위치가 가운데에서 이만큼까지 벗어나도 그 주변을 보고 있는 것이다. 현황판을 접으면 가운데가 내려가 above 가 크다 */
const NEAR_CENTER_PX = { side: 40, above: 140, below: 40 };

/**
 * 버튼으로 확대·축소할 때 제자리에 둘 점. 보통은 보이는 영역의 가운데다.
 * 현황판을 접으면 그 가운데가 실종 위치보다 내려가, 확대할수록 실종 위치가 위로 밀려나 사라진다.
 * 그래서 실종 위치가 가운데 근처에 있으면 그 위치를 기준으로 삼는다.
 * @param {Screen} screen
 * @param {{ x: number, y: number }|null} lostPoint  실종 위치의 화면 좌표. 지정하지 않았으면 null
 */
export const zoomAnchor = (screen, lostPoint) => {
  const center = uncoveredCenter(screen);
  if (!lostPoint) return center;
  const drop = lostPoint.y - center.y;
  const isNear =
    Math.abs(lostPoint.x - center.x) < NEAR_CENTER_PX.side &&
    drop > -NEAR_CENTER_PX.above &&
    drop < NEAR_CENTER_PX.below;
  return isNear ? lostPoint : center;
};

/** 키보드보다는 낮고, 주소창이 접히며 늘어나는 높이보다는 큰 값 */
const KEYBOARD_MIN_HEIGHT = 150;

/**
 * 창 크기가 바뀌어 지도를 맞춘 자리가 어긋났는지. 휴대폰을 돌리면 현황판의 자리가 달라지고,
 * 키보드가 올라온 채 맞춘 지도는 키보드가 내려가면 어긋난다. 그 밖에 높이만 바뀐 것은 무시한다.
 * @param {{ fitted: Size, before: Size, now: Size }} sizes  맞출 때, 바뀌기 전, 지금의 { x, y }
 */
export const isFitOutdated = ({ fitted, before, now }) => {
  const isTurned = before.x !== now.x;
  const isKeyboardClosed =
    fitted.x === now.x && now.y - fitted.y > KEYBOARD_MIN_HEIGHT;
  return isTurned || isKeyboardClosed;
};

/** 휴대폰에서 검색창 아래쪽 끝 */
const SEARCH_BAR_BOTTOM = 64;
/** 핀은 가리키는 위치보다 위에 그려지므로, 가운데로 보이려면 그만큼 내려야 한다 */
const PIN_HALF_HEIGHT = 26;
/** 공고 상세가 화면보다 이만큼 넘게 좁으면 아래가 아니라 오른쪽에 붙은 것이다 */
const FULL_WIDTH_TOLERANCE = 40;
/** 오른쪽에 붙은 공고 상세와 화면 가장자리 사이 여백의 절반 */
const HALF_SHEET_EDGE = 8;
/** 가로로 든 휴대폰에서는 위쪽 검색창을 피해 핀을 가운데보다 아래에 둔다 */
const LANDSCAPE_DROP = 30;

const offsetBesideSheet = (screen) => [
  screen.sheetWidth / 2 + HALF_SHEET_EDGE,
  isLandscapePhone(screen) ? -LANDSCAPE_DROP : 0,
];

const offsetAboveSheet = ({ height, sheetHeight }) => {
  const visibleCenter = (SEARCH_BAR_BOTTOM + height - sheetHeight) / 2;
  return [0, height / 2 - visibleCenter - PIN_HALF_HEIGHT];
};

/**
 * 핀이 공고 상세에 가리지 않는 영역의 가운데에 오도록 지도 중심을 핀에서 옮길 거리.
 * @returns {[number, number]}
 */
export const centerOffset = (screen) => {
  const isBeside = screen.sheetWidth < screen.width - FULL_WIDTH_TOLERANCE;
  return isBeside ? offsetBesideSheet(screen) : offsetAboveSheet(screen);
};

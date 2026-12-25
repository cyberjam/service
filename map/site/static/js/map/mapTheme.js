/** 지도 캔버스의 색, 글꼴, 해상도. 캔버스는 CSS 변수를 직접 쓰지 못해 값을 읽어서 전달한다 */

/** tokens.css 의 변수 이름 */
const CSS_VARIABLES = {
  sea: '--map-sea',
  land: '--map-land',
  wood: '--map-wood',
  road: '--map-road',
  roadEdge: '--map-road-edge',
  highway: '--map-highway',
  highwayEdge: '--map-highway-edge',
  boundary: '--map-boundary',
  rail: '--map-rail',
  label: '--map-label',
  labelHalo: '--map-label-halo',
  fontFamily: '--font-family',
};

/** 메모리와 그리는 시간을 줄이려고 더 높은 해상도의 화면에서도 2배까지만 쓴다 */
const MAX_PIXEL_RATIO = 2;

/** 지금 화면 설정에 맞는 색과 글꼴을 읽는다 */
export const readMapTheme = () => {
  const style = getComputedStyle(document.documentElement);
  const entries = Object.entries(CSS_VARIABLES).map(([name, variable]) => [
    name,
    style.getPropertyValue(variable).trim(),
  ]);
  return Object.fromEntries(entries);
};

/** 기기의 다크 모드 설정이 바뀌면 새 값을 전달한다 */
export const onMapThemeChange = (listener) => {
  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', () => listener(readMapTheme()));
};

/** CSS 픽셀 하나에 대응하는 캔버스 픽셀 수 */
export const canvasPixelRatio = () =>
  Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio);

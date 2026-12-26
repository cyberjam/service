/** 두 손가락으로 벌려 화면 전체를 확대한 상태. 카드의 사진은 이 기능으로 확대한다 */

/** 확대를 되돌려도 배율이 정확히 1 이 되지 않을 수 있어 여유를 둔다 */
const MIN_ZOOMED_SCALE = 1.01;

export const isPageZoomed = () =>
  window.visualViewport.scale > MIN_ZOOMED_SCALE;

/** @param {(isZoomed: boolean) => void} onChange  확대 배율이 바뀔 때마다 호출한다 */
export const watchPageZoom = (onChange) =>
  window.visualViewport.addEventListener('resize', () =>
    onChange(isPageZoomed()),
  );

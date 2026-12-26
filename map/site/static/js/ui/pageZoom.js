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

/**
 * 지도는 손가락 동작을 모두 직접 처리하므로, 확대한 채 카드를 닫으면 화면을 원래 크기로 되돌릴 수 없다.
 * 확대한 동안에는 카드 밖의 터치를 지도에 전달하지 않고, 브라우저가 화면을 옮기고 축소하게 한다.
 * @param {HTMLElement} sheet
 */
export const keepZoomedTouchFromMap = (sheet) => {
  const onTouchStart = (event) => {
    if (isPageZoomed() && !sheet.contains(event.target)) {
      event.stopPropagation();
    }
  };
  window.addEventListener('touchstart', onTouchStart, {
    capture: true,
    passive: true,
  });
};

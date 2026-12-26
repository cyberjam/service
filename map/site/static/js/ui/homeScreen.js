/** 홈 화면에 추가해 주소창 없이 여는 방식 */

/** navigator.standalone 은 iOS 에만 있고, 홈 화면에서 열었을 때만 true 다 */
export const isIos = () => 'standalone' in navigator;

export const isHomeScreenApp = () =>
  navigator.standalone === true ||
  window.matchMedia('(display-mode: standalone)').matches;

/**
 * iOS 는 홈 화면 앱의 저장 공간을 브라우저와 따로 두어 실종 조건이 이어지지 않는다.
 * 매니페스트가 없으면 start_url 대신 지금 주소로 추가하므로, 주소에 담긴 실종 조건이 함께 넘어간다.
 */
export const addToHomeScreenWithAddress = () => {
  if (isIos()) document.querySelector('link[rel="manifest"]')?.remove();
};

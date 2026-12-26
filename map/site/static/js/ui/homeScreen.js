/** 홈 화면에 추가해 주소창 없이 여는 방식과, 추가할 수 없는 앱 안의 브라우저 */

/** 안드로이드는 앱 안의 브라우저를 모두 wv 로 표시하고, iOS 에는 앱 이름만 있다 */
const IN_APP_BROWSER = /; wv\)|KAKAOTALK|NAVER\(inapp|Instagram|FBA[NV]/;

/** 앱 안의 브라우저에는 북마크와 '홈 화면에 추가'가 없어 대신 안내한다 */
export const KEEP_LINK_ADVICE =
  '공유 버튼으로 이 링크를 카카오톡 ‘나와의 채팅’에 보내 두면 같은 조건으로 다시 열 수 있어요.';

/** 카카오톡 같은 앱에서 링크를 눌러 그 앱 안에서 열었는지 */
export const isInAppBrowser = (userAgent = navigator.userAgent) =>
  IN_APP_BROWSER.test(userAgent);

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

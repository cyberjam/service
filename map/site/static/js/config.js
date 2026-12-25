/** 화면 전체에서 함께 쓰는 설정값 */

export const RADIUS_STEPS_KM = [3, 5, 10, 30];
export const LARGEST_RADIUS_KM = Math.max(...RADIUS_STEPS_KM);
export const DEFAULT_RADIUS_KM = 10;

/** 공고를 갱신하는 시간대와 주기(한국 시간). 함께 고칠 곳은 README 의 '갱신 주기'에 있다 */
export const REFRESH_SCHEDULE = {
  firstHour: 7,
  lastHour: 21,
  intervalHours: 2,
};

const OFFICIAL_SITE = 'https://www.animal.go.kr/front/';

/** 국가동물보호정보시스템 주소 */
export const OFFICIAL_LINKS = {
  home: `${OFFICIAL_SITE}index.do`,
  lossBoard: `${OFFICIAL_SITE}awtis/loss/lossList.do?menuNo=1000100000`,
  lossReport: `${OFFICIAL_SITE}awtis/mypage/registAnimalList.do?menuNo=2000000019`,
  notice: (noticeId) =>
    `${OFFICIAL_SITE}awtis/protection/protectionDtl.do?desertionNo=${noticeId}`,
};

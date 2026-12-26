/** 체크리스트의 할 일: 제목, 설명, 외부 링크. 보호소 연락처 항목은 guideContactText.js 에 있다 */
import { OFFICIAL_LINKS } from '../../config.js';
import { SPECIES } from '../../domain/notice.js';
import { REFRESH_SCHEDULE_TEXT } from '../../domain/refreshSchedule.js';
import { KEEP_LINK_ADVICE } from '../homeScreen.js';
import { hasOfficialSiteLink, officialSiteLink } from './guideActions.js';
import { joinText } from './guideText.js';

/** 등록 동물의 분실신고 기한 */
const LOSS_REPORT_DAYS = 10;

const FIELD_SEARCH = {
  title: '실종 지점 주변 수색',
  text: '인근 주민, 상점, 동물병원에도 문의하세요.',
};
const CAT_FIELD_SEARCH = {
  title: '건물 내부와 주변 수색',
  text: joinText(
    '계단, 지하주차장, 차량 하부, 화단, 보일러실을 확인하세요.',
    '고양이는 실종 지점 근처에 숨어 있는 경우가 많아요.',
  ),
};

/** 동물 종류에 맞는 수색 장소 */
export const describeFieldSearch = ({ species }) =>
  species === SPECIES.CAT ? CAT_FIELD_SEARCH : FIELD_SEARCH;

/** 분실신고. 기한이 지났어도 신고하도록 안내한다 */
export const describeLossReport = ({ daysSinceLost }) => ({
  title: '분실신고 접수',
  text: joinText(
    `동물등록이 된 경우 ${LOSS_REPORT_DAYS}일 이내 분실신고가 의무예요.`,
    daysSinceLost >= LOSS_REPORT_DAYS &&
      `${LOSS_REPORT_DAYS}일이 지났어도 지금 신고하세요.`,
    '분실 게시판은 별도이니 로그인 후 사진과 연락처를 함께 등록하세요.',
  ),
  links: [
    {
      label: '분실신고 (등록 동물)',
      href: OFFICIAL_LINKS.lossReport,
      note: '로그인하면 ‘등록변경 신고하기’가 열려요.',
    },
    {
      label: '분실 게시판',
      href: OFFICIAL_LINKS.lossBoard,
      note: '공식 메뉴 이름은 ‘반려동물 분실 신고’예요.',
    },
  ],
});

/** 보호소 밖에서 보호 중인 경우를 찾는 방법 */
export const COMMUNITY_POST = {
  title: '지역 커뮤니티 공유',
  text: joinText(
    '포인핸드·당근에 실종 글을 등록하고 목격 제보도 확인하세요.',
    '선입금을 요구하는 연락은 사기일 수 있어요.',
  ),
};

/** 다시 여는 방법. 홈 화면에서 열었으면 이미 알고 있어 안내하지 않는다 */
const describeReopening = ({ isHomeScreenApp, isInAppBrowser }) => {
  if (isHomeScreenApp) return '';
  return isInAppBrowser
    ? KEEP_LINK_ADVICE
    : '이 페이지를 북마크하거나 홈 화면에 추가하면 다음 방문 때 신규 공고부터 보여 드려요.';
};

/** 다시 방문하도록 갱신 주기와 저장 방법을 안내한다 */
export const describeRecheck = (situation) => ({
  title: '신규 공고 재확인',
  text: joinText(
    `공고는 ${REFRESH_SCHEDULE_TEXT} 갱신돼요.`,
    '주말·연휴에는 공고 등록이 지연돼요.',
    describeReopening(situation),
  ),
  // 위쪽 버튼에 같은 링크가 있으면 반복하지 않는다
  links: hasOfficialSiteLink(situation)
    ? []
    : [officialSiteLink('공식 사이트 열기')],
});

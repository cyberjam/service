/** 지도 정보에 나열할 내용. 문단은 문자열과 링크({ label, href })를 섞은 배열이다 */
import { formatMonthDay } from '../../domain/dates.js';
import { formatNumber } from '../../domain/korean.js';
import { URGENT_DAYS } from '../../domain/protectedNotice.js';
import { REFRESH_SCHEDULE_TEXT } from '../../domain/refreshSchedule.js';
import { KEEP_LINK_ADVICE } from '../homeScreen.js';

const OPEN_STREET_MAP = {
  label: 'OpenStreetMap',
  href: 'https://www.openstreetmap.org/copyright',
};

const OPEN_MAP_TILES = {
  label: 'OpenMapTiles',
  href: 'https://openmaptiles.org/',
};

const paragraph = (...sentences) => [sentences.filter(Boolean).join(' ')];

const countText = (notices, isCounted) =>
  formatNumber(notices.filter(isCounted).length);

const SERVICE = {
  title: '제공 정보',
  paragraphs: [
    paragraph(
      '전국 보호소가 국가동물보호정보시스템에 등록한 공고를 보호소 위치가 아닌 발견 위치에 표시해요.',
      '동물은 현재 보호소에 있으니, 방문 전에 보호소에 먼저 전화하세요.',
    ),
    paragraph('정부·지자체·보호소와 무관한 비공식 서비스예요.'),
  ],
};

/** 홈 화면에서 열면 주소창이 없어 지도가 넓어진다 */
const describeHomeScreen = ({ isIos }) => ({
  title: '홈 화면에 추가',
  paragraphs: [
    paragraph(
      '홈 화면에 추가하면 주소창 없이 앱처럼 넓은 화면으로 볼 수 있어요.',
      isIos
        ? '브라우저의 공유 버튼을 누르고 ‘홈 화면에 추가’를 선택하세요.'
        : '브라우저 메뉴에서 ‘홈 화면에 추가’ 또는 ‘앱 설치’를 선택하세요.',
    ),
    isIos &&
      paragraph(
        '추가할 때의 실종 조건과 우리 아이 후보만 이어지고, 이후에는 홈 화면 앱에 따로 저장돼요.',
      ),
  ].filter(Boolean),
});

const KEEP_LINK = {
  title: '다시 열기',
  paragraphs: [
    paragraph(
      KEEP_LINK_ADVICE,
      'Safari나 Chrome에서 열면 홈 화면에 추가할 수도 있어요.',
    ),
  ],
};

/** 다시 여는 방법. 이미 홈 화면에서 열었으면 안내하지 않는다 */
const describeReopening = (device) => {
  if (device.isHomeScreenApp) return [];
  return [device.isInAppBrowser ? KEEP_LINK : describeHomeScreen(device)];
};

const describeFreshness = ({ collectedText, isStale }) =>
  paragraph(
    `${REFRESH_SCHEDULE_TEXT} 갱신해요.`,
    `현재 데이터는 ${collectedText} 기준이에요.`,
    isStale && '지금은 갱신이 지연되고 있어요.',
    '공고별 현재 상태는 카드의 ‘현재 상태 확인’에서 조회할 수 있어요.',
  );

/** 표시하지 않은 공고 수를 이유별로 적는다. 표시한 수까지 더하면 보호 중인 동물 수가 된다 */
const describeExclusions = ({ protectedCount, excludedCount, shownCount }) => {
  const unlocatedCount = protectedCount - excludedCount - shownCount;
  const excluded = formatNumber(excludedCount);
  const unlocated = formatNumber(unlocatedCount);
  const reasons = [
    `소유자가 확인됐거나 소유자가 직접 인계한 공고 등 ${excluded}건`,
    unlocatedCount > 0 && `발견 위치를 알 수 없는 공고 ${unlocated}건`,
  ];
  return reasons.filter(Boolean).join(', ');
};

const describeSelection = (meta) => {
  const firstDay = formatMonthDay(meta.firstDay);
  const totalCount = formatNumber(meta.totalCount);
  const protectedCount = formatNumber(meta.protectedCount);
  const shownCount = formatNumber(meta.shownCount);
  const exclusions = describeExclusions(meta);
  return paragraph(
    `${firstDay} 이후 발견된 공고 ${totalCount}건 중 수집 시점에 보호 중인 동물은 ${protectedCount}마리예요.`,
    `여기서 ${exclusions}을 제외하고 ${shownCount}마리를 표시해요.`,
    `${firstDay} 이전에 발견된 동물은 포함되지 않아요.`,
  );
};

const describeData = (meta, coverage) => ({
  title: '데이터 기준',
  paragraphs: [describeFreshness(coverage), describeSelection(meta)],
});

const describeAccuracy = (notices) => {
  const isAddressLevel = ({ hasExactLocation }) => hasExactLocation;
  const isRegionLevel = ({ hasVagueLocation }) => hasVagueLocation;
  const isTownLevel = (notice) =>
    !isAddressLevel(notice) && !isRegionLevel(notice);
  const addressCount = countText(notices, isAddressLevel);
  const townCount = countText(notices, isTownLevel);
  const regionCount = countText(notices, isRegionLevel);
  return {
    title: '위치 정확도',
    paragraphs: [
      paragraph(
        '발견 장소 텍스트를 좌표로 변환(지오코딩)했어요.',
        `주소 수준 ${addressCount}마리, 동네 수준 ${townCount}마리, 읍·면 또는 시·군 중심 ${regionCount}마리(점선 테두리)예요.`,
      ),
    ],
  };
};

const describeDeadline = ({ notices, meta }) => {
  const isEnded = ({ noticeEnd }) => noticeEnd < meta.lastDay;
  const endedCount = countText(notices, isEnded);
  return {
    title: '공고 종료 후 절차',
    paragraphs: [
      paragraph(
        '공고일부터 10일이 지나도 소유자를 알 수 없으면 지자체가 소유권을 취득할 수 있어요(동물보호법 제43조).',
        '공고 기간이 남아 있어도 즉시 문의하세요.',
      ),
      paragraph(
        `공고 종료 후에도 보호 중인 동물이 ${endedCount}마리 있어요.`,
        `빨간 핀에는 ${URGENT_DAYS}일 이내에 공고가 종료되는 동물이 있어요.`,
        '회색 핀은 공고가 종료됐지만 아직 보호 중인 동물이에요.',
      ),
    ],
  };
};

/** 사진이 없는 공고에는 원본이 없는 것과 다음 수집으로 미룬 것이 섞여 있다 */
const describePhotos = (notices) => {
  const coveredCount = countText(notices, (notice) => notice.hasGraphicPhoto);
  const missingCount = countText(notices, (notice) => !notice.hasPhoto);
  return {
    title: '사진',
    paragraphs: [
      paragraph(
        `부상·질병이 심하게 노출된 ${coveredCount}마리의 사진은 가림 처리했어요.`,
        `${missingCount}마리는 공공데이터에서 사진을 받지 못했어요. 공식 사이트에는 있을 수 있어요.`,
      ),
    ],
  };
};

/** 방문 통계(GoatCounter)를 설정하지 않은 배포에서는 집계 안내를 뺀다 */
const describePrivacy = ({ goatcounterCode }) => ({
  title: '개인정보',
  paragraphs: [
    paragraph(
      '실종 위치와 공고별 응답은 이 기기에만 저장해요.',
      '공유 링크에는 실종 위치·날짜·종류·반경과 우리 아이 후보가 포함돼요.',
    ),
    paragraph(
      goatcounterCode &&
        '방문, 유입 경로, 기능 사용 횟수를 외부 통계 서비스 GoatCounter에서 익명으로 집계해요.',
      '호스팅 업체 GitHub은 보안 목적으로 접속 IP를 기록해요.',
    ),
  ],
});

const describeContact = ({ contactUrl }) => ({
  title: '의견·삭제 요청',
  paragraphs: [
    [
      '오류 제보, 개선 의견, 공고나 사진의 삭제 요청은 ',
      { label: '문의 페이지(GitHub 로그인 필요)', href: contactUrl },
      '에 남겨 주세요. 문의 내용은 공개될 수 있으니 이름이나 전화번호는 적지 마세요.',
    ],
  ],
});

const SOURCES = {
  title: '데이터 출처',
  paragraphs: [
    [
      '공고·보호소: 공공데이터포털 국가동물보호정보시스템. 지도: OpenFreeMap © ',
      OPEN_MAP_TILES,
      ', Data from ',
      OPEN_STREET_MAP,
      ', Overture Maps Foundation. 행정구역: 통계청, admdongkor.',
    ],
  ],
};

/**
 * 화면에 나열할 순서대로 구역을 만든다.
 * @param {{ catalog, coverage, buildInfo }} app
 * @param {{ isIos: boolean, isHomeScreenApp: boolean, isInAppBrowser: boolean }} device
 * @returns {{ title: string, paragraphs: (string|{ label, href })[][] }[]}
 */
export const createAboutSections = (
  { catalog, coverage, buildInfo },
  device,
) => [
  SERVICE,
  ...describeReopening(device),
  describeData(catalog.meta, coverage),
  describeAccuracy(catalog.notices),
  describeDeadline(catalog),
  describePhotos(catalog.notices),
  describePrivacy(buildInfo),
  describeContact(buildInfo),
  SOURCES,
];

/** 현황판 문구. 알릴 내용을 고르고 문장으로 만든다 */
import { hasAppearance } from '../../domain/appearance.js';
import { formatMonthDay } from '../../domain/dates.js';
import { PLACE_TYPE } from '../../domain/place.js';
import { DEADLINE_LEVEL } from '../../domain/protectedNotice.js';

const SEPARATOR = ' · ';
/** 폭 360px 휴대폰에서 두 줄에 들어가는 글자 수 */
const MAX_STATUS_LENGTH = 48;

const isUrgent = (notice) => notice.deadline().level === DEADLINE_LEVEL.URGENT;

/**
 * 실종 위치 주변의 현황. 상태줄과 버튼 문구의 근거로 쓴다.
 * newCount, urgentCount, vagueCount 는 모두 unansweredCount 의 일부다.
 */
export const summarizeNearby = ({ state, finder, coverage, catalog }) => {
  const unanswered = finder.unanswered();
  return {
    place: state.place,
    radiusKm: state.radiusKm,
    expandedFromKm: state.expandedFromKm,
    lostDay: state.lostDay,
    firstDay: catalog.meta.firstDay,
    coverage,
    unansweredCount: unanswered.length,
    newCount: finder.newOnes().length,
    urgentCount: unanswered.filter(isUrgent).length,
    vagueCount: finder.countVague(unanswered),
    answeredCount: finder.answeredNearby().length,
    isSimilarFirst: hasAppearance(state.appearance),
  };
};

/** 중요한 내용부터 담고, 두 줄을 넘기는 내용은 뺀다 */
const joinByPriority = (messages) =>
  messages.filter(Boolean).reduce((status, message) => {
    const extended = status ? status + SEPARATOR + message : message;
    return extended.length <= MAX_STATUS_LENGTH ? extended : status;
  }, '');

/** 확인할 공고가 없는 이유 */
const describeEmptyResult = ({ answeredCount, lostDay, firstDay }) => {
  if (answeredCount > 0) return `${answeredCount}마리 확인 완료`;
  if (lostDay) return '보호 중인 동물 없음';
  return `${formatMonthDay(firstDay)} 이후 발견분 중 결과 없음`;
};

/** 갱신이 지연됐을 때는 언제 데이터인지 날짜까지 적는다 */
const describeCollectedAt = ({ isStale, collectedText, collectedTime }) =>
  `${isStale ? collectedText : collectedTime} 기준`;

/** '서울 서초구 양재1동' → '서울 서초구'. 지도에서 지정한 위치는 이름뿐이라 '' */
const parentRegionOf = ({ name, type }) =>
  type === PLACE_TYPE.POINT ? '' : name.split(' ').slice(0, -1).join(' ');

const describeLostAfterCollection = ({ isStale, collectedText }) =>
  joinByPriority([
    isStale && '갱신 지연',
    `${collectedText} 기준`,
    '이후 공고는 다음 갱신 때 반영돼요',
  ]);

/** 실종 위치를 지정한 뒤의 상태줄 */
export const nearbyStatus = (nearby) => {
  const { coverage, newCount, urgentCount, vagueCount } = nearby;
  if (coverage.isLostAfterCollection) {
    return describeLostAfterCollection(coverage);
  }
  const hasUnanswered = nearby.unansweredCount > 0;
  const isExpanded = hasUnanswered && nearby.expandedFromKm > 0;
  return joinByPriority([
    newCount > 0 && `신규 ${newCount}마리`,
    !hasUnanswered && describeEmptyResult(nearby),
    coverage.isStale && '갱신 지연',
    coverage.missingPeriod && `${coverage.missingPeriod} 발견분 데이터 없음`,
    urgentCount > 0 && `공고 종료 임박 ${urgentCount}마리`,
    isExpanded && `${nearby.expandedFromKm}km 내 결과가 없어 반경 확대`,
    describeCollectedAt(coverage),
    vagueCount > 0 && `위치 불명확 ${vagueCount}마리 포함`,
    parentRegionOf(nearby.place),
  ]);
};

/** 아직 고르지 않은 실종 조건을 묻는다. 모두 골랐으면 '' */
export const missingConditionText = ({ species, lostDay }) => {
  if (species === null && !lostDay) return '동물 종류와 실종일을 선택하세요';
  if (species === null) return '동물 종류를 선택하세요';
  return lostDay ? '' : '실종일을 선택하세요';
};

/** 다음에 할 일을 알리는 버튼 이름. 신규 공고가 있으면 카드도 신규부터 보여 준다 */
export const reviewButtonLabel = (nearby) => {
  if (nearby.unansweredCount === 0) return '연락처·대응 방법';
  if (nearby.newCount > 0) return `신규 ${nearby.newCount}마리 확인`;
  return nearby.isSimilarFirst ? '비슷한 순 보기' : '공고 확인하기';
};

/** 실종 위치를 지정하기 전의 안내문 */
export const leadText = ({ isStale, collectedText }) =>
  isStale
    ? `갱신이 지연되고 있어요. ${collectedText} 기준 데이터예요`
    : '실종 위치를 지정하면 인근 공고와 관할 보호소 연락처를 볼 수 있어요';

/** 현황판 문구. 알릴 내용을 고르고 문장으로 만든다 */
import { hasAppearance } from '../../domain/appearance.js';
import { formatMonthDay } from '../../domain/dates.js';
import { findSearchStart } from '../../domain/foundDay.js';
import { DEADLINE_LEVEL } from '../../domain/protectedNotice.js';
import { FIRST_REFRESH_TEXT } from '../../domain/refreshSchedule.js';

const SEPARATOR = ' · ';
/** 폭 360px 휴대폰에서 두 줄에 들어가는 글자 수 */
const MAX_STATUS_LENGTH = 44;

const isUrgent = (notice) => notice.deadline().level === DEADLINE_LEVEL.URGENT;

/** 실종 직후라 실종된 뒤에 발견한 공고가 아직 없는지 */
const isBeforeFirstNotice = ({ coverage, finder }, unanswered) =>
  coverage.isJustLost &&
  finder.answeredNearby().length === 0 &&
  unanswered.every((notice) => finder.isFoundBeforeLoss(notice));

/**
 * 실종 위치 주변의 현황. 상태줄과 버튼 문구의 근거로 쓴다.
 * newCount 와 urgentCount 는 unansweredCount 의 일부다.
 */
export const summarizeNearby = (app) => {
  const { state, finder, coverage, catalog, hasNoNews } = app;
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
    resumeIndex: finder.resumeIndex(),
    urgentCount: unanswered.filter(isUrgent).length,
    answeredCount: finder.answeredNearby().length,
    isSimilarFirst: hasAppearance(state.appearance),
    isTooEarly: isBeforeFirstNotice(app, unanswered),
    hasNoNews,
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
  const searchStart = findSearchStart(lostDay, firstDay);
  return `${formatMonthDay(searchStart)} 이후 발견되어 보호 중인 동물 없음`;
};

/** 갱신이 지연됐을 때는 언제 데이터인지 날짜까지 적는다 */
const describeCollectedAt = ({ isStale, collectedText, collectedTime }) =>
  `${isStale ? collectedText : collectedTime} 기준`;

const describeLostAfterCollection = ({ isStale, collectedText }) =>
  isStale
    ? `갱신 지연 · ${collectedText} 기준 · 이후 공고는 다음 갱신 때 반영돼요`
    : `당일 공고는 ${FIRST_REFRESH_TEXT}부터 반영돼요`;

/** 확인할 공고가 있는지, 새로 올라왔는지처럼 가장 먼저 알릴 내용 */
const describeResult = (nearby) => {
  if (nearby.newCount > 0) return `신규 ${nearby.newCount}마리`;
  if (nearby.isTooEarly) return '실종 직후라 아직 공고가 없을 수 있어요';
  if (nearby.unansweredCount === 0) return describeEmptyResult(nearby);
  return nearby.hasNoNews && '지난 방문 이후 신규 없음';
};

/** 실종 위치를 지정한 뒤의 상태줄 */
export const nearbyStatus = (nearby) => {
  const { coverage, unansweredCount, urgentCount, expandedFromKm } = nearby;
  if (coverage.isLostAfterCollection) {
    return describeLostAfterCollection(coverage);
  }
  const isExpanded = unansweredCount > 0 && expandedFromKm > 0;
  return joinByPriority([
    describeResult(nearby),
    coverage.isStale && '갱신 지연',
    coverage.missingPeriod && `${coverage.missingPeriod} 공고는 미포함`,
    urgentCount > 0 && `공고 종료 임박 ${urgentCount}마리`,
    isExpanded && `${expandedFromKm}km 내 결과가 없어 반경 확대`,
    describeCollectedAt(coverage),
  ]);
};

/** 아직 고르지 않은 실종 조건을 묻는다. 모두 골랐으면 '' */
export const missingConditionText = ({ species, lostDay }) => {
  if (species === null && !lostDay) return '동물 종류와 실종일을 선택하세요';
  if (species === null) return '동물 종류를 선택하세요';
  return lostDay ? '' : '실종일을 선택하세요';
};

/**
 * 처음부터 볼 때가 아니면 어디부터 보여 주는지 알린다. 신규 공고, 보던 공고 순이고 해당하지 않으면 ''.
 * \u00a0 은 버튼이 좁아도 순번 앞에서만 줄이 바뀌게 하는 공백이다.
 */
const startLabel = ({ newCount, resumeIndex, unansweredCount }) => {
  if (newCount > 0) return `신규 ${newCount}마리 확인`;
  if (resumeIndex === 0) return '';
  const position = `${resumeIndex + 1}\u00a0/\u00a0${unansweredCount}`;
  return `이어서\u00a0확인 (${position})`;
};

/**
 * 현황판의 버튼. primary 는 먼저 할 일이고, 다른 할 일이 없으면 secondary 는 null 이다.
 * opensGuide 가 true 면 대응 방법을, false 면 공고 카드를 연다.
 */
export const nextActions = (nearby) => {
  const { unansweredCount, isTooEarly, isSimilarFirst } = nearby;
  const guide = { label: '연락처·대응 방법', opensGuide: true };
  if (unansweredCount === 0) return { primary: guide, secondary: null };
  if (isTooEarly) {
    const label = startLabel(nearby) || `공고 ${unansweredCount}건 확인`;
    return { primary: guide, secondary: { label, opensGuide: false } };
  }
  const defaultLabel = isSimilarFirst ? '비슷한 순 보기' : '공고 확인하기';
  return {
    primary: { label: startLabel(nearby) || defaultLabel, opensGuide: false },
    secondary: {
      ...guide,
      label: '관할 보호소 연락처·대응 방법',
      dockLabel: '보호소 연락처',
    },
  };
};

/** 지도에서 빠진 공고가 있을 때의 안내. 없으면 '' */
const describeVanished = ({ totalCount, vanishedCount }) => {
  if (vanishedCount === 0) return '';
  return vanishedCount === totalCount
    ? '상태 확인 필요'
    : `${vanishedCount}마리 상태 확인 필요`;
};

/**
 * 우리 아이 후보 버튼의 문구. vanishedCount 는 totalCount 의 일부다.
 * prefix 는 좁은 하단 바 위에서 숨긴다(dock.css).
 */
export const candidateLabel = (counts) => ({
  prefix: '우리 아이 ',
  text: `후보 ${counts.totalCount}마리`,
  note: describeVanished(counts),
});

/** 보류 버튼의 문구 */
export const heldLabel = (counts) => ({
  text: `보류한 ${counts.totalCount}마리 다시 보기`,
  note: describeVanished(counts),
});

/** 우리 아이 후보 버튼 옆에 두는 보류 버튼의 문구. 폭 360px 휴대폰에서도 한 줄에 들어가게 짧게 쓴다 */
export const shortHeldLabel = ({ totalCount, vanishedCount }) => ({
  text: `보류 ${totalCount}마리`,
  note: vanishedCount > 0 ? '상태 확인' : '',
});

/** 제외한 공고를 다시 여는 버튼의 문구 */
export const rejectedLabel = (count) => `제외 ${count}마리`;

/** 실종 위치를 지정하기 전의 안내문 */
export const leadText = ({ isStale, collectedText }) =>
  isStale
    ? `갱신이 지연되고 있어요. ${collectedText} 기준 데이터예요`
    : '보호소에 있는 동물을 발견 위치에 표시했어요';

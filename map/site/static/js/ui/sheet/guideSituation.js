/** 대응 방법 화면의 모든 구역이 함께 쓰는 검색 상황을 계산한다 */
import { RADIUS_STEPS_KM } from '../../config.js';
import { formatMonthDay } from '../../domain/dates.js';
import { earliestFoundDay } from '../../domain/foundDay.js';
import { SPECIES_LABEL } from '../../domain/notice.js';
import { describeArea } from '../../domain/place.js';
import { isHomeScreenApp, isInAppBrowser } from '../homeScreen.js';

/** 공고 확인이 진행된 단계 */
export const STAGE = {
  /** 마지막 수집 이후에 실종돼 그 기간의 공고가 아직 없다 */
  NOT_COLLECTED: 'not-collected',
  /** 확인하지 않은 공고가 남아 있다 */
  UNANSWERED: 'unanswered',
  /** 범위 안의 공고를 모두 확인했다 */
  REVIEWED: 'reviewed',
  /** 범위 안에 공고가 없다 */
  NO_RESULTS: 'no-results',
};

/**
 * @typedef {object} GuideSituation
 * @property {string} stage  STAGE 값
 * @property {string|null} species  SPECIES 값. null 은 전체
 * @property {string} animal  '강아지'. 종류를 선택하지 않았으면 '동물'
 * @property {string} area  검색 범위. '연남동 반경 10km'
 * @property {string} district  '서울 마포구'. 알 수 없으면 ''
 * @property {string} shortDistrictName  '마포구'. 알 수 없으면 '해당 지역'
 * @property {number} unansweredCount
 * @property {number} answeredCount
 * @property {number} vagueAnsweredCount  위치가 불명확해 넉넉히 포함한 수
 * @property {number} candidateCount  '우리 아이 같아요'로 표시한 수
 * @property {number} heldCount
 * @property {WiderSearch|null} widerSearch  반경을 넓히면 볼 수 있는 공고
 * @property {boolean} isFieldSearchFirst  실종 직후라 공고 확인보다 주변 수색이 먼저인지
 * @property {boolean} hasLostDay
 * @property {number|null} daysSinceLost
 * @property {string} missingPeriod  수집 범위보다 이른 기간. 없으면 ''
 * @property {boolean} isStale  갱신이 지연되고 있는지
 * @property {string} firstDayText  수집 범위 첫날 '11월 25일'
 * @property {string} searchStartText  검색에 포함된 첫 발견일 '12월 17일'
 * @property {string} collectedText  '12월 25일 08:36'
 * @property {boolean} isInAppBrowser  카카오톡 같은 앱 안에서 열었는지
 * @property {boolean} isHomeScreenApp  홈 화면에 추가해 앱처럼 열었는지
 */

/**
 * @typedef {object} WiderSearch
 * @property {number} radiusKm
 * @property {number} count
 * @property {number} beforeLossCount  발견일이 실종일보다 이르게 적힌 수
 */

const ANY_ANIMAL = '동물';
const SEJONG = '세종';
const UNKNOWN_DISTRICT = '해당 지역';

/** '서울 마포구' → '마포구'. 세종은 시·군·구가 없어 '세종 세종시'를 '세종'으로 부른다 */
const toShortDistrictName = (district) => {
  if (district.startsWith(SEJONG)) return SEJONG;
  return district.split(' ').pop() || UNKNOWN_DISTRICT;
};

/** 검색에 포함된 첫 발견일. 수집 범위보다 이를 수 없다 */
const findSearchStart = (lostDay, firstDay) => {
  if (!lostDay) return firstDay;
  const earliestDay = earliestFoundDay(lostDay);
  return earliestDay > firstDay ? earliestDay : firstDay;
};

const summarizeSearch = ({ place, radiusKm, species }) => ({
  species,
  animal: SPECIES_LABEL[species] ?? ANY_ANIMAL,
  area: describeArea(place, radiusKm),
  district: place.district,
  shortDistrictName: toShortDistrictName(place.district),
});

const summarizePeriod = ({ state: { lostDay }, coverage, catalog }) => {
  const { firstDay } = catalog.meta;
  return {
    hasLostDay: lostDay !== '',
    daysSinceLost: coverage.daysSinceLost,
    missingPeriod: coverage.missingPeriod,
    isStale: coverage.isStale,
    firstDayText: formatMonthDay(firstDay),
    searchStartText: formatMonthDay(findSearchStart(lostDay, firstDay)),
    collectedText: coverage.collectedText,
  };
};

const countResponses = (finder) => {
  const answered = finder.answeredNearby();
  return {
    unansweredCount: finder.unanswered().length,
    answeredCount: answered.length,
    vagueAnsweredCount: finder.countVague(answered),
    candidateCount: finder.candidates().length,
    heldCount: finder.held().length,
  };
};

/** 범위 안의 공고를 모두 확인했는지. 확인할 공고가 처음부터 없었으면 false */
export const hasReviewedAll = ({ unansweredCount, answeredCount }) =>
  unansweredCount === 0 && answeredCount > 0;

const findStage = (coverage, responses) => {
  if (coverage.isLostAfterCollection) return STAGE.NOT_COLLECTED;
  if (responses.unansweredCount > 0) return STAGE.UNANSWERED;
  return hasReviewedAll(responses) ? STAGE.REVIEWED : STAGE.NO_RESULTS;
};

/** 확인할 공고가 새로 나타나는 가장 가까운 반경 단계. 더 넓혀도 없으면 null */
const findWiderSearch = (finder, currentRadiusKm) => {
  const wider = RADIUS_STEPS_KM.filter((step) => step > currentRadiusKm)
    .map((radiusKm) => ({ radiusKm, notices: finder.unanswered(radiusKm) }))
    .find(({ notices }) => notices.length > 0);
  if (!wider) return null;

  const { radiusKm, notices } = wider;
  return {
    radiusKm,
    count: notices.length,
    beforeLossCount: notices.filter((notice) =>
      finder.isFoundBeforeLoss(notice),
    ).length,
  };
};

/** 확인할 공고가 남아 있거나 아직 수집 전이면 반경 확대를 제안하지 않는다 */
const canSuggestWiderSearch = (stage) =>
  stage === STAGE.REVIEWED || stage === STAGE.NO_RESULTS;

/**
 * 앱의 현재 상태에서 화면에 필요한 값을 한 번에 계산한다.
 * @param {{ state, finder, coverage, catalog }} app
 * @returns {GuideSituation}
 */
export const readSituation = (app) => {
  const { state, finder, coverage } = app;
  const responses = countResponses(finder);
  const stage = findStage(coverage, responses);
  return {
    stage,
    ...responses,
    ...summarizeSearch(state),
    ...summarizePeriod(app),
    widerSearch: canSuggestWiderSearch(stage)
      ? findWiderSearch(finder, state.radiusKm)
      : null,
    isFieldSearchFirst: coverage.isJustLost && responses.candidateCount === 0,
    isInAppBrowser: isInAppBrowser(),
    isHomeScreenApp: isHomeScreenApp(),
  };
};

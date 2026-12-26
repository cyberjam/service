/** 대응 방법 화면에서 제안할 동작을 고르고 우선순위를 정한다 */
import { OFFICIAL_LINKS } from '../../config.js';
import { formatNumber } from '../../domain/korean.js';
import { VERDICT } from '../../domain/verdict.js';
import { STAGE } from './guideSituation.js';
import { joinText } from './guideText.js';

/**
 * @typedef {object} GuideAction  onSelect 가 있으면 버튼, href 가 있으면 링크로 표시한다
 * @property {string} label
 * @property {(app: App) => void} [onSelect]
 * @property {string} [href]
 * @property {string} [note]  링크 아래에 붙이는 안내
 * @property {boolean} [isPrimary]  강조색으로 표시할지
 */

/** 공식 사이트는 첫 화면이 열리므로 선택할 메뉴를 함께 안내한다 */
export const officialSiteLink = (label) => ({
  label,
  href: OFFICIAL_LINKS.home,
  note: '접속 후 ‘보호센터 보호동물’ 메뉴를 선택하세요.',
});

const describeBeforeLoss = ({ count, beforeLossCount }) => {
  if (beforeLossCount === 0) return '';
  return beforeLossCount === count
    ? '(전부 실종일 이전 발견)'
    : `(${beforeLossCount}마리는 실종일 이전 발견)`;
};

const widerSearchAction = (widerSearch) => {
  const { radiusKm, count } = widerSearch;
  return {
    label: joinText(
      `반경 ${radiusKm}km로 확대 · ${formatNumber(count)}마리 추가`,
      describeBeforeLoss(widerSearch),
    ),
    onSelect: (app) => app.expandRadius(radiusKm),
  };
};

/** 최근 공고가 아직 반영되지 않아 공식 사이트를 확인해야 하는지 */
const isMissingLatest = ({ stage, isStale }) =>
  stage === STAGE.NOT_COLLECTED || isStale;

/** 해당하는 동작만 우선순위가 높은 순서로 나열한다 */
const listPriorityActions = (situation) => {
  const { missingPeriod, widerSearch } = situation;
  return [
    situation.candidateCount > 0 && {
      label: '연락처 보기',
      onSelect: (app) => app.openMarked(VERDICT.CANDIDATE),
    },
    situation.unansweredCount > 0 && {
      label: '공고 확인하기',
      onSelect: (app) => app.openNearby(),
    },
    missingPeriod && officialSiteLink('공식 사이트에서 조회'),
    widerSearch && widerSearchAction(widerSearch),
    !missingPeriod &&
      isMissingLatest(situation) &&
      officialSiteLink('공식 사이트에서 최신 공고 확인'),
  ].filter(Boolean);
};

/**
 * 제안할 동작. 강조색은 우선순위가 가장 높은 하나에만 쓴다.
 * 실종 직후에는 주변 수색이 먼저이고 보류한 공고는 급하지 않으므로 강조하지 않는다.
 * @param {GuideSituation} situation
 * @returns {GuideAction[]}
 */
export const listActions = (situation) => {
  const { heldCount, isFieldSearchFirst } = situation;
  const [first, ...others] = listPriorityActions(situation);
  return [
    first && { ...first, isPrimary: !isFieldSearchFirst },
    ...others,
    heldCount > 0 && {
      label: `보류한 ${heldCount}마리 다시 보기`,
      onSelect: (app) => app.openMarked(VERDICT.HELD),
    },
  ].filter(Boolean);
};

/** 제안할 동작에 공식 사이트 링크가 이미 있는지 */
export const hasOfficialSiteLink = (situation) =>
  listActions(situation).some(({ href }) => href === OFFICIAL_LINKS.home);

/**
 * 실종 직후에는 주변 수색이 먼저이므로 버튼을 체크리스트 아래에 둔다.
 * 수집 전이면 공식 사이트에서만 최신 공고를 볼 수 있어 버튼을 위에 유지한다.
 */
export const areActionsBelowTodo = ({ isFieldSearchFirst, stage }) =>
  isFieldSearchFirst && stage !== STAGE.NOT_COLLECTED;

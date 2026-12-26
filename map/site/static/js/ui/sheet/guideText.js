/** 대응 방법 화면의 제목과 안내 문장. 검색 상황(GuideSituation)을 받아 문장만 만든다 */
import { withParticle } from '../../domain/korean.js';
import { FIRST_REFRESH_TEXT } from '../../domain/refreshSchedule.js';
import { STAGE } from './guideSituation.js';

/** 체크리스트의 제목. 확인할 공고가 남았을 때는 화면 전체의 제목이 된다 */
export const GUIDE_TITLE = '실종 대응 방법';

/** 해당하지 않는 문장(false, '')은 제외하고 한 문단으로 잇는다 */
export const joinText = (...parts) => parts.filter(Boolean).join(' ');

const describeReviewed = (situation) => {
  const { area, animal, answeredCount, vagueAnsweredCount } = situation;
  return joinText(
    `${area} 내 ${animal} ${answeredCount}마리를 모두 확인했어요.`,
    vagueAnsweredCount > 0 &&
      `(정확한 위치를 모르는 ${vagueAnsweredCount}마리 포함)`,
  );
};

/** 실종일을 지정했으면 검색한 기간을 적는다. 그 전에 발견된 동물은 보호 중일 수 있다 */
const describeNoResults = (situation) => {
  const { area, animal, hasLostDay, searchStartText } = situation;
  const range = hasLostDay
    ? `${area} 내에 ${searchStartText} 이후 발견되어`
    : `${area} 내`;
  const subject = withParticle(animal, '이', '가');
  return `${range} 보호 중인 ${subject} 없어요. (${situation.collectedText} 기준)`;
};

const describeNotCollected = ({ isStale, collectedText }) =>
  isStale
    ? `${collectedText} 기준 데이터예요. 이후 공고는 다음 갱신 때 반영돼요.`
    : `당일 공고는 ${FIRST_REFRESH_TEXT}부터 반영돼요. (${collectedText} 기준)`;

/** 단계별 제목과 첫 문장 */
const HEADLINES = {
  [STAGE.NOT_COLLECTED]: {
    title: '실종일 공고는 아직 없어요',
    lead: describeNotCollected,
  },
  [STAGE.UNANSWERED]: {
    title: GUIDE_TITLE,
    lead: ({ area, animal, unansweredCount }) =>
      `${area} 안에 확인하지 않은 ${withParticle(animal, '이', '가')} ${unansweredCount}마리 있어요.`,
  },
  [STAGE.REVIEWED]: { title: '확인 완료', lead: describeReviewed },
  [STAGE.NO_RESULTS]: { title: '검색 결과 없음', lead: describeNoResults },
};

/** 화면 제목 */
export const guideTitle = ({ stage }) => HEADLINES[stage].title;

/** 공고 확인 결과를 알리는 첫 문장 */
export const guideLead = (situation) =>
  HEADLINES[situation.stage].lead(situation);

const describeNextStep = ({ stage, candidateCount, isFieldSearchFirst }) => {
  if (candidateCount > 0) {
    return joinText(
      `‘우리 아이 같아요’로 표시한 공고가 ${candidateCount}건 있어요.`,
      '보호소에 먼저 문의하세요.',
    );
  }
  if (isFieldSearchFirst) {
    return '실종 직후에는 공고가 아직 없는 경우가 대부분이에요. 주변 수색을 우선하세요.';
  }
  return stage === STAGE.UNANSWERED
    ? '남은 공고를 확인하면서 아래 순서대로 대응하세요.'
    : '보호소 입소 전이거나 시민이 임시보호 중일 수 있어요.';
};

/** 첫 문장 아래에 이어지는 안내 문단. 해당하는 것만 순서대로 담는다 */
export const guideNotes = (situation) => {
  const { firstDayText, missingPeriod, collectedText } = situation;
  return [
    !situation.hasLostDay &&
      `${firstDayText} 이후에 발견된 동물만 있어요. 실종일이 그 이전이면 공식 사이트에서 조회하세요.`,
    missingPeriod &&
      `${missingPeriod}에 발견된 동물은 데이터에 없어요. 공식 사이트에서 반드시 조회하세요.`,
    situation.isStale &&
      `갱신이 지연되고 있어요. ${collectedText} 이후 공고는 공식 사이트에서 확인하세요.`,
    describeNextStep(situation),
  ].filter(Boolean);
};

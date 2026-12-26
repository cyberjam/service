/** 핀 하나에 표시할 내용을 계산한다. 화면은 바꾸지 않는다 */
import { formatNumber } from '../domain/korean.js';
import { DEADLINE_LEVEL } from '../domain/protectedNotice.js';
import { VERDICT } from '../domain/verdict.js';

/** 많이 모인 핀일수록 크게 그린다 */
const PIN_SIZES = [
  { minCount: 100, sizePx: 50 },
  { minCount: 30, sizePx: 47 },
  { minCount: 10, sizePx: 44 },
  { minCount: 1, sizePx: 41 },
];

const pinSizeFor = (count) =>
  PIN_SIZES.find(({ minCount }) => count >= minCount).sizePx;

/**
 * 공고 종료가 임박했거나 이미 종료된 핀을 구분하는 CSS 클래스
 * @param {{ level: string }} deadline  ProtectedNotice.deadline() 의 결과
 */
export const deadlineClasses = ({ level }) => ({
  urgent: level === DEADLINE_LEVEL.URGENT,
  ended: level === DEADLINE_LEVEL.ENDED,
});

const describeSingle = (notice, selectedNotice) => {
  const deadline = notice.deadline();
  const summary = [notice.breedLabel, notice.placeLabel, deadline.label];
  return {
    countLabel: '',
    deadlineLabel: deadline.label,
    ariaLabel: summary.filter(Boolean).join(', '),
    classes: {
      ...deadlineClasses(deadline),
      vague: notice.hasVagueLocation,
      covered: notice === selectedNotice,
    },
  };
};

/** 공고마다 다른 상태는 묶인 핀에 표시하지 않는다 */
const describeGroup = ({ representative, notices }) => ({
  countLabel: formatNumber(notices.length),
  deadlineLabel: '',
  ariaLabel: `${representative.placeLabel} 인근 ${notices.length}마리 보기`,
  classes: {
    urgent: false,
    ended: false,
    vague: false,
    covered: false,
  },
});

/** 묶인 공고 중 하나라도 해당하면 적용하는 CSS 클래스. 우리 아이 후보가 보류보다 앞선다 */
const memberClasses = (notices, finder) => {
  const verdicts = new Set(notices.map((notice) => finder.verdictOf(notice)));
  const isCandidate = verdicts.has(VERDICT.CANDIDATE);
  const isNewNearby = (notice) =>
    finder.isNew(notice) && finder.isInside(notice);
  return {
    candidate: isCandidate,
    held: !isCandidate && verdicts.has(VERDICT.HELD),
    new: notices.some(isNewNearby),
    outside: !notices.some((notice) => finder.isInside(notice)),
  };
};

/**
 * @param {NoticeCluster} cluster
 * @param {{ finder: NoticeFinder, selectedNotice: ProtectedNotice|null }} context
 *   selectedNotice 는 상세 화면에 열린 공고
 */
export const describePin = (cluster, { finder, selectedNotice }) => {
  const { representative, notices } = cluster;
  const content =
    notices.length === 1
      ? describeSingle(representative, selectedNotice)
      : describeGroup(cluster);
  return {
    ...content,
    sizePx: pinSizeFor(notices.length),
    classes: { ...content.classes, ...memberClasses(notices, finder) },
  };
};

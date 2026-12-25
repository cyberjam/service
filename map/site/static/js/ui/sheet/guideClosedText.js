/** 보호 종료 동물 구역의 문구 */
import { formatMonthDay } from '../../domain/dates.js';

const RETURNED = 'returned';

/** 보호 종료 사유. 이 순서대로 집계한다 */
const OUTCOMES = {
  [RETURNED]: { label: '반환' },
  adopted: { label: '입양', sentence: '입양됐어요' },
  donated: {
    label: '기증',
    sentence: '단체 등에 기증됐어요. 인계처는 보호소에 문의하세요',
  },
  released: { label: '방사', sentence: '발견 장소 인근에 방사됐어요' },
  died: { label: '보호 중 사망', sentence: '보호 중 사망했어요' },
};

/** 소유자에게 반환된 동물은 우리 아이일 수 없으므로 따로 확인하지 않는다 */
export const isReturned = ({ outcome }) => outcome === RETURNED;

/** '반환 1마리, 입양 2마리' */
const countOutcomes = (notices) =>
  Object.entries(OUTCOMES)
    .map(([outcome, { label }]) => ({
      label,
      count: notices.filter((notice) => notice.outcome === outcome).length,
    }))
    .filter(({ count }) => count > 0)
    .map(({ label, count }) => `${label} ${count}마리`)
    .join(', ');

/** 보호가 종료된 동물 수와 사유 */
export const describeClosedNotices = (notices, situation) => {
  const { searchStartText, animal } = situation;
  const subject = `${searchStartText} 이후 인근에서 발견되어 보호가 종료된 ${animal} ${notices.length}마리`;
  return notices.every(isReturned)
    ? `${subject}는 모두 소유자에게 반환됐어요.`
    : `${subject}: ${countOutcomes(notices)}`;
};

/** '12월 18일 연남동 인근 발견 · 입양됐어요' */
export const describeOutcome = ({ foundDay, placeLabel, outcome }) => {
  const { sentence } = OUTCOMES[outcome];
  return `${formatMonthDay(foundDay)} ${placeLabel} 인근 발견 · ${sentence}`;
};

/** 지도에서 빠진 우리 아이 후보와 보류 공고의 현재 상태 문구 */
import { daysBetween, formatMonthDay } from '../../domain/dates.js';

/** 보호가 끝난 공고의 처리 결과 */
const OUTCOME_TEXT = {
  returned:
    '소유자에게 반환됐어요. 직접 데려온 것이 아니면 보호소에 확인하세요.',
  adopted: '입양됐어요. 우리 아이가 맞으면 보호소에 바로 문의하세요.',
  donated: '단체 등에 기증됐어요. 인계처는 보호소에 문의하세요.',
  released: '발견 장소 인근에 방사됐어요. 그 주변을 수색하세요.',
  died: '안타깝게도 보호 중 사망한 것으로 등록됐어요. 우리 아이가 맞는지 보호소에 문의할 수 있어요.',
};

export const LOADING_TEXT = '현재 상태 조회 중…';

/** 보호 종료 공고에도 없는 이유 */
const describeMissing = ({ foundDay, shelter }, { firstDay, lastDay }) => {
  if (!shelter) {
    return '저장된 연락처가 없어요. 공식 사이트에서 현재 상태를 확인하세요.';
  }
  const reason =
    foundDay < firstDay
      ? `수집 기간(${daysBetween(firstDay, lastDay)}일)이 지나`
      : '공고 목록에서 빠져';
  return `${reason} 현재 상태를 알 수 없어요. 보호소에 확인하세요.`;
};

/**
 * @param {{ id: string } & Partial<CandidateDetails>} savedNotice  응답과 함께 저장해 둔 공고 정보
 * @param {{ closedNotice: ClosedNotice|undefined, isLoadFailed: boolean, meta: object }} lookup
 */
export const describeStatus = (
  savedNotice,
  { closedNotice, isLoadFailed, meta },
) => {
  if (closedNotice) return OUTCOME_TEXT[closedNotice.outcome];
  if (isLoadFailed && savedNotice.shelter) {
    return '현재 상태를 불러오지 못했어요. 보호소에 확인하세요.';
  }
  return describeMissing(savedNotice, meta);
};

/** '12월 18일 발견 · 서울-마포-2026-00123' */
export const describeNotice = ({ foundDay, noticeNo }) =>
  `${formatMonthDay(foundDay)} 발견 · ${noticeNo}`;

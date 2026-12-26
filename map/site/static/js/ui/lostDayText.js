/** 실종일 표기. 실종일 버튼, 공유 메시지, 링크 알림이 함께 쓴다 */
import { formatMonthDay } from '../domain/dates.js';

/**
 * '12월 25일'. 정확한 날짜 대신 '이전'으로 지정했으면 '11월 18일 이전'
 * @param {{ lostDay: string, isLostEarlier: boolean }} state
 * @param {(day: string) => string} [formatDay]  날짜 형식
 */
export const describeLostDay = (
  { lostDay, isLostEarlier },
  formatDay = formatMonthDay,
) => (isLostEarlier ? `${formatDay(lostDay)} 이전` : formatDay(lostDay));

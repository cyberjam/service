/** 현황판 머리글. 화면 상태마다 제목, 상태줄, 숫자를 정한다 */
import { addDays, formatMonthDay, today } from '../../domain/dates.js';
import { formatNumber, shortenRegion } from '../../domain/korean.js';
import { describeArea } from '../../domain/place.js';
import { REPLAY_MODE } from '../replayMode.js';
import { nearbyStatus } from './statusText.js';

const countOnDay = (notices, day) =>
  notices.filter(({ noticeStart }) => noticeStart === day).length;

/** 실종 위치를 지정한 뒤 */
export const describeNearby = (nearby) => ({
  title: describeArea(nearby.place, nearby.radiusKm),
  status: nearbyStatus(nearby),
  count: nearby.unansweredCount,
});

/** 오늘과 어제는 날짜 대신 이름으로 부른다 */
const newNoticesTitle = (day) => {
  if (day === today()) return '오늘 신규 공고';
  if (day === addDays(today(), -1)) return '어제 신규 공고';
  return `${formatMonthDay(day)} 신규 공고`;
};

const describeIdle = ({ finder, coverage, replay }) => {
  const listed = finder.listed();
  const total = formatNumber(listed.length);
  return {
    title: newNoticesTitle(replay.featuredDay),
    status: `전체 ${total}마리 · ${coverage.collectedTime} 기준`,
    count: countOnDay(listed, replay.featuredDay),
  };
};

const describeIntro = ({ replay }) => {
  const { featuredDay, introNotice, introCount } = replay;
  return {
    title: newNoticesTitle(featuredDay),
    status: introNotice
      ? `${shortenRegion(introNotice.district)} · ${introNotice.breedLabel}`
      : '발견 위치에 표시 중',
    count: introCount,
  };
};

const describePlayback = ({ finder, replay }) => {
  const { currentDay } = replay;
  const listed = finder.listed();
  const newCount = formatNumber(countOnDay(listed, currentDay));
  return {
    title: `${formatMonthDay(currentDay)} 신규 공고 ${newCount}건`,
    status: '누적 공고',
    count: listed.filter(({ noticeStart }) => noticeStart <= currentDay).length,
  };
};

const DESCRIBE_BY_MODE = {
  [REPLAY_MODE.IDLE]: describeIdle,
  [REPLAY_MODE.INTRO]: describeIntro,
  [REPLAY_MODE.PLAYBACK]: describePlayback,
};

/** 실종 위치를 지정하기 전. 신규 공고 소개와 최근 2주 재생을 포함한다 */
export const describeOverview = (app) => DESCRIBE_BY_MODE[app.replay.mode](app);

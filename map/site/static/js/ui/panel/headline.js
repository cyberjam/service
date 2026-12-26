/** 현황판 머리글. 화면 상태마다 제목, 상태줄, 숫자를 정한다 */
import { addDays, formatMonthDay, today } from '../../domain/dates.js';
import { formatNumber, shortenRegion } from '../../domain/korean.js';
import { SPECIES_LABEL } from '../../domain/notice.js';
import { describeArea } from '../../domain/place.js';
import { REPLAY_MODE } from '../replayMode.js';
import { nearbyStatus } from './statusText.js';

const UNIT = '마리';

const countOnDay = (notices, day) =>
  notices.filter(({ noticeStart }) => noticeStart === day).length;

/** 실종 위치를 지정한 뒤. 응답한 만큼 줄어드는 숫자라 응답을 시작하면 남은 수라고 알린다 */
export const describeNearby = (nearby) => ({
  title: describeArea(nearby.place, nearby.radiusKm),
  status: nearbyStatus(nearby),
  count: nearby.unansweredCount,
  unit: nearby.answeredCount > 0 ? `${UNIT} 남음` : UNIT,
});

/** 오늘과 어제는 날짜 대신 이름으로 부른다 */
const nameOfDay = (day) => {
  if (day === today()) return '오늘';
  return day === addDays(today(), -1) ? '어제' : formatMonthDay(day);
};

/** 신규 공고 수를 크게 적으면 전체 수로 읽힌다. 큰 숫자는 지도에 표시한 수로 맞춘다 */
const describeIdle = ({ state, finder, replay }) => {
  const listed = finder.listed();
  const newCount = countOnDay(listed, replay.featuredDay);
  const newText = newCount > 0 ? `${formatNumber(newCount)}${UNIT}` : '없음';
  return {
    title: `보호 중인 ${SPECIES_LABEL[state.species] ?? '동물'}`,
    status: `${nameOfDay(replay.featuredDay)} 신규 ${newText}`,
    count: listed.length,
    unit: UNIT,
  };
};

const describeIntro = ({ replay }) => {
  const { featuredDay, introNotice, introCount } = replay;
  return {
    title: `${nameOfDay(featuredDay)} 신규 공고`,
    status: introNotice
      ? `${shortenRegion(introNotice.district)} · ${introNotice.breedLabel}`
      : '발견 위치에 표시 중',
    count: introCount,
    unit: UNIT,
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
    unit: UNIT,
  };
};

const DESCRIBE_BY_MODE = {
  [REPLAY_MODE.IDLE]: describeIdle,
  [REPLAY_MODE.INTRO]: describeIntro,
  [REPLAY_MODE.PLAYBACK]: describePlayback,
};

/** 실종 위치를 지정하기 전. 신규 공고 소개와 최근 2주 재생을 포함한다 */
export const describeOverview = (app) => DESCRIBE_BY_MODE[app.replay.mode](app);

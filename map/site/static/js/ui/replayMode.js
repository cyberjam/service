/** 지도에 공고를 보여 주는 방식. 바꾸는 곳은 replay.js 뿐이다 */
export const REPLAY_MODE = {
  /** 전체 공고를 보여 준다 */
  IDLE: 'idle',
  /** 첫 화면에서 신규 공고를 차례로 소개한다 */
  INTRO: 'intro',
  /** 최근 2주 공고를 날짜별로 보여 준다 */
  PLAYBACK: 'playback',
};

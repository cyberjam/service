import { STAGE } from '../../../site/static/js/ui/sheet/guideSituation.js';

/** 강아지 3마리를 모두 확인한 상황. 테스트마다 달라지는 값만 바꿔 쓴다 */
export const createSituation = (changes) => ({
  stage: STAGE.REVIEWED,
  species: 'dog',
  animal: '강아지',
  area: '연남동 반경 10km',
  district: '서울 마포구',
  shortDistrictName: '마포구',
  unansweredCount: 0,
  answeredCount: 3,
  vagueAnsweredCount: 0,
  candidateCount: 0,
  heldCount: 0,
  widerSearch: null,
  isFieldSearchFirst: false,
  hasLostDay: true,
  daysSinceLost: 7,
  missingPeriod: '',
  isStale: false,
  firstDayText: '11월 25일',
  searchStartText: '12월 17일',
  collectedText: '12월 25일 09:17',
  isInAppBrowser: false,
  isHomeScreenApp: false,
  ...changes,
});

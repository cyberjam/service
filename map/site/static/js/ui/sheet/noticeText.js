/** 공고 카드와 공유 메시지의 문구 */
import { OFFICIAL_LINKS } from '../../config.js';
import { daysBetween, formatMonthDay } from '../../domain/dates.js';
import { isMisdated } from '../../domain/foundDay.js';
import { formatDistance } from '../../domain/geo.js';
import { shortenRegion } from '../../domain/korean.js';
import { SEX_LABEL } from '../../domain/notice.js';
import { isDistrict } from '../../domain/place.js';
import { DEADLINE_LEVEL } from '../../domain/protectedNotice.js';

/** 기호만 적힌 특이사항은 내용이 없는 것으로 본다 */
const READABLE_TEXT = /[가-힣a-z0-9]/i;

const NEUTERED_LABEL = new Map([
  [true, '중성화 완료'],
  [false, '중성화 미완료'],
]);

const describeAge = ({ isNewborn, birthYear }) => {
  if (isNewborn) return '생후 60일 미만(보호소 표기)';
  return birthYear ? `${birthYear}년생 추정` : '';
};

/** '갈색 · 수컷 · 중성화 완료 · 2022년생 추정 · 8kg'. 표기가 없는 항목은 뺀다 */
export const describeAnimal = (notice) => {
  const { color, sex, neutered, weightKg } = notice;
  return [
    color,
    SEX_LABEL[sex],
    NEUTERED_LABEL.get(neutered),
    describeAge(notice),
    weightKg && `${weightKg}kg`,
  ]
    .filter(Boolean)
    .join(' · ');
};

/** 보호소가 적은 특이사항. 비공개 처리했거나 내용이 없으면 그 사실을 알려 준다 */
export const describeRemark = ({ remark, isRemarkHidden }) => {
  if (isRemarkHidden) return '개인정보가 포함되어 비공개 처리했어요';
  return READABLE_TEXT.test(remark) ? remark : '기재 내용 없음';
};

// ── 발견일과 발견 장소 ─────────────────────────────────────

/** 실종일부터 발견일까지의 일수. 실종 위치나 실종일을 지정하지 않았으면 null */
const countDaysAfterLoss = ({ foundDay }, { place, lostDay }) =>
  place && lostDay ? daysBetween(lostDay, foundDay) : null;

/** '전날', '5일 전' */
const formatDaysBefore = (count) => (count === 1 ? '전날' : `${count}일 전`);

/** '실종 2일 후 발견'. 실종일을 모르면 '12월 22일 발견' */
export const describeFoundDay = (notice, state) => {
  const daysAfterLoss = countDaysAfterLoss(notice, state);
  if (daysAfterLoss === null) return `${formatMonthDay(notice.foundDay)} 발견`;
  if (daysAfterLoss === 0) return '실종 당일 발견';
  if (daysAfterLoss > 0) return `실종 ${daysAfterLoss}일 후 발견`;
  const foundBefore = `실종 ${formatDaysBefore(-daysAfterLoss)} 발견`;
  return isMisdated(daysAfterLoss) ? `${foundBefore}으로 표기` : foundBefore;
};

/** 실종일보다 이르게 적힌 공고를 포함한 이유. 해당하지 않으면 '' */
export const foundDayNote = (notice, state) => {
  const daysAfterLoss = countDaysAfterLoss(notice, state);
  if (daysAfterLoss === null || !isMisdated(daysAfterLoss)) return '';
  const daysBefore = formatDaysBefore(-daysAfterLoss);
  return `발견일 오기 가능성을 고려해 ${daysBefore} 공고도 포함했어요.`;
};

/** '약 1.2km'. 시·군·구로 검색했을 때는 중심에서 잰 거리가 의미 없어 지명으로 알려 준다 */
export const describeLocation = (notice, { state, finder }) => {
  if (notice.hasVagueLocation) return `${notice.placeLabel} (상세 위치 미상)`;
  return state.place && !isDistrict(state.place)
    ? formatDistance(finder.distanceKm(notice))
    : `${notice.placeLabel} 인근`;
};

/** 핀이 실제 발견 장소와 다를 수 있을 때의 안내. 정확한 위치면 '' */
export const pinAccuracyNote = (notice) => {
  const { placeLabel, isHandedOver, hasExactLocation, hasVagueLocation } =
    notice;
  if (isHandedOver) {
    return '보호소에 인계된 장소예요. 실제 발견 장소는 전화로 확인하세요.';
  }
  if (hasVagueLocation) {
    return `상세 위치를 특정할 수 없어 핀을 ${placeLabel} 중심에 표시했어요.`;
  }
  return hasExactLocation ? '' : `핀은 ${placeLabel} 인근 위치예요.`;
};

// ── 공고 기간 ──────────────────────────────────────────────

/** '12월 14일 ~ 12월 24일' */
export const describePeriod = ({ noticeStart, noticeEnd }) =>
  `${formatMonthDay(noticeStart)} ~ ${formatMonthDay(noticeEnd)}`;

/** 사진 위에 붙이는 표시. '공고 기간 7일 남음' */
export const describeDaysLeft = (notice) => {
  const daysLeft = notice.daysLeft();
  if (daysLeft < 0) return '공고 종료 · 전화 문의';
  if (daysLeft === 0) return '공고 기간 오늘 종료';
  return `공고 기간 ${daysLeft}일 남음`;
};

/**
 * 공고 종료가 임박했거나 이미 종료됐을 때의 안내. 여유가 있으면 ''
 * @param {string} collectedDay  보호 중임을 마지막으로 확인한 날
 */
export const periodNote = (notice, collectedDay) => {
  const { level } = notice.deadline();
  if (level === DEADLINE_LEVEL.NORMAL) return '';
  if (level === DEADLINE_LEVEL.ENDED) {
    const collected = formatMonthDay(collectedDay);
    return `공고는 종료됐지만 ${collected} 기준 보호 중이에요. 바로 전화하세요.`;
  }
  const reason =
    notice.daysLeft() === 0
      ? '오늘 공고 기간이 종료돼요.'
      : '공고 종료가 임박했어요.';
  return `${reason} 본인 반려동물로 보이면 즉시 전화하세요.`;
};

// ── 공유 메시지 ────────────────────────────────────────────

/** 발견 장소에 시·군·구 이름이 없으면 관할 지역을 앞에 붙인다 */
const describeFoundPlace = ({ foundPlace, district }) => {
  const region = shortenRegion(district);
  const city = region.split(' ').pop();
  return foundPlace.includes(city) ? foundPlace : `${region} ${foundPlace}`;
};

/** 가족에게 보내 함께 확인할 수 있는 메시지 */
export const composeShareMessage = (notice) => {
  const { id, noticeNo, summary, foundDay, shelter } = notice;
  return [
    '우리 아이와 비슷한 공고예요. 확인 부탁드려요.',
    summary,
    `${formatMonthDay(foundDay)} ${describeFoundPlace(notice)}에서 발견`,
    `공고번호 ${noticeNo}`,
    `${shelter.name} ${shelter.tel}`,
    OFFICIAL_LINKS.notice(id),
  ].join('\n');
};

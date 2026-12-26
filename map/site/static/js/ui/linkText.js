/** 공유 링크나 북마크를 열었을 때의 알림. 바뀐 것이 없으면 '' */
import { SPECIES_LABEL } from '../domain/notice.js';
import { isSamePosition, shortPlaceName } from '../domain/place.js';
import { idsAnswered, VERDICT } from '../domain/verdict.js';
import { hasSameSearch } from '../state/shareLink.js';
import { describeLostDay } from './lostDayText.js';

const describeSpecies = (species) => SPECIES_LABEL[species] ?? '종류 미지정';

const describeLoss = (state) =>
  state.lostDay ? `${describeLostDay(state)} 실종` : '실종일 미지정';

const hasSameLostDay = (saved, linked) =>
  saved.lostDay === linked.lostDay &&
  saved.isLostEarlier === linked.isLostEarlier;

/** 저장된 조건 중에서 링크와 다른 것. 위치가 다르면 나머지는 적지 않는다 */
const describeDifference = (saved, linked) => {
  if (!isSamePosition(saved.place, linked.place)) {
    return shortPlaceName(saved.place);
  }
  return [
    saved.species !== linked.species && describeSpecies(saved.species),
    !hasSameLostDay(saved, linked) && describeLoss(saved),
    saved.radiusKm !== linked.radiusKm && `${saved.radiusKm}km`,
  ]
    .filter(Boolean)
    .join(', ');
};

/**
 * 북마크에 담긴 조건 대신 그 뒤에 바꾼 조건을 유지했을 때.
 * \u2060 은 좁은 화면에서 괄호 뒤의 조사만 다음 줄로 넘어가지 않게 하는 보이지 않는 문자다.
 */
export const describeKeptSearch = (saved, linked) => {
  if (hasSameSearch(saved, linked)) return '';
  const difference = describeDifference(saved, linked);
  return difference && `저장된 조건(${difference})\u2060으로 열었어요`;
};

const countCandidates = ({ verdicts }) =>
  idsAnswered(verdicts, VERDICT.CANDIDATE).length;

/** 링크의 내용을 적용했을 때 */
export const describeAppliedLink = (previous, linked) => {
  if (!hasSameSearch(previous, linked)) return '링크의 실종 조건을 적용했어요';
  const addedCount = countCandidates(linked) - countCandidates(previous);
  return addedCount > 0
    ? `링크의 우리 아이 후보 ${addedCount}마리를 추가했어요`
    : '';
};

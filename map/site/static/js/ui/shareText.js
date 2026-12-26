/** 지도를 공유할 때 주소 앞에 붙이는 글 */
import { withParticle } from '../domain/korean.js';
import { SPECIES, SPECIES_LABEL } from '../domain/notice.js';
import { PLACE_TYPE } from '../domain/place.js';
import { describeLostDay } from './lostDayText.js';

const INTRODUCTION =
  '전국 보호소의 공고를 발견 위치에 표시하는 지도예요. 반려동물을 잃어버렸다면 주변 공고를 확인해 보세요.';

/** 지도에서 지정한 위치의 이름('연남동 근처')에는 상위 지역이 없다 */
const describeLostPlace = ({ type, district, name }) =>
  type === PLACE_TYPE.POINT && district ? `${district} ${name}` : name;

/** 종류를 선택하지 않았거나 '그 외 동물'이면 '반려동물'로 부른다 */
const describePet = (species) =>
  species && species !== SPECIES.OTHER ? SPECIES_LABEL[species] : '반려동물';

/** '12월 26일 실종된', '11월 18일 이전에 실종된'. 실종일을 모르면 '실종된' */
const describeLoss = (state) => {
  if (!state.lostDay) return '실종된';
  const particle = state.isLostEarlier ? '에' : '';
  return `${describeLostDay(state)}${particle} 실종된`;
};

/** @param {{ place, lostDay, isLostEarlier, species }} state  실종 위치를 지정하지 않았으면 지도를 소개한다 */
export const composeMapMessage = (state) => {
  const { place, species } = state;
  if (!place) return INTRODUCTION;
  const pet = withParticle(describePet(species), '을', '를');
  return `${describeLostPlace(place)}에서 ${describeLoss(state)} ${pet} 찾고 있어요. 주변 보호소 공고를 함께 확인해 주세요.`;
};

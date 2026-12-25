import { SPECIES } from '../../domain/notice.js';

/** 동물 종류 버튼. 조건 칩과 현황판이 같은 이름과 순서를 쓴다 */
export const SPECIES_CHOICES = [
  { value: SPECIES.DOG, label: '강아지' },
  { value: SPECIES.CAT, label: '고양이' },
  { value: SPECIES.OTHER, label: '그 외' },
];

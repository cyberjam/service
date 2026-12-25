import { today } from './dates.js';

/** 외형 조건. 빈 문자열은 '선택 안 함' */
export const NO_APPEARANCE = {
  color: '',
  size: '',
  age: '',
  sex: '',
  breed: '',
};

const CALICO = 'calico';
const CALICO_GROUPS = ['white', 'black', 'brown'];

export const COLOR_OPTIONS = [
  { value: 'white', label: '흰색' },
  { value: 'black', label: '검정' },
  { value: 'brown', label: '갈색·노랑·크림' },
  { value: 'gray', label: '회색' },
  { value: 'striped', label: '줄무늬' },
  { value: CALICO, label: '삼색' },
];

export const SIZE_OPTIONS = [
  { value: 'small', label: '10kg 미만', minKg: 0, maxKg: 10 },
  { value: 'medium', label: '10~25kg', minKg: 10, maxKg: 25 },
  { value: 'large', label: '25kg 이상', minKg: 25, maxKg: Infinity },
];

export const AGE_OPTIONS = [
  { value: 'young', label: '1살 이하' },
  { value: 'adult', label: '1살 이상' },
];

export const SEX_OPTIONS = [
  { value: 'male', label: '수컷' },
  { value: 'female', label: '암컷' },
];

/** 유사도 점수. 보호소 표기에는 오기와 누락이 있어 모르는 값에도 점수를 준다 */
const SCORE = { MATCH: 2, SEX_MATCH: 1.5, UNKNOWN: 1, NEAR: 1, MISMATCH: 0 };

/** 체중은 이 비율만큼 벗어나도 비슷한 크기로 본다 */
const SIZE_TOLERANCE = 0.3;

const hasColor = ({ colorGroups }, color) =>
  color === CALICO
    ? CALICO_GROUPS.every((group) => colorGroups.includes(group))
    : colorGroups.includes(color);

const findSize = (size) => SIZE_OPTIONS.find(({ value }) => value === size);

const isInSizeRange = (weightKg, { minKg, maxKg }) =>
  weightKg >= minKg && weightKg < maxKg;

const widenRange = ({ minKg, maxKg }) => ({
  minKg: minKg * (1 - SIZE_TOLERANCE),
  maxKg: maxKg * (1 + SIZE_TOLERANCE),
});

/** 출생 연도만 알 수 있어, 작년생은 '1살 이하'와 '1살 이상' 모두에 해당한다 */
const isAge = ({ birthYear, isNewborn }, age) => {
  const lastYear = Number(today().slice(0, 4)) - 1;
  const isYoung = isNewborn || birthYear >= lastYear;
  const isAdult = !isNewborn && birthYear <= lastYear;
  return age === 'young' ? isYoung : isAdult;
};

const isAgeUnknown = ({ birthYear, isNewborn }) => !birthYear && !isNewborn;

/** 조건별 판정: 공고에 값이 없는지, 조건과 일치하는지 */
const CRITERIA = {
  color: {
    isUnknown: ({ colorGroups }) => colorGroups.length === 0,
    isMatch: hasColor,
  },
  size: {
    isUnknown: ({ weightKg }) => weightKg === null,
    isMatch: ({ weightKg }, size) => isInSizeRange(weightKg, findSize(size)),
  },
  age: { isUnknown: isAgeUnknown, isMatch: isAge },
  sex: {
    isUnknown: ({ sex }) => sex === 'unknown',
    isMatch: (notice, sex) => notice.sex === sex,
  },
  breed: {
    isUnknown: () => false,
    isMatch: ({ breedFamily }, breed) => breedFamily === breed,
  },
};

const selectedCriteria = (appearance) =>
  Object.entries(appearance).filter(([, value]) => value);

export const hasAppearance = (appearance) =>
  selectedCriteria(appearance).length > 0;

/** 전체 보기의 필터. 공고에 값이 없는 항목은 통과시킨다 */
export const matchesAppearance = (notice, appearance) =>
  selectedCriteria(appearance).every(([name, value]) => {
    const { isUnknown, isMatch } = CRITERIA[name];
    return isUnknown(notice) || isMatch(notice, value);
  });

/** 일치하지 않을 때도 비슷하면 점수를 주는 조건 */
const nearMissScore = (notice, name, value) => {
  const isNearSize =
    name === 'size' &&
    isInSizeRange(notice.weightKg, widenRange(findSize(value)));
  const isVagueBreed = name === 'breed' && notice.hasVagueBreed;
  return isNearSize || isVagueBreed ? SCORE.NEAR : SCORE.MISMATCH;
};

const scoreCriterion = (notice, name, value) => {
  const { isUnknown, isMatch } = CRITERIA[name];
  if (isUnknown(notice)) return SCORE.UNKNOWN;
  if (!isMatch(notice, value)) return nearMissScore(notice, name, value);
  return name === 'sex' ? SCORE.SEX_MATCH : SCORE.MATCH;
};

/** 외형 조건과 비슷한 정도. 실종 위치를 지정한 뒤에는 필터 대신 정렬에 쓴다 */
export const similarity = (notice, appearance) =>
  selectedCriteria(appearance).reduce(
    (total, [name, value]) => total + scoreCriterion(notice, name, value),
    0,
  );

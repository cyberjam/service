/** 조건 칩에 나열할 동물 종류와 외형 조건 */
import {
  AGE_OPTIONS,
  COLOR_OPTIONS,
  hasAppearance,
  SEX_OPTIONS,
  SIZE_OPTIONS,
} from '../../domain/appearance.js';
import { SPECIES } from '../../domain/notice.js';
import { SPECIES_CHOICES } from './speciesChoices.js';

/** 종류를 가리지 않는 '전체'의 값은 null */
const SPECIES_FILTERS = [{ value: null, label: '전체' }, ...SPECIES_CHOICES];

const filterBySpecies = (notices, species) =>
  species === null
    ? notices
    : notices.filter((notice) => notice.species === species);

/** 종류별 전체 공고 수. '전체'는 외형 조건까지 없을 때만 선택된 것으로 본다 */
export const listSpeciesFilters = ({ catalog, state }) => {
  const isEverything =
    state.species === null && !hasAppearance(state.appearance);
  return SPECIES_FILTERS.map(({ value, label }) => ({
    value,
    label,
    count: filterBySpecies(catalog.notices, value).length,
    isSelected: value === null ? isEverything : state.species === value,
  }));
};

const countBreeds = (notices) =>
  notices.reduce(
    (counts, { breedFamily }) =>
      counts.set(breedFamily, (counts.get(breedFamily) ?? 0) + 1),
    new Map(),
  );

/** 공고가 많은 품종부터 나열한다. 고른 품종의 공고가 모두 내려갔어도 선택은 남긴다 */
const listBreedOptions = (notices, selectedBreed) => {
  const countByBreed = countBreeds(notices);
  const options = [...countByBreed]
    .sort(([, countA], [, countB]) => countB - countA)
    .map(([breed, count]) => ({ value: breed, label: breed, count }));
  const isListed = !selectedBreed || countByBreed.has(selectedBreed);
  return isListed
    ? options
    : [...options, { value: selectedBreed, label: selectedBreed }];
};

/** 외형 조건별 선택지와 지금 고른 값(value). 고양이는 크기로 구분되지 않아 크기를 묻지 않는다 */
export const listAppearanceCriteria = ({ catalog, state }) => {
  const { species, appearance } = state;
  const notices = filterBySpecies(catalog.notices, species);
  const breedOptions = listBreedOptions(notices, appearance.breed);
  const criteria = [
    { name: 'color', label: '색상', options: COLOR_OPTIONS },
    { name: 'size', label: '크기', options: SIZE_OPTIONS },
    { name: 'age', label: '나이', options: AGE_OPTIONS },
    { name: 'sex', label: '성별', options: SEX_OPTIONS },
    { name: 'breed', label: '품종', options: breedOptions },
  ];
  return criteria
    .filter(({ name }) => name !== 'size' || species !== SPECIES.CAT)
    .map((criterion) => ({ ...criterion, value: appearance[criterion.name] }));
};

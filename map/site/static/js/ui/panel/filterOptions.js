/** 조건 칩에 나열할 동물 종류와 외형 조건 */
import { criteriaFor, hasAppearance } from '../../domain/appearance.js';
import { isVagueBreed } from '../../domain/notice.js';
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

const countValues = (values) =>
  values.reduce(
    (counts, value) => counts.set(value, (counts.get(value) ?? 0) + 1),
    new Map(),
  );

/** 공고에 있는 값을 많은 것부터 나열한다. 고른 값의 공고가 모두 내려갔어도 선택은 남긴다 */
const listNoticeValues = (values, selectedValue) => {
  const countByValue = countValues(values);
  const options = [...countByValue]
    .sort(([, countA], [, countB]) => countB - countA)
    .map(([value, count]) => ({ value, label: value, count }));
  const isListed = !selectedValue || countByValue.has(selectedValue);
  return isListed
    ? options
    : [...options, { value: selectedValue, label: selectedValue }];
};

/** 이 종류의 동물에게 물을 외형 조건과 선택지, 지금 고른 값(value) */
export const listAppearanceCriteria = ({ catalog, state }) => {
  const { species, appearance } = state;
  const notices = filterBySpecies(catalog.notices, species);
  return criteriaFor(species).map(({ name, label, options, readValue }) => {
    const value = appearance[name];
    return {
      name,
      label,
      options: options ?? listNoticeValues(notices.map(readValue), value),
      value,
    };
  });
};

/** 방금 고른 외형 조건이 공고에 어떻게 쓰이는지 알리는 문구. 알릴 것이 없으면 '' */
export const describeSelection = ({ state, finder }, { name, value }) => {
  if (value === '') return '';
  if (state.place) {
    const hasOrder = finder.unanswered().length > 1;
    return hasOrder ? '모든 공고를 비슷한 순으로 보여 드려요' : '';
  }
  const isSpecificBreed = name === 'breed' && !isVagueBreed(value);
  return isSpecificBreed ? '믹스로 등록됐을 수도 있어요' : '';
};

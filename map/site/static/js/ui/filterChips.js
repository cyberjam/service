import { formatNumber } from '../domain/korean.js';
import { button, element, setChildren } from './dom.js';
import { drawOnChange } from './drawOnChange.js';
import { icon } from './icons.js';
import {
  listAppearanceCriteria,
  listSpeciesFilters,
} from './panel/filterOptions.js';

const ARROW_SIZE = 16;

const createSpeciesChip = ({ value, label, count, isSelected }, onSelect) => {
  const chip = button('chip', label, () => onSelect(value));
  chip.name = `species-${value ?? 'all'}`;
  chip.setAttribute('aria-pressed', isSelected);
  chip.append(element('small', '', formatNumber(count)));
  return chip;
};

const createOption = ({ value, label, count }) =>
  new Option(count ? `${label} (${count})` : label, value);

/** 투명한 select 를 겹쳐 두어, 누르면 기기의 기본 선택창이 열린다 */
const createSelectChip = ({ name, label, options, value }, onSelect) => {
  const select = element(
    'select',
    '',
    new Option(`${label} 전체`, ''),
    ...options.map(createOption),
  );
  select.name = name;
  select.value = value;
  select.setAttribute('aria-label', label);
  select.addEventListener('change', () => onSelect(name, select.value));
  const selected = options.find((option) => option.value === value);
  return element(
    'label',
    selected ? 'chip selected' : 'chip',
    selected ? selected.label : label,
    icon('down', ARROW_SIZE),
    select,
  );
};

/** 외형 조건에서 '전체'가 아닌 값을 골랐는지 */
const hasValue = ({ value }) => value !== '';

/** 검색창 아래에서 동물 종류와 외형 조건을 고르는 칩 */
export class FilterChips {
  #app;

  #container = document.getElementById('filter-chips');

  /** 반경처럼 칩과 무관한 조건이 바뀌면 다시 만들지 않아, 옆으로 넘긴 위치가 유지된다 */
  #drawChips = drawOnChange((content) => this.#replaceChips(content));

  constructor(app) {
    this.#app = app;
  }

  render() {
    const { state, finder } = this.#app;
    this.#drawChips({
      hasPlace: state.place !== null,
      speciesFilters: listSpeciesFilters(this.#app),
      criteria: listAppearanceCriteria(this.#app),
      rejectedCount: finder.rejectedCount(),
    });
  }

  #replaceChips({ hasPlace, speciesFilters, criteria, rejectedCount }) {
    const focusedName = this.#findFocusedName();
    const chips = hasPlace
      ? this.#createSortChips(criteria)
      : this.#createFilterChips(speciesFilters, criteria);
    const restoreChip =
      rejectedCount > 0 && this.#createRestoreChip(rejectedCount);
    setChildren(this.#container, ...chips, restoreChip);
    if (criteria.some(hasValue)) this.#container.scrollLeft = 0;
    this.#restoreFocus(focusedName);
  }

  /** 초점이 있는 칩의 이름. 초점이 다른 곳에 있으면 '' */
  #findFocusedName() {
    const { activeElement } = document;
    return this.#container.contains(activeElement) ? activeElement.name : '';
  }

  /** 칩을 새로 만들면 초점이 사라지므로 같은 이름의 칩으로 되돌린다 */
  #restoreFocus(name) {
    if (!name) return;
    const control = this.#container.querySelector(`[name="${name}"]`);
    control?.focus({ preventScroll: true });
  }

  /** 실종 위치를 지정한 뒤. 외형 조건은 공고를 걸러 내지 않고 정렬에만 쓴다 */
  #createSortChips(criteria) {
    return [
      element('span', 'chip-caption', '유사도 정렬'),
      ...this.#createAppearanceChips(criteria),
    ];
  }

  /** 전체 보기. 고른 조건을 맨 앞에 두어 옆으로 넘기지 않아도 보이게 한다 */
  #createFilterChips(speciesFilters, criteria) {
    const speciesChips = speciesFilters.map((filter) =>
      createSpeciesChip(filter, (species) => this.#selectSpecies(species)),
    );
    const unselected = criteria.filter((criterion) => !hasValue(criterion));
    return [
      ...this.#createAppearanceChips(criteria.filter(hasValue)),
      ...speciesChips,
      element('i', 'chip-gap'),
      ...this.#createAppearanceChips(unselected),
    ];
  }

  #createAppearanceChips(criteria) {
    return criteria.map((criterion) =>
      createSelectChip(criterion, (name, value) =>
        this.#selectAppearance(name, value),
      ),
    );
  }

  #createRestoreChip(rejectedCount) {
    return button('chip', `제외한 ${rejectedCount}마리 복원`, () =>
      this.#app.restoreRejected(),
    );
  }

  /** '전체'(null)를 누르면 외형 조건까지 해제한다 */
  #selectSpecies(species) {
    if (species === null) this.#app.clearFilters();
    else this.#app.setSpecies(species);
  }

  #selectAppearance(name, value) {
    this.#app.setAppearance({ [name]: value });
    if (!value) return;
    if (this.#app.state.place) {
      this.#app.toast('유사도순으로 정렬했어요. 제외된 공고는 없어요');
    } else if (name === 'breed') {
      this.#app.toast('믹스견으로 등록된 공고는 제외될 수 있어요');
    }
  }
}

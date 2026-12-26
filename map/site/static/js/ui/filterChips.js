import { formatNumber } from '../domain/korean.js';
import { button, element, setChildren } from './dom.js';
import { drawOnChange } from './drawOnChange.js';
import { icon } from './icons.js';
import {
  describeSelection,
  listAppearanceCriteria,
  listSpeciesFilters,
} from './panel/filterOptions.js';
import { rejectedLabel } from './panel/statusText.js';
import { isTouchScreen } from './touch.js';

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

/**
 * 투명한 select 를 겹쳐 두어, 누르면 기기의 기본 선택창이 열린다.
 * @param {string} emptyLabel  아무것도 고르지 않는 선택지의 이름
 */
const createSelectChip = (
  { name, label, options, value, emptyLabel },
  onSelect,
) => {
  const select = element(
    'select',
    '',
    new Option(emptyLabel, ''),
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

/** 외형 조건에서 값을 골랐는지 */
const hasValue = ({ value }) => value !== '';

const isEmpty = (criterion) => !hasValue(criterion);

/** 공고를 거르는 조건. 고르지 않으면 모두 보여 준다 */
const asFilter = (criterion) => ({
  ...criterion,
  emptyLabel: `${criterion.label} 전체`,
});

/** 비슷한 순서를 정하는 특징. 전국 공고 수를 적으면 거르는 조건처럼 보이므로 뺀다 */
const asFeature = (criterion) => ({
  ...criterion,
  emptyLabel: '선택 안 함',
  options: criterion.options.map(({ value, label }) => ({ value, label })),
});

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
      rejectedCount: finder.rejected().length,
    });
  }

  #replaceChips({ hasPlace, speciesFilters, criteria, rejectedCount }) {
    const focusedName = this.#findFocusedName();
    const chips = hasPlace
      ? this.#createFeatureChips(criteria)
      : this.#createFilterChips(speciesFilters, criteria);
    const rejectedChip =
      rejectedCount > 0 && this.#createRejectedChip(rejectedCount);
    setChildren(this.#container, rejectedChip, ...chips);
    if (criteria.some(hasValue)) this.#container.scrollLeft = 0;
    this.#restoreFocus(focusedName);
  }

  /** 초점이 있는 칩의 이름. 초점이 다른 곳에 있으면 '' */
  #findFocusedName() {
    const { activeElement } = document;
    return this.#container.contains(activeElement) ? activeElement.name : '';
  }

  /**
   * 칩을 새로 만들면 초점이 사라지므로 같은 이름의 칩으로 되돌린다.
   * iOS 는 select 에 초점을 주면 방금 닫은 선택창을 다시 열어, 터치 화면에서는 하지 않는다.
   */
  #restoreFocus(name) {
    if (!name || isTouchScreen()) return;
    const control = this.#container.querySelector(`[name="${name}"]`);
    control?.focus({ preventScroll: true });
  }

  /**
   * 실종 위치를 지정한 뒤. 외형 조건은 공고를 걸러 내지 않고 순서에만 쓴다.
   * 고른 조건을 앞에 두어 옆으로 넘기지 않아도 보이게 한다(전체 보기도 같다)
   */
  #createFeatureChips(criteria) {
    const features = criteria.map(asFeature);
    return [
      element('span', 'chip-caption', '우리 아이 특징'),
      ...this.#createAppearanceChips(features.filter(hasValue)),
      ...this.#createAppearanceChips(features.filter(isEmpty)),
    ];
  }

  /** 전체 보기 */
  #createFilterChips(speciesFilters, criteria) {
    const speciesChips = speciesFilters.map((filter) =>
      createSpeciesChip(filter, (species) => this.#selectSpecies(species)),
    );
    const filters = criteria.map(asFilter);
    return [
      ...this.#createAppearanceChips(filters.filter(hasValue)),
      ...speciesChips,
      element('i', 'chip-gap'),
      ...this.#createAppearanceChips(filters.filter(isEmpty)),
    ];
  }

  #createAppearanceChips(criteria) {
    return criteria.map((criterion) =>
      createSelectChip(criterion, (name, value) =>
        this.#selectAppearance(name, value),
      ),
    );
  }

  /** 맨 앞에 두므로, 좁은 화면에서 다른 칩을 밀어내지 않게 짧게 적는다 */
  #createRejectedChip(rejectedCount) {
    const chip = button('chip', rejectedLabel(rejectedCount), () =>
      this.#app.openRejected(),
    );
    chip.id = 'rejected-chip';
    return chip;
  }

  /** '전체'(null)를 누르면 외형 조건까지 해제한다 */
  #selectSpecies(species) {
    if (species === null) this.#app.clearFilters();
    else this.#app.setSpecies(species);
  }

  #selectAppearance(name, value) {
    this.#app.setAppearance({ [name]: value });
    const message = describeSelection(this.#app, { name, value });
    if (message) this.#app.toast(message);
  }
}

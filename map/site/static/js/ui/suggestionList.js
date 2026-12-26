import { isDistrict, shortPlaceName } from '../domain/place.js';
import { element, setChildren } from './dom.js';

const ARROW_STEPS = { ArrowDown: 1, ArrowUp: -1 };
const NOTHING_ACTIVE = -1;

const createHint = (text) => {
  const hint = element('li', 'hint', text);
  hint.setAttribute('role', 'presentation');
  return hint;
};

const optionId = (index) => `search-result-${index}`;

/** '서울 마포구', '서울 전체'. 시·군·구를 선택하면 지역 전체가 검색 범위가 된다 */
const describeRegion = (place) =>
  isDistrict(place) ? `${place.region} 전체`.trim() : place.region;

const createOption = (place, index, onSelect) => {
  const option = element(
    'li',
    '',
    element('b', '', shortPlaceName(place)),
    element('span', '', describeRegion(place)),
  );
  option.id = optionId(index);
  option.setAttribute('role', 'option');
  // 누르는 동안 입력창의 포커스를 유지한다
  option.addEventListener('pointerdown', (event) => event.preventDefault());
  option.addEventListener('click', onSelect);
  return option;
};

/** 화면 낭독기로 알릴 내용. 검색어와 이름이 다른 지명만 있으면 결과 수 대신 안내문만 알린다 */
const describeAloud = ({ hint, places, isFirstActive }) =>
  isFirstActive ? `검색 결과 ${places.length}곳. ${hint}`.trim() : hint;

/**
 * 검색창 아래에 여는 검색 결과 목록.
 * 포커스는 입력창에 두고, 활성 항목은 입력창의 aria-activedescendant 로 알린다.
 */
export class SuggestionList {
  #root = document.getElementById('app');

  #node = document.getElementById('search-results');

  /** 포커스가 없는 목록의 내용은 저절로 읽히지 않아 여기에 적어 알린다 */
  #status = document.getElementById('search-status');

  #input;

  #onSelect;

  #places = [];

  #options = [];

  #activeIndex = NOTHING_ACTIVE;

  /**
   * @param {HTMLInputElement} input  목록을 조작하는 입력창(role=combobox)
   * @param {(place: PlaceEntry) => void} onSelect  목록에서 누른 장소를 받는다
   */
  constructor(input, onSelect) {
    this.#input = input;
    this.#onSelect = onSelect;
  }

  /** Enter 로 선택할 장소. 활성 항목이 없으면 undefined */
  get activePlace() {
    return this.#places[this.#activeIndex];
  }

  /**
   * 안내문과 장소를 표시하고 목록을 연다.
   * @param {object} contents
   * @param {string} contents.hint  맨 위에 표시할 안내문. 없으면 ''
   * @param {PlaceEntry[]} contents.places
   * @param {boolean} contents.isFirstActive  첫 항목을 활성화해 Enter 로 바로 선택하게 할지
   */
  show({ hint, places, isFirstActive }) {
    this.#places = places;
    this.#options = places.map((place, index) =>
      createOption(place, index, () => this.#onSelect(place)),
    );
    setChildren(this.#node, hint ? createHint(hint) : null, ...this.#options);
    this.#setActive(isFirstActive ? 0 : NOTHING_ACTIVE);
    this.#status.textContent = describeAloud({ hint, places, isFirstActive });
    this.#node.hidden = false;
    this.#root.classList.add('searching');
    this.#input.setAttribute('aria-expanded', 'true');
  }

  close() {
    this.#setActive(NOTHING_ACTIVE);
    this.#status.textContent = '';
    this.#node.hidden = true;
    this.#root.classList.remove('searching');
    this.#input.setAttribute('aria-expanded', 'false');
  }

  /** 방향키로 활성 항목을 옮긴다. 항목이 없으면 방향키는 입력창의 커서를 움직인다 */
  moveWithArrowKey(event) {
    const step = ARROW_STEPS[event.key];
    if (!step || this.#options.length === 0) return;
    event.preventDefault();
    this.#setActive(this.#nextIndex(step));
    this.#options[this.#activeIndex].scrollIntoView({ block: 'nearest' });
  }

  /** 목록의 끝에서는 반대쪽 끝으로 순환한다. 활성 항목이 없으면 양 끝에서 시작한다 */
  #nextIndex(step) {
    const count = this.#options.length;
    const isFromNothing = this.#activeIndex === NOTHING_ACTIVE;
    const start = isFromNothing && step < 0 ? count : this.#activeIndex;
    return (start + step + count) % count;
  }

  /** 활성 항목을 화면과 스크린 리더에 함께 표시한다 */
  #setActive(activeIndex) {
    this.#activeIndex = activeIndex;
    this.#options.forEach((option, index) =>
      option.setAttribute('aria-selected', index === activeIndex),
    );
    if (activeIndex === NOTHING_ACTIVE) {
      this.#input.removeAttribute('aria-activedescendant');
    } else {
      this.#input.setAttribute('aria-activedescendant', optionId(activeIndex));
    }
  }
}

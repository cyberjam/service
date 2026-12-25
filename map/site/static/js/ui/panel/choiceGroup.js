import { button, setChildren } from '../dom.js';

const createChoiceButton = ({ value, label, spokenLabel }, onSelect) => {
  const node = button('', label, () => onSelect(value));
  if (spokenLabel) node.setAttribute('aria-label', spokenLabel);
  return node;
};

/** 여러 값 중 하나를 고르는 버튼 묶음 */
export class ChoiceGroup {
  #buttons;

  /**
   * @param {HTMLElement} container
   * @param {{ value, label: string, spokenLabel?: string }[]} choices
   * @param {(value) => void} onSelect
   */
  constructor(container, choices, onSelect) {
    this.#buttons = choices.map((choice) => ({
      value: choice.value,
      node: createChoiceButton(choice, onSelect),
    }));
    setChildren(container, ...this.#buttons.map(({ node }) => node));
  }

  /** 선택된 값을 표시한다 */
  render(selectedValue) {
    this.#buttons.forEach(({ value, node }) =>
      node.setAttribute('aria-pressed', value === selectedValue),
    );
  }
}

import { element, setChildren } from '../dom.js';
import { icon } from '../icons.js';

/** 휴대폰의 하단 바에서 조건 하나를 고르는 버튼. 고른 값이 있으면 이름 대신 적는다 */
export class DockItem {
  #node;

  #name;

  #label = element('span');

  /** @param {{ iconName: string, name: string }} options */
  constructor(node, { iconName, name }) {
    this.#node = node;
    this.#name = name;
    setChildren(node, icon(iconName), this.#label);
  }

  /** @param {string} value  고르지 않았으면 '' */
  render(value) {
    this.#label.textContent = value || this.#name;
    this.#node.setAttribute('aria-label', `${this.#name} ${value}`.trim());
    this.#node.classList.toggle('selected', value !== '');
  }
}

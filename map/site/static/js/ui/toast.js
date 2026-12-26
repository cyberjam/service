import { button, element, setChildren } from './dom.js';

const MESSAGE_MS = 2600;
const ACTION_MS = 6000;

/** 화면 아래에 잠깐 나타나는 알림 */
export class Toast {
  #node;

  #timer = 0;

  constructor(node) {
    this.#node = node;
  }

  get isOpen() {
    return !this.#node.hidden;
  }

  /** @param {{ label: string, onSelect: () => void }} [action] 되돌리기 같은 후속 동작 */
  show(message, action) {
    setChildren(
      this.#node,
      element('p', '', message),
      action && this.#createActionButton(action),
    );
    this.#node.hidden = false;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(
      () => this.hide(),
      action ? ACTION_MS : MESSAGE_MS,
    );
  }

  hide() {
    this.#node.hidden = true;
  }

  #createActionButton({ label, onSelect }) {
    return button('', label, () => {
      this.hide();
      onSelect();
    });
  }
}

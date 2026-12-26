import { button, element, setChildren } from './dom.js';

const MESSAGE_MS = 5000;
/** 되돌리기를 놓치지 않게 오래 둔다. 그 전에 다른 곳을 누르면 사라진다 */
const ACTION_MS = 20000;
/** 지도를 확대해 확인한 뒤에도 되돌릴 수 있게, 여기를 눌렀을 때는 남겨 둔다 */
const ACTION_KEEPERS = '#toast, #zoom-controls';

/** 화면 아래에 잠깐 나타나는 알림 */
export class Toast {
  #node;

  #timer = 0;

  /** 버튼이 있는 알림이 떠 있는지 */
  #hasAction = false;

  constructor(node) {
    this.#node = node;
    const onPress = ({ target }) => {
      if (this.#hasAction && !target.closest(ACTION_KEEPERS)) this.hide();
    };
    // 길게 누르거나 오른쪽 버튼으로 누르면 click 대신 contextmenu 가 온다
    ['click', 'contextmenu'].forEach((type) =>
      document.addEventListener(type, onPress, { capture: true }),
    );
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
    this.#hasAction = Boolean(action);
    clearTimeout(this.#timer);
    this.#timer = setTimeout(
      () => this.hide(),
      action ? ACTION_MS : MESSAGE_MS,
    );
  }

  hide() {
    this.#node.hidden = true;
    this.#hasAction = false;
  }

  #createActionButton({ label, onSelect }) {
    return button('', label, () => {
      this.hide();
      onSelect();
    });
  }
}

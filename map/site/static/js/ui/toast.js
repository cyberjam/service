import { button, element, setChildren } from './dom.js';

const MESSAGE_MS = 5000;
/** 되돌리기를 놓치지 않게 오래 둔다 */
const ACTION_MS = 20000;
/** 지도를 확대해 확인한 뒤에도 되돌릴 수 있게, 여기를 눌렀을 때는 남겨 둔다 */
const KEEPERS = '#toast, #zoom-controls';

/** PC 에서 마우스로 선택 목록을 고르면 알림을 띄우는 change 에 이어 click 도 온다. 그 click 으로 사라지지 않게 한다 */
const SAME_PRESS_MS = 300;

/** 화면 아래에 잠깐 나타나는 알림. 다른 곳을 누르면 바로 사라진다 */
export class Toast {
  #node;

  #doubleTapGuard;

  #timer = 0;

  /** 이 시각부터 다른 곳을 누르면 사라진다 */
  #closableAt = 0;

  /**
   * @param {HTMLElement} node
   * @param {DoubleTapGuard} doubleTapGuard
   */
  constructor(node, doubleTapGuard) {
    this.#node = node;
    this.#doubleTapGuard = doubleTapGuard;
    // 길게 누르거나 오른쪽 버튼으로 누르면 click 대신 contextmenu 가 온다
    ['click', 'contextmenu'].forEach((type) =>
      document.addEventListener(type, (event) => this.#onPress(event), {
        capture: true,
      }),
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
    // 되돌리기는 그 뒤에 바꾼 것까지 되돌리지 않게, 다른 곳을 누르면 바로 없앤다
    this.#closableAt = action ? 0 : performance.now() + SAME_PRESS_MS;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(
      () => this.hide(),
      action ? ACTION_MS : MESSAGE_MS,
    );
  }

  hide() {
    this.#node.hidden = true;
  }

  /** 누르면 알림이 사라지므로, 두 번 탭해도 그 자리에 있던 버튼이 눌리지 않게 한다 */
  #createActionButton({ label, onSelect }) {
    return button('', label, () => {
      this.hide();
      this.#doubleTapGuard.start();
      onSelect();
    });
  }

  #onPress({ target, timeStamp }) {
    if (timeStamp >= this.#closableAt && !target.closest(KEEPERS)) this.hide();
  }
}

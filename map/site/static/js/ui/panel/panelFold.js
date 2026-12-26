/** 이보다 길게 위아래로 밀어야 접거나 펼친다 */
const SWIPE_DISTANCE_PX = 24;

/**
 * 날짜 막대를 옆으로 끄는 손가락은 위아래로도 움직이고, 두 번째 손가락은 지도를 확대하는 중일 수 있다.
 * 마우스로 끌면 click 이 이어서 온다.
 */
const canStartSwipe = ({ isPrimary, pointerType, target }) =>
  isPrimary && pointerType !== 'mouse' && !target.closest('input');

/**
 * 휴대폰에서 지도를 넓게 볼 수 있게 현황판을 제목과 주요 버튼만 남기고 접는다.
 * 넓은 화면에서는 CSS 가 접힌 모양을 쓰지 않는다.
 */
export class PanelFold {
  #panel = document.getElementById('status-panel');

  #handle = document.getElementById('panel-handle');

  constructor() {
    const summary = document.getElementById('panel-summary');
    [this.#handle, summary].forEach((node) =>
      node.addEventListener('click', () => this.#setFolded(!this.#isFolded)),
    );
    this.#connectSwipe();
  }

  get #isFolded() {
    return this.#panel.classList.contains('folded');
  }

  fold() {
    this.#setFolded(true);
  }

  unfold() {
    this.#setFolded(false);
  }

  #setFolded(isFolded) {
    this.#panel.classList.toggle('folded', isFolded);
    this.#handle.setAttribute('aria-expanded', !isFolded);
  }

  /** 현황판을 아래로 밀면 접고 위로 밀면 펼친다 */
  #connectSwipe() {
    let startY = null;
    // 접은 현황판과 지도에 한 손가락씩 대고 축소할 수 있다
    window.addEventListener('pointerdown', ({ isPrimary }) => {
      if (!isPrimary) startY = null;
    });
    this.#panel.addEventListener('pointerdown', (event) => {
      startY = canStartSwipe(event) ? event.clientY : null;
    });
    this.#panel.addEventListener('pointerup', ({ clientY }) => {
      if (startY === null) return;
      const distance = clientY - startY;
      if (Math.abs(distance) > SWIPE_DISTANCE_PX) this.#setFolded(distance > 0);
    });
  }
}

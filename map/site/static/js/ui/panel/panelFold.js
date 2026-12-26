/** 이보다 길게 위아래로 밀어야 접거나 펼친다 */
const SWIPE_DISTANCE_PX = 24;

/**
 * 휴대폰에서 지도를 넓게 볼 수 있게 현황판을 제목과 주요 버튼만 남기고 접는다.
 * 넓은 화면에서는 CSS 가 접힌 모양을 쓰지 않는다.
 */
export class PanelFold {
  #panel = document.getElementById('status-panel');

  #handle = document.getElementById('panel-handle');

  constructor() {
    this.#handle.addEventListener('click', () =>
      this.#setFolded(!this.#isFolded),
    );
    document
      .getElementById('panel-summary')
      .addEventListener('click', () => this.unfold());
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
    let startY = 0;
    this.#panel.addEventListener('pointerdown', ({ clientY }) => {
      startY = clientY;
    });
    this.#panel.addEventListener('pointerup', ({ clientY }) => {
      const distance = clientY - startY;
      if (Math.abs(distance) > SWIPE_DISTANCE_PX) this.#setFolded(distance > 0);
    });
  }
}

/** 이보다 길게 위아래로 밀어야 접거나 펼친다 */
const SWIPE_DISTANCE_PX = 24;

/**
 * 날짜 막대를 옆으로 끄는 손가락은 위아래로도 움직이고, 두 번째 손가락은 지도를 확대하는 중일 수 있다.
 * 마우스로 끌면 click 이 이어서 온다.
 */
const canStartSwipe = ({ isPrimary, pointerType, target }) =>
  isPrimary && pointerType !== 'mouse' && !target.closest('input');

/** 지도가 멈춘 뒤 이만큼 지나면 하단 바의 이름과 안내를 다시 보여 준다 */
const SETTLE_MS = 900;

/**
 * 휴대폰에서 지도를 넓게 볼 수 있게 현황판을 제목과 주요 버튼만 남기고 접는다.
 * 하단 바(dock.css)에는 손잡이가 없어, 지도를 움직이는 동안만 접는다.
 * 넓은 화면에서는 CSS 가 접힌 모양을 쓰지 않는다.
 */
export class PanelFold {
  #panel = document.getElementById('status-panel');

  #handle = document.getElementById('panel-handle');

  #settleTimer;

  constructor() {
    const summary = document.getElementById('panel-summary');
    [this.#handle, summary].forEach((node) =>
      node.addEventListener('click', () => {
        if (this.#hasHandle) this.#setFolded(!this.#isFolded);
      }),
    );
    this.#connectSwipe();
  }

  get #isFolded() {
    return this.#panel.classList.contains('folded');
  }

  /** 카드에 가린 동안에도 답이 같도록 화면에 보이는지는 따지지 않는다 */
  get #hasHandle() {
    return getComputedStyle(this.#handle).display !== 'none';
  }

  fold() {
    clearTimeout(this.#settleTimer);
    this.#setFolded(true);
  }

  /** 지도가 멈췄을 때 */
  settle() {
    clearTimeout(this.#settleTimer);
    this.#settleTimer = setTimeout(() => this.restoreDock(), SETTLE_MS);
  }

  /** 움직이느라 줄어든 하단 바를 되돌린다. 손잡이로 접은 현황판은 그대로 둔다 */
  restoreDock() {
    if (this.#hasHandle) return;
    clearTimeout(this.#settleTimer);
    this.#setFolded(false);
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
      startY = this.#hasHandle && canStartSwipe(event) ? event.clientY : null;
    });
    this.#panel.addEventListener('pointerup', ({ clientY }) => {
      if (startY === null) return;
      const distance = clientY - startY;
      if (Math.abs(distance) > SWIPE_DISTANCE_PX) this.#setFolded(distance > 0);
    });
  }
}

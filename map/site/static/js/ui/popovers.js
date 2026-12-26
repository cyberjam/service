const popoverOf = (toggle) =>
  document.getElementById(toggle.getAttribute('aria-controls'));

const show = (toggle, isOpen) => {
  toggle.setAttribute('aria-expanded', isOpen);
  popoverOf(toggle).classList.toggle('open', isOpen);
};

/**
 * 휴대폰에서 버튼을 누르면 뜨는 선택지. 버튼(.popover-toggle)의 aria-controls 가 선택지의 id 다.
 * 다른 화면에서는 CSS 가 버튼을 숨기고 선택지를 늘 보여 준다(dock.css).
 */
export class Popovers {
  #toggles = [...document.querySelectorAll('.popover-toggle')];

  #openToggle = null;

  #onOpen;

  /** @param {() => void} onOpen  선택지를 띄울 때마다 호출한다 */
  constructor(onOpen) {
    this.#onOpen = onOpen;
    this.#toggles.forEach((toggle) => this.#connect(toggle));
    window.addEventListener('pointerdown', ({ target }) =>
      this.#closeOutside(target),
    );
    window.addEventListener('keydown', ({ key }) => {
      if (key === 'Escape') this.close();
    });
  }

  close() {
    if (!this.#openToggle) return;
    const toggle = this.#openToggle;
    const popover = popoverOf(toggle);
    // 숨기는 선택지에 초점이 있으면 사라지므로 버튼으로 옮긴다
    if (popover.contains(document.activeElement)) toggle.focus();
    show(toggle, false);
    this.#openToggle = null;
  }

  #connect(toggle) {
    toggle.addEventListener('click', () => {
      const isOpen = toggle === this.#openToggle;
      this.close();
      if (!isOpen) this.#open(toggle);
    });
    // 하나를 고르면 닫는다. 외형 조건은 버튼이 아니라 select 라서 이어서 고를 수 있다
    // 고른 버튼이 대화상자를 열기 전에 닫아야, 대화상자를 닫을 때 초점이 돌아올 곳이 있다
    popoverOf(toggle).addEventListener(
      'click',
      ({ target }) => {
        if (target.closest('button')) this.close();
      },
      { capture: true },
    );
  }

  #open(toggle) {
    this.#openToggle = toggle;
    show(toggle, true);
    // 버튼에서 먼 선택지(tabindex)는 다음 Tab 으로 이어지도록 초점을 옮긴다
    const popover = popoverOf(toggle);
    if (popover.hasAttribute('tabindex')) {
      popover.focus({ preventScroll: true });
    }
    this.#onOpen();
  }

  #closeOutside(target) {
    if (!this.#openToggle) return;
    const isInside = [this.#openToggle, popoverOf(this.#openToggle)].some(
      (node) => node.contains(target),
    );
    if (!isInside) this.close();
  }
}

/** 공고 상세를 열 때 쌓는 방문 기록의 표시. 새로고침해도 브라우저에 남는다 */
const SHEET_ENTRY = { isSheetEntry: true };

/**
 * 공고 상세를 연 채 뒤로 가기를 누르면 사이트를 떠나지 않고 상세만 닫게 한다.
 * 상세를 처음 열 때 방문 기록을 하나 쌓고, 뒤로 가기로 그 기록이 없어지면 알린다.
 */
export class BackButton {
  #hasSheetEntry = Boolean(window.history.state?.isSheetEntry);

  /** @param {() => void} onBack */
  constructor(onBack) {
    window.addEventListener('popstate', () => {
      if (!this.#hasSheetEntry) return;
      this.#hasSheetEntry = false;
      onBack();
    });
  }

  /** 다음에 누를 뒤로 가기를 onBack 으로 처리한다 */
  intercept() {
    if (this.#hasSheetEntry) return;
    window.history.pushState(SHEET_ENTRY, '');
    this.#hasSheetEntry = true;
  }
}

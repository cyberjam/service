/**
 * 공고 상세나 크게 본 사진이 열려 있을 때 뒤로 가기를 누르면 사이트를 떠나지 않고 맨 위의 것만 닫게 한다.
 * 묶인 핀을 눌러 확대한 지도도 열린 화면처럼 등록해 되돌린다(zoomSteps.js).
 * 화면을 열 때마다 방문 기록을 하나 쌓고, 뒤로 가기로 그 기록이 없어지면 화면을 닫는다.
 * 닫기 버튼으로 닫으면 기록이 남는데, 다음에 여는 화면이 다시 쓰거나 뒤로 갈 때 건너뛴다.
 */
export class BackButton {
  /** 열린 화면을 닫는 함수. 나중에 연 것이 뒤에 있다 */
  #layers = [];

  /** 이 페이지에서 쌓은 방문 기록의 수. 새로고침해도 브라우저에 남는다 */
  #entryCount = window.history.state?.entryCount ?? 0;

  #onBack;

  /** 새로고침했거나 방문 기록으로 돌아온 탭인지. 새로 연 링크나 북마크에는 표시가 없다 */
  isReopenedTab = window.history.state !== null;

  /** @param {() => void} onBack  뒤로 가기로 이전 기록에 돌아왔을 때 */
  constructor(onBack) {
    this.#onBack = onBack;
    window.history.replaceState({ entryCount: this.#entryCount }, '');
    window.addEventListener('popstate', ({ state }) =>
      this.#onHistoryChange(state),
    );
  }

  /**
   * 다음에 누를 뒤로 가기로 닫을 화면을 등록한다.
   * @param {() => void} close
   * @returns {() => void}  다른 방법으로 닫았을 때 등록을 취소하는 함수
   */
  open(close) {
    this.#layers.push(close);
    if (this.#layers.length > this.#entryCount) {
      this.#entryCount += 1;
      window.history.pushState({ entryCount: this.#entryCount }, '');
    }
    return () => {
      this.#layers = this.#layers.filter((layer) => layer !== close);
    };
  }

  #onHistoryChange(state) {
    // 주소창에 공유 링크를 붙여 넣으면 표시가 없는 기록이 새로 생긴다
    if (state === null) {
      this.#entryCount = 0;
      window.history.replaceState({ entryCount: 0 }, '');
      return;
    }
    const isBack = state.entryCount < this.#entryCount;
    this.#entryCount = state.entryCount;
    if (!isBack) return;
    this.#onBack();
    const closeTopLayer = this.#layers.pop();
    if (closeTopLayer) closeTopLayer();
    else window.history.back();
  }
}

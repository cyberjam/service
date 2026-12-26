/** 묶인 핀을 눌러 확대한 뒤 뒤로 가기를 누르면 확대하기 직전의 지도로 한 단계씩 돌아간다 */
export class ZoomSteps {
  #app;

  /** 확대하기 직전의 줌과 뒤로 가기 등록을 취소하는 함수. 나중에 확대한 것이 뒤에 있다 */
  #steps = [];

  constructor(app) {
    this.#app = app;
    app.mapView.onZoomEnd(() => this.#releasePassed());
  }

  /** 확대하기 직전에 부른다. 그 뒤에 지도를 끌었어도 뒤로 가면 여기로 돌아온다 */
  add() {
    const { backButton, mapView } = this.#app;
    const { view } = mapView;
    const release = backButton.open(() => {
      this.#steps.pop();
      mapView.showView(view);
    });
    this.#steps.push({ zoom: view.zoom, release });
  }

  /** 지도를 새로 맞추면 그 전의 지도로 돌아갈 이유가 없다 */
  clear() {
    this.#release(this.#steps);
  }

  /** 직접 축소해 이미 그만큼 넓게 보고 있는 단계는 건너뛴다. 공고 상세가 바꾼 줌은 닫을 때 돌아온다 */
  #releasePassed() {
    const { mapView, sheet } = this.#app;
    if (sheet.isOpen) return;
    this.#release(this.#steps.filter(({ zoom }) => zoom >= mapView.zoom));
  }

  #release(steps) {
    steps.forEach(({ release }) => release());
    this.#steps = this.#steps.filter((step) => !steps.includes(step));
  }
}

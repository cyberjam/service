import { formatNumber } from '../domain/korean.js';
import { element, setChildren } from './dom.js';
import { drawOnChange } from './drawOnChange.js';
import { CandidateButton } from './panel/candidateButton.js';
import { describeNearby, describeOverview } from './panel/headline.js';
import { NearbyControls } from './panel/nearbyControls.js';
import { ReplayControls } from './panel/replayControls.js';
import { leadText, summarizeNearby } from './panel/statusText.js';
import { REPLAY_MODE } from './replayMode.js';

/**
 * 화면 아래 현황판.
 * 실종 위치를 지정하기 전에는 신규 공고를, 지정한 뒤에는 인근 공고 수와 다음 행동을 보여 준다.
 */
export class StatusPanel {
  #app;

  #node = document.getElementById('status-panel');

  #updateButton = document.getElementById('update-button');

  #lead = document.getElementById('panel-lead');

  #summary = document.getElementById('panel-summary');

  #title = document.getElementById('panel-title');

  #status = document.getElementById('panel-status');

  #count = document.getElementById('panel-count');

  #searchButton = document.getElementById('start-search');

  #drawHeadline = drawOnChange(({ title, status, count }) => {
    this.#title.textContent = title;
    this.#status.textContent = status;
    setChildren(this.#count, formatNumber(count), element('small', '', '마리'));
  });

  #candidateButton;

  #replayControls;

  #nearbyControls;

  constructor(app) {
    this.#app = app;
    this.#candidateButton = new CandidateButton(app);
    this.#replayControls = new ReplayControls(app);
    this.#nearbyControls = new NearbyControls(app);
    this.#updateButton.addEventListener('click', () =>
      window.location.reload(),
    );
    this.#searchButton.addEventListener('click', () => app.searchBox.focus());
    this.#publishHeight();
  }

  render() {
    this.#updateButton.hidden = !this.#app.hasUpdate;
    this.#candidateButton.render();
    this.#replayControls.render();
    this.#renderIntroduction();
    if (this.#app.state.place) this.#renderNearby();
    else this.#renderOverview();
  }

  /** 안내문과 시작 버튼은 처음 둘러보는 화면에서만 보인다 */
  #renderIntroduction() {
    const { state, replay, coverage } = this.#app;
    const isHidden =
      state.place !== null || replay.mode === REPLAY_MODE.PLAYBACK;
    this.#lead.hidden = isHidden;
    this.#lead.textContent = leadText(coverage);
    this.#searchButton.hidden = isHidden;
  }

  /** 검색 결과는 바뀔 때마다 화면 낭독기로 알리고, 재생 중에 계속 바뀌는 숫자는 알리지 않는다 */
  #renderNearby() {
    const nearby = summarizeNearby(this.#app);
    this.#summary.setAttribute('aria-live', 'polite');
    this.#drawHeadline(describeNearby(nearby));
    this.#nearbyControls.render(nearby);
  }

  #renderOverview() {
    this.#summary.setAttribute('aria-live', 'off');
    this.#drawHeadline(describeOverview(this.#app));
    this.#nearbyControls.hide();
  }

  /** 지도 위의 버튼과 저작권 표시를 현황판 위로 띄울 수 있게 높이를 CSS 변수로 알린다 */
  #publishHeight() {
    const { style } = document.getElementById('app');
    const observer = new ResizeObserver(() =>
      style.setProperty('--panel-height', `${this.#node.offsetHeight}px`),
    );
    observer.observe(this.#node);
  }
}

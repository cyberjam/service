import { formatNumber } from '../domain/korean.js';
import { isMarked } from '../domain/verdict.js';
import { element, setChildren } from './dom.js';
import { drawOnChange } from './drawOnChange.js';
import { describeNearby, describeOverview } from './panel/headline.js';
import { MarkedNotices } from './panel/markedNotices.js';
import { NearbyControls } from './panel/nearbyControls.js';
import { PanelFold } from './panel/panelFold.js';
import { ReplayControls } from './panel/replayControls.js';
import { leadText, summarizeNearby } from './panel/statusText.js';
import { REPLAY_MODE } from './replayMode.js';

/**
 * 화면 아래 현황판.
 * 실종 위치를 지정하기 전에는 신규 공고를, 지정한 뒤에는 인근 공고 수와 다음 행동을 보여 준다.
 */
export class StatusPanel {
  #app;

  #root = document.getElementById('app');

  #node = document.getElementById('status-panel');

  #updateButton = document.getElementById('update-button');

  #lead = document.getElementById('panel-lead');

  #summary = document.getElementById('panel-summary');

  #title = document.getElementById('panel-title');

  #status = document.getElementById('panel-status');

  #count = document.getElementById('panel-count');

  /** 실종 위치를 지정하기 전에만 보이는 재생 버튼과 시작 버튼 */
  #overviewActions = document.getElementById('overview-actions');

  #drawHeadline = drawOnChange((headline) => {
    const { title, status, count, unit, isRemaining = false } = headline;
    this.#title.textContent = title;
    this.#status.textContent = status;
    const remaining = isRemaining && element('span', '', ' 남음');
    setChildren(
      this.#count,
      formatNumber(count),
      element('small', '', unit, remaining),
    );
  });

  #fold = new PanelFold();

  #renderedPlace = null;

  #renderedMarkCount = 0;

  #markedNotices;

  #replayControls;

  #nearbyControls;

  constructor(app) {
    this.#app = app;
    this.#markedNotices = new MarkedNotices(app);
    this.#replayControls = new ReplayControls(app);
    this.#nearbyControls = new NearbyControls(app);
    this.#updateButton.addEventListener('click', () =>
      window.location.reload(),
    );
    document
      .getElementById('start-search')
      .addEventListener('click', () => app.searchBox.focus());
    this.#publishHeight();
  }

  /** 날짜를 골라 보는 동안에는 날짜 막대를 계속 써야 하므로 접지 않는다 */
  fold() {
    if (this.#app.replay.mode !== REPLAY_MODE.PLAYBACK) this.#fold.fold();
  }

  unfold() {
    this.#fold.unfold();
  }

  /** 하단 바에 가리지 않게 지도를 맞추려면 먼저 본래 높이로 되돌려야 한다 */
  restoreDock() {
    this.#fold.restoreDock();
  }

  /** 지도가 멈췄을 때 */
  settle() {
    this.#fold.settle();
  }

  render() {
    this.#root.classList.toggle('has-place', this.#app.state.place !== null);
    this.#unfoldForNews();
    this.#updateButton.hidden = !this.#app.hasUpdate;
    this.#markedNotices.render();
    this.#replayControls.render();
    this.#renderIntroduction();
    if (this.#app.state.place) this.#renderNearby();
    else this.#renderOverview();
  }

  /** 접어 둔 현황판도 실종 위치가 바뀌거나 후보와 보류가 늘면 펼친다. 접혀 있으면 어디에 저장됐는지 알 수 없다 */
  #unfoldForNews() {
    const { place, verdicts } = this.#app.state;
    const markCount = Object.values(verdicts).filter(isMarked).length;
    const isNewPlace = place !== this.#renderedPlace;
    const isNewlyMarked = markCount > this.#renderedMarkCount;
    if (isNewPlace || isNewlyMarked) this.#fold.unfold();
    this.#renderedPlace = place;
    this.#renderedMarkCount = markCount;
  }

  /** 재생 중에도 시작 버튼은 남기고 안내문만 숨긴다 */
  #renderIntroduction() {
    const { state, replay, coverage } = this.#app;
    const hasPlace = state.place !== null;
    this.#overviewActions.hidden = hasPlace;
    this.#lead.hidden = hasPlace || replay.mode === REPLAY_MODE.PLAYBACK;
    this.#lead.textContent = leadText(coverage);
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

  /** 지도 위의 버튼과 출처를 현황판 위로 띄울 수 있게 높이를 CSS 변수로 알린다 */
  #publishHeight() {
    const { style } = this.#root;
    const observer = new ResizeObserver(() =>
      style.setProperty('--panel-height', `${this.#node.offsetHeight}px`),
    );
    observer.observe(this.#node);
  }
}

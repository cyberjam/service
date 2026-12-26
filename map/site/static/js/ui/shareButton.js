import { EVENTS } from '../state/metrics.js';
import { composeShareMessage } from './sheet/noticeText.js';
import { composeMapMessage } from './shareText.js';

/** 카드를 보고 있으면 그 공고를, 아니면 실종 조건이 담긴 현재 주소를 공유한다 */
export class ShareButton {
  #app;

  #node;

  constructor(app, node) {
    this.#app = app;
    this.#node = node;
    node.addEventListener('click', () => this.#share());
  }

  /** 버튼에는 아이콘만 있어, 카드를 열고 닫을 때 화면 낭독기가 읽는 이름을 바꾼다 */
  render() {
    const label = this.#app.sheet.currentNotice ? '공고 공유' : '지도 공유';
    this.#node.setAttribute('aria-label', label);
  }

  /** 공유 기능이 없는 브라우저에서는 같은 글을 복사한다 */
  async #share() {
    this.#app.metrics.track(EVENTS.SHARE);
    const text = this.#composeText();
    try {
      await navigator.share({ text });
    } catch (error) {
      const isCancelled = error.name === 'AbortError';
      if (!isCancelled)
        await this.#app.copy(text, '대화창에 붙여 넣을 메시지를');
    }
  }

  /** 주소를 url 로 따로 넘기면 글을 버리고 주소만 보내는 앱이 있어 글에 붙인다 */
  #composeText() {
    const { sheet, state } = this.#app;
    return sheet.currentNotice
      ? composeShareMessage(sheet.currentNotice)
      : `${composeMapMessage(state)}\n${window.location.href}`;
  }
}

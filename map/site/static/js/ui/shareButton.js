import { describeArea } from '../domain/place.js';
import { EVENTS } from '../state/metrics.js';

const DEFAULT_TITLE = '실종 반려동물 보호소 공고 지도';

/** 실종 조건이 담긴 현재 주소를 공유한다. 공유 기능이 없는 브라우저에서는 링크를 복사한다 */
export class ShareButton {
  #app;

  constructor(app, node) {
    this.#app = app;
    node.addEventListener('click', () => this.#share());
  }

  async #share() {
    this.#app.metrics.track(EVENTS.SHARE);
    const url = window.location.href;
    if (!navigator.share) {
      await this.#copyLink(url);
      return;
    }
    try {
      await navigator.share({ title: this.#title(), url });
    } catch (error) {
      const isCancelled = error.name === 'AbortError';
      if (!isCancelled) await this.#copyLink(url);
    }
  }

  #copyLink(url) {
    return this.#app.copy(url, '링크를');
  }

  #title() {
    const { place, radiusKm } = this.#app.state;
    if (!place) return DEFAULT_TITLE;
    return `${describeArea(place, radiusKm)} 보호소 공고`;
  }
}

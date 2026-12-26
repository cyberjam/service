import { element, setChildren } from '../dom.js';
import { drawOnChange } from '../drawOnChange.js';
import { createBlankFace, createNoticeFace } from '../noticeFace.js';
import { vanishedText } from './statusText.js';

/**
 * '우리 아이 같아요'와 '보류'로 표시한 공고를 다시 여는 버튼.
 * 실종 조건과 무관하게 표시한 공고가 있으면 보인다.
 */
export class MarkedNotices {
  #app;

  #node = document.getElementById('marked-notices');

  #candidateButton = document.getElementById('candidates-button');

  #heldButton = document.getElementById('held-button');

  /** first 는 대표로 사진을 보여 줄 후보. 모두 지도에서 빠졌으면 undefined */
  #drawCandidates = drawOnChange(
    ({ first, totalCount, vanishedCount }) => {
      const face = first ? createNoticeFace(first) : createBlankFace();
      const label = element('b', '', `우리 아이 후보 ${totalCount}마리`);
      if (vanishedCount > 0) {
        const text = vanishedText({ totalCount, vanishedCount });
        label.append(element('small', '', text));
      }
      setChildren(this.#candidateButton, element('span', '', face), label);
    },
    ({ first, totalCount, vanishedCount }) =>
      [first?.id, totalCount, vanishedCount].join(),
  );

  constructor(app) {
    this.#app = app;
    this.#candidateButton.addEventListener('click', () =>
      this.#openCandidates(),
    );
    this.#heldButton.addEventListener('click', () => app.openHeld());
  }

  render() {
    const { finder } = this.#app;
    const candidates = finder.candidates();
    const vanishedCount = finder.vanishedCandidates().length;
    const totalCount = candidates.length + vanishedCount;
    const heldCount = finder.held().length;
    this.#node.hidden = totalCount + heldCount === 0;
    this.#candidateButton.hidden = totalCount === 0;
    if (totalCount > 0) {
      this.#drawCandidates({ first: candidates[0], totalCount, vanishedCount });
    }
    this.#heldButton.hidden = heldCount === 0;
    this.#heldButton.textContent =
      totalCount > 0
        ? `보류 ${heldCount}마리`
        : `보류한 ${heldCount}마리 다시 보기`;
  }

  /** 지도에서 빠진 후보가 있으면 그 상태부터 알린다 */
  #openCandidates() {
    const hasVanished = this.#app.finder.vanishedCandidates().length > 0;
    if (hasVanished) this.#app.openVanishedCandidates();
    else this.#app.openCandidates();
  }
}

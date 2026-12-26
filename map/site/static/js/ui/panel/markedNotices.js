import { element, setChildren } from '../dom.js';
import { drawOnChange } from '../drawOnChange.js';
import { createNoticeFace } from '../noticeFace.js';

const toIds = (notices) => notices.map(({ id }) => id).join();

/**
 * '우리 아이 같아요'와 '보류'로 표시한 공고를 다시 여는 버튼.
 * 실종 조건과 무관하게 표시한 공고가 있으면 보인다.
 */
export class MarkedNotices {
  #app;

  #node = document.getElementById('marked-notices');

  #candidateButton = document.getElementById('candidates-button');

  #heldButton = document.getElementById('held-button');

  #drawCandidates = drawOnChange(
    (candidates) =>
      setChildren(
        this.#candidateButton,
        element('span', '', createNoticeFace(candidates[0])),
        `우리 아이 후보 ${candidates.length}마리`,
      ),
    toIds,
  );

  constructor(app) {
    this.#app = app;
    this.#candidateButton.addEventListener('click', () => app.openCandidates());
    this.#heldButton.addEventListener('click', () => app.openHeld());
  }

  render() {
    const { finder } = this.#app;
    const candidates = finder.candidates();
    const heldCount = finder.held().length;
    this.#node.hidden = candidates.length + heldCount === 0;
    this.#candidateButton.hidden = candidates.length === 0;
    if (candidates.length > 0) this.#drawCandidates(candidates);
    this.#heldButton.hidden = heldCount === 0;
    this.#heldButton.textContent =
      candidates.length > 0
        ? `보류 ${heldCount}마리`
        : `보류한 ${heldCount}마리 다시 보기`;
  }
}

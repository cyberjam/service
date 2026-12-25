import { element, setChildren } from '../dom.js';
import { drawOnChange } from '../drawOnChange.js';
import { icon } from '../icons.js';
import { createNoticeFace } from '../noticeFace.js';

const MAX_FACES = 3;
const ARROW_SIZE = 20;

const toIds = (notices) => notices.map(({ id }) => id).join();

const createFaces = (notices) =>
  element(
    'span',
    'face-stack',
    ...notices.map((notice) => element('span', '', createNoticeFace(notice))),
  );

/** '우리 아이 같아요'로 표시한 공고를 다시 여는 버튼. 실종 위치와 무관하게 후보가 있으면 보인다 */
export class CandidateButton {
  #app;

  #button = document.getElementById('candidates-button');

  #drawContent = drawOnChange(
    (candidates) =>
      setChildren(
        this.#button,
        createFaces(candidates.slice(0, MAX_FACES)),
        element('b', '', `문의 후보 ${candidates.length}마리`),
        icon('next', ARROW_SIZE),
      ),
    toIds,
  );

  constructor(app) {
    this.#app = app;
    this.#button.addEventListener('click', () => app.openCandidates());
  }

  render() {
    const candidates = this.#app.finder.candidates();
    this.#button.hidden = candidates.length === 0;
    this.#drawContent(candidates);
  }
}

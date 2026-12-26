import { VERDICT } from '../../domain/verdict.js';
import { element, setChildren } from '../dom.js';
import { drawOnChange } from '../drawOnChange.js';
import { createBlankFace, createNoticeFace } from '../noticeFace.js';
import { candidateLabel, heldLabel, shortHeldLabel } from './statusText.js';

const countAnswers = (finder, verdict) => ({
  totalCount: finder.countAnswered(verdict),
  vanishedCount: finder.vanished(verdict).length,
});

const createLabel = ({ prefix, text, note }) =>
  element(
    'b',
    '',
    prefix && element('span', 'label-prefix', prefix),
    text,
    note && element('small', '', note),
  );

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
    ({ first, label }) => {
      const face = first ? createNoticeFace(first) : createBlankFace();
      setChildren(
        this.#candidateButton,
        element('span', '', face),
        createLabel(label),
      );
    },
    ({ first, label }) => JSON.stringify([first?.id, label]),
  );

  #drawHeld = drawOnChange((label) =>
    setChildren(this.#heldButton, createLabel(label)),
  );

  constructor(app) {
    this.#app = app;
    this.#candidateButton.addEventListener('click', () =>
      app.openMarked(VERDICT.CANDIDATE),
    );
    this.#heldButton.addEventListener('click', () =>
      app.openMarked(VERDICT.HELD),
    );
  }

  render() {
    const { finder } = this.#app;
    const candidates = countAnswers(finder, VERDICT.CANDIDATE);
    const held = countAnswers(finder, VERDICT.HELD);
    const hasCandidates = candidates.totalCount > 0;
    const hasHeld = held.totalCount > 0;
    this.#node.hidden = !hasCandidates && !hasHeld;
    this.#candidateButton.hidden = !hasCandidates;
    this.#heldButton.hidden = !hasHeld;
    const [first] = finder.answeredWith(VERDICT.CANDIDATE);
    this.#drawCandidates({ first, label: candidateLabel(candidates) });
    this.#drawHeld(hasCandidates ? shortHeldLabel(held) : heldLabel(held));
  }
}

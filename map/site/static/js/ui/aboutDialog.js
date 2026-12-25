import { button, element, externalLink, setChildren } from './dom.js';
import { createAboutSections } from './panel/aboutSections.js';

const createPart = (part) =>
  typeof part === 'string' ? part : externalLink('', part.label, part.href);

const createParagraph = (parts) => element('p', '', ...parts.map(createPart));

const createSection = ({ title, paragraphs }) =>
  element(
    'section',
    '',
    element('h3', '', title),
    ...paragraphs.map(createParagraph),
  );

/** 창을 열면 맨 아래 닫기 버튼 대신 제목에 초점을 두어 처음부터 읽게 한다 */
const createHeading = () => {
  const heading = element('h2', '', '지도 정보');
  heading.tabIndex = -1;
  heading.autofocus = true;
  return heading;
};

/** 지도 정보 창. 데이터 기준, 개인정보, 출처를 안내한다 */
export class AboutDialog {
  #app;

  #dialog = document.getElementById('about-dialog');

  constructor(app) {
    this.#app = app;
    document
      .getElementById('about-button')
      .addEventListener('click', () => this.#open());
    this.#dialog.addEventListener('click', ({ target }) => {
      const isBackdrop = target === this.#dialog;
      if (isBackdrop) this.#dialog.close();
    });
  }

  #open() {
    this.#app.replay.pause();
    setChildren(this.#dialog, this.#createContent());
    this.#dialog.showModal();
    this.#dialog.scrollTop = 0;
  }

  #createContent() {
    return element(
      'div',
      'about',
      createHeading(),
      ...createAboutSections(this.#app).map(createSection),
      button('', '닫기', () => this.#dialog.close()),
    );
  }
}

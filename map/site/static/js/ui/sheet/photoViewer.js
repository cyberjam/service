/** 카드의 사진 영역: 크게 보기, 사진이 없거나 가림 처리한 공고의 안내 */
import { OFFICIAL_LINKS } from '../../config.js';
import { DEADLINE_LEVEL } from '../../domain/protectedNotice.js';
import {
  button,
  element,
  externalLink,
  isActivationKey,
  setChildren,
} from '../dom.js';
import { icon } from '../icons.js';
import { describeDaysLeft } from './noticeText.js';
import { createPhotoMessage } from './photoPage.js';
import { PhotoRoll } from './photoRoll.js';

const CLOSE_ICON_SIZE = 22;

const MISSING_PHOTO_MESSAGE = '사진을 받지 못한 공고예요.';
const GRAPHIC_PHOTO_MESSAGE = '부상·질병이 노출된 사진이에요.';

const DEADLINE_CLASS = {
  [DEADLINE_LEVEL.ENDED]: 'ended',
  [DEADLINE_LEVEL.URGENT]: 'urgent',
  [DEADLINE_LEVEL.NORMAL]: '',
};

const createDeadlineLabel = (notice) => {
  const { level } = notice.deadline();
  const className = `deadline ${DEADLINE_CLASS[level]}`;
  return element('span', className, describeDaysLeft(notice));
};

export class PhotoViewer {
  #notice;

  #isRevealed;

  /** 생성자의 options */
  #options;

  /** 사진이 없거나 가려 둔 동안에는 null */
  #roll = null;

  /**
   * @param {ProtectedNotice} notice
   * @param {object} options
   * @param {boolean} options.isRevealed  가림 처리한 사진을 이미 보기로 했는지
   * @param {() => void} options.onReveal
   * @param {() => void} options.onEnlarge
   * @param {() => void} options.onShrink
   * @param {HTMLElement} options.phoneNumber  사진이 없을 때 안내할 보호소 전화 링크
   */
  constructor(notice, options) {
    this.#notice = notice;
    this.#options = options;
    this.#isRevealed = options.isRevealed;
    this.node = element('div', 'photo-viewer');
    this.node.addEventListener('click', (event) => this.#onClick(event));
    this.#render();
  }

  get isEnlarged() {
    return this.node.classList.contains('enlarged');
  }

  shrink() {
    if (this.isEnlarged) this.#toggleSize();
  }

  /** 이웃한 사진으로 넘긴다 */
  turn(direction) {
    this.#roll?.turn(direction);
  }

  /** 그 방향으로 볼 사진이 남았는지 */
  canTurn(direction) {
    return this.#roll?.canTurn(direction) ?? false;
  }

  #render() {
    setChildren(
      this.node,
      ...this.#createContents(),
      createDeadlineLabel(this.#notice),
    );
  }

  #createContents() {
    const { hasPhoto, hasGraphicPhoto } = this.#notice;
    if (!hasPhoto) return [this.#createMissingPhotoMessage()];
    if (hasGraphicPhoto && !this.#isRevealed) {
      const revealButton = button('', '사진 보기', () => this.#reveal());
      return [createPhotoMessage(GRAPHIC_PHOTO_MESSAGE, revealButton)];
    }
    return this.#createGallery();
  }

  /** 공공데이터에서 빠진 사진이 공식 사이트에는 있는 경우가 있다 */
  #createMissingPhotoMessage() {
    const officialLink = externalLink(
      '',
      '공식 사이트에서 사진 확인',
      OFFICIAL_LINKS.notice(this.#notice.id),
    );
    const { phoneNumber } = this.#options;
    return createPhotoMessage(MISSING_PHOTO_MESSAGE, officialLink, phoneNumber);
  }

  #reveal() {
    this.#isRevealed = true;
    this.#options.onReveal();
    this.#render();
  }

  #createGallery() {
    this.#roll = new PhotoRoll(this.#notice, () =>
      this.node.classList.add('zoomable'),
    );
    this.#roll.images.forEach((image) => this.#makeZoomable(image));
    this.#labelImages();
    const closeMark = element(
      'span',
      'close-mark',
      icon('close', CLOSE_ICON_SIZE),
    );
    return [this.#roll.node, closeMark, this.#roll.pageButton];
  }

  /** 키보드로도 크게 볼 수 있게 사진에 버튼 역할을 준다 */
  #makeZoomable(image) {
    image.setAttribute('role', 'button');
    image.setAttribute('tabindex', '0');
    image.addEventListener('keydown', (event) => {
      if (!isActivationKey(event)) return;
      event.preventDefault();
      this.#toggleSize();
    });
  }

  #onClick({ target }) {
    const isPhotoArea = this.#roll !== null && !target.closest('button');
    if (isPhotoArea) this.#toggleSize();
  }

  #toggleSize() {
    this.node.classList.toggle('enlarged');
    this.#roll.realign();
    this.#labelImages();
    if (this.isEnlarged) this.#options.onEnlarge();
    else this.#options.onShrink();
  }

  #labelImages() {
    const label = this.isEnlarged
      ? '사진 닫기'
      : `${this.#notice.breedLabel} 사진 크게 보기`;
    this.#roll.images.forEach((image) =>
      image.setAttribute('aria-label', label),
    );
  }
}

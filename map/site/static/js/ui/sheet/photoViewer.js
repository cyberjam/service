/** 카드의 사진 영역: 크게 보기, 사진이 없거나 가림 처리한 공고의 안내 */
import { DEADLINE_LEVEL } from '../../domain/protectedNotice.js';
import { button, element, isActivationKey, setChildren } from '../dom.js';
import { icon } from '../icons.js';
import { describeDaysLeft } from './noticeText.js';
import { createPhotoMessage } from './photoPage.js';
import { PhotoRoll } from './photoRoll.js';

const CLOSE_ICON_SIZE = 22;

const MISSING_PHOTO_MESSAGE =
  '사진을 불러올 수 없는 공고예요. 외형은 보호소에 문의하세요.';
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

  #onReveal;

  #phoneNumber;

  /** 사진이 없거나 가려 둔 동안에는 null */
  #roll = null;

  /**
   * @param {ProtectedNotice} notice
   * @param {object} options
   * @param {boolean} options.isRevealed  가림 처리한 사진을 이미 보기로 했는지
   * @param {() => void} options.onReveal
   * @param {HTMLElement} options.phoneNumber  사진이 없을 때 안내할 보호소 전화 링크
   */
  constructor(notice, { isRevealed, onReveal, phoneNumber }) {
    this.#notice = notice;
    this.#isRevealed = isRevealed;
    this.#onReveal = onReveal;
    this.#phoneNumber = phoneNumber;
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
    if (!hasPhoto) {
      return [createPhotoMessage(MISSING_PHOTO_MESSAGE, this.#phoneNumber)];
    }
    if (hasGraphicPhoto && !this.#isRevealed) {
      const revealButton = button('', '사진 보기', () => this.#reveal());
      return [createPhotoMessage(GRAPHIC_PHOTO_MESSAGE, revealButton)];
    }
    return this.#createGallery();
  }

  #reveal() {
    this.#isRevealed = true;
    this.#onReveal();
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

/** 사진 한 장의 영역. 로딩 문구와 실패했을 때의 재시도를 함께 처리한다 */
import { button, element, setChildren } from '../dom.js';

/** 사진 대신 표시하는 안내. 할 수 있는 동작이 있으면 버튼이나 링크를 함께 넣는다 */
export const createPhotoMessage = (text, ...actions) =>
  element('div', 'photo-message', element('p', '', text), ...actions);

/** 다음에 볼 공고의 첫 사진을 미리 요청해 캐시에 둔다 */
export const preloadPhoto = (notice) => {
  if (!notice.isPhotoHidden) new Image().src = notice.photoList[0].url;
};

const createImage = ({ width, height }, description) => {
  const image = new Image(width, height);
  image.alt = description;
  image.decoding = 'async';
  image.draggable = false;
  return image;
};

/** complete 는 요청이 실패한 뒤에도 true 라서 크기까지 확인한다 */
const isLoaded = ({ complete, naturalWidth }) => complete && naturalWidth > 0;

export class PhotoPage {
  #url;

  #onLoad;

  /** 받는 중이거나 이미 받았는지. 실패하면 false 로 돌아간다 */
  #isRequested = false;

  /**
   * @param {{ url: string, width: number, height: number }} photo
   * @param {string} description  '믹스견 사진'
   * @param {() => void} onLoad
   */
  constructor(photo, description, onLoad) {
    this.node = element('div', 'photo-page');
    this.image = createImage(photo, description);
    this.#url = photo.url;
    this.#onLoad = onLoad;
  }

  /** 사진을 받아 표시한다. 전에 실패했으면 다시 받고, 받는 중이거나 이미 받았으면 그대로 둔다 */
  async load() {
    if (this.#isRequested) return;
    this.#isRequested = true;
    try {
      await this.#fetchImage();
      setChildren(this.node, this.image);
      this.#onLoad();
    } catch {
      this.#isRequested = false;
      this.#showFailure();
    }
  }

  /** 캐시된 사진은 로딩 문구가 깜박이지 않게 바로 표시한다 */
  async #fetchImage() {
    this.image.src = this.#url;
    if (isLoaded(this.image)) return;
    setChildren(this.node, createPhotoMessage('사진 로딩 중…'));
    await this.image.decode();
  }

  #showFailure() {
    const retryButton = button('', '다시 시도', () => this.load());
    const message = '사진을 불러오지 못했어요.';
    setChildren(this.node, createPhotoMessage(message, retryButton));
  }
}

/** 공고 사진을 좌우로 넘겨 보는 영역 */
import { DIRECTION } from '../../domain/reviewSession.js';
import { button, element, prefersReducedMotion } from '../dom.js';
import { PhotoPage } from './photoPage.js';

/** 공고에 이만큼 머물렀을 때만 둘째 사진을 요청한다. 빠르게 넘긴 공고에는 요청하지 않는다 */
const LOAD_AHEAD_DELAY_MS = 500;

/** 남은 스크롤이 이보다 짧으면 끝까지 넘긴 것으로 본다 */
const SCROLL_TOLERANCE_PX = 8;

const PASSIVE = { passive: true };

export class PhotoRoll {
  #pages;

  #pageIndex = 0;

  /**
   * @param {ProtectedNotice} notice
   * @param {() => void} onLoad  사진이 로드될 때마다 호출한다
   */
  constructor({ photoList, breedLabel }, onLoad) {
    this.#pages = photoList.map(
      (photo) => new PhotoPage(photo, `${breedLabel} 사진`, onLoad),
    );
    this.node = element(
      'div',
      'photo-roll',
      ...this.#pages.map(({ node }) => node),
    );
    /** 현재 순번을 표시하고 다음 사진으로 넘기는 버튼. 한 장이면 null */
    this.pageButton = null;
    if (this.#pages.length > 1) this.#enablePaging();
    this.#loadFirstPhoto();
  }

  get images() {
    return this.#pages.map(({ image }) => image);
  }

  /** 이웃한 사진으로 넘긴다. 그 방향에 사진이 없으면 그대로 둔다 */
  turn(direction) {
    const index = this.#pageIndex + direction;
    if (this.#pages[index]) this.#scrollTo(index);
  }

  /** 그 방향으로 볼 사진이 남았는지. 스크롤 중인 사진도 남은 것으로 본다 */
  canTurn(direction) {
    const { scrollLeft, scrollWidth, clientWidth } = this.node;
    const remainingWidth =
      direction === DIRECTION.NEXT
        ? scrollWidth - clientWidth - scrollLeft
        : scrollLeft;
    return remainingWidth > SCROLL_TOLERANCE_PX;
  }

  /** 너비가 바뀐 뒤, 보던 사진에 스크롤 위치를 다시 맞춘다 */
  realign() {
    this.node.scrollLeft = this.#pageIndex * this.node.clientWidth;
  }

  #enablePaging() {
    this.pageButton = button('page-button', '', () => this.#showNextPhoto());
    this.#labelPageButton();
    const loadNext = () => this.#loadNextPhoto();
    this.node.addEventListener('pointerdown', loadNext, PASSIVE);
    this.node.addEventListener('scroll', () => this.#onScroll(), PASSIVE);
  }

  async #loadFirstPhoto() {
    await this.#pages[0].load();
    setTimeout(() => {
      if (this.node.isConnected) this.#loadNextPhoto();
    }, LOAD_AHEAD_DELAY_MS);
  }

  /**
   * 넘기기 전에 다음 사진을 요청한다. 보고 있는 사진까지 다시 요청하면
   * '다시 시도'를 터치하는 사이에 버튼이 로딩 문구로 바뀌어, 터치가 크게 보기로 처리된다.
   */
  #loadNextPhoto() {
    this.#pages[this.#pageIndex + 1]?.load();
  }

  #showNextPhoto() {
    this.#scrollTo((this.#pageIndex + 1) % this.#pages.length);
  }

  /** 스크롤 중에 지나는 사진이 비어 보이지 않도록 모두 요청한다 */
  #scrollTo(index) {
    this.#pages.forEach((page) => page.load());
    this.node.scrollTo({
      left: index * this.node.clientWidth,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }

  /** 스크롤하는 동안 계속 호출되므로 사진이 바뀌었을 때만 처리한다 */
  #onScroll() {
    const { scrollLeft, clientWidth } = this.node;
    // 숨겨진 동안에는 너비가 0 이라 순번을 계산할 수 없다
    const pageIndex = Math.round(scrollLeft / clientWidth) || 0;
    if (pageIndex === this.#pageIndex) return;
    this.#pageIndex = pageIndex;
    this.#labelPageButton();
    this.#pages[pageIndex].load();
    this.#loadNextPhoto();
  }

  #labelPageButton() {
    const position = this.#pageIndex + 1;
    const total = this.#pages.length;
    this.pageButton.textContent = `사진 ${position}/${total}`;
    this.pageButton.setAttribute(
      'aria-label',
      `사진 ${total}장 중 ${position}번째, 다른 사진 보기`,
    );
  }
}

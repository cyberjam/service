/** 공고 카드와 대응 방법을 보여 주는 상세 화면 */
import { DIRECTION, ReviewSession } from '../../domain/reviewSession.js';
import { VERDICT } from '../../domain/verdict.js';
import { button, element, setChildren } from '../dom.js';
import { icon } from '../icons.js';
import { createPhoneNumber } from './callBox.js';
import { createGuide } from './guide.js';
import { createNoticeCard } from './noticeCard.js';
import { centerCurrentThumb, createNoticeStrip } from './noticeStrip.js';
import { preloadPhoto } from './photoPage.js';
import { PhotoViewer } from './photoViewer.js';
import { listenToSwipe } from './swipe.js';

const CLOSE_ICON_SIZE = 22;

/** 카드를 열 때 지도의 최소 줌. 실종 위치가 있으면 동네를 알아볼 수 있게 더 확대한다 */
const CARD_MIN_ZOOM = { OVERVIEW: 10, SEARCHING: 12.5 };
const GUIDE_ZOOM = 11;

const ANSWERED_MESSAGE = {
  [VERDICT.REJECTED]: '지도에서 제외했어요',
  [VERDICT.HELD]: '보류로 표시했어요',
};

const ARROW_KEY_DIRECTION = {
  ArrowLeft: DIRECTION.PREVIOUS,
  ArrowRight: DIRECTION.NEXT,
};
/** 방향키에 고유한 동작이 있는 요소. 지도에서는 방향키로 화면을 이동한다 */
const ARROW_KEY_USERS = 'input, select, textarea, #map';

/** 자체 스크롤이 있거나 버튼을 연속으로 누르는 영역. 스와이프로 공고를 넘기지 않는다 */
const SWIPE_EXCLUDED = '.thumbs, .sheet-footer, .photo-viewer.enlarged';

/** Alt+← 처럼 브라우저가 쓰는 단축키인지 */
const isShortcut = ({ altKey, ctrlKey, metaKey }) =>
  altKey || ctrlKey || metaKey;

export class Sheet {
  #app;

  #node;

  /** 확인 중인 목록. 대응 방법만 열었으면 null */
  #session = null;

  #endsWithGuide = false;

  /** 보고 있는 카드의 사진. 카드가 아니면 null */
  #photoViewer = null;

  /** 뒤로 가기로 닫는 화면의 등록을 취소하는 함수. 열려 있지 않으면 null */
  #releaseSheet = null;

  #releasePhoto = null;

  /** 가림 처리한 사진을 보기로 한 공고. 카드를 다시 열어도 가리지 않는다 */
  #revealedNoticeIds = new Set();

  #returnFocusTo = null;

  #wasPlaceInView = false;

  constructor(app, node) {
    this.#app = app;
    this.#node = node;
    listenToSwipe(node, {
      allowedDirections: (target) => this.#swipeDirections(target),
      onSwipe: (direction) => this.#step(direction),
    });
    window.addEventListener('keydown', (event) => this.#onKeyDown(event));
  }

  get isOpen() {
    return !this.#node.hidden;
  }

  /** 카드로 보고 있는 공고. 닫혀 있거나 대응 방법을 보고 있으면 null */
  get currentNotice() {
    return this.#photoViewer ? this.#session.current : null;
  }

  /**
   * 공고를 한 건씩 확인하는 카드를 연다. 볼 공고가 없으면 대응 방법을 연다.
   * @param {ProtectedNotice[]} notices
   * @param {string} title  '거리순', '우리 아이 후보'
   * @param {object} [options]
   * @param {boolean} [options.endsWithGuide]  다 확인하면 닫지 않고 대응 방법으로 이어간다
   */
  openReview(notices, title, { endsWithGuide = false } = {}) {
    if (notices.length === 0) {
      this.openGuide();
      return;
    }
    this.#open();
    const verdictOf = (notice) => this.#app.finder.verdictOf(notice);
    this.#session = new ReviewSession(notices, title, verdictOf);
    this.#endsWithGuide = endsWithGuide;
    this.#showCard();
  }

  openGuide() {
    this.#open();
    this.#session = null;
    this.#showGuide();
  }

  /** 날짜가 바뀌었을 때 보고 있던 내용을 다시 그린다 */
  refresh() {
    if (!this.isOpen) return;
    if (this.currentNotice) this.#showCard();
    else this.#showGuide();
  }

  close() {
    if (!this.isOpen) return;
    this.#session = null;
    this.#photoViewer = null;
    this.#releasePhotoLayer();
    this.#releaseSheet();
    this.#releaseSheet = null;
    this.#node.hidden = true;
    this.#root.classList.remove('sheet-open');
    this.#app.pins.clearSelection();
    this.#app.renderPins({ pop: false });
    this.#app.shareButton.render();
    this.#returnToSearchArea();
    this.#restoreFocus();
  }

  get #root() {
    return this.#node.closest('#app');
  }

  #open() {
    const { backButton, mapView, replay, state } = this.#app;
    replay.end();
    this.#releaseSheet ??= backButton.open(() => this.close());
    this.#returnFocusTo ??= document.activeElement;
    this.#wasPlaceInView =
      Boolean(state.place) && mapView.contains(state.place);
    this.#root.classList.add('sheet-open');
    this.#node.hidden = false;
  }

  /** 카드를 보는 동안 지도가 이동해 실종 위치가 보이지 않게 됐으면 검색 범위로 돌아간다 */
  #returnToSearchArea() {
    const { mapView, state } = this.#app;
    if (!this.#wasPlaceInView || !state.place) return;
    if (!mapView.isUncovered(state.place)) this.#app.flyToSearchArea();
  }

  #restoreFocus() {
    const target = this.#returnFocusTo;
    this.#returnFocusTo = null;
    const canFocus = target?.isConnected && target !== document.body;
    if (canFocus) target.focus({ preventScroll: true });
  }

  // ── 그리기 ─────────────────────────────────────────────

  #showCard() {
    const session = this.#session;
    const { current: notice, upcoming } = session;
    this.#photoViewer = this.#createPhotoViewer(notice);
    const { title, body, footer } = createNoticeCard(this.#app, session, {
      photo: this.#photoViewer.node,
      onAnswer: (verdict) => this.#answer(verdict),
      onNext: () => this.#showNext(),
    });
    const strip =
      session.total > 1 &&
      createNoticeStrip(session, (index) => this.#moveTo(index));
    this.#fill(title, strip, body, footer);
    if (strip) centerCurrentThumb(strip);
    this.#showOnMap(notice);
    this.#app.markSeen(notice);
    if (upcoming) preloadPhoto(upcoming);
  }

  #createPhotoViewer(notice) {
    this.#releasePhotoLayer();
    return new PhotoViewer(notice, {
      isRevealed: this.#revealedNoticeIds.has(notice.id),
      onReveal: () => this.#revealedNoticeIds.add(notice.id),
      onEnlarge: () => this.#openPhotoLayer(),
      onShrink: () => this.#releasePhotoLayer(),
      phoneNumber: createPhoneNumber(this.#app, notice),
    });
  }

  /** 크게 본 사진에서 뒤로 가면 카드는 두고 사진만 닫는다 */
  #openPhotoLayer() {
    const { backButton } = this.#app;
    this.#releasePhoto = backButton.open(() => this.#photoViewer.shrink());
  }

  #releasePhotoLayer() {
    this.#releasePhoto?.();
    this.#releasePhoto = null;
  }

  #showGuide() {
    this.#photoViewer = null;
    this.#releasePhotoLayer();
    const { mapView, pins, state } = this.#app;
    const { title, body } = createGuide(this.#app);
    this.#fill([title], body);
    pins.clearSelection();
    this.#app.renderPins({ pop: false });
    if (state.place) mapView.focusOn(state.place, { zoom: GUIDE_ZOOM });
  }

  /**
   * 머리글과 내용을 채운다. 스크린 리더가 바뀐 내용을 읽도록 제목에 포커스를 둔다.
   * @param {Array<Node|string>} title  h2 에 넣을 내용
   * @param {...(HTMLElement|false)} contents  머리글 아래에 차례로 놓을 내용
   */
  #fill(title, ...contents) {
    const heading = element('h2', '', ...title);
    heading.tabIndex = -1;
    setChildren(this.#node, this.#createHeader(heading), ...contents);
    this.#app.shareButton.render();
    heading.focus({ preventScroll: true });
  }

  #createHeader(heading) {
    const closeIcon = icon('close', CLOSE_ICON_SIZE);
    const closeButton = button('icon-button', closeIcon, () => this.close());
    closeButton.setAttribute('aria-label', '닫기');
    const undoButton =
      this.#session?.canUndo && button('undo', '되돌리기', () => this.#undo());
    return element('div', 'sheet-header', heading, undoButton, closeButton);
  }

  #showOnMap(notice) {
    const { mapView, pins, state } = this.#app;
    const { OVERVIEW, SEARCHING } = CARD_MIN_ZOOM;
    pins.select(notice);
    this.#app.renderPins({ pop: false });
    mapView.focusOn(notice, { minZoom: state.place ? SEARCHING : OVERVIEW });
  }

  // ── 응답과 이동 ────────────────────────────────────────

  #answer(verdict) {
    const { current: notice } = this.#session;
    const previousVerdict = this.#app.finder.verdictOf(notice);
    this.#session.recordAnswer(previousVerdict);
    this.#app.answer(notice, verdict);
    if (verdict === VERDICT.CANDIDATE) {
      this.#showCallBox();
      return;
    }
    this.#showNext();
    if (this.isOpen) return;
    this.#app.toast(ANSWERED_MESSAGE[verdict], {
      label: '되돌리기',
      onSelect: () => this.#app.restoreVerdict(notice, previousVerdict),
    });
  }

  /** 같은 카드 맨 위에 보호소 연락처를 보여 준다 */
  #showCallBox() {
    this.#showCard();
    this.#node.querySelector('.call-box').focus({ preventScroll: true });
  }

  #showNext() {
    if (this.#session.advance()) this.#showCard();
    else if (this.#endsWithGuide) this.#showGuide();
    else this.close();
  }

  #undo() {
    const { notice, previousVerdict } = this.#session.undo();
    this.#app.restoreVerdict(notice, previousVerdict);
    this.#showCard();
  }

  /** 응답하지 않고 이웃한 공고를 본다. 스와이프하는 사이에 카드가 닫혔으면 넘기지 않는다 */
  #step(direction) {
    if (!this.currentNotice) return;
    this.#moveTo(this.#session.step(direction));
  }

  /** @param {number|null} index  옮길 순번. 넘길 공고가 없으면 null */
  #moveTo(index) {
    const { index: currentIndex } = this.#session;
    if (index === null || index === currentIndex) return;
    this.#session.moveTo(index);
    this.#showCard();
    const slideClass = index > currentIndex ? 'from-right' : 'from-left';
    this.#node.querySelector('.sheet-body').classList.add(slideClass);
  }

  // ── 스와이프와 키보드 ──────────────────────────────────

  /** 사진 위에서는 볼 사진이 남은 방향을 제외한다. 그 방향으로는 공고 대신 사진이 넘어간다 */
  #swipeDirections(target) {
    if (!this.currentNotice || target.closest(SWIPE_EXCLUDED)) return [];
    const directions = Object.values(DIRECTION);
    if (!target.closest('.photo-roll')) return directions;
    return directions.filter(
      (direction) => !this.#photoViewer.canTurn(direction),
    );
  }

  #onKeyDown(event) {
    const isDialogOpen = document.querySelector('dialog[open]') !== null;
    if (!this.isOpen || isDialogOpen || isShortcut(event)) return;
    if (event.key === 'Escape') this.#leave();
    if (event.key in ARROW_KEY_DIRECTION) this.#onArrowKey(event);
  }

  /** 사진을 크게 보고 있으면 사진만 닫는다 */
  #leave() {
    if (this.#photoViewer?.isEnlarged) this.#photoViewer.shrink();
    else this.close();
  }

  #onArrowKey(event) {
    const isUsedElsewhere = document.activeElement?.closest(ARROW_KEY_USERS);
    if (!this.currentNotice || isUsedElsewhere) return;
    const direction = ARROW_KEY_DIRECTION[event.key];
    if (this.#photoViewer.isEnlarged) {
      event.preventDefault();
      this.#photoViewer.turn(direction);
    } else if (this.#session.total > 1) {
      event.preventDefault();
      this.#step(direction);
    }
  }
}

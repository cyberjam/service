/** 공고 카드와 대응 방법을 보여 주는 상세 화면 */
import { DIRECTION, ReviewSession } from '../../domain/reviewSession.js';
import { VERDICT } from '../../domain/verdict.js';
import { button, element, setChildren } from '../dom.js';
import { icon } from '../icons.js';
import {
  isPageZoomed,
  keepZoomedTouchFromMap,
  watchPageZoom,
} from '../pageZoom.js';
import { createPhoneNumber } from './callBox.js';
import { blockCoveredPage } from './coveredPage.js';
import { createGuide } from './guide.js';
import { createNoticeCard } from './noticeCard.js';
import { centerCurrentThumb, createNoticeStrip } from './noticeStrip.js';
import { describeLastNotice } from './noticeText.js';
import { preloadPhoto } from './photoPage.js';
import { PhotoViewer } from './photoViewer.js';
import { listenToPullDown } from './pullDown.js';
import { listenToSwipe } from './swipe.js';
import { createVanishedNotices } from './vanishedNotices.js';

const CLOSE_ICON_SIZE = 22;

/** 카드를 열 때 지도의 최소 줌. 실종 위치가 있으면 동네를 알아볼 수 있게 더 확대한다 */
const CARD_MIN_ZOOM = { OVERVIEW: 10, SEARCHING: 12.5 };
const GUIDE_ZOOM = 11;

const ANSWERED_MESSAGE = {
  [VERDICT.REJECTED]: '지도에서 제외했어요',
  [VERDICT.HELD]: '보류로 표시했어요',
};

const RETURN_MESSAGE = '답하지 않은 공고를 다시 보여 드려요';

const ARROW_KEY_DIRECTION = {
  ArrowLeft: DIRECTION.PREVIOUS,
  ArrowRight: DIRECTION.NEXT,
};
/** 방향키에 고유한 동작이 있는 요소. 지도에서는 방향키로 화면을 이동한다 */
const ARROW_KEY_USERS = 'input, select, textarea, #map';

/** 카드가 바뀐 직후에는 이 안의 탭을 모두 무시한다. 보지 않은 공고에 응답하는 것을 막는다 */
const ANSWER_BUTTONS = '.sheet-footer';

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

  /** 카드를 보여 줄 때마다 호출한다 */
  #onView;

  /** 지금 보고 있는 내용을 다시 그리는 함수 */
  #redraw;

  /** 보고 있는 카드의 사진. 카드가 아니면 null */
  #photoViewer = null;

  /** 뒤로 가기로 닫는 화면의 등록을 취소하는 함수. 열려 있지 않으면 null */
  #releaseSheet = null;

  /** 크게 본 사진의 뒤로 가기 등록과 화면 가림을 취소하는 함수. 크게 보고 있지 않으면 null */
  #releasePhoto = null;

  /** 손가락으로 내리던 카드나 사진을 제자리에 두는 함수 */
  #cancelPull;

  /** 가림 처리한 사진을 보기로 한 공고. 카드를 다시 열어도 가리지 않는다 */
  #revealedNoticeIds = new Set();

  #returnFocusTo = null;

  /** 공고 상세를 열기 직전의 지도. 닫으면 여기로 돌아간다 */
  #viewBefore = null;

  constructor(app, node) {
    this.#app = app;
    this.#node = node;
    listenToSwipe(node, {
      allowedDirections: (target) => this.#swipeDirections(target),
      scrollsSideways: (target) => target.closest('.photo-roll') !== null,
      onSwipe: (direction) => this.#step(direction),
    });
    this.#cancelPull = listenToPullDown(node, {
      findSurface: (target) => this.#findPullSurface(target),
      onClose: (surface) => this.#closePulled(surface),
    });
    keepZoomedTouchFromMap(node);
    watchPageZoom((isZoomed) =>
      this.#root.classList.toggle('page-zoomed', isZoomed),
    );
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
   * @param {object} [options]  startIndex, newCount, isRejectedList 는 ReviewSession 에 전달한다
   * @param {boolean} [options.endsWithGuide]  다 확인하면 닫지 않고 대응 방법으로 이어간다
   * @param {(session: ReviewSession) => void} [options.onView]  카드를 보여 줄 때마다 호출한다
   */
  openReview(
    notices,
    title,
    { endsWithGuide = false, onView = () => {}, ...listOptions } = {},
  ) {
    if (notices.length === 0) {
      this.openGuide();
      return;
    }
    this.#open();
    const verdictOf = (notice) => this.#app.finder.verdictOf(notice);
    const options = { title, verdictOf, ...listOptions };
    this.#session = new ReviewSession(notices, options);
    this.#endsWithGuide = endsWithGuide;
    this.#onView = onView;
    this.#showCard();
  }

  openGuide() {
    this.#open();
    this.#session = null;
    this.#showGuide();
  }

  /** 그 응답을 한 뒤 지도에서 빠진 공고의 상태를 보여 준다 */
  openVanished(verdict) {
    this.#open();
    this.#session = null;
    this.#showVanished(verdict);
  }

  /** 날짜나 응답이 바뀌었을 때 보고 있던 내용을 다시 그린다 */
  refresh() {
    if (this.isOpen) this.#redraw();
  }

  close() {
    if (!this.isOpen) return;
    this.#session = null;
    this.#photoViewer = null;
    this.#resetView();
    this.#releaseSheet();
    this.#releaseSheet = null;
    this.#node.hidden = true;
    this.#root.classList.remove('sheet-open');
    this.#app.doubleTapGuard.start();
    this.#app.pins.clearSelection();
    this.#app.renderPins({ pop: false });
    this.#app.shareButton.render();
    this.#restoreMap();
    this.#restoreFocus();
  }

  get #root() {
    return this.#node.closest('#app');
  }

  #open() {
    const { backButton, mapView, replay } = this.#app;
    replay.end();
    this.#releaseSheet ??= backButton.open(() => this.close());
    this.#returnFocusTo ??= document.activeElement;
    // 공고 상세를 연 채 지도를 옮겨 다른 핀을 누르면, 닫을 때 그 옮긴 지도로 돌아간다
    if (!this.isOpen || !mapView.isFocused) this.#viewBefore = mapView.view;
    this.#root.classList.add('sheet-open');
    this.#node.hidden = false;
  }

  /** 사용자가 그사이 지도를 직접 움직였으면 그대로 둔다 */
  #restoreMap() {
    const { mapView } = this.#app;
    if (mapView.isFocused) mapView.showView(this.#viewBefore);
  }

  #restoreFocus() {
    const target = this.#returnFocusTo;
    this.#returnFocusTo = null;
    const canFocus = target?.isConnected && target !== document.body;
    if (canFocus) target.focus({ preventScroll: true });
  }

  // ── 그리기 ─────────────────────────────────────────────

  #showCard() {
    this.#drawCard();
    const { current: notice, upcoming } = this.#session;
    this.#showOnMap(notice);
    this.#app.markSeen(notice);
    this.#onView(this.#session);
    if (upcoming) preloadPhoto(upcoming);
  }

  /** 카드의 내용만 그린다. 확인한 기록까지 저장하면 다른 탭에서 방금 한 응답을 덮어쓸 수 있다 */
  #drawCard() {
    this.#redraw = () => this.#drawCard();
    const session = this.#session;
    this.#photoViewer = this.#createPhotoViewer(session.current);
    const { title, body, footer } = createNoticeCard(this.#app, session, {
      photo: this.#photoViewer.node,
      onAnswer: (verdict) => this.#answer(verdict),
      onNext: () => this.#showNext(),
      onRestore: () => this.#restoreRejected(),
    });
    const strip =
      session.total > 1 &&
      createNoticeStrip(session, (index) => this.#moveTo(index));
    this.#fill(title, strip, body, footer);
    if (strip) centerCurrentThumb(strip);
  }

  #createPhotoViewer(notice) {
    this.#resetView();
    return new PhotoViewer(notice, {
      isRevealed: this.#revealedNoticeIds.has(notice.id),
      onReveal: () => this.#onReveal(notice),
      onEnlarge: () => this.#openPhotoLayer(),
      onShrink: () => this.#closePhotoLayer(),
      phoneNumber: createPhoneNumber(this.#app, notice),
    });
  }

  /** '사진 보기'를 두 번 탭해도 그 자리에 나타난 사진이 커지지 않게 한다 */
  #onReveal({ id }) {
    this.#revealedNoticeIds.add(id);
    this.#app.doubleTapGuard.start();
  }

  /** 크게 본 사진에서 뒤로 가면 카드는 두고 사진만 닫는다 */
  #openPhotoLayer() {
    const { backButton, doubleTapGuard } = this.#app;
    const releaseBack = backButton.open(() => this.#photoViewer.shrink());
    const unblock = blockCoveredPage(this.#photoViewer.node, this.#root);
    this.#releasePhoto = () => {
      releaseBack();
      unblock();
    };
    doubleTapGuard.start();
  }

  #closePhotoLayer() {
    this.#resetView();
    this.#app.doubleTapGuard.start();
  }

  /** 내리던 화면을 제자리에 두고, 사진을 크게 보느라 바꾼 것을 되돌린다. 내용을 바꾸거나 닫을 때 호출한다 */
  #resetView() {
    this.#cancelPull();
    this.#releasePhoto?.();
    this.#releasePhoto = null;
  }

  #showGuide() {
    this.#redraw = () => this.#showGuide();
    const { mapView, state } = this.#app;
    this.#showPage(createGuide(this.#app));
    if (state.place) mapView.focusOn(state.place, { zoom: GUIDE_ZOOM });
  }

  /** 지울 공고가 더 없으면 닫는다 */
  #showVanished(verdict) {
    this.#redraw = () => this.#showVanished(verdict);
    if (this.#app.finder.vanished(verdict).length === 0) this.close();
    else this.#showPage(createVanishedNotices(this.#app, verdict));
  }

  /** 공고 카드가 아닌 화면을 보여 준다 */
  #showPage({ title, body }) {
    this.#photoViewer = null;
    this.#resetView();
    this.#fill([title], body);
    this.#app.pins.clearSelection();
    this.#app.renderPins({ pop: false });
  }

  /**
   * 머리글과 내용을 맨 위부터 보여 준다. 스크린 리더가 바뀐 내용을 읽도록 제목에 포커스를 둔다.
   * @param {Array<Node|string>} title  h2 에 넣을 내용
   * @param {...(HTMLElement|false)} contents  머리글 아래에 차례로 놓을 내용
   */
  #fill(title, ...contents) {
    const heading = element('h2', '', ...title);
    heading.tabIndex = -1;
    setChildren(this.#node, this.#createHeader(heading), ...contents);
    this.#node.scrollTop = 0;
    this.#app.doubleTapGuard.start(ANSWER_BUTTONS);
    this.#app.shareButton.render();
    heading.focus({ preventScroll: true });
  }

  #createHeader(heading) {
    const closeIcon = icon('close', CLOSE_ICON_SIZE);
    const closeButton = button('icon-button', closeIcon, () => this.close());
    closeButton.setAttribute('aria-label', '닫기');
    const undoButton =
      this.#session?.canUndo && button('undo', '되돌리기', () => this.#undo());
    const titleLine = element('div', 'title-line', heading, undoButton);
    return element('div', 'sheet-header', titleLine, closeButton);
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

  /** 제외를 취소한 공고에 바로 응답할 수 있게 카드를 그대로 둔다 */
  #restoreRejected() {
    const { current: notice } = this.#session;
    this.#session.recordAnswer(VERDICT.REJECTED);
    this.#app.restoreVerdict(notice, undefined);
    this.#showCard();
  }

  /** 같은 카드 맨 위에 보호소 연락처를 보여 준다. 작은 화면에서는 머리글을 지나 연락처까지 스크롤한다 */
  #showCallBox() {
    this.#showCard();
    const callBox = this.#node.querySelector('.call-box');
    this.#node.scrollTop = callBox.offsetTop;
    callBox.focus({ preventScroll: true });
  }

  #showNext() {
    const { index: previousIndex } = this.#session;
    if (this.#session.advance()) this.#showAdvanced(previousIndex);
    else if (this.#endsWithGuide) this.#showGuide();
    else this.close();
  }

  /** 끝까지 보고 앞의 공고로 돌아갈 때는 이유를 알린다 */
  #showAdvanced(previousIndex) {
    this.#slideCardIn(previousIndex);
    if (this.#session.index < previousIndex) this.#app.toast(RETURN_MESSAGE);
  }

  #undo() {
    const { index: previousIndex } = this.#session;
    const { notice, previousVerdict } = this.#session.undo();
    this.#app.restoreVerdict(notice, previousVerdict);
    this.#slideCardIn(previousIndex);
  }

  /** 응답하지 않고 이웃한 공고를 본다. 스와이프하는 사이에 카드가 닫혔으면 넘기지 않는다 */
  #step(direction) {
    if (!this.currentNotice) return;
    const index = this.#session.step(direction);
    const isPastLast = index === null && direction === DIRECTION.NEXT;
    if (isPastLast) this.#announceLast();
    else this.#moveTo(index);
  }

  /** 핀 하나만 열었을 때는 넘길 목록이 없으므로 알리지 않는다 */
  #announceLast() {
    const { total, unansweredCount } = this.#session;
    if (total > 1) this.#app.toast(describeLastNotice(unansweredCount));
  }

  /**
   * 스와이프, 화살표, 썸네일로 넘긴 카드에는 바로 응답할 수 있다.
   * @param {number|null} index  옮길 순번. 넘길 공고가 없으면 null
   */
  #moveTo(index) {
    const { index: currentIndex } = this.#session;
    if (index === null || index === currentIndex) return;
    this.#session.moveTo(index);
    this.#slideCardIn(currentIndex);
    this.#app.doubleTapGuard.stop();
  }

  /** 카드가 바뀐 것을 알 수 있게, 목록에서 넘어간 방향에 맞춰 옆에서 들어오게 한다 */
  #slideCardIn(previousIndex) {
    const { index } = this.#session;
    this.#showCard();
    if (index === previousIndex) return;
    const slideClass = index > previousIndex ? 'from-right' : 'from-left';
    this.#node.querySelector('.sheet-body').classList.add(slideClass);
  }

  // ── 스와이프와 키보드 ──────────────────────────────────

  /**
   * 사진 위에서는 볼 사진이 남은 방향을 제외한다. 그 방향으로는 공고 대신 사진이 넘어간다.
   * 두 손가락으로 확대한 동안에는 한 손가락으로 화면을 옮기므로 공고를 넘기지 않는다.
   */
  #swipeDirections(target) {
    if (!this.currentNotice || isPageZoomed()) return [];
    if (target.closest(SWIPE_EXCLUDED)) return [];
    const directions = Object.values(DIRECTION);
    if (!target.closest('.photo-roll')) return directions;
    return directions.filter(
      (direction) => !this.#photoViewer.canTurn(direction),
    );
  }

  /** 아래로 쓸어내려 닫을 화면. 위로 더 스크롤할 내용이 있거나 확대한 화면을 옮기는 중이면 null */
  #findPullSurface(target) {
    if (isPageZoomed()) return null;
    const enlargedPhoto = target.closest('.photo-viewer.enlarged');
    // 넓은 화면에서는 크게 본 사진 옆에 카드가 보인다. 사진이 열려 있으면 사진만 내린다
    if (this.#photoViewer?.isEnlarged) return enlargedPhoto;
    const scrollers = [this.#node, target.closest('.sheet-body')];
    const isScrolled = scrollers.some((scroller) => scroller?.scrollTop > 0);
    return isScrolled ? null : this.#node;
  }

  /** 내려가는 사이에 다른 화면이 닫혔을 수 있으므로, 지금 맨 위의 화면이 아니라 내린 화면을 닫는다 */
  #closePulled(surface) {
    if (surface === this.#node) this.close();
    else if (this.#photoViewer?.isEnlarged) this.#photoViewer.shrink();
  }

  #onKeyDown(event) {
    const isDialogOpen = document.querySelector('dialog[open]') !== null;
    if (!this.isOpen || isDialogOpen || isShortcut(event)) return;
    if (event.key === 'Escape') this.#leave();
    if (event.key in ARROW_KEY_DIRECTION) this.#onArrowKey(event);
  }

  /** 크게 본 사진이 있으면 사진만 닫는다 */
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

import { UpdateChecker } from './data/updateChecker.js';
import { hasAppearance } from './domain/appearance.js';
import { DataCoverage } from './domain/dataCoverage.js';
import { formatMonthDay, today } from './domain/dates.js';
import { NoticeFinder } from './domain/noticeFinder.js';
import { isDistrict } from './domain/place.js';
import { VERDICT } from './domain/verdict.js';
import { LostMarker } from './map/lostMarker.js';
import { MapView } from './map/mapView.js';
import { PinLayer } from './map/pinLayer.js';
import { ZoomSteps } from './map/zoomSteps.js';
import { EVENTS } from './state/metrics.js';
import { fromShareHash, toShareHash } from './state/shareLink.js';
import {
  acknowledgeNotice,
  applySharedSearch,
  clearFilters,
  clearRejected,
  recordVerdict,
  resumeVisit,
  selectLostDay,
  selectPlace,
  selectRadius,
  selectSpecies,
} from './state/transitions.js';
import { AboutDialog } from './ui/aboutDialog.js';
import { BackButton } from './ui/backButton.js';
import { copyText } from './ui/dom.js';
import { FilterChips } from './ui/filterChips.js';
import { isHomeScreenApp, isIos } from './ui/homeScreen.js';
import { Replay } from './ui/replay.js';
import { REPLAY_MODE } from './ui/replayMode.js';
import { SearchBox } from './ui/searchBox.js';
import { ShareButton } from './ui/shareButton.js';
import { Sheet } from './ui/sheet/sheet.js';
import { StatusPanel } from './ui/statusPanel.js';
import { Toast } from './ui/toast.js';
import { ZoomButtons } from './ui/zoomButtons.js';

const byId = (id) => document.getElementById(id);

/**
 * 화면 요소를 연결하고 사용자 동작을 처리한다.
 * 실종 조건과 공고별 응답은 이 클래스의 메서드로만 바꾸고, 바뀌면 화면 전체를 다시 그린다.
 */
export class App {
  #store;

  #updateChecker;

  #toast = new Toast(byId('toast'));

  #renderedDay = today();

  /** 다시 방문했는데 그사이 신규 공고가 없었던 실종 위치. 해당하지 않으면 null */
  #placeWithoutNews = null;

  /** @param {{ store, catalog, buildInfo, metrics, baseMap }} dependencies */
  constructor({ store, catalog, buildInfo, metrics, baseMap }) {
    this.#store = store;
    this.#updateChecker = new UpdateChecker(buildInfo.buildId);
    this.catalog = catalog;
    this.buildInfo = buildInfo;
    this.metrics = metrics;
    this.#updateQueries();
    this.#createViews(baseMap);
  }

  get state() {
    return this.#store.state;
  }

  get hasUpdate() {
    return this.#updateChecker.hasUpdate;
  }

  /** 지난 방문 이후 이 위치에 신규 공고가 없는지 */
  get hasNoNews() {
    return (
      this.state.place !== null && this.state.place === this.#placeWithoutNews
    );
  }

  start() {
    this.metrics.trackVisit();
    if (this.state.place) this.#resumeVisit();
    const sharedChanges = this.#isReopenedApp
      ? null
      : this.#readSharedChanges();
    if (sharedChanges) this.#applySharedChanges(sharedChanges);
    this.#showFirstView();
    this.#store.subscribe(() => this.#refresh());
    this.#connectMap();
    this.#connectWindow();
    this.replay.startIntro();
  }

  // ── 실종 조건 ──────────────────────────────────────────

  setPlace(place) {
    this.#returnToOverview();
    this.#store.update(selectPlace(this.catalog, this.state, place));
    this.flyToSearchArea();
    this.metrics.track(EVENTS.PLACE_SET);
  }

  clearPlace() {
    const previous = this.state;
    this.#returnToOverview();
    this.#store.resetSearch();
    this.#fitMap();
    this.#toastWithUndo('실종 위치를 초기화했어요', previous);
  }

  setSpecies(species) {
    this.#interrupt();
    this.#store.update(selectSpecies(this.catalog, this.state, species));
  }

  /** 동물 종류와 외형 조건을 모두 해제한다 */
  clearFilters() {
    this.#interrupt();
    this.#store.update(clearFilters(this.catalog, this.state));
  }

  /** 선택된 종류를 다시 누르면 선택을 해제한다 */
  toggleSpecies(selected) {
    const species = this.state.species === selected ? null : selected;
    this.closeSheet();
    this.#updateAndFit(selectSpecies(this.catalog, this.state, species));
  }

  setLostDay(lostDay) {
    this.closeSheet();
    this.#updateAndFit(selectLostDay(this.catalog, this.state, lostDay));
    const { firstDay } = this.catalog.meta;
    if (lostDay && lostDay < firstDay) {
      this.toast(`${formatMonthDay(firstDay)} 이후에 발견된 동물만 있어요`);
    }
  }

  setRadius(radiusKm) {
    this.closeSheet();
    this.#store.update(selectRadius(radiusKm));
    this.flyToSearchArea();
  }

  setAppearance(changes) {
    this.#interrupt();
    this.#store.update({
      appearance: { ...this.state.appearance, ...changes },
    });
  }

  restoreRejected() {
    this.#interrupt();
    this.#store.update(clearRejected(this.state));
    this.toast('모두 복원했어요');
  }

  flyToSearchArea() {
    if (this.state.place) this.#fitMap();
  }

  // ── 공고 확인 ──────────────────────────────────────────

  /** 범위 안의 공고를 순서대로 확인하고, 다 보면 대응 방법으로 이어간다 */
  openNearby() {
    const title = hasAppearance(this.state.appearance) ? '비슷한 순' : '거리순';
    this.sheet.openReview(this.finder.unanswered(), title, {
      endsWithGuide: true,
    });
  }

  /** 핀을 눌러 연 카드는 그 공고만 보여 준다. 다른 공고로 이어가면 보던 곳에서 지도가 멀어진다 */
  openNotice(notice) {
    this.sheet.openReview([notice], '');
  }

  /** 묶인 핀은 확대해서 나누고, 더 확대할 수 없으면 목록으로 연다 */
  openCluster(notices) {
    if (this.mapView.canSplit(notices)) {
      this.closeSheet();
      this.zoomSteps.add();
      this.mapView.zoomToSplit(notices);
      return;
    }
    const sorted = [...notices].sort(
      (a, b) =>
        this.finder.similarityOf(b) - this.finder.similarityOf(a) ||
        a.daysLeft() - b.daysLeft(),
    );
    this.sheet.openReview(sorted, '동일 위치 공고');
  }

  openCandidates() {
    this.sheet.openReview(this.finder.candidates(), '우리 아이 후보');
  }

  openHeld() {
    this.sheet.openReview(this.finder.held(), '보류 목록');
  }

  openGuide() {
    this.sheet.openGuide();
  }

  closeSheet() {
    this.sheet.close();
  }

  /** 반경을 넓히고 바로 공고 확인으로 이어간다 */
  expandRadius(radiusKm) {
    this.setRadius(radiusKm);
    this.openNearby();
  }

  answer(notice, verdict) {
    this.#store.update(recordVerdict(this.state, notice, verdict));
    if (verdict === VERDICT.CANDIDATE) this.metrics.track(EVENTS.CANDIDATE);
  }

  /** @param {string|undefined} previousVerdict  없으면 응답을 지운다 */
  restoreVerdict(notice, previousVerdict) {
    this.#store.update(recordVerdict(this.state, notice, previousVerdict));
  }

  markSeen(notice) {
    this.metrics.trackNoticeView(notice, this.state);
    if (!this.finder.isNew(notice)) return;
    this.#store.update(acknowledgeNotice(this.state, notice));
  }

  // ── 지도 ───────────────────────────────────────────────

  /**
   * 핀을 그리고, 핀에 가리지 않는 자리에 지명을 다시 적는다.
   * @param {object} [animation]  PinLayer.render 의 옵션
   */
  renderPins(animation) {
    this.mapView.runAfterRelease(() => {
      this.pins.render(animation);
      this.mapView.renderPlaceNames(this.pins.anchors);
    });
  }

  // ── 알림 ───────────────────────────────────────────────

  toast(message, action) {
    this.#toast.show(message, action);
  }

  get isToastOpen() {
    return this.#toast.isOpen;
  }

  /** @param {string} what  조사까지 붙인 대상. '전화번호를' */
  async copy(text, what) {
    const isCopied = await copyText(text);
    this.toast(
      isCopied
        ? `${what} 복사했어요`
        : '복사 권한이 없어요. 길게 눌러 복사하세요',
    );
  }

  // ── 화면 연결 ──────────────────────────────────────────

  #createViews(baseMap) {
    const sheetNode = byId('sheet');
    this.mapView = new MapView({
      container: byId('map'),
      panel: byId('status-panel'),
      sheet: sheetNode,
      baseMap,
    });
    this.lostMarker = new LostMarker(this.mapView);
    this.replay = new Replay(this);
    this.pins = new PinLayer(this);
    this.searchBox = new SearchBox(this);
    this.filterChips = new FilterChips(this);
    this.statusPanel = new StatusPanel(this);
    this.sheet = new Sheet(this, sheetNode);
    // 돌아온 주소에는 화면을 열 때의 실종 조건이 담겨 있다
    this.backButton = new BackButton(() => this.#writeAddress());
    this.zoomSteps = new ZoomSteps(this);
    this.aboutDialog = new AboutDialog(this);
    this.shareButton = new ShareButton(this, byId('share-button'));
    this.zoomButtons = new ZoomButtons(this);
  }

  #connectMap() {
    this.mapView.onMoveEnd(() => this.renderPins());
    this.mapView.onBackgroundTap(() => this.closeSheet());
    this.mapView.onUserMove(() => {
      if (this.replay.mode === REPLAY_MODE.INTRO) this.replay.pause();
    });
    this.mapView.onDragStart(() => this.statusPanel.fold());
    this.mapView.onLongPress((point) => this.#onLongPress(point));
  }

  #connectWindow() {
    window.addEventListener('hashchange', () => {
      const sharedChanges = this.#readSharedChanges();
      if (!sharedChanges) return;
      this.#applySharedChanges(sharedChanges);
      this.flyToSearchArea();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.#onReturn();
    });
  }

  // ── 그리기 ─────────────────────────────────────────────

  #updateQueries() {
    this.finder = new NoticeFinder(this.catalog, this.state);
    this.coverage = new DataCoverage(this.catalog.meta, this.state.lostDay);
  }

  /** @param {object} [pinAnimation]  PinLayer.render 의 옵션 */
  #refresh(pinAnimation) {
    this.#updateQueries();
    this.lostMarker.render(this.state.place, this.state.radiusKm);
    this.searchBox.render();
    this.filterChips.render();
    this.statusPanel.render();
    this.renderPins(pinAnimation);
    this.#writeAddress();
  }

  /** 현황판의 높이가 정해져야 그만큼 여백을 두고 지도를 맞출 수 있다 */
  #showFirstView() {
    this.#updateQueries();
    this.statusPanel.render();
    this.#fitMap({ animate: false });
    this.#refresh({ pop: false });
  }

  /** 상태를 바꾸고, 그 결과 반경이 달라졌을 때만 지도를 다시 맞춘다 */
  #updateAndFit(changes) {
    const { radiusKm } = this.state;
    this.#store.update(changes);
    if (this.state.radiusKm !== radiusKm) this.flyToSearchArea();
  }

  /** @param {{ animate: boolean }} [motion] */
  #fitMap(motion) {
    this.zoomSteps.clear();
    const { place, radiusKm } = this.state;
    if (!place) {
      this.mapView.showCountry(motion);
      return;
    }
    const extraPoints = this.#ownDistrictNotices(place);
    this.mapView.showSearchArea({ place, radiusKm, extraPoints }, motion);
  }

  /** 시·군·구로 검색하면 반경 밖이라도 해당 시·군·구 공고가 모두 보이게 한다 */
  #ownDistrictNotices(place) {
    if (!isDistrict(place)) return [];
    const finder = new NoticeFinder(this.catalog, this.state);
    return this.catalog.notices.filter((notice) =>
      finder.isOwnDistrict(notice),
    );
  }

  /** 조건을 바꾸기 전에 카드를 닫고 재생을 멈춘다 */
  #interrupt() {
    this.closeSheet();
    this.replay.pause();
  }

  #returnToOverview() {
    this.#interrupt();
    this.replay.end();
  }

  // ── 주소와 방문 ────────────────────────────────────────

  /** 주소에 실종 조건을 담아 두면 북마크, 홈 화면 추가, 링크 공유로 같은 화면이 열린다 */
  #writeAddress() {
    const address = window.location.pathname + toShareHash(this.state);
    window.history.replaceState(window.history.state, '', address);
  }

  #resumeVisit() {
    this.#store.update(resumeVisit(this.catalog, this.state));
    this.#updateQueries();
    const hasNews = this.finder.newOnes().length > 0;
    this.#placeWithoutNews = hasNews ? null : this.state.place;
  }

  /** iOS 홈 화면 앱은 늘 추가할 때의 주소로 열린다. 저장된 조건이 있으면 그쪽이 더 최근이다 */
  get #isReopenedApp() {
    return isIos() && isHomeScreenApp() && this.#store.hasSavedState;
  }

  /** 공유 링크나 북마크를 적용했을 때 바뀔 상태. 바뀌는 실종 조건이 없으면 null */
  #readSharedChanges() {
    const shared = fromShareHash(window.location.hash);
    if (!shared) return null;
    const changes = applySharedSearch(this.catalog, this.state, shared);
    const applied = { ...this.state, ...changes };
    return toShareHash(applied) === toShareHash(this.state) ? null : changes;
  }

  #applySharedChanges(changes) {
    const previous = this.state;
    this.#returnToOverview();
    this.#store.update(changes);
    this.metrics.track(EVENTS.SHARED_LINK_OPENED);
    if (previous.place) {
      this.#toastWithUndo('링크의 실종 조건을 적용했어요', previous);
    }
  }

  /** 이미 지정한 실종 위치는 실수로 바꾸지 않게 먼저 확인한다 */
  #onLongPress(point) {
    if (this.sheet.isOpen) return;
    if (!this.state.place) {
      this.#setPlaceAt(point, '실종 위치를 지정했어요');
      return;
    }
    this.toast('실종 위치를 여기로 변경할까요?', {
      label: '변경',
      onSelect: () => this.#setPlaceAt(point, '실종 위치를 변경했어요'),
    });
  }

  #setPlaceAt(point, message) {
    const previous = this.state;
    this.setPlace(this.catalog.regionIndex.placeAt(point));
    this.#toastWithUndo(message, previous);
  }

  /** 되돌리면 실종 조건만 이전으로 바꾸고 공고별 응답은 유지한다 */
  #toastWithUndo(message, previous) {
    this.toast(message, {
      label: '되돌리기',
      onSelect: () => {
        this.#returnToOverview();
        this.#store.update({ ...previous, verdicts: this.state.verdicts });
        this.#fitMap();
      },
    });
  }

  /** 다른 앱에 있다가 돌아왔을 때 날짜가 바뀌었거나 새 빌드가 나왔는지 확인한다 */
  async #onReturn() {
    if (this.#renderedDay !== today()) {
      this.#renderedDay = today();
      this.#refresh();
      this.sheet.refresh();
    }
    await this.#updateChecker.check();
    this.statusPanel.render();
  }
}

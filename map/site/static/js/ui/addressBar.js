import { isKnownAddress, rememberAddress } from '../state/knownAddresses.js';
import {
  candidateIdsIn,
  fromShareHash,
  hasSameSearch,
  toShareHash,
} from '../state/shareLink.js';
import {
  addSharedCandidates,
  applySharedSearch,
} from '../state/transitions.js';
import { isHomeScreenApp, isIos } from './homeScreen.js';
import { describeAppliedLink, describeKeptSearch } from './linkText.js';

/**
 * 주소에 실종 조건과 우리 아이 후보를 담고, 주소에 담긴 조건으로 화면을 연다.
 * 그래서 북마크, 홈 화면 추가, 링크 공유로 같은 화면이 열린다.
 */
export class AddressBar {
  #app;

  #store;

  constructor(app, store) {
    this.#app = app;
    this.#store = store;
  }

  /** iOS 홈 화면 앱은 늘 추가할 때의 주소로 열린다. 저장된 조건이 있으면 그쪽이 더 최근이다 */
  get #isReopenedApp() {
    return isIos() && isHomeScreenApp() && this.#store.hasSavedState;
  }

  /** 지금 조건을 담은 주소로 바꾼다 */
  write() {
    const { pathname, search, hash } = window.location;
    const address = pathname + toShareHash(this.#store.state);
    // Safari 는 방문 기록을 30초에 100번 넘게 고치면 오류를 낸다
    if (address === pathname + search + hash) return;
    window.history.replaceState(window.history.state, '', address);
  }

  /** 사이트를 처음 열 때 주소에 담긴 조건을 적용한다 */
  openFirst() {
    if (!this.#isReopenedApp) this.#open();
  }

  /** 사이트를 연 채 주소창에 링크를 붙여 넣었을 때 */
  watch() {
    window.addEventListener('hashchange', () => {
      const previous = this.#store.state;
      this.#open();
      if (hasSameSearch(this.#store.state, previous)) return;
      this.#app.flyToSearchArea();
    });
  }

  /**
   * 이 기기에서 쓰거나 연 적이 있는 주소는 새로 받은 링크가 아니라 북마크로 보고,
   * 그 뒤에 바꾼 조건을 유지한다.
   */
  #open() {
    const { hash } = window.location;
    const shared = fromShareHash(hash);
    if (!shared) return;
    const { catalog } = this.#app;
    const isBookmark = isKnownAddress(this.#store.state, hash);
    this.#store.update(rememberAddress(this.#store.state, hash));
    const { state } = this.#store;
    const searchChanges = applySharedSearch(catalog, state, shared);
    if (isBookmark) this.#offer(searchChanges);
    else {
      this.#apply({
        ...searchChanges,
        ...addSharedCandidates(catalog, state, candidateIdsIn(hash)),
      });
    }
  }

  /** 북마크에 담긴 조건이 저장된 조건과 다르면 알리고, 원하면 북마크의 조건으로 바꾼다 */
  #offer(searchChanges) {
    const { state } = this.#store;
    const message = describeKeptSearch(state, { ...state, ...searchChanges });
    if (!message) return;
    this.#app.toast(message, {
      label: '링크 조건 적용',
      onSelect: () => {
        this.#apply(searchChanges);
        this.#app.flyToSearchArea();
      },
    });
  }

  #apply(changes) {
    const { state } = this.#store;
    const message = describeAppliedLink(state, { ...state, ...changes });
    if (message) this.#app.applyLink(changes, message);
  }
}

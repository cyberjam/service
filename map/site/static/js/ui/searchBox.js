import { loadBaseData } from '../data/loader.js';
import { describePlace } from '../domain/place.js';
import { PlaceIndex } from '../domain/placeIndex.js';
import { normalizeText } from '../domain/placeQuery.js';
import {
  hasDistantNamesake,
  isCertain,
  NO_RESULT,
  searchPlaces,
} from '../domain/placeSearch.js';
import { SuggestionList } from './suggestionList.js';

const PLACES_FILE = 'places.json';

/** 한글 조합 중에 일치하는 곳이 없으면 입력이 이만큼 멈춘 뒤에 안내한다 */
const TYPING_PAUSE_MS = 700;

/** 목록을 누르면 입력창이 먼저 포커스를 잃을 수 있어, 선택이 처리될 때까지 기다렸다가 닫는다 */
const CLOSE_DELAY_MS = 160;

const hasMouse = window.matchMedia('(pointer: fine)').matches;
const MAP_GUIDE = hasMouse
  ? '지도를 확대한 뒤 오른쪽 클릭해 위치를 지정할 수도 있어요.'
  : '지도를 확대한 뒤 길게 눌러 위치를 지정할 수도 있어요.';

const HINT = {
  EMPTY: `동 또는 역 이름을 입력하세요. ${MAP_GUIDE}`,
  SEARCHING: '검색 중…',
  NOT_FOUND: `검색 결과가 없어요. 동 또는 역 이름으로 검색하세요(예: 연남동, 홍대입구역). ${MAP_GUIDE}`,
  LOAD_FAILED: `지명 데이터를 불러오지 못했어요. ${MAP_GUIDE}`,
  NAMESAKES: '동일한 지명이 여러 곳에 있어요. 해당 지역을 선택하세요.',
};

/** 실종 위치 검색창. 일치하는 지명을 목록으로 제시하고, 선택한 곳을 실종 위치로 지정한다 */
export class SearchBox {
  #app;

  #input = document.getElementById('search-input');

  #clearButton = document.getElementById('clear-place');

  #panelTitle = document.getElementById('panel-title');

  #list;

  #renderedPlace = null;

  #placeIndex = null;

  #loading = null;

  /** 검색할 때마다 증가하는 번호. 늦게 끝난 이전 검색의 결과를 무시하는 데 사용한다 */
  #searchId = 0;

  #result = NO_RESULT;

  /** 동명 지역이 있다고 이미 되물은 검색어 */
  #questionedName = '';

  constructor(app) {
    this.#app = app;
    this.#list = new SuggestionList(this.#input, (place) =>
      this.#choose(place),
    );
    this.#connect();
  }

  focus() {
    this.#input.focus();
  }

  /** 실종 위치가 바뀐 경우에만 검색을 끝내고, 그 밖에는 입력 중인 글자를 지우지 않는다 */
  render() {
    if (this.#app.state.place !== this.#renderedPlace) {
      this.#close();
      this.#showPlaceName();
    }
    this.#updateClearButton();
  }

  // ── 입력 ───────────────────────────────────────────────

  #connect() {
    this.#input.addEventListener('focus', () => this.#onFocus());
    this.#input.addEventListener('input', (event) => this.#onInput(event));
    this.#input.addEventListener('keydown', (event) => this.#onKeydown(event));
    this.#input.addEventListener('blur', () =>
      setTimeout(() => this.#onLeave(), CLOSE_DELAY_MS),
    );
    this.#clearButton.addEventListener('click', () => this.#clear());
    this.#input.form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.#submit();
    });
  }

  /** 지정된 위치의 이름이 그대로 있으면 새 검색으로 보고 입력 안내를 표시한다 */
  #onFocus() {
    this.#app.replay.pause();
    const { place } = this.#app.state;
    // 일부만 고쳐도 검색할 수 있게 전체 이름으로 바꾼다
    const isPlaceShown = place && this.#input.value === describePlace(place);
    if (isPlaceShown) this.#input.value = place.name;
    this.#input.select();
    const text = this.#input.value;
    this.#search(text === place?.name ? '' : text);
  }

  #onInput({ isComposing }) {
    this.#search(this.#input.value, { isComposing });
    this.#updateClearButton();
  }

  #onKeydown(event) {
    // 한글 조합을 완료하는 Enter 를 선택으로 처리하지 않는다
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.#submit();
    } else if (event.key === 'Escape') {
      // 함께 열려 있는 공고 카드까지 닫히지 않게 한다
      event.stopPropagation();
      this.#input.blur();
    } else {
      this.#list.moveWithArrowKey(event);
    }
  }

  /** 선택하지 않고 벗어나면 입력을 취소하고 지정된 위치를 다시 표시한다 */
  #onLeave() {
    if (document.activeElement === this.#input) return;
    this.#close();
    this.#showPlaceName();
    this.#updateClearButton();
  }

  #clear() {
    if (this.#app.state.place) this.#app.clearPlace();
    this.#input.value = '';
    this.#close();
    this.#updateClearButton();
  }

  #showPlaceName() {
    const { place } = this.#app.state;
    this.#renderedPlace = place;
    this.#input.value = place ? describePlace(place) : '';
  }

  #updateClearButton() {
    this.#clearButton.hidden = !this.#app.state.place && !this.#input.value;
  }

  // ── 검색 ───────────────────────────────────────────────

  /**
   * @param {string} text
   * @param {object} [options]
   * @param {boolean} [options.isComposing]  한글을 조합하는 중에 검색하는지
   * @param {boolean} [options.isSubmitted]  확실한 결과가 나오면 이어서 선택할지
   */
  async #search(text, options = {}) {
    this.#searchId += 1;
    const searchId = this.#searchId;
    if (!normalizeText(text)) {
      this.#showHint(HINT.EMPTY);
      this.#loadPlaces(); // 이름을 입력하는 동안 미리 받아 둔다
      return;
    }
    if (!this.#placeIndex) this.#showHint(HINT.SEARCHING);
    await this.#loadPlaces();
    if (searchId !== this.#searchId) return;

    if (!this.#placeIndex) {
      this.#showHint(HINT.LOAD_FAILED);
      return;
    }
    const result = searchPlaces(this.#placeIndex, text);
    this.#showResult(result, { text, ...options });
  }

  /** 지명 자료는 처음 필요할 때 한 번만 받는다. 실패하면 다음 검색에서 다시 받는다 */
  #loadPlaces() {
    this.#loading ??= loadBaseData(PLACES_FILE)
      .then((records) => {
        this.#placeIndex = new PlaceIndex(records);
      })
      .catch((error) => {
        console.error(error);
        this.#loading = null;
      });
    return this.#loading;
  }

  #showResult(result, { text, isComposing, isSubmitted }) {
    if (isComposing && !isCertain(result)) {
      this.#showWhileComposing(result, text);
      return;
    }
    this.#show(result, this.#hintFor(result, text));
    if (isSubmitted && isCertain(result)) this.#submit();
  }

  /** 조합 중인 글자('연남도')는 결과가 없을 수 있으므로, 입력이 멈춘 뒤에 다시 검색해 안내한다 */
  #showWhileComposing(result, text) {
    this.#show(result, result.places.length === 0 ? HINT.SEARCHING : '');
    const searchId = this.#searchId;
    setTimeout(() => {
      if (searchId === this.#searchId) this.#search(text);
    }, TYPING_PAUSE_MS);
  }

  #hintFor({ places, question, narrowerExample }, text) {
    if (places.length === 0) return HINT.NOT_FOUND;
    if (question) return question;
    const isQuestioned = this.#questionedName === normalizeText(text);
    if (!narrowerExample) return isQuestioned ? HINT.NAMESAKES : '';
    const lead = isQuestioned
      ? `${HINT.NAMESAKES} 목록에 없으면`
      : '더 있어요.';
    return `${lead} 시·군·구 이름을 함께 입력하세요(예: ${narrowerExample}).`;
  }

  #showHint(hint) {
    this.#show(NO_RESULT, hint);
  }

  #show(result, hint) {
    this.#result = result;
    this.#list.show({
      hint,
      places: result.places,
      isFirstActive: isCertain(result),
    });
  }

  /** 목록을 닫고 진행 중인 검색을 취소한다 */
  #close() {
    this.#searchId += 1;
    this.#questionedName = '';
    this.#list.close();
  }

  // ── 선택 ───────────────────────────────────────────────

  /** 활성 항목을 선택한다. 확실하지 않으면 다시 검색해 안내문을 표시한다 */
  #submit() {
    const text = this.#input.value;
    if (!normalizeText(text)) return;

    const { activePlace } = this.#list;
    if (!activePlace) {
      this.#search(text, { isSubmitted: true });
    } else if (this.#shouldAskNamesake(text)) {
      this.#questionedName = normalizeText(text);
      this.#search(text);
    } else {
      this.#choose(activePlace);
    }
  }

  /** 방향키로 직접 고른 항목이 아니고 동명 지역이 있으면 한 번 되묻는다 */
  #shouldAskNamesake(text) {
    return (
      this.#list.activePlace === this.#result.places[0] &&
      this.#questionedName !== normalizeText(text) &&
      hasDistantNamesake(this.#result)
    );
  }

  /** 입력창을 벗어나면 화면 낭독기가 읽던 자리를 잃으므로 결과가 적힌 현황판으로 포커스를 옮긴다 */
  #choose(place) {
    const { message } = this.#result;
    this.#close();
    this.#input.blur();
    this.#app.setPlace(place.toPlace());
    this.#panelTitle.focus({ preventScroll: true });
    if (message) this.#app.toast(message);
  }
}

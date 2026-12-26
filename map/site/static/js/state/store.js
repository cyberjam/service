import { idsAnswered, VERDICT } from '../domain/verdict.js';
import { JsonStorage } from './jsonStorage.js';
import { withOwnAddress } from './knownAddresses.js';
import { restoreState } from './searchState.js';
import { isOtherPlace } from './visitedPlaces.js';

const STORAGE_KEY = 'danyang-map-v1';

/** 여러 탭이 함께 쓰는 기록. 실종 조건은 탭마다 다를 수 있어 제외한다 */
const pickAnswers = ({ verdicts, candidateDetails }) => ({
  verdicts,
  candidateDetails,
});

/**
 * 다른 탭의 응답을 가져온 뒤의 otherSearchCandidateIds. 그 탭의 실종 위치가 다르면 새 후보를 여기에 더해,
 * 여러 가족의 링크를 탭마다 연 사용자가 공유할 때 서로의 후보가 섞이지 않게 한다.
 */
const collectOtherSearchIds = (state, saved) => {
  const addedIds = idsAnswered(saved.verdicts, VERDICT.CANDIDATE).filter(
    (id) => state.verdicts[id] !== VERDICT.CANDIDATE,
  );
  const isFromOtherPlace = saved.place && isOtherPlace(state, saved.place);
  const separatedIds = isFromOtherPlace
    ? addedIds
    : addedIds.filter((id) => saved.otherSearchCandidateIds.includes(id));
  const keptIds = state.otherSearchCandidateIds.filter(
    (id) => !addedIds.includes(id),
  );
  return [...keptIds, ...separatedIds];
};

const isSame = (value, other) =>
  JSON.stringify(value) === JSON.stringify(other);

/** 화면 상태를 바꾸는 유일한 통로. 바뀔 때마다 저장한다 */
export class Store {
  #state;

  #storage;

  #isSaved = true;

  #listeners = new Set();

  constructor(storage = new JsonStorage(STORAGE_KEY)) {
    this.#storage = storage;
    const saved = storage.read();
    this.#state = restoreState(saved);
    /** 지난 방문에 저장한 상태가 있었는지 */
    this.hasSavedState = saved !== null;
  }

  get state() {
    return this.#state;
  }

  /** 지금 상태가 저장돼 있는지. 저장소를 막은 브라우저에서는 false */
  get isSaved() {
    return this.#isSaved;
  }

  /** 상태를 바꾸고, 화면을 다시 그리도록 구독자에게 알린다 */
  update(changes) {
    this.record(changes);
    this.#notify();
  }

  /** 지도와 목록에 영향이 없는 기록을 저장한다. 구독자에게 알리지 않는다 */
  record(changes) {
    this.#state = withOwnAddress({ ...this.#state, ...changes });
    this.#isSaved = this.#storage.write(this.#state);
  }

  /**
   * 다른 탭에서 저장한 응답을 가져온다. 가져오지 않으면 이 탭이 저장할 때 그 응답이 없어진다.
   * 두 탭이 번갈아 저장하지 않게 여기서는 저장하지 않는다.
   * @returns {boolean} 응답이 바뀌었는지
   */
  syncAnswers() {
    const saved = this.#readSaved();
    if (!saved) return false;
    const answers = pickAnswers(saved);
    if (isSame(answers, pickAnswers(this.#state))) return false;
    this.#state = withOwnAddress({
      ...this.#state,
      ...answers,
      otherSearchCandidateIds: collectOtherSearchIds(this.#state, saved),
    });
    this.#notify();
    return true;
  }

  subscribe(listener) {
    this.#listeners.add(listener);
  }

  /** 저장된 상태. 저장소가 막혔거나 비었거나 응답이 손상됐으면 null */
  #readSaved() {
    // 이 탭의 응답을 저장하지 못했으면 저장소의 응답이 더 오래된 것이다
    if (!this.#isSaved) return null;
    const saved = this.#storage.read() ?? {};
    const restored = restoreState(saved);
    return isSame(pickAnswers(saved), pickAnswers(restored)) ? restored : null;
  }

  #notify() {
    this.#listeners.forEach((listener) => listener());
  }
}

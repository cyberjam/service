import { JsonStorage } from './jsonStorage.js';
import { createInitialState, restoreState } from './searchState.js';

const STORAGE_KEY = 'danyang-map-v1';

/** 화면 상태를 바꾸는 유일한 통로. 바뀔 때마다 저장하고 구독자에게 알린다 */
export class Store {
  #state;

  #storage;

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

  update(changes) {
    this.#state = { ...this.#state, ...changes };
    this.#storage.write(this.#state);
    this.#listeners.forEach((listener) => listener());
  }

  /** 실종 조건만 처음 상태로 돌린다. 공고별 응답은 유지한다 */
  resetSearch() {
    this.update({ ...createInitialState(), verdicts: this.#state.verdicts });
  }

  subscribe(listener) {
    this.#listeners.add(listener);
  }
}

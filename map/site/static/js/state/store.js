import { JsonStorage } from './jsonStorage.js';
import { withOwnAddress } from './knownAddresses.js';
import { restoreState } from './searchState.js';

const STORAGE_KEY = 'danyang-map-v1';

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
    this.#listeners.forEach((listener) => listener());
  }

  /** 지도와 목록에 영향이 없는 기록을 저장한다. 구독자에게 알리지 않는다 */
  record(changes) {
    this.#state = withOwnAddress({ ...this.#state, ...changes });
    this.#isSaved = this.#storage.write(this.#state);
  }

  subscribe(listener) {
    this.#listeners.add(listener);
  }
}

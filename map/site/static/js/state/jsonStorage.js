/** localStorage 의 항목 하나를 JSON 으로 읽고 쓴다. 저장소가 막혀 있어도 오류를 내지 않는다 */
export class JsonStorage {
  #key;

  constructor(key) {
    this.#key = key;
  }

  /** 저장된 값. 없거나 읽을 수 없으면 null */
  read() {
    try {
      return JSON.parse(window.localStorage.getItem(this.#key));
    } catch {
      return null;
    }
  }

  /**
   * 저장하지 못해도 이번 방문 동안은 그대로 쓸 수 있다.
   * @returns {boolean} 저장했는지
   */
  write(value) {
    try {
      window.localStorage.setItem(this.#key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
}

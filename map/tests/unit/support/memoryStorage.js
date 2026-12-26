/** localStorage 대신 쓰는 저장소. 저장할 때 복사해 원본과 분리한다 */
export class MemoryStorage {
  #value = null;

  read() {
    return this.#value;
  }

  write(value) {
    this.#value = structuredClone(value);
    return true;
  }
}

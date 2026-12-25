import { loadBuildInfo } from './loader.js';

const MIN_INTERVAL_MS = 10 * 60 * 1000;

/** 화면을 띄워 둔 사이 새 빌드가 배포됐는지 확인한다 */
export class UpdateChecker {
  #buildId;

  #checkedAt = Date.now();

  hasUpdate = false;

  constructor(buildId) {
    this.#buildId = buildId;
  }

  /** 확인한 지 얼마 안 됐으면 요청하지 않는다. 연결 실패는 다음 확인 때 다시 시도한다 */
  async check() {
    const isRecent = Date.now() - this.#checkedAt < MIN_INTERVAL_MS;
    if (this.hasUpdate || isRecent) return;
    this.#checkedAt = Date.now();
    try {
      const { buildId } = await loadBuildInfo();
      this.hasUpdate = buildId !== this.#buildId;
    } catch (error) {
      console.warn('새 빌드 확인 실패', error);
    }
  }
}

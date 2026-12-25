import { Notice } from './notice.js';

const RETURNED = 'returned';

/**
 * 보호가 끝난 공고. 사진과 공고 기간이 없고 처리 결과(outcome)가 있다.
 * 필드는 notice.js 의 ClosedNoticeRecord 에 적혀 있다.
 */
export class ClosedNotice extends Notice {
  /** 소유자가 찾아갔는지 */
  get isReturned() {
    return this.outcome === RETURNED;
  }
}

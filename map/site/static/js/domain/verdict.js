/** 공고에 대한 사용자의 응답 */
export const VERDICT = {
  /** 우리 아이 아니에요 */
  REJECTED: 'rejected',
  /** 보류 */
  HELD: 'held',
  /** 우리 아이 같아요 */
  CANDIDATE: 'candidate',
};

/** 다시 찾아볼 공고로 표시한 응답인지 */
export const isMarked = (verdict) =>
  verdict === VERDICT.CANDIDATE || verdict === VERDICT.HELD;

/** 그 응답을 한 공고의 id. 나중에 응답한 것이 뒤에 있다 */
export const idsAnswered = (verdicts, verdict) =>
  Object.keys(verdicts).filter((id) => verdicts[id] === verdict);

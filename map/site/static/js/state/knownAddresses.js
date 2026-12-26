/** 이 기기에서 쓰거나 연 주소. 다시 열면 가족이 새로 보낸 링크가 아니라 북마크로 알아본다 */
import { toFingerprint } from '../domain/fingerprint.js';
import { parametersOf, toShareHash } from './shareLink.js';

/** 조건을 바꿀 때마다 주소가 하나씩 생긴다. 오래전에 만든 북마크도 알아보게 넉넉히 둔다 */
const MAX_COUNT = 100;

/** 메신저를 거치면 한글의 표기가 바뀔 수 있어, 풀었다가 다시 적은 주소로 비교한다 */
const fingerprintOf = (hash) => toFingerprint(parametersOf(hash).toString());

export const isKnownAddress = ({ knownAddresses }, hash) =>
  knownAddresses.includes(fingerprintOf(hash));

/** 오래된 주소부터 버리도록 방금 쓴 주소를 맨 뒤에 둔다 */
export const rememberAddress = ({ knownAddresses }, hash) => {
  const fingerprint = fingerprintOf(hash);
  const others = knownAddresses.filter((known) => known !== fingerprint);
  return { knownAddresses: [...others, fingerprint].slice(-MAX_COUNT) };
};

/** 상태가 바뀌면 주소창의 주소도 바뀐다. 그 주소까지 기억한 상태를 돌려준다 */
export const withOwnAddress = (state) => {
  const hash = toShareHash(state);
  return hash ? { ...state, ...rememberAddress(state, hash) } : state;
};

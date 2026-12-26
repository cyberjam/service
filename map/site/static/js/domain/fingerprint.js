const MULTIPLIER = 31;
const RANGE = 2 ** 32;

/**
 * 문자열을 구별하는 숫자. 같은 값인지만 비교하면 될 때 원문 대신 저장한다.
 * 실종 위치를 바꾸거나 초기화한 뒤에 이전 위치가 기기에 그대로 남지 않게 하려고 쓴다.
 */
export const toFingerprint = (text) =>
  [...text].reduce(
    (fingerprint, character) =>
      (fingerprint * MULTIPLIER + character.codePointAt(0)) % RANGE,
    0,
  );

/** 한국어 표기 도구 */
const HANGUL_START = 0xac00;
const FINAL_CONSONANT_COUNT = 28;

const endsWithConsonant = (word) => {
  const offset = word.charCodeAt(word.length - 1) - HANGUL_START;
  return offset >= 0 && offset % FINAL_CONSONANT_COUNT > 0;
};

/** 받침 유무에 맞는 조사를 붙인다. withParticle('동물', '이', '가') → '동물이' */
export const withParticle = (word, afterConsonant, afterVowel) =>
  word + (endsWithConsonant(word) ? afterConsonant : afterVowel);

/** 시·도 이름을 줄인다. '경기도 고양시' → '경기 고양시' */
export const shortenRegion = (name) =>
  name
    .replace(/^전남광주통합특별시/, '전남광주')
    .replace(/^(충|경|전)[청상라]([남북])도/, '$1$2')
    .replace(/^전북특별자치도/, '전북')
    .replace(/^(\S+?)(특별자치시|특별자치도|특별시|광역시|도)(?=\s|$)/, '$1');

export const formatNumber = (value) => value.toLocaleString('ko-KR');

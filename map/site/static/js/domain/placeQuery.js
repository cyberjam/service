/** 검색창에 입력한 주소를 지명 자료에서 찾을 수 있는 단어로 변환한다 */
import { findProvincePrefix } from './placeAliases.js';

/** 닫는 괄호를 아직 입력하지 않은 경우도 포함한다 */
const PARENTHESES = /\(([^)]*)\)?/g;
const PUNCTUATION = /[,.]/g;

const TOWN_NAME = /^[가-힣\d·]+(동|리|가|읍|면)$/;
/** 동 이름에 붙여 쓴 번지. '연남동239-20번지' */
const ATTACHED_LOT_NUMBER = /([가-힣](?:동|리|가|읍|면))\d[\d-]*(?:번지)?$/;

const ROAD_NAME = /[가-힣](로|길)$/;
const ROAD_NAME_WITH_NUMBER = /[가-힣](로|길)\d[\d-]*$/;
const BUILDING_NUMBER = /^\d[\d-]*$/;
const TRAILING_NUMBER = /\d[\d-]*$/;

/** 지명 뒤에 붙는 상세 주소. '239-20번지', '산12', '101동', '3번출구' */
const NUMBERED_DETAIL = /^(산?\d[\d-]*(번지?)?|\d[\d-]*(호|층|동)|\d*번?출구)$/;
const DETAIL_WORDS = [
  '산',
  '지하',
  '근처',
  '부근',
  '인근',
  '주변',
  '일대',
  '앞',
  '뒤',
  '옆',
  '쪽',
  '사거리',
];

/** 공백, 조합이 끝나지 않은 마지막 글자, 대소문자 차이를 제거한다. '연남ㄷ' → '연남' */
export const normalizeText = (text) =>
  text.replace(/\s+|[ㄱ-ㅎㅏ-ㅣ]+$/g, '').toLowerCase();

/** 도로명 주소의 괄호 안에서 동 이름을 찾는다. '세종대로 110 (태평로1가)' → '태평로1가' */
const findTownInParentheses = (text) =>
  [...text.matchAll(PARENTHESES)]
    .flatMap(([, note]) => note.split(/[,\s]+/))
    .find((word) => TOWN_NAME.test(word)) ?? '';

const splitWords = (text) =>
  text
    .replace(PARENTHESES, ' ')
    .replace(PUNCTUATION, ' ')
    .split(/\s+/)
    .map((word) => normalizeText(word).replace(ATTACHED_LOT_NUMBER, '$1'))
    .filter(Boolean);

/** 건물 번호가 없으면 '중앙로'처럼 역 이름일 수도 있어 도로명으로 보지 않는다 */
const isRoadName = (word, index, words) =>
  ROAD_NAME_WITH_NUMBER.test(word) ||
  (ROAD_NAME.test(word) && BUILDING_NUMBER.test(words[index + 1] ?? ''));

/**
 * 도로명은 지명 자료에 없으므로 그 앞의 지명만 사용한다.
 * 도로명으로 시작하면 괄호 안의 동이나, 이름이 같은 역('중앙로')을 찾는다.
 */
const selectPlaceWords = (words, { roadIndex, town }) => {
  if (roadIndex < 0) return words;
  if (roadIndex > 0) return words.slice(0, roadIndex);
  return town ? [] : [words[0].replace(TRAILING_NUMBER, '')];
};

const isAddressDetail = (word) =>
  NUMBERED_DETAIL.test(word) || DETAIL_WORDS.includes(word);

const dropTrailingDetails = (words) =>
  words.length > 1 && isAddressDetail(words.at(-1))
    ? dropTrailingDetails(words.slice(0, -1))
    : words;

/** 첫 단어에서 시·도를 분리해 지명 자료의 이름으로 바꾼다. '서울시마포구' → '서울', '마포구' */
const separateProvince = (words) => {
  const [firstWord = '', ...otherWords] = words;
  const found = findProvincePrefix(firstWord);
  if (!found) return { province: '', standardWords: words };

  const { prefix, province } = found;
  const district = firstWord.slice(prefix.length);
  return {
    province,
    standardWords: [province, district, ...otherWords].filter(Boolean),
  };
};

/**
 * @typedef {object} PlaceQuery
 * @property {string} text  입력한 내용. 안내문에 인용한다
 * @property {string[]} words  도로명과 상세 주소를 제외하고 괄호 안의 동을 추가한 단어
 * @property {string[]} standardWords  words 에서 시·도를 분리해 표준 이름으로 바꾼 단어
 * @property {string} province  시·도. 입력하지 않았으면 ''
 * @property {boolean} isRoadAddress  도로명 주소인데 동 이름을 알 수 없는지
 * @property {boolean} startsWithRoadName  도로명 앞에 지명이 없는지
 */

/**
 * 입력한 글자를 검색 조건으로 해석한다.
 * @returns {PlaceQuery}
 */
export const parsePlaceQuery = (text) => {
  const typedWords = splitWords(text);
  const town = findTownInParentheses(text);
  const roadIndex = typedWords.findIndex(isRoadName);
  const placeWords = selectPlaceWords(typedWords, { roadIndex, town });
  const words = [...dropTrailingDetails(placeWords), town].filter(Boolean);
  return {
    text: typedWords.join(' '),
    words,
    ...separateProvince(words),
    isRoadAddress: roadIndex >= 0 && !town,
    startsWithRoadName: roadIndex === 0,
  };
};

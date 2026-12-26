/**
 * 지명 검색. 이름이 일치하는 곳을 먼저 찾고, 없으면 유사한 곳을 제시하며 되묻는다.
 * 잘못 추정하면 엉뚱한 지역을 수색하게 되므로, 확실하지 않으면 임의로 선택하지 않는다.
 */
import { distanceKm } from './geo.js';
import { withParticle } from './korean.js';
import { isDistrict } from './place.js';
import { findReorganizedDistrict } from './placeAliases.js';
import { parsePlaceQuery } from './placeQuery.js';

const MAX_RESULTS = 8;

/** 이름을 나누거나 줄여서 검색할 때의 최소 글자 수 */
const MIN_NAME_LENGTH = 2;

/** 이보다 긴 입력은 안내문에 마지막 단어만 인용한다 */
const MAX_QUOTE_LENGTH = 16;

/** 이보다 가까운 동명 지역은 어느 쪽을 선택해도 검색 범위가 거의 같다 */
const NAMESAKE_DISTANCE_KM = 3;

const PROVINCE_ONLY_QUESTION = '시·군·구 또는 동 이름까지 입력하세요.';
const ROAD_ADDRESS_QUESTION =
  '도로명 주소는 지원하지 않아요. 동·역 이름으로 검색하거나 아래에서 선택하세요.';

/** 이 글자로 끝나면 건물이 아니라 지명을 입력한 것으로 본다 */
const PLACE_NAME_ENDING = /[시군구읍면동리가역도]$/;

const notFoundMessage = ({ text, words }) => {
  const quote = text.length > MAX_QUOTE_LENGTH ? words.at(-1) : text;
  return `‘${quote}’ 검색 결과가 없어요.`;
};

const notFoundQuestion = (query) =>
  `${notFoundMessage(query)} 유사한 지명에서 선택하세요.`;

/** 아파트나 학교 이름은 대개 앞 글자가 같은 먼 지역만 나오므로 무엇을 입력할지 함께 알려 준다 */
const buildingQuestion = (query) =>
  `${notFoundMessage(query)} 아래에 없으면 아파트·학교 이름 대신 동·역 이름으로 검색하세요(예: 정자동).`;

const reorganizedQuestion = (formerName) => {
  const subject = withParticle(formerName, '은', '는');
  return `${subject} 행정구역이 개편됐어요. 해당 지역을 선택하세요.`;
};

/** '경기 오산시 중앙동' → '오산시' */
const districtNameOf = ({ name }) => name.split(' ')[1];

/** 목록에서 빠진 동명 지역 중 첫 번째를 찾는 검색어. '오산시 중앙동'. 빠진 곳이 없거나 시·군·구로 더 좁힐 수 없으면 '' */
const findNarrowerExample = (places, matchedName) => {
  const omitted = places[MAX_RESULTS];
  if (!matchedName || !omitted?.isNamedSimilarly(matchedName)) return '';
  const district = districtNameOf(omitted);
  const canNarrow = places.some((place) => districtNameOf(place) !== district);
  return canNarrow ? `${district} ${matchedName}` : '';
};

/**
 * @typedef {object} PlaceSearchResult
 * @property {PlaceEntry[]} places  정확도 순
 * @property {string} matchedName  places 를 찾는 데 사용한 이름
 * @property {string} question  확실하지 않아 사용자의 선택이 필요할 때의 안내문
 * @property {string} message  선택한 뒤 표시할 알림
 * @property {string} narrowerExample  동명 지역이 많아 places 에 다 담지 못했을 때, 좁혀서 검색할 예시
 */
const createResult = (places, { matchedName = '', ...details } = {}) => ({
  places: places.slice(0, MAX_RESULTS),
  matchedName,
  question: '',
  message: '',
  narrowerExample: findNarrowerExample(places, matchedName),
  ...details,
});

export const NO_RESULT = createResult([]);

/** 결과가 없으면 null 을 반환해 다음 방법으로 넘어가게 한다 */
const createResultIfFound = (places, details) =>
  places.length > 0 ? createResult(places, details) : null;

/** 후보를 순서대로 시도해 처음 나온 결과를 사용한다. 모두 실패하면 null */
const firstResult = (candidates, search) =>
  candidates.reduce((result, candidate) => result ?? search(candidate), null);

/** from 에서 to 까지 1씩 줄어드는 수 */
const countDown = (from, to) =>
  Array.from({ length: Math.max(0, from - to + 1) }, (_, step) => from - step);

const splitLast = (words) => [words.slice(0, -1), words.at(-1)];

const findByWords = (placeIndex, words) =>
  createResultIfFound(placeIndex.find(words), { matchedName: words.at(-1) });

/** 찾은 곳이 시·군·구이면 소속 동과 역까지 제시하며 되묻는다 */
const askToChoose = (placeIndex, { places }, question) => {
  const [best] = places;
  const choices = isDistrict(best) ? placeIndex.listDistrict(best) : places;
  return createResult(choices, { question });
};

/** 입력이 시·도뿐일 때 제시할 시·군·구 */
const districtsOf = (placeIndex, { province }, words) =>
  province && words.length === 1 ? placeIndex.listProvince(province) : [];

// ── 이름이 일치하는 곳 ─────────────────────────────────────

/** '서울'처럼 시·도만 입력하면 소속 시·군·구를 보여 준다 */
const findProvince = (placeIndex, query) => {
  const places = districtsOf(placeIndex, query, query.standardWords);
  const isSelectable = places.some(({ name }) => name === query.province);
  return createResultIfFound(places, {
    question: isSelectable ? '' : PROVINCE_ONLY_QUESTION,
  });
};

/** 관공서는 관할 시·군·구로 본다. '서초구청' → '서초구' */
const dropOfficeSuffix = (name) => name.replace(/(\S[시군구])청$/, '$1');

/**
 * 입력한 그대로, 시·도를 분리해서, 마지막 두 단어를 붙여서, 전부 붙여서 해석한다.
 * '강남구청'처럼 이름이 같은 역이 있을 수 있어 관공서 이름은 마지막에 바꿔 본다.
 */
const readingsOf = ({ words, standardWords }) => {
  const typedName = words.join(' ');
  const standardName = standardWords.join(' ');
  return new Set([
    typedName,
    standardName,
    standardName.replace(/ (\S+)$/, '$1'),
    words.join(''),
    dropOfficeSuffix(typedName),
    dropOfficeSuffix(standardName),
  ]);
};

const findByReadings = (placeIndex, query) =>
  firstResult([...readingsOf(query)], (reading) =>
    findByWords(placeIndex, reading.split(' ')),
  );

/** '인천 서구 청라동'처럼 개편 전 이름이 포함된 주소를 새 시·군·구에서 찾는다 */
const findInSuccessors = (placeIndex, { standardWords }, { successors }) => {
  const townWords = standardWords.slice(2);
  if (townWords.length === 0) return null;
  const places = successors.flatMap((successor) =>
    placeIndex.find([...successor.split(' '), ...townWords]),
  );
  return createResultIfFound(places, { matchedName: townWords.at(-1) });
};

/** 새 시·군·구가 하나뿐이면 되묻지 않고, 선택한 뒤에 변경된 이름을 알린다 */
const listSuccessors = (placeIndex, query, former) => {
  const formerName = `${former.province} ${former.district}`;
  const places = placeIndex.findByFullNames(former.successors);
  const isDistrictOnly =
    query.standardWords.length === 2 && !query.isRoadAddress;
  if (places.length > 1 || !isDistrictOnly) {
    return createResult(places, { question: reorganizedQuestion(formerName) });
  }
  const message = `행정구역 개편: ${formerName} → ${places[0].name}`;
  return createResult(places, { message });
};

const findReorganized = (placeIndex, query) => {
  const former = findReorganizedDistrict(query.standardWords);
  if (!former) return null;
  return (
    findInSuccessors(placeIndex, query, former) ??
    listSuccessors(placeIndex, query, former)
  );
};

/** 붙여 쓴 두 지명을 나눠서 찾는다. '수원영통' → '수원', '영통' */
const findBySplitting = (placeIndex, { standardWords }) => {
  const [regions, name] = splitLast(standardWords);
  const positions = countDown(name.length - MIN_NAME_LENGTH, MIN_NAME_LENGTH);
  return firstResult(positions, (position) => {
    const parts = [name.slice(0, position), name.slice(position)];
    return findByWords(placeIndex, [...regions, ...parts]);
  });
};

/** 도로명 앞에 동이나 역이 있으면 그대로 사용하고, 없으면 동을 선택하게 한다 */
const confirmRoadAddress = (placeIndex, query, result) => {
  const [best] = result.places;
  const hasTown = !query.startsWithRoadName && !isDistrict(best);
  if (!query.isRoadAddress || hasTown || result.question) return result;
  return askToChoose(placeIndex, result, ROAD_ADDRESS_QUESTION);
};

const findNamedPlace = (placeIndex, query) => {
  const result =
    findByReadings(placeIndex, query) ??
    findReorganized(placeIndex, query) ??
    findBySplitting(placeIndex, query);
  return result && confirmRoadAddress(placeIndex, query, result);
};

// ── 유사한 곳 ──────────────────────────────────────────────

/** 입력한 지역에는 없는 이름이면 다른 지역의 동명 지역을 제시한다. 같은 시·도가 우선이다 */
const suggestNamesakes = (placeIndex, query) => {
  const { province, standardWords } = query;
  if (standardWords.length < 2) return null;
  const namesakes = placeIndex.findNamesakes(standardWords.at(-1));
  const inProvince = province
    ? namesakes.filter((place) => place.isWithin(province))
    : [];
  return createResultIfFound(inProvince.length > 0 ? inProvince : namesakes, {
    question: notFoundQuestion(query),
  });
};

/** 앞부분이 일치하는 이름을 제시한다. '광안리' → '광안동' */
const suggestSimilarNames = (placeIndex, query) => {
  const [regions, name] = splitLast(query.standardWords);
  const question = PLACE_NAME_ENDING.test(name)
    ? notFoundQuestion(query)
    : buildingQuestion(query);
  const lengths = countDown(name.length - 1, MIN_NAME_LENGTH);
  return firstResult(lengths, (length) => {
    const places = placeIndex.findByPrefix(name.slice(0, length), regions);
    return createResultIfFound(places, { question });
  });
};

const suggestDistricts = (placeIndex, query, words) =>
  createResultIfFound(districtsOf(placeIndex, query, words), {
    question: notFoundQuestion(query),
  });

/** 동이나 역을 정확히 찾았으면 뒤의 알 수 없는 단어는 무시한다 */
const findLeadingPlace = (placeIndex, query, words) => {
  const result = findByWords(placeIndex, words);
  if (!result) return null;
  const [best] = result.places;
  const isClear = !isDistrict(best) && !best.isNamedPartly(result.matchedName);
  if (isClear) return result;
  return askToChoose(placeIndex, result, notFoundQuestion(query));
};

/** 뒤의 알 수 없는 단어를 하나씩 제외하고 찾는다. '연남동 스타벅스' → '연남동' */
const findWithoutTrailingWords = (placeIndex, query) => {
  const { standardWords } = query;
  const leadingParts = countDown(standardWords.length - 1, 1).map((count) =>
    standardWords.slice(0, count),
  );
  return firstResult(
    leadingParts,
    (words) =>
      suggestDistricts(placeIndex, query, words) ??
      findLeadingPlace(placeIndex, query, words),
  );
};

// ── 검색 ───────────────────────────────────────────────────

/** 정확한 방법부터 시도한다 */
const SEARCHES = [
  findProvince,
  findNamedPlace,
  suggestNamesakes,
  suggestSimilarNames,
  findWithoutTrailingWords,
];

/**
 * 검색어에 맞는 지명을 찾는다. 확실하지 않으면 question 으로 되묻는다.
 * @param {PlaceIndex} placeIndex
 * @param {string} text  입력한 글자 그대로
 * @returns {PlaceSearchResult}
 */
export const searchPlaces = (placeIndex, text) => {
  const query = parsePlaceQuery(text);
  if (query.words.length === 0) return NO_RESULT;
  return (
    firstResult(SEARCHES, (search) => search(placeIndex, query)) ?? NO_RESULT
  );
};

/** 되묻지 않고 첫 번째 결과를 선택해도 되는지 */
export const isCertain = ({ places, question }) =>
  places.length > 0 && !question;

/** 시·군·구를 찾았으면 시·군·구하고만 비교한다. '안동'은 대개 김해시 안동이 아니라 안동시다 */
const isDistantNamesake = (place, other) =>
  (isDistrict(other) || !isDistrict(place)) &&
  other.region !== place.region &&
  !other.name.startsWith(`${place.name} `) &&
  distanceKm(place, other) > NAMESAKE_DISTANCE_KM;

/** 첫 번째 결과의 동명 지역이 멀리 떨어진 곳에 있는지. 동 번호만 다른 곳도 동명으로 본다 */
export const hasDistantNamesake = ({ places, matchedName }) => {
  const [best, ...others] = places;
  if (!matchedName || !best.isNamed(matchedName)) return false;
  return others.some(
    (other) =>
      other.isNamedSimilarly(matchedName) && isDistantNamesake(best, other),
  );
};

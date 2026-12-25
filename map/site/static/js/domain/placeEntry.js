import { GWANGJU_NAME, isGwangjuDistrict } from './gwangju.js';
import { PLACE_TYPE, toDistrictName } from './place.js';
import { GWANGJU_METROPOLIS } from './placeAliases.js';

/** places.json 의 유형 표기 */
const TYPE_BY_CODE = {
  g: PLACE_TYPE.DISTRICT,
  e: PLACE_TYPE.TOWN,
  s: PLACE_TYPE.STATION,
  d: PLACE_TYPE.AREA,
};

/** 이름 일치 점수. 낮을수록 정확하다. 유형별 가중치를 더해서 사용한다 */
export const SCORE = {
  JOINED: 0.05, // 띄어쓰기만 다름
  UNNUMBERED: 0.5, // 동 번호만 다름
  PREFIX: 1, // 앞부분만 일치
  JOINED_PREFIX: 1.3,
  PARTIAL: 3, // 중간의 글자만 일치
};
export const NO_MATCH = Infinity;

/** 같은 수준으로 일치하면 시·군·구, 읍·면·동, 역, 기타 지명 순으로 정렬한다 */
const TYPE_WEIGHT = {
  [PLACE_TYPE.DISTRICT]: 0.1,
  [PLACE_TYPE.TOWN]: 0.12,
  [PLACE_TYPE.STATION]: 0.15,
  [PLACE_TYPE.AREA]: 0.4,
};

/** 줄인 이름과 일치하는 시·군·구는 같은 이름의 읍·면·동보다 앞에, 역은 같은 순위에 둔다 */
const ALIAS_SCORE = {
  [PLACE_TYPE.DISTRICT]: 0.11,
  [PLACE_TYPE.STATION]: 0.12,
};

/** 번호만 다른 동까지 같은 이름으로 보는 기준. 기타 지명(0.5 + 0.4)은 번호까지 같아야 한다 */
const SIMILAR_NAME_LIMIT = 0.7;

/** 이보다 짧은 입력은 붙여 쓴 주소로 보지 않는다 */
const MIN_JOINED_LENGTH = 3;
/** 붙여 쓴 주소는 마지막 단어를 이만큼은 적어야 한다. '서초구청'은 '서초구 청계산입구역'이 아니다 */
const MIN_JOINED_NAME_LENGTH = 2;

/** 옛 광주광역시와 경기 광주시 중 어느 쪽인지 알 수 없는 이름 */
const AMBIGUOUS_GWANGJU_NAMES = ['광주', '광주시'];

const isInGwangjuMetropolis = (name) => isGwangjuDistrict(toDistrictName(name));

const isInGyeonggiGwangju = (name) => name.startsWith('경기 광주시 ');

/** 시에 속한 구('수원시 영통구')는 제외한다. '영통'을 검색하면 영통역이 먼저 나와야 한다 */
const isCityOrCounty = ({ type }, words) =>
  type === PLACE_TYPE.DISTRICT && words.length < 3 && words.at(-1).length > 2;

/** 같은 곳을 가리키는 다른 이름. '안동시' → '안동', '서면역' → '서면' */
const aliasesOf = (place, words) => {
  const lastWord = words.at(-1);
  if (place.name === GWANGJU_NAME) return ['광주시', GWANGJU_METROPOLIS];
  if (isCityOrCounty(place, words)) return [lastWord.replace(/[시군구]$/, '')];
  if (place.type === PLACE_TYPE.STATION) return [lastWord.replace(/역$/, '')];
  return [];
};

/** '광교1동' → '광교동', '면목3·8동' → '면목동' */
const dropTownNumber = (word) => word.replace(/제?\d+(·\d+)*(?=[동가]$)/, '');

/** 붙여 쓴 주소. '서울마포구연남동', '마포구연남동', '연남동' */
const joinedNamesOf = (words) =>
  words.map((_, index) => words.slice(index).join(''));

/** 검색 대상 지명 한 곳. 비교에 사용할 여러 표기를 미리 만들어 둔다 */
export class PlaceEntry {
  #words;

  #lastWord;

  #aliases;

  #unnumberedName;

  #joinedNames;

  /** @param {Array} record  places.json 한 줄: [이름, 경도, 위도, 유형, 반경, 번화 정도] */
  constructor([name, lng, lat, typeCode, radiusKm, busyness]) {
    this.name = name;
    this.lng = lng;
    this.lat = lat;
    this.type = TYPE_BY_CODE[typeCode];
    this.radiusKm = radiusKm;
    this.busyness = busyness;
    this.typeWeight = TYPE_WEIGHT[this.type];

    this.#words = name.toLowerCase().split(' ');
    this.#lastWord = this.#words.at(-1);
    this.#aliases = aliasesOf(this, this.#words);
    this.#unnumberedName = dropTownNumber(this.#lastWord);
    this.#joinedNames = joinedNamesOf(this.#words);
  }

  /** 상위 지역 '서울 마포구'. 시·도이면 '' */
  get region() {
    return this.name.split(' ').slice(0, -1).join(' ');
  }

  /** 공백을 제외한 전체 이름의 길이 */
  get nameLength() {
    return this.#joinedNames[0].length;
  }

  /** 실종 위치로 지정할 Place */
  toPlace() {
    const { name, lng, lat, type, radiusKm } = this;
    const district = toDistrictName(name);
    return { name, lng, lat, type, district, radiusKm };
  }

  /** 입력한 상위 지역에 속하는지. '마포'처럼 지역 이름의 앞부분만 적어도 된다 */
  isWithin(region) {
    if (region === GWANGJU_METROPOLIS) return isInGwangjuMetropolis(this.name);
    if (AMBIGUOUS_GWANGJU_NAMES.includes(region)) {
      return isInGwangjuMetropolis(this.name) || isInGyeonggiGwangju(this.name);
    }
    return this.#words.slice(0, -1).some((word) => word.startsWith(region));
  }

  /** 마지막 단어가 prefix 로 시작하는지 */
  startsWith(prefix) {
    return this.#lastWord.startsWith(prefix);
  }

  /** 이름이 같은지. 줄인 이름도 같은 이름으로 본다 */
  isNamed(word) {
    return this.scoreName(word) < SCORE.UNNUMBERED;
  }

  /** 이름이 같거나 동 번호만 다른지 */
  isNamedSimilarly(word) {
    return this.scoreName(word) < SIMILAR_NAME_LIMIT;
  }

  /** 이름의 일부만 일치하는지. '연남' → '연남동' */
  isNamedPartly(word) {
    const score = this.scoreName(word);
    return score >= SCORE.PREFIX && score < NO_MATCH;
  }

  /** 마지막 단어와 word 의 일치 점수 */
  scoreName(word) {
    if (this.#lastWord === word) return this.typeWeight;
    if (this.#aliases.includes(word)) return ALIAS_SCORE[this.type];
    if (this.#unnumberedName === word) {
      return SCORE.UNNUMBERED + this.typeWeight;
    }
    if (this.startsWith(word)) return SCORE.PREFIX + this.typeWeight;
    const isPartOfName = word.length > 1 && this.#lastWord.includes(word);
    return isPartOfName ? SCORE.PARTIAL + this.typeWeight : NO_MATCH;
  }

  /** 붙여 쓴 주소('마포구연남동')까지 비교한 일치 점수 */
  scoreAddress(text) {
    const score = this.scoreName(text);
    const mayBeJoined = text.length >= MIN_JOINED_LENGTH;
    return score === NO_MATCH && mayBeJoined ? this.#scoreJoined(text) : score;
  }

  /** 붙여 쓴 주소는 단어의 첫 글자에서 시작해 마지막 단어에서 끝나야 한다 */
  #scoreJoined(text) {
    const joinedName = this.#joinedNames.find(
      (name) =>
        name.startsWith(text) &&
        text.length >=
          name.length - this.#lastWord.length + MIN_JOINED_NAME_LENGTH,
    );
    if (!joinedName) return NO_MATCH;
    const score = joinedName === text ? SCORE.JOINED : SCORE.JOINED_PREFIX;
    return score + this.typeWeight;
  }
}

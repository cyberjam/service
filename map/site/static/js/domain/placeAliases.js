/** 시·도와 시·군·구의 다양한 표기를 지명 자료(places.json)의 이름으로 통일하는 표 */

/**
 * '광주광역시'라고 명시한 경우의 내부 표기.
 * '광주'와 '광주시'는 경기 광주시일 수도 있어 구분한다.
 */
export const GWANGJU_METROPOLIS = '광주!';

/** 지명 자료의 시·도 이름과 입력 가능한 이름 */
export const PROVINCE_NAMES = {
  서울: ['서울', '서울시', '서울특별시'],
  부산: ['부산', '부산시', '부산광역시'],
  대구: ['대구', '대구시', '대구광역시'],
  인천: ['인천', '인천시', '인천광역시'],
  대전: ['대전', '대전시', '대전광역시'],
  울산: ['울산', '울산시', '울산광역시'],
  세종: ['세종', '세종시', '세종특별자치시'],
  광주: ['광주', '광주시'],
  [GWANGJU_METROPOLIS]: ['광주광역시'],
  경기: ['경기', '경기도'],
  강원: ['강원', '강원도', '강원특별자치도'],
  충북: ['충북', '충청북도'],
  충남: ['충남', '충청남도'],
  전북: ['전북', '전라북도', '전북특별자치도'],
  전남광주: ['전남광주', '전남광주통합특별시', '전남', '전라남도'],
  경북: ['경북', '경상북도'],
  경남: ['경남', '경상남도'],
  제주: ['제주', '제주도', '제주특별자치도'],
};

/** 긴 이름부터 비교해야 '서울특별시'를 '서울' + '특별시'로 읽지 않는다 */
const PROVINCE_PREFIXES = Object.entries(PROVINCE_NAMES)
  .flatMap(([province, prefixes]) =>
    prefixes.map((prefix) => ({ prefix, province })),
  )
  .sort((a, b) => b.prefix.length - a.prefix.length);

/** '서울마포구'처럼 붙여 쓴 시·도. '서울역'이나 '경기대로'는 시·도로 보지 않는다 */
const isJoinedToProvince = (word, prefix) =>
  word.startsWith(prefix) &&
  word.length > prefix.length + 1 &&
  !/[로길]$/.test(word);

/** 단어 앞에 적힌 시·도를 찾는다. '서울시마포구' → { prefix: '서울시', province: '서울' } */
export const findProvincePrefix = (word) =>
  PROVINCE_PREFIXES.find(
    ({ prefix }) => word === prefix || isJoinedToProvince(word, prefix),
  );

/** 이름이나 소속이 바뀐 시·군·구 */
const REORGANIZED_DISTRICTS = [
  {
    province: '인천',
    district: '서구',
    successors: ['인천 서해구', '인천 검단구'],
  },
  {
    province: '인천',
    district: '중구',
    successors: ['인천 제물포구', '인천 영종구'],
  },
  {
    province: '인천',
    district: '동구',
    successors: ['인천 제물포구'],
  },
  {
    province: '경북',
    district: '군위군',
    successors: ['대구 군위군'],
  },
];

const MIN_DISTRICT_LENGTH = 2;

/** 검색어 앞의 두 단어에서 개편 전 시·군·구를 찾는다. '경북 군위'처럼 줄인 이름도 허용한다 */
export const findReorganizedDistrict = ([province, district = '']) =>
  REORGANIZED_DISTRICTS.find(
    (former) =>
      former.province === province &&
      district.length >= MIN_DISTRICT_LENGTH &&
      former.district.startsWith(district),
  );

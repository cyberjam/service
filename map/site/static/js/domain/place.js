/**
 * 실종 위치
 * @typedef {object} Place
 * @property {string} name      '서울 마포구 연남동', '연남동 근처'
 * @property {number} lng
 * @property {number} lat
 * @property {string} type      PLACE_TYPE 값
 * @property {string} district  관할 시·군·구 '서울 마포구'
 * @property {number} sizeKm    지명이 차지하는 범위의 반경. 모르면 0
 */
export const PLACE_TYPE = {
  DISTRICT: 'district',
  TOWN: 'town',
  STATION: 'station',
  AREA: 'area',
  POINT: 'point',
};

/** 시·도 전체처럼 넓은 지명은 이 반경 안에서만 '전체'로 부른다 */
const WHOLE_REGION_RADIUS_KM = 5;

export const isDistrict = (place) => place.type === PLACE_TYPE.DISTRICT;

export const isSamePosition = (place, other) =>
  place?.lng === other.lng && place.lat === other.lat;

/** 보호소를 관할하는 시·군·구까지만 남긴다. '경기 고양시 덕양구' → '경기 고양시' */
export const toDistrictName = (name) => name.split(' ').slice(0, 2).join(' ');

/** '서울 마포구 연남동' → '연남동'. 지도에서 지정한 위치('연남동 근처')는 그대로 */
export const shortPlaceName = (place) =>
  place.type === PLACE_TYPE.POINT ? place.name : place.name.split(' ').pop();

/**
 * 검색창에 표시할 이름. 좁은 화면에서 뒤가 잘려도 동 이름이 보이게 앞에 둔다.
 * '경기 수원시 장안구 정자동' → '정자동 (수원시 장안구)'
 */
export const describePlace = (place) => {
  const regions = place.name.split(' ').slice(0, -1);
  const isSingleName = place.type === PLACE_TYPE.POINT || regions.length === 0;
  if (isSingleName) return place.name;
  return `${shortPlaceName(place)} (${regions.slice(-2).join(' ')})`;
};

/** 검색 범위 이름. '연남동 반경 10km', '고양시 및 반경 10km' */
export const describeArea = (place, radiusKm) => {
  if (!isDistrict(place)) return `${shortPlaceName(place)} 반경 ${radiusKm}km`;

  const words = place.name.split(' ');
  if (words.length === 1 && radiusKm <= WHOLE_REGION_RADIUS_KM) {
    return `${words[0]} 전체`;
  }
  const city = words.length > 1 ? words[1] : words[0];
  return `${city} 및 반경 ${radiusKm}km`;
};

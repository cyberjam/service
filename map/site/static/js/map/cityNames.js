/** 지명 자료에는 '장안구'처럼 구 이름만 있는 시가 있어, 읍·면·동을 모아 시·군 이름표를 만든다 */
import { GWANGJU_NAME, isGwangjuDistrict } from '../domain/gwangju.js';

/** 읍·면·동이 이만큼 있는 시는 그 지역의 중심 도시라서 더 넓은 지도에서도 표시한다 */
const LARGE_CITY_TOWNS = 20;

/** '경기 수원시 장안구' → '경기 수원시', '경남 고성군' → '경남 고성군', '서울 종로구' → '서울' */
const cityOf = (district) => {
  if (isGwangjuDistrict(district)) return GWANGJU_NAME;
  const [province, name] = district.split(' ');
  return name.endsWith('구') ? province : `${province} ${name}`;
};

const average = (values) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * @param {Array[]} towns       읍·면·동의 [이름, 경도, 위도, 종류 번호, 시·군·구 순번]
 * @param {string[]} districts  시·군·구 이름
 * @returns {{ name: string, lng: number, lat: number, isLarge: boolean }[]}
 *   위치는 읍·면·동의 평균 좌표다
 */
export const listCities = (towns, districts) => {
  const townsByCity = new Map();
  towns.forEach((town) => {
    const [, , , , districtIndex] = town;
    const city = cityOf(districts[districtIndex]);
    townsByCity.set(city, [...(townsByCity.get(city) ?? []), town]);
  });
  return [...townsByCity].map(([city, members]) => ({
    name: city.split(' ').pop(),
    lng: average(members.map(([, lng]) => lng)),
    lat: average(members.map(([, , lat]) => lat)),
    isLarge: members.length >= LARGE_CITY_TOWNS,
  }));
};

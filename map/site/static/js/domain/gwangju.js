/**
 * 옛 광주광역시. 2026년 행정구역 통합으로 자치구가 '전남광주 동구'처럼 바로 붙어,
 * 시 전체를 가리키는 이름이 따로 없다. 지명 자료에는 '전남광주 광주'로 들어 있다.
 */
export const GWANGJU_NAME = '전남광주 광주';

const DISTRICTS = ['동구', '서구', '남구', '북구', '광산구'];

/** @param {string} district  '전남광주 동구' */
export const isGwangjuDistrict = (district) => {
  const [province, name] = district.split(' ');
  return province === '전남광주' && DISTRICTS.includes(name);
};

/**
 * 시·도 민원 전화. 보호소와 통화할 수 없을 때 담당 부서를 문의할 곳이다.
 * 번호와 운영 시간은 각 시·도의 공식 사이트에서 확인한 것만 넣는다(2026년 12월 확인).
 */
import { GWANGJU_NAME, isGwangjuDistrict } from './gwangju.js';

const ALL_DAY = { hours: '24시간', isAlwaysAnswered: true };
const NIGHT_DESK = { hours: '야간·휴일 당직실 연결', isAlwaysAnswered: true };

/** 휴대폰에서 120 만 누르면 지금 있는 지역으로 연결되므로 지역번호를 붙인다 */
const CALL_CENTERS = {
  서울: { tel: '02-120', ...ALL_DAY },
  인천: { tel: '032-120', ...ALL_DAY },
  경기: { tel: '031-120', ...ALL_DAY },
  부산: { tel: '051-120', ...NIGHT_DESK },
  울산: { tel: '052-120', ...NIGHT_DESK },
  세종: { tel: '044-120', ...NIGHT_DESK },
  광주: { tel: '062-120', ...NIGHT_DESK },
  전남: { tel: '061-287-0011', ...NIGHT_DESK },
  경남: {
    tel: '055-120',
    hours: '야간·휴일 재난상황실 연결',
    isAlwaysAnswered: true,
  },
  제주: { tel: '064-120', hours: '매일 7~22시' },
  대구: { tel: '053-120', hours: '평일 8~22시, 토·공휴일 9~18시' },
  대전: { tel: '042-120', hours: '평일 8~21시, 토·공휴일 9~18시' },
  강원: { tel: '033-120', hours: '매일 8:30~18:30' },
  충남: { tel: '041-120', hours: '평일 8~20시' },
  경북: { tel: '1522-0120', hours: '평일 9~18시, 공휴일 휴무' },
};

/** 전남광주는 통합 전의 시·도마다 민원 전화가 다르다 */
const toCallCenterRegion = (district) => {
  if (district === GWANGJU_NAME || isGwangjuDistrict(district)) return '광주';
  const [province] = district.split(' ');
  return province === '전남광주' ? '전남' : province;
};

/**
 * @param {string} district  '경기 수원시'. 알 수 없으면 ''
 * @returns {{ name: string, tel: string, hours: string, isAlwaysAnswered?: boolean }|null}
 *   확인한 번호가 없는 지역이면 null
 */
export const findCallCenter = (district) => {
  const region = toCallCenterRegion(district);
  // 링크에서 온 값이라 'constructor' 같은 단어일 수도 있다
  if (!Object.hasOwn(CALL_CENTERS, region)) return null;
  return { name: `${region} 민원 전화`, ...CALL_CENTERS[region] };
};

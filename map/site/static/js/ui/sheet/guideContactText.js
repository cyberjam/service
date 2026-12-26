/** 관할 보호소 연락처 항목의 문구 */
import { findCallCenter } from '../../domain/callCenters.js';
import {
  CONTACT_BASIS,
  hasResponsibleShelter,
} from '../../domain/shelterDirectory.js';
import { joinText } from './guideText.js';

const COUNSELING_CENTER = {
  name: '동물보호상담센터',
  tel: '1577-0954',
  hours: '평일 9~18시, 공휴일 휴무',
};

const DISTRICT_OFFICE = '시·군·구청';
const NIGHT_ADVICE = `야간·휴일에는 ${DISTRICT_OFFICE} 당직실에 유기동물 담당자 연결을 요청하세요.`;

const SHELTER_REQUEST = joinText(
  '“비슷한 동물이 입소하면 연락해 주세요”라고 요청해 두세요.',
  '공고 등록 전에 이미 입소했을 수도 있어요.',
);

/** 관할 보호소를 찾았거나 아직 조회 중일 때의 할 일 */
export const CALL_SHELTER_TASK = {
  title: '관할 보호소에 전화',
  text: SHELTER_REQUEST,
};

/** 할 일의 제목과 설명. 관할 보호소를 찾지 못했으면 관할을 문의할 곳을 안내한다 */
export const describeContactTask = (contacts, situation) => {
  if (hasResponsibleShelter(contacts)) return CALL_SHELTER_TASK;
  const { firstDayText, shortDistrictName, district } = situation;
  const officeName = findCallCenter(district)?.name ?? DISTRICT_OFFICE;
  return {
    title: `${officeName}에 관할 보호소 문의`,
    text: joinText(
      `${firstDayText} 이후 ${shortDistrictName} 공고가 없어 관할 보호소를 특정할 수 없어요.`,
      SHELTER_REQUEST,
    ),
  };
};

/**
 * 보호소와 통화할 수 없을 때 문의할 공공기관. 먼저 문의할 곳부터 담는다.
 * @returns {{ name: string, tel: string, hours: string }[]}
 */
export const listPublicOffices = ({ district }) =>
  [findCallCenter(district), COUNSELING_CENTER].filter(Boolean);

/** 야간·휴일에 받는 민원 전화가 없는 지역에만 당직실을 안내한다. 필요 없으면 null */
export const describeNightContact = ({ district }) =>
  findCallCenter(district)?.isAlwaysAnswered ? null : NIGHT_ADVICE;

/** 관할 보호소를 찾지 못했으면 가까운 보호소로 대신 안내한다 */
export const contactKind = ({ basis }) =>
  basis === CONTACT_BASIS.NEAREST ? '인접 보호소' : '관할 보호소';

const describeRegistration = ({ registrationDays }) => {
  if (registrationDays === null) return '';
  return registrationDays <= 1
    ? '공고는 대부분 1일 이내에 등록돼요.'
    : `발견 ${registrationDays}일 후에 공고가 등록되기도 해요.`;
};

const describeConfirmedShelter = (
  contact,
  { firstDayText, shortDistrictName },
) => {
  const { noticeCount, districtNoticeCount } = contact;
  const share =
    noticeCount === districtNoticeCount ? '을 전부' : ` 중 ${noticeCount}건을`;
  return joinText(
    `${firstDayText} 이후 ${shortDistrictName} 공고 ${districtNoticeCount}건${share} 담당했어요.`,
    describeRegistration(contact),
  );
};

const DESCRIPTIONS = {
  [CONTACT_BASIS.RECENT_NOTICES]: describeConfirmedShelter,
  [CONTACT_BASIS.OFFICIAL_LIST]: (contact, { shortDistrictName }) =>
    `공식 보호소 목록에 등록된 ${shortDistrictName} 연락처예요.`,
  [CONTACT_BASIS.ADJACENT]: ({ noticeCount }, { animal }) =>
    `인접 보호소예요. 검색 범위 내 ${animal} ${noticeCount}마리를 보호 중이에요.`,
  [CONTACT_BASIS.NEAREST]: () => '인접 지역 보호소예요.',
};

/** 이 보호소를 안내하는 이유 */
export const describeContact = (contact, situation) =>
  DESCRIPTIONS[contact.basis](contact, situation);

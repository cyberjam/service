/** 관할 보호소 연락처 항목의 문구 */
import {
  CONTACT_BASIS,
  hasResponsibleShelter,
} from '../../domain/shelterDirectory.js';
import { joinText } from './guideText.js';

/** 120 민원 전화로 안내하는 지역 */
const CALL_CENTER_REGIONS = ['서울', '인천'];

const CALL_CENTER = {
  name: '120',
  note: ['연결이 안 되면 ', { label: '120', tel: '120' }, '에 문의하세요. '],
};
const DISTRICT_OFFICE = {
  name: '시·군·구청',
  note: [
    '야간·휴일에는 시·군·구청 당직실에 유기동물 담당자 연결을 요청하세요. ',
  ],
};
const COUNSELING_CENTER_NOTE = [
  '동물보호상담센터 ',
  { label: '1577-0954', tel: '1577-0954' },
  ' (평일 9~18시, 공휴일 휴무)',
];

const SHELTER_REQUEST = joinText(
  '“비슷한 동물이 입소하면 연락해 주세요”라고 요청해 두세요.',
  '공고 등록 전에 이미 입소했을 수도 있어요.',
);

/** 관할 보호소를 모르거나 연결되지 않을 때 문의할 공공기관 */
const findPublicOffice = ({ district }) =>
  CALL_CENTER_REGIONS.some((region) => district.startsWith(region))
    ? CALL_CENTER
    : DISTRICT_OFFICE;

/** 관할 보호소를 찾았거나 아직 조회 중일 때의 할 일 */
export const CALL_SHELTER_TASK = {
  title: '관할 보호소에 전화',
  text: SHELTER_REQUEST,
};

/** 할 일의 제목과 설명. 관할 보호소를 찾지 못했으면 관할을 문의할 곳을 안내한다 */
export const describeContactTask = (contacts, situation) => {
  if (hasResponsibleShelter(contacts)) return CALL_SHELTER_TASK;
  const { firstDayText, shortDistrictName } = situation;
  return {
    title: `${findPublicOffice(situation).name}에 관할 보호소 문의`,
    text: joinText(
      `${firstDayText} 이후 ${shortDistrictName} 공고가 없어 관할 보호소를 특정할 수 없어요.`,
      SHELTER_REQUEST,
    ),
  };
};

/** 보호소와 연결되지 않을 때 문의할 연락처. 문자열과 전화 링크({ label, tel })를 섞은 배열이다 */
export const describePublicOffice = (situation) => [
  ...findPublicOffice(situation).note,
  ...COUNSELING_CENTER_NOTE,
];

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

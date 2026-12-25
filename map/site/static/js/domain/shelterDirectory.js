/** 실종 위치에서 연락할 보호소를 찾는다 */
import { daysBetween } from './dates.js';

/** 보호소를 안내하는 근거 */
export const CONTACT_BASIS = {
  /** 최근 공고를 실제로 담당한 관할 보호소 */
  RECENT_NOTICES: 'recent-notices',
  /** 공식 보호소 목록에 관할로 등록된 보호소 */
  OFFICIAL_LIST: 'official-list',
  /** 검색 범위에서 발견된 동물을 보호 중인 인접 보호소 */
  ADJACENT: 'adjacent',
  /** 관할 보호소를 특정할 수 없을 때 대신 안내하는 보호소 */
  NEAREST: 'nearest',
};

/**
 * @typedef {object} ShelterContact
 * @property {string} basis  CONTACT_BASIS 값
 * @property {{ name: string, tel: string }} shelter
 * @property {number} [noticeCount]  담당한 공고 수. 공식 목록의 보호소에는 없다
 * @property {number} [districtNoticeCount]  관할 전체의 공고 수. RECENT_NOTICES 에만 있다
 * @property {number|null} [registrationDays]  estimateRegistrationDays 의 결과. RECENT_NOTICES 에만 있다
 */

/** 근거별로 안내할 보호소 수. 많으면 어디에 먼저 전화할지 고르기 어렵다 */
const CONTACT_LIMIT = {
  [CONTACT_BASIS.RECENT_NOTICES]: 3,
  [CONTACT_BASIS.OFFICIAL_LIST]: 3,
  [CONTACT_BASIS.ADJACENT]: 2,
  [CONTACT_BASIS.NEAREST]: 3,
};

/** 관할을 모를 때는 가장 가까운 공고 몇 건을 담당한 보호소로 추정한다 */
const NEAREST_NOTICE_COUNT = 8;

/** 공고가 이보다 적으면 등록 소요 일수를 추정하지 않는다 */
const MIN_NOTICES_TO_ESTIMATE = 5;
/** 늦게 등록되는 공고까지 고려해 평균 대신 90퍼센타일을 쓴다 */
const REGISTRATION_PERCENTILE = 0.9;

const telDigits = ({ tel }) => tel.replace(/\D/g, '');

/** 이름 표기는 공고마다 다를 수 있어 전화번호로 비교한다 */
const isSameShelter = (shelter, other) =>
  telDigits(shelter) === telDigits(other);

/** 전화번호가 같은 보호소는 먼저 나온 것만 남긴다 */
const uniqueByTel = (contacts) =>
  contacts.filter(
    ({ shelter }, index) =>
      index ===
      contacts.findIndex((other) => isSameShelter(other.shelter, shelter)),
  );

/** 이미 안내한 보호소를 제외하고 근거별 상한까지 덧붙인다 */
const addContacts = (contacts, basis, entries) => {
  const candidates = entries.map((entry) => ({ basis, ...entry }));
  const limit = contacts.length + CONTACT_LIMIT[basis];
  return uniqueByTel([...contacts, ...candidates]).slice(0, limit);
};

/** 보호소별 담당 건수를 집계한다. 건수가 많은 순서의 { shelter, noticeCount } */
const rankShelters = (notices) => {
  const entries = new Map();
  notices.forEach(({ shelter }) => {
    const key = telDigits(shelter);
    const entry = entries.get(key) ?? { shelter, noticeCount: 0 };
    entries.set(key, { ...entry, noticeCount: entry.noticeCount + 1 });
  });
  return [...entries.values()].sort((a, b) => b.noticeCount - a.noticeCount);
};

/** 발견 후 공고가 등록되기까지 걸리는 일수. 공고가 적어 추정할 수 없으면 null */
export const estimateRegistrationDays = (notices) => {
  if (notices.length < MIN_NOTICES_TO_ESTIMATE) return null;
  const delays = notices
    .map(({ foundDay, noticeStart }) => daysBetween(foundDay, noticeStart))
    .sort((a, b) => a - b);
  const index = Math.floor(delays.length * REGISTRATION_PERCENTILE);
  return Math.max(0, delays[index]);
};

/** 최근 공고로 확인된 관할 보호소. 담당 비율과 등록 소요 일수를 함께 담는다 */
const findConfirmedContacts = (notices, finder) => {
  const districtNotices = notices.filter((notice) =>
    finder.isOwnDistrict(notice),
  );
  const contacts = addContacts(
    [],
    CONTACT_BASIS.RECENT_NOTICES,
    rankShelters(districtNotices),
  );
  return contacts.map((contact) => ({
    ...contact,
    districtNoticeCount: districtNotices.length,
    registrationDays: estimateRegistrationDays(
      notices.filter(({ shelter }) => isSameShelter(shelter, contact.shelter)),
    ),
  }));
};

/**
 * 세종과 제주는 보호소가 시·도 단위로도 등록돼 있어 시·도 이름까지 찾는다.
 * '서울'처럼 시·도 전체를 검색하면 구별 보호소는 관할을 좁힐 수 없어 제외된다.
 */
const findRegisteredShelters = (officialShelters, district) => {
  const [province] = district.split(' ');
  return officialShelters
    .filter(({ districtKey }) => [district, province].includes(districtKey))
    .map((shelter) => ({ shelter }));
};

const rankAdjacentShelters = (notices, finder) =>
  rankShelters(notices.filter((notice) => finder.isRelevant(notice)));

const rankNearestShelters = (notices, finder) => {
  const nearestFirst = [...notices].sort(
    (a, b) => finder.distanceKm(a) - finder.distanceKm(b),
  );
  return rankShelters(nearestFirst.slice(0, NEAREST_NOTICE_COUNT));
};

/**
 * 연락할 보호소를 안내 순서대로 정리한다.
 * 관할 보호소를 특정할 수 없으면 가까운 보호소로 대체한다.
 * @param {{ notices, closedNotices?, officialShelters? }} records  공고와 추가로 받은 자료
 * @param {{ finder: NoticeFinder, district: string }} search  실종 조건과 관할 시·군·구
 * @returns {ShelterContact[]}
 */
export const findShelterContacts = (
  { notices, closedNotices = [], officialShelters = [] },
  { finder, district },
) => {
  const recentNotices = [...notices, ...closedNotices];
  const responsible = addContacts(
    findConfirmedContacts(recentNotices, finder),
    CONTACT_BASIS.OFFICIAL_LIST,
    findRegisteredShelters(officialShelters, district),
  );
  if (responsible.length === 0) {
    const nearest = rankNearestShelters(recentNotices, finder);
    return addContacts([], CONTACT_BASIS.NEAREST, nearest);
  }
  const adjacent = rankAdjacentShelters(notices, finder);
  return addContacts(responsible, CONTACT_BASIS.ADJACENT, adjacent);
};

/** 관할 보호소를 찾았는지. 못 찾았으면 가까운 보호소만 들어 있다 */
export const hasResponsibleShelter = (contacts) =>
  contacts.some(({ basis }) => basis !== CONTACT_BASIS.NEAREST);

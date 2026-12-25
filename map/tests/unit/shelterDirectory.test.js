import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NoticeFinder } from '../../site/static/js/domain/noticeFinder.js';
import {
  CONTACT_BASIS,
  estimateRegistrationDays,
  findShelterContacts,
  hasResponsibleShelter,
} from '../../site/static/js/domain/shelterDirectory.js';
import {
  createCatalog,
  createRecord,
  createState,
  YEONNAM,
} from './support/fixtures.js';

const GOYANG = '경기도 고양시';

const createShelter = (number) => ({
  name: `예시 보호소 ${number}`,
  tel: `000-0000-000${number}`,
});
const createShelters = (count) =>
  Array.from({ length: count }, (_, index) => createShelter(index + 1));
const [mapoShelter, clinic, goyangShelter, distantShelter, extraShelter] =
  createShelters(5);

const createNotice = (shelter, overrides) => {
  const [notice] = createCatalog([createRecord(overrides)]).notices;
  return Object.assign(notice, { shelter });
};
const createNotices = (count, shelter, overrides) =>
  Array.from({ length: count }, () => createNotice(shelter, overrides));

const register = (districtKey, shelter) => ({ districtKey, ...shelter });

const findContacts = (records, conditions = {}) => {
  const state = createState({ place: YEONNAM, radiusKm: 5, ...conditions });
  return findShelterContacts(
    { notices: [], ...records },
    {
      finder: new NoticeFinder(createCatalog([]), state),
      district: state.place.district,
    },
  );
};
const summarize = (contacts) =>
  contacts.map(({ basis, shelter }) => [basis, shelter.name]);

test('최근 공고를 많이 담당한 관할 보호소부터 안내한다', () => {
  const contacts = findContacts({
    notices: [...createNotices(1, clinic), ...createNotices(2, mapoShelter)],
    closedNotices: createNotices(1, mapoShelter),
  });
  assert.deepEqual(summarize(contacts), [
    [CONTACT_BASIS.RECENT_NOTICES, mapoShelter.name],
    [CONTACT_BASIS.RECENT_NOTICES, clinic.name],
  ]);
  assert.equal(contacts[0].noticeCount, 3);
  assert.equal(contacts[0].districtNoticeCount, 4);
  assert.equal(hasResponsibleShelter(contacts), true);
});

test('등록 소요 일수는 보호소마다 따로 추정한다', () => {
  const slow = { foundDay: '20261210', noticeStart: '20261213' };
  const [fastContact, slowContact] = findContacts({
    notices: [
      ...createNotices(6, mapoShelter),
      ...createNotices(5, clinic, slow),
    ],
  });
  assert.equal(fastContact.registrationDays, 1);
  assert.equal(slowContact.registrationDays, 3);
});

test('이름 표기가 달라도 전화번호가 같으면 같은 보호소다', () => {
  const sameShelter = { name: '예시보호소1', tel: '00000000001' };
  const contacts = findContacts({
    notices: [createNotice(mapoShelter), createNotice(sameShelter)],
  });
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].noticeCount, 2);
});

test('공식 목록에서는 관할이 같고 번호가 겹치지 않는 보호소만 덧붙인다', () => {
  const contacts = findContacts({
    notices: [createNotice(mapoShelter)],
    officialShelters: [
      register('서울 마포구', mapoShelter),
      register('서울 마포구', clinic),
      register('서울 마포구', clinic),
      register('서울 용산구', extraShelter),
    ],
  });
  assert.deepEqual(summarize(contacts), [
    [CONTACT_BASIS.RECENT_NOTICES, mapoShelter.name],
    [CONTACT_BASIS.OFFICIAL_LIST, clinic.name],
  ]);
});

test('시·도 단위로 등록된 보호소는 그 시·도 어디서나 관할이다', () => {
  const officialShelters = [register('제주', mapoShelter)];
  const jeju = { ...YEONNAM, district: '제주 서귀포시' };
  const contacts = findContacts({ officialShelters }, { place: jeju });
  assert.deepEqual(summarize(contacts), [
    [CONTACT_BASIS.OFFICIAL_LIST, mapoShelter.name],
  ]);
  assert.equal(findContacts({ officialShelters }).length, 0);
});

test('시·도 전체를 검색하면 시·군·구별 공식 보호소는 안내하지 않는다', () => {
  const contacts = findContacts(
    { officialShelters: [register('서울 마포구', mapoShelter)] },
    { place: { ...YEONNAM, name: '서울', district: '서울' } },
  );
  assert.deepEqual(contacts, []);
});

test('인접 보호소는 검색 조건에 맞는 동물을 보호 중인 곳만 안내한다', () => {
  const contacts = findContacts(
    {
      notices: [
        createNotice(mapoShelter),
        createNotice(clinic, { district: GOYANG }),
        ...createNotices(2, goyangShelter, { district: GOYANG }),
        createNotice(distantShelter, { district: GOYANG, northKm: 20 }),
        createNotice(extraShelter, { district: GOYANG, species: 'cat' }),
      ],
      officialShelters: [register('서울 마포구', clinic)],
    },
    { species: 'dog' },
  );
  assert.deepEqual(summarize(contacts), [
    [CONTACT_BASIS.RECENT_NOTICES, mapoShelter.name],
    [CONTACT_BASIS.OFFICIAL_LIST, clinic.name],
    [CONTACT_BASIS.ADJACENT, goyangShelter.name],
  ]);
  assert.equal(contacts[2].noticeCount, 2);
});

test('관할 보호소를 특정할 수 없으면 가까운 공고를 담당한 보호소로 대신한다', () => {
  const contacts = findContacts({
    notices: [
      ...createNotices(8, goyangShelter, { district: GOYANG, northKm: 10 }),
      ...createNotices(9, distantShelter, { district: GOYANG, northKm: 30 }),
    ],
  });
  assert.deepEqual(summarize(contacts), [
    [CONTACT_BASIS.NEAREST, goyangShelter.name],
  ]);
  assert.equal(hasResponsibleShelter(contacts), false);
});

test('근거마다 안내하는 보호소 수에 상한이 있다', () => {
  const shelters = createShelters(9);
  const contacts = findContacts({
    notices: [
      ...shelters.slice(0, 4).map((shelter) => createNotice(shelter)),
      ...shelters
        .slice(4)
        .map((shelter) => createNotice(shelter, { district: GOYANG })),
    ],
    officialShelters: shelters
      .slice(3, 7)
      .map((shelter) => register('서울 마포구', shelter)),
  });
  const countOf = (basis) =>
    contacts.filter((contact) => contact.basis === basis).length;
  assert.equal(countOf(CONTACT_BASIS.RECENT_NOTICES), 3);
  assert.equal(countOf(CONTACT_BASIS.OFFICIAL_LIST), 3);
  assert.equal(countOf(CONTACT_BASIS.ADJACENT), 2);
});

test('관할을 모를 때는 가까운 보호소를 세 곳까지만 안내한다', () => {
  const contacts = findContacts({
    notices: createShelters(8).map((shelter) =>
      createNotice(shelter, { district: GOYANG }),
    ),
  });
  assert.equal(contacts.length, 3);
});

test('등록 소요 일수는 공고 열 건 중 아홉 건이 등록되는 일수다', () => {
  const createDelayed = (noticeStart) =>
    createNotice(mapoShelter, { foundDay: '20261210', noticeStart });
  const sameDay = Array.from({ length: 18 }, () => createDelayed('20261210'));
  const late = [createDelayed('20261214'), createDelayed('20261220')];
  assert.equal(estimateRegistrationDays([...late, ...sameDay]), 4);
});

test('공고가 적으면 등록 소요 일수를 추정하지 않는다', () => {
  assert.equal(estimateRegistrationDays(createNotices(4, mapoShelter)), null);
  assert.equal(estimateRegistrationDays(createNotices(5, mapoShelter)), 1);
});

test('발견일보다 공고일이 이르게 적힌 공고는 당일 등록으로 본다', () => {
  const mistaken = { foundDay: '20261212', noticeStart: '20261210' };
  const notices = createNotices(5, mapoShelter, mistaken);
  assert.equal(estimateRegistrationDays(notices), 0);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONTACT_BASIS } from '../../site/static/js/domain/shelterDirectory.js';
import {
  contactKind,
  describeContact,
  describeContactTask,
  describeNightContact,
  listPublicOffices,
} from '../../site/static/js/ui/sheet/guideContactText.js';
import { createSituation } from './support/guideSituation.js';

test('관할 보호소를 찾지 못하면 관할을 문의할 곳을 안내한다', () => {
  const nearest = [{ basis: CONTACT_BASIS.NEAREST }];
  const registered = [{ basis: CONTACT_BASIS.OFFICIAL_LIST }];
  const cheongju = { district: '충북 청주시', shortDistrictName: '청주시' };
  const taskOf = (contacts, changes) =>
    describeContactTask(contacts, createSituation(changes));

  assert.equal(taskOf(registered).title, '관할 보호소에 전화');
  assert.equal(taskOf(nearest).title, '서울 민원 전화에 관할 보호소 문의');
  assert.equal(
    taskOf(nearest, cheongju).title,
    '시·군·구청에 관할 보호소 문의',
  );
  assert.match(
    taskOf(nearest, cheongju).text,
    /^11월 25일 이후 청주시 공고가 없어/,
  );
});

test('보호소와 통화할 수 없으면 지역 민원 전화, 동물보호상담센터 순으로 안내한다', () => {
  const namesFor = (district) =>
    listPublicOffices({ district }).map(({ name }) => name);
  assert.deepEqual(namesFor('경기 고양시'), [
    '경기 민원 전화',
    '동물보호상담센터',
  ]);
  assert.deepEqual(namesFor('충북 청주시'), ['동물보호상담센터']);
});

test('야간·휴일에 받는 민원 전화가 없는 지역에는 당직실을 안내한다', () => {
  const adviceFor = (district) => describeNightContact({ district });
  assert.equal(adviceFor('경기 고양시'), null);
  assert.equal(adviceFor('부산 해운대구'), null);
  assert.match(adviceFor('대구 중구'), /^야간·휴일에는 시·군·구청 당직실/);
  assert.match(adviceFor('충북 청주시'), /^야간·휴일에는 시·군·구청 당직실/);
});

test('관할을 알 수 없을 때만 인접 보호소로 소개한다', () => {
  assert.equal(
    contactKind({ basis: CONTACT_BASIS.RECENT_NOTICES }),
    '관할 보호소',
  );
  assert.equal(contactKind({ basis: CONTACT_BASIS.NEAREST }), '인접 보호소');
});

test('관할 보호소는 담당한 공고 비율과 등록 소요 일수를 알려 준다', () => {
  const descriptionOf = (changes) =>
    describeContact(
      {
        basis: CONTACT_BASIS.RECENT_NOTICES,
        noticeCount: 7,
        districtNoticeCount: 7,
        registrationDays: null,
        ...changes,
      },
      createSituation(),
    );
  assert.equal(
    descriptionOf(),
    '11월 25일 이후 마포구 공고 7건을 전부 담당했어요.',
  );
  assert.equal(
    descriptionOf({ registrationDays: 1 }),
    '11월 25일 이후 마포구 공고 7건을 전부 담당했어요. 공고는 대부분 1일 이내에 등록돼요.',
  );
  assert.equal(
    descriptionOf({ noticeCount: 5, registrationDays: 3 }),
    '11월 25일 이후 마포구 공고 7건 중 5건을 담당했어요. 발견 3일 후에 공고가 등록되기도 해요.',
  );
});

test('공식 목록의 보호소와 인접 보호소는 안내하는 이유를 적는다', () => {
  const descriptionOf = (contact) =>
    describeContact(contact, createSituation());
  assert.equal(
    descriptionOf({ basis: CONTACT_BASIS.OFFICIAL_LIST }),
    '공식 보호소 목록에 등록된 마포구 연락처예요.',
  );
  assert.equal(
    descriptionOf({ basis: CONTACT_BASIS.ADJACENT, noticeCount: 2 }),
    '인접 보호소예요. 검색 범위 내 강아지 2마리를 보호 중이에요.',
  );
  assert.equal(
    descriptionOf({ basis: CONTACT_BASIS.NEAREST, noticeCount: 8 }),
    '인접 지역 보호소예요.',
  );
});

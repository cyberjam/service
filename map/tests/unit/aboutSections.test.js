import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { DataCoverage } from '../../site/static/js/domain/dataCoverage.js';
import { createAboutSections } from '../../site/static/js/ui/panel/aboutSections.js';
import {
  createCatalog,
  createRecord,
  freezeToday,
} from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const CONTACT_URL = 'https://example.com/issues';
const COUNTS = {
  totalCount: 5801,
  protectedCount: 4012,
  excludedCount: 83,
  shownCount: 3929,
};

const BROWSER = {
  isIos: false,
  isHomeScreenApp: false,
  isInAppBrowser: false,
};

const createSections = ({
  records = [],
  meta = {},
  goatcounterCode = '',
  device = {},
} = {}) => {
  const catalog = createCatalog(records, { meta: { ...COUNTS, ...meta } });
  const app = {
    catalog,
    coverage: new DataCoverage(catalog.meta, ''),
    buildInfo: { contactUrl: CONTACT_URL, goatcounterCode },
  };
  const sections = createAboutSections(app, { ...BROWSER, ...device });
  return new Map(
    sections.map(({ title, paragraphs }) => [title, paragraphs.flat()]),
  );
};

test('갱신 주기와 수집 시각을 알리고 지연 여부는 지연됐을 때만 적는다', () => {
  const [freshness] = createSections().get('데이터 기준');
  assert.match(freshness, /마다 갱신해요\. 현재 데이터는 12월 25일 09:17 기준/);
  assert.doesNotMatch(freshness, /지연/);
  const meta = { collectedAt: '2026-12-24 08:36', lastDay: '20261224' };
  const [delayed] = createSections({ meta }).get('데이터 기준');
  assert.match(delayed, /12월 24일 08:36 기준이에요\. 지금은 갱신이 지연/);
});

test('수집한 공고 가운데 표시하는 공고 수를 설명한다', () => {
  const [, selection] = createSections().get('데이터 기준');
  assert.match(selection, /^11월 25일 이후 발견된 공고 5,801건 중/);
  assert.match(selection, /보호 중인 동물은 4,012마리예요/);
  assert.match(selection, /공고 등 83건을 제외하고 3,929마리를 표시해요/);
});

test('위치를 몰라 표시하지 못한 공고가 있으면 따로 센다', () => {
  const meta = { shownCount: 3920 };
  const [, selection] = createSections({ meta }).get('데이터 기준');
  assert.match(
    selection,
    /공고 등 83건, 발견 위치를 알 수 없는 공고 9건을 제외하고 3,920마리/,
  );
});

test('위치 정확도는 오차에 따라 세 단계로 나눈다', () => {
  const errors = [0.1, 0.6, 0.7, 2.5, 2.6, 8];
  const records = errors.map((errorKm) => createRecord({ errorKm }));
  const [accuracy] = createSections({ records }).get('위치 정확도');
  assert.match(
    accuracy,
    /주소 수준 2마리, 동네 수준 2마리, 읍·면 또는 시·군 중심 2마리/,
  );
});

test('종료된 공고와 가린 사진, 없는 사진을 센다', () => {
  const sections = createSections({
    records: [
      createRecord({ noticeEnd: '20261224' }),
      createRecord({ noticeEnd: '20261225', hasGraphicPhoto: true }),
      createRecord({ photos: [] }),
      createRecord({ photos: [] }),
    ],
  });
  const [, ended] = sections.get('공고 종료 후 절차');
  assert.match(ended, /보호 중인 동물이 1마리 있어요/);
  assert.match(ended, /빨간 핀에는 2일 이내에 공고가 종료되는 동물이 있어요/);
  const [photos] = sections.get('사진');
  assert.match(photos, /노출된 1마리의 사진은 가림 처리/);
  assert.match(photos, /2마리는 공공데이터에서 사진을 받지 못했어요/);
});

test('홈 화면에 추가하는 방법을 기기에 맞게 안내한다', () => {
  const guideFor = (device) =>
    createSections({ device }).get('홈 화면에 추가')?.join(' ');
  const iosGuide = guideFor({ isIos: true });
  assert.match(iosGuide, /공유 버튼을 누르고 ‘홈 화면에 추가’/);
  assert.match(iosGuide, /실종 조건과 우리 아이 후보만 이어지고/);
  const guide = guideFor({ isIos: false });
  assert.match(guide, /브라우저 메뉴에서 ‘홈 화면에 추가’/);
  assert.doesNotMatch(guide, /따로 저장/);
  assert.equal(guideFor({ isHomeScreenApp: true }), undefined);
});

test('앱 안의 브라우저에서는 홈 화면에 추가하는 대신 링크를 보관하게 한다', () => {
  const sections = createSections({ device: { isInAppBrowser: true } });
  assert.equal(sections.get('홈 화면에 추가'), undefined);
  assert.match(
    sections.get('다시 열기').join(' '),
    /‘나와의 채팅’에 보내 두면/,
  );
});

test('방문 통계는 실제로 집계하는 배포에서만 안내한다', () => {
  const privacyText = (options) =>
    createSections(options).get('개인정보').join(' ');
  assert.match(
    privacyText({ goatcounterCode: 'example' }),
    /GoatCounter에서 익명으로 집계/,
  );
  assert.doesNotMatch(privacyText(), /집계/);
  assert.match(privacyText(), /GitHub은 보안 목적으로 접속 IP를 기록/);
});

test('공개된 문의 페이지에 개인정보를 적지 않도록 안내한다', () => {
  const contactText = createSections().get('의견·삭제 요청').at(-1);
  assert.match(contactText, /이름이나 전화번호는 적지 마세요/);
});

test('문의 페이지와 지도 출처는 링크로 연결한다', () => {
  const sections = createSections();
  const linksIn = (title) =>
    sections
      .get(title)
      .filter((part) => typeof part !== 'string')
      .map(({ href }) => href);
  assert.deepEqual(linksIn('의견·삭제 요청'), [CONTACT_URL]);
  assert.deepEqual(linksIn('데이터 출처'), [
    'https://openmaptiles.org/',
    'https://www.openstreetmap.org/copyright',
  ]);
});

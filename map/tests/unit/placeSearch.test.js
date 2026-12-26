import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { PlaceEntry } from '../../site/static/js/domain/placeEntry.js';
import { PlaceIndex } from '../../site/static/js/domain/placeIndex.js';
import {
  hasDistantNamesake,
  searchPlaces,
} from '../../site/static/js/domain/placeSearch.js';

/** 검색 규칙은 실제 지명을 기준으로 정한 것이라 배포하는 자료를 그대로 사용한다 */
const placesFile = new URL(
  '../../site/static/base/places.json',
  import.meta.url,
);
const placeIndex = new PlaceIndex(JSON.parse(readFileSync(placesFile, 'utf8')));

const YEONNAM = '서울 마포구 연남동';
const HONGIK_STATION = '서울 마포구 홍대입구역';

const ROAD_ADDRESS_QUESTION =
  '도로명 주소는 지원하지 않아요. 동·역 이름으로 검색하거나 아래에서 선택하세요.';
const notFoundQuestion = (quote) =>
  `‘${quote}’ 검색 결과가 없어요. 유사한 지명에서 선택하세요.`;
const buildingQuestion = (quote) =>
  `‘${quote}’ 검색 결과가 없어요. 아래에 없으면 아파트·학교 이름 대신 동·역 이름으로 검색하세요(예: 정자동).`;

const search = (text) => {
  const { places, question, message } = searchPlaces(placeIndex, text);
  return { names: places.map(({ name }) => name), question, message };
};

/** 되묻지 않고 첫 번째로 제시하는 곳을 확인한다 */
const assertFound = (nameByText) =>
  Object.entries(nameByText).forEach(([text, name]) => {
    const { names, question } = search(text);
    assert.deepEqual([names[0], question], [name, ''], text);
  });

/** 되묻는 안내문과 첫 번째로 제시하는 곳을 확인한다 */
const assertAsked = (nameByText, questionOf) =>
  Object.entries(nameByText).forEach(([text, name]) => {
    const { names, question } = search(text);
    assert.deepEqual([names[0], question], [name, questionOf(text)], text);
  });

/** 앞에서부터 제시하는 순서를 확인한다 */
const assertListed = (namesByText) =>
  Object.entries(namesByText).forEach(([text, names]) =>
    assert.deepEqual(search(text).names.slice(0, names.length), names, text),
  );

test('이름의 일부만 적거나 띄어쓰기가 달라도 찾는다', () => {
  assertFound({
    연남동: YEONNAM,
    연남: YEONNAM,
    연남ㄷ: YEONNAM,
    '마포구 연남동': YEONNAM,
    마포구연남동: YEONNAM,
    홍대입구: HONGIK_STATION,
    '홍대 입구': HONGIK_STATION,
    '서울 홍대 입구': HONGIK_STATION,
    '홍 대 입구': HONGIK_STATION,
    수원영통: '경기 수원시 영통구 영통역',
    안동: '경북 안동시',
    광교동: '경기 수원시 영통구 광교1동',
  });
});

test('정확히 일치하는 이름, 시·군·구, 번화한 곳, 짧은 이름 순으로 제시한다', () => {
  assertListed({
    영통: [
      '경기 수원시 영통구 영통역',
      '경기 수원시 영통구',
      '경기 수원시 영통구 영통1동',
    ],
    영등포: [
      '서울 영등포구',
      '서울 영등포구 영등포역',
      '서울 영등포구 영등포동',
    ],
    상동: ['경기 부천시 원미구 상동역', '대구 수성구 상동'],
  });
});

test('지역 이름을 입력하면 소속 동을 나열하지 않는다', () => {
  assert.deepEqual(search('팔달구').names, ['경기 수원시 팔달구']);
});

test('시·도는 정식 이름, 줄인 이름, 붙여 쓴 이름을 모두 인식한다', () => {
  assertFound({
    '서울특별시 마포구 연남동': YEONNAM,
    서울시마포구연남동: YEONNAM,
    '전라남도 순천시': '전남광주 순천시',
    인천공항: '인천 영종구 인천공항1터미널역',
  });
});

test('광주는 옛 광주광역시와 경기 광주시를 구분한다', () => {
  assertFound({
    광주광역시: '전남광주 광주',
    '경기도 광주시': '경기 광주시',
    '광주광역시 서구': '전남광주 서구',
    '광주시 광산구': '전남광주 광산구',
    '광주 봉선동': '전남광주 남구 봉선동',
    '광주 태전동': '경기 광주시 태전동',
  });
  assert.deepEqual(search('광주시').names, ['경기 광주시', '전남광주 광주']);
  assertAsked({ '광주광역시 태전동': '대구 북구 태전동' }, notFoundQuestion);
});

test('번지와 출구, 지명 뒤의 알 수 없는 단어는 무시한다', () => {
  assertFound({
    '연남동 239-20': YEONNAM,
    '연남동239-20번지': YEONNAM,
    '강남역 3번 출구': '서울 강남구 강남역',
    '마포구 239-20': '서울 마포구',
    '마포구 근처': '서울 마포구',
    '연남동 스타벅스': YEONNAM,
  });
});

test('도로명 주소는 함께 적은 동으로 찾고, 동이 없으면 되묻는다', () => {
  assertFound({
    '테헤란로 152 (역삼동, 타워)': '서울 강남구 역삼동',
    '역삼동 테헤란로 152': '서울 강남구 역삼동',
    중앙로: '대구 중구 중앙로역',
  });
  assertAsked(
    {
      '강원 원주시 중앙로 80': '강원 원주시',
      '중앙로 80': '대구 중구 중앙로역',
    },
    () => ROAD_ADDRESS_QUESTION,
  );
});

test('시·도만 입력하면 시·군·구를 제시하고, 시·도를 선택할 수 없으면 되묻는다', () => {
  assertListed({ 서울: ['서울', '서울 종로구'] });
  assertFound({ 서울: '서울' });
  assertAsked(
    { 경기도: '경기 수원시' },
    () => '시·군·구 또는 동 이름까지 입력하세요.',
  );
});

test('일치하는 곳이 없으면 유사한 곳을 제시하며 되묻는다', () => {
  assertAsked(
    {
      '부산 광안리': '부산 수영구 광안1동',
      '수원 송림동': '인천 제물포구 송림동',
      '연남 스타벅스': YEONNAM,
      '마포구 스타벅스': '서울 마포구',
      '서울 스타벅스': '서울',
    },
    notFoundQuestion,
  );
});

test('섬 이름은 아파트나 학교 이름으로 보지 않는다', () => {
  assertAsked({ 덕적도: '인천 옹진군 덕적면' }, notFoundQuestion);
});

test('아파트나 학교 이름이면 동 또는 역 이름으로 검색하도록 안내한다', () => {
  assertAsked(
    {
      동신아파트: '경기 안성시 동신리',
      대유평중학교: '전북 무주군 대유리',
      석촌호수: '서울 송파구 석촌동',
    },
    buildingQuestion,
  );
});

test('유사한 곳은 같은 시·도의 동명 지역이나 소속 지역을 제시한다', () => {
  assert.deepEqual(search('인천 연수구 삼산면').names, ['인천 강화군 삼산면']);
  assertListed({
    석촌호수: ['서울 송파구 석촌동', '서울 송파구 석촌역'],
    '수원 송림동': ['인천 제물포구 송림동', '인천 제물포구 송림1동'],
    '서울 스타벅스': ['서울', '서울 종로구'],
    '전주 한옥마을': ['전북 전주시', '전북 전주시 완산구 중앙동'],
  });
});

test('16자가 넘는 검색어는 안내문에 마지막 단어만 인용한다', () => {
  const questionOf = (text) => search(text).question;
  assert.equal(
    questionOf('서울 마포구 스타벅스 초등학교'),
    notFoundQuestion('서울 마포구 스타벅스 초등학교'),
  );
  assert.equal(
    questionOf('서울 마포구 스타벅스 초등학교앞'),
    notFoundQuestion('초등학교앞'),
  );
});

test('개편된 행정구역은 새 이름으로 안내한다', () => {
  assertFound({
    '인천 동구 송림동': '인천 제물포구 송림동',
    '경북 군위': '대구 군위군',
  });
  assert.deepEqual(search('인천 서구'), {
    names: ['인천 서해구', '인천 검단구'],
    question: '인천 서구는 행정구역이 개편됐어요. 해당 지역을 선택하세요.',
    message: '',
  });
  assert.deepEqual(search('인천 중구').names, ['인천 제물포구', '인천 영종구']);
  assert.deepEqual(search('경북 군위군'), {
    names: ['대구 군위군'],
    question: '',
    message: '행정구역 개편: 경북 군위군 → 대구 군위군',
  });
});

test('개편된 행정구역의 동이나 도로명을 찾지 못하면 되묻는다', () => {
  assertAsked(
    {
      '인천 동구 없는동': '인천 제물포구',
      '인천 동구 중앙로 3': '인천 제물포구',
    },
    () => '인천 동구는 행정구역이 개편됐어요. 해당 지역을 선택하세요.',
  );
  // 한 글자만으로는 개편 전 이름인지 알 수 없다
  assertAsked({ '인천 서 스타벅스': '인천 서해구' }, notFoundQuestion);
});

test('지명으로 볼 수 없거나 이름 중간만 일치하는 입력은 결과가 없다', () => {
  ['', '  ', 'ㅇㄴㄷ', '없는말', '테헤란로 152', '에버랜드'].forEach((text) =>
    assert.deepEqual(search(text).names, [], text),
  );
});

test('동명 지역이 많아 8곳만 제시하면 빠진 곳을 찾는 검색어를 예로 든다', () => {
  const exampleFor = (text) => searchPlaces(placeIndex, text).narrowerExample;
  assert.equal(search('중앙동').names.length, 8);
  assert.equal(exampleFor('중앙동'), '오산시 중앙동');
  assert.deepEqual(search('오산시 중앙동').names, ['경기 오산시 중앙동']);
  assert.equal(exampleFor('신월동'), '양천구 신월동');
  // 모두 제시했거나, 이름의 일부만 같은 곳이 빠졌으면 예를 들지 않는다
  assert.equal(exampleFor('신사동'), '');
  assert.equal(search('강남').names.length, 8);
  assert.equal(exampleFor('강남'), '');
});

test('모두 같은 시·군·구에 있으면 시·군·구를 붙인 검색어를 예로 들지 않는다', () => {
  const exampleFor = (text) => searchPlaces(placeIndex, text).narrowerExample;
  assert.equal(exampleFor('대명동'), '남구 대명동');
  ['남구 대명동', '상계동', '주안동'].forEach((text) => {
    assert.equal(search(text).names.length, 8, text);
    assert.equal(exampleFor(text), '', text);
  });
});

test('관공서 이름은 관할 시·군·구로 보고, 이름이 같은 역이 있으면 역으로 본다', () => {
  assertFound({
    서초구청: '서울 서초구',
    '서울시 용산구청 앞': '서울 용산구',
    세종시청: '세종 세종시',
    안동시청: '경북 안동시',
    강남구청: '서울 강남구 강남구청역',
    부산시청: '부산 연제구 시청역',
  });
});

test('동명 지역이 멀리 떨어져 있을 때만 다시 확인한다', () => {
  const needsCheck = (text) =>
    hasDistantNamesake(searchPlaces(placeIndex, text));
  ['중구', '신사동', '고성군'].forEach((text) =>
    assert.equal(needsCheck(text), true, text),
  );
  // 서울 영등포구 신길동은 지명 자료에 신길1동, 신길3동 등으로만 있다
  ['신길동', '이도동'].forEach((text) =>
    assert.equal(needsCheck(text), true, text),
  );
  // '안동'은 경남 김해시에도 있지만 시·군·구인 경북 안동시를 우선한다
  ['연남동', '강남역', '합정', '안동', '서울', '부산 광안리'].forEach((text) =>
    assert.equal(needsCheck(text), false, text),
  );
});

test('소속 지역과 같은 시·군·구의 동명 지역은 다시 확인하지 않는다', () => {
  const createEntry = (name, typeCode, lng) =>
    new PlaceEntry([name, lng, 37, typeCode, 1, 10]);
  const needsCheck = (matchedName, ...places) =>
    hasDistantNamesake({ places, matchedName });

  const station = createEntry('경기 연천군 대광리역', 's', 127);
  const sameCounty = createEntry('경기 연천군 대광리', 'd', 128);
  const otherCounty = createEntry('강원 철원군 대광리', 'd', 128);
  assert.equal(needsCheck('대광리', station, sameCounty), false);
  assert.equal(needsCheck('대광리', station, otherCounty), true);

  const province = createEntry('세종', 'g', 127);
  const city = createEntry('세종 세종시', 'g', 128);
  assert.equal(needsCheck('세종', province, city), false);
});

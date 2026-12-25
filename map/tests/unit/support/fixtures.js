import { mock } from 'node:test';

import { NO_APPEARANCE } from '../../../site/static/js/domain/appearance.js';
import { NoticeCatalog } from '../../../site/static/js/domain/noticeCatalog.js';
import { PLACE_TYPE } from '../../../site/static/js/domain/place.js';
import { RegionIndex } from '../../../site/static/js/domain/regionIndex.js';
import { createInitialState } from '../../../site/static/js/state/searchState.js';

/** 테스트의 오늘: 한국 시간 2026-12-25 10:00 */
export const TODAY = '20261225';
const NOW = Date.parse('2026-12-25T10:00:00+09:00');

export const freezeToday = () =>
  mock.timers.enable({ apis: ['Date'], now: NOW });

/** 위도 1도는 약 111km 라서 0.009도를 1km 로 쓴다 */
const LATITUDE_PER_KM = 0.009;

export const YEONNAM = {
  name: '서울 마포구 연남동',
  lng: 126.92,
  lat: 37.56,
  type: PLACE_TYPE.TOWN,
  district: '서울 마포구',
  sizeKm: 0.8,
};

let sequence = 0;

/** 연남동에서 북쪽으로 northKm 떨어진 가상 공고 */
export const createRecord = ({ northKm = 1, ...overrides } = {}) => {
  sequence += 1;
  return {
    id: String(100000000000000 + sequence),
    noticeNo: `예시-${sequence}`,
    species: 'dog',
    breed: '믹스견',
    color: '갈색',
    colorGroups: ['brown'],
    sex: 'male',
    neutered: null,
    birthYear: 2022,
    weightKg: 8,
    foundDay: '20261222',
    noticeStart: '20261223',
    noticeEnd: '20270102',
    foundPlace: '예시로 1',
    district: '서울특별시 마포구',
    remark: '',
    shelter: 0,
    lng: YEONNAM.lng,
    lat: YEONNAM.lat + northKm * LATITUDE_PER_KM,
    errorKm: 0.3,
    placeLabel: '예시동',
    photos: [[720, 540]],
    ...overrides,
  };
};

/** 보호가 끝난 가상 공고. 보호 중인 공고에만 있는 필드는 뺀다 */
export const createClosedRecord = ({
  outcome = 'adopted',
  ...overrides
} = {}) => {
  const {
    neutered,
    birthYear,
    noticeEnd,
    foundPlace,
    remark,
    photos,
    ...commonFields
  } = createRecord(overrides);
  return { ...commonFields, outcome };
};

const LABELS = [
  ['서울', 126.99, 37.55, 0],
  ['연남동', 126.92, 37.56, 2, 0],
  ['노형동', 126.48, 33.48, 2, 1],
];
const DISTRICTS = ['서울 마포구', '제주 제주시'];

export const createCatalog = (records, { meta, more } = {}) =>
  new NoticeCatalog({
    core: {
      meta: {
        collectedAt: '2026-12-25 09:17',
        firstDay: '20261125',
        lastDay: TODAY,
        ...meta,
      },
      shelters: [{ name: '예시 보호소', tel: '000-0000-0000', address: '' }],
      notices: records,
    },
    regionIndex: new RegionIndex(LABELS, DISTRICTS),
    loadMoreRecords: async () => more ?? { closed: [], officialShelters: [] },
  });

export const createState = (overrides = {}) => ({
  ...createInitialState(),
  ...overrides,
  appearance: { ...NO_APPEARANCE, ...overrides.appearance },
});

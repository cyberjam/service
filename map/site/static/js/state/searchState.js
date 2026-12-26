import { DEFAULT_RADIUS_KM, RADIUS_STEPS_KM } from '../config.js';
import {
  createAppearance,
  isSelectable,
  NO_APPEARANCE,
} from '../domain/appearance.js';
import { SPECIES } from '../domain/notice.js';
import { PLACE_TYPE } from '../domain/place.js';
import { VERDICT } from '../domain/verdict.js';
import { isCandidateDetails } from './candidateDetails.js';
import { isVisitedPlace } from './visitedPlaces.js';

const MAX_NAME_LENGTH = 40;
const DAY_PATTERN = /^\d{8}$/;
const KOREA = { minLng: 124, maxLng: 132, minLat: 33, maxLat: 39 };

/**
 * 사용자가 입력한 실종 조건과 응답. 이 기기에만 저장한다.
 * - place 실종 위치(Place) / species 동물 종류(null 은 전체)
 * - lostDay 실종일 / isLostEarlier 정확한 날짜가 아니라 lostDay 이전으로만 지정했는지
 * - radiusKm 적용 중인 반경 / preferredRadiusKm 사용자가 선택한 반경
 * - isRadiusChosen 지금의 실종 위치에서 반경을 직접 선택했는지. 선택했으면 지명의 크기에 맞춰 넓히지 않는다
 * - expandedFromKm 결과가 없어 자동으로 넓혔을 때 원래 반경. 아니면 0
 * - verdicts 공고 id 별 응답 / candidateDetails 우리 아이 후보와 보류 공고의 id 별 CandidateDetails
 * - otherSearchCandidateIds 다른 동물을 찾으며 표시한 후보(링크를 열기 전이나 위치가 다른 탭에서). 주소에 담지 않는다
 * - linkCandidateIds 직접 표시하지 않고 링크로 받은 후보
 * - knownNoticeIds 신규가 아닌 공고 id(null 은 첫 방문) / visitedPlaces 전에 지정한 위치의 VisitedPlace
 * - lastViewed '공고 확인하기'에서 마지막으로 본 공고와 그때의 조건(NoticeFinder.searchKey). 없으면 null
 * - knownAddresses 이 기기에서 쓰거나 연 주소의 지문(knownAddresses.js)
 */
export const createInitialState = () => ({
  place: null,
  lostDay: '',
  isLostEarlier: false,
  species: null,
  radiusKm: DEFAULT_RADIUS_KM,
  preferredRadiusKm: DEFAULT_RADIUS_KM,
  isRadiusChosen: false,
  expandedFromKm: 0,
  appearance: NO_APPEARANCE,
  verdicts: {},
  candidateDetails: {},
  otherSearchCandidateIds: [],
  linkCandidateIds: [],
  knownNoticeIds: null,
  visitedPlaces: [],
  lastViewed: null,
  knownAddresses: [],
});

const isOneOf = (values, value) => Object.values(values).includes(value);

const isInKorea = ({ lng, lat }) =>
  lng > KOREA.minLng &&
  lng < KOREA.maxLng &&
  lat > KOREA.minLat &&
  lat < KOREA.maxLat;

const toText = (value) =>
  typeof value === 'string' ? value.slice(0, MAX_NAME_LENGTH) : '';

const toList = (value) => (Array.isArray(value) ? value : []);

const toRecord = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};

/** 쓸 수 있는 값만 남긴 객체 */
const filterValues = (record, isValid) =>
  Object.fromEntries(
    Object.entries(toRecord(record)).filter(([, value]) => isValid(value)),
  );

/** 저장된 값이나 공유 링크에서 온 실종 위치를 검증한다. 쓸 수 없으면 null */
const toPlace = (value) => {
  const { name, lng, lat, type, district, sizeKm } = toRecord(value);
  const isValid =
    toText(name) !== '' && isInKorea({ lng, lat }) && isOneOf(PLACE_TYPE, type);
  if (!isValid) return null;
  return {
    name: toText(name),
    lng,
    lat,
    type,
    district: toText(district),
    sizeKm: Number.isFinite(sizeKm) ? sizeKm : 0,
  };
};

const toRadius = (value) =>
  RADIUS_STEPS_KM.includes(value) ? value : DEFAULT_RADIUS_KM;

/** 선택지를 고치면 이전에 저장한 값이 선택지에 없을 수 있다. 그런 값은 지운다 */
const toAppearance = (value) => {
  const saved = toRecord(value);
  return createAppearance((criterion) => {
    const savedValue = toText(saved[criterion.name]);
    return isSelectable(criterion, savedValue) ? savedValue : '';
  });
};

/** 실종 조건을 초기화해도 남기는 기록. 공고별 응답과 위치별 신규 판단 기준 */
const toRecords = (saved) => ({
  verdicts: filterValues(saved.verdicts, (value) => isOneOf(VERDICT, value)),
  candidateDetails: filterValues(saved.candidateDetails, isCandidateDetails),
  otherSearchCandidateIds: toList(saved.otherSearchCandidateIds),
  linkCandidateIds: toList(saved.linkCandidateIds),
  visitedPlaces: toList(saved.visitedPlaces).filter(isVisitedPlace),
});

const toLostDay = (value) => (DAY_PATTERN.test(toText(value)) ? value : '');

/** 실종 조건만 검증한다. 공유 링크와 저장된 상태가 함께 쓴다 */
export const toSearchConditions = (raw) => {
  const conditions = toRecord(raw);
  const lostDay = toLostDay(conditions.lostDay);
  const radiusKm = toRadius(conditions.preferredRadiusKm);
  return {
    place: toPlace(conditions.place),
    lostDay,
    isLostEarlier: lostDay !== '' && conditions.isLostEarlier === true,
    species: isOneOf(SPECIES, conditions.species) ? conditions.species : null,
    radiusKm,
    preferredRadiusKm: radiusKm,
    isRadiusChosen: conditions.isRadiusChosen === true,
  };
};

/** 저장된 상태를 되살린다. 실종 위치가 없으면 응답과 위치별 기록만 유지한다 */
export const restoreState = (saved) => {
  const source = toRecord(saved);
  const records = toRecords(source);
  const conditions = toSearchConditions(source);
  if (!conditions.place) return { ...createInitialState(), ...records };
  return {
    ...createInitialState(),
    ...conditions,
    ...records,
    appearance: toAppearance(source.appearance),
    knownNoticeIds: Array.isArray(source.knownNoticeIds)
      ? source.knownNoticeIds
      : null,
    lastViewed: source.lastViewed ?? null,
    knownAddresses: toList(source.knownAddresses),
  };
};

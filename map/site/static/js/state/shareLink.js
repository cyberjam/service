import { isNarrowerThanPlace } from '../domain/searchRadius.js';
import { idsAnswered, VERDICT } from '../domain/verdict.js';
import { toSearchConditions } from './searchState.js';

/** 메신저에서 주소가 너무 길어지지 않게 최근에 표시한 후보부터 이만큼만 담는다 */
const MAX_CANDIDATES = 10;
/** 주소에 담아도 다른 글자로 바뀌지 않는 구분 문자 */
const ID_SEPARATOR = '.';

export const parametersOf = (hash) =>
  new URLSearchParams(hash.replace(/^#/, ''));

/** 실종 조건만 담은 주소. 실종 위치가 없으면 '' */
const toSearchHash = ({
  place,
  lostDay,
  isLostEarlier,
  species,
  preferredRadiusKm,
  isRadiusChosen,
}) => {
  if (!place) return '';
  const params = new URLSearchParams({
    place: place.name,
    lng: place.lng,
    lat: place.lat,
    type: place.type,
    district: place.district,
    size: place.sizeKm,
    radius: preferredRadiusKm,
  });
  // 직접 선택했는지에 따라 결과가 달라질 때만 담는다. 같은 조건인데 주소가 다르면
  // 북마크로 다시 열 때 새 조건으로 처리된다
  const isKeptNarrow =
    isRadiusChosen && isNarrowerThanPlace(preferredRadiusKm, place);
  if (isKeptNarrow) params.set('chosen', '1');
  if (lostDay) params.set('lost', lostDay);
  if (isLostEarlier) params.set('earlier', '1');
  if (species) params.set('species', species);
  return `#${params}`;
};

/** 지금 찾는 동물의 후보. 최근에 표시한 것부터 고른다 */
const selectSharedCandidates = ({ verdicts, otherSearchCandidateIds }) =>
  idsAnswered(verdicts, VERDICT.CANDIDATE)
    .filter((id) => !otherSearchCandidateIds.includes(id))
    .slice(-MAX_CANDIDATES);

/**
 * 실종 조건과 우리 아이 후보를 주소의 # 뒤에 담는다.
 * # 뒤의 내용은 서버로 전송되지 않으며, 북마크·홈 화면 추가·링크 공유로 같은 화면을 다시 열 수 있다.
 */
export const toShareHash = (state) => {
  const searchHash = toSearchHash(state);
  const candidateIds = selectSharedCandidates(state);
  if (!searchHash || candidateIds.length === 0) return searchHash;
  return `${searchHash}&candidates=${candidateIds.join(ID_SEPARATOR)}`;
};

/** 실종 조건이 같은지. 우리 아이 후보는 비교하지 않는다 */
export const hasSameSearch = (state, other) =>
  toSearchHash(state) === toSearchHash(other);

const readCandidateIds = (params) =>
  (params.get('candidates') ?? '')
    .split(ID_SEPARATOR)
    .filter(Boolean)
    .slice(0, MAX_CANDIDATES);

/** 주소에서 실종 조건과 우리 아이 후보의 공고 id 를 읽는다. 실종 위치가 없거나 잘못됐으면 null */
export const fromShareHash = (hash) => {
  const params = parametersOf(hash);
  const conditions = toSearchConditions({
    place: {
      name: params.get('place'),
      lng: Number(params.get('lng')),
      lat: Number(params.get('lat')),
      type: params.get('type'),
      district: params.get('district'),
      sizeKm: Number(params.get('size')),
    },
    lostDay: params.get('lost'),
    isLostEarlier: params.has('earlier'),
    species: params.get('species'),
    preferredRadiusKm: Number(params.get('radius')),
    isRadiusChosen: params.has('chosen'),
  });
  if (!conditions.place) return null;
  return { ...conditions, candidateIds: readCandidateIds(params) };
};

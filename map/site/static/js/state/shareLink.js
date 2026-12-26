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
  if (species) params.set('species', species);
  return `#${params}`;
};

/**
 * 실종 조건과 우리 아이 후보를 주소의 # 뒤에 담는다.
 * # 뒤의 내용은 서버로 전송되지 않으며, 북마크·홈 화면 추가·링크 공유로 같은 화면을 다시 열 수 있다.
 */
export const toShareHash = (state) => {
  const searchHash = toSearchHash(state);
  const candidateIds = idsAnswered(state.verdicts, VERDICT.CANDIDATE);
  if (!searchHash || candidateIds.length === 0) return searchHash;
  const sharedIds = candidateIds.slice(-MAX_CANDIDATES).join(ID_SEPARATOR);
  return `${searchHash}&candidates=${sharedIds}`;
};

/** 실종 조건이 같은지. 우리 아이 후보는 비교하지 않는다 */
export const hasSameSearch = (state, other) =>
  toSearchHash(state) === toSearchHash(other);

/** 주소에서 실종 조건을 읽는다. 실종 위치가 없거나 잘못됐으면 null */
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
    species: params.get('species'),
    preferredRadiusKm: Number(params.get('radius')),
    isRadiusChosen: params.has('chosen'),
  });
  return conditions.place ? conditions : null;
};

/** 주소에 담긴 우리 아이 후보의 공고 id */
export const candidateIdsIn = (hash) =>
  (parametersOf(hash).get('candidates') ?? '')
    .split(ID_SEPARATOR)
    .filter(Boolean)
    .slice(0, MAX_CANDIDATES);

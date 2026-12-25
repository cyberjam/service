import { isNarrowerThanPlace } from '../domain/searchRadius.js';
import { toSearchConditions } from './searchState.js';

/**
 * 실종 조건을 주소의 # 뒤에 담는다.
 * # 뒤의 내용은 서버로 전송되지 않으며, 북마크·홈 화면 추가·링크 공유로 같은 조건을 다시 열 수 있다.
 */
export const toShareHash = ({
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

/** 주소에서 실종 조건을 읽는다. 실종 위치가 없거나 잘못됐으면 null */
export const fromShareHash = (hash) => {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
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

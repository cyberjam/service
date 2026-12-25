/** 실종 위치와 검색 반경 표시 */
import { METERS_PER_KM } from '../domain/geo.js';
import { isDistrict } from '../domain/place.js';
import { element } from '../ui/dom.js';
import { L } from './leaflet.js';

/** 시·군·구로 검색하면 그 지역의 공고가 모두 나오므로, 지역보다 작은 원은 범위를 오해하게 한다 */
const MAX_HIDDEN_RING_KM = 5;

/** 공고 핀을 가리지 않게 항상 맨 아래에 둔다 */
const Z_INDEX_OFFSET = -5000;

const createRing = (place, radiusKm) => {
  const isHidden = isDistrict(place) && radiusKm <= MAX_HIDDEN_RING_KM;
  return L.circle(place, {
    radius: radiusKm * METERS_PER_KM,
    className: isHidden ? 'search-area faint' : 'search-area',
    interactive: false,
  });
};

const createDot = (place) =>
  L.marker(place, {
    icon: L.divIcon({
      className: '',
      iconSize: [0, 0],
      html: element('div', 'lost-marker'),
    }),
    interactive: false,
    keyboard: false,
    zIndexOffset: Z_INDEX_OFFSET,
  });

export class LostMarker {
  #layers;

  #place = null;

  #radiusKm = 0;

  constructor(mapView) {
    this.#layers = L.layerGroup().addTo(mapView.leaflet);
  }

  /** 상태가 바뀔 때마다 불리므로 위치와 반경이 그대로면 다시 그리지 않는다 */
  render(place, radiusKm) {
    if (place === this.#place && radiusKm === this.#radiusKm) return;
    this.#place = place;
    this.#radiusKm = radiusKm;
    this.#layers.clearLayers();
    if (!place) return;
    this.#layers.addLayer(createRing(place, radiusKm));
    this.#layers.addLayer(createDot(place));
  }
}

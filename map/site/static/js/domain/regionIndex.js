import { mercatorX, mercatorY } from './geo.js';
import { PLACE_TYPE, toDistrictName } from './place.js';

/** labels.json 한 줄: [이름, 경도, 위도, 종류, 시·군·구 순번]. 종류 2 가 읍·면·동 */
const TOWN_LABEL = 2;
const COORDINATE_DIGITS = 5;

const roundCoordinate = (value) => Number(value.toFixed(COORDINATE_DIGITS));

/** 좌표에서 가장 가까운 읍·면·동과 관할 시·군·구를 찾는다 */
export class RegionIndex {
  #towns;

  constructor(labels, districts) {
    this.#towns = labels
      .filter(([, , , kind]) => kind === TOWN_LABEL)
      .map(([name, lng, lat, , districtIndex]) => ({
        name,
        x: mercatorX(lng),
        y: mercatorY(lat),
        district: toDistrictName(districts[districtIndex]),
      }));
  }

  /** 가장 가까운 읍·면·동 { name, district }. 자료가 없으면 null */
  nearestTown({ lng, lat }) {
    const x = mercatorX(lng);
    const y = mercatorY(lat);
    const squaredDistance = (town) => (town.x - x) ** 2 + (town.y - y) ** 2;
    return this.#towns.reduce(
      (nearest, town) =>
        nearest && squaredDistance(nearest) <= squaredDistance(town)
          ? nearest
          : town,
      null,
    );
  }

  /** 지도에서 직접 지정한 지점을 실종 위치로 바꾼다 */
  placeAt({ lng, lat }) {
    const town = this.nearestTown({ lng, lat });
    return {
      name: `${town ? town.name : '지정 위치'} 근처`,
      lng: roundCoordinate(lng),
      lat: roundCoordinate(lat),
      type: PLACE_TYPE.POINT,
      district: town ? town.district : '',
      radiusKm: 0,
    };
  }
}

import { isDistrict, PLACE_TYPE } from './place.js';
import { NO_MATCH, PlaceEntry, SCORE } from './placeEntry.js';

const compareBusyness = (a, b) => b.busyness - a.busyness;

const isTownOrStation = ({ type }) =>
  type === PLACE_TYPE.TOWN || type === PLACE_TYPE.STATION;

/** 검색 대상 지명 전체 */
export class PlaceIndex {
  #entries;

  /** @param {Array[]} records  places.json 의 내용 */
  constructor(records) {
    this.#entries = records.map((record) => new PlaceEntry(record));
  }

  /**
   * 마지막 단어는 지명, 앞 단어는 모두 상위 지역으로 보고 검색한다.
   * 이름 중간의 글자만 일치하는 곳뿐이면 결과가 없는 것으로 처리한다.
   * @param {string[]} words  ['서울', '마포구', '연남동']
   */
  find(words) {
    const scoreOf = (entry) => entry.scoreAddress(words.at(-1));
    const matches = this.#rank(scoreOf, words.slice(0, -1));
    const isFound = matches.some((entry) => scoreOf(entry) < SCORE.PARTIAL);
    return isFound ? matches : [];
  }

  /** 상위 지역과 관계없이 이름이 같은 곳 */
  findNamesakes(name) {
    return this.#rank((entry) =>
      entry.isNamedSimilarly(name) ? entry.scoreName(name) : NO_MATCH,
    );
  }

  /** 입력한 상위 지역 안에서 이름이 prefix 로 시작하는 곳 */
  findByPrefix(prefix, regions) {
    return this.#rank(
      (entry) => (entry.startsWith(prefix) ? entry.typeWeight : NO_MATCH),
      regions,
    );
  }

  /** 전체 이름이 names 에 포함된 곳 */
  findByFullNames(names) {
    return this.#entries.filter(({ name }) => names.includes(name));
  }

  /** 시·도와 소속 시·군·구. 시·도 자체는 지명 자료에 있을 때만 포함한다 */
  listProvince(province) {
    const districts = this.#entries.filter(
      (entry) => isDistrict(entry) && entry.region === province,
    );
    return [
      ...this.findByFullNames([province]),
      ...districts.sort(compareBusyness),
    ];
  }

  /** 시·군·구와 소속 읍·면·동, 역 */
  listDistrict(district) {
    const members = this.#entries.filter(
      (entry) =>
        isTownOrStation(entry) && entry.name.startsWith(`${district.name} `),
    );
    return [district, ...members.sort(compareBusyness)];
  }

  /** 일치 점수가 낮은 순. 점수가 같으면 번화한 곳, 이름이 짧은 곳 순으로 정렬한다 */
  #rank(scoreOf, regions = []) {
    return this.#entries
      .filter(
        (entry) =>
          scoreOf(entry) < NO_MATCH &&
          regions.every((region) => entry.isWithin(region)),
      )
      .sort(
        (a, b) =>
          scoreOf(a) - scoreOf(b) ||
          compareBusyness(a, b) ||
          a.nameLength - b.nameLength,
      );
  }
}

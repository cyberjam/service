import { ClosedNotice } from './closedNotice.js';
import { shortenRegion } from './korean.js';
import { toDistrictName } from './place.js';
import { ProtectedNotice } from './protectedNotice.js';

const isJeju = (district) => district.startsWith('제주');

/** 관할 기관 이름을 '경기 고양시' 형태로 통일한다 */
const toDistrictKey = (district) => toDistrictName(shortenRegion(district));

/** 겹친 핀의 대표가 되는 순서: 사진이 보이는 공고, 먼저 올라온 공고 순 */
const compareForDisplay = (a, b) =>
  Number(a.isPhotoHidden) - Number(b.isPhotoHidden) ||
  a.noticeStart.localeCompare(b.noticeStart) ||
  a.displayOrder - b.displayOrder;

/** 한 빌드의 공고 전체. 화면이 떠 있는 동안 바뀌지 않는다 */
export class NoticeCatalog {
  #shelters;

  #noticesById;

  #loadMoreRecords;

  #more = null;

  /**
   * @param {object} options
   * @param {object} options.core  core.json 의 내용
   * @param {RegionIndex} options.regionIndex
   * @param {() => Promise<object>} options.loadMoreRecords  more.json 을 받는 함수
   */
  constructor({ core, regionIndex, loadMoreRecords }) {
    this.meta = core.meta;
    this.regionIndex = regionIndex;
    this.#shelters = core.shelters;
    this.#loadMoreRecords = loadMoreRecords;
    this.notices = core.notices
      .map((record) => new ProtectedNotice(record, this.#referencesOf(record)))
      .sort(compareForDisplay);
    this.#noticesById = new Map(
      this.notices.map((notice) => [notice.id, notice]),
    );
  }

  has(noticeId) {
    return this.#noticesById.has(noticeId);
  }

  /** 지금 보호 중인 공고. 없으면 undefined */
  find(noticeId) {
    return this.#noticesById.get(noticeId);
  }

  countOnDay(day) {
    return this.notices.filter(({ noticeStart }) => noticeStart === day).length;
  }

  /** 보호 종료 공고와 공식 보호소 목록. 처음 필요할 때 한 번만 받는다 */
  loadMore() {
    this.#more ??= this.#fetchMore().catch((error) => {
      this.#more = null;
      throw error;
    });
    return this.#more;
  }

  async #fetchMore() {
    const { closed, officialShelters } = await this.#loadMoreRecords();
    return {
      closedNotices: closed.map(
        (record) => new ClosedNotice(record, this.#referencesOf(record)),
      ),
      officialShelters: officialShelters.map(({ district, name, tel }) => ({
        districtKey: toDistrictKey(district),
        name,
        tel,
      })),
    };
  }

  /** 순번으로 적힌 보호소를 찾고, 표기가 여러 가지인 관할 이름을 통일한다 */
  #referencesOf(record) {
    return {
      shelter: this.#shelters[record.shelter],
      districtKey: this.#districtKeyOf(record),
    };
  }

  /** 제주 공고는 관할이 도 단위로만 적힌 것이 있어 발견 위치로 시를 정한다 */
  #districtKeyOf(record) {
    const town = isJeju(record.district)
      ? this.regionIndex.nearestTown(record)
      : null;
    return town ? town.district : toDistrictKey(record.district);
  }
}

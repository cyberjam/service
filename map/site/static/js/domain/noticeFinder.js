import { LARGEST_RADIUS_KM } from '../config.js';
import { matchesAppearance, similarity } from './appearance.js';
import { daysBetween } from './dates.js';
import { toFingerprint } from './fingerprint.js';
import { countsAsAfterLoss } from './foundDay.js';
import { distanceKm } from './geo.js';
import { GWANGJU_NAME, isGwangjuDistrict } from './gwangju.js';
import { isDistrict } from './place.js';
import { idsAnswered, VERDICT } from './verdict.js';

/** 상세 위치를 모르는 공고는 오차만큼 넉넉히 포함하되 이 거리까지만 */
const MAX_VAGUE_ALLOWANCE_KM = 12;

/** 공고의 관할이 실종 위치의 시·군·구에 속하는지. '세종' 같은 시·도 단위도 처리한다 */
const isSameDistrict = (noticeDistrict, placeDistrict) => {
  if (placeDistrict === GWANGJU_NAME) return isGwangjuDistrict(noticeDistrict);

  const [province, city] = placeDistrict.split(' ');
  if (!city) return noticeDistrict.split(' ')[0] === province;
  return noticeDistrict === placeDistrict || noticeDistrict === province;
};

const compareReviewItems = (a, b) =>
  Number(b.isNew) - Number(a.isNew) ||
  b.likeness - a.likeness ||
  a.reachKm - b.reachKm;

/** 실종 조건 하나에 대한 공고 조회. 상태가 바뀌면 새로 만든다 */
export class NoticeFinder {
  #catalog;

  #state;

  #knownIds;

  constructor(catalog, state) {
    this.#catalog = catalog;
    this.#state = state;
    this.#knownIds = state.knownNoticeIds && new Set(state.knownNoticeIds);
  }

  verdictOf(notice) {
    return this.#state.verdicts[notice.id];
  }

  /** 동물 종류와 실종일이 조건에 맞는 공고 */
  matchesSearch(notice) {
    const { species } = this.#state;
    const isSpecies = species === null || notice.species === species;
    return isSpecies && this.#isFoundAfterLoss(notice);
  }

  /**
   * 지도에 표시할 공고.
   * 외형 조건은 전체 보기에서만 필터로 쓴다. 보호소 표기에 오기가 있어,
   * 실종 위치를 지정한 뒤에는 제외하지 않고 정렬에만 반영한다.
   */
  isListed(notice) {
    if (this.#isRejected(notice) || !this.matchesSearch(notice)) return false;
    const { place, appearance } = this.#state;
    return place !== null || matchesAppearance(notice, appearance);
  }

  listed() {
    return this.#catalog.notices.filter((notice) => this.isListed(notice));
  }

  distanceKm(notice) {
    const { place } = this.#state;
    return place ? distanceKm(place, notice) : 0;
  }

  isOwnDistrict(notice) {
    return isSameDistrict(notice.districtKey, this.#state.place.district);
  }

  /** 검색 범위 안의 공고. 시·군·구로 검색하면 해당 시·군·구 공고를 모두 포함한다 */
  isInside(notice, radiusKm = this.#state.radiusKm) {
    const allowance = notice.hasVagueLocation
      ? Math.min(notice.errorKm, MAX_VAGUE_ALLOWANCE_KM)
      : 0;
    return (
      this.distanceKm(notice) <= radiusKm + allowance ||
      this.#isInSearchedDistrict(notice)
    );
  }

  /** 범위 안에서 제외하지 않은 공고 */
  nearby(radiusKm) {
    return this.listed().filter((notice) => this.isInside(notice, radiusKm));
  }

  /** 범위 안에서 아직 응답하지 않은 공고. 신규, 유사도, 거리 순 */
  unanswered(radiusKm) {
    return this.#sortForReview(
      this.nearby(radiusKm).filter((notice) => !this.verdictOf(notice)),
    );
  }

  /** 공고의 순서를 정하는 실종 조건의 지문. 조건을 구별할 수만 있으면 되므로 원문은 저장하지 않는다 */
  get searchKey() {
    const { place, lostDay, species, radiusKm, appearance } = this.#state;
    const position = [place?.lng, place?.lat];
    return toFingerprint(
      JSON.stringify([position, lostDay, species, radiusKm, appearance]),
    );
  }

  /**
   * unanswered() 에서 이어서 볼 순번. 마지막으로 본 공고부터, 그 공고에 응답했으면 그다음 공고부터 본다.
   * 실종 조건이 바뀌었거나 마지막까지 봤으면 0
   */
  resumeIndex() {
    const { lastViewed } = this.#state;
    if (lastViewed?.searchKey !== this.searchKey) return 0;
    const notice = this.#catalog.find(lastViewed.noticeId);
    if (!notice) return 0;
    const unanswered = this.unanswered();
    // 응답해서 빠진 공고는 원래 자리에 다시 넣어 본다. 그 자리에 다음 공고가 있다
    const notices = unanswered.includes(notice)
      ? unanswered
      : this.#sortForReview([notice, ...unanswered]);
    const index = notices.indexOf(notice);
    return index === notices.length - 1 ? 0 : index;
  }

  /** 응답과 관계없이 동물 종류, 실종일, 검색 범위가 모두 맞는 공고 */
  isRelevant(notice) {
    return this.matchesSearch(notice) && this.isInside(notice);
  }

  /** 범위 안에서 응답한 공고(제외, 보류, 우리 아이 후보) */
  answeredNearby() {
    return this.#catalog.notices.filter(
      (notice) => this.verdictOf(notice) && this.isRelevant(notice),
    );
  }

  /** 그 응답을 한 공고 수. 자료에서 사라진 공고도 센다 */
  countAnswered(verdict) {
    return idsAnswered(this.#state.verdicts, verdict).length;
  }

  /** 그 응답을 한 보호 중인 공고. 조건을 바꿔도 찾을 수 있게 검색 범위와 무관하게 전부 */
  answeredWith(verdict) {
    return this.#catalog.notices.filter(
      (notice) => this.verdictOf(notice) === verdict,
    );
  }

  /**
   * 그 응답을 한 뒤 자료에서 사라진 공고
   * @returns {({ id: string } & Partial<CandidateDetails>)[]}  id 만 저장하던 때의 기록에는 id 만 있다
   */
  vanished(verdict) {
    const { verdicts, candidateDetails } = this.#state;
    return idsAnswered(verdicts, verdict)
      .filter((id) => !this.#catalog.has(id))
      .map((id) => ({ id, ...candidateDetails[id] }));
  }

  /** '우리 아이 아니에요'로 제외한 공고. 잘못 누른 공고를 찾기 쉽게 최근에 제외한 것부터 */
  rejected() {
    return idsAnswered(this.#state.verdicts, VERDICT.REJECTED)
      .reverse()
      .map((id) => this.#catalog.find(id))
      .filter(Boolean);
  }

  similarityOf(notice) {
    return similarity(notice, this.#state.appearance);
  }

  /** 발견일이 실종일보다 이르게 적힌 공고 */
  isFoundBeforeLoss(notice) {
    const { lostDay } = this.#state;
    return lostDay !== '' && notice.foundDay < lostDay;
  }

  /** 지난 방문 이후 새로 올라온 공고. 가장 넓은 검색 반경 밖은 기억해 두지 않아 판단하지 않는다 */
  isNew(notice) {
    return (
      this.#knownIds !== null &&
      !this.#knownIds.has(notice.id) &&
      this.isInside(notice, LARGEST_RADIUS_KM)
    );
  }

  newOnes() {
    return this.unanswered().filter((notice) => this.isNew(notice));
  }

  /**
   * '공고 확인하기'로 unanswered() 를 열 때의 순번. 신규 공고나 보던 공고부터 본다.
   * @returns {{ newCount: number, startIndex: number, firstRecordedIndex: number }}
   *   firstRecordedIndex 는 '마지막으로 본 공고'로 기록하기 시작할 순번
   */
  reviewStart() {
    const newCount = this.newOnes().length;
    const resumeIndex = this.resumeIndex();
    if (newCount === 0) {
      return { newCount, startIndex: resumeIndex, firstRecordedIndex: 0 };
    }
    // 신규 공고부터 볼 때는 보던 공고까지 와야 기록한다. 신규만 보고 닫아도 보던 순번이 남는다
    const firstRecordedIndex = Math.max(newCount, resumeIndex);
    return { newCount, startIndex: 0, firstRecordedIndex };
  }

  #isRejected(notice) {
    return this.verdictOf(notice) === VERDICT.REJECTED;
  }

  #isFoundAfterLoss(notice) {
    const { place, lostDay } = this.#state;
    if (!place || !lostDay) return true;
    return countsAsAfterLoss(daysBetween(lostDay, notice.foundDay));
  }

  #isInSearchedDistrict(notice) {
    return isDistrict(this.#state.place) && this.isOwnDistrict(notice);
  }

  #sortForReview(notices) {
    return notices
      .map((notice) => this.#toReviewItem(notice))
      .sort(compareReviewItems)
      .map(({ notice }) => notice);
  }

  /** 정렬 기준은 공고마다 한 번만 계산한다 */
  #toReviewItem(notice) {
    return {
      notice,
      isNew: this.isNew(notice),
      likeness: this.#likeness(notice),
      reachKm: this.#reachKm(notice),
    };
  }

  /** 발견일이 실종일보다 이르게 적힌 공고는 조금 뒤로 미룬다 */
  #likeness(notice) {
    return this.similarityOf(notice) - Number(this.isFoundBeforeLoss(notice));
  }

  /** 상세 위치를 모르는 공고는 오차의 절반만큼은 떨어진 것으로 본다 */
  #reachKm(notice) {
    const vagueKm = notice.hasVagueLocation ? notice.errorKm / 2 : 0;
    return Math.max(this.distanceKm(notice), vagueKm);
  }
}

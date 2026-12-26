import { today } from '../domain/dates.js';
import { JsonStorage } from './jsonStorage.js';

/** 집계하는 사건. 실종 위치 같은 입력 내용은 보내지 않는다 */
export const EVENTS = {
  PLACE_SET: 'place-set',
  ACTIVE_USER: 'active-user',
  REVIEW_DONE: 'review-done',
  CANDIDATE: 'candidate',
  /** 공고 카드나 지도에서 빠진 공고에서 그 공고의 보호소에 전화 */
  CALL: 'call',
  /** 대응 방법 화면에서 관할 보호소에 전화 */
  CALL_SHELTER: 'call-shelter',
  SHARE: 'share',
  SHARED_LINK_OPENED: 'shared-link-opened',
  RETURN_VISIT: 'return-visit',
  FOUND: 'found',
};

/** 실종 위치와 날짜를 입력하고 공고를 이만큼 확인하면 실사용자로 센다 */
const ACTIVE_USER_VIEWS = 3;

const STORAGE_KEY = 'danyang-map-metrics-v1';
const SITE_CODE_PATTERN = /^[a-z0-9-]+$/;

/** 제작자의 방문을 집계에서 빼는 주소 옵션. '?me=1' 로 한 번 열면 그 기기는 계속 제외된다 */
const EXCLUDE_PARAMETER = 'me';

/** GoatCounter 로 방문과 기능 사용 횟수를 익명 집계한다. 같은 사건은 기기마다 하루 한 번만 센다 */
export class Metrics {
  #siteCode;

  #storage;

  #record;

  #search;

  #viewedNoticeIds = new Set();

  /** @param {{ siteCode: string, search: string, storage?: JsonStorage }} options */
  constructor({ siteCode, search, storage = new JsonStorage(STORAGE_KEY) }) {
    this.#siteCode = SITE_CODE_PATTERN.test(siteCode) ? siteCode : '';
    this.#storage = storage;
    this.#record = { day: '', sent: [], isExcluded: false, ...storage.read() };
    this.#search = search;
    this.#applyExclusion(new URLSearchParams(search).get(EXCLUDE_PARAMETER));
  }

  /** 안내문 QR 처럼 유입 경로를 구분하려면 주소에 '?utm_campaign=이름' 을 붙인다 */
  trackVisit() {
    const isReturnVisit = this.#record.day !== '' && this.#record.day < today();
    this.#send({ p: '/', r: document.referrer, q: this.#search });
    if (isReturnVisit) this.track(EVENTS.RETURN_VISIT);
    else this.#startDay();
  }

  track(eventName) {
    this.#startDay();
    if (this.#record.sent.includes(eventName)) return;
    this.#save({ sent: [...this.#record.sent, eventName] });
    this.#send({ p: eventName, e: 'true' });
  }

  /** @param {{ place: object|null, lostDay: string }} searchState */
  trackNoticeView(notice, { place, lostDay }) {
    this.#viewedNoticeIds.add(notice.id);
    const hasViewedEnough = this.#viewedNoticeIds.size >= ACTIVE_USER_VIEWS;
    if (place && lostDay && hasViewedEnough) this.track(EVENTS.ACTIVE_USER);
  }

  #startDay() {
    if (this.#record.day === today()) return;
    this.#save({ day: today(), sent: [] });
  }

  #applyExclusion(option) {
    if (option === '1') this.#save({ isExcluded: true });
    if (option === '0') this.#save({ isExcluded: false });
  }

  #save(changes) {
    this.#record = { ...this.#record, ...changes };
    this.#storage.write(this.#record);
  }

  /** GoatCounter 의 이미지 요청 방식. p 경로, r 유입 사이트, q 캠페인, e 사건 여부, rnd 캐시 방지 */
  #send(parameters) {
    if (!this.#siteCode || this.#record.isExcluded) return;
    const query = new URLSearchParams({ ...parameters, rnd: Date.now() });
    new Image().src = `https://${this.#siteCode}.goatcounter.com/count?${query}`;
  }
}

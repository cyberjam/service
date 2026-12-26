/**
 * 보호소 공고의 형식과 공통 부분.
 * 필드는 파이프라인(pipeline/notices.py)이 만든 JSON 을 그대로 따르고, 날짜는 모두 'YYYYMMDD' 문자열이다.
 */

/**
 * 모든 공고에 있는 필드
 * @typedef {object} NoticeRecord
 * @property {string} id  국가동물보호정보시스템의 공고 id. 숫자 15자리
 * @property {string} noticeNo  공고번호
 * @property {string} species  SPECIES 값
 * @property {string} breed  품종. 모르면 '기타'
 * @property {string} color  보호소가 적은 털색 원문. 적지 않았으면 ''
 * @property {string[]} colorGroups  털색의 계열('white', 'black', 'brown', 'gray', 'striped'). 모르면 []
 * @property {string} sex  'male', 'female', 'unknown'
 * @property {number|null} weightKg  체중(kg). 모르면 null
 * @property {string} foundDay  발견일
 * @property {string} noticeStart  공고 시작일
 * @property {string} district  관할 기관 원문. '경기도 고양시'
 * @property {number} shelter  core.json 의 shelters 에서 이 공고를 올린 보호소의 순번
 * @property {number} lng  발견 위치의 경도
 * @property {number} lat  발견 위치의 위도
 * @property {number} errorKm  발견 위치의 오차 반경(km)
 * @property {string} placeLabel  발견 위치의 이름. '연남동'
 */

/**
 * 보호 중인 공고(core.json). NoticeRecord 의 필드와 다음 필드가 있다.
 * is 와 has 로 시작하는 필드는 해당할 때만 true 로 들어 있고, 아니면 필드가 없다.
 * @typedef {object} ProtectedNoticeRecord
 * @property {boolean|null} neutered  중성화 여부. 모르면 null
 * @property {number|null} birthYear  출생 연도. 모르면 null
 * @property {string} noticeEnd  공고 종료일
 * @property {string} foundPlace  발견 장소. 동·호수는 지운다
 * @property {string} remark  특이사항. 적지 않았거나 공개할 수 없으면 ''
 * @property {number[][]} photos  사진별 [너비, 높이](px). 사진이 없으면 []
 * @property {true} [isNewborn]  생후 60일 미만으로 적힌 동물
 * @property {true} [isRemarkHidden]  개인정보가 있어 특이사항을 비웠다
 * @property {true} [hasGraphicPhoto]  부상·질병이 심하게 노출된 사진이 있다
 * @property {true} [isAdoptionPending]  입양 예정으로 적혔다
 * @property {true} [isHandedOver]  발견 장소에 보호소 등으로 인계한 장소가 적혔다
 */

/**
 * 보호가 끝난 공고(more.json). NoticeRecord 의 필드와 다음 필드가 있다.
 * @typedef {object} ClosedNoticeRecord
 * @property {string} outcome  처리 결과. 'returned'(반환), 'adopted'(입양), 'donated'(기증),
 *   'released'(방사), 'died'(보호 중 사망)
 */

export const SPECIES = { DOG: 'dog', CAT: 'cat', OTHER: 'other' };

export const SPECIES_LABEL = {
  dog: '강아지',
  cat: '고양이',
  other: '그 외 동물',
};

export const SEX_LABEL = {
  male: '수컷',
  female: '암컷',
  unknown: '성별 미상',
};

/** 위치 오차가 이 이하면 주소 수준까지 찾은 공고로 본다 */
const EXACT_LOCATION_KM = 0.6;
/** 위치 오차가 이보다 크면 읍·면이나 시·군 중심에 표시된 공고로 본다 */
const VAGUE_LOCATION_KM = 2.5;

const UNKNOWN_BREED = '기타';
const VAGUE_BREED = /믹스|기타|한국 고양이/;

/** 품종을 특정하지 않은 이름인지. 보호소는 품종을 모르면 대개 이렇게 적는다 */
export const isVagueBreed = (breed) => VAGUE_BREED.test(breed);

/** 보호소마다 다르게 적는 품종 이름을 하나로 묶는다 */
const BREED_FAMILIES = [
  { pattern: /푸들/, family: '푸들' },
  { pattern: /리트리버/, family: '리트리버' },
  { pattern: /^(한국 고양이|믹스묘|코숏|숏헤어)/, family: '한국 고양이·믹스' },
  { pattern: /^진도/, family: '진도견' },
  { pattern: /^웰시/, family: '웰시코기' },
];

/** 보호 중인 공고(ProtectedNotice)와 보호가 끝난 공고(ClosedNotice)의 공통 부분 */
export class Notice {
  /**
   * @param {NoticeRecord} record
   * @param {object} references  record 의 shelter 와 district 로 찾은 값
   * @param {{ name: string, tel: string, address: string }} references.shelter
   * @param {string} references.districtKey  관할 시·군·구. '경기 고양시'
   */
  constructor(record, { shelter, districtKey }) {
    Object.assign(this, record);
    this.shelter = shelter;
    this.districtKey = districtKey;
  }

  get breedLabel() {
    return this.breed === UNKNOWN_BREED
      ? `${SPECIES_LABEL[this.species]} (품종 미상)`
      : this.breed;
  }

  get breedFamily() {
    const match = BREED_FAMILIES.find(({ pattern }) =>
      pattern.test(this.breed),
    );
    return match ? match.family : this.breed;
  }

  /** '믹스견 · 갈색 · 수컷 · 4.5kg' */
  get summary() {
    const weight = this.weightKg === null ? '' : `${this.weightKg}kg`;
    return [this.breedLabel, this.color, SEX_LABEL[this.sex], weight]
      .filter(Boolean)
      .join(' · ');
  }

  /** 보호소가 품종을 특정하지 않은 공고 */
  get hasVagueBreed() {
    return isVagueBreed(this.breed);
  }

  /** 상세 위치를 찾아 발견 장소에 표시한 공고 */
  get hasExactLocation() {
    return this.errorKm <= EXACT_LOCATION_KM;
  }

  /** 상세 위치를 특정하지 못해 지역 중심에 표시한 공고 */
  get hasVagueLocation() {
    return this.errorKm > VAGUE_LOCATION_KM;
  }
}

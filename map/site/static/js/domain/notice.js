import { daysBetween, today } from './dates.js';
import { mercatorX, mercatorY } from './geo.js';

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

/** 위치 오차가 이보다 크면 읍·면이나 시·군 중심에 표시된 공고로 본다 */
const VAGUE_LOCATION_KM = 2.5;
const URGENT_DAYS = 2;

const UNKNOWN_BREED = '기타';
const VAGUE_BREED = /믹스|기타|한국 고양이/;

/** 보호소마다 다르게 적는 품종 이름을 하나로 묶는다 */
const BREED_FAMILIES = [
  { pattern: /푸들/, family: '푸들' },
  { pattern: /리트리버/, family: '리트리버' },
  { pattern: /^(한국 고양이|믹스묘|코숏|숏헤어)/, family: '한국 고양이·믹스' },
  { pattern: /^진도/, family: '진도견' },
  { pattern: /^웰시/, family: '웰시코기' },
];

/** 공고 id 로 만드는 고정된 난수. 매번 같은 순서로 섞기 위해 쓴다 */
const stableRandom = (id) => (Number(id.slice(-7)) * 7919) % 100003;

/**
 * 보호소 공고 한 건.
 * 필드는 파이프라인이 만든 레코드(map/README.md 의 데이터 형식)를 그대로 따른다.
 */
export class Notice {
  constructor(record, { shelter, districtKey }) {
    Object.assign(this, record);
    this.shelter = shelter;
    this.districtKey = districtKey;
    this.mapX = mercatorX(record.lng);
    this.mapY = mercatorY(record.lat);
    this.displayOrder = stableRandom(record.id);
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
    return VAGUE_BREED.test(this.breed);
  }

  /** 상세 위치를 특정하지 못해 지역 중심에 표시한 공고 */
  get hasVagueLocation() {
    return this.errorKm > VAGUE_LOCATION_KM;
  }

  get hasPhoto() {
    return this.photos.length > 0;
  }

  get isPhotoHidden() {
    return Boolean(this.hasGraphicPhoto) || !this.hasPhoto;
  }

  get faceUrl() {
    return `face/${this.id}.webp`;
  }

  get photoList() {
    return this.photos.map(([width, height], index) => ({
      url: `photo/${this.id}-${index + 1}.webp`,
      width,
      height,
    }));
  }

  /** 공고 종료일까지 남은 일수. 지났으면 음수 */
  daysLeft() {
    return daysBetween(today(), this.noticeEnd);
  }

  deadline() {
    const daysLeft = this.daysLeft();
    if (daysLeft < 0) return { level: 'ended', label: '공고 종료' };
    if (daysLeft === 0) return { level: 'urgent', label: '오늘 종료' };
    if (daysLeft <= URGENT_DAYS) {
      return { level: 'urgent', label: `${daysLeft}일 남음` };
    }
    return { level: 'normal', label: '' };
  }
}

/**
 * 우리 아이 후보와 보류 공고의 정보. 공고가 목록에서 사라져도 보호소에 문의할 수 있게 응답과 함께 저장한다.
 * 후보만 저장하던 때의 기록을 계속 쓰려고 candidateDetails 라는 이름을 유지한다.
 */
import { isMarked } from '../domain/verdict.js';

/**
 * @typedef {object} CandidateDetails
 * @property {string} noticeNo
 * @property {string} breedLabel
 * @property {string} foundDay
 * @property {{ name: string, tel: string }} shelter
 */

/** 저장된 값을 CandidateDetails 로 쓸 수 있는지. 빠진 항목이 있으면 화면에 적을 수 없다 */
export const isCandidateDetails = (value) => {
  const { noticeNo, breedLabel, foundDay, shelter } = value ?? {};
  return [noticeNo, breedLabel, foundDay, shelter?.name, shelter?.tel].every(
    (text) => typeof text === 'string',
  );
};

/** @returns {CandidateDetails} */
export const toCandidateDetails = (notice) => {
  const { noticeNo, breedLabel, foundDay, shelter } = notice;
  const { name, tel } = shelter;
  return { noticeNo, breedLabel, foundDay, shelter: { name, tel } };
};

/** 보호 중인 공고의 정보를 지금 자료로 다시 저장한다. id 만 저장하던 때의 기록도 이때 채워진다 */
export const refreshCandidateDetails = (
  catalog,
  { verdicts, candidateDetails },
) => {
  const notices = Object.keys(verdicts)
    .filter((id) => isMarked(verdicts[id]))
    .map((id) => catalog.find(id))
    .filter(Boolean);
  const refreshed = notices.map((notice) => [
    notice.id,
    toCandidateDetails(notice),
  ]);
  return { ...candidateDetails, ...Object.fromEntries(refreshed) };
};

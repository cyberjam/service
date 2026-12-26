/** 공고 카드의 내용: 제목, 사진, 공고 정보, 응답 버튼 */
import { OFFICIAL_LINKS } from '../../config.js';
import { formatMonthDay } from '../../domain/dates.js';
import { shortenRegion } from '../../domain/korean.js';
import { VERDICT } from '../../domain/verdict.js';
import { button, element, externalLink } from '../dom.js';
import { createCallBox, createCallLink, createPhoneNumber } from './callBox.js';
import {
  describeAnimal,
  describeFoundDay,
  describeLocation,
  describePeriod,
  describeRemark,
  foundDayNote,
  periodNote,
  pinAccuracyNote,
} from './noticeText.js';

/** 카드가 바뀐 뒤 이 시간 안에 들어온 탭은 이전 카드에 대한 더블 탭으로 본다 */
const DOUBLE_TAP_MS = 450;

const SHELTERED_NOTE = '현재는 아래 보호소에서 보호 중이에요.';
const COMPARE_ADVICE =
  '성별·품종은 오기일 수 있어요. 얼굴과 무늬를 우선 확인하세요.';
const ADOPTION_WARNING =
  '입양 예정으로 표기된 공고예요. 본인 반려동물이면 즉시 전화하세요.';

const isCandidate = ({ finder }, notice) =>
  finder.verdictOf(notice) === VERDICT.CANDIDATE;

// ── 제목 ───────────────────────────────────────────────────

/** '거리순 2 / 14'. 핀 하나만 열었으면 '' */
const describePosition = ({ title, index, total }) =>
  [title, total > 1 && `${index + 1} / ${total}`].filter(Boolean).join(' ');

const createTitle = (app, session) => {
  const { current: notice } = session;
  const context = describePosition(session) || shortenRegion(notice.district);
  const foundDay = describeFoundDay(notice, app.state);
  return [
    element(
      'small',
      '',
      app.finder.isNew(notice) && element('span', 'new-badge', '신규'),
      context,
    ),
    `${foundDay} · ${describeLocation(notice, app)}`,
  ];
};

// ── 본문 ───────────────────────────────────────────────────

const createProfile = (notice, { place }) =>
  element(
    'div',
    'profile',
    element('h3', '', notice.breedLabel),
    element('p', '', describeAnimal(notice)),
    place && element('p', 'note', COMPARE_ADVICE),
    notice.isAdoptionPending &&
      element('p', 'adoption-warning', ADOPTION_WARNING),
  );

/** 카드에 표시할 공고 정보. 빈 안내(notes)는 표시하지 않는다 */
const listFacts = (app, notice) => [
  {
    label: '발견 장소',
    value: notice.foundPlace,
    notes: [pinAccuracyNote(notice), SHELTERED_NOTE],
  },
  {
    label: '보호소',
    value: notice.shelter.name,
    link: createPhoneNumber(app, notice, 'phone-number'),
    notes: [notice.shelter.address],
  },
  { label: '특이사항', value: describeRemark(notice) },
  {
    label: '발견일',
    value: formatMonthDay(notice.foundDay),
    notes: [foundDayNote(notice, app.state)],
  },
  {
    label: '공고 기간',
    value: describePeriod(notice),
    notes: [periodNote(notice, app.catalog.meta.lastDay)],
  },
  { label: '공고번호', value: notice.noticeNo },
];

const createFact = ({ label, value, link, notes = [] }) =>
  element(
    'div',
    '',
    element('dt', '', label),
    element(
      'dd',
      '',
      value,
      link,
      ...notes.filter(Boolean).map((note) => element('small', '', note)),
    ),
  );

const createBody = (app, notice, photo) =>
  element(
    'div',
    'sheet-body',
    isCandidate(app, notice) && createCallBox(app, notice),
    photo,
    createProfile(notice, app.state),
    element('dl', 'facts', ...listFacts(app, notice).map(createFact)),
    externalLink(
      'secondary-button',
      '현재 상태 확인 (공식 사이트)',
      OFFICIAL_LINKS.notice(notice.id),
    ),
  );

// ── 응답 버튼 ──────────────────────────────────────────────

/**
 * 카드가 표시된 직후의 탭을 무시한다. 더블 탭으로 다음 공고까지 응답하는 것을 막는다.
 * 느린 기기에서는 렌더링 전의 탭이 나중에 전달되므로, 렌더링이 끝난 시점부터 시간을 잰다.
 */
const ignoreDoubleTap = (footer) => {
  let shownAt = Infinity;
  requestAnimationFrame(() =>
    setTimeout(() => {
      shownAt = performance.now();
    }),
  );
  const stopEarlyTap = (event) => {
    if (event.timeStamp - shownAt >= DOUBLE_TAP_MS) return;
    event.preventDefault();
    event.stopPropagation();
  };
  footer.addEventListener('click', stopEarlyTap, { capture: true });
};

/** 우리 아이 후보로 표시한 공고에서는 '보류'와 '우리 아이 같아요'가 '다음 공고'와 '전화 걸기'로 바뀐다 */
const createFooter = (app, session, { onAnswer, onNext }) => {
  const { current: notice, total } = session;
  const isCalling = isCandidate(app, notice);
  const footer = element(
    'div',
    'sheet-footer',
    button('answer-no', '우리 아이 아니에요', () => onAnswer(VERDICT.REJECTED)),
    isCalling && total > 1
      ? button('answer-hold', '다음 공고', onNext)
      : button('answer-hold', '보류', () => onAnswer(VERDICT.HELD)),
    isCalling
      ? createCallLink(app, notice, { className: 'answer-yes' })
      : button('answer-yes', '우리 아이 같아요', () =>
          onAnswer(VERDICT.CANDIDATE),
        ),
  );
  ignoreDoubleTap(footer);
  return footer;
};

/**
 * 확인 중인 공고의 카드 내용. 머리글과 배치는 Sheet 가 맡는다.
 * @param {App} app
 * @param {ReviewSession} session
 * @param {object} options
 * @param {HTMLElement} options.photo
 * @param {(verdict: string) => void} options.onAnswer
 * @param {() => void} options.onNext  응답을 바꾸지 않고 다음 공고로
 * @returns {{ title: Array<Node|string>, body: HTMLElement, footer: HTMLElement }}
 */
export const createNoticeCard = (
  app,
  session,
  { photo, onAnswer, onNext },
) => ({
  title: createTitle(app, session),
  body: createBody(app, session.current, photo),
  footer: createFooter(app, session, { onAnswer, onNext }),
});

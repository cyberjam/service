/** 공고 카드의 내용: 제목, 사진, 공고 정보, 응답 버튼 */
import { OFFICIAL_LINKS } from '../../config.js';
import { formatMonthDay } from '../../domain/dates.js';
import { shortenRegion } from '../../domain/korean.js';
import { DEADLINE_LEVEL } from '../../domain/protectedNotice.js';
import { VERDICT } from '../../domain/verdict.js';
import { button, element, externalLink } from '../dom.js';
import { createCallBox, createCallLink, createPhoneNumber } from './callBox.js';
import {
  afterPeriodNote,
  describeAnimal,
  describeDaysLeft,
  describeDistance,
  describeFoundDay,
  describePeriod,
  describeRemark,
  foundDayNote,
  pinAccuracyNote,
  reasonToCall,
} from './noticeText.js';

const SHELTERED_NOTE = '현재는 아래 보호소에서 보호 중이에요.';
const COMPARE_ADVICE =
  '성별·품종은 잘못 적혔을 수 있어요. 얼굴과 무늬부터 비교하세요.';

const isCandidate = ({ finder }, notice) =>
  finder.verdictOf(notice) === VERDICT.CANDIDATE;

const isRejected = ({ finder }, notice) =>
  finder.verdictOf(notice) === VERDICT.REJECTED;

// ── 제목 ───────────────────────────────────────────────────

/** 끝의 공백은 스크린 리더가 뒤에 오는 순번과 붙여 읽지 않게 한다 */
const NEW_LABEL = '신규 ';

/** '거리순 4 / 50'. 신규 공고는 '신규' 표시 뒤에 신규끼리 센 '1 / 3'을 적는다. 핀 하나만 열었으면 '' */
const describePosition = ({ title, index, total, newCount, isShowingNew }) =>
  isShowingNew
    ? `${index + 1} / ${newCount}`
    : [title, total > 1 && `${index + 1} / ${total}`].filter(Boolean).join(' ');

/** 카드가 바뀌면 화면 낭독기가 제목부터 읽으므로, 어떤 동물인지 알 수 있게 외형도 넣는다 */
const createTitle = (app, session) => {
  const { current: notice, isShowingNew } = session;
  const isNew = isShowingNew || app.finder.isNew(notice);
  const position = describePosition(session) || shortenRegion(notice.district);
  const context = [position, describeDistance(notice, app)].filter(Boolean);
  const foundDay = describeFoundDay(notice, app.state);
  return [
    element(
      'small',
      '',
      isNew && element('span', 'new-badge', NEW_LABEL),
      context.join(' · '),
    ),
    element('span', 'visually-hidden', `${notice.summary} · `),
    `${foundDay} · ${notice.placeLabel}`,
  ];
};

// ── 본문 ───────────────────────────────────────────────────

/** 종료된 공고는 전체의 절반이 넘어, 빨간색은 종료가 임박한 공고에만 쓴다 */
const isEndingSoon = (notice) =>
  notice.deadline().level === DEADLINE_LEVEL.URGENT;

const createDeadlineLabel = (notice) => {
  const className = isEndingSoon(notice) ? 'deadline urgent' : 'deadline';
  return element('span', className, describeDaysLeft(notice));
};

const createCallNote = (notice, reason) => {
  const isUrgent = isEndingSoon(notice) || notice.isAdoptionPending;
  return element('p', isUrgent ? 'call-note urgent' : 'call-note', reason);
};

const createRemark = (remark) =>
  element('p', 'remark', element('b', '', '특이사항'), ` ${remark}`);

/** 바로 구분되는 내용부터 보여 준다. 비교하는 방법은 목록의 첫 카드에서만 안내한다 */
const createProfile = ({ state, catalog }, { current: notice, index }) => {
  const callReason = reasonToCall(notice, catalog.meta.lastDay);
  const remark = describeRemark(notice);
  const isComparing = state.place && index === 0;
  return element(
    'div',
    'profile',
    element(
      'div',
      'profile-title',
      element('h3', '', notice.breedLabel),
      createDeadlineLabel(notice),
    ),
    callReason && createCallNote(notice, callReason),
    element('p', '', describeAnimal(notice)),
    remark && createRemark(remark),
    isComparing && element('p', 'note', COMPARE_ADVICE),
  );
};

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
  {
    label: '발견일',
    value: formatMonthDay(notice.foundDay),
    notes: [foundDayNote(notice, app.state)],
  },
  {
    label: '공고 기간',
    value: describePeriod(notice),
    notes: [afterPeriodNote(notice)],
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

const createBody = (app, session, photo) => {
  const { current: notice } = session;
  return element(
    'div',
    'sheet-body',
    isCandidate(app, notice) && createCallBox(app, notice),
    photo,
    createProfile(app, session),
    element('dl', 'facts', ...listFacts(app, notice).map(createFact)),
    externalLink(
      'secondary-button',
      '현재 상태 확인 (공식 사이트)',
      OFFICIAL_LINKS.notice(notice.id),
    ),
  );
};

// ── 응답 버튼 ──────────────────────────────────────────────

/**
 * 우리 아이 후보로 표시한 공고에서는 '보류'와 '우리 아이 같아요'가 '다음 공고'와 '전화 걸기'로 바뀐다.
 * 같은 자리를 이어서 누르다가 후보 표시가 바뀌지 않게, 목록의 마지막에서는 '보류' 대신 '마치기'를 둔다.
 */
const createAnswerButtons = (app, session, { onAnswer, onNext }) => {
  const { current: notice, upcoming } = session;
  const isCalling = isCandidate(app, notice);
  const canGoOn = isCalling && session.total > 1;
  return [
    button('answer-no', '우리 아이 아니에요', () => onAnswer(VERDICT.REJECTED)),
    canGoOn
      ? button('answer-hold', upcoming ? '다음 공고' : '마치기', onNext)
      : button('answer-hold', '보류', () => onAnswer(VERDICT.HELD)),
    isCalling
      ? createCallLink(app, notice, { className: 'answer-yes' })
      : button('answer-yes', '우리 아이 같아요', () =>
          onAnswer(VERDICT.CANDIDATE),
        ),
  ];
};

/** 제외한 공고를 다시 볼 때. 한 마리만 남았으면 '모두 복원'이 필요 없다 */
const createRestoreButtons = (app, { onRestore }) => [
  app.finder.rejected().length > 1 &&
    button('answer-hold', '모두 복원', () => app.restoreRejected()),
  button('answer-yes', '제외 취소', onRestore),
];

const createFooter = (app, session, handlers) => {
  const buttons = isRejected(app, session.current)
    ? createRestoreButtons(app, handlers)
    : createAnswerButtons(app, session, handlers);
  return element('div', 'sheet-footer', ...buttons);
};

/**
 * 확인 중인 공고의 카드 내용. 머리글과 배치는 Sheet 가 맡는다.
 * @param {App} app
 * @param {ReviewSession} session
 * @param {object} options
 * @param {HTMLElement} options.photo
 * @param {(verdict: string) => void} options.onAnswer
 * @param {() => void} options.onNext  응답을 바꾸지 않고 다음 공고로
 * @param {() => void} options.onRestore  제외를 취소한다
 * @returns {{ title: Array<Node|string>, body: HTMLElement, footer: HTMLElement }}
 */
export const createNoticeCard = (app, session, { photo, ...handlers }) => ({
  title: createTitle(app, session),
  body: createBody(app, session, photo),
  footer: createFooter(app, session, handlers),
});

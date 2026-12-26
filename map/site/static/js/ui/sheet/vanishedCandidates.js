/** 우리 아이 후보로 표시한 뒤 지도에서 빠진 공고의 현재 상태와 보호소 연락처 */
import { OFFICIAL_LINKS } from '../../config.js';
import { EVENTS } from '../../state/metrics.js';
import { button, element, externalLink, setChildren } from '../dom.js';
import { createPhoneLine } from './guideContacts.js';
import {
  describeNotice,
  describeStatus,
  LOADING_TEXT,
} from './vanishedCandidateText.js';

/** id 만 저장하던 때의 기록은 품종을 모른다 */
const UNKNOWN_NOTICE = '이전에 표시한 공고';

const createContact = (app, { shelter }) => [
  element('small', '', shelter.name),
  createPhoneLine(app, shelter, EVENTS.CALL),
];

/** @param {object} notice  저장해 둔 공고 정보나 보호 종료 공고. 정보가 없으면 id 만 있다 */
const createRowContent = (app, notice, statusText) => [
  element('b', '', notice.breedLabel ?? UNKNOWN_NOTICE),
  notice.noticeNo && element('small', '', describeNotice(notice)),
  element('p', '', statusText),
  ...(notice.shelter ? createContact(app, notice) : []),
  element(
    'div',
    'candidate-links',
    externalLink('', '공식 사이트에서 보기', OFFICIAL_LINKS.notice(notice.id)),
    button('', '목록에서 지우기', () => app.removeCandidate(notice)),
  ),
];

/** 저장해 둔 연락처를 먼저 보여 주고, 보호 종료 공고를 받으면 현재 상태를 적는다 */
const createRow = (app, candidate, moreRecordsRequest) => {
  const row = element(
    'li',
    '',
    ...createRowContent(app, candidate, LOADING_TEXT),
  );
  const { meta } = app.catalog;
  moreRecordsRequest.then(({ closedNotices }) => {
    const closedNotice = closedNotices?.find(({ id }) => id === candidate.id);
    const isLoadFailed = closedNotices === undefined;
    const lookup = { closedNotice, isLoadFailed, meta };
    const statusText = describeStatus(candidate, lookup);
    const content = createRowContent(
      app,
      closedNotice ?? candidate,
      statusText,
    );
    setChildren(row, ...content);
  });
  return row;
};

/** 아직 보호 중인 후보가 더 급하므로 맨 위에 둔다 */
const createProtectedButton = (app, count) =>
  button('secondary-button', `보호 중인 후보 ${count}마리 보기`, () =>
    app.openCandidates(),
  );

/** @returns {{ title: string, body: HTMLElement }} */
export const createVanishedCandidates = (app) => {
  const { finder, catalog } = app;
  const moreRecordsRequest = catalog.loadMore().catch(() => ({}));
  const rows = finder
    .vanishedCandidates()
    .map((candidate) => createRow(app, candidate, moreRecordsRequest));
  const protectedCount = finder.candidates().length;
  const body = element(
    'div',
    'sheet-body guide',
    protectedCount > 0 && createProtectedButton(app, protectedCount),
    element('ul', 'detail-list', ...rows),
  );
  return { title: '지도에서 빠진 우리 아이 후보', body };
};

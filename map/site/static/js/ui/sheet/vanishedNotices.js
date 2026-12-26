/** 우리 아이 후보나 보류로 표시한 뒤 지도에서 빠진 공고의 현재 상태와 보호소 연락처 */
import { OFFICIAL_LINKS } from '../../config.js';
import { EVENTS } from '../../state/metrics.js';
import { button, element, externalLink, setChildren } from '../dom.js';
import { MARKED_TEXT } from '../markedText.js';
import { createPhoneLine } from './guideContacts.js';
import {
  describeNotice,
  describeStatus,
  LOADING_TEXT,
} from './vanishedNoticeText.js';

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
    'notice-links',
    externalLink('', '공식 사이트에서 보기', OFFICIAL_LINKS.notice(notice.id)),
    button('', '목록에서 지우기', () => app.removeMarked(notice)),
  ),
];

/** 저장해 둔 연락처를 먼저 보여 주고, 보호 종료 공고를 받으면 현재 상태를 적는다 */
const createRow = (app, savedNotice, moreRecordsRequest) => {
  const row = element(
    'li',
    '',
    ...createRowContent(app, savedNotice, LOADING_TEXT),
  );
  const { meta } = app.catalog;
  moreRecordsRequest.then(({ closedNotices }) => {
    const closedNotice = closedNotices?.find(({ id }) => id === savedNotice.id);
    const isLoadFailed = closedNotices === undefined;
    const statusText = describeStatus(savedNotice, {
      closedNotice,
      isLoadFailed,
      meta,
    });
    setChildren(
      row,
      ...createRowContent(app, closedNotice ?? savedNotice, statusText),
    );
  });
  return row;
};

/** 아직 보호 중인 공고가 더 급하므로 맨 위에 둔다 */
const createProtectedButton = (app, verdict) => {
  const count = app.finder.answeredWith(verdict).length;
  if (count === 0) return null;
  const { protectedLabel } = MARKED_TEXT[verdict];
  return button('secondary-button', `${protectedLabel} ${count}마리 보기`, () =>
    app.reviewMarked(verdict),
  );
};

/**
 * @param {string} verdict  VERDICT 값. 우리 아이 후보와 보류를 따로 보여 준다
 * @returns {{ title: string, body: HTMLElement }}
 */
export const createVanishedNotices = (app, verdict) => {
  const moreRecordsRequest = app.catalog.loadMore().catch(() => ({}));
  const rows = app.finder
    .vanished(verdict)
    .map((savedNotice) => createRow(app, savedNotice, moreRecordsRequest));
  const body = element(
    'div',
    'sheet-body guide',
    createProtectedButton(app, verdict),
    element('ul', 'detail-list', ...rows),
  );
  return { title: MARKED_TEXT[verdict].vanishedTitle, body };
};

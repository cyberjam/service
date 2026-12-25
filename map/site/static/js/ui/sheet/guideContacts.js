/** 체크리스트의 '관할 보호소에 전화' 항목 */
import { findShelterContacts } from '../../domain/shelterDirectory.js';
import { EVENTS } from '../../state/metrics.js';
import { button, element, setChildren, telLink } from '../dom.js';
import {
  CALL_SHELTER_TASK,
  describeContact,
  describeContactTask,
  describePublicOffice,
} from './guideContactText.js';

/** 추가 자료가 이보다 늦으면 먼저 받은 공고만으로 보호소를 안내한다 */
const SLOW_LOADING_MS = 1500;

/** 전화 앱을 여는 링크. 사용 횟수를 집계한다 */
const createCallLink = (app, { name, tel }) => {
  const link = telLink('', '전화', tel);
  link.setAttribute('aria-label', `${name}에 전화 걸기`);
  link.addEventListener('click', () => app.metrics.track(EVENTS.CALL_SHELTER));
  return link;
};

const createCopyButton = (app, { name, tel }) => {
  const copyButton = button('', '복사', () => app.copy(tel, '전화번호를'));
  copyButton.setAttribute('aria-label', `${name} 전화번호 복사`);
  return copyButton;
};

const createDial = (app, shelter) =>
  element(
    'div',
    'phone-line',
    element('strong', '', shelter.tel),
    createCallLink(app, shelter),
    createCopyButton(app, shelter),
  );

const createContactRow = (app, contact, situation) =>
  element(
    'li',
    '',
    element('b', '', contact.shelter.name),
    element('small', '', describeContact(contact, situation)),
    createDial(app, contact.shelter),
  );

const createContent = ({ title, text }, rows, situation) => [
  element('b', '', title),
  element('p', '', text),
  element('ul', 'detail-list', ...rows),
  element('p', 'note', describePublicOffice(situation)),
];

const createLoadingContent = (situation) => {
  const loadingRow = element('li', '', '연락처 조회 중…');
  return createContent(CALL_SHELTER_TASK, [loadingRow], situation);
};

const createLoadedContent = (app, contacts, situation) => {
  const task = describeContactTask(contacts, situation);
  const rows = contacts.map((contact) =>
    createContactRow(app, contact, situation),
  );
  return createContent(task, rows, situation);
};

/**
 * 조회하는 동안에는 요청할 내용만 먼저 보여 주고, 자료를 받으면 연락처를 채운다.
 * @param {App} app
 * @param {GuideSituation} situation
 * @param {Promise<object>} moreRecordsRequest  보호 종료 공고와 공식 보호소 목록. 받지 못하면 빈 객체
 */
export const createContactItem = (app, situation, moreRecordsRequest) => {
  // app.finder 는 실종 조건이 바뀌면 교체되므로 화면을 연 시점의 것을 계속 쓴다
  const search = { finder: app.finder, district: situation.district };
  const item = element('li', '', ...createLoadingContent(situation));

  const showContacts = (moreRecords) => {
    const records = { notices: app.catalog.notices, ...moreRecords };
    const contacts = findShelterContacts(records, search);
    setChildren(item, ...createLoadedContent(app, contacts, situation));
  };
  const slowTimer = setTimeout(() => showContacts({}), SLOW_LOADING_MS);
  moreRecordsRequest.then((moreRecords) => {
    clearTimeout(slowTimer);
    showContacts(moreRecords);
  });
  return item;
};

/** 보호소에 전화하는 데 필요한 정보와 버튼 */
import { EVENTS } from '../../state/metrics.js';
import { button, element, telLink } from '../dom.js';
import { composeShareMessage } from './noticeText.js';

const SAVED_NOTE = '이 공고는 지도 화면의 ‘우리 아이 후보’에 저장했어요.';
const UNSAVED_NOTE =
  '이 브라우저에서는 저장되지 않아요. 공고번호를 복사해 두세요.';

const describeCall = ({ isSaved }) =>
  [
    '방문할 때 신분증과 반려동물 사진을 가져가세요.',
    '부재중이면 다음 날 오전에 다시 전화하세요.',
    isSaved ? SAVED_NOTE : UNSAVED_NOTE,
  ].join(' ');

const FOUND_MESSAGE = '다행이에요. 분실신고 취소와 실종 글 정리도 잊지 마세요.';

/** 전화 앱을 여는 링크. 사용 횟수를 집계한다 */
export const createCallLink = (
  app,
  { shelter },
  { className = '', label = '전화 걸기' } = {},
) => {
  const link = telLink(className, label, shelter.tel);
  link.addEventListener('click', () => app.metrics.track(EVENTS.CALL));
  return link;
};

/** 전화번호를 그대로 적은 링크. 화면 낭독기에서는 번호만으로 용도를 알 수 없어 이름을 붙인다 */
export const createPhoneNumber = (app, notice, className = '') => {
  const { name, tel } = notice.shelter;
  const link = createCallLink(app, notice, { className, label: tel });
  link.setAttribute('aria-label', `${name} ${tel} 전화 걸기`);
  return link;
};

const createActions = (app, notice) => {
  const { noticeNo, shelter } = notice;
  return element(
    'div',
    'copy-actions',
    createCallLink(app, notice),
    button('', '전화번호 복사', () => app.copy(shelter.tel, '전화번호를')),
    button('', '공고번호 복사', () => app.copy(noticeNo, '공고번호를')),
    button('', '공유용 메시지 복사', () =>
      app.copy(composeShareMessage(notice), '메시지를'),
    ),
  );
};

/** 누르면 안내 문구로 바뀐다. 버튼이 사라지므로 포커스를 문구로 옮긴다 */
const createFoundButton = (app) => {
  const foundButton = button('found-button', '우리 아이를 찾았어요', () => {
    app.metrics.track(EVENTS.FOUND);
    const message = element('p', '', FOUND_MESSAGE);
    message.tabIndex = -1;
    foundButton.replaceWith(message);
    message.focus({ preventScroll: true });
  });
  return foundButton;
};

/** '우리 아이 같아요'를 선택한 공고의 카드 맨 위에 보여 주는 안내 */
export const createCallBox = (app, notice) => {
  const { noticeNo, shelter } = notice;
  const callBox = element(
    'div',
    'call-box',
    element('p', '', `${shelter.name}에 전화해 공고번호를 알려 주세요.`),
    element('strong', '', shelter.tel),
    element('p', '', `공고번호 ${noticeNo}`),
    createActions(app, notice),
    element('small', '', describeCall(app)),
    createFoundButton(app),
  );
  callBox.tabIndex = -1;
  return callBox;
};

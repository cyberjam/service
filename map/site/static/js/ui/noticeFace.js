/** 공고 사진을 보여 주는 원형 요소. 핀, 썸네일, 우리 아이 후보 버튼이 함께 쓴다 */
import { element, setChildren } from './dom.js';
import { icon } from './icons.js';

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 3000;

/** 받은 사진은 계속 보관한다. 핀을 다시 만들 때마다 발바닥 아이콘이 잠깐 보이는 것을 막는다 */
const photoRequests = new Map();

const requestPhoto = (url) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`사진을 받지 못했습니다: ${url}`));
    image.src = url;
  });

/** 같은 사진은 한 번만 요청한다. 실패한 요청은 지워 다음 호출에서 다시 받는다 */
const loadPhoto = (url) => {
  if (!photoRequests.has(url)) {
    const request = requestPhoto(url).catch((error) => {
      photoRequests.delete(url);
      throw error;
    });
    photoRequests.set(url, request);
  }
  return photoRequests.get(url);
};

const showPhoto = (face, url) => {
  setChildren(face);
  face.style.setProperty('background-image', `url("${url}")`);
};

/** 연결이 불안정하면 간격을 늘려 가며 다시 받는다. 그동안 발바닥 아이콘이 남는다 */
const showPhotoWhenLoaded = async (face, url, retryCount = 0) => {
  try {
    await loadPhoto(url);
    showPhoto(face, url);
  } catch {
    if (retryCount === MAX_RETRIES) return;
    setTimeout(
      () => showPhotoWhenLoaded(face, url, retryCount + 1),
      RETRY_DELAY_MS * (retryCount + 1),
    );
  }
};

/** 사진 대신 발바닥 아이콘을 보여 준다 */
export const createBlankFace = () => element('div', 'face', icon('paw'));

/** 가림 처리했거나 사진이 없는 공고는 발바닥 아이콘만 보여 준다 */
export const createNoticeFace = (notice) => {
  const face = createBlankFace();
  if (!notice.isPhotoHidden) showPhotoWhenLoaded(face, notice.faceUrl);
  return face;
};

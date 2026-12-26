/** 서버의 JSON 자료를 받는다. 연결이 불안정한 상황을 고려해 몇 번 다시 시도한다 */
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 900;

/** 지도 바탕 자료는 코드와 함께 배포되므로 이 모듈의 위치를 기준으로 찾는다 */
const BASE_DATA_URL = new URL('../../base/', import.meta.url);

const wait = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** 조금씩 받을 때마다 기록을 남긴다. 큰 자료를 느리게 받는 것과 연결이 끊긴 것을 main.js 가 구분한다 */
const recordChunks = async ({ body }) => {
  const recorder = new WritableStream({
    write() {
      performance.mark('chunk-received');
    },
  });
  await body.pipeTo(recorder);
};

const requestJson = async (url, options) => {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  // 받다가 생긴 오류는 json() 에서도 나므로 거기서 처리한다
  recordChunks(response.clone()).catch(() => {});
  return response.json();
};

const fetchJson = async (url, options, attempt = 1) => {
  try {
    return await requestJson(url, options);
  } catch (error) {
    if (attempt >= ATTEMPTS) throw error;
    await wait(RETRY_DELAY_MS * attempt);
    return fetchJson(url, options, attempt + 1);
  }
};

const siteUrl = (path) => new URL(path, document.baseURI);

/** 현재 배포된 빌드 정보. 항상 서버에서 새로 받는다 */
export const loadBuildInfo = () =>
  fetchJson(siteUrl('build.json'), { cache: 'no-store' });

export const loadCoreRecords = ({ dataPath }) =>
  fetchJson(siteUrl(`${dataPath}/core.json`));

export const loadMoreRecords = ({ dataPath }) =>
  fetchJson(siteUrl(`${dataPath}/more.json`));

/** @param {string} name  static/base 아래의 파일 이름 */
export const loadBaseData = (name) => fetchJson(new URL(name, BASE_DATA_URL));

/** 상세 지도 묶음. 실패하면 지도 쪽에서 다시 요청하므로 여기서는 한 번만 시도한다 */
export const loadNearTiles = (bundleId) =>
  requestJson(new URL(`near/${bundleId}.json`, BASE_DATA_URL));

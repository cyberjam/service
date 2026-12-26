/**
 * 시작 파일. 다른 모듈을 하나라도 받지 못하면 실행이 멈추므로,
 * 그때도 안내할 수 있게 여기서는 아무것도 정적으로 import 하지 않는다.
 */

/** 로딩이 이보다 길어지면 연결이 느리다고 알린다 */
const SLOW_MS = 8000;
/** 이 시간 동안 받은 것이 전혀 없으면 연결이 끊긴 것으로 본다 */
const STALLED_MS = 20000;

const loading = document.getElementById('loading');

const showFailure = (error) => {
  console.error(error);
  const message = document.createElement('p');
  message.textContent = '지도를 불러오지 못했어요.';
  const retryButton = document.createElement('button');
  retryButton.type = 'button';
  retryButton.className = 'primary-button';
  retryButton.textContent = '다시 시도';
  retryButton.addEventListener('click', () => window.location.reload());
  loading.replaceChildren(message, retryButton);
  // 지도를 연결하다가 멈췄으면 로딩 화면은 이미 숨겨져 있다
  loading.hidden = false;
};

const showSlowNoticeLater = () => {
  const notice = document.getElementById('slow-notice');
  // 이 파일을 받을 때까지 걸린 시간도 포함한다
  setTimeout(() => {
    notice.hidden = false;
  }, SLOW_MS - performance.now());
};

/**
 * 받은 것이 전혀 없는 상태가 이어지면 onStalled 를 부른다. 느려도 받는 중이면 기다린다.
 * 파일은 다 받았을 때, JSON 자료는 조금씩 받을 때마다(data/loader.js) 기록이 남는다.
 * @returns {() => void} 관찰을 끝내는 함수
 */
const watchConnection = (onStalled) => {
  let timer = 0;
  const restartTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(onStalled, STALLED_MS);
  };
  const observer = new PerformanceObserver(restartTimer);
  observer.observe({ entryTypes: ['resource', 'mark'] });
  restartTimer();
  return () => {
    clearTimeout(timer);
    observer.disconnect();
  };
};

/** Leaflet 은 모듈이 아니어서 import 로 기다릴 수 없다. DOMContentLoaded 는 Leaflet 을 실행한 뒤에 온다 */
const waitForLeaflet = () =>
  new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', resolve);
  });

const start = async () => {
  await waitForLeaflet();
  const { startApp } = await import('./startApp.js');
  return startApp();
};

showSlowNoticeLater();
const stopWatching = watchConnection(() =>
  showFailure(new Error('자료를 받는 중에 연결이 끊겼습니다')),
);
start().catch(showFailure).finally(stopWatching);

/**
 * 시작 파일. 다른 모듈을 하나라도 받지 못하면 실행이 멈추므로,
 * 그때도 안내할 수 있게 여기서는 아무것도 정적으로 import 하지 않는다.
 */
const showFailure = (error) => {
  console.error(error);
  const message = document.createElement('p');
  message.textContent = '지도를 불러오지 못했어요.';
  const retryButton = document.createElement('button');
  retryButton.type = 'button';
  retryButton.className = 'primary-button';
  retryButton.textContent = '다시 시도';
  retryButton.addEventListener('click', () => window.location.reload());
  const loading = document.getElementById('loading');
  loading.replaceChildren(message, retryButton);
  // 지도를 연결하다가 멈췄으면 로딩 화면은 이미 숨겨져 있다
  loading.hidden = false;
};

const start = async () => {
  const { startApp } = await import('./startApp.js');
  return startApp();
};

start().catch(showFailure);

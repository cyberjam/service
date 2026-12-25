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
  document.getElementById('loading').replaceChildren(message, retryButton);
};

const start = async () => {
  const { startApp } = await import('./startApp.js');
  return startApp();
};

/** 화면 테스트가 시작 완료를 기다리고 App 의 상태를 확인할 때 쓴다 */
export const ready = start();
ready.catch(showFailure);

import { holdResponse } from './support/holdResponse.js';
import { MapPage } from './support/mapPage.js';
import { expect, test } from './support/test.js';

const FAILURE_MESSAGE = '지도를 불러오지 못했어요.';

/** 파일을 다 받은 기록이 화면 코드에 전달될 때까지 기다린다 */
const waitUntilReceived = (page, fileName) =>
  page.evaluate(
    (name) =>
      new Promise((resolve) => {
        const isReceived = (entry) => entry.name.endsWith(name);
        new PerformanceObserver((list) => {
          if (list.getEntries().some(isReceived)) resolve();
        }).observe({ type: 'resource', buffered: true });
      }),
    fileName,
  );

test('느리면 알리되, 받는 중이면 끊지 않고 기다린다', async ({ page }) => {
  await page.clock.install();
  const releaseMap = await holdResponse(page, '**/far.json');
  const releaseNotices = await holdResponse(page, '**/core.json');
  await page.goto('./');
  const loading = page.locator('#loading');
  await page.clock.fastForward(15000);
  await expect(loading).toContainText('연결이 느려 시간이 걸리고 있어요');

  releaseMap();
  await waitUntilReceived(page, 'far.json');
  await page.clock.fastForward(15000);
  await expect(loading).toContainText('지도 로딩 중');

  releaseNotices();
  await new MapPage(page).waitUntilReady();
});

test.describe('연결이 끊겼을 때', () => {
  test.use({ failsOnProblem: false });

  test('받은 것이 없는 채로 20초가 지나면 다시 시도하게 한다', async ({
    page,
  }) => {
    await page.clock.install();
    const releaseNotices = await holdResponse(page, '**/core.json');
    await page.goto('./');
    await waitUntilReceived(page, 'far.json');
    await page.clock.fastForward(20000);
    await expect(page.locator('#loading')).toContainText(FAILURE_MESSAGE);

    await page.getByRole('button', { name: '다시 시도' }).click();
    releaseNotices();
    await new MapPage(page).waitUntilReady();
  });
});

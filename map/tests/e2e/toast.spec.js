import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';
import { centerOf } from './support/touch.js';

const TABLET_SIZE = { width: 820, height: 1180 };

test.beforeEach(async ({ map }) => {
  await map.searchPlace(CROWDED_TOWN);
});

test('선택 목록을 고른 클릭으로는 알림이 사라지지 않고, 다른 곳을 누르면 바로 사라진다', async ({
  map,
  page,
}) => {
  // PC 에서는 목록에서 고르면 change 에 이어 click 도 온다
  await map.lostDaySelect.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(map.toast).toBeVisible();
  await map.dismissToast();
});

test('되돌리기를 두 번 탭해도 그 자리에 다시 나타난 버튼은 눌리지 않는다', async ({
  map,
  page,
}) => {
  const heldButton = page.getByRole('button', {
    name: '보류한 1마리 다시 보기',
  });
  await map.startReview();
  await map.answer('보류');
  await map.closeSheet();
  await heldButton.click();
  await map.answer('우리 아이 아니에요');
  await expect(heldButton).toBeHidden();

  await map.waitForDoubleTapGuard();
  const undoButton = map.toast.getByRole('button', { name: '되돌리기' });
  const [x, y] = await centerOf(undoButton);
  await page.touchscreen.tap(x, y);
  await expect(heldButton).toBeVisible();
  await page.touchscreen.tap(x, y);
  await map.waitForDoubleTapGuard();
  await expect(map.sheet).toBeHidden();
});

test('카드가 오른쪽에 뜨는 넓은 화면에서는 알림이 카드를 가리지 않는다', async ({
  map,
  page,
}) => {
  await page.setViewportSize(TABLET_SIZE);
  await map.startReview();
  await page.locator('.thumb').last().click();
  await page.keyboard.press('ArrowRight');
  await expect(map.toast).toContainText('마지막 공고예요');
  const toast = await map.toast.boundingBox();
  const sheet = await map.sheet.boundingBox();
  expect(toast.x + toast.width).toBeLessThanOrEqual(sheet.x);
});

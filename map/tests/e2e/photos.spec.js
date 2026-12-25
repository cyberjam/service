import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';

const FIRST_PHOTOS = '**/photo/*-1.webp';
const SECOND_PHOTOS = '**/photo/*-2.webp';
const FAILURE_MESSAGE = '사진을 불러오지 못했어요.';

/** 사진이 여러 장인 공고가 나올 때까지 넘기고, 다른 사진을 보는 버튼을 돌려준다 */
const findNoticeWithPhotos = async (map) => {
  const pageButton = map.sheet.getByRole('button', { name: /다른 사진 보기$/ });
  if (await pageButton.isVisible()) return pageButton;
  await map.sheet.getByRole('button', { name: '다음 공고' }).click();
  return findNoticeWithPhotos(map);
};

const touchAt = (clientX) => {
  const touches = [{ identifier: 0, clientX, clientY: 600 }];
  return { touches, changedTouches: touches };
};

test.beforeEach(async ({ map }) => {
  await map.searchPlace(CROWDED_TOWN);
  await map.speciesButton('강아지').click();
});

test('스와이프하는 사이에 카드를 닫아도 오류가 나지 않는다', async ({
  map,
  page,
}) => {
  await map.startReview();
  const profile = page.locator('#sheet .profile');
  await profile.dispatchEvent('touchstart', touchAt(300));
  await page.keyboard.press('Escape');
  await profile.dispatchEvent('touchend', touchAt(100));
  await expect(map.sheet).toBeHidden();
});

test.describe('사진을 받지 못했을 때', () => {
  test.use({ failsOnProblem: false });

  test('그 사진으로 넘기면 다시 받는다', async ({ map, page }) => {
    await page.route(SECOND_PHOTOS, (route) => route.abort());
    await map.startReview();
    const pageButton = await findNoticeWithPhotos(map);
    await expect(map.sheet.getByText(FAILURE_MESSAGE)).toBeAttached();

    await page.unroute(SECOND_PHOTOS);
    await pageButton.click();
    await expect(pageButton).toHaveText(/^사진 2\//);
    await expect(map.sheet.getByText(FAILURE_MESSAGE)).toHaveCount(0);
  });

  test('다시 시도를 누르면 크게 보기로 바뀌지 않고 사진을 다시 받는다', async ({
    map,
    page,
  }) => {
    await page.route(FIRST_PHOTOS, (route) => route.abort());
    await map.startReview();
    await findNoticeWithPhotos(map);
    const retryButton = map.sheet.getByRole('button', { name: '다시 시도' });
    await expect(retryButton).toBeVisible();

    await page.unroute(FIRST_PHOTOS);
    await retryButton.tap();
    await expect(retryButton).toHaveCount(0);
    await expect(
      map.sheet.getByRole('button', { name: /사진 크게 보기$/ }).first(),
    ).toBeVisible();
  });
});

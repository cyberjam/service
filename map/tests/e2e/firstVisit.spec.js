import { MapPage } from './support/mapPage.js';
import { expect, test } from './support/test.js';

test('보호 중인 동물 수와 발견 위치의 핀을 보여 준다', async ({
  map,
  page,
}) => {
  await expect(page).toHaveTitle(/^구해줘 댕냥쓰/);
  await expect(map.title).toHaveText('보호 중인 동물');
  await expect(map.status).toHaveText(/신규 (\d+마리|없음)$/);
  await expect(map.count).toHaveText(/^\d+마리$/);
  await expect(map.pins.first()).toBeVisible();
});

test('찾기 버튼을 누르면 실종 위치를 입력할 수 있다', async ({ map, page }) => {
  await page.getByRole('button', { name: '실종 반려동물 찾기' }).click();
  await expect(map.searchInput).toBeFocused();
  await expect(page.getByText('동 또는 역 이름을 입력하세요')).toBeVisible();
});

test('종류를 고르면 전체 공고를 거른다', async ({ map, page }) => {
  const totalCount = await map.count.innerText();
  await page.getByRole('button', { name: /^고양이/ }).click();
  await expect(map.title).toHaveText('보호 중인 고양이');
  await expect(map.count).not.toHaveText(totalCount);
  await page.getByRole('button', { name: /^전체/ }).click();
  await expect(map.count).toHaveText(totalCount);
});

test('색상을 고르면 칩을 강조하고 공고를 거른다', async ({ map, page }) => {
  const totalCount = await map.count.innerText();
  const colorSelect = page.getByRole('combobox', { name: '색상' });
  const chip = page.locator('.chip', { has: colorSelect });
  const plainBackground = await chip.evaluate(
    (node) => getComputedStyle(node).backgroundColor,
  );

  await colorSelect.selectOption({ index: 1 });
  await expect(map.count).not.toHaveText(totalCount);
  await expect(chip).not.toHaveCSS('background-color', plainBackground);
});

test('최근 2주 공고를 날짜별로 볼 수 있다', async ({ map, page }) => {
  await page.getByRole('button', { name: '최근 2주 공고 재생' }).click();
  await page.getByRole('button', { name: '정지' }).click();
  await expect(map.status).toHaveText('누적 공고');

  const days = page.getByRole('slider', { name: '날짜 선택' });
  await days.press('End');
  await expect(days).toHaveAttribute('aria-valuetext', /^\d+월 \d+일$/);
  await expect(map.title).toHaveText(/신규 공고 \d+건$/);
});

test('지도 정보에서 비공식 서비스라는 점과 개인정보 처리를 안내한다', async ({
  map,
  page,
}) => {
  await page.getByRole('button', { name: '지도 정보' }).click();
  const about = page.getByRole('dialog', { name: '지도 정보' });
  await expect(about).toContainText('비공식 서비스');
  await expect(about).toContainText('이 기기에만 저장');
  await about.getByRole('button', { name: '닫기' }).click();
  await expect(about).toBeHidden();
  await expect(map.title).toBeVisible();
});

test.describe('파일을 받지 못했을 때', () => {
  test.use({ failsOnProblem: false });

  test('화면 코드가 하나라도 빠지면 다시 시도하도록 안내한다', async ({
    page,
  }) => {
    await page.route('**/js/ui/statusPanel.js', (route) => route.abort());
    await page.goto('./');
    await expect(page.getByText('지도를 불러오지 못했어요.')).toBeVisible();
    await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible();
  });

  test('자료를 받은 뒤 화면을 만들다가 멈춰도 안내한다', async ({ page }) => {
    await page.route('**/js/ui/shareButton.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: 'export class ShareButton { constructor(app) { app.start = () => { throw new Error("시험 오류"); }; } }',
      }),
    );
    await page.goto('./');
    await expect(page.getByText('지도를 불러오지 못했어요.')).toBeVisible();
  });

  test('자료를 다시 받을 수 있다', async ({ page }) => {
    await page.route('**/core.json', (route) => route.abort());
    await page.goto('./');
    const retryButton = page.getByRole('button', { name: '다시 시도' });
    await expect(page.getByText('지도를 불러오지 못했어요.')).toBeVisible();

    await page.unroute('**/core.json');
    await retryButton.click();
    await new MapPage(page).waitUntilReady();
  });
});

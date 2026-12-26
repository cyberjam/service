import { editResponse, hideNewNotices } from './support/editResponse.js';
import { MapPage } from './support/mapPage.js';
import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';

const selectLossConditions = async (map) => {
  await map.searchPlace(CROWDED_TOWN);
  await map.speciesButton('강아지').click();
  await map.selectLostDay(5);
};

const readLossConditions = async (map) => ({
  title: await map.title.innerText(),
  lostDay: await map.lostDaySelect.inputValue(),
  isDog: await map.speciesButton('강아지').getAttribute('aria-pressed'),
});

test('새로고침해도 실종 조건과 응답이 남는다', async ({ map, page }) => {
  await selectLossConditions(map);
  await map.startReview();
  await map.answer('우리 아이 아니에요');
  await map.answer('우리 아이 같아요');
  await map.closeSheet();
  const conditions = await readLossConditions(map);
  const count = await map.readCount();

  await map.reload();
  expect(await readLossConditions(map)).toEqual(conditions);
  await expect(map.count).toHaveText(`${count}마리 남음`);
  await expect(
    page.getByRole('button', { name: '우리 아이 후보 1마리' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '제외 1마리' })).toBeVisible();
});

test('공유 링크를 열면 같은 실종 조건이 나온다', async ({
  map,
  page,
  browser,
}) => {
  await selectLossConditions(map);
  await page.getByRole('button', { name: '지도 공유' }).click();
  await expect(map.toast).toHaveText('대화창에 붙여 넣을 메시지를 복사했어요');
  const link = (await map.readClipboard()).split('\n').at(-1);

  const familyContext = await browser.newContext();
  const familyMap = new MapPage(await familyContext.newPage());
  await familyMap.open(link);
  expect(await readLossConditions(familyMap)).toEqual(
    await readLossConditions(map),
  );
  await familyContext.close();
});

test('카드를 닫은 화면에 공유 링크를 붙여 넣어도 그 조건을 적용한다', async ({
  map,
  page,
}) => {
  await selectLossConditions(map);
  const familyLink = page.url().replace('radius=10', 'radius=5');
  await map.radiusButton(30).click();
  await map.startReview();
  await map.closeSheet();

  await map.open(familyLink);
  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 5km`);
  await map.toast.getByRole('button', { name: '되돌리기' }).click();
  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 30km`);
});

test('북마크로 다시 열면 나중에 고친 조건을 유지하고, 링크 조건도 적용할 수 있다', async ({
  map,
  page,
}) => {
  await selectLossConditions(map);
  const bookmark = page.url();
  const bookmarked = await readLossConditions(map);
  await map.selectLostDay(9);
  await map.radiusButton(5).click();
  const conditions = await readLossConditions(map);

  await page.goto('about:blank');
  await map.open(bookmark);
  expect(await readLossConditions(map)).toEqual(conditions);
  await expect(map.toast).toContainText(/^저장된 조건\(.+ 실종, 5km\)/);
  await map.toast.getByRole('button', { name: '링크 조건 적용' }).click();
  expect(await readLossConditions(map)).toEqual(bookmarked);
});

test('다른 탭에서 다른 조건을 찾아도, 새로고침한 탭은 주소에 적힌 조건으로 열린다', async ({
  map,
  page,
  context,
}) => {
  await selectLossConditions(map);
  const address = page.url();
  const conditions = await readLossConditions(map);

  const otherMap = new MapPage(await context.newPage());
  await otherMap.open();
  await otherMap.speciesButton('고양이').click();
  await otherMap.radiusButton(5).click();

  await map.reload();
  expect(await readLossConditions(map)).toEqual(conditions);
  await expect(page).toHaveURL(address);
  await expect(map.toast).toBeHidden();
});

test('링크를 열었다가 되돌린 뒤 같은 링크를 다시 열어도 적용한다', async ({
  map,
  page,
}) => {
  await selectLossConditions(map);
  const familyLink = page.url().replace('radius=10', 'radius=5');
  await map.radiusButton(30).click();

  await map.open(familyLink);
  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 5km`);
  await map.toast.getByRole('button', { name: '되돌리기' }).click();
  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 30km`);
  await page.goto('about:blank');
  await map.open(familyLink);
  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 5km`);
});

test('최근 2주 재생 중에 공유 링크를 열면 그 조건의 공고를 모두 보여 준다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const count = await map.readCount();
  const sharedHash = await page.evaluate(() => window.location.hash);
  await page.getByRole('button', { name: '실종 위치 초기화' }).click();
  await map.showFirstDay();

  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, sharedHash);
  await expect(map.title).toContainText(CROWDED_TOWN);
  await expect(map.clusterPin(CROWDED_TOWN, count)).toBeVisible();
});

test('다시 방문하면 그사이 등록된 공고를 신규로 먼저 보여 준다', async ({
  page,
}) => {
  const map = new MapPage(page);
  await hideNewNotices(page);
  await map.open();
  await map.searchPlace(CROWDED_TOWN);

  await page.unroute('**/core.json');
  await map.reload();
  await expect(map.status).toContainText(/신규 \d+마리/);
  await expect(map.nextButton).toHaveText(/^신규 \d+마리 확인$/);
  await map.startReview();
  await expect(map.sheetTitle).toContainText('신규');
});

test('화면을 켜 둔 사이 새 공고가 반영되면 새로고침을 안내한다', async ({
  page,
}) => {
  const map = new MapPage(page);
  await page.clock.install();
  await map.open();

  const buildId = '다음 빌드';
  await editResponse(page, 'build.json', (build) => ({ ...build, buildId }));
  await page.clock.fastForward('30:00');
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  );
  const updateButton = page.getByRole('button', {
    name: '새 공고가 반영됐어요 · 새로고침',
  });
  await updateButton.click();
  await map.waitUntilReady();
  await expect(updateButton).toBeHidden();
});

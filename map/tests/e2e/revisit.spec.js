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

/** 서버가 주는 JSON 의 내용을 바꾼다 */
const editResponse = (page, fileName, edit) =>
  page.route(`**/${fileName}`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: edit(await response.json()) });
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
  await expect(
    page.getByRole('button', { name: '제외한 1마리 복원' }),
  ).toBeVisible();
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
  const sharedHash = await page.evaluate(() => window.location.hash);
  await map.radiusButton(30).click();
  await map.startReview();
  await map.closeSheet();

  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, sharedHash);
  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 10km`);
});

test('북마크한 뒤에 선택한 조건은 북마크로 다시 열어도 남는다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const bookmark = page.url();
  await map.speciesButton('강아지').click();
  await map.selectLostDay(5);
  const conditions = await readLossConditions(map);

  await page.goto('about:blank');
  await map.open(bookmark);
  expect(await readLossConditions(map)).toEqual(conditions);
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
  await editResponse(page, 'core.json', ({ meta, shelters, notices }) => {
    const isRegisteredBefore = ({ noticeStart }) => noticeStart < meta.lastDay;
    return { meta, shelters, notices: notices.filter(isRegisteredBefore) };
  });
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

import { holdResponse } from './support/holdResponse.js';
import { CROWDED_TOWN, TOWN_WITH_CLOSED_NOTICE } from './support/sampleSite.js';
import { expect, test } from './support/test.js';

/** 추가 자료(보호 종료 공고, 공식 보호소 목록) */
const MORE_RECORDS = '**/more.json';

const openGuide = (page) =>
  page.getByRole('button', { name: '관할 보호소 연락처·대응 방법' }).click();

const callLink = (map) =>
  map.sheet.getByRole('link', { name: /전화 걸기$/ }).first();

test('미확인 공고가 남았으면 확인하면서 순서대로 대응하도록 안내한다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  await openGuide(page);
  await expect(map.sheetTitle).toHaveText('실종 대응 방법');
  await expect(map.sheetTitle).toBeFocused();
  await expect(map.sheet).toContainText(
    '남은 공고를 확인하면서 아래 순서대로 대응하세요.',
  );
  await expect(callLink(map)).toHaveAttribute('href', 'tel:00000000000');

  await map.sheet.getByRole('button', { name: '공고 확인하기' }).click();
  await expect(map.sheetTitle).toContainText('거리순 1 /');
});

test.describe('작은 휴대폰', () => {
  // iPhone 14 의 Safari 에서 주소창을 뺀 크기와, 화면이 짧은 안드로이드 휴대폰
  [
    { width: 390, height: 664 },
    { width: 360, height: 640 },
  ].forEach((viewport) => {
    test(`${viewport.width}x${viewport.height} 에서 관할 보호소 번호가 스크롤 없이 보인다`, async ({
      map,
      page,
    }) => {
      await page.setViewportSize(viewport);
      await map.searchPlace(CROWDED_TOWN);
      await openGuide(page);
      await expect(callLink(map)).toBeInViewport({ ratio: 1 });
    });
  });
});

test('보호소가 전화를 받지 않으면 걸 지역 민원 전화를 버튼으로 안내한다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  await openGuide(page);
  await expect(map.sheet).toContainText('전화를 안 받으면');
  const officeNumber = map.sheet
    .getByRole('link', { name: '서울 민원 전화 02-120' })
    .first();
  await expect(officeNumber).toHaveAttribute('href', 'tel:02120');
  const { height } = await officeNumber.boundingBox();
  expect(height).toBeGreaterThanOrEqual(44);
});

test('추가 자료가 늦으면 먼저 받은 공고로 보호소를 안내한다', async ({
  map,
  page,
}) => {
  await holdResponse(page, MORE_RECORDS);
  await map.searchPlace(CROWDED_TOWN);
  await openGuide(page);
  await expect(map.sheet).toContainText('연락처 조회 중');
  await expect(callLink(map)).toBeVisible();
});

test('추가 자료를 받는 동안 닫고 실종 위치를 초기화해도 오류가 없다', async ({
  map,
  page,
}) => {
  const releaseMoreRecords = await holdResponse(page, MORE_RECORDS);
  await map.searchPlace(CROWDED_TOWN);
  await openGuide(page);
  await map.closeSheet();
  await page.getByRole('button', { name: '실종 위치 초기화' }).click();

  const response = page.waitForResponse(MORE_RECORDS);
  releaseMoreRecords();
  await (await response).finished();
  // 처리하다 생긴 오류는 failsOnProblem 이 잡는다
  await page.waitForLoadState('networkidle');
});

test('보호 종료 동물 목록을 펼치면 목록으로 포커스를 옮긴다', async ({
  map,
  page,
}) => {
  await map.searchPlace(TOWN_WITH_CLOSED_NOTICE);
  await openGuide(page);
  await map.sheet.getByRole('button', { name: '1마리 확인' }).click();
  const closedNotices = map.sheet.getByRole('list').last();
  await expect(closedNotices).toBeFocused();
  await expect(closedNotices.getByRole('listitem')).toHaveCount(1);
});

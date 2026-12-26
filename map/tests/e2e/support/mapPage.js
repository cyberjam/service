import { expect } from '@playwright/test';

import { addDays, today } from '../../../site/static/js/domain/dates.js';

/** 렌더링이 끝난 뒤부터 0.8초를 재므로, 느린 컴퓨터에서도 지나가게 여유를 둔다 */
const DOUBLE_TAP_GUARD_MS = 1200;

/** 알림을 띄운 조작에서 이어진 클릭은 무시한다(toast.js) */
const SAME_PRESS_MS = 350;

/** 지도 화면에서 사용자가 하는 동작과 확인하는 내용 */
export class MapPage {
  constructor(page) {
    this.page = page;
    this.searchInput = page.getByRole('combobox', { name: '실종 위치 검색' });
    this.resultList = page.getByRole('listbox', { name: '검색 결과' });
    this.searchResults = this.resultList.getByRole('option');
    this.title = page.locator('#panel-title');
    this.status = page.locator('#panel-status');
    this.count = page.locator('#panel-count');
    this.panelHandle = page.getByRole('button', { name: '안내 패널' });
    this.lostDaySelect = page.getByLabel('실종일', { exact: true });
    /** 상황에 따라 '공고 확인하기', '비슷한 순 보기', '신규 3마리 확인', '연락처·대응 방법' 으로 바뀐다 */
    this.nextButton = page.locator('#primary-action');
    this.toast = page.locator('#toast');
    this.pins = page.locator('.pin');
    this.sheet = page.getByRole('region', { name: '공고 상세' });
    this.sheetTitle = this.sheet.getByRole('heading', { level: 2 });
  }

  async open(path = './') {
    await this.page.goto(path);
    await this.waitUntilReady();
  }

  async reload() {
    await this.page.reload();
    await this.waitUntilReady();
  }

  async waitUntilReady() {
    await expect(this.page.locator('#loading')).toBeHidden();
  }

  /** 검색 결과의 첫 번째 지명을 실종 위치로 지정한다 */
  async searchPlace(name) {
    await this.searchInput.fill(name);
    await this.searchResults.first().click();
    await expect(this.title).toContainText(name);
  }

  /** 한 동네의 공고를 모두 묶은 핀. 이름이 있는 바깥 요소는 크기가 0 이라 안쪽을 쓴다 */
  clusterPin(town, count) {
    const name = `${town} 인근 ${count}마리 보기`;
    return this.page.getByRole('button', { name }).locator('.pin');
  }

  /** 최근 2주에서 가장 오래된 날짜를 골라 멈춘다. 이때 지도에는 공고가 거의 없다 */
  async showFirstDay() {
    await this.page.getByRole('button', { name: '최근 2주 공고 재생' }).click();
    const days = this.page.getByRole('slider', { name: '날짜 선택' });
    // 재생은 첫날부터 시작하므로 다른 날로 옮겼다가 돌아와야 멈춘다
    await days.press('End');
    await days.press('Home');
  }

  speciesButton(label) {
    return this.page
      .getByRole('group', { name: '동물 종류', includeHidden: true })
      .getByRole('button', { name: label, includeHidden: true });
  }

  radiusButton(radiusKm) {
    return this.page
      .getByRole('group', { name: '검색 반경', includeHidden: true })
      .getByRole('button', {
        name: `${radiusKm}킬로미터`,
        exact: true,
        includeHidden: true,
      });
  }

  /** 휴대폰의 하단 바와 '더보기'는 버튼을 눌러야 선택지가 뜬다 */
  async openPopover(id) {
    const toggle = this.page.locator(`[aria-controls="${id}"]`);
    if (await toggle.isVisible()) await toggle.click();
  }

  async selectSpecies(label) {
    await this.openPopover('species-choices');
    await this.speciesButton(label).click();
  }

  async selectRadius(radiusKm) {
    await this.openPopover('radius-choices');
    await this.radiusButton(radiusKm).click();
  }

  async shareMap() {
    await this.openPopover('more-items');
    await this.page.getByRole('button', { name: '지도 공유' }).click();
  }

  /**
   * 하단 바가 있는 화면에서는 버튼이 보이지 않고 키보드로만 누를 수 있다
   * @param {string} label  '지도 확대', '지도 축소'
   */
  async pressZoom(label) {
    await this.page.getByRole('button', { name: label }).press('Enter');
  }

  /** @param {number} daysAgo  오늘은 0 */
  async selectLostDay(daysAgo) {
    await this.lostDaySelect.selectOption(addDays(today(), -daysAgo));
  }

  /** 검색 반경을 나타내는 원의 너비. 지도를 확대하면 커진다 */
  async readSearchAreaWidth() {
    const { width } = await this.page.locator('path.search-area').boundingBox();
    return width;
  }

  /** 현황판의 큰 숫자 */
  async readCount() {
    const text = await this.count.innerText();
    return Number(text.replace(/\D/g, ''));
  }

  /** 인근 공고를 카드로 연다 */
  async startReview() {
    await this.nextButton.click();
    await expect(this.sheet).toBeVisible();
  }

  /** 화면이 바뀐 직후에 같은 자리를 누르면 두 번 탭한 것으로 보고 무시한다(doubleTapGuard.js) */
  waitForDoubleTapGuard() {
    return this.page.waitForTimeout(DOUBLE_TAP_GUARD_MS);
  }

  /** @param {string} label  '우리 아이 아니에요', '보류', '우리 아이 같아요' */
  async answer(label) {
    await this.waitForDoubleTapGuard();
    await this.sheet.getByRole('button', { name: label, exact: true }).click();
  }

  /** 앞의 카드가 바뀐 뒤에 다음 카드에 응답해야 하므로 차례대로 처리한다 */
  async answerRepeatedly(label, times) {
    if (times === 0) return;
    await this.answer(label);
    await this.answerRepeatedly(label, times - 1);
  }

  async closeSheet() {
    await this.sheet.getByRole('button', { name: '닫기' }).click();
    await expect(this.sheet).toBeHidden();
  }

  /** 다른 곳을 눌러 알림을 지운다. 5초 뒤에 저절로 사라진 것과 구분한다 */
  async dismissToast() {
    await this.page.waitForTimeout(SAME_PRESS_MS);
    await this.status.click();
    await expect(this.toast).toBeHidden({ timeout: 1000 });
  }

  readClipboard() {
    return this.page.evaluate(() => navigator.clipboard.readText());
  }
}

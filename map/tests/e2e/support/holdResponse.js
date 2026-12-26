/** 응답을 돌려준 함수를 부를 때까지 미룬다 */
export const holdResponse = async (page, url) => {
  let release;
  const released = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    await released;
    await route.continue();
  });
  return release;
};

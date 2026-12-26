/** 서버가 주는 JSON 의 내용을 바꾼다. page.unroute 로 되돌린다 */
export const editResponse = (page, fileName, edit) =>
  page.route(`**/${fileName}`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: edit(await response.json()) });
  });

/** 가장 최근에 등록된 공고가 아직 없던 때의 자료를 준다 */
export const hideNewNotices = (page) =>
  editResponse(page, 'core.json', ({ meta, shelters, notices }) => {
    const isRegisteredBefore = ({ noticeStart }) => noticeStart < meta.lastDay;
    return { meta, shelters, notices: notices.filter(isRegisteredBefore) };
  });

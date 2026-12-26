/** 크게 본 사진이 화면 전체를 덮는 동안, 뒤에 가려진 버튼을 키보드나 화면 낭독기로 누르지 못하게 한다 */

/** 알림은 사진보다 위에 나타나므로 계속 누를 수 있다 */
const UNCOVERED_ID = 'toast';

/** root 안에서 node 의 바깥에 있는 요소. node 를 담고 있는 요소는 빠진다 */
const listOutside = (node, root) => {
  if (node === root) return [];
  const { parentElement } = node;
  const siblings = [...parentElement.children].filter(
    (sibling) => sibling !== node && sibling.id !== UNCOVERED_ID,
  );
  return [...siblings, ...listOutside(parentElement, root)];
};

/**
 * 넓은 화면에서는 사진 옆의 카드를 계속 쓸 수 있으므로 막지 않는다. 창의 크기가 바뀌면 다시 확인한다.
 * @param {HTMLElement} photo  크게 본 사진
 * @param {HTMLElement} root   화면 전체를 차지하는 요소
 * @returns {() => void}  사진이 작아지거나 없어질 때 되돌리는 함수
 */
export const blockCoveredPage = (photo, root) => {
  const covered = listOutside(photo, root);
  const setInert = (isInert) =>
    covered.forEach((node) => node.toggleAttribute('inert', isInert));
  const update = () => setInert(photo.offsetWidth === root.offsetWidth);

  window.addEventListener('resize', update);
  update();
  return () => {
    window.removeEventListener('resize', update);
    setInert(false);
  };
};

/**
 * 내용이 바뀔 때만 그리는 함수를 만든다.
 * 요소를 새로 만들면 마우스로 누르던 클릭과 옆으로 넘긴 위치가 사라지는데,
 * 인트로 중에는 현황판을 1초에 스무 번까지 다시 그린다.
 * @param {(content) => void} draw
 * @param {(content) => string} [toKey]  내용이 같은지 비교할 값
 */
export const drawOnChange = (draw, toKey = JSON.stringify) => {
  let drawnKey;
  return (content) => {
    const key = toKey(content);
    if (key === drawnKey) return;
    draw(content);
    drawnKey = key;
  };
};

/** 화면에서 가까이 겹치는 공고를 한 핀으로 묶는다. 확대할수록 잘게 나뉜다 */

/** 확대 수준 0 에서 세계 지도 한 변의 길이. 한 단계 확대할 때마다 두 배가 된다 */
const WORLD_SIZE_PX = 256;

/** 핀 하나가 차지하는 크기. 이보다 가까우면 핀이 겹쳐 따로 누르기 어렵다 */
const CLUSTER_RADIUS_PX = 48;

/** 열과 행을 한 숫자로 합칠 때의 열 간격. 가장 크게 확대했을 때의 행 수보다 크다 */
const COLUMN_STRIDE = 2 ** 20;

const NEIGHBOR_STEPS = [-1, 0, 1];
const NEIGHBOR_KEY_OFFSETS = NEIGHBOR_STEPS.flatMap((column) =>
  NEIGHBOR_STEPS.map((row) => column * COLUMN_STRIDE + row),
);

const cellKeyOf = ({ x, y }) => {
  const column = Math.floor(x / CLUSTER_RADIUS_PX);
  const row = Math.floor(y / CLUSTER_RADIUS_PX);
  return column * COLUMN_STRIDE + row;
};

/** 묶인 핀을 누르면 적어도 이만큼은 확대한다. 더 조금 확대하면 무엇이 달라졌는지 알아보기 어렵다 */
const SPLIT_ZOOM_STEP = 0.5;

const squaredDistance = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/**
 * 묶음을 위치별 칸에 나눠 담은 색인.
 * 칸의 크기가 묶는 거리와 같아서, 공고가 수천 건이어도 주변 9칸만 살피면 된다.
 */
class ClusterGrid {
  #cells = new Map();

  add(cluster) {
    const key = cellKeyOf(cluster.position);
    const clusters = this.#cells.get(key) ?? [];
    this.#cells.set(key, [...clusters, cluster]);
  }

  /** 묶을 수 있는 거리 안에서 가장 가까운 묶음. 없으면 null */
  findNearest(position) {
    const key = cellKeyOf(position);
    let nearest = null;
    let nearestDistance = CLUSTER_RADIUS_PX ** 2;
    // 인트로에서는 50ms 마다 모든 공고에 대해 실행되므로 중간 배열을 만들지 않는다
    NEIGHBOR_KEY_OFFSETS.forEach((offset) => {
      this.#cells.get(key + offset)?.forEach((cluster) => {
        const distance = squaredDistance(cluster.position, position);
        if (distance >= nearestDistance) return;
        nearest = cluster;
        nearestDistance = distance;
      });
    });
    return nearest;
  }
}

/**
 * @typedef {object} NoticeCluster
 * @property {ProtectedNotice} representative  핀의 위치와 사진을 정하는 공고
 * @property {ProtectedNotice[]} notices       묶인 공고 전체. 대표 공고가 맨 앞에 있다
 * @property {{ x: number, y: number }} position  대표 공고의 픽셀 좌표
 */

/**
 * 공고를 순서대로 가장 가까운 묶음에 넣고, 가까운 묶음이 없으면 새 묶음의 대표로 삼는다.
 * 화면 범위와 무관하게 계산하므로 지도를 옮겨도 확대 수준이 같으면 핀이 바뀌지 않는다.
 * @param {ProtectedNotice[]} notices  대표가 될 우선순위 순서
 * @param {number} zoom
 * @returns {NoticeCluster[]}
 */
export const clusterNotices = (notices, zoom) => {
  const worldSize = WORLD_SIZE_PX * 2 ** zoom;
  const grid = new ClusterGrid();
  const clusters = [];
  notices.forEach((notice) => {
    const position = { x: notice.mapX * worldSize, y: notice.mapY * worldSize };
    const nearest = grid.findNearest(position);
    if (nearest) {
      nearest.notices.push(notice);
      return;
    }
    const cluster = { representative: notice, notices: [notice], position };
    clusters.push(cluster);
    grid.add(cluster);
  });
  return clusters;
};

/**
 * 검색 범위 안과 밖의 공고는 가까워도 따로 묶는다.
 * 그래야 범위 안의 핀에 적힌 수를 더하면 현황판의 공고 수와 같다.
 * @param {ProtectedNotice[]} notices  대표가 될 우선순위 순서
 * @param {{ zoom: number, isInside: (notice: ProtectedNotice) => boolean }} options
 * @returns {NoticeCluster[]}
 */
export const clusterBySearchArea = (notices, { zoom, isInside }) => {
  const inside = notices.filter(isInside);
  const outside = notices.filter((notice) => !isInside(notice));
  return [inside, outside].flatMap((group) => clusterNotices(group, zoom));
};

/**
 * 한 핀에 묶인 공고가 둘 이상으로 나뉘는 가장 낮은 줌.
 * @param {ProtectedNotice[]} notices
 * @param {{ zoom: number, maxZoom: number }} range  지금 줌과 확대할 수 있는 한계
 * @returns {number|null}  한계까지 확대해도 나뉘지 않으면 null
 */
export const findSplitZoom = (notices, { zoom, maxZoom }) => {
  const stepCount = Math.floor((maxZoom - zoom) / SPLIT_ZOOM_STEP);
  const splitZoom = Array.from(
    { length: stepCount },
    (_, index) => zoom + (index + 1) * SPLIT_ZOOM_STEP,
  ).find((candidate) => clusterNotices(notices, candidate).length > 1);
  return splitZoom ?? null;
};

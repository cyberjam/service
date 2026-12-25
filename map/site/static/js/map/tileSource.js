/** 지도 타일을 채울 자료를 고른다. 상세 자료는 필요할 때 묶음으로 받는다 */
import { TileSet } from './tileDecoder.js';

/** 자료가 만들어진 줌. 한국 바깥(OUTER), 넓은 타일(FAR), 상세 타일(NEAR) */
const OUTER_ZOOM = 6;
const FAR_ZOOM = 8;
const NEAR_ZOOM = 11;

/** 이 줌부터 상세 자료로 그린다 */
const NEAR_FROM_ZOOM = 10;

const RETRY_DELAY_MS = 4000;

const nameOf = ({ x, y }) => `${x}_${y}`;
/** 한국 바깥 타일은 far.json 에 넓은 타일과 함께 들어 있어 이름 앞의 o 로 구분한다 */
const outerNameOf = (tile) => `o${nameOf(tile)}`;

/** 이 타일을 포함하는 더 넓은 타일 */
const ancestorOf = (tile, zoom) => {
  const scale = 2 ** (tile.z - zoom);
  return {
    x: Math.floor(tile.x / scale),
    y: Math.floor(tile.y / scale),
    z: zoom,
  };
};

/** 이 타일을 빈틈없이 덮는, 지정한 줌의 타일 */
const tilesCovering = (tile, zoom) => {
  if (tile.z >= zoom) return [ancestorOf(tile, zoom)];
  const columns = 2 ** (zoom - tile.z);
  return Array.from({ length: columns ** 2 }, (_, index) => ({
    x: tile.x * columns + Math.floor(index / columns),
    y: tile.y * columns + (index % columns),
    z: zoom,
  }));
};

const usesNearTiles = (tile) => tile.z >= NEAR_FROM_ZOOM;

/**
 * 이 타일을 그리는 데 필요한 상세 묶음. 넓은 자료로 그리는 타일은 null.
 * 묶음 하나에 넓은 타일 하나만큼의 상세 타일이 들어 있다.
 */
export const bundleIdOf = (tile) =>
  usesNearTiles(tile) ? nameOf(ancestorOf(tile, FAR_ZOOM)) : null;

export class TileSource {
  #farTiles;

  #availableBundleIds;

  #loadNear;

  #onBundleChange;

  #onNamesLoaded;

  /** 묶음 id → TileSet. 받는 중이면 null */
  #bundles = new Map();

  /**
   * @param {object} baseMap  { far, regions, loadNear }
   * @param {object} listeners
   * @param {(bundleId: string) => void} listeners.onBundleChange  이 묶음을 쓰는 타일을 다시 그려야 한다
   * @param {(names: Array[]) => void} listeners.onNamesLoaded  묶음에 든 역과 마을 이름
   */
  constructor({ far, regions, loadNear }, { onBundleChange, onNamesLoaded }) {
    this.#farTiles = new TileSet(far);
    this.#availableBundleIds = new Set(regions.nearTiles);
    this.#loadNear = loadNear;
    this.#onBundleChange = onBundleChange;
    this.#onNamesLoaded = onNamesLoaded;
  }

  /** 타일에 필요한 상세 묶음을 아직 요청하지 않았으면 받기 시작한다 */
  request(tile) {
    const bundleId = bundleIdOf(tile);
    const isAvailable = this.#availableBundleIds.has(bundleId);
    if (isAvailable && !this.#bundles.has(bundleId)) this.#load(bundleId);
  }

  /**
   * 지금 가진 자료로 타일을 채울 조각을 고른다. 자료가 없는 구역은 뺀다.
   * @returns {TilePiece[]}
   */
  piecesFor(tile) {
    return tilesCovering(tile, usesNearTiles(tile) ? NEAR_ZOOM : FAR_ZOOM)
      .map((area) => this.#findPiece(area))
      .filter(({ paths }) => paths);
  }

  /** 상세 타일이 없으면 넓은 타일을, 그것도 없으면 한국 바깥 타일을 잘라 쓴다 */
  #findPiece(area) {
    const nearPaths = this.#bundles.get(bundleIdOf(area))?.get(nameOf(area));
    if (nearPaths) return { paths: nearPaths, source: area, area };

    const far = ancestorOf(area, FAR_ZOOM);
    const farPaths = this.#farTiles.get(nameOf(far));
    if (farPaths) return { paths: farPaths, source: far, area };

    const outer = ancestorOf(area, OUTER_ZOOM);
    const outerPaths = this.#farTiles.get(outerNameOf(outer));
    return { paths: outerPaths, source: outer, area };
  }

  #load(bundleId) {
    this.#bundles.set(bundleId, null);
    this.#loadNear(bundleId).then(
      (bundle) => this.#addBundle(bundleId, bundle),
      () => setTimeout(() => this.#forgetBundle(bundleId), RETRY_DELAY_MS),
    );
  }

  #addBundle(bundleId, { tiles, names }) {
    this.#bundles.set(bundleId, new TileSet(tiles));
    this.#onBundleChange(bundleId);
    this.#onNamesLoaded(names);
  }

  /** 이 묶음이 필요한 타일이 화면에 남아 있으면 다시 그리면서 다시 요청하게 된다 */
  #forgetBundle(bundleId) {
    this.#bundles.delete(bundleId);
    this.#onBundleChange(bundleId);
  }
}

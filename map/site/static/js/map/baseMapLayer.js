/** 바탕 지도 레이어. 캔버스 타일을 여러 프레임에 나눠 그린다 */
import { L } from './leaflet.js';
import { canvasPixelRatio } from './mapTheme.js';
import { paintTile, TILE_SIZE } from './tilePainter.js';
import { bundleIdOf, TileSource } from './tileSource.js';

/** 자료의 정밀도로 볼 수 있는 가장 큰 줌 */
export const MAX_ZOOM = 15;
const MIN_ZOOM = 5;

/** 한 프레임(16ms)에서 타일을 그리는 데 쓰는 시간. 나머지는 지도를 움직이는 데 남겨 둔다 */
const FRAME_BUDGET_MS = 9;

export class BaseMapLayer {
  #source;

  #theme;

  /** 지도에 놓인 캔버스 → 타일 번호 */
  #tiles = new Map();

  /** 그리기 대기열. 캔버스 → 그린 뒤에 실행할 일 */
  #queue = new Map();

  #frameRequest = 0;

  /**
   * @param {object} options
   * @param {L.Map} options.map
   * @param {object} options.baseMap  { far, regions, loadNear }
   * @param {object} options.theme
   * @param {(names: Array[]) => void} options.onNamesLoaded  상세 자료와 함께 받은 역과 마을 이름
   */
  constructor({ map, baseMap, theme, onNamesLoaded }) {
    this.#theme = theme;
    this.#source = new TileSource(baseMap, {
      onBundleChange: (bundleId) => this.#redrawBundleArea(bundleId),
      onNamesLoaded,
    });
    this.#createGrid().addTo(map);
  }

  /** 화면에 있는 타일을 새 색으로 다시 그린다 */
  setTheme(theme) {
    this.#theme = theme;
    [...this.#tiles.keys()].forEach((canvas) => this.#enqueue(canvas));
  }

  /** 타일을 놓고 치우는 일은 Leaflet 이 하고, 그리는 일만 맡는다 */
  #createGrid() {
    const grid = L.gridLayer({
      tileSize: TILE_SIZE,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
    });
    grid.createTile = (tile, done) => this.#createCanvas(tile, done);
    grid.on('tileunload', ({ tile: canvas }) => this.#forget(canvas));
    return grid;
  }

  /** @param {(error: Error|null, canvas: HTMLCanvasElement) => void} done  다 그린 타일을 표시하게 한다 */
  #createCanvas(tile, done) {
    const canvas = document.createElement('canvas');
    canvas.width = TILE_SIZE * canvasPixelRatio();
    canvas.height = canvas.width;
    this.#tiles.set(canvas, tile);
    this.#enqueue(canvas, () => done(null, canvas));
    return canvas;
  }

  #forget(canvas) {
    this.#tiles.delete(canvas);
    this.#queue.delete(canvas);
  }

  #redrawBundleArea(bundleId) {
    [...this.#tiles]
      .filter(([, tile]) => bundleIdOf(tile) === bundleId)
      .forEach(([canvas]) => this.#enqueue(canvas));
  }

  #enqueue(canvas, onDrawn = () => {}) {
    if (!this.#queue.has(canvas)) this.#queue.set(canvas, onDrawn);
    if (this.#frameRequest === 0) this.#requestFrame();
  }

  #requestFrame() {
    this.#frameRequest = requestAnimationFrame(() => this.#drawFrame());
  }

  #drawFrame() {
    const deadline = performance.now() + FRAME_BUDGET_MS;
    while (this.#queue.size > 0 && performance.now() < deadline) {
      this.#drawNext();
    }
    this.#frameRequest = 0;
    if (this.#queue.size > 0) this.#requestFrame();
  }

  #drawNext() {
    const [canvas, onDrawn] = this.#queue.entries().next().value;
    this.#queue.delete(canvas);
    this.#draw(canvas);
    onDrawn();
  }

  #draw(canvas) {
    const tile = this.#tiles.get(canvas);
    this.#source.request(tile);
    paintTile({
      canvas,
      tile,
      pieces: this.#source.piecesFor(tile),
      theme: this.#theme,
    });
  }
}

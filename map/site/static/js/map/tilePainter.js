/** 바탕 지도의 캔버스 타일 한 장을 그린다 */
import { createStrokes } from './lineStyles.js';
import { LAYER, TILE_GRID } from './tileDecoder.js';

/** 타일 한 변의 CSS 픽셀 */
export const TILE_SIZE = 256;

/**
 * 지도 타일의 번호와 줌
 * @typedef {{ x: number, y: number, z: number }} Tile
 */

/**
 * 캔버스를 채울 자료 한 조각
 * @typedef {object} TilePiece
 * @property {Map<number, Path2D>} paths  레이어 번호별 경로
 * @property {Tile} source  자료가 담긴 타일
 * @property {Tile} area    이 조각으로 채울 구역. source 보다 좁으면 그만큼만 잘라 쓴다
 */

/** 캔버스 타일 위에서 다른 줌의 타일이 차지하는 정사각형. 단위는 캔버스 픽셀 */
const locateTile = (tile, canvasTile, canvasSize) => {
  const scale = 2 ** (canvasTile.z - tile.z);
  return {
    left: (tile.x * scale - canvasTile.x) * canvasSize,
    top: (tile.y * scale - canvasTile.y) * canvasSize,
    size: scale * canvasSize,
  };
};

const cropTo = (context, { left, top, size }) => {
  context.beginPath();
  context.rect(left, top, size, size);
  context.clip();
};

/** 타일 한 장을 그리는 작업. 단계마다 함께 쓰는 값을 묶어 둔다 */
class TilePainting {
  #context;

  #canvasSize;

  #zoom;

  #theme;

  #pieces;

  constructor({ canvas, tile, pieces, theme }) {
    this.#context = canvas.getContext('2d');
    this.#canvasSize = canvas.width;
    this.#zoom = tile.z;
    this.#theme = theme;
    this.#pieces = pieces.map(({ paths, source, area }) => ({
      paths,
      sourceSquare: locateTile(source, tile, canvas.width),
      areaSquare: locateTile(area, tile, canvas.width),
      isCropped: source.z < area.z,
    }));
  }

  paint() {
    this.#paintSea();
    this.#paintLand();
    this.#fillLayer(LAYER.WOOD, this.#theme.wood);
    this.#fillLayer(LAYER.WATER, this.#theme.sea);
    this.#strokeLines();
  }

  #paintSea() {
    this.#context.fillStyle = this.#theme.sea;
    this.#context.fillRect(0, 0, this.#canvasSize, this.#canvasSize);
  }

  /** 자료가 있는 구역을 모두 땅으로 칠한다. 조각 사이에 틈이 보이지 않게 조금 넓게 칠한다 */
  #paintLand() {
    this.#context.fillStyle = this.#theme.land;
    this.#pieces.forEach(({ areaSquare: { left, top, size } }) => {
      const paddedSize = Math.ceil(size) + 1;
      this.#context.fillRect(
        Math.floor(left),
        Math.floor(top),
        paddedSize,
        paddedSize,
      );
    });
  }

  #fillLayer(layer, color) {
    this.#context.fillStyle = color;
    this.#drawLayer(layer, (path) => this.#context.fill(path, 'evenodd'));
  }

  #strokeLines() {
    this.#context.lineCap = 'round';
    this.#context.lineJoin = 'round';
    createStrokes(this.#zoom).forEach((stroke) => this.#strokeLayer(stroke));
  }

  #strokeLayer({ layer, color, width, opacity, dash }) {
    const context = this.#context;
    context.strokeStyle = this.#theme[color];
    context.globalAlpha = opacity;
    this.#drawLayer(layer, (path, gridPerPixel) => {
      context.lineWidth = width * gridPerPixel;
      context.setLineDash(dash.map((length) => length * gridPerPixel));
      context.stroke(path);
    });
    context.globalAlpha = 1;
  }

  /**
   * 조각마다 좌표계를 자료의 격자에 맞추고 레이어 하나를 그린다.
   * @param {(path: Path2D, gridPerPixel: number) => void} draw  gridPerPixel 은 1 CSS 픽셀의 격자 수
   */
  #drawLayer(layer, draw) {
    const context = this.#context;
    const pixelRatio = this.#canvasSize / TILE_SIZE;
    this.#pieces
      .filter(({ paths }) => paths.has(layer))
      .forEach(({ paths, sourceSquare, areaSquare, isCropped }) => {
        const scale = sourceSquare.size / TILE_GRID;
        const { left, top } = sourceSquare;
        context.save();
        if (isCropped) cropTo(context, areaSquare);
        context.setTransform(scale, 0, 0, scale, left, top);
        draw(paths.get(layer), pixelRatio / scale);
        context.restore();
      });
  }
}

/**
 * 바다 위에 땅, 숲과 물, 선 순서로 쌓아 캔버스 타일 한 장을 그린다.
 * @param {object} options
 * @param {HTMLCanvasElement} options.canvas
 * @param {Tile} options.tile          캔버스가 나타내는 타일
 * @param {TilePiece[]} options.pieces
 * @param {object} options.theme       mapTheme.js 의 색
 */
export const paintTile = (options) => new TilePainting(options).paint();

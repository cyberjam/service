/**
 * 미리 만든 바탕 지도 타일을 캔버스 경로로 해석한다.
 * 타일은 정수 배열을 base64 로 인코딩한 문자열이다.
 *   레이어 수, (레이어 번호, 도형 수, (링 수, (점 수, (x 증분, y 증분)…)…)…)…
 * 정수는 varint(7비트 단위 가변 길이), 증분은 zigzag(음수를 양수로 변환) 형식이다.
 * 쓰는 쪽은 map/tools/base_map_tiles/encoding.py 다. 형식을 바꾸면 함께 고친다.
 */

/** 타일 한 변의 격자 수. 경로 좌표의 단위 */
export const TILE_GRID = 1024;

/** 자료에 적힌 레이어 번호 */
export const LAYER = {
  WATER: 0,
  WOOD: 1,
  RIVER: 2,
  PROVINCE_BOUNDARY: 3,
  DISTRICT_BOUNDARY: 4,
  TOWN_BOUNDARY: 5,
  RAIL: 6,
  TERTIARY_ROAD: 7,
  SECONDARY_ROAD: 8,
  PRIMARY_ROAD: 9,
  TRUNK_ROAD: 10,
  MOTORWAY: 11,
};

/** 면으로 칠하는 레이어. 나머지는 선이라 경로를 닫지 않는다 */
const AREA_LAYERS = [LAYER.WATER, LAYER.WOOD];

/** varint 한 바이트가 담는 값의 범위. 이 이상이면 다음 바이트로 이어진다 */
const VARINT_RANGE = 128;

/** 인코딩된 정수를 순서대로 읽는 함수를 만든다 */
const createReader = (base64) => {
  const bytes = atob(base64);
  let position = 0;

  const readUnsigned = () => {
    let value = 0;
    let scale = 1;
    let byte = 0;
    do {
      byte = bytes.charCodeAt(position);
      position += 1;
      value += (byte % VARINT_RANGE) * scale;
      scale *= VARINT_RANGE;
    } while (byte >= VARINT_RANGE);
    return value;
  };

  /** 0, 1, 2, 3, 4 는 각각 0, -1, 1, -2, 2 를 뜻한다 */
  const readSigned = () => {
    const value = readUnsigned();
    return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
  };

  return { readUnsigned, readSigned };
};

/** 읽은 값을 바로 경로에 더하므로 결과 배열을 만들지 않고 횟수만큼 실행한다 */
const repeat = (count, action) => {
  for (let index = 0; index < count; index += 1) action();
};

/** 점이 만 개가 넘는 타일도 있어 중간 배열을 만들지 않고 읽는 즉시 경로에 더한다 */
const traceRing = (reader, path) => {
  const pointCount = reader.readUnsigned();
  let x = 0;
  let y = 0;
  for (let index = 0; index < pointCount; index += 1) {
    x += reader.readSigned();
    y += reader.readSigned();
    if (index === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
};

const readLayer = (reader, createPath) => {
  const layer = reader.readUnsigned();
  const shapeCount = reader.readUnsigned();
  const isArea = AREA_LAYERS.includes(layer);
  const path = createPath();
  repeat(shapeCount, () => {
    repeat(reader.readUnsigned(), () => {
      traceRing(reader, path);
      if (isArea) path.closePath();
    });
  });
  return [layer, path];
};

/**
 * 타일 하나를 레이어별 경로로 변환한다.
 * @param {string} base64
 * @param {() => Path2D} [createPath]  Path2D 가 없는 환경에서 테스트할 때 바꿔 쓴다
 * @returns {Map<number, Path2D>} 레이어 번호별 경로
 */
export const decodeTile = (base64, createPath = () => new Path2D()) => {
  const reader = createReader(base64);
  const layerCount = reader.readUnsigned();
  return new Map(
    Array.from({ length: layerCount }, () => readLayer(reader, createPath)),
  );
};

/** 타일 묶음. 타일은 처음 쓸 때 해석하고 결과를 기억한다 */
export class TileSet {
  #encodedTiles;

  #decodedTiles = new Map();

  /** @param {Object<string, string>} encodedTiles  타일 이름별 base64 */
  constructor(encodedTiles) {
    this.#encodedTiles = encodedTiles;
  }

  /** 레이어 번호별 경로. 묶음에 없는 타일이면 undefined */
  get(name) {
    const encodedTile = this.#encodedTiles[name];
    if (encodedTile && !this.#decodedTiles.has(name)) {
      this.#decodedTiles.set(name, decodeTile(encodedTile));
    }
    return this.#decodedTiles.get(name);
  }
}

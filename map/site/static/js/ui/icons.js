const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const DEFAULT_SIZE = 24;

const FILLED = { fill: 'currentColor' };
const OUTLINED = {
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '2.4',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
};

/** 24x24 크기 기준의 SVG 경로 */
const ICONS = {
  paw: {
    path:
      'M12 12.2' +
      'c-3 0-5.6 2.6-5.6 5.1 0 1.7 1.3 2.7 2.9 2.7 1.1 0 1.8-.5 2.7-.5' +
      's1.6.5 2.7.5c1.6 0 2.9-1 2.9-2.7 0-2.5-2.6-5.1-5.6-5.1ZM5 9.2' +
      'c1.2 0 2.1 1.2 2.1 2.6S6.2 14.3 5 14.3s-2.1-1.1-2.1-2.5' +
      'S3.8 9.2 5 9.2Zm14 0c1.2 0 2.1 1.2 2.1 2.6' +
      's-.9 2.5-2.1 2.5-2.1-1.1-2.1-2.5.9-2.6 2.1-2.6ZM9 4' +
      'c1.2 0 2.2 1.3 2.2 2.9S10.2 9.8 9 9.8 6.8 8.5 6.8 6.9 7.8 4 9 4Z' +
      'm6 0c1.2 0 2.2 1.3 2.2 2.9S16.2 9.8 15 9.8s-2.2-1.3-2.2-2.9' +
      'S13.8 4 15 4Z',
    style: FILLED,
  },
  calendar: {
    path:
      'M7 5.5h10a3 3 0 0 1 3 3V17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8.5' +
      'a3 3 0 0 1 3-3ZM4 10.5h16M8.5 3.5v3.5M15.5 3.5v3.5',
    style: OUTLINED,
  },
  range: {
    path:
      'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z' +
      'M13.5 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
    style: OUTLINED,
  },
  features: {
    path:
      'M4 8h9M18 8h2M4 16h2M11 16h9' +
      'M18 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z' +
      'M11 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
    style: OUTLINED,
  },
  play: { path: 'M8 5.2v13.6L19 12 8 5.2Z', style: FILLED },
  pause: { path: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', style: FILLED },
  close: { path: 'M6 6l12 12M18 6 6 18', style: OUTLINED },
  down: { path: 'm7 10 5 5 5-5', style: OUTLINED },
  next: { path: 'm10 7 5 5-5 5', style: OUTLINED },
  prev: { path: 'm14 7-5 5 5 5', style: OUTLINED },
  zoomIn: {
    path:
      'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z' +
      'm-1.7 4.8 5.2 5.2M10.5 7.9v5.2M7.9 10.5h5.2',
    style: OUTLINED,
  },
};

const createSvgNode = (tag, attributes) => {
  const node = document.createElementNS(SVG_NAMESPACE, tag);
  Object.entries(attributes).forEach(([name, value]) =>
    node.setAttribute(name, value),
  );
  return node;
};

/** 장식용 아이콘. 뜻은 감싸는 버튼의 aria-label 로 전달한다 */
export const icon = (name, size = DEFAULT_SIZE) => {
  const { path, style } = ICONS[name];
  const svg = createSvgNode('svg', {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    'aria-hidden': 'true',
  });
  svg.append(createSvgNode('path', { d: path, ...style }));
  return svg;
};

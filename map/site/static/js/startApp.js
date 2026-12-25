import { App } from './app.js';
import {
  loadBaseData,
  loadBuildInfo,
  loadCoreRecords,
  loadMoreRecords,
  loadNearTiles,
} from './data/loader.js';
import { NoticeCatalog } from './domain/noticeCatalog.js';
import { RegionIndex } from './domain/regionIndex.js';
import { Metrics } from './state/metrics.js';
import { Store } from './state/store.js';

const loadNotices = async () => {
  const buildInfo = await loadBuildInfo();
  return { buildInfo, core: await loadCoreRecords(buildInfo) };
};

/** 자료를 하나 받을 때마다 진행 막대를 한 칸 채운다 */
const trackProgress = (requests) => {
  const progressBar = document.querySelector('#loading progress');
  progressBar.max = requests.length;
  return Promise.all(
    requests.map(async (request) => {
      const result = await request;
      progressBar.value += 1;
      return result;
    }),
  );
};

const loadAll = async () => {
  const [{ buildInfo, core }, labels, far, regions] = await trackProgress([
    loadNotices(),
    loadBaseData('labels.json'),
    loadBaseData('far.json'),
    loadBaseData('regions.json'),
  ]);
  return { buildInfo, core, labels, far, regions };
};

const createApp = ({ buildInfo, core, labels, far, regions }) =>
  new App({
    store: new Store(),
    catalog: new NoticeCatalog({
      core,
      regionIndex: new RegionIndex(labels, regions.districts),
      loadMoreRecords: () => loadMoreRecords(buildInfo),
    }),
    buildInfo,
    metrics: new Metrics({
      siteCode: buildInfo.goatcounterCode,
      search: window.location.search,
    }),
    baseMap: { labels, far, regions, loadNear: loadNearTiles },
  });

/** 자료를 받아 화면을 만들고 로딩 화면을 닫는다 */
export const startApp = async () => {
  const app = createApp(await loadAll());
  document.getElementById('loading').hidden = true;
  app.start();
  return app;
};

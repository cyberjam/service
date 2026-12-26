/** 지도의 확대·축소 버튼 */
import { JsonStorage } from '../state/jsonStorage.js';

const PINCH_HINT = '두 손가락으로도 확대·축소돼요';
const HINT_STORAGE_KEY = 'danyang-map-pinch-hint-v1';

const isTouchScreen = () => window.matchMedia('(pointer: coarse)').matches;

export class ZoomButtons {
  #app;

  #hintStorage = new JsonStorage(HINT_STORAGE_KEY);

  #hasHinted = this.#hintStorage.read() !== null;

  constructor(app) {
    this.#app = app;
    this.#connect('zoom-in', () => app.mapView.zoomIn());
    this.#connect('zoom-out', () => app.mapView.zoomOut());
  }

  /** 재생 중에 확대하면 핀이 계속 바뀌어 보던 곳을 놓치므로 재생을 멈춘다 */
  #connect(id, zoom) {
    document.getElementById(id).addEventListener('click', () => {
      this.#app.replay.pause();
      zoom();
      this.#hintPinch();
    });
  }

  /** 버튼으로 확대하는 사용자에게 한 번만 알린다. 되돌리기 같은 다른 알림은 가리지 않는다 */
  #hintPinch() {
    if (this.#hasHinted || !isTouchScreen() || this.#app.isToastOpen) return;
    this.#app.toast(PINCH_HINT);
    this.#hasHinted = true;
    this.#hintStorage.write(true);
  }
}

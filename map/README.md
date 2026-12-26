# 구해줘 댕냥쓰 지도

전국 보호소가 등록한 유기동물 공고를 보호소가 아닌 발견 위치에 표시하는 무료 지도입니다.
반려동물을 잃어버린 사용자가 실종 위치 주변에서 발견된 동물을 찾는 데 씁니다.

배포 주소: https://cyberjam.github.io/service/

농림축산검역본부나 보호소가 운영하지 않는 비공식 서비스입니다. 공고의 최종 내용은 [국가동물보호정보시스템](https://www.animal.go.kr)이나 해당 보호소에서 확인해야 합니다.

## 구조

서버 없이 GitHub Actions 가 공고를 수집해 정적 사이트를 만들고 GitHub Pages 에 배포합니다. 이 저장소의 `client/`, `server/` 와 코드를 공유하지 않습니다.

```
.github/workflows/map.yml         테스트, 수집과 빌드, 배포
.github/workflows/map-timer.yml   2시간마다 map 을 실행하는 타이머
map/
  pipeline/                 수집부터 점검까지의 파이썬 패키지와 테스트
    screening/              검수 규칙
    geocoding/              위치 찾기 규칙
    models/                 얼굴 검출·분류 모델
  ref/                      지오코딩 기준 자료
  tools/                    기준 자료, 지도 바탕, 얼굴 분류 모델을 다시 만드는 도구
  site/                     화면. index.html, 홈 화면에 추가할 때 쓰는 manifest.webmanifest 와 아이콘,
                            static/(js, css, base 지도 바탕, vendor)
  tests/unit, tests/e2e     화면 코드의 단위 테스트와 브라우저 테스트
  dist/, .cache/            빌드 결과, 사진과 이전 빌드(저장소에 올리지 않음)
```

`python -m pipeline.run` 의 처리 순서

| 단계 | 모듈 | 역할 |
|---|---|---|
| 수집 | `public_api` | 최근 30일 공고와 보호소 목록을 받는다 |
| 숨김 | `hidden_notices` | 숨김 요청을 받은 공고를 뺀다 |
| 검수 | `rules`, `screening/` | 소유자가 확인된 공고를 제외하고 개인정보를 지운다 |
| 지오코딩 | `geocode`, `geocoding/` | 발견 장소 문구를 좌표와 오차 반경으로 바꾼다 |
| 사진 | `photos`, `faces` | 사진을 줄이고 사람 얼굴을 가린다. 처리한 사진은 다음 실행에서 다시 쓴다 |
| 빌드 | `notices`, `site_builder` | 화면이 읽을 JSON 과 `dist/` 를 만든다 |
| 점검 | `checks` | 공고 급감, 개인정보, 인증키 노출, 용량을 검사한다. 문제가 있으면 배포하지 않는다 |

화면은 `build.json` 에서 현재 자료의 위치를 확인하고 `core.json`(보호 중인 공고), `more.json`(보호 종료 공고, 보호소 목록) 순서로 받습니다.

## 최초 설정

1. Settings > General > Features 에서 Issues 를 켭니다. 지도의 문의와 삭제 요청 링크가 이 페이지로 연결됩니다. Issues 는 GitHub 계정이 있어야 쓸 수 있으므로, 계정 없이 쓸 수 있는 설문 폼을 만들어 아래의 `CONTACT_URL` 로 등록하는 편이 좋습니다.
2. 공공데이터포털에서 [구조동물 조회 서비스](https://www.data.go.kr/data/15098931/openapi.do)와 [동물보호센터 정보 조회서비스](https://www.data.go.kr/data/15098915/openapi.do)를 활용신청하고, 받은 인증키를 저장소 Settings > Secrets and variables > Actions > Secrets 에 `DATA_GO_KR_KEY` 로 등록합니다. Encoding 키와 Decoding 키 모두 사용할 수 있습니다.
3. Settings > Pages > Build and deployment > Source 를 GitHub Actions 로 바꿉니다.
4. Actions 탭 > map 에서 Enable workflow 버튼이 보이면 누릅니다. 포크한 저장소는 예약 실행이 기본으로 꺼져 있습니다.
5. Settings > Environments > New environment 에 `map-timer` 를 입력하고 Configure environment 를 누릅니다. Wait timer 를 선택해 120 을 입력하고 Save protection rules 를 누릅니다. 이 시간(분)마다 공고를 갱신합니다.
6. Actions 탭 > map 에서 Run workflow 로 수동 실행합니다. Actions 탭 > map-timer 에 대기 중(Waiting)인 실행이 보이면 설정이 완료된 것이며, 이후에는 자동으로 갱신됩니다.

인증키를 등록하기 전에는 실행이 실패하지 않고 배포만 건너뜁니다. 첫 실행에서 시간 한도(25분) 안에 받지 못한 사진은 다음 실행에서 이어 받습니다.

Settings > Secrets and variables > Actions > Variables 에 등록하는 선택 항목

| 이름 | 용도 | 등록하지 않으면 |
|---|---|---|
| `GOATCOUNTER_CODE` | GoatCounter 방문 통계 | 통계를 수집하지 않음 |
| `CONTACT_URL` | 문의와 공고 숨김 요청을 받을 주소 | 이 저장소의 Issues |
| `WINDOW_DAYS` | 수집 기간(일) | 30 |
| `KEEP_SCHEDULE_ALIVE` | 예약 실행 자동 유지. [주의 사항](#예약-실행이-꺼지는-경우) 확인 후 `true` | 사용하지 않음 |

## 로컬 실행

인증키 없이 가상 공고로 화면을 확인할 수 있습니다. 파이썬 3.12가 필요합니다.

```bash
cd map
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
python -m pipeline.sample        # 가상 공고 60건 안팎으로 dist/ 생성
python -m http.server -d dist    # http://localhost:8000
```

화면은 `site/` 가 아니라 복사본인 `dist/` 에서 열립니다. 화면 코드를 고치면 `python -m pipeline.sample` 을 다시 실행합니다.

실제 공고는 환경 변수 `DATA_GO_KR_KEY` 를 지정하고 `python -m pipeline.run` 으로 받습니다.

## 테스트

Node.js 22 이상이 필요합니다. 브라우저 테스트는 실행할 때마다 예시 사이트를 새로 만들어 사용합니다.

```bash
ruff check && ruff format --check
python -m pytest
npm ci
npm run lint                       # ESLint, Prettier
npm test                           # 단위 테스트
npx playwright install chromium    # 처음 한 번
npm run test:e2e                   # 브라우저 테스트
```

## 운영

### 갱신 주기

매일 07~21시(한국 시간)에 약 2시간마다 갱신합니다. `map` 이 실행될 때마다 `map-timer` 가 시작되고, 120분이 지나면 `map` 을 다시 실행합니다. 밤에는 `map` 대신 타이머만 다시 시작합니다.

`map` 의 예약 실행(`schedule`)은 타이머가 중단됐을 때의 보조입니다. GitHub 의 예약 실행은 몇 시간씩 늦어 주기를 맞출 수 없습니다([2026년 11~12월 측정 자료](https://dev.to/nsakenov/how-late-do-github-actions-cron-jobs-run-320c)의 중앙값 8시간 이상).

`dev` 브랜치의 `map/` 이 바뀌면 테스트 후 바로 배포하고, PR 은 테스트만 합니다.

자동 갱신과 수동 실행은 화면 테스트만 건너뜁니다. 화면 테스트가 실패한 커밋을 `dev` 에 두면 다음 갱신에서 배포되므로 바로 고치거나 되돌립니다.

간격은 `map-timer` 환경의 Wait timer(60분 이상)로, 시간대는 `.github/workflows/map-timer.yml` 의 `FIRST_HOUR` 와 `LAST_HOUR` 로 바꿉니다. 이때 `site/static/js/config.js` 의 `REFRESH_SCHEDULE` 도 함께 고칩니다. 화면의 안내 문구와 '갱신 지연' 기준을 이 값으로 계산하며, 시간대가 다르면 단위 테스트가 실패합니다.

### 자동 갱신이 중단된 경우

Actions 탭 > map-timer 에 대기 중(Waiting)인 실행이 있으면 타이머는 정상입니다. 그래도 지도에 '갱신 지연'이 표시되면 [실패 시 확인할 곳](#실패-시-확인할-곳)을 봅니다.

대기 중인 실행이 없으면 Actions 탭 > map 에서 Run workflow 를 누릅니다. 공고를 갱신하고 타이머도 다시 시작합니다. 그래도 없으면 map-timer 의 실패한 실행에서 오류를 확인합니다.

자동 갱신을 직접 중단하려면 Actions 탭 > map 의 ⋯ 메뉴에서 Disable workflow 를 누릅니다. 재개할 때는 Enable workflow 를 누르고 Run workflow 로 실행합니다.

### 실패 시 확인할 곳

타이머가 시작한 실행은 실패해도 메일이 오지 않습니다. 문제가 계속되면 하루 한두 번 시작되는 예약 실행도 실패하며, 이때 GitHub 가 워크플로를 마지막으로 켠 사용자에게 메일을 보냅니다. 개인 설정 Notifications > System > Actions 에서 Email 과 Only notify for failed workflows 를 선택해 두세요. 예약 실행이 실패했는데도 메일이 오지 않으면 Actions 탭 > map 에서 Disable workflow 후 Enable workflow 로 다시 켭니다.

Actions 탭 > map > 실패한 실행에서 작업별 로그를 확인합니다. 공고 건수와 단계별 소요 시간은 실행 요약에 남습니다. 실패해도 마지막으로 배포한 사이트는 유지됩니다.

수집과 빌드 작업이 여러 개인 것은 공공데이터 서버가 일부 IP 의 연결을 막기 때문입니다. 연결되는 실행 서버 한 대가 빌드하면 나머지는 바로 끝납니다.

| 실패한 작업 | 확인할 내용 |
|---|---|
| 테스트 | 실패한 단계의 로그. 화면 테스트는 실행 화면 아래의 Artifacts > test-results |
| 수집과 빌드 | 공고 수집과 사이트 빌드 단계의 마지막 메시지(API 오류, 점검에서 찾은 문제). API 연결 실패는 IP 차단이나 서버 장애 때문이며 대개 다음 갱신에서 해결된다. 공고가 실제로 크게 줄어 점검에 막혔으면 Run workflow 에서 '공고가 크게 줄었어도 배포'를 선택한다 |
| 배포 | Settings > Pages > Source 가 GitHub Actions 인지 |

다시 실행할 때는 Run workflow 를 사용합니다. Re-run all jobs 는 이미 빌드한 사이트가 있으면 공고를 새로 수집하지 않고 그 사이트를 다시 배포합니다.

### 공고 숨김 요청

`pipeline/hidden_notices.txt` 에 공고번호나 공고 id(15자리 숫자)를 한 줄에 하나씩 추가해 `dev` 에 반영합니다. 목록과 커밋 이력이 모두 공개되므로 숨기는 이유와 요청자의 정보는 커밋 메시지에도 적지 않습니다.

반영하면 바로 배포가 시작되고, 사이트에 남아 있던 사진과 이전 자료에서도 함께 지워집니다. 반영 여부는 실행 요약의 '요청에 따른 숨김' 건수로 확인합니다.

공식 사이트에서 이미 내려간 공고는 공고번호로 찾을 수 없으므로 id 로 적습니다. id 는 카드의 '현재 상태 확인' 링크 주소 끝에 있습니다. 지도에서도 이미 내려가 id 를 확인할 수 없는 공고는 남은 사진이 이틀 안에 자동으로 삭제됩니다.

### 위치나 문구가 잘못된 공고

발견 장소의 위치가 이상하면 관할 기관과 발견 장소를 넣어 어떤 근거로 찾았는지 확인합니다. 규칙은 `pipeline/geocoding/` 에 있습니다.

```bash
python -m pipeline.geocode '경기도 수원시 장안구' '정자동 놀이터 옆 풀숲'
# 정자동 (읍면동 중심), 오차 1.17km
```

잘못 제외됐거나 개인정보가 남은 공고는 특이사항과 발견 장소를 넣어 어느 규칙에 맞았는지 확인합니다. 규칙은 `pipeline/screening/` 에 있고, 주민처럼 사람을 가리키는 말은 `matching.py` 의 `KEEPER_WORDS` 에 추가합니다.

```bash
python -m pipeline.rules '주민이 임시보호중. 순함' '예시리 12'
# 판정: 표시
# 발견 장소: 예시리
# 특이사항: 순함
# - 발견 장소에서 지움: home '주민이 임시보호'
# - 특이사항에서 지움: finder '주민이 임시보호'
```

근거에는 규칙의 이름과 실제로 맞은 부분이 나옵니다. 이름이 같은 규칙이 여럿이면 맞은 부분으로 구별합니다. 공고 하나만 보므로, 소유자가 맡긴 동물과 함께 입소해 제외된 어미·새끼는 '표시'로 나옵니다.

규칙을 고칠 때는 잡아야 할 문구(`catches`)와 잡지 말아야 할 문구(`ignores`)를 함께 적습니다. 테스트가 이를 그대로 확인합니다. 공개 저장소이므로 공고 원문은 옮기지 않고 지어낸 문구만 적습니다.

사진 속 글자(촬영 앱이 찍은 주소·좌표·시각)는 검수하지 않습니다. 문제가 있는 공고는 [숨김 요청](#공고-숨김-요청)으로 처리합니다.

소유자의 사정이 드러날 수 있어, 제외한 공고의 번호와 이유는 실행 로그에 남기지 않습니다.

### 행정구역 개편

시·도나 시·군·구가 바뀌면 기준 자료를 다시 만들어야 합니다. 순서는 [tools/README.md](tools/README.md#행정구역-개편)에 있습니다.

### 인증키 교체

공공데이터포털에서 인증키를 재발급하고 `DATA_GO_KR_KEY` 의 값을 바꾼 뒤 Run workflow 로 확인합니다. 코드는 바꾸지 않습니다.

### 예약 실행이 꺼지는 경우

공개 저장소에 60일 동안 커밋 같은 활동이 없으면 GitHub 가 예약 실행이 있는 `map` 을 끄며, 자동 갱신이 모두 중단됩니다. 꺼지기 전에 안내 메일을 받으면 Actions 탭 > map 에서 Continue running workflow 를 누릅니다. 이미 꺼졌으면 Enable workflow 를 누르고 Run workflow 로 실행합니다.

`KEEP_SCHEDULE_ALIVE` 를 `true` 로 등록하면 실행할 때마다 활성화 API 를 자동으로 호출합니다. 다음 두 가지 때문에 기본으로 켜지 않았습니다.

- GitHub 문서에는 이 호출이 60일 계산을 되돌린다는 내용이 없습니다.
- 같은 기능의 공개 도구 `gautamkrishnar/keepalive-workflow` 를 GitHub 가 약관 위반으로 차단했습니다.

## 코드 원칙

마틴 파울러 『리팩터링』 2판을 기준으로 읽기 쉽고 고치기 쉬운 코드를 유지합니다.

| 원칙 | 근거 |
|---|---|
| 이름만으로 뜻이 통하게 쓴다. 줄임말과 한 글자 이름은 쓰지 않는다(좌표 x, y 제외) | 기이한 이름 |
| 함수는 한 가지 일만 한다. 30줄, 인수 3개를 넘기지 않는다 | 함수 추출하기, 매개변수 객체 만들기 |
| 복잡한 조건은 이름 있는 함수로 분리하고, 중첩 대신 일찍 반환한다 | 조건문 분해하기, 중첩 조건문을 보호 구문으로 바꾸기 |
| 조회와 변경을 분리하고 전역 가변 데이터를 두지 않는다 | 질의 함수와 변경 함수 분리하기, 변수 캡슐화하기 |
| 계산은 순수 함수로 두고 단위 테스트를 붙인다. 화면 표시와 섞지 않는다 | 단계 쪼개기 |
| 의미 있는 값은 상수로, 반복되는 분기는 조회 표나 다형성으로 바꾼다 | 매직 리터럴 바꾸기, 조건부 로직을 다형성으로 바꾸기 |
| 중복 코드와 쓰지 않는 코드를 남기지 않는다 | 중복 코드, 죽은 코드 제거하기 |
| 주석에는 이유만 적는다 | 주석 |

형식은 도구가 검사합니다. 자바스크립트는 ESLint(airbnb-base, 함수 30줄과 인수 3개 제한)와 Prettier, 파이썬은 ruff 를 사용합니다.

## 데이터 출처와 라이선스

| 출처 | 용도 | 이용 조건 |
|---|---|---|
| 공공데이터포털 [구조동물 조회 서비스](https://www.data.go.kr/data/15098931/openapi.do), [동물보호센터 정보 조회서비스](https://www.data.go.kr/data/15098915/openapi.do)(농림축산검역본부) | 공고, 보호소 | 이용허락범위 제한 없음 |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | 지도 바탕, 지명 | ODbL. 출처와 ODbL 표시. 작은 화면에서는 [지침](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)에 따라 5초 뒤 구석의 © 로 접는다 |
| [OpenMapTiles](https://openmaptiles.org) ([OpenFreeMap](https://openfreemap.org) 에서 받은 타일) | 지도 바탕 | 화면에 OpenMapTiles 표시. OpenFreeMap 이 안내하는 MapLibre 처럼 작은 화면에서는 접는다 |
| [Overture Maps](https://docs.overturemaps.org/attribution/) | 지오코딩 참조 자료, 지명 | 도로·시설·마을은 ODbL(마을 일부 CC BY 4.0). 상호는 제공자별로 CDLA Permissive 2.0, Apache 2.0, CC0 |
| 통계청 SGIS, [vuski/admdongkor](https://github.com/vuski/admdongkor) | 행정구역 이름과 위치 | 공공누리 제1유형, CC BY 4.0. 두 출처 모두 표시 |
| [Leaflet](https://leafletjs.com) 1.9.4 | 지도 조작 | BSD 2-Clause |
| [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) | 사람 얼굴 후보 검출 | MIT |
| [MobileNetV4](https://huggingface.co/timm/mobilenetv4_conv_small_050.e3000_r224_in1k)(timm) | 사람과 동물 얼굴을 구분하는 분류 모델의 사전학습 모델 | Apache 2.0 |
| [FairFace](https://github.com/joojs/fairface) | 위 분류 모델의 학습 자료. 상세 내용은 `pipeline/models/LICENSE.txt` | CC BY 4.0 |

# 기준 자료를 다시 만드는 도구

저장소에 들어 있는 기준 자료를 공개 원자료에서 다시 만듭니다. 매일 실행되는 파이프라인은 결과 파일만 읽습니다. 행정구역이 개편되거나 도로, 역, 시설이 많이 바뀌었을 때 직접 실행합니다.

| 도구 | 만드는 파일 | 내용 |
|---|---|---|
| `geocoding_reference` | `ref/` | 지오코딩 기준 데이터. 발견 장소 문구를 좌표로 바꿀 때 조회하는 지명, 도로, 주소, 시설 |
| `base_map_tiles` | `site/static/base/far.json`, `near/` | 지도 바탕의 물, 숲, 도로, 철도, 행정구역 경계. `near/` 에는 역과 마을 이름도 있다 |
| `place_names` | `site/static/base/labels.json`, `places.json`, `regions.json` | 행정구역의 지도 글자, 실종 위치 검색에 쓰는 지명, 시·군·구 목록 |
| `train_face_classifier` | `pipeline/models/human_face_classifier.onnx` | 사람 얼굴 분류 모델. 준비와 실행 방법은 파일 첫머리에 있다 |

아래 내용은 `train_face_classifier` 를 뺀 세 도구에 해당합니다. 세 도구는 다음 모듈을 함께 씁니다.

| 모듈 | 역할 |
|---|---|
| `sources.py` | 행정구역 경계와 Overture 자료의 배포본, 받을 범위와 열 |
| `downloads.py` | 파일을 한 번만 받아 보관 |
| `areas.py` | 지점이 있는 구역과 구역의 중심 계산 |
| `command_line.py` | 원자료 폴더와 결과 폴더를 지정하는 명령줄 인수 |

## 실행

파이썬 3.12가 필요합니다.

```bash
cd map
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r tools/requirements.txt -r requirements-dev.txt

python -m tools.geocoding_reference ~/map-sources
python -m tools.base_map_tiles ~/map-sources
python -m tools.place_names ~/map-sources
```

- `~/map-sources` 는 원자료(약 140MB)를 받아 둘 폴더입니다. 저장소 밖에 둡니다. 이미 받은 파일은 다시 받지 않으므로, `sources.py` 의 열이나 조건을 고쳤으면 그 파일을 지우고 실행합니다.
- 처음에는 내려받기를 포함해 세 도구에 5분 안팎이 걸립니다.
- `place_names` 는 `near/` 의 파일 목록을 `regions.json` 에 적으므로 `base_map_tiles` 다음에 실행합니다.
- 결과는 저장소의 파일을 덮어씁니다. 다른 폴더에 쓰려면 `--output` 을 지정합니다. `base_map_tiles` 와 `place_names` 에는 같은 폴더를 지정합니다.

## 원자료

| 원자료 | 내용 | 최신 배포본을 확인하는 곳 |
|---|---|---|
| [admdongkor](https://github.com/vuski/admdongkor) | 행정구역 경계 | README 의 '파일 버젼' 목록. `ver20261001` 의 날짜가 기준일 |
| [Overture Maps](https://docs.overturemaps.org/release-calendar/) | 역, 마을, 도로, 시설, 상호 | Releases 페이지의 Current release |
| [OpenFreeMap](https://openfreemap.org) | 지도 바탕 타일 | 지정하지 않아도 최신 배포본을 받는다 |

새 배포본으로 만들 때는 `sources.py` 의 `BOUNDARY_VERSION` 과 `OVERTURE_RELEASE` 를 고치고 결과와 함께 커밋합니다. 저장소의 자료를 어느 배포본으로 만들었는지 이 두 값으로 알 수 있습니다. `ref/README.md` 에 적은 배포본, 건수, 제공자별 라이선스도 함께 확인합니다.

Overture 는 배포본을 60일만 보관하므로 지난 배포본은 다시 받을 수 없습니다.

출처 표시와 이용 조건은 [map/README.md](../README.md#데이터-출처와-라이선스)에 있습니다.

## 확인

```bash
python -m pytest
npm test                                                      # Node.js 22 이상
python -m pipeline.sample && python -m http.server -d dist    # http://localhost:8000
```

- 지오코딩 테스트(`pipeline/tests/test_geocode.py`)와 지명 검색 테스트(`tests/unit/placeSearch.test.js`)는 다시 만든 자료를 그대로 사용합니다. 지명이 바뀌어 실패하면 결과가 맞는지 확인하고 테스트의 기대값을 고칩니다.
- 화면에서 지도 바탕, 지도 글자, 실종 위치 검색을 확인합니다.
- `git diff --stat` 으로 바뀐 양을 확인합니다. 배포본만 바꿨는데 대부분이 바뀌거나 크게 줄었으면 원자료의 형식이 바뀐 것일 수 있습니다.

## 행정구역 개편

읍·면·동만 바뀌었으면 자료를 다시 만드는 것으로 끝납니다. 시·도나 시·군·구가 바뀌었으면 이름을 적어 둔 표도 고쳐야 합니다.

### 1. 개편 내용 확인

admdongkor README 의 '파일 버젼' 목록에서 `BOUNDARY_VERSION` 뒤에 추가된 항목을 읽습니다. 분할, 통합, 이름 변경이 기준일별로 적혀 있습니다.

경계 자료는 몇 달에 한 번 나오므로 시행일보다 늦을 수 있습니다. 그동안 지오코딩은 처음 보는 관할 이름을 이름이 같은 시·군·구나 발견 장소에 적힌 지명으로 찾습니다. 그래도 알 수 없는 공고는 지도에서 제외하고 실행 로그에 경고를 남깁니다.

### 2. 시·도 표 수정

시·도의 이름이 바뀌거나 통합됐을 때만 고칩니다.

| 파일 | 이름 | 고칠 내용 |
|---|---|---|
| `tools/place_names/regions.py` | `SHORT_PROVINCES` | 새 시·도와 줄인 이름. 빠뜨리면 `base_map_tiles` 와 `place_names` 가 오류로 멈춘다 |
| | `SEARCHABLE_PROVINCES` | 전체를 하나의 지명으로 검색할 수 있는 시·도 |
| `site/static/js/domain/korean.js` | `shortenRegion` | 공고의 관할 이름도 `SHORT_PROVINCES` 와 똑같이 줄인다. 다르면 관할 공고와 보호소를 찾지 못한다 |
| `site/static/js/domain/placeAliases.js` | `PROVINCE_NAMES` | 줄인 이름마다 검색창에 입력할 수 있는 새 이름과 옛 이름 |
| `pipeline/geocoding/regions.py` | `FORMER_PROVINCES` | 옛 이름과 새 이름. 발견 장소에는 옛 이름을 적는 보호소가 있다 |
| | `PROVINCE_KIND` | '특별자치도'처럼 시·도 이름에 붙는 말이 새로 생겼을 때 추가한다 |
| `pipeline/sample.py` | `Town` 목록 | 예시 공고의 관할 이름 |

광역시가 도와 통합되면 시 전체를 가리키는 지명이 없어집니다. 옛 광주광역시는 '전남광주 광주'라는 이름을 따로 만들어 계속 검색되게 했습니다. 이 이름과 소속 자치구는 `tools/place_names/regions.py` 의 `FORMER_CITIES` 와 `site/static/js/domain/gwangju.js` 에 똑같이 적습니다. 다른 광역시가 통합돼도 같은 방법을 씁니다.

### 3. 자료 다시 만들기

`sources.py` 의 `BOUNDARY_VERSION` 과 `OVERTURE_RELEASE` 를 고치고 세 도구를 차례로 실행합니다. `place_names` 는 덮어쓸 `regions.json` 과 비교해 없어진 시·군·구와 새로 생긴 시·군·구를 출력합니다. 다시 실행하면 이미 바뀐 파일과 비교하므로 처음 출력한 목록을 남겨 둡니다. 표와 자료는 한 PR 에서 함께 바꿉니다. 이름이 어긋나면 `tests/unit/regionTables.test.js` 가 실패합니다.

### 4. 시·군·구 별칭 수정

없어진 시·군·구를 `site/static/js/domain/placeAliases.js` 의 `REORGANIZED_DISTRICTS` 에 추가하고 `successors` 에 새 시·군·구를 적습니다. 옛 이름으로 검색한 사용자에게 새 이름을 안내하는 표입니다. 이미 있던 항목의 `successors` 가 없어졌으면 함께 고칩니다.

다음은 자동으로 처리되므로 넣지 않습니다.

- 소속 시·도의 이름만 바뀐 시·군·구: `PROVINCE_NAMES` 에 적은 옛 이름으로 찾습니다.
- 일반구만 생기거나 없어진 시: '경기 화성시'처럼 시 전체를 가리키는 지명은 그대로 남습니다.

세종이나 제주처럼 관할이 시·도로만 적히는 곳의 시·군·구 수가 바뀌었으면 `pipeline/geocoding/jurisdiction.py` 의 `FEW_DISTRICTS` 를 확인합니다. 값을 고쳤으면 `geocoding_reference` 를 다시 실행합니다.

### 5. 확인

위의 [확인](#확인) 절차에 더해 다음을 확인합니다.

- 새 이름과 옛 이름으로 모두 검색되는지 확인합니다.
- 배포한 뒤 새 시·군·구를 검색해 관할 공고와 보호소가 나오는지 확인합니다. 나오지 않으면 `core.json` 의 `district` 가 아직 옛 이름인지 봅니다. 공고의 관할 이름은 국가동물보호정보시스템이 따로 바꿉니다.

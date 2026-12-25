# 지오코딩 기준 데이터

`pipeline/geocode.py` 가 발견 장소 문구를 좌표로 바꿀 때 읽는 자료입니다. `tools/geocoding_reference` 로 만들며 파일을 직접 고치지 않습니다.

## 파일

| 파일 | 내용 | 원자료 |
|---|---|---|
| `districts.json` | 시군구 256곳의 코드, 이름, 시·도, 넓이(㎡), 중심. `jointCenters` 는 여러 구를 합친 영역의 중심 | 행정구역 경계 |
| `towns.parquet` | 읍면동 3,559곳의 코드, 이름, 넓이, 중심, 경계선 | 행정구역 경계 |
| `roads.parquet` | 도로 구간의 중간 지점, 길이(m), 읍면동 코드 | Overture 도로 |
| `addresses.parquet` | 도로명주소의 건물번호와 위치 | Overture 상호의 주소 |
| `lots.parquet` | 동·리의 지번과 위치 | Overture 상호의 주소 |
| `villages.parquet` | 리·마을·법정동의 위치, 읍면동 코드(모르면 -1) | Overture 지명, 상호의 주소 |
| `facilities.parquet` | 시설·상호, 청사, 터널의 위치 | Overture 상호, 시설, 토지 이용, 도로 |

- 좌표 `x`(경도), `y`(위도)는 10만을 곱한 정수입니다. `towns.parquet` 의 `border_x`, `border_y` 는 중심에서 떨어진 거리이고, `ring_sizes` 는 고리마다 점의 수입니다.
- `roads` 부터 `facilities` 까지는 (시군구 코드, 이름)마다 한 행이고 지점 목록이 배열로 들어 있습니다. 이름은 공백과 기호를 뺀 형태이며, 두 값의 순서로 정렬돼 있어야 조회할 수 있습니다.

## 원자료에서 바꾼 것

- 행정구역마다 중심을 구하고, 경계선의 좌표를 소수 5자리(약 1m)로 줄였습니다.
- 상호의 주소에서 건물번호와 지번만 뽑았습니다. 상호의 전화번호와 홈페이지는 읽지 않으며, 이름에 전화번호 형태의 숫자가 있는 상호는 뺍니다.
- 서로 다른 주소가 6개 이상 몰린 좌표를 뺐습니다. 건물번호 12,133건, 지번 4,028건입니다.
- 도로선이나 이웃 번호에서 혼자 멀리 떨어진 주소를 뺐습니다. 건물번호 163,719건 중 4,535건, 지번 156,194건 중 630건입니다.
- 시·군·구청이 여러 곳에 찍혀 있으면, 청사 이름이 든 정류장과 상가가 모인 곳으로 정했습니다.
- 터널은 1km 안의 이웃 시군구에서도 찾을 수 있게 넣었습니다.

## 다시 만들기

행정구역이 개편되거나 새 도로가 늘었을 때 [tools/README.md](../tools/README.md) 의 절차로 다시 만듭니다. 내려받기를 포함해 2분 안팎이 걸립니다.

현재 파일은 Overture `2026-12-16.0`, 행정구역 `20261001` 로 만들었습니다. 같은 원자료로 다시 만들면 같은 파일이 나옵니다.

## 출처와 라이선스

`districts.json`, `towns.parquet` 은 CC BY 4.0 입니다. 나머지는 OpenStreetMap 자료가 섞인 파생 데이터베이스로 보고 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 으로 제공합니다. 다시 배포할 때는 아래 표기를 유지합니다.

> © OpenStreetMap contributors, Overture Maps Foundation

> 본 데이터는 통계청 통계지리정보서비스(SGIS, https://sgis.kostat.go.kr)에서 공공누리 제1유형으로 개방한 행정동 경계를 가공한 것이며(가공: vuski/admdongkor, https://github.com/vuski/admdongkor), CC BY 4.0으로 배포됩니다.

Overture 배포본에서 국내 자료의 `sources` 항목을 집계한 결과입니다. 한 지점에 제공자가 여럿일 수 있습니다.

| Overture 자료 | 제공자와 라이선스 |
|---|---|
| 도로, 시설, 토지 이용 | OpenStreetMap(ODbL 1.0) |
| 지명 | OpenStreetMap(ODbL 1.0), Esri Community Maps(CC BY 4.0) |
| 상호 | Overture, Meta, Microsoft, Uberall, PinMeTo, DAC, OpenTravel(CDLA Permissive 2.0), Foursquare(Apache 2.0, [고지와 라이선스 전문](FOURSQUARE_NOTICE.txt)), AllThePlaces(CC0 1.0) |

### 확인한 것

- 위 표는 배포본 `2026-12-16.0` 의 파일에 적힌 값입니다. 표기 문구는 [Overture 의 안내](https://docs.overturemaps.org/attribution/)와 admdongkor 의 README 를 따랐습니다.
- 행정구역 경계의 라이선스와 원출처는 admdongkor 의 README 에서 확인했습니다.

### 확인되지 않은 것

- 여러 라이선스의 자료를 합친 파일을 ODbL 로 제공하는 것이 충분한지는 법률 검토를 받지 않았습니다.
- 행정구역 경계가 통계청 원본과 같은지는 대조하지 않았습니다. admdongkor 가 선을 단순화한 판을 썼습니다.
- 상호의 이름과 위치가 최신인지는 확인하지 않았습니다. 폐업하거나 이전한 곳이 섞여 있습니다.

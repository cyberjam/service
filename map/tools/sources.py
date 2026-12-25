"""원자료를 읽는다. 행정구역 경계는 admdongkor, 지점과 도로는 Overture Maps 의 자료다."""

from dataclasses import dataclass
from functools import partial
from pathlib import Path

import duckdb
import geopandas as gpd
import pandas as pd

from tools.downloads import Downloads

BOUNDARY_VERSION = "20261001"
BOUNDARY_URL = (
    "https://raw.githubusercontent.com/vuski/admdongkor/master/parquet/simplified/"
    "{level}_{version}_light.parquet"
)

# Overture 는 배포본을 60일만 보관한다. 다시 만들 때는 최신 배포본을 적는다
OVERTURE_RELEASE = "2026-12-16.0"
OVERTURE_BUCKET = "s3://overturemaps-us-west-2/release"
# bbox 의 범위는 한국을 덮는 경도와 위도다.
# 여러 스레드로 받으면 행의 순서가 섞인다. 자료에 적힌 순서로 정렬해야 결과가 늘 같다
QUERY = """
    SELECT {columns}
    FROM read_parquet(
        '{bucket}/{release}/{path}/*', filename = true, file_row_number = true
    )
    WHERE bbox.xmin > 124.5 AND bbox.xmax < 131.95
        AND bbox.ymin > 33.0 AND bbox.ymax < 38.7
        AND {condition}
    ORDER BY filename, file_row_number
"""
NAME = "names.primary AS name"
HAS_HANGUL = "regexp_matches(names.primary, '[가-힣]')"
CENTER = "ST_X(ST_Centroid(geometry)) AS x, ST_Y(ST_Centroid(geometry)) AS y"


@dataclass(frozen=True)
class OvertureLayer:
    """Overture 자료 한 종류에서 읽을 열과 조건. name 은 받아 둘 파일의 이름이다.

    열이나 조건을 고쳤으면 받아 둔 파일을 지워야 다시 받는다.
    """

    name: str
    path: str
    columns: str
    condition: str


# 읍·면, 법정동, 마을
DIVISIONS = OvertureLayer(
    "divisions",
    "theme=divisions/type=division",
    f"{NAME}, coalesce(class, subtype) AS category, {CENTER}",
    f"country = 'KR' AND {HAS_HANGUL} AND coalesce(class, subtype)"
    " IN ('village', 'hamlet', 'town', 'microhood', 'neighborhood')",
)
# 도로 구간. line 은 WKB 형식의 선이다
ROADS = OvertureLayer(
    "roads",
    "theme=transportation/type=segment",
    f"{NAME}, ST_AsWKB(geometry) AS line",
    f"subtype = 'road' AND {HAS_HANGUL}"
    " AND regexp_matches(names.primary, '(로|길|거리|고개|터널)$')",
)
# 상호. 모두 점이라 bbox 의 모서리가 곧 좌표다.
# confidence 는 실제로 있는 상호일 가능성(0~1)이다
PLACES = OvertureLayer(
    "places",
    "theme=places/type=place",
    f"{NAME}, basic_category AS category, addresses[1].freeform AS address,"
    " bbox.xmin AS x, bbox.ymin AS y",
    "confidence > 0.25 AND coalesce(addresses[1].country, 'KR') = 'KR'",
)
# 역, 정류장, 다리 같은 시설
INFRASTRUCTURE = OvertureLayer(
    "infrastructure",
    "theme=base/type=infrastructure",
    f"{NAME}, class AS category, {CENTER}",
    f"{HAS_HANGUL} AND class NOT IN ('traffic_signals', 'bicycle_rental',"
    " 'toll_booth', 'motorway_junction', 'stop_position')",
)
# 주거지, 학교, 공원 같은 토지 이용
LAND_USES = OvertureLayer(
    "land_uses",
    "theme=base/type=land_use",
    f"{NAME}, class AS category, {CENTER}",
    HAS_HANGUL,
)


class Sources:
    """행정구역 경계와 Overture 의 자료."""

    def __init__(self, downloads: Downloads) -> None:
        self._downloads = downloads

    def read_boundaries(self, level: str) -> gpd.GeoDataFrame:
        """행정구역 경계. level 은 시·도(sido), 시·군·구(sgg), 읍·면·동(emd)이다."""
        url = BOUNDARY_URL.format(level=level, version=BOUNDARY_VERSION)
        name = f"{level}_{BOUNDARY_VERSION}.parquet"
        return gpd.read_parquet(self._downloads.fetch(url, name))

    def read_layer(self, layer: OvertureLayer) -> pd.DataFrame:
        """Overture 의 지점이나 도로. 국경 밖의 것도 섞여 있다."""
        name = f"{layer.name}_{OVERTURE_RELEASE}.parquet"
        path = self._downloads.keep(name, partial(download_layer, layer))
        return pd.read_parquet(path)


def download_layer(layer: OvertureLayer, path: Path) -> None:
    """Overture 의 공개 저장소에서 필요한 행과 열만 받아 저장한다."""
    connection = duckdb.connect()
    connection.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial")
    # 공개 버킷이므로 환경 변수에 있는 AWS 인증 정보를 쓰지 않는다
    connection.execute(
        "CREATE SECRET (TYPE s3, KEY_ID '', SECRET '', REGION 'us-west-2')"
    )
    query = QUERY.format(
        bucket=OVERTURE_BUCKET, release=OVERTURE_RELEASE, **vars(layer)
    )
    connection.execute(query).df().to_parquet(path)

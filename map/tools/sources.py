"""원자료를 받는다. 행정구역 경계는 admdongkor, 지점은 Overture Maps 에서 받는다."""

import argparse
from dataclasses import dataclass
from pathlib import Path
from urllib.request import urlretrieve

import duckdb
import geopandas as gpd
import pandas as pd

BOUNDARY_VERSION = "20261001"
BOUNDARY_URL = (
    "https://raw.githubusercontent.com/vuski/admdongkor/master/parquet/simplified/"
    "{level}_{version}_light.parquet"
)

# Overture 는 배포본을 60일만 보관한다. 다시 만들 때는 최신 배포본을 지정한다
OVERTURE_RELEASE = "2026-12-16.0"
OVERTURE_BUCKET = "s3://overturemaps-us-west-2/release"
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
CENTER = "ST_X(ST_Centroid(geometry)) AS x, ST_Y(ST_Centroid(geometry)) AS y"
HAS_HANGUL = "regexp_matches(names.primary, '[가-힣]')"


@dataclass(frozen=True)
class Layer:
    """Overture 자료 한 종류에서 읽을 열과 조건. name 은 받아 둘 파일의 이름이다."""

    name: str
    path: str
    columns: str
    condition: str


# 읍·면, 법정동, 마을의 이름
DIVISIONS = Layer(
    "divisions",
    "theme=divisions/type=division",
    f"{NAME}, coalesce(class, subtype) AS category, {CENTER}",
    f"country = 'KR' AND {HAS_HANGUL} AND coalesce(class, subtype)"
    " IN ('village', 'hamlet', 'town', 'microhood', 'neighborhood')",
)


@dataclass(frozen=True)
class Sources:
    """원자료의 배포본과 받아 둘 폴더. 이미 받은 파일은 다시 받지 않는다."""

    directory: Path
    overture_release: str = OVERTURE_RELEASE
    boundary_version: str = BOUNDARY_VERSION

    @classmethod
    def from_options(cls, options: argparse.Namespace) -> "Sources":
        """add_source_options 로 추가한 명령줄 인수를 읽는다."""
        options.downloads.mkdir(parents=True, exist_ok=True)
        return cls(options.downloads, options.overture, options.boundary)

    def read_boundaries(self, level: str) -> gpd.GeoDataFrame:
        """행정구역 경계. level 은 시·도(sido), 시·군·구(sgg), 읍·면·동(emd)이다."""
        path = self.directory / f"{level}_{self.boundary_version}.parquet"
        if not path.exists():
            url = BOUNDARY_URL.format(level=level, version=self.boundary_version)
            download_file(url, path)
        return gpd.read_parquet(path)

    def read_layer(self, layer: Layer) -> pd.DataFrame:
        """Overture 의 지점. 국경 밖의 지점도 섞여 있다."""
        path = self.directory / f"{layer.name}_{self.overture_release}.parquet"
        if not path.exists():
            self._query(layer).to_parquet(path)
        return pd.read_parquet(path)

    def _query(self, layer: Layer) -> pd.DataFrame:
        connection = duckdb.connect()
        connection.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial")
        # 공개 버킷이므로 환경 변수에 있는 AWS 인증 정보를 쓰지 않는다
        connection.execute(
            "CREATE SECRET (TYPE s3, KEY_ID '', SECRET '', REGION 'us-west-2')"
        )
        query = QUERY.format(
            bucket=OVERTURE_BUCKET, release=self.overture_release, **vars(layer)
        )
        return connection.execute(query).df()


def download_file(url: str, path: Path) -> None:
    """받다가 끊긴 파일이 다음 실행에 쓰이지 않도록, 다 받은 뒤에 이름을 바꾼다."""
    partial_path = path.with_suffix(".part")
    urlretrieve(url, partial_path)
    partial_path.rename(path)


def add_source_options(parser: argparse.ArgumentParser) -> None:
    """원자료를 받을 폴더와 배포본을 지정하는 명령줄 인수를 추가한다."""
    parser.add_argument("downloads", type=Path, help="원자료를 받을 폴더")
    parser.add_argument(
        "--overture", default=OVERTURE_RELEASE, help="Overture Maps 배포본"
    )
    parser.add_argument(
        "--boundary", default=BOUNDARY_VERSION, help="admdongkor 행정구역 기준일"
    )

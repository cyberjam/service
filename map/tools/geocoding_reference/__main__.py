"""지오코딩 기준 데이터(map/ref)를 새로 만든다. 몇 달에 한 번, 직접 실행한다.

실행: cd map && python -m tools.geocoding_reference <원자료를 받을 폴더>

1. 원자료를 받고 지점마다 읍면동을 배정한다.
2. 상호의 주소에서 건물번호와 지번을 뽑고, 위치가 틀린 것을 버린다.
3. 시·군·구청과 터널의 위치를 보태고, 조회할 수 없는 이름을 뺀다.
4. (시군구, 이름) 순으로 묶어 저장한다.
"""

import argparse
from pathlib import Path

import pandas as pd

from pipeline.geocoding.reference import REFERENCE_DIRECTORY
from pipeline.geocoding.regions import split_ward
from tools.sources import Sources, add_source_options

from .addresses import drop_piles, find_new_villages, parse_lots, parse_road_addresses
from .facilities import collect_facilities, keep_searchable
from .layers import read_layers, read_regions
from .misplaced import find_misplaced_addresses, find_misplaced_lots
from .storage import save_districts, save_points, save_towns

# 표마다 이름과 위치 말고 함께 저장하는 열
EXTRA_COLUMNS = {
    "roads": ["length", "town"],
    "addresses": ["number"],
    "lots": ["number"],
    "villages": ["town"],
    "facilities": [],
}


def main() -> None:
    """기준 데이터를 만들고 파일별 크기를 출력한다."""
    parser = argparse.ArgumentParser(description="지오코딩 기준 데이터를 새로 만든다")
    add_source_options(parser)
    parser.add_argument(
        "--output", type=Path, default=REFERENCE_DIRECTORY, help="결과를 쓸 폴더"
    )
    options = parser.parse_args()
    options.output.mkdir(parents=True, exist_ok=True)
    build(Sources.from_options(options), options.output)
    for path in sorted(options.output.iterdir()):
        print(f"{path.name:20s} {path.stat().st_size / 1e6:6.2f}MB")


def build(sources: Sources, output: Path) -> None:
    """기준 데이터 파일을 모두 쓴다."""
    towns, districts = read_regions(sources, "emd"), read_regions(sources, "sgg")
    save_towns(towns, output / "towns.parquet")
    save_districts(districts, output / "districts.json")
    layers = read_layers(sources, towns)
    for name, points in make_tables(layers, towns, districts).items():
        save_points(points, output / f"{name}.parquet", EXTRA_COLUMNS[name])


def make_tables(
    layers: dict[str, pd.DataFrame], towns: pd.DataFrame, districts: pd.DataFrame
) -> dict[str, pd.DataFrame]:
    """원자료를 정제해 이름으로 찾는 지점의 표를 만든다."""
    divisions, places = layers["divisions"], layers["places"]
    is_street = layers["roads"]["name"].str.contains("[로길]$")
    roads, landmarks = layers["roads"][is_street], layers["roads"][~is_street]

    addresses, lots = drop_piles([parse_road_addresses(places), parse_lots(places)])
    is_wrong = find_misplaced_addresses(addresses, roads, name_cities(districts))
    is_wrong_lot = find_misplaced_lots(lots, divisions, towns)
    wrong_places = {*addresses["place"][is_wrong], *lots["place"][is_wrong_lot]}
    addresses, lots = addresses[~is_wrong], lots[~is_wrong_lot]
    villages = pd.concat([divisions, find_new_villages(lots, divisions)])

    places = places.drop(index=[*wrong_places])
    points = [places, layers["infrastructure"], layers["land_uses"]]
    facilities = collect_facilities(points, landmarks, districts)
    return {
        "roads": roads.sort_values(["town", "x", "y"]),
        "addresses": addresses.sort_values("number", kind="stable"),
        "lots": lots.sort_values("number", kind="stable"),
        "villages": villages,
        "facilities": keep_searchable(facilities, villages, towns),
    }


def name_cities(districts: pd.DataFrame) -> pd.Series:
    """시군구 코드 → 일반구를 뗀 이름. 수원시의 네 구는 모두 '경기도 수원시'다."""
    cities = districts["name"].map(lambda name: split_ward(name)[0])
    return (districts["province"] + " " + cities).set_axis(districts["code"])


if __name__ == "__main__":
    main()

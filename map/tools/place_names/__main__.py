"""지명 파일을 다시 만든다. 행정구역이 개편되거나 역이 새로 생겼을 때 실행한다.

실행: cd map && python -m tools.place_names <원자료를 받을 폴더>

- labels.json: 시·도, 시·군·구, 읍·면·동의 지도 글자
- places.json: 실종 위치 검색에 쓰는 지명
- regions.json: 시·군·구 목록, 상세 타일 묶음 목록
"""

import argparse
import json
from pathlib import Path

from pipeline.settings import MAP_DIRECTORY
from pipeline.site_builder import read_json, write_json
from tools.sources import Sources, add_source_options

from .labels import make_region_labels
from .places import make_places
from .regions import read_regions

BASE_DIRECTORY = MAP_DIRECTORY / "site" / "static" / "base"


def main() -> None:
    """명령행 인수를 읽고 지명 파일을 만든다."""
    parser = argparse.ArgumentParser(description="지도 글자와 지명 사전을 다시 만든다")
    add_source_options(parser)
    parser.add_argument(
        "--output", type=Path, default=BASE_DIRECTORY, help="결과를 쓸 폴더"
    )
    options = parser.parse_args()
    build(Sources.from_options(options), options.output)


def build(sources: Sources, output: Path) -> None:
    """labels.json, places.json, regions.json 을 쓴다."""
    bundles = list_bundles(output / "near")
    regions = read_regions(sources)
    labels, places = make_region_labels(regions), make_places(sources, regions)
    write_rows(output / "labels.json", labels)
    write_rows(output / "places.json", places)
    print(f"지도 글자 {len(labels)}건, 지명 {len(places)}건")
    districts = [district.full_name for district in regions.districts]
    print_changes(output / "regions.json", districts)
    write_json(output / "regions.json", {"districts": districts, "nearTiles": bundles})


def list_bundles(directory: Path) -> list[str]:
    """base_map_tiles 가 만들어 둔 상세 타일 묶음의 이름."""
    bundles = sorted(path.stem for path in directory.glob("*.json"))
    if not bundles:
        raise FileNotFoundError(f"{directory} 에 타일이 없습니다. 먼저 만드세요.")
    return bundles


def print_changes(path: Path, districts: list[str]) -> None:
    """덮어쓸 파일과 비교해 바뀐 시·군·구를 알린다. 화면의 별칭 표를 고칠 때 쓴다."""
    former_districts = read_json(path)["districts"] if path.exists() else districts
    removed = [name for name in former_districts if name not in districts]
    added = [name for name in districts if name not in former_districts]
    print("없어진 시·군·구:", ", ".join(removed) or "없음")
    print("새로 생긴 시·군·구:", ", ".join(added) or "없음")


def write_rows(path: Path, rows: list[list]) -> None:
    """한 줄에 하나씩 쓴다. 다시 만든 뒤에 바뀐 지명을 줄 단위로 비교할 수 있다."""
    lines = [json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows]
    path.write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")


if __name__ == "__main__":
    main()

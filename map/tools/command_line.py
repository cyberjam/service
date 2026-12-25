"""지오코딩 기준 데이터, 지도 바탕, 지명을 만드는 도구가 함께 쓰는 명령줄 인수."""

import argparse
from pathlib import Path
from typing import NamedTuple

from pipeline.settings import MAP_DIRECTORY

# base_map_tiles 와 place_names 의 결과가 함께 들어가는 폴더
BASE_DIRECTORY = MAP_DIRECTORY / "site" / "static" / "base"


class Folders(NamedTuple):
    """원자료를 받을 폴더와 결과를 쓸 폴더."""

    downloads: Path
    output: Path


def read_folders(description: str, default_output: Path) -> Folders:
    """명령줄에서 폴더를 읽는다. description 은 --help 에 나오는 설명이다."""
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("downloads", type=Path, help="원자료를 받을 폴더")
    parser.add_argument(
        "--output", type=Path, default=default_output, help="결과를 쓸 폴더"
    )
    options = parser.parse_args()
    return Folders(options.downloads, options.output)

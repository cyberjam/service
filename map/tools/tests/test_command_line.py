"""도구가 함께 쓰는 명령줄 인수를 확인한다."""

from pathlib import Path

import pytest

from tools.command_line import BASE_DIRECTORY, read_folders


@pytest.mark.parametrize(
    ("options", "output"),
    [([], BASE_DIRECTORY), (["--output", "결과"], Path("결과"))],
)
def test_output_can_be_changed(monkeypatch, options, output):
    monkeypatch.setattr("sys.argv", ["tools", "원자료", *options])
    folders = read_folders("설명", BASE_DIRECTORY)
    assert folders == (Path("원자료"), output)


def test_base_directory_is_read_by_the_site():
    assert (BASE_DIRECTORY / "regions.json").exists()

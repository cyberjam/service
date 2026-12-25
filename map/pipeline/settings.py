"""파이프라인 실행 설정을 환경 변수에서 읽는다."""

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Self

MAP_DIRECTORY = Path(__file__).resolve().parent.parent
REPOSITORY_URL = "https://github.com/cyberjam/service"

API_KEY_VARIABLE = "DATA_GO_KR_KEY"
# 변수 이름을 소문자로 바꾸면 Settings 의 필드 이름이 된다.
OPTIONAL_VARIABLES = {
    "WINDOW_DAYS": int,
    "OUTPUT_DIR": Path,
    "CACHE_DIR": Path,
    "PHOTO_BUDGET_SECONDS": int,
    "GOATCOUNTER_CODE": str,
    "CONTACT_URL": str,
    "SITE_URL": str,
}


class MissingApiKeyError(RuntimeError):
    """공공데이터포털 인증키가 등록되지 않았다."""

    def __init__(self) -> None:
        super().__init__(
            f"환경 변수 {API_KEY_VARIABLE} 가 없습니다. 저장소의 Settings > "
            "Secrets and variables > Actions 에 공공데이터포털 인증키를 등록하세요."
        )


@dataclass(frozen=True)
class Settings:
    """파이프라인을 한 번 실행하는 데 필요한 설정."""

    # 설정을 로그에 출력해도 인증키가 드러나지 않게 repr 에서 뺀다.
    api_key: str = field(repr=False)
    window_days: int = 30
    output_dir: Path = MAP_DIRECTORY / "dist"
    cache_dir: Path = MAP_DIRECTORY / ".cache"
    photo_budget_seconds: int = 1500
    goatcounter_code: str = ""
    contact_url: str = f"{REPOSITORY_URL}/issues"
    site_url: str = "https://cyberjam.github.io/service/"

    @classmethod
    def from_env(cls, environ: Mapping[str, str] = os.environ) -> Self:
        """환경 변수에서 설정을 읽는다. 비어 있는 변수에는 기본값을 쓴다."""
        api_key = environ.get(API_KEY_VARIABLE, "").strip()
        if not api_key:
            raise MissingApiKeyError
        # GitHub Actions 는 등록하지 않은 변수를 빈 문자열로 넘긴다.
        given_options = {
            name.lower(): convert(environ[name].strip())
            for name, convert in OPTIONAL_VARIABLES.items()
            if environ.get(name, "").strip()
        }
        return cls(api_key=api_key, **given_options)

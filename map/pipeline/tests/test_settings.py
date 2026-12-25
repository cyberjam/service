"""환경 변수에서 설정을 읽는 규칙을 확인한다."""

from pathlib import Path

import pytest

from pipeline.settings import Settings, SettingsError

API_KEY = "fake+api/key=="


def test_uses_defaults_when_only_the_api_key_is_given():
    settings = Settings.from_env({"DATA_GO_KR_KEY": API_KEY})

    assert settings == Settings(api_key=API_KEY)
    assert settings.window_days == 30
    assert settings.photo_budget_seconds == 1500
    assert settings.output_dir.parts[-2:] == ("map", "dist")
    assert settings.cache_dir.parts[-2:] == ("map", ".cache")


def test_reads_every_variable():
    settings = Settings.from_env(
        {
            "DATA_GO_KR_KEY": f" {API_KEY}\n",
            "WINDOW_DAYS": "7",
            "OUTPUT_DIR": "/site/output",
            "CACHE_DIR": "/site/cache",
            "PHOTO_BUDGET_SECONDS": "60",
            "GOATCOUNTER_CODE": "example",
            "CONTACT_URL": "https://example.com/contact",
            "SITE_URL": "https://example.com/",
            "ALLOW_NOTICE_DROP": "true",
        }
    )

    assert settings == Settings(
        api_key=API_KEY,
        window_days=7,
        output_dir=Path("/site/output"),
        cache_dir=Path("/site/cache"),
        photo_budget_seconds=60,
        goatcounter_code="example",
        contact_url="https://example.com/contact",
        site_url="https://example.com/",
        allow_notice_drop=True,
    )


def test_blank_variables_fall_back_to_defaults():
    blank_variables = dict.fromkeys(("WINDOW_DAYS", "OUTPUT_DIR", "SITE_URL"), " ")

    settings = Settings.from_env({"DATA_GO_KR_KEY": API_KEY, **blank_variables})

    assert settings == Settings(api_key=API_KEY)


@pytest.mark.parametrize(
    "environ", [{}, {"DATA_GO_KR_KEY": ""}, {"DATA_GO_KR_KEY": " "}]
)
def test_missing_api_key_error_tells_where_to_register(environ):
    with pytest.raises(SettingsError, match="Settings > Secrets and variables"):
        Settings.from_env(environ)


def test_unchecked_option_keeps_the_notice_drop_check():
    settings = Settings.from_env(
        {"DATA_GO_KR_KEY": API_KEY, "ALLOW_NOTICE_DROP": "false"}
    )

    assert not settings.allow_notice_drop


def test_wrong_number_error_tells_which_variable_to_fix():
    with pytest.raises(SettingsError, match="WINDOW_DAYS 에는 숫자만"):
        Settings.from_env({"DATA_GO_KR_KEY": API_KEY, "WINDOW_DAYS": "30일"})


def test_repr_hides_the_api_key():
    assert API_KEY not in repr(Settings(api_key=API_KEY))

"""공고 검수. 제외·사진 가림·입양 예정을 판정하고 개인정보를 지운다.

규칙은 screening 패키지에 있다. 문구 하나를 더 잡으려면 해당 규칙만 고친다.
"""

from collections.abc import Sequence
from dataclasses import replace

from .screening.address import find_handover_reasons, is_private_home
from .screening.adoption import ADOPTION_RULES
from .screening.cleaning import (
    Cleaned,
    clean_home_remark,
    clean_place,
    clean_remark,
    hide_house_number,
)
from .screening.companions import find_companions
from .screening.condition import GRAPHIC_PHOTO_RULES
from .screening.matching import find_reasons
from .screening.ownership import (
    DONATED_PLACE_RULES,
    OWNER_KNOWN_RULES,
    SURRENDER_REASONS,
)
from .screening.result import Screening
from .screening.text import join_fields, one_line

SURRENDERED = {f"exclusion:{reason}" for reason in SURRENDER_REASONS}
CAME_WITH_SURRENDERED = "exclusion:litter"


def judge(row: dict) -> Screening:
    """API 원본 한 행을 판정한다."""
    text, raw_place = join_fields(row), one_line(row.get("happenPlace"))
    place = _clean_found_place(text, raw_place)
    clean = clean_home_remark if place.is_home else clean_remark
    remark = clean(row.get("specialMark"))
    owner_reasons = find_reasons(OWNER_KNOWN_RULES, text)
    reasons = {
        "exclusion": owner_reasons + find_reasons(DONATED_PLACE_RULES, raw_place),
        "photo": find_reasons(GRAPHIC_PHOTO_RULES, text),
        "remark": remark.reasons,
        "place": place.reasons,
        "adoption": find_reasons(ADOPTION_RULES, text),
        "handover": find_handover_reasons(raw_place),
    }
    return Screening(
        is_excluded=bool(reasons["exclusion"]),
        has_graphic_photo=bool(reasons["photo"]),
        is_adoption_pending=bool(reasons["adoption"]),
        is_handed_over=bool(reasons["handover"]),
        found_place=place.text,
        # 제외 공고의 특이사항에는 소유자의 사정이 담기기 쉬워 비운다.
        remark="" if reasons["exclusion"] else remark.text,
        reasons=tuple(f"{kind}:{name}" for kind in reasons for name in reasons[kind]),
    )


def judge_all(rows: Sequence[dict]) -> dict[str, Screening]:
    """전체 공고를 판정해 공고 id 별로 돌려준다.

    소유자가 인계한 동물과 함께 입소한 어미·새끼도 제외한다.
    """
    screenings = {row["desertionNo"]: judge(row) for row in rows}
    surrendered_rows = [
        row
        for row in rows
        if not SURRENDERED.isdisjoint(screenings[row["desertionNo"]].reasons)
    ]
    for row in find_companions(rows, surrendered_rows):
        notice_id = row["desertionNo"]
        if not screenings[notice_id].is_excluded:
            screenings[notice_id] = _exclude_companion(screenings[notice_id])
    return screenings


def _clean_found_place(remark: str, raw_place: str) -> Cleaned:
    """특이사항에 개인 집에서 발견했다고 적힌 공고도 번지를 지운다."""
    place = clean_place(raw_place)
    return hide_house_number(place) if is_private_home(remark, raw_place) else place


def _exclude_companion(screening: Screening) -> Screening:
    reasons = (CAME_WITH_SURRENDERED, *screening.reasons)
    return replace(screening, is_excluded=True, remark="", reasons=reasons)

"""공고 검수. 제외·사진 가림·입양 예정을 판정하고 개인정보를 지운다.

규칙은 screening 패키지에 있다. 문구 하나를 더 잡으려면 해당 규칙만 고친다. 발견자나
이웃처럼 사람을 가리키는 말은 matching.KEEPER_WORDS 에 추가한다. 그 사람의 집이나
보호를 적은 마디를 특이사항에서 지우고, 발견 장소에서는 번지를 지운다.

판정이 이상한 공고는 특이사항과 발견 장소를 넣어 어느 규칙에 맞았는지 확인한다.
실행: cd map && python -m pipeline.rules '주민이 임시보호중. 순함' '예시리 12'
"""

import argparse
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import replace

from .api_rows import NoticeRow
from .screening.address import find_handover
from .screening.adoption import ADOPTION_RULES
from .screening.cleaning import clean_home_remark, clean_place, clean_remark
from .screening.companions import TOGETHER_RULE, find_companions
from .screening.condition import GRAPHIC_PHOTO_RULES
from .screening.matching import Match, find_matches
from .screening.ownership import (
    DONATED_PLACE_RULES,
    OWNER_KNOWN_RULES,
    SURRENDER_REASONS,
)
from .screening.result import Evidence, Judgement, Screening
from .screening.text import join_fields, one_line

# 함께 입소한 다른 공고를 보고 제외하므로 맞은 문구가 없다.
CAME_WITH_SURRENDERED = Evidence(Judgement.EXCLUSION, TOGETHER_RULE.reason, "")


def judge(row: NoticeRow) -> Screening:
    """API 원본 한 행을 판정한다."""
    text, written_place = join_fields(row), one_line(row.get("happenPlace"))
    place = clean_place(written_place, text)
    written_remark = row.get("specialMark")
    if place.homes:
        remark = clean_home_remark(written_remark, place)
    else:
        remark = clean_remark(written_remark)
    found = {
        **_apply_rules(text, written_place),
        Judgement.PLACE: place.matches,
        Judgement.REMARK: remark.matches,
    }
    is_excluded = bool(found[Judgement.EXCLUSION])
    return Screening(
        is_excluded=is_excluded,
        has_graphic_photo=bool(found[Judgement.GRAPHIC_PHOTO]),
        is_adoption_pending=bool(found[Judgement.ADOPTION]),
        is_handed_over=bool(found[Judgement.HANDOVER]),
        found_place=place.text,
        # 제외 공고의 특이사항에는 소유자의 사정이 담기기 쉬워 비운다.
        remark="" if is_excluded else remark.text,
        evidence=tuple(
            Evidence(judgement, *match)
            for judgement, matches in found.items()
            for match in matches
        ),
    )


def _apply_rules(text: str, place: str) -> dict[Judgement, list[Match]]:
    """문구를 고치지 않고 판정만 하는 규칙."""
    return {
        Judgement.EXCLUSION: [
            *find_matches(OWNER_KNOWN_RULES, text),
            *find_matches(DONATED_PLACE_RULES, place),
        ],
        Judgement.GRAPHIC_PHOTO: find_matches(GRAPHIC_PHOTO_RULES, text),
        Judgement.ADOPTION: find_matches(ADOPTION_RULES, text),
        Judgement.HANDOVER: find_handover(place),
    }


def judge_all(rows: Sequence[NoticeRow]) -> dict[str, Screening]:
    """전체 공고를 판정해 공고 id 별로 돌려준다.

    소유자가 인계한 동물과 함께 입소한 어미·새끼도 제외한다.
    """
    screenings = {row["desertionNo"]: judge(row) for row in rows}
    surrendered_rows = [
        row for row in rows if _is_surrendered(screenings[row["desertionNo"]])
    ]
    for row in find_companions(rows, surrendered_rows):
        notice_id = row["desertionNo"]
        if not screenings[notice_id].is_excluded:
            screenings[notice_id] = _exclude_companion(screenings[notice_id])
    return screenings


def _is_surrendered(screening: Screening) -> bool:
    return any(
        evidence.judgement == Judgement.EXCLUSION
        and evidence.reason in SURRENDER_REASONS
        for evidence in screening.evidence
    )


def _exclude_companion(screening: Screening) -> Screening:
    evidence = (CAME_WITH_SURRENDERED, *screening.evidence)
    return replace(screening, is_excluded=True, remark="", evidence=evidence)


def describe(screening: Screening) -> str:
    """판정, 공개되는 문구, 근거를 여러 줄로 적는다."""
    verdicts = {
        "표시": not screening.is_excluded,
        Judgement.EXCLUSION: screening.is_excluded,
        Judgement.GRAPHIC_PHOTO: screening.has_graphic_photo,
        Judgement.ADOPTION: screening.is_adoption_pending,
        Judgement.HANDOVER: screening.is_handed_over,
    }
    public_lines = [
        f"발견 장소: {screening.found_place or '없음'}",
        f"특이사항: {screening.remark or '없음'}",
    ]
    words_by_rule = defaultdict(list)
    for judgement, reason, words in screening.evidence:
        words_by_rule[f"{judgement}: {reason}"].append(f"'{words.strip()}'")
    return "\n".join(
        [
            f"판정: {', '.join(name for name in verdicts if verdicts[name])}",
            *([] if screening.is_excluded else public_lines),
            *(f"- {rule} {', '.join(words)}" for rule, words in words_by_rule.items()),
        ]
    )


def main() -> None:
    """특이사항과 발견 장소를 받아 판정과 근거를 출력한다."""
    parser = argparse.ArgumentParser(description="공고 하나를 검수한다")
    parser.add_argument("remark", help="특이사항. 예: 주민이 임시보호중. 순함")
    parser.add_argument("place", help="발견 장소. 예: 예시리 12")
    options = parser.parse_args()
    row = {"specialMark": options.remark, "happenPlace": options.place}
    print(describe(judge(row)))


if __name__ == "__main__":
    main()

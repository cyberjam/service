"""공고 단위의 검수 판정을 확인한다. 공고 내용은 모두 지어낸 것이다."""

import pytest

from pipeline.rules import judge, judge_all
from pipeline.screening.result import Screening


def make_arrival(sequence: int, remark: str, **changes) -> dict:
    """함께 입소한 어미나 새끼의 공고."""
    return {
        "desertionNo": str(sequence),
        "noticeNo": f"예시-가상-2026-{sequence:05d}",
        "happenDt": "20260105",
        "careRegNo": "shelter-1",
        "happenPlace": "견본길 8-2",
        "specialMark": remark,
        **changes,
    }


def excluded_ids(rows: list[dict]) -> list[str]:
    return [
        notice_id
        for notice_id, screening in judge_all(rows).items()
        if screening.is_excluded
    ]


class TestJudge:
    def test_ordinary_notice_is_kept_as_written(self):
        row = {"specialMark": "온순함", "happenPlace": "예시읍 견본로 12-3"}

        assert judge(row) == Screening(
            found_place="예시읍 견본로 12-3", remark="온순함"
        )

    @pytest.mark.parametrize(
        "row",
        [
            {},
            {"specialMark": None, "happenPlace": None, "etcBigo": None},
            {"specialMark": ".", "etcBigo": "-"},
        ],
    )
    def test_empty_fields(self, row):
        assert judge(row) == Screening()

    def test_every_judgement_leaves_a_reason(self):
        row = {
            "specialMark": "신고자 입양 예정, 교통사고, 순함",
            "happenPlace": "예시119안전센터 2층",
        }

        assert judge(row) == Screening(
            has_graphic_photo=True,
            is_adoption_pending=True,
            is_handed_over=True,
            found_place="예시119안전센터",
            remark="교통사고, 순함",
            reasons=(
                "photo:accident",
                "remark:finder",
                "place:unit",
                "adoption:adoption",
                "handover:place",
            ),
        )

    def test_owner_circumstances_are_not_published(self):
        screening = judge({"specialMark": "순함, 보호자 사망으로 입소"})

        assert screening.is_excluded
        assert screening.remark == ""

    @pytest.mark.parametrize(
        "row",
        [
            {"etcBigo": "소유권 포기"},
            {"sfeSoci": "보호자 입원"},
            {"happenPlace": "(기증)예시동물보호센터"},
        ],
    )
    def test_owner_is_also_found_in_other_fields(self, row):
        assert judge(row).is_excluded

    def test_examined_items_are_not_symptoms(self):
        examined = {"healthChk": "파보,홍역", "endReason": "자연사"}

        assert judge({"sfeHealth": "교통사고,두부부종"}).has_graphic_photo
        assert not judge(examined).has_graphic_photo

    def test_home_in_the_remark_hides_the_house_number(self):
        row = {
            "specialMark": "민원인 집 마당에 매일 옴. 순함",
            "happenPlace": "견본로 30",
        }

        assert judge(row) == Screening(
            found_place="견본로",
            remark="순함",
            reasons=("remark:finder", "remark:home", "place:home"),
        )


class TestJudgeAll:
    def test_litter_of_surrendered_mother_is_excluded(self):
        mother = make_arrival(100, "동물인수제. 새끼 2마리 같이 입소")
        puppy = make_arrival(101, "어미와 같이 입소")
        silent_puppy = make_arrival(102, "순함")

        rows = [mother, puppy, silent_puppy]

        assert not judge(puppy).is_excluded
        assert excluded_ids(rows) == ["100", "101", "102"]
        assert judge_all(rows)["101"] == Screening(
            is_excluded=True, found_place="견본길 8-2", reasons=("exclusion:litter",)
        )

    @pytest.mark.parametrize(
        "changes",
        [
            {"happenPlace": "다른길 1"},
            {"careRegNo": "shelter-2"},
            {"happenDt": "20260120"},
            {"noticeNo": "예시-가상-2026-00200"},
        ],
    )
    def test_unrelated_arrival_is_kept(self, changes):
        mother = make_arrival(100, "동물인수제. 새끼 2마리 같이 입소")
        stray = make_arrival(101, "어미와 같이 입소", **changes)

        assert excluded_ids([mother, stray]) == ["100"]

    def test_stray_litter_is_kept(self):
        rows = [
            make_arrival(100, "새끼 2마리와 같이 입소"),
            make_arrival(101, "어미와 같이 입소"),
        ]

        assert excluded_ids(rows) == []

    def test_town_name_alone_does_not_prove_companions(self):
        town = {"happenPlace": "예시면"}
        rows = [
            make_arrival(100, "인수제", **town),
            make_arrival(101, "순함", **town),
            make_arrival(102, "어미와 같이 입소", **town),
        ]

        assert excluded_ids(rows) == ["100", "102"]

    def test_unreadable_date_is_tolerated(self):
        rows = [
            make_arrival(100, "인수제", happenDt="", noticeNo=None),
            make_arrival(101, "순함", happenDt="날짜 없음"),
        ]

        assert excluded_ids(rows) == ["100"]

"""공고 단위의 검수 판정을 확인한다. 공고 내용은 모두 지어낸 것이다."""

import pytest

from pipeline.rules import describe, judge, judge_all, main
from pipeline.screening.result import Evidence, Judgement, Screening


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

    def test_every_judgement_leaves_evidence(self):
        row = {
            "specialMark": "신고자 입양 예정, 교통사고, 순함",
            "happenPlace": "예시파출소 2층",
        }

        assert judge(row) == Screening(
            has_graphic_photo=True,
            is_adoption_pending=True,
            is_handed_over=True,
            found_place="예시파출소",
            remark="교통사고, 순함",
            evidence=(
                Evidence(Judgement.GRAPHIC_PHOTO, "accident", "교통사고"),
                Evidence(Judgement.ADOPTION, "adoption", "입양 예정"),
                Evidence(Judgement.HANDOVER, "place", "파출소"),
                Evidence(Judgement.PLACE, "unit", "2층"),
                Evidence(Judgement.REMARK, "finder", "신고자"),
            ),
        )

    def test_removed_text_is_not_printed_with_the_result(self):
        """실행 로그는 공개된다."""
        screening = judge({"specialMark": "보호자 사망으로 입소"})

        assert screening.evidence
        assert "사망" not in repr(screening)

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

        assert judge({"sfeHealth": "교통사고,안면부종"}).has_graphic_photo
        assert not judge(examined).has_graphic_photo

    @pytest.mark.parametrize(
        "remark",
        [
            "민원인 집 마당에 매일 옴. 순함",
            "신고자가 임시보호중. 순함",
            "이장님이 보호중. 순함",
            "통장 집에서 발견. 순함",
            "사장님이 임보중. 순함",
            "점주가 보호중. 순함",
            "주민이 임시보호중. 순함",
            "주민분들이 보호중. 순함",
            "캣맘이 임시보호. 순함",
            "캣대디가 보호중. 순함",
            "신고자 집 앞. 순함",
        ],
    )
    def test_home_of_the_keeper_is_hidden(self, remark):
        screening = judge({"specialMark": remark, "happenPlace": "견본리 691"})

        assert screening.found_place == "견본리"
        assert screening.remark == "순함"

    @pytest.mark.parametrize(
        "remark",
        [
            "주민 신고로 구조. 순함",
            "동네 주민 요청으로 구조. 순함",
            "주민센터에서 보호. 순함",
            "주민이 보호소에 연락. 순함",
        ],
    )
    def test_ordinary_report_reveals_nobody(self, remark):
        screening = judge({"specialMark": remark, "happenPlace": "견본리 691"})

        assert screening == Screening(found_place="견본리 691", remark=remark)

    def test_address_in_the_remark_is_hidden_without_one_in_the_place(self):
        row = {
            "specialMark": "견본길 12 단독주택 마당에서 발견, 순함",
            "happenPlace": "예시읍 견본리",
        }

        assert judge(row).found_place == "예시읍 견본리"
        assert judge(row).remark == "견본길 단독주택 마당에서 발견, 순함"


class TestJudgeAll:
    def test_litter_of_surrendered_mother_is_excluded(self):
        mother = make_arrival(100, "동물인수제. 새끼 2마리 같이 입소")
        puppy = make_arrival(101, "어미와 같이 입소")
        silent_puppy = make_arrival(102, "순함")

        rows = [mother, puppy, silent_puppy]

        assert not judge(puppy).is_excluded
        assert excluded_ids(rows) == ["100", "101", "102"]
        assert judge_all(rows)["101"] == Screening(
            is_excluded=True,
            found_place="견본길 8-2",
            evidence=(Evidence(Judgement.EXCLUSION, "litter", ""),),
        )

    @pytest.mark.parametrize(
        "changes",
        [
            {"happenDt": "20260108"},
            {"happenDt": "20260102"},
            {"noticeNo": "예시-가상-2026-00115"},
            {"noticeNo": "예시-가상-2026-00085"},
        ],
    )
    def test_litter_within_three_days_and_fifteen_notices(self, changes):
        mother = make_arrival(100, "동물인수제. 새끼 2마리 같이 입소")
        puppy = make_arrival(101, "어미와 같이 입소", **changes)

        assert excluded_ids([mother, puppy]) == ["100", "101"]

    @pytest.mark.parametrize(
        "changes",
        [
            {"happenPlace": "다른길 1"},
            {"careRegNo": "shelter-2"},
            {"happenDt": "20260109"},
            {"happenDt": "20260101"},
            {"noticeNo": "예시-가상-2026-00116"},
            {"noticeNo": "예시-가상-2026-00084"},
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


class TestDescribe:
    def test_public_text_and_matched_words_are_shown(self):
        row = {
            "specialMark": "교통사고 추정, 신고자 집 마당에서 발견, 순함",
            "happenPlace": "예시길 12",
        }

        assert describe(judge(row)).splitlines() == [
            "판정: 표시, 사진 가림",
            "발견 장소: 예시길",
            "특이사항: 교통사고 추정, 순함",
            "- 사진 가림: accident '교통사고'",
            "- 발견 장소에서 지움: home '신고자 집', '집', '마당'",
            "- 특이사항에서 지움: finder '신고자'",
            "- 특이사항에서 지움: home '신고자 집', '집', '마당'",
        ]

    def test_excluded_notice_has_no_public_text(self):
        row = {"specialMark": "보호자와 연락됨, 순함", "happenPlace": "예시길 12"}

        assert describe(judge(row)).splitlines() == [
            "판정: 제외",
            "- 제외: owner_contact '보호자와 연락됨'",
            "- 특이사항에서 지움: owner '보호자'",
        ]

    def test_nothing_is_public_in_an_empty_notice(self):
        assert describe(judge({})).splitlines() == [
            "판정: 표시",
            "발견 장소: 없음",
            "특이사항: 없음",
        ]


def test_command_reads_the_remark_and_the_place(monkeypatch, capsys):
    monkeypatch.setattr("sys.argv", ["rules", "순함", "예시소방서"])

    main()

    assert capsys.readouterr().out.startswith("판정: 표시, 인계 장소\n")

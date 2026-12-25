"""공고 변환 규칙과 화면 자료 구성을 확인한다. 공고 내용은 모두 지어낸 것이다."""

from dataclasses import replace
from datetime import datetime

import pytest

from pipeline.geocoding.location import Level, Location
from pipeline.notices import (
    OUTCOMES,
    Age,
    NoticeCatalog,
    PlacedNotice,
    ShelterTable,
    classify_colors,
    clean_breed_name,
    parse_weight,
    read_age,
    to_closed_record,
    to_notice_record,
    to_official_shelters,
)
from pipeline.public_api import KST, Snapshot
from pipeline.screening.result import Screening

LOCATION = Location((127.12345, 37.54321), Level.ADDRESS, 0.28, "예시로 1")
SCREENING = Screening(found_place="예시공원 입구", remark="온순함")


def make_row(**changes) -> dict:
    row = {
        "desertionNo": "900000000000001",
        "noticeNo": "예시-가상-2026-00001",
        "processState": "보호중",
        "upKindNm": "개",
        "kindNm": "믹스견",
        "kindFullNm": "[개] 믹스견",
        "colorCd": "갈색&흰색",
        "age": "2024(년생)",
        "weight": "5.2(Kg)",
        "sexCd": "F",
        "neuterYn": "U",
        "happenDt": "20261220",
        "noticeSdt": "20261221",
        "noticeEdt": "20261231",
        "happenPlace": "예시공원 입구 101동 202호",
        "specialMark": "온순함, 연락처 있음",
        "orgNm": "예시도 가상시",
        "careNm": "예시 보호소",
        "careTel": "000-0000-0000",
        "careAddr": "예시도 가상시  예시로 1 ",
    }
    return {**row, **changes}


def make_newborn_row(**changes) -> dict:
    return make_row(age="2026(60일미만)(년생)", **changes)


def make_record(row: dict | None = None, **screening_changes) -> dict:
    notice = PlacedNotice(row or make_row(), LOCATION, shelter_index=3)
    screening = replace(SCREENING, **screening_changes)
    return to_notice_record(notice, screening, [(720, 540)])


@pytest.mark.parametrize(
    ("breed", "written_name", "expected"),
    [
        ("진도견", "[개] 진도견", "진도견"),
        ("기타", "[개] 말티푸", "말티푸"),
        ("기타축종", "[기타축종] 토끼", "토끼"),
        ("기타", "[개] 웰시코기", "웰시 코기 펨브로크"),
        ("기타", "[개] 엄마는 소형견", "기타"),
        ("기타", "[개] 엄마가 진도견", "기타"),
        ("기타", "[고양이] .", "기타"),
        ("기타축종", "[기타축종] 기타축종", "기타"),
        ("기타축종", None, "기타"),
    ],
)
def test_breed_uses_the_name_written_by_the_shelter(breed, written_name, expected):
    row = make_row(kindNm=breed, kindFullNm=written_name)
    assert clean_breed_name(row) == expected


@pytest.mark.parametrize(
    ("color", "expected"),
    [
        ("흰색&황갈색", ["white", "brown"]),
        ("기타(블랙탄)", ["black", "brown"]),
        ("검은색흰색황토색조합", ["white", "black", "brown"]),
        ("기타(삼색)", ["white", "black", "brown"]),
        ("기타(젖소)", ["white", "black"]),
        ("검정&은색", ["black", "gray"]),
        ("검은색", ["black"]),
        ("기타(고등어)", ["striped"]),
        ("은색/검정색 줄무늬", ["black", "gray", "striped"]),
        ("기타(초록)", []),
        ("", []),
    ],
)
def test_colors_are_grouped(color, expected):
    assert classify_colors(color) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("5.2(Kg)", 5.2),
        ("14(Kg)", 14.0),
        ("3,5(Kg)", 3.5),
        (".9(Kg)", 0.9),
        ("063(Kg)", 0.63),
        ("00.4(Kg)", 0.4),
        ("12..00(Kg)", 12.0),
        ("3~4(Kg)", 3.0),
        ("2.8kg(Kg)", 2.8),
        ("0(Kg)", None),
        ("900(Kg)", None),
        ("(Kg)", None),
        ("", None),
    ],
)
def test_weight_is_read_from_irregular_notations(text, expected):
    assert parse_weight(text) == expected


@pytest.mark.parametrize(
    ("row", "expected"),
    [
        (make_row(age="2024(년생)"), Age(2024)),
        (make_row(age=""), Age()),
        (make_newborn_row(weight="0.4(Kg)"), Age(2026, is_newborn=True)),
        (make_newborn_row(weight="6.9(Kg)"), Age(2026, is_newborn=True)),
        (make_newborn_row(weight="7(Kg)"), Age()),
        (make_newborn_row(weight="2(Kg)", upKindNm="고양이"), Age()),
        (make_newborn_row(weight="900(Kg)"), Age(2026, is_newborn=True)),
    ],
)
def test_newborn_mark_is_ignored_when_the_animal_is_too_heavy(row, expected):
    assert read_age(row) == expected


@pytest.mark.parametrize(
    "remark", ["3살 추정", "5y", "2~3개월 추정", "생후 2개월", "2.5개월", "12개월령"]
)
def test_newborn_mark_is_ignored_when_the_remark_says_older(remark):
    row = make_newborn_row(weight="1(Kg)", specialMark=remark)
    assert read_age(row) == Age()


@pytest.mark.parametrize("remark", ["1개월", "1.5개월 추정", "2개월령 미만", "온순함"])
def test_newborn_mark_is_kept_when_the_remark_agrees(remark):
    row = make_newborn_row(weight="1(Kg)", specialMark=remark)
    assert read_age(row).is_newborn


def test_notice_record_has_all_fields():
    assert make_record() == {
        "id": "900000000000001",
        "noticeNo": "예시-가상-2026-00001",
        "species": "dog",
        "breed": "믹스견",
        "color": "갈색&흰색",
        "colorGroups": ["white", "brown"],
        "sex": "female",
        "neutered": None,
        "birthYear": 2024,
        "weightKg": 5.2,
        "foundDay": "20261220",
        "noticeStart": "20261221",
        "noticeEnd": "20261231",
        "foundPlace": "예시공원 입구",
        "district": "예시도 가상시",
        "remark": "온순함",
        "shelter": 3,
        "lng": 127.12345,
        "lat": 37.54321,
        "errorKm": 0.3,
        "placeLabel": "예시로 1",
        "photos": [[720, 540]],
    }


@pytest.mark.parametrize(
    ("changes", "field", "expected"),
    [
        ({"upKindNm": "고양이"}, "species", "cat"),
        ({"upKindNm": "기타"}, "species", "other"),
        ({"sexCd": "M"}, "sex", "male"),
        ({"sexCd": "Q"}, "sex", "unknown"),
        ({"neuterYn": "Y"}, "neutered", True),
        ({"neuterYn": "N"}, "neutered", False),
    ],
)
def test_codes_become_names(changes, field, expected):
    assert make_record(make_row(**changes))[field] == expected


@pytest.mark.parametrize(
    ("screening", "flag"),
    [
        ({"has_graphic_photo": True}, "hasGraphicPhoto"),
        ({"is_adoption_pending": True}, "isAdoptionPending"),
        ({"is_handed_over": True}, "isHandedOver"),
        ({"remark": ""}, "isRemarkHidden"),
    ],
)
def test_screening_result_becomes_a_flag(screening, flag):
    assert make_record(**screening)[flag] is True


def test_newborn_becomes_a_flag():
    record = make_record(make_newborn_row(weight="0.4(Kg)"))
    assert record["isNewborn"] is True


@pytest.mark.parametrize("remark", ["", " ", ".", "-", None])
def test_empty_remark_is_not_reported_as_hidden(remark):
    record = make_record(make_row(specialMark=remark), remark="")
    assert "isRemarkHidden" not in record


@pytest.mark.parametrize(
    "field",
    ["kindFullNm", "colorCd", "age", "weight", "sexCd", "neuterYn", "specialMark"],
)
def test_field_omitted_by_the_api_is_treated_as_unknown(field):
    row = make_row(kindNm="기타")
    del row[field]
    assert make_record(row)["id"] == row["desertionNo"]


@pytest.mark.parametrize(("state", "outcome"), OUTCOMES.items())
def test_closed_record_excludes_the_place_and_remark(state, outcome):
    row = make_row(processState=state)
    record = to_closed_record(PlacedNotice(row, LOCATION, shelter_index=0))
    assert record["outcome"] == outcome
    assert record.keys().isdisjoint({"foundPlace", "remark", "photos"})
    assert row["happenPlace"] not in record.values()
    assert row["specialMark"] not in record.values()


def test_shelter_table_merges_the_same_shelter():
    first = make_row()
    same_shelter = make_row(careAddr="예시도 가상시 예시로 1 (예시동)")
    other_shelter = make_row(careNm="다른 예시 보호소")
    table = ShelterTable([first, same_shelter, other_shelter])
    assert len(table.records) == 2
    assert table.index_of(first) == table.index_of(same_shelter)
    assert table.records[table.index_of(same_shelter)] == {
        "name": "예시 보호소",
        "tel": "000-0000-0000",
        "address": "예시도 가상시 예시로 1",
    }
    assert table.records[table.index_of(other_shelter)]["name"] == "다른 예시 보호소"


def test_official_shelters_are_listed_once():
    row = {
        "orgNm": "예시도 가상시",
        "careNm": "예시 보호소 ",
        "careTel": "000-0000-0000",
    }
    other = {**row, "orgNm": "예시도 샘플군"}
    assert to_official_shelters([row, row, other]) == [
        {"district": "예시도 가상시", "name": "예시 보호소", "tel": "000-0000-0000"},
        {"district": "예시도 샘플군", "name": "예시 보호소", "tel": "000-0000-0000"},
    ]


def make_catalog() -> NoticeCatalog:
    """보호 중 4건(표시 2, 제외 1, 위치 불명 1)과 종료 3건(제외 2, 위치 불명 1)."""
    states = {"1": "보호중", "2": "보호중", "3": "보호중", "4": "보호중"}
    states |= {"5": "종료(반환)", "6": "종료(입양)", "7": "종료(기증)"}
    snapshot = Snapshot(
        collected_at=datetime(2026, 12, 25, 8, 36, tzinfo=KST),
        first_day="20261125",
        last_day="20261225",
        rows=[
            make_row(desertionNo=notice_id, processState=state)
            for notice_id, state in states.items()
        ],
        shelters=[],
    )
    screenings = {notice_id: SCREENING for notice_id in states}
    for excluded_id in ("3", "5", "7"):
        screenings[excluded_id] = replace(SCREENING, is_excluded=True)
    locations = {notice_id: LOCATION for notice_id in ("1", "2", "3", "5", "7")}
    return NoticeCatalog(snapshot, screenings, locations)


def test_catalog_shows_only_accepted_and_located_notices():
    catalog = make_catalog()
    core = catalog.to_core(lambda notice_id: [(720, 540)])
    assert [notice["id"] for notice in core["notices"]] == ["1", "2"]
    assert [row["desertionNo"] for row in catalog.shown_rows] == ["1", "2"]
    assert core["meta"] == {
        "collectedAt": "2026-12-25 08:36",
        "firstDay": "20261125",
        "lastDay": "20261225",
        "totalCount": 7,
        "protectedCount": 4,
        "excludedCount": 1,
        "shownCount": 2,
    }


def test_excluded_notice_stays_in_the_closed_list_only_if_returned():
    """소유자가 포기해 입양되거나 기증된 동물은 실종 동물이 아니다."""
    catalog = make_catalog()
    assert [notice["id"] for notice in catalog.to_more()["closed"]] == ["5"]
    assert catalog.counts.closed == 1
    assert catalog.counts.unlocated == 2


def test_catalog_uses_one_shelter_list_for_all_notices():
    catalog = make_catalog()
    core = catalog.to_core(lambda notice_id: [])
    records = core["notices"] + catalog.to_more()["closed"]
    assert len(core["shelters"]) == 1
    assert {record["shelter"] for record in records} == {0}

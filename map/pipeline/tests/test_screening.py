"""규칙 표와 개인정보 제거를 확인한다. 문구·번호·주소·이름은 모두 지어낸 것이다."""

import pytest

from pipeline.checks import PERSONAL_DATA
from pipeline.screening.address import (
    HANDOVER_RULES,
    HOME_PLACE_RULES,
    HOME_RULES,
    find_handover_reasons,
    is_private_home,
)
from pipeline.screening.adoption import ADOPTION_RULES
from pipeline.screening.cleaning import (
    clean_home_remark,
    clean_place,
    clean_remark,
    hide_house_number,
)
from pipeline.screening.condition import GRAPHIC_PHOTO_RULES
from pipeline.screening.matching import find_reasons
from pipeline.screening.ownership import DONATED_PLACE_RULES, OWNER_KNOWN_RULES
from pipeline.screening.personal import INCIDENT_RULES, PERSONAL_RULES

RULE_TABLES = (
    OWNER_KNOWN_RULES,
    DONATED_PLACE_RULES,
    ADOPTION_RULES,
    GRAPHIC_PHOTO_RULES,
    PERSONAL_RULES,
    INCIDENT_RULES,
    HOME_RULES,
    HOME_PLACE_RULES,
    HANDOVER_RULES,
)
RULES = [(table, rule) for table in RULE_TABLES for rule in table]


@pytest.mark.parametrize(
    ("rule", "phrase"),
    [(rule, phrase) for _, rule in RULES for phrase in rule.catches],
)
def test_rule_catches(rule, phrase):
    assert rule.matches(phrase)


@pytest.mark.parametrize(
    ("table", "phrase"),
    [(table, phrase) for table, rule in RULES for phrase in rule.ignores],
)
def test_no_rule_in_the_table_catches(table, phrase):
    assert find_reasons(table, phrase) == []


@pytest.mark.parametrize(
    "phrase",
    [
        "이동장 유기",
        "최근 유실",
        "무연고 입소",
        "주인 있는 개로 추정",
        "사람 손을 탄 듯함, 주인 잃은 강아지",
        "방사 예정",
        "예시119안전센터 인계",
        "애교의 소유자! 건강함",
        "삐죽털 소유자",
    ],
)
def test_owner_may_still_be_searching(phrase):
    assert find_reasons(OWNER_KNOWN_RULES, phrase) == []


class TestCleanRemark:
    @pytest.mark.parametrize(
        ("remark", "expected"),
        [
            ("온순함. 연락처 000-0000-0000", "온순함."),
            ("0000000000 문의, 갈색", "갈색"),
            ("예시구 문의 00-000-0000", ""),
            ("갈색, 메일 test@example.com", "갈색"),
            ("계좌 110-000-000000, 순함", "순함"),
            ("홍길동씨 신고, 순함", "순함"),
            ("신고자가 보호중. 구토", "구토"),
            ("사람을 잘 따름(신고인 임시보호중)", "사람을 잘 따름"),
            ("보호자 연락 안됨, 순함", "순함"),
            ("순함, 등록번호(410000000000000), 목줄", "순함, 등록번호 있음, 목줄"),
            ("견본아파트 101동 1203호 앞, 순함", "견본아파트 앞, 순함"),
            ("견본아파트 11층에서 발견, 순함", "견본아파트에서 발견, 순함"),
        ],
    )
    def test_personal_information_is_removed(self, remark, expected):
        cleaned = clean_remark(remark)

        assert cleaned.text == expected
        assert cleaned.reasons
        assert not any(rule.search(cleaned.text) for rule in PERSONAL_DATA.values())

    def test_incident_is_hidden_entirely(self):
        cleaned = clean_remark("주취자가 술에 취해 강아지 유기, 순함")

        assert cleaned == ("", ["incident"])

    @pytest.mark.parametrize(
        "remark",
        [
            "1.5개월 추정 , 5남매 중 막내 , 유일한 공주님!",
            "접종 완료(12/21), 5개월",
            "26-2955호(관리)469호(공고)",
            "2026-00548번 자견",
            "중구2-132",
            "몸무게 1.2kg",
            "빨간 목줄을 하고있었어요 주인분 찾아가주세요~",
            "아이가 주인을 찾고있습니다",
            "남자를 무서워함 여자를 잘 따름",
            "빈집 배회",
        ],
    )
    def test_harmless_remark_is_kept(self, remark):
        assert clean_remark(remark) == (remark, [])

    @pytest.mark.parametrize("remark", [None, "", " . ", "-"])
    def test_nothing_written(self, remark):
        assert clean_remark(remark) == ("", [])


class TestHomeRemark:
    def test_home_details_are_removed(self):
        remark = "신고자분의 집 마당에서 발견. 견본길 12에서 배회. 겁 많음"

        assert clean_home_remark(remark).text == "견본길에서 배회. 겁 많음"

    def test_temperament_next_to_home_details_is_kept(self):
        remark = "집마당으로들어와서가질않음 구조 온순함"

        assert clean_home_remark(remark) == ("온순함", ["home"])

    def test_remark_without_home_details_is_kept(self):
        assert clean_home_remark("온순함") == ("온순함", [])


class TestCleanPlace:
    @pytest.mark.parametrize(
        ("place", "expected"),
        [
            ("예시동 견본아파트 102동 302호", "예시동 견본아파트"),
            ("견본빌@ 206동 앞", "견본빌@ 앞"),
            ("견본아파트 106동앞", "견본아파트 앞"),
            ("견본아파트 1동 7-8라인", "견본아파트"),
            ("예시로887번길29 다 동", "예시로887번길29"),
            ("예시1길 5-12 101호", "예시1길 5-12"),
            ("예시로 12(4층)", "예시로 12"),
            ("견본마을2동", "견본마을"),
            ("견본빌라 가동 201호", "견본빌라"),
            ("예시로 357 107동", "예시로 357"),
            ("예시동 **-*, 2층", "예시동"),
            ("예시길 12 가정집", "예시길 가정집"),
            ("예시동 865-3 집 앞", "예시동 집 앞"),
            ("홍길동씨 댁 앞 견본길 3", "앞 견본길"),
            ("예시면 000-0000-0000", "예시면"),
        ],
    )
    def test_home_details_are_removed(self, place, expected):
        assert clean_place(place).text == expected

    @pytest.mark.parametrize(
        "place",
        [
            "예시1동 446-43",
            "예시4동 견본동 푸르지오",
            "견본1동 시장 뒷편",
            "예시4동 주민센터",
            "성수1가동",
            "견본역 2호선 3번 출구",
            "견본 5주공 편의점 앞",
            "예시로 38번길 17",
            "견본타워 지하2층",
            "예시면 견본리 42 / 견본로 1 인근",
            "예시길 1 주택가",
        ],
    )
    def test_public_place_is_kept(self, place):
        assert clean_place(place) == (place, [])


class TestHouseNumber:
    @pytest.mark.parametrize(
        ("place", "expected"),
        [
            ("예시면 견본로 1030-1", "예시면 견본로"),
            ("예시시견본면가상길43", "예시시견본면가상길"),
            ("예시리 산 19-1", "예시리"),
            ("예시로 11번길 15-11", "예시로 11번길"),
            ("예시로 1 / 견본리 2 인근", "예시로/ 견본리 인근"),
        ],
    )
    def test_only_the_street_remains(self, place, expected):
        assert hide_house_number(clean_place(place)) == (expected, ["home"])

    def test_place_without_a_number_is_unchanged(self):
        place = clean_place("예시면 견본리")

        assert hide_house_number(place) is place


@pytest.mark.parametrize(
    ("remark", "place", "expected"),
    [
        ("민원인 집 마당에 매일 옴", "견본로 1030-1", True),
        ("신고자 주택 주변을 배회", "견본길 42-2", True),
        ("신고인 임시보호중", "견본리 691", True),
        ("신고자가 구조 후 보호", "견본리 81-8 주변 도로", False),
        ("작은 몸집, 고집이 셈", "견본리 691", False),
    ],
)
def test_private_home(remark, place, expected):
    assert is_private_home(remark, place) is expected


@pytest.mark.parametrize(
    "place", ["예시119 부근", "예시시청 앞", "경찰서 사거리", "예시동물병원 주차장"]
)
def test_place_near_an_office_is_not_a_handover(place):
    assert find_handover_reasons(place) == []

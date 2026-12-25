"""규칙 표와 개인정보 제거를 확인한다. 문구·번호·주소·이름은 모두 지어낸 것이다."""

import re

import pytest

from pipeline.screening.address import (
    HANDOVER_RULES,
    HOME_PLACE_RULES,
    HOME_RULES,
    KEPT_RULES,
    UNIT_RULE,
    find_handover,
    find_private_home,
)
from pipeline.screening.adoption import ADOPTION_RULES
from pipeline.screening.cleaning import clean_home_remark, clean_place, clean_remark
from pipeline.screening.companions import TOGETHER_RULE
from pipeline.screening.condition import GRAPHIC_PHOTO_RULES
from pipeline.screening.matching import Match, find_matches
from pipeline.screening.ownership import DONATED_PLACE_RULES, OWNER_KNOWN_RULES
from pipeline.screening.personal import (
    CHIP_RULE,
    IDENTIFYING_RULES,
    INCIDENT_RULES,
    PERSONAL_RULES,
    REMARK_RULES,
)

RULE_TABLES = (
    OWNER_KNOWN_RULES,
    DONATED_PLACE_RULES,
    ADOPTION_RULES,
    GRAPHIC_PHOTO_RULES,
    IDENTIFYING_RULES,
    REMARK_RULES,
    INCIDENT_RULES,
    HOME_RULES,
    HOME_PLACE_RULES,
    KEPT_RULES,
    HANDOVER_RULES,
    (UNIT_RULE,),
    (CHIP_RULE,),
    (TOGETHER_RULE,),
)
RULES = [(table, rule) for table in RULE_TABLES for rule in table]


def list_catches(rules) -> list[str]:
    return [phrase for rule in rules for phrase in rule.catches]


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
    assert find_matches(table, phrase) == []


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
    assert find_matches(OWNER_KNOWN_RULES, phrase) == []


@pytest.mark.parametrize(
    "relative",
    [
        *("할머니", "할아버지", "할머님", "어르신", "독거노인", "노부부"),
        *("부모님", "모친", "부친", "아버지", "어머니", "아버님", "어머님"),
        *("남편", "아내"),
    ],
)
def test_family_of_the_owner_is_recognized(relative):
    assert find_matches(OWNER_KNOWN_RULES, f"{relative} 사망으로 입소")
    assert find_matches(PERSONAL_RULES, f"{relative}와 살던 개")


@pytest.mark.parametrize(
    "guess",
    [
        *("으로 추정", " 의심", "으로 보임", "으로 보여짐", "으로 보이는 개"),
        *("으로 보인다", "으로 짐작", "으로 예상", "같음", "인 듯"),
        *("견으로 추정", "묘로 추정", "된 고양이로 추정", "된 강아지로 추정"),
        *("된 개로 추정", "된 아이로 추정", "된 동물로 추정", "하신 분으로 추정"),
        *("한 사람으로 추정", "한 것으로 추정", "한 걸로 추정", "된 상태로 추정"),
    ],
)
def test_guess_is_not_a_fact(guess):
    """추정만으로 제외하면 소유자가 찾고 있는 동물이 지도에서 사라진다."""
    assert find_matches(OWNER_KNOWN_RULES, f"파양{guess}") == []


@pytest.mark.parametrize(
    "finder",
    [
        *("신고자", "신고인", "민원인", "제보자"),
        *("발견자", "목격자", "습득자", "구조자"),
    ],
)
def test_finder_is_always_removed(finder):
    assert clean_remark(f"{finder}가 병원에 데려감, 순함").text == "순함"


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
            ("신고자가 보호중. 기침", "기침"),
            ("애교가 많음(신고인 임시보호중)", "애교가 많음"),
            ("보호자 연락 안됨, 순함", "순함"),
            ("순함, 등록번호(410000000000000), 목줄", "순함, 등록번호 있음, 목줄"),
            ("견본아파트 101동 1203호 앞, 순함", "견본아파트 앞, 순함"),
            ("견본아파트 11층에서 발견, 순함", "견본아파트에서 발견, 순함"),
        ],
    )
    def test_personal_information_is_removed(self, remark, expected):
        cleaned = clean_remark(remark)

        assert cleaned.text == expected
        assert cleaned.matches

    @pytest.mark.parametrize("phrase", list_catches(PERSONAL_RULES))
    def test_only_the_personal_phrase_is_removed(self, phrase):
        cleaned = clean_remark(f"순함, {phrase}")

        assert cleaned.text.startswith("순함")
        assert find_matches(PERSONAL_RULES, cleaned.text) == []

    @pytest.mark.parametrize(
        "separator",
        [*("-", " ", ".", "/", "~", "_", "·", ",", ":", ")", " - ", ""), *"ㅡ–—－"],
    )
    @pytest.mark.parametrize("label", ["문의 ", "연락처-", "Tel-", ""])
    def test_phone_number_is_removed_in_any_notation(self, label, separator):
        number = separator.join(["010", "0000", "0000"])

        assert clean_remark(f"{label}{number}, 순함").text == "순함"
        assert clean_remark(f"{label}{number}- 문의, 순함").text == "순함"

    @pytest.mark.parametrize(
        "contact",
        [
            *("연락처 123-4567", "전화 123-4567", "휴대폰 1234567", "핸드폰 1234567"),
            *("폰번호 1234567", "tel 123-4567", "HP 1234567", "카톡 abcd1234"),
            *("카카오톡 abcd1234", "인스타 abcd1234", "아이디: abcd1234"),
        ],
    )
    def test_labelled_contact_is_removed(self, contact):
        assert clean_remark(f"{contact}, 순함").text == "순함"

    @pytest.mark.parametrize(
        "remark", ["https://example.com, 순함", "HP. 1234567, 순함"]
    )
    def test_everything_is_hidden_when_the_phrase_cannot_be_separated(self, remark):
        assert clean_remark(remark).text == ""

    def test_incident_is_hidden_entirely(self):
        cleaned = clean_remark("주취자가 술에 취해 강아지 유기, 순함")

        assert cleaned == ("", [Match("incident", "주취")])

    @pytest.mark.parametrize(
        "remark",
        [
            "1.5개월 추정 , 5남매 중 막내 , 유일한 공주님!",
            "접종 완료(12/21), 5개월",
            "26-123호(관리)45호(공고)",
            "2026-00123번 자견",
            "어미 2026-00391, 2026-00392, 2026-12-24 입소",
            "예시구2-132",
            "몸무게 1.2kg",
            "초록 목줄을 했어요 주인분 찾아가세요~",
            "아이가 주인을 찾고 있는 중",
            "남자를 경계함 여자를 좋아함",
            "빈집 배회",
            "동네 주민 요청으로 구조",
            "주민신고로 옴, 주민센터에서 보호",
        ],
    )
    def test_harmless_remark_is_kept(self, remark):
        assert clean_remark(remark) == (remark, [])

    @pytest.mark.parametrize("remark", [None, "", " . ", "-"])
    def test_nothing_written(self, remark):
        assert clean_remark(remark) == ("", [])


class TestHomeRemark:
    """발견 장소에서 번지를 지웠는지에 따라 집 설명을 다르게 다룬다."""

    @pytest.mark.parametrize("street", ["로", "길", "리", "동", "읍", "면", "동1가"])
    def test_number_after_a_street_is_removed(self, street):
        place = clean_place("견본길 12 집 앞")

        cleaned = clean_home_remark(f"견본{street} 12에서 배회", place)

        assert cleaned.text == f"견본{street}에서 배회"

    @pytest.mark.parametrize(
        "unit",
        [
            *("마리", "두", "개", "명", "회", "살", "세", "점", "년", "월", "일", "주"),
            *("시", "분", "kg", "㎏", "km", "cm", "m", "미터", "차", "단지"),
            *("호선", "로", "가", "동", "리", "구", "반"),
        ],
    )
    def test_quantity_is_not_a_house_number(self, unit):
        place = clean_place("견본길 12 집 앞")

        assert clean_home_remark(f"무리 3{unit}", place).text == f"무리 3{unit}"

    @pytest.mark.parametrize(
        ("remark", "expected"),
        [
            (
                "신고자분의 집 마당에서 발견. 견본길 12에서 배회. 겁 많음",
                "견본길에서 배회. 겁 많음",
            ),
            ("집마당에들어와나가지않음 포획 얌전함", "얌전함"),
            ("신고자 집 앞, 접종 완료(12/21), 5개월", "접종 완료(12/21), 5개월"),
            ("민원인 집 마당. 체중 3, 아가2, 꼬리 5cm", "체중 3, 아가2, 꼬리 5cm"),
            ("견본길 12에서 배회", "견본길에서 배회"),
            ("온순함", "온순함"),
        ],
    )
    def test_removed_house_number_is_not_revealed(self, remark, expected):
        place = clean_place("견본길 12 집 앞")

        assert place.is_house_number_removed
        assert clean_home_remark(remark, place).text == expected

    @pytest.mark.parametrize(
        ("remark", "expected"),
        [
            (
                "견본길 12 단독주택 마당에서 발견, 순함",
                "견본길 단독주택 마당에서 발견, 순함",
            ),
            ("빈집 배회", "빈집 배회"),
            ("[관리번호12] 마당에서 발견.", "[관리번호12] 마당에서 발견."),
        ],
    )
    def test_description_stays_when_the_place_had_no_number(self, remark, expected):
        place = clean_place("예시읍 견본리", remark)

        assert place.homes
        assert not place.is_house_number_removed
        assert clean_home_remark(remark, place).text == expected


class TestCleanPlace:
    @pytest.mark.parametrize(
        "location",
        ["앞", "옆", "뒤", "인근", "부근", "근처", "주변", "일대", "입구"],
    )
    def test_unit_is_removed_before_a_location(self, location):
        assert clean_place(f"견본빌라 101호{location}").text == f"견본빌라 {location}"
        assert clean_place(f"예시빌딩 3층{location}").text == f"예시빌딩 {location}"

    @pytest.mark.parametrize(
        "title",
        [
            *("할머니", "할아버지", "어르신", "이장님", "통장", "주무관", "팀장님"),
            *("과장", "계장", "소장님", "대표", "원장", "사장님", "여사", "선생님"),
            *("기사님", "경위", "경사", "경장", "순경"),
        ],
    )
    def test_name_with_a_title_is_removed(self, title):
        assert clean_place(f"예시리 12 홍길동 {title}").text == "예시리"

    @pytest.mark.parametrize(
        "housing",
        [
            *("아파트", "빌라", "마을", "맨션", "연립", "주공", "타운", "단지", "2차"),
            *("빌", "APT", "@"),
        ],
    )
    def test_building_number_is_removed(self, housing):
        assert clean_place(f"견본{housing} 2동 앞").text == f"견본{housing} 앞"

    @pytest.mark.parametrize(
        ("place", "expected"),
        [
            ("예시동 견본아파트 102동 302호", "예시동 견본아파트"),
            ("견본빌@ 206동 앞", "견본빌@ 앞"),
            ("견본아파트 106동앞", "견본아파트 앞"),
            ("견본아파트 106동주변", "견본아파트 주변"),
            ("견본아파트 1동 7-8라인", "견본아파트"),
            ("예시로887번길29 다 동", "예시로887번길29"),
            ("예시1길 5-12 101호", "예시1길 5-12"),
            ("견본빌라 101호뒤", "견본빌라 뒤"),
            ("견본빌라 101호 인근", "견본빌라 인근"),
            ("견본빌라 지하 2호", "견본빌라"),
            ("견본빌라 B02호", "견본빌라"),
            ("견본빌라 101호문앞", "견본빌라 문앞"),
            ("예시빌딩 3층 복도", "예시빌딩 복도"),
            ("예시로 12(4층)", "예시로 12"),
            ("예시빌딩 3층옆", "예시빌딩 옆"),
            ("견본마을2동", "견본마을"),
            ("견본빌라 가동 201호", "견본빌라"),
            ("예시로 357 107동", "예시로 357"),
            ("예시동 **-*, 2층", "예시동"),
            ("예시면 000-0000-0000", "예시면"),
            ("예시로 12 12가 3456 차량 밑", "예시로 12 차량 밑"),
            ("예시로 12 110-000-000000", "예시로 12"),
            ("예시리 홍길동 이장님", "예시리"),
            ("예시리 홍길동 이장 댁", "예시리 댁"),
        ],
    )
    def test_details_are_removed(self, place, expected):
        assert clean_place(place).text == expected

    @pytest.mark.parametrize("phrase", list_catches(IDENTIFYING_RULES))
    def test_identifying_phrase_is_removed(self, phrase):
        cleaned = clean_place(f"예시공원 {phrase}")

        assert cleaned.text.startswith("예시공원")
        assert find_matches(IDENTIFYING_RULES, cleaned.text) == []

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
            "예시로 12 할머니국밥 앞",
            "예시읍 고운병원장례식장 앞",
            "예시읍 신축공사장 옆",
            "이견본선생묘 12",
            "예시로 12 차량번호판제작소",
        ],
    )
    def test_public_place_is_kept(self, place):
        assert clean_place(place) == (place, [], [], False)


class TestHouseNumber:
    @pytest.mark.parametrize("place", list_catches(HOME_PLACE_RULES))
    def test_number_of_a_private_home_is_removed(self, place):
        cleaned = clean_place(place)

        assert cleaned.is_house_number_removed
        assert re.search(r"\d", cleaned.text) is None

    @pytest.mark.parametrize(
        "house",
        [
            *("빈집", "옆집", "앞집", "뒷집", "윗집", "아랫집", "시골집", "이웃집"),
            *("우리집", "외딴집", "주인집", "가정집", "남의집", "농가집", "주민댁"),
            *("집 마당", "집 안", "집 내부", "집 현관", "집 대문", "집 테라스"),
            *("집 담 옆", "주택 뒤"),
        ],
    )
    def test_every_word_for_a_home_hides_the_number(self, house):
        assert clean_place(f"예시길 12 {house}").text == f"예시길 {house}"

    @pytest.mark.parametrize(
        ("place", "expected"),
        [
            ("예시면 견본로 1030-1", "예시면 견본로"),
            ("예시시견본면가상길43", "예시시견본면가상길"),
            ("예시리 산 19-1", "예시리"),
            ("예시로 11번길 15-11", "예시로 11번길"),
            ("예시로 168 번길 11-2", "예시로 168 번길"),
            ("예시동1가 62-12", "예시동1가"),
            ("예시리 4구 12", "예시리 4구"),
            ("예시로 1 / 견본리 2 인근", "예시로/ 견본리 인근"),
            ("예시리 12 길가", "예시리 길가"),
            ("견본마을 52-3 주택 앞", "견본마을 주택 앞"),
            ("견본마을 12 집", "견본마을 집"),
            ("견본마을 12 옆", "견본마을 옆"),
            ("견본마을 12(뒷산)", "견본마을 (뒷산)"),
            ("예시길 2층집", "예시길 2층집"),
            ("예시리 12 홍길동 이장님 댁 앞", "예시리 댁 앞"),
            ("홍길동씨 댁 앞 견본길 3", "앞 견본길"),
        ],
    )
    def test_only_the_street_remains(self, place, expected):
        assert clean_place(place, "신고자 집").text == expected

    @pytest.mark.parametrize(
        "building", ["주차장", "회관", "시장", "점포", "세탁소", "개인주택", "일대"]
    )
    def test_building_is_not_read_as_a_unit(self, building):
        assert clean_place(f"예시로 30 {building}", "신고자 집").text == (
            f"예시로 {building}"
        )

    def test_place_without_a_number_is_unchanged(self):
        place = clean_place("예시면 견본리", "신고자 집")

        assert place.text == "예시면 견본리"
        assert place.homes
        assert not place.is_house_number_removed


@pytest.mark.parametrize(
    ("remark", "place", "is_home"),
    [
        ("민원인 집 마당에 매일 옴", "견본로 1030-1", True),
        ("신고자 주택 주변을 배회", "견본길 42-2", True),
        ("신고인 임시보호중", "견본리 691", True),
        ("신고자가 구조 후 보호", "견본리 81-8 주변 도로", False),
        ("신고자가 보호중", "견본리 81-8 주변 도로", False),
        ("작은 몸집, 고집이 셈", "견본리 691", False),
        ("순함", "예시리 12 홍길동 이장님", True),
        ("순함", "예시리 12 홍길동씨", True),
        ("순함", "예시리 12", False),
    ],
)
def test_private_home(remark, place, is_home):
    assert bool(find_private_home(remark, place)) is is_home


@pytest.mark.parametrize("place", list_catches(HANDOVER_RULES))
def test_office_is_a_handover(place):
    assert find_handover(place)


@pytest.mark.parametrize(
    "place",
    [
        *("예시119 부근", "예시시청 앞", "경찰서 사거리", "예시동물병원 주차장"),
        *("예시소방서 입구", "예시지구대 건너편", "예시파출소 맞은편"),
        *("예시구청 골목", "예시도청 정류장", "예시소방서 교차로"),
    ],
)
def test_place_near_an_office_is_not_a_handover(place):
    assert find_handover(place) == []

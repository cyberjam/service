"""장소 이름을 다루는 규칙. 기준 데이터를 만들 때(tools)도 같은 규칙을 쓴다."""

import re

SYMBOLS = re.compile(r"[\s\u200b()\[\]{}<>「」'\"“”‘’·.,:;/_~!?*※○●■□▶→+]")

MIN_NAME_LENGTH = 3
MAX_NAME_LENGTH = 22
# 세 글자 이름은 역, 항, 다리, 산, 하천일 때만 시설로 본다
SHORT_FACILITY_ENDINGS = "역항교산천"
REGION_OR_ROAD_ENDINGS = "로길읍면동리"
# '시민회관길'처럼 도로나 지역 이름과 구별되지 않는 짧은 이름은 쓰지 않는다
MIN_REGION_LIKE_LENGTH = 6
GENERIC_PLACES = """
    근린공원 어린이공원 체육공원 소공원 중앙공원 수변공원 문화공원 도시공원 마을공원 공원
    놀이터 산책로 축구장 테니스장 체육관 도서관 저수지 공동묘지 테마파크 주차장 공영주차장
    지하주차장 초등학교 중학교 고등학교 대학교 어린이집 유치원 태권도 교회 병원 동물병원
    주민센터 행정복지센터 파출소 지구대 소방서 경찰서 우체국 마을회관 경로당 노인정
    사거리 삼거리 오거리 버스정류장 정류장 고속도로 국도 휴게소 주유소 세차장 도로변 골목길
    입구 후문 정문 마을입구 시장 전통시장 마트 편의점 식당 카페 모텔 펜션 무인텔 미용실
    부동산 부동산중개 고물상 철물점 재활용센터 관리사무소 공사장 공장 창고 농장 목장 동물농장
    아파트 빌라 원룸 유기동물 동물보호센터 유기동물보호소 보호센터 보호소 고양이 강아지
"""
# 한 시군구에도 여러 곳이 있는 상표
COMMON_BRANDS = """
    현대아파트 삼성아파트 주공아파트 한신아파트 우성아파트 대림아파트 자이아파트 농협
    하나로마트 세븐일레븐 이마트 다이소 미니스톱 노브랜드 스타벅스 이디야커피 메가커피
    컴포즈커피 파리바게뜨 맥도날드 롯데리아 버거킹 삼겹살 자동차
"""
GENERIC_NAMES = frozenset((GENERIC_PLACES + COMMON_BRANDS).split())

# 장소 이름 바로 뒤에 붙는 말
WORDS_AFTER_NAME = """
    앞 옆 뒤 부근 근처 인근 주변 일대 건너 맞은편 안쪽 에서 입구 정문 후문 주차장 운동장
    승강장 정류장 사무실 당직실 사거리 삼거리 교차로 단지
"""
# 이름이 끝나는 자리. '안'과 '내'는 다른 말의 일부일 때가 많아 낱말이 끝날 때만 본다
NAME_END = rf"(?={'|'.join(WORDS_AFTER_NAME.split())}|[안내]?(?:[\s()]|$)|\d)"


def normalize(text: str) -> str:
    """공백과 기호를 뺀다. 기준 데이터의 이름도 같은 방법으로 바꿔 두었다."""
    return SYMBOLS.sub("", text)


def shorten_town_name(name: str) -> set[str]:
    """번호를 뺀 읍면동 이름. 정자1동 → 정자동, 신림제2동 → 신림동과 신림2동"""
    without_number = re.sub(r"제?\d+(?:[·.]\d+)*(동|가)$", r"\1", name)
    without_order = re.sub(r"제(\d+동)$", r"\1", name)
    return {without_number, without_order} - {name}


def may_be_facility(name: str) -> bool:
    """시설·상호로 찾을 만큼 뚜렷한 이름인지."""
    if not MIN_NAME_LENGTH <= len(name) <= MAX_NAME_LENGTH or name in GENERIC_NAMES:
        return False
    if re.match("[0-9-]", name):
        return False
    if name[-1] in REGION_OR_ROAD_ENDINGS:
        return len(name) >= MIN_REGION_LIKE_LENGTH
    return len(name) > MIN_NAME_LENGTH or name[-1] in SHORT_FACILITY_ENDINGS

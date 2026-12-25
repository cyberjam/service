"""공공데이터 API 가 돌려주는 행의 형식과, 형식이 바뀌었는지 확인하는 규칙.

파이프라인이 읽는 필드만 적었다. 값은 모두 문자열이고 날짜는 '20261225' 형식이다.
API 는 비어 있는 값의 필드를 생략하므로, NotRequired 인 필드는 없을 때를 처리해야 한다.
"""

from collections.abc import Sequence
from typing import NotRequired, TypedDict


class NoticeRow(TypedDict):
    """유기동물 공고 한 건."""

    desertionNo: str  # 공고 id. 숫자 15자리
    noticeNo: str  # 공고번호. '경기-수원-2026-00001'
    noticeSdt: str  # 공고 시작일
    noticeEdt: str  # 공고 종료일
    processState: str  # 처리 상태. '보호중', '종료(반환)'
    happenDt: str  # 발견일

    happenPlace: NotRequired[str]  # 발견 장소. 보호소가 자유롭게 적는다
    orgNm: NotRequired[str]  # 관할 시·군·구

    upKindNm: NotRequired[str]  # 축종. '개', '고양이', '기타'
    kindNm: NotRequired[str]  # 품종. 분류에 없으면 '기타'
    kindFullNm: NotRequired[str]  # 축종과, 보호소가 직접 적은 품종. '[개] 믹스견'
    colorCd: NotRequired[str]  # 색상. '갈색&흰색'
    age: NotRequired[str]  # 태어난 해. '2026(60일미만)(년생)'
    weight: NotRequired[str]  # 체중. '3(Kg)'
    sexCd: NotRequired[str]  # 성별. 'M', 'F', 'Q'(모름)
    neuterYn: NotRequired[str]  # 중성화 여부. 'Y', 'N', 'U'(모름)

    # 특징과 건강 상태. 보호소가 자유롭게 적는다
    specialMark: NotRequired[str]
    sfeSoci: NotRequired[str]
    sfeHealth: NotRequired[str]
    etcBigo: NotRequired[str]

    careRegNo: NotRequired[str]  # 보호소 번호
    careNm: NotRequired[str]  # 보호소 이름
    careTel: NotRequired[str]  # 보호소 전화번호
    careAddr: NotRequired[str]  # 보호소 주소

    # 원본 사진 주소. 사진 수만큼 있다
    popfile1: NotRequired[str]
    popfile2: NotRequired[str]
    popfile3: NotRequired[str]
    popfile4: NotRequired[str]
    popfile5: NotRequired[str]
    popfile6: NotRequired[str]
    popfile7: NotRequired[str]
    popfile8: NotRequired[str]


class ShelterRow(TypedDict):
    """국가동물보호정보시스템에 등록된 보호소 한 곳."""

    careRegNo: str  # 보호소 번호
    careNm: NotRequired[str]  # 이름
    orgNm: NotRequired[str]  # 관할 시·군·구
    careTel: NotRequired[str]  # 전화번호


# 보호소에 따라 비어 있을 수는 있어도, 대부분의 공고에는 있어야 하는 필드
COMMON_FIELDS = (
    *sorted(NoticeRow.__required_keys__),
    *("happenPlace", "orgNm", "upKindNm", "kindNm", "colorCd", "age", "weight"),
    *("sexCd", "specialMark", "careNm", "careTel", "popfile1"),
)
MIN_FILLED_RATIO = 0.9


def find_vanished_fields(rows: Sequence[NoticeRow]) -> list[str]:
    """대부분의 공고에서 비어 있는 필드. API 의 응답 형식이 바뀌면 생긴다."""
    minimum_count = len(rows) * MIN_FILLED_RATIO
    return [
        field
        for field in COMMON_FIELDS
        if sum(bool(row.get(field)) for row in rows) < minimum_count
    ]


def missing_required_fields(row: NoticeRow) -> list[str]:
    """지도에 표시하는 데 꼭 필요한데 비어 있는 필드."""
    return [field for field in NoticeRow.__required_keys__ if not row.get(field)]

"""공고 하나의 검수 결과."""

from dataclasses import dataclass, field
from enum import StrEnum
from typing import NamedTuple


class Judgement(StrEnum):
    """검수가 공고에 내리는 판정."""

    EXCLUSION = "제외"
    GRAPHIC_PHOTO = "사진 가림"
    ADOPTION = "입양 예정"
    HANDOVER = "인계 장소"
    PLACE = "발견 장소에서 지움"
    REMARK = "특이사항에서 지움"


class Evidence(NamedTuple):
    """판정의 근거. 규칙의 이유와, 공고 문구에서 규칙에 맞은 부분."""

    judgement: Judgement
    reason: str
    words: str


@dataclass(frozen=True)
class Screening:
    """공고 하나의 검수 결과. 발견 장소와 특이사항은 개인정보를 지운 것이다."""

    # 소유자가 확인됐거나 소유자가 맡긴 동물이라 지도에 표시하지 않는다
    is_excluded: bool = False
    # 부상이나 질병이 사진에 드러날 수 있어 가려 둔다
    has_graphic_photo: bool = False
    is_adoption_pending: bool = False
    # 발견 장소에 동물을 맡긴 기관이 적혀 있다
    is_handed_over: bool = False
    found_place: str = ""
    remark: str = ""
    # 지우기 전의 문구가 들어 있어 실행 로그에 나오지 않게 한다
    evidence: tuple[Evidence, ...] = field(default=(), repr=False)

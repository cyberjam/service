"""공고 하나의 검수 결과."""

from dataclasses import dataclass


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
    # 근거가 된 규칙. '판정:규칙 이름'
    reasons: tuple[str, ...] = ()

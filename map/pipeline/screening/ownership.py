"""소유자가 확인된 공고를 찾는 규칙."""

from .matching import OWNER, RELATIVE, Rule, any_of, verbose

GUESSED_SUBJECTS = (
    *("견", "묘", "된", "한", "하신", "던", "개", "고양이", "강아지", "아이"),
    *("동물", "것", "걸", "분", "사람", "상태"),
)
GUESSES = (
    *("추정", "의심", "보임", "보여", "보이", "보인", "짐작", "예상", "같", "듯"),
)
# 바로 뒤에 추정 표현이 오면 확인된 사실이 아니다. '사육포기한 것으로 보임'
CERTAIN = rf"""(?!
    (?:\s*{any_of(GUESSED_SUBJECTS)})*
    \s*(?:으로|로|인|이|을|처럼)?
    \s*{any_of(GUESSES)}
)"""

OWNER_OR_FAMILY = rf"(?:{OWNER}|가족|가정)"
KEEPER = rf"(?:{OWNER}|{RELATIVE}|(?:키우|기르|돌보|함께\s*살)던\s*(?:분|사람))"
KEEPER_IS = rf"""
    {KEEPER}(?:의|이|가|께서)?\s*(?:무연고\s*|갑작스러운\s*|갑작스런\s*)?
"""

# 소유자가 확인됐거나 소유자가 인계·포기해 실종 동물이 아닌 공고.
# 잘못 걸리면 실종 동물이 지도에서 사라지므로 확실한 표현만 넣는다.
OWNER_KNOWN_RULES = (
    Rule(
        "owner_return",
        verbose(
            r"""
            반환\s*(?:처리\s*)?(?:예정(?!이었)|완료|진행\s*중|대기|됨|하기로)
            |반환\s*처리
            """
        ),
        catches=(
            "칩있음_반환예정",
            "반환처리 예정",
            "반환 대기중",
            "제거 후 반환처리함",
        ),
        ignores=("반환 불가", "미반환 시 입양", "공고 중 반환 외 문의x"),
    ),
    Rule(
        "owner_return",
        verbose(r"귀가\s*(?:예정|조치|완료)"),
        catches=("귀가예정", "귀가 완료"),
        ignores=("귀가 작은 편", "귀가 예쁨"),
    ),
    Rule(
        "owner_return",
        verbose(r"(?:현장|(?:구조|포획)\s*후)\s*반환(?!\s*(?:안|불|못|거))"),
        catches=("포획 업체 현장 반환", "구조 후 반환"),
        ignores=("구조 후 반환 안됨",),
    ),
    Rule(
        "owner_return",
        verbose(
            rf"""
            {OWNER}(?:에게|께|한테)?\s*(?:바로\s*)?반환
            (?!\s*(?:안|불|못|거|시|외|문의|원|희망|바라|요망|요청|되지|하지|가능))
            """
        ),
        catches=("주인반환", "주인에게 바로 반환"),
        ignores=("주인 반환 희망", "보호자 반환 안됨"),
    ),
    Rule(
        "owner_contact",
        verbose(
            rf"""
            {OWNER}\s*(?:과|와|이랑|랑|하고|이|가|에게|께서|께|한테|측|쪽)?
            \s*(?:이미\s*)?(?:연락|통화|연결)(?:이|을)?
            \s*(?:됨|됐|되었|되어|된|완료|중(?!\s*(?:두절|단))|닿(?!지))
            """
        ),
        catches=("보호자와 연락됨", "주인연락됨", "소유주 연락중", "견주와 연락완료"),
        ignores=("보호자 연락 안됨", "보호자 연락되지 않음", "견주와 연락이 닿지 않음"),
    ),
    Rule(
        "owner_found",
        verbose(
            rf"""
            {OWNER}(?:이|가|을|를)?\s*(?:
                찾음|찾았(?!으면)|찾아\s*(?:감|갔|왔|옴)|나타(?:남|났)
                |확인\s*(?:됨|완료|되었|됐|(?:후\s*)?(?:인계|반환))
            )
            """
        ),
        catches=("주인 찾음", "소유자 확인됨", "견주 확인 인계 예정"),
        ignores=("주인을 찾습니다", "주인 찾았으면 좋겠어요", "소유자 확인 불가"),
    ),
    Rule(
        "owner_found",
        verbose(
            rf"""
            {OWNER}(?:이|가|을|를)?\s*(?:
                (?:방문|내원)\s*(?:예정|완료)|데리러|데려\s*(?:감|갔|가기로|갈)
                |(?:찾아가|찾으러\s*오|오시|오)기로
            )
            """
        ),
        catches=("보호자 방문 예정", "견주가 찾아가기로 함", "주인이 데리러 옴"),
        ignores=("보호자 방문 요망", "주인분 찾아가주세요"),
    ),
    Rule(
        "owner_found",
        verbose(
            rf"""
            {OWNER_OR_FAMILY}(?:에게|께|한테|측에)?
            \s*(?:인계|인도)\s*(?:예정|완료|함|됨|하기로)
            |{OWNER_OR_FAMILY}의?\s*품(?:으로|에)\s*(?:
                돌아(?:감|갔(?!으면)|갈\s*예정|가기로)|안(?:김|겼(?!으면)))
            """
        ),
        catches=("견주에게 인계 예정", "가족 품으로 돌아감"),
        ignores=("센터로 인계 예정", "가족 품으로 돌아가길"),
    ),
    Rule(
        "owner_found",
        verbose(r"(?:분실|실종)\s*(?:신고\s*)?접수\s*(?:된|됨|되어|되었)"),
        catches=("분실 신고 접수된 아이", "실종접수된 강아지"),
        ignores=("유기 신고 접수", "분실견으로 추정"),
    ),
    Rule(
        "owner_surrender",
        verbose(rf"인수제{CERTAIN}"),
        catches=("동물인수제", "인수제로 입소"),
        ignores=("인수제로 추정", "인수동 주민센터"),
    ),
    Rule(
        "owner_surrender",
        verbose(
            rf"""
            (?<!에서)(?<!에서\s)
            (?:동물\s*인수(?!자)|인수\s*(?:견|묘|동물)){CERTAIN}
            """
        ),
        catches=("인수견", "동물인수, 순함"),
        ignores=("소방서에서 동물 인수", "예시시청에서 인수"),
    ),
    Rule(
        "owner_surrender",
        verbose(rf"(?:긴급\s*보호\s*동물|파양|소유권?\s*(?:을|를)?\s*포기){CERTAIN}"),
        catches=("소유권포기 3살추정", "파양견", "긴급보호동물"),
        ignores=("파양된 것으로 보임", "소유권 포기 의심"),
    ),
    Rule(
        "owner_surrender",
        verbose(rf"(?:사육|양육|{OWNER})\s*(?:을|를|이|가)?\s*포기{CERTAIN}"),
        catches=("사육포기견으로 입소", "보호자가 포기"),
        ignores=("사육포기로 추정됨", "사육 포기한 것으로 보임"),
    ),
    Rule(
        "owner_surrender",
        verbose(rf"(?:인수|반환|인도)\s*(?:를|을)?\s*(?:거부|거절|포기){CERTAIN}"),
        catches=("보호자 인수 거부", "반환을 포기"),
        ignores=("접근 거부",),
    ),
    Rule(
        "owner_surrender",
        verbose(
            rf"""
            {OWNER}(?:이|가|께서)?
            \s*직접\s*(?:인계|인도|입소|데려|데리고|맡){CERTAIN}
            |{OWNER}(?:의|이|가)?\s*인수\s*(?:신청|의뢰|요청){CERTAIN}
            """
        ),
        catches=("견주가 직접 데려옴", "소유자의 인수신청"),
        ignores=("신고자가 직접 데려옴",),
    ),
    Rule(
        "owner_surrender",
        verbose(
            rf"""
            (?:더\s*이상\s*(?:못\s*키|키우지\s*못)
                |키울\s*수\s*(?:가\s*)?없(?:어|게|음)
            ){CERTAIN}
            """
        ),
        catches=("더 이상 키우지 못함", "키울 수 없어 맡김"),
        ignores=("키울 수 있는 분",),
    ),
    Rule(
        "owner_unable",
        verbose(
            rf"""
            {KEEPER_IS}
            (?:사망|별세|작고|돌아가(?:심|셔|셨|신)|고독사){CERTAIN}
            """
        ),
        catches=("보호자분 사망", "견주 무연고 사망", "할머니가 돌아가셔서"),
        ignores=("어미 사망", "보호자 사망 추정"),
    ),
    Rule(
        "owner_unable",
        verbose(
            rf"""
            {KEEPER_IS}
            (?:입원|요양|투병|치매|암\s*(?:투병|진단)|질병|병환
                |건강\s*(?:문제|악화|상|사유|이\s*(?:안|좋지|나빠))
            ){CERTAIN}
            """
        ),
        catches=("보호자 입원으로 입소", "주인 건강 악화로 입양공고"),
        ignores=("동물병원 입원", "건강 양호"),
    ),
    Rule(
        "owner_unable",
        verbose(
            rf"""
            {KEEPER_IS}
            (?:구속|수감|교도소|구치소|군?\s*입대|이민|출국
                |이사\s*(?:가|후|로|하|때문)|(?:개인\s*)?사정|일신상
                |경제적?\s*(?:사정|문제|이유|형편|어려)
            ){CERTAIN}
            """
        ),
        catches=("견주의 일신상의 사유", "주인이 이사가면서", "견주가 교도소에 있음"),
        ignores=("보호소 사정으로 이동",),
    ),
    Rule(
        "raised_home",
        verbose(rf"집에서\s*(?:자람|자랐|(?:키우|기르)던){CERTAIN}"),
        catches=("새끼 때부터 집에서 자람",),
        ignores=("집에서 키우던 개로 보임", "따뜻한 집에서 살고 싶어요"),
    ),
    Rule(
        "seized",
        verbose(r"(?:학대|방임)[^,/.\n]{0,12}(?:격리|압수|몰수|분리)|피학대\s*동물"),
        catches=("학대로 격리 조치", "피학대동물"),
        ignores=("전염병 격리 중", "학대 의심"),
    ),
)
# 보호소는 소유자가 기증한 동물의 발견 장소에 '(기증)보호소 이름'을 적는다.
DONATED_PLACE_RULES = (
    Rule(
        "donated",
        verbose("기증"),
        catches=("(기증)예시동물보호센터",),
        ignores=("예시동물보호센터",),
    ),
)
# 소유자가 직접 넘긴 공고. 함께 들어온 어미와 새끼도 실종 동물이 아니다.
SURRENDER_REASONS = frozenset(
    {"owner_surrender", "owner_unable", "raised_home", "donated"}
)

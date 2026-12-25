"""발견 장소와 특이사항에서 개인정보를 지운다."""

import re
from collections.abc import Sequence
from typing import NamedTuple

from .address import (
    HOME_PLACE_RULES,
    HOME_RULES,
    MASKED_NUMBER,
    remove_house_numbers,
    remove_units,
)
from .matching import Rule, find_reasons, verbose
from .personal import (
    CHIP_NUMBER,
    CONTACT_RULES,
    INCIDENT_RULES,
    NAME_RULE,
    PERSONAL_RULES,
)
from .text import has_content, one_line, tidy

HOME = "home"
REGISTERED = "등록번호 있음"

PARENTHESIZED = re.compile(r"\([^()]*\)")
# 문장부호로 마디를 나눈다. '1.5개월', '12/21', 이메일 안의 부호에서는 나누지 않는다.
PHRASE_BREAK = verbose(r"((?:(?<![0-9A-Za-z])[,./;!?]|[,./;!?](?![0-9A-Za-z]))+\s*)")
# 띄어쓰기로만 이어진 마디의 뒤쪽에서 살릴 성격·나이 표현
TRAIT = verbose(
    r"""
    (?:^|\s)(?P<trait>(?:매우|아주|엄청|너무|약간|조금)?\s*(?:
        온순|순하|순함|얌전|활발|사람|겁|경계|애교|귀여|착하|착함
        |건강(?:함|하|한|양호|상태)|털|생후|\d{1,2}(?:~\d{1,2})?\s*(?:개월|살|세)
    )\S*(?:\s.*)?)$
    """
)


class Cleaned(NamedTuple):
    """개인정보를 지운 문구와 지운 이유."""

    text: str
    reasons: list[str]

    @property
    def is_home(self) -> bool:
        """개인 집으로 보고 번지를 지웠는지 확인한다."""
        return HOME in self.reasons


def clean_place(text: str) -> Cleaned:
    """동·호수와 층, 연락처, 이름을 지운다. 개인 집으로 적힌 곳은 번지도 지운다."""
    reasons = []
    without_units = remove_units(text)
    if without_units != text:
        text = tidy(MASKED_NUMBER.sub(" ", without_units))
        reasons.append("unit")
    for rule in (*CONTACT_RULES, NAME_RULE):
        if rule.matches(text):
            text = tidy(rule.remove_from(text))
            reasons.append(rule.reason)
    place = Cleaned(text, reasons)
    mentions_home = find_reasons(HOME_PLACE_RULES, text)
    if mentions_home or NAME_RULE.reason in reasons:
        return hide_house_number(place)
    return place


def hide_house_number(place: Cleaned) -> Cleaned:
    """번지를 지워 어느 집인지 알 수 없게 한다."""
    street = remove_house_numbers(place.text)
    if place.is_home or street == tidy(place.text):
        return place
    return Cleaned(street, [*place.reasons, HOME])


def clean_remark(text: str | None, rules: Sequence[Rule] = PERSONAL_RULES) -> Cleaned:
    """개인정보가 든 마디만 빼고, 사건 경위를 적은 문구는 전체를 비운다."""
    text = one_line(text)
    incidents = find_reasons(INCIDENT_RULES, text)
    if incidents or not has_content(text):
        return Cleaned("", incidents)
    masked = remove_units(CHIP_NUMBER.sub(_replace_chip_number, text))
    reasons = ["masked"] if masked != text else []
    reasons += find_reasons(rules, masked)
    if not reasons:
        return Cleaned(text, [])
    kept = tidy(_drop_personal_phrases(masked, rules))
    # 마디로 나눠도 개인정보가 남으면 전체를 숨긴다.
    return Cleaned("" if find_reasons(rules, kept) else kept, reasons)


def clean_home_remark(text: str | None) -> Cleaned:
    """개인 집에서 발견한 공고는 집이라는 말과 번지까지 지운다."""
    remark = clean_remark(text, (*PERSONAL_RULES, *HOME_RULES))
    if not remark.reasons:
        return remark
    return Cleaned(remove_house_numbers(remark.text), remark.reasons)


def _drop_personal_phrases(text: str, rules: Sequence[Rule]) -> str:
    """개인정보가 든 괄호와 마디를 뺀다."""
    for parenthesized in PARENTHESIZED.findall(text):
        if find_reasons(rules, parenthesized):
            text = text.replace(parenthesized, "")
    pieces = PHRASE_BREAK.split(text)
    phrases = (_keep_trait(phrase, rules) for phrase in pieces[::2])
    breaks = [*pieces[1::2], ""]
    return "".join(
        phrase + phrase_break
        for phrase, phrase_break in zip(phrases, breaks, strict=True)
        if phrase.strip()
    )


def _keep_trait(phrase: str, rules: Sequence[Rule]) -> str:
    """개인정보가 든 마디에서는 뒤쪽의 성격·나이 표현만 남긴다."""
    if not find_reasons(rules, phrase):
        return phrase
    trait = TRAIT.search(phrase)
    if trait is None or find_reasons(rules, trait["trait"]):
        return ""
    return trait["trait"].strip()


def _replace_chip_number(match: re.Match[str]) -> str:
    return REGISTERED if match["label"] else ""

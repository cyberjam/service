"""발견 장소와 특이사항에서 개인정보를 지운다."""

import re
from collections.abc import Sequence
from typing import NamedTuple

from .address import (
    HOME_RULES,
    MASKED_NUMBER,
    UNIT_RULE,
    find_private_home,
    remove_house_numbers,
    remove_street_numbers,
)
from .matching import Match, Rule, find_matches, verbose
from .personal import CHIP_RULE, IDENTIFYING_RULES, INCIDENT_RULES, PERSONAL_RULES
from .text import has_content, one_line, tidy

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
    """개인정보를 지운 문구와, 지운 근거."""

    text: str
    matches: list[Match]


class CleanedPlace(NamedTuple):
    """개인정보를 지운 발견 장소."""

    text: str
    matches: list[Match]
    # 개인 집이라는 근거. 지울 번지가 적혀 있지 않아도 남긴다.
    homes: list[Match]
    is_house_number_removed: bool


def clean_place(text: str, remark: str = "") -> CleanedPlace:
    """동·호수와 층, 번호, 이름을 지운다.

    장소나 특이사항에 개인 집이라고 적혀 있으면 번지까지 지운다.
    """
    homes = find_private_home(remark, text)
    place = _remove_identifying_parts(text)
    street = remove_house_numbers(place.text) if homes else place.text
    is_removed = street != place.text
    return CleanedPlace(
        text=tidy(street) if is_removed else place.text,
        matches=[*place.matches, *homes] if is_removed else place.matches,
        homes=homes,
        is_house_number_removed=is_removed,
    )


def clean_remark(text: str | None, rules: Sequence[Rule] = PERSONAL_RULES) -> Cleaned:
    """개인정보가 든 마디만 빼고, 사건 경위를 적은 문구는 전체를 비운다."""
    text = one_line(text)
    incidents = find_matches(INCIDENT_RULES, text)
    if incidents or not has_content(text):
        return Cleaned("", incidents)
    masked = UNIT_RULE.remove_from(CHIP_RULE.pattern.sub(_replace_chip_number, text))
    matches = find_matches((CHIP_RULE, UNIT_RULE), text) + find_matches(rules, masked)
    if not matches:
        return Cleaned(text, [])
    kept = tidy(_drop_personal_phrases(masked, rules))
    # 마디로 나눠도 개인정보가 남으면 전체를 숨긴다.
    return Cleaned("" if find_matches(rules, kept) else kept, matches)


def clean_home_remark(text: str | None, place: CleanedPlace) -> Cleaned:
    """개인 집에서 발견한 공고는 특이사항에 적힌 번지도 지운다.

    발견 장소에서 번지를 지웠으면 어느 집인지 짐작할 수 있는 집 설명까지 지운다.
    """
    home_rules = HOME_RULES if place.is_house_number_removed else ()
    remark = clean_remark(text, (*PERSONAL_RULES, *home_rules))
    street = remove_street_numbers(remark.text)
    if street == remark.text:
        return remark
    return Cleaned(tidy(street), [*remark.matches, *place.homes])


def _remove_identifying_parts(place: str) -> Cleaned:
    """장소는 마디로 나뉘지 않아 규칙에 맞은 부분만 지운다."""
    matches = find_matches((UNIT_RULE,), place)
    if matches:
        place = tidy(MASKED_NUMBER.sub(" ", UNIT_RULE.remove_from(place)))
    for rule in IDENTIFYING_RULES:
        if rule.matches(place):
            matches += find_matches((rule,), place)
            place = tidy(rule.remove_from(place))
    return Cleaned(place, matches)


def _drop_personal_phrases(text: str, rules: Sequence[Rule]) -> str:
    """개인정보가 든 괄호와 마디를 뺀다."""
    for parenthesized in PARENTHESIZED.findall(text):
        if find_matches(rules, parenthesized):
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
    if not find_matches(rules, phrase):
        return phrase
    trait = TRAIT.search(phrase)
    if trait is None or find_matches(rules, trait["trait"]):
        return ""
    return trait["trait"].strip()


def _replace_chip_number(match: re.Match[str]) -> str:
    return REGISTERED if match["label"] else ""

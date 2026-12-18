"""The relics' Clone Token (190000059, data/custom-tokens.json; user, 2026-12-12): Machine Duplication and Machine King's
Coating summon it as a Machine with the Engine Token's art instead of the official Clone Token. Its name and text go
into data/i18n/cards/<lang>.json for the 9 languages and Arabic. The name is each language's official Clone Token name
(the 86871615 entry; Arabic uses the "رمز استنساخ" of its Machine Duplication text), and the relic names are the ones
data/i18n/ui/<lang>.json uses. Only adds missing entries: an existing one (Arabic included) is never replaced. Each
file is written back in its own layout (compact, or indented with LF or CRLF). Afterwards run tools/i18n/build_bundles.py.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
CLONE_TOKEN, OFFICIAL_CLONE = "190000059", "86871615"
TEXT = {
    "de": "Als Spezialbeschwörung durch den Effekt des Relikts „Maschinenduplizierung“ oder „Beschichtung des Maschinenkönigs“ beschworen.",
    "es": 'Invocada de Modo Especial con el efecto de la reliquia "Duplicación de Máquina" o "Revestimiento del Rey Máquina".',
    "fr": 'Invoqué Spécialement avec l\'effet de la relique "Machine de Duplication" ou "Revêtement du Roi Machine".',
    "it": 'Evocato Specialmente con l\'effetto della reliquia "Duplicazione di Macchine" o "Rivestimento del Re Macchina".',
    "pt": 'Invocada por Invocação-Especial com o efeito da relíquia "Duplicação de Máquinas" ou "Revestimento do Rei Máquina".',
    "ja": "レリック「機械複製術」または「機械王の装甲」の効果で特殊召喚される。",
    "ko": '유물 "기계 복제술" 또는 "기계왕의 장갑"의 효과로 특수 소환된다.',
    "zh": "由遗物「机械复制术」或「机械王的装甲」的效果特殊召唤。",
    "zh-tw": "由遺物「機械複製術」或「機械王的裝甲」的效果特殊召喚。",
    "ar": 'تم استدعاؤه بشكل خاص بتأثير الأثر "ازدواجية الآلة" أو "طلاء آلة الملك".',
}
ARABIC_NAME = "رمز استنساخ"


def layout(raw, table):
    """The json.dumps arguments and line ending that give back this file byte for byte."""
    for kwargs in (dict(separators=(",", ":")), dict(indent=1), dict()):
        text = json.dumps(table, ensure_ascii=False, **kwargs)
        for newline, tail in (("\n", ""), ("\n", "\n"), ("\r\n", ""), ("\r\n", "\n")):
            if (text + tail).replace("\n", newline).encode("utf8") == raw:
                return kwargs, newline, tail
    raise SystemExit("unknown layout, nothing written")


def main():
    for lang, desc in TEXT.items():
        path = ROOT / f"data/i18n/cards/{lang}.json"
        raw = path.read_bytes()
        table = json.loads(raw.decode("utf8"))
        if CLONE_TOKEN in table:
            continue
        kwargs, newline, tail = layout(raw, table)
        name = table[OFFICIAL_CLONE][0] if OFFICIAL_CLONE in table else ARABIC_NAME
        table[CLONE_TOKEN] = [name, desc, []]
        path.write_bytes(
            (json.dumps(table, ensure_ascii=False, **kwargs) + tail)
            .replace("\n", newline)
            .encode("utf8")
        )
        print(lang, CLONE_TOKEN, name)


if __name__ == "__main__":
    main()

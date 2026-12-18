"""Dec 10 decision (Ago on Discord, option B): in Tag a relic banish is a request the teammate agrees to or declines
(tag_campaign.py, tag-ui.js, relic-lock.js relicBanishRequest). Words follow each language's existing "Banish" (Verbannen,
Desterrar, Bannir, Bandisci, Banir, 除外, 제외, 除外, نفي) and "Decline".

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
UI = {
    "Ask to banish": (
        "Verbannen anfragen",
        "Pedir desterrar",
        "Proposer de bannir",
        "Proponi di bandire",
        "Pedir para banir",
        "除外を提案",
        "제외 요청",
        "提议除外",
    ),
    "Banish requested": (
        "Verbannen angefragt",
        "Destierro pedido",
        "Bannissement proposé",
        "Bando proposto",
        "Banimento pedido",
        "除外を提案中",
        "제외 요청함",
        "已提议除外",
    ),
    "Withdraw": (
        "Zurückziehen",
        "Retirar",
        "Retirer",
        "Ritira",
        "Retirar",
        "取り下げる",
        "철회",
        "撤回",
    ),
    "Banish?": (
        "Verbannen?",
        "¿Desterrar?",
        "Bannir ?",
        "Bandire?",
        "Banir?",
        "除外する？",
        "제외할까요?",
        "除外？",
    ),
    "{0} asks to banish {1}": (
        "{0} möchte {1} verbannen",
        "{0} pide desterrar {1}",
        "{0} propose de bannir {1}",
        "{0} propone di bandire {1}",
        "{0} pede para banir {1}",
        "{0}が{1}の除外を提案しています",
        "{0}이(가) {1} 제외를 요청함",
        "{0}提议除外{1}",
    ),
}
PYTHON = {
    "That relic is waiting for a banish answer.": (
        "Dieses Relikt wartet auf eine Antwort zum Verbannen.",
        "Esa reliquia espera una respuesta sobre su destierro.",
        "Cette relique attend une réponse au bannissement.",
        "Quella reliquia attende una risposta sul bando.",
        "Essa relíquia aguarda uma resposta sobre o banimento.",
        "そのレリックは除外の返事待ちです。",
        "그 유물은 제외 응답을 기다리고 있습니다.",
        "该遗物正在等待除外答复。",
    ),
    "You already asked to banish this relic. Your teammate decides.": (
        "Du hast schon angefragt, dieses Relikt zu verbannen. Dein Teampartner entscheidet.",
        "Ya pediste desterrar esta reliquia. Decide tu compañero.",
        "Tu as déjà proposé de bannir cette relique. Ton coéquipier décide.",
        "Hai già proposto di bandire questa reliquia. Decide il tuo compagno.",
        "Você já pediu para banir esta relíquia. Seu parceiro decide.",
        "このレリックの除外はすでに提案済みです。決めるのはパートナーです。",
        "이미 이 유물의 제외를 요청했습니다. 팀원이 결정합니다.",
        "你已提议除外此遗物，由队友决定。",
    ),
    "That banish request has already ended.": (
        "Diese Anfrage zum Verbannen ist schon beendet.",
        "Esa petición de destierro ya terminó.",
        "Cette proposition de bannissement est déjà terminée.",
        "Quella proposta di bando è già finita.",
        "Esse pedido de banimento já terminou.",
        "その除外の提案はすでに終わっています。",
        "그 제외 요청은 이미 끝났습니다.",
        "该除外提议已经结束。",
    ),
    "The shop changed. Choose the relic again.": (
        "Der Laden hat sich geändert. Wähle das Relikt erneut.",
        "La tienda cambió. Elige la reliquia otra vez.",
        "La boutique a changé. Choisis de nouveau la relique.",
        "Il negozio è cambiato. Scegli di nuovo la reliquia.",
        "A loja mudou. Escolha a relíquia de novo.",
        "ショップが変わりました。もう一度レリックを選んでください。",
        "상점이 바뀌었습니다. 유물을 다시 고르세요.",
        "商店已变化。请重新选择遗物。",
    ),
}
TERMS = {**UI, **PYTHON}
AR = {
    "Ask to banish": "اقترح النفي",
    "Banish requested": "طُلب النفي",
    "Withdraw": "سحب",
    "Banish?": "نفي؟",
    "{0} asks to banish {1}": "يطلب {0} نفي {1}",
    "Decline": "رفض",
    "That relic is waiting for a banish answer.": "هذا الأثر ينتظر ردًا على طلب النفي.",
    "You already asked to banish this relic. Your teammate decides.": "لقد طلبت نفي هذا الأثر بالفعل. زميلك يقرر.",
    "That banish request has already ended.": "انتهى طلب النفي هذا بالفعل.",
    "The shop changed. Choose the relic again.": "تغيّر المتجر. اختر الأثر مرة أخرى.",
}
assert set(AR) - {"Decline"} == set(TERMS) and all(
    len(v) == len(LANGS) for v in TERMS.values()
)


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
        if fresh:
            table.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = len(fresh)
    path = ROOT / "data/i18n/ui/ar.json"
    table = json.loads(path.read_text(encoding="utf8"))
    fresh_ar = {key: text for key, text in AR.items() if key not in table}
    if fresh_ar:
        table.update(fresh_ar)
        write_text(
            path,
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    added["ar"] = len(fresh_ar)
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        python = key in PYTHON
        rows.append(
            {
                "group": "python" if python else "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": ("tag_campaign.py" if python else "tag-ui.js / relic-lock.js")
                + ": Tag banish requests (Dec 10 decision)",
            }
        )
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()

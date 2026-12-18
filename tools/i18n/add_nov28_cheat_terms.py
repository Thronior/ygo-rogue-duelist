"""Nov 28 cheat mode (testing code "wieniehutjunior"): the C button's hover text in all 8 languages. The rest of the panel
gets translated once the user has approved its layout. Never overwrites a translation.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
L = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]


def t(*values):
    return dict(zip(L, values))


TERMS = {
    "Cheat mode": t(
        "Cheat-Modus",
        "Modo trampa",
        "Mode triche",
        "Modalità trucchi",
        "チートモード",
        "치트 모드",
        "Modo trapaça",
        "作弊模式",
    ),
}


def main():
    for lang in L:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        for en, tr in TERMS.items():
            table.setdefault(en, tr[lang])
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )


if __name__ == "__main__":
    main()

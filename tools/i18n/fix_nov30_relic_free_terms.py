# Discord 2026-11-29 (Draco): Challenge LVL -1 switches off relics AND curses, but some languages said "or"
# ("Alle Relikte oder Flüche deaktivieren" reads as a choice). Overwrites those translations; English keeps its key.
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIX = {
    "de": {
        "Disable all relics or curses": "Alle Relikte und Flüche deaktivieren",
        "-1 · Disable all relics or curses": "-1 · Alle Relikte und Flüche deaktivieren",
    },
    "es": {
        "Disable all relics or curses": "Desactiva todas las reliquias y maldiciones",
        "-1 · Disable all relics or curses": "-1 · Desactiva todas las reliquias y maldiciones",
    },
    "pt": {
        "Disable all relics or curses": "Desativar todas as relíquias e maldições",
        "-1 · Disable all relics or curses": "-1 · Desativa todas as relíquias e maldições",
    },
    "ko": {
        "Disable all relics or curses": "모든 유물과 저주 비활성화",
        "-1 · Disable all relics or curses": "-1 · 모든 유물과 저주 비활성화",
    },
    "zh": {
        "Disable all relics or curses": "禁用所有遗物和诅咒",
        "-1 · Disable all relics or curses": "-1 · 禁用所有遗物和诅咒",
    },
}


def main():
    for lang, terms in FIX.items():
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        changed = 0
        for key, value in terms.items():
            if key in table and table[key] != value:
                table[key] = value
                changed += 1
        if changed:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        print(lang, changed)


if __name__ == "__main__":
    main()

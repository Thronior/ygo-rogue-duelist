"""Translations for the Discord fixes of 2026-11-29 (second batch):

- The six Attribute relics are renamed from "<Attribute> Surgery" to "<Attribute> Transplant" (Sigma: DNA Surgery changes
  Types, DNA Transplant changes Attributes). Each language takes its existing relic name and swaps its word for DNA
  Surgery for the word of its official DNA Transplant name (data/i18n/cards, card 56769674): de "DNA Transplantat",
  es "Transplante de ADN", fr "Transplantation d'ADN", it "Trapianto di DNA", pt "Transplante de DNA", ja "ＤＮＡ移植手術",
  ko "DNA 이식 수술", zh "DNA移植手术". The relic effect texts ("With other Transplant relics ...") follow the same way.
- Free Duels relic picker hint, and the Tag boss preview's title for two bosses.

Existing translations are never overwritten. Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
ATTRIBUTES = ("LIGHT", "DARK", "FIRE", "WATER", "WIND", "EARTH")
# Per language: (old word, new word), applied in order to the old relic name and effect translations.
SWAPS = {
    "de": (
        ("Operations-Relikten", "Transplantat-Relikten"),
        ("operation", "transplantat"),
    ),
    "es": (("Cirugía", "Transplante"),),
    "fr": (("Chirurgie", "Transplantation"),),
    "it": (("Intervento", "Trapianto"),),
    "pt": (("Cirurgia", "Transplante"),),
    "ja": (("改造手術", "移植手術"),),
    "ko": (("개조 수술", "이식 수술"),),
    "zh": (("改造手术", "移植手术"),),
}
TERMS = {
    "Hold or right-click a relic to read its full effect.": (
        "Halte ein Relikt gedrückt oder klicke es mit der rechten Maustaste an, um seinen ganzen Effekt zu lesen.",
        "Mantén pulsada una reliquia o haz clic derecho en ella para leer su efecto completo.",
        "Maintenez une relique ou faites un clic droit dessus pour lire son effet complet.",
        "Tieni premuta una reliquia o fai clic destro su di essa per leggerne l'effetto completo.",
        "Segure uma relíquia ou clique nela com o botão direito para ler o efeito completo.",
        "レリックを長押しまたは右クリックすると、効果の全文を読めます。",
        "유물을 길게 누르거나 오른쪽 클릭하면 전체 효과를 읽을 수 있습니다.",
        "长按或右键点击遗物即可查看完整效果。",
    ),
    "Next bosses": (
        "Nächste Bosse",
        "Siguientes jefes",
        "Prochains Boss",
        "Prossimi Boss",
        "Próximos chefes",
        "次のボス",
        "다음 보스",
        "下一批首领",
    ),
}


def renamed():
    """English key pairs (old, new) of the renamed relic names and effects."""
    effect = "Your monsters in your hand, Deck, GY and on the field become {0}. With other {1} relics, they have all of those Attributes."
    pairs = []
    for attr in ATTRIBUTES:
        word = attr.capitalize()
        pairs.append((f"{word} Surgery", f"{word} Transplant"))
        pairs.append(
            (effect.format(attr, "Surgery"), effect.format(attr, "Transplant"))
        )
    return pairs


def swap(lang, text):
    out = text
    for old, new in SWAPS[lang]:
        out = out.replace(old, new)
    if out == text:
        raise SystemExit(f"{lang}: no DNA Surgery word in {text!r}")
    return out


def main():
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for old, new in renamed():
            if new not in table:
                if old not in table:
                    raise SystemExit(f"{lang}: no translation for {old!r}")
                table[new] = swap(lang, table[old])
                count += 1
        for key, values in TERMS.items():
            if key not in table:
                table[key] = values[index]
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [new for _, new in renamed() if new not in known] + [
        key for key in TERMS if key not in known
    ]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "Discord fixes, 2026-11-29 (b)",
            }
        )
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()

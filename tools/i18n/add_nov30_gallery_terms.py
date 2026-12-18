"""Gallery sub tabs, portraits and backgrounds (user 2026-11-30). All 8 languages; never overwrites an existing translation.
Also gives the Nov 25 Gallery labels (add_nov25_gallery_terms.py) their catalog rows. Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "ja", "ko", "pt", "zh")
TERMS = {
    "Portraits": (
        "Porträts",
        "Retratos",
        "Portraits",
        "Ritratti",
        "ポートレート",
        "초상화",
        "Retratos",
        "肖像",
    ),
    "Sleeves": (
        "Hüllen",
        "Fundas",
        "Protège-cartes",
        "Bustine",
        "スリーブ",
        "슬리브",
        "Capas",
        "卡套",
    ),
    "Backgrounds": (
        "Hintergründe",
        "Fondos",
        "Arrière-plans",
        "Sfondi",
        "背景",
        "배경",
        "Fundos",
        "背景",
    ),
    "Duel backgrounds": (
        "Duell-Hintergründe",
        "Fondos de duelo",
        "Arrière-plans de duel",
        "Sfondi dei duelli",
        "デュエル背景",
        "듀얼 배경",
        "Fundos de duelo",
        "决斗背景",
    ),
    "Character backgrounds": (
        "Charakter-Hintergründe",
        "Fondos de personaje",
        "Arrière-plans des personnages",
        "Sfondi dei personaggi",
        "キャラクター背景",
        "캐릭터 배경",
        "Fundos de personagem",
        "角色背景",
    ),
    "Gallery categories": (
        "Galerie-Kategorien",
        "Categorías de la galería",
        "Catégories de la galerie",
        "Categorie della galleria",
        "ギャラリーのカテゴリー",
        "갤러리 분류",
        "Categorias da galeria",
        "画廊类别",
    ),
    "Time Wizard": (
        "Zeitzauberer",
        "Mago del Tiempo",
        "Magicien du Temps",
        "Mago del Tempo",
        "時の魔術師",
        "시간의 마술사",
        "Mago do Tempo",
        "时间魔术师",
    ),
    "Spiral": (
        "Spirale",
        "Espiral",
        "Spirale",
        "Spirale",
        "スパイラル",
        "나선",
        "Espiral",
        "螺旋",
    ),
    "Summoning Circle": (
        "Beschwörungskreis",
        "Círculo de invocación",
        "Cercle d'invocation",
        "Cerchio di evocazione",
        "召喚陣",
        "소환진",
        "Círculo de invocação",
        "召唤阵",
    ),
    "Glyphs": (
        "Glyphen",
        "Glifos",
        "Glyphes",
        "Glifi",
        "古代文字",
        "상형 문자",
        "Glifos",
        "象形文字",
    ),
    "Embers": (
        "Glut",
        "Brasas",
        "Braises",
        "Braci",
        "残り火",
        "불씨",
        "Brasas",
        "余烬",
    ),
    "Starfield": (
        "Sternenfeld",
        "Campo estelar",
        "Champ d'étoiles",
        "Campo stellare",
        "星空",
        "별밭",
        "Campo estelar",
        "星空",
    ),
    "Aurora": (
        "Polarlicht",
        "Aurora",
        "Aurore",
        "Aurora",
        "オーロラ",
        "오로라",
        "Aurora",
        "极光",
    ),
    "Ripples": (
        "Wellen",
        "Ondas",
        "Ondulations",
        "Increspature",
        "波紋",
        "물결",
        "Ondulações",
        "涟漪",
    ),
    "Light Rays": (
        "Lichtstrahlen",
        "Rayos de luz",
        "Rayons de lumière",
        "Raggi di luce",
        "光の筋",
        "빛줄기",
        "Raios de luz",
        "光芒",
    ),
}
# Already translated by add_nov25_gallery_terms.py (or elsewhere) but missing from the catalog.
CATALOG_ONLY = (
    "Audio",
    "Images",
    "Soundtrack",
    "Boss duels",
    "Legendary summons",
    "Finishers",
    "Defeat taunts",
    "Duelist sleeves",
    "Card sleeves",
    "Music is at 0% in Settings.",
    "Voice Lines are at 0% in Settings.",
    "Gallery sections",
    "Tier 4",
)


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
    fresh = [key for key in (*TERMS, *CATALOG_ONLY) if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "mobile.js Gallery tabs (2026-11-30)",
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

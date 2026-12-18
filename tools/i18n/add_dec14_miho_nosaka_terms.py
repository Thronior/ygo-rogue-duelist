"""Adds Miho Nosaka, the opponent placed on 2026-12-14 from UberTrainer3000's Mermaid deck (cpu-decks forum review; the
user's changes, Tier 1; user: "Yes, add her"): her theme text in every language, with each language's official card names
from data/i18n/cards (Arabic keeps the English card names, as the other opponent themes do), and her name in the
languages that write it in their own script. Existing translations are never overwritten. After this, run
tools/i18n/build_bundles.py (or the release sync). Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
TERMS = {
    "Mermaid Knight, Cure Mermaid and Abyss Soldier rule A Legendary Ocean, while King of the Swamp and Fusion Gate call up her ocean Fusion Monsters.": (
        "Meerjungfrau-Ritter, Heilende Nixe und Abgrund-Soldat beherrschen Ein Legendärer Ozean, während König des Sumpfes und Fusionstor ihre Meeres-Fusionsmonster rufen.",
        "Caballero Sirena, Sirena Curadora y Soldado del Abismo dominan Un Océano Legendario, mientras Rey del Pantano y Puerta de Fusión invocan sus Monstruos de Fusión marinos.",
        "Chevalier Sirène, Sirène Guérisseuse et Soldat des Abysses règnent sur Océan Légendaire, pendant que Roi des Marais et Portail de Fusion appellent ses Monstres Fusion marins.",
        "Sirena Cavaliere, Cura Sirena e Soldato dell'Abisso dominano Un Oceano Leggendario, mentre Re delle Paludi e Cancello della Fusione evocano i suoi Mostri Fusione marini.",
        "Cavaleira Sereia, Sereia Restauradora e Soldado do Abismo dominam Um Oceano Lendário, enquanto Rei do Pântano e Portal de Fusão chamam seus Monstros de Fusão marinhos.",
        "「マーメイド・ナイト」「プリンセス人魚」「アビス・ソルジャー」が「伝説の都 アトランティス」を支配し、「沼地の魔神王」と「フュージョン・ゲート」で海の融合モンスターを呼び出す。",
        '"인어 나이트", "프린세스 인어", "어비스 솔저"가 "전설의 도시 아틀란티스"를 지배하고, "늪지의 마신왕"과 "퓨전 게이트"로 바다의 융합 몬스터를 불러냅니다.',
        "「人鱼骑士」「人鱼公主」「深渊士兵」统治「传说之都 亚特兰蒂斯」，「沼地的魔神王」和「融合之门」叫出她的海洋融合怪兽。",
        "「人魚騎士」「人魚公主」「邃淵士兵」統治「傳說之都 亞特蘭蒂斯」，「沼地魔神王」和「結合之門」叫出她的海洋融合怪獸。",
        "تحكم Mermaid Knight وCure Mermaid وAbyss Soldier مدينة A Legendary Ocean، بينما تستدعي King of the Swamp وFusion Gate وحوش الدمج البحرية الخاصة بها.",
    ),
}
# Latin-script languages keep the name as it is (no entry needed).
NAMES = {
    "Miho Nosaka": (
        None,
        None,
        None,
        None,
        None,
        "野坂ミホ",
        "노사카 미호",
        "野坂美穗",
        "野坂美穗",
        "ميهو نوساكا",
    )
}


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
        for key, values in (*TERMS.items(), *NAMES.items()):
            if values[index] is not None and key not in table:
                table[key] = values[index]
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [key for key in (*TERMS, *NAMES) if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "opponent "
                + ("name" if key in NAMES else "theme")
                + " added 2026-12-14 (Miho Nosaka)",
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

"""Adds four tier-exclusive opponents placed by the user on 2026-11-29: Ethan Shark (Tier 2), Sergei Ivanoff (Tier 2),
Paul McGregor (Tier 1) and Pharaoh Aknamkanon (Tier 1). Their theme texts go in every language. Pharaoh Aknamkanon's
name is also added in Japanese, Korean and Simplified Chinese: ja アクナムカノン王 is what the original anime calls him,
and ko and zh follow it, as with Aknadin. The other three are dub-only names with no confirmed Japanese form, so they
keep the English name everywhere. The card names in the themes are each language's official ones from
data/i18n/cards. European languages keep the English name, so the names get no catalog row (see
add_nov19_character_names.py). Existing translations are never overwritten. Run once; running it again changes
nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "A biker Zombie deck that brings out Dokurorider with Revival of Dokurorider and arms it with Ritual Weapon.": (
        "Ein Biker-Zombie-Deck, das Dokuro-Reiter mit Wiedergeburt des Dokuro-Reiters ruft und ihn mit Ritualwaffe ausrüstet.",
        "Un deck de motoristas Zombi que invoca a Dokurorider con Resurgimiento de Dokurorider y lo equipa con Arma de Ritual.",
        "Un deck de motards Zombie qui invoque Dokurorider avec Résurrection de Dokurorider et l'équipe d'Arme Rituelle.",
        "Un Deck di motociclisti Zombie che evoca Dokurorider con Rinascita di Dokurorider e lo equipaggia con Arma Rituale.",
        "Um deck de motoqueiros Zumbi que invoca Motodokuro com Renascimento de Motodokuro e o equipa com Arma de Ritual.",
        "「スカルライダーの復活」で「スカルライダー」を儀式召喚し、「リチュアル・ウェポン」で強化するバイカーのアンデット族デッキ。",
        '"스컬라이더의 부활"로 "스컬라이더"를 의식 소환하고 "리추얼 웨폰"으로 강화하는 폭주족 언데드족 덱입니다.',
        "用「骷髅骑手的复活」仪式召唤「骷髅骑手」，再用「仪式武器」强化它的飙车族不死族卡组。",
    ),
    "A strongman deck of powerful monsters with drawbacks, led by Giant Orc equipped with Second Goblin.": (
        "Ein Kraftprotz-Deck aus starken Monstern mit Nachteilen, angeführt von Riesenork, ausgerüstet mit Zweiter Goblin.",
        "Un deck de forzudos con monstruos poderosos pero con desventajas, liderado por Orco Gigante equipado con Segundo Goblin.",
        "Un deck de colosses aux monstres puissants mais handicapés, mené par Orc Gigantesque équipé d'Adjoint Gobelin.",
        "Un Deck da forzuto con mostri potenti ma con svantaggi, guidato da Orco Gigante equipaggiato con Secondo Goblin.",
        "Um deck de brutamontes com monstros poderosos, mas com desvantagens, liderado por Orc Gigante equipado com Segundo Goblin.",
        "強力だが弱点のあるモンスターを揃え、「セコンド・ゴブリン」を装備した「ジャイアント・オーク」で勝負する力自慢のデッキ。",
        '강력하지만 약점이 있는 몬스터들로 구성되어, "세컨드 고블린"을 장착한 "자이언트 오크"로 승부하는 힘자랑 덱입니다.',
        "集结强大但有缺点的怪兽，以装备「助手哥布林」的「巨大兽人」决胜负的大力士卡组。",
    ),
    "A detective deck that takes cards from the opponent's hand with White Magical Hat and Great Phantom Thief, backed by Shrink and Magical Dimension.": (
        "Ein Detektiv-Deck, das dem Gegner mit Weißer Zauberhut und Großer Phantomdieb Handkarten raubt, unterstützt von Schrumpfen und Magieartige Dimension.",
        "Un deck de detective que le quita cartas de la mano al adversario con Sombrero Mágico Blanco y Gran Ladrón Fantasma, apoyado por Colapso y Dimensión Mágica.",
        "Un deck de détective qui prend des cartes de la main de l'adversaire avec Chapeau Magique Blanc et Grand Voleur Fantôme, soutenu par Rétrécissement et Dimension Magique.",
        "Un Deck da detective che sottrae carte dalla mano dell'avversario con Bianco Cappello Magico e Grande Ladro Spettrale, sostenuto da Rimpicciolire e Dimensione Magica.",
        "Um deck de detetive que tira cartas da mão do oponente com Chapéu Mágico Branco e Grande Ladrão Fantasma, apoiado por Encolher e Dimensão Mágica.",
        "「白い泥棒」と「世紀の大泥棒」で相手の手札を奪い、「収縮」と「ディメンション・マジック」で支える探偵のデッキ。",
        '"흰 도둑"과 "세기의 대도둑"으로 상대의 패를 빼앗고, "수축"과 "디멘션 매직"으로 뒷받침하는 탐정 덱입니다.',
        "用「白衣怪盗」和「世纪大盗」夺走对手的手卡，再以「收缩」和「次元魔法」支援的侦探卡组。",
    ),
    "A servants deck that opens The First, Second and Third Sarcophagus to call Spirit of the Pharaoh, while Great Dezard rises into Fushioh Richie.": (
        "Ein Diener-Deck, das Der Erste, Der Zweite und Der Dritte Sarkophag öffnet, um Geist des Pharao zu rufen, während Dezard der Große zu Fushioh Richie aufsteigt.",
        "Un deck de sirvientes que abre El Primer, El Segundo y El Tercer Sarcófago para invocar a Espíritu del Faraón, mientras Gran Dezard asciende a Fushioh Richie.",
        "Un deck de serviteurs qui ouvre Premier, Deuxième et Troisième Sarcophage pour invoquer Esprit du Pharaon, tandis que Grand Dezard s'élève en Fushioh Richie.",
        "Un Deck di servitori che apre Il Primo, Il Secondo e Il Terzo Sarcofago per evocare Spirito del Faraone, mentre Grande Dezard si eleva in Fushioh Richie.",
        "Um deck de servos que abre O Primeiro, O Segundo e O Terceiro Sarcófago para invocar Espírito de Faraó, enquanto Grandioso Dezard se eleva a Fushioh Richie.",
        "「第一の棺」「第二の棺」「第三の棺」を開いて「スピリッツ・オブ・ファラオ」を呼び出し、「大神官デ・ザード」を「不死王リッチー」へと昇格させる従者のデッキ。",
        '"제일의 관", "제이의 관", "제삼의 관"을 열어 "스피릿 오브 파라오"를 불러내고, "대신관 데자드"를 "불사왕 리치"로 승격시키는 종자 덱입니다.',
        "开启「第一之棺」「第二之棺」「第三之棺」召唤「法老之灵」，并让「大神官 迪·扎德」晋升为「不死王 巫妖」的侍从卡组。",
    ),
}
NAMES = {
    "Aknamkanon": {"ja": "アクナムカノン", "ko": "아크나무카논", "zh": "阿克纳姆卡农"}
}  # user 2026-11-29: plain "Aknamkanon"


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
        for key, names in NAMES.items():
            if lang in names and key not in table:
                table[key] = names[lang]
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "opponent theme added 2026-11-29 (Ethan Shark, Sergei Ivanoff, Paul McGregor, Pharaoh Aknamkanon)",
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

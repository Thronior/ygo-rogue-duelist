"""Adds the four opponents placed on 2026-12-15 from the cpu-decks forum review (user: "Yes, add all five"): Ryou Bakura
(MAGIKYLE), Yako Tenma (DingoStarr), Card Shop Manager and Shadow Coliseum Manager (UberTrainer3000). Their theme texts in
every language, with each language's official card names from data/i18n/cards (Arabic keeps the English card names, as
the other opponent themes do), and the new names. Ryou Bakura's name already exists except in Arabic; Duke Devlin's new
Tier 1 deck keeps his existing theme. Existing translations are never overwritten. After this, run
tools/i18n/build_bundles.py (or the release sync). Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
TERMS = {
    "Change of Heart, Brain Control and Creature Swap take the opponent's monsters, while Morphing Jar, Man-Eater Bug and White Magical Hat work from face-down.": (
        "Überläufer, Gehirnkontrolle und Kreaturentausch nehmen dem Gegner seine Monster weg, während Verwandlungskrug, Menschenfresserkäfer und Weißer Zauberhut verdeckt wirken.",
        "Cambio de Fidelidad, Control Cerebral e Intercambio de Criatura se quedan con los monstruos del adversario, mientras Jarra de la Metamorfosis, Insecto Come-hombres y Sombrero Mágico Blanco actúan boca abajo.",
        "Changement de Cœur, Contrôle Cérébral et Permutation de Créature prennent les monstres de l'adversaire, pendant que Morphojarre, Insecte Mangeur d'Hommes et Chapeau Magique Blanc agissent face verso.",
        "Cambiare Idea, Controllo della Mente e Scambio-Creature prendono i mostri dell'avversario, mentre Giara Trasformante, Insetto Mangia-Uomini e Bianco Cappello Magico agiscono coperti.",
        "Mudança de Opinião, Controle Cerebral e Troca de Criaturas tomam os monstros do oponente, enquanto Jarro Metamórfico, Inseto Devorador de Homens e Chapéu Mágico Branco agem com a face para baixo.",
        "「心変わり」「洗脳－ブレインコントロール」「強制転移」で相手のモンスターを奪い、「メタモルポット」「人喰い虫」「白い泥棒」が裏側から仕事をする。",
        '"마음의 변화", "세뇌－브레인 컨트롤－", "강제전이"로 상대 몬스터를 빼앗고, "메타모르 포트", "식인 곤충", "흰 도둑"이 뒷면에서 활약합니다.',
        "「心变」「洗脑」「强制转移」夺走对手的怪兽，「变形壶」「食人虫」「白衣怪盗」以里侧表示发挥作用。",
        "「變心」「洗腦」「強制轉移」奪走對手的怪獸，「變形壺」「食人蟲」「白衣大盜」以裡側表示發揮作用。",
        "يأخذ Change of Heart وBrain Control وCreature Swap وحوش الخصم، بينما يعمل Morphing Jar وMan-Eater Bug وWhite Magical Hat وهي مقلوبة.",
    ),
    "Summoner Monk, Cost Down and Fiend's Sanctuary race to the Wicked Gods, while Rogue Doll, Mystical Elf and Silent Doom hold the line.": (
        "Beschwörermönch, Kosten verringern und Zuflucht der Unterweltler eilen zu den Bösen Göttern, während Höllenwesenpuppe, Mystische Elfe und Stilles Verhängnis die Stellung halten.",
        "Monje Invocador, Coste Abajo y Santuario del Demonio corren hacia los Dioses Malvados, mientras Muñeca Pícara, Duende Místico y Perdición Silenciosa aguantan la línea.",
        "Prêtre Invocateur, Ristourne et Sanctuaire du Démon foncent vers les Dieux Démons de l'Enfer, pendant que Poupée Brigande, Elfe Mystique et Jugement Silencieux tiennent la ligne.",
        "Monaco Evocatore, Riduzione del Costo e Santuario del Demone corrono verso i Divini Malvagi, mentre Bambola Mortale, Elfo Mistico e Destino Silente tengono la linea.",
        "Monge Invocador, Reduzir Custos e Santuário do Demônio correm até os Deuses Perversos, enquanto Boneca Marota, Elfa Mística e Perdição Silenciosa seguram a linha.",
        "「召喚僧サモンプリースト」「コストダウン」「デビルズ・サンクチュアリ」で邪神へと急ぎ、「ホーリー・ドール」「ホーリー・エルフ」「黙する死者」が守りを固める。",
        '"소환승 서몬 프리스트", "코스트 다운", "데블의 성역"으로 사신을 향해 달리고, "성스러운 인형", "홀리 엘프", "침묵의 죽은자"이 전선을 지킵니다.',
        "「召唤僧」「代价降低」「恶魔的圣域」直奔邪神，「神圣人偶」「圣精灵」「沉默的死者」守住阵线。",
        "「召喚僧」「降低代價」「魔鬼聖域」直奔邪神，「神聖人偶」「聖精靈」「沉默的死者」守住陣線。",
        "يسرع Summoner Monk وCost Down وFiend's Sanctuary نحو الآلهة الشريرة، بينما يصمد Rogue Doll وMystical Elf وSilent Doom في الخط.",
    ),
    "Normal Monsters grow stronger with Heart of the Underdog and Dark Factory of Mass Production, and Enchanting Fitting Room and Order to Charge put them to work.": (
        "Normale Monster werden mit Herz des Unterlegenen und Dunkle Fabrik der Massenproduktion stärker, und Verzaubernde Umkleidekabine und Befehl zum Sturmangriff lassen sie arbeiten.",
        "Los Monstruos Normales se hacen más fuertes con Corazón del Oprimido y Factoría Oscura de Producción Masiva, y Habitación de Encantar y Orden de Carga los ponen a trabajar.",
        "Les Monstres Normaux se renforcent avec Cœur de l'Opprimé et Usine de Production de Masse des Ténèbres, et Ravissant Salon d'Essayage et Chargez ! les mettent au travail.",
        "I Mostri Normali diventano più forti con Cuore del Perdente e Industria Oscura della Produzione di Massa, e Stanza Prova Incantesimo e Ordine di Carica li mettono al lavoro.",
        "Os Monstros Normais ficam mais fortes com Coração do Desfavorecido e Fábrica Negra de Produção Maciça, e Habitação Encantadora e Ordem de Carga os colocam para trabalhar.",
        "通常モンスターが「凡骨の意地」と「闇の量産工場」で力をつけ、「魔の試着部屋」と「突撃指令」で活躍する。",
        '일반 몬스터가 "범골의 의지"와 "어둠의 양산공장"으로 강해지고, "마의 탈의실"과 "돌격지령"으로 활약합니다.',
        "通常怪兽借「凡人的意志」和「暗之量产工厂」变强，再由「魔之试衣间」和「突击指令」发挥作用。",
        "通常怪獸借「凡人的意志」和「暗之量產工廠」變強，再由「魔之試衣間」和「突擊指令」發揮作用。",
        "تزداد الوحوش العادية قوة مع Heart of the Underdog وDark Factory of Mass Production، ويضعها Enchanting Fitting Room وOrder to Charge في العمل.",
    ),
    "Kaiser Colosseum keeps the opponent's field no bigger than his own, while Gagagigo, Negate Attack and Attack and Receive hold off their attacks.": (
        "Kolosseum des Kaisers hält das Spielfeld des Gegners nicht größer als sein eigenes, während Gagagigo, Angriff annullieren und Einstecken und Austeilen dessen Angriffe abwehren.",
        "Coliseo del Kaiser impide que el campo del adversario sea mayor que el suyo, mientras Gagagigo, Negar Ataque y Atacar y Recibir frenan sus ataques.",
        "Kaiser Colosseum empêche le terrain de l'adversaire d'être plus grand que le sien, pendant que Gagagigo, Annulation d'Attaque et Encaisse et Frappe repoussent ses attaques.",
        "Colosseo Kaiser non lascia il Terreno dell'avversario diventare più grande del suo, mentre Gagagigo, Annulla Attacco e Attacca e Ricevi respingono i suoi attacchi.",
        "Coliseu Kaiser impede que o campo do oponente fique maior que o dele, enquanto Gagagigo, Negativação de Ataque e Atacar e Receber seguram os ataques.",
        "「カイザーコロシアム」で相手のフィールドを自分より広げさせず、「ガガギゴ」「攻撃の無力化」「白兵戦」が攻撃を防ぐ。",
        '"카이저 콜로세움"으로 상대 필드가 자신보다 커지지 못하게 하고, "가가기고", "공격 무력화", "백병전"이 공격을 막습니다.',
        "「皇帝斗技场」让对手的场地不比自己大，「魔蜥义豪」「攻击无力化」「白兵战」挡住对手的攻击。",
        "「凱撒競技場」讓對手的場地不比自己大，「咖咖吉哥」「攻擊無力化」「白兵戰」擋住對手的攻擊。",
        "يمنع Kaiser Colosseum ملعب الخصم من أن يكبر عن ملعبه، بينما يصد Gagagigo وNegate Attack وAttack and Receive هجماته.",
    ),
}
NAMES = {
    "Ryou Bakura": (None, None, None, None, None, None, None, None, None, "ريو باكورا"),
    "Yako Tenma": (
        None,
        None,
        None,
        None,
        None,
        "天馬夜行",
        "텐마 야코",
        "天马夜行",
        "天馬夜行",
        "ياكو تنما",
    ),
    "Card Shop Manager": (
        "Kartenladenleiter",
        "Encargado de la tienda de cartas",
        "Gérant de la boutique de cartes",
        "Gestore del negozio di carte",
        "Gerente da loja de cartas",
        "カードショップの店長",
        "카드숍 점장",
        "卡牌店店长",
        "卡牌店店長",
        "مدير متجر البطاقات",
    ),
    "Shadow Coliseum Manager": (
        "Leiter des Schattenkolosseums",
        "Encargado del Coliseo de las Sombras",
        "Gérant du Colisée des Ombres",
        "Gestore del Colosseo delle Ombre",
        "Gerente do Coliseu das Sombras",
        "闇のコロシアムの支配人",
        "어둠의 콜로세움 지배인",
        "暗之斗技场管理人",
        "暗之鬥技場管理人",
        "مدير كولوسيوم الظلال",
    ),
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
                + " added 2026-12-15 (cpu-decks forum: Ryou Bakura, Yako Tenma, Card Shop Manager, Shadow Coliseum Manager)",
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

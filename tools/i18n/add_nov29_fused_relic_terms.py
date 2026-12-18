"""The 11 fused relics the user picked on 2026-11-29 (relic_fusions.nov29): name and text in all 8 languages, plus the
catalog rows. Card names in quotes use each language's card name (Umi, A Legendary Ocean, Metalmorph, Clone Token), as the
existing relic texts do. XxOverkillstreak420xX is a gamertag and stays as it is. Never overwrites an existing translation.
"""

import json
import re
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]

# key -> (name translations, text translations), in LANGS order. English comes from relic_fusions.FUSED.
TERMS = {
    "grimoire_of_greed": (
        (
            "Grimoire der Gier",
            "Grimorio de la Codicia",
            "Grimoire de l'Avidité",
            "Grimorio dell'Avidità",
            "強欲の魔導書",
            "강욕의 마도서",
            "Grimório da Ganância",
            "强欲的魔导书",
        ),
        (
            "Ziehe zu Beginn jedes Duells 6 Karten und wirf danach 5 Karten ab.",
            "Al inicio de cada Duelo, roba 6 cartas y, después, descarta 5 cartas.",
            "Au début de chaque Duel, piochez 6 cartes, puis défaussez 5 cartes.",
            "All'inizio di ogni Duello, pesca 6 carte, poi scarta 5 carte.",
            "デュエル開始時、自分はデッキから6枚ドローし、その後手札を5枚捨てる。",
            "듀얼 개시시, 자신은 덱에서 6장 드로우하고, 그 후 패를 5장 버린다.",
            "No início de cada Duelo, compre 6 cards e, depois, descarte 5 cards.",
            "每场决斗开始时，自己从卡组抽6张，那之后丢弃5张手卡。",
        ),
    ),
    "machine_kings_coating": (
        (
            "Beschichtung des Maschinenkönigs",
            "Revestimiento del Rey Máquina",
            "Revêtement du Roi Machine",
            "Rivestimento del Re Macchina",
            "機械王の装甲",
            "기계왕의 장갑",
            "Revestimento do Rei Máquina",
            "机械王的装甲",
        ),
        (
            "Alle Maschine-Monster, die du kontrollierst, erhalten 600 ATK. Einmal pro Spielzug, während deiner End Phase, kannst du 1 offenes Maschinen-Monster wählen, das du kontrollierst: Beschwöre 1 „Klon-Spielmarke“ als Spezialbeschwörung, deren Original-ATK/DEF denen jenes Monsters entsprechen. Jedes Mal, wenn ein Maschine-Monster, das du kontrollierst, ein Monster deines Gegners durch Kampf zerstört: Beschwöre 1 Monster, das „Metallwandler“ erwähnt, von deiner Hand oder deinem Deck als Spezialbeschwörung, wobei du seine Beschwörungsbedingungen ignorierst.",
            'Los monstruos Máquina que controles ganan 600 ATK. Una vez por turno, durante tu End Phase, puedes seleccionar 1 monstruo Máquina boca arriba que controles: Invoca de Modo Especial 1 "Ficha Clon" con el ATK/DEF original de ese monstruo. Cada vez que un monstruo Máquina que controles destruya en batalla un monstruo de tu adversario: Invoca de Modo Especial 1 monstruo que mencione "Metalmorph" de tu mano o Deck, ignorando sus condiciones de Invocación.',
            "Les monstres Machine que vous contrôlez gagnent 600 ATK. Une fois par tour, durant votre End Phase, vous pouvez cibler 1 monstre Machine face recto que vous contrôlez : Invoquez Spécialement 1 « Jeton Clone » avec l'ATK/DEF d'origine de ce monstre. Chaque fois qu'un monstre Machine que vous contrôlez détruit un monstre de votre adversaire au combat : Invoquez Spécialement 1 monstre qui mentionne \"Métalmorphe\" depuis votre main ou Deck, en ignorant ses conditions d'Invocation.",
            'I mostri Macchina che controlli guadagnano 600 ATK. Una volta per turno, durante la tua End Phase, puoi scegliere come bersaglio 1 mostro Macchina scoperto che controlli: Evoca Specialmente 1 "Segna-Clone" con l\'ATK/DEF originale di quel mostro. Ogni volta che un mostro Macchina che controlli distrugge in battaglia un mostro del tuo avversario: Evoca Specialmente 1 mostro che menziona "Metalmorph" dalla tua mano o dal tuo Deck, ignorando le sue condizioni di Evocazione.',
            "自分フィールドの機械族モンスターの攻撃力は600アップする。1ターンに1度、自分エンドフェイズに、自分フィールドの表側表示の機械族モンスター1体を対象にできる。そのモンスターと同じ元々の攻撃力・守備力を持つ「クローントークン」1体を特殊召喚する。自分フィールドの機械族モンスターが戦闘で相手モンスターを破壊する度に、「メタル化・魔法反射装甲」のカード名が記されたモンスター1体を手札・デッキから召喚条件を無視して特殊召喚する。",
            '자신 필드의 기계족 몬스터의 공격력은 600 올린다. 1턴에 1번, 자신 엔드 페이즈에, 자신 필드의 앞면 표시 기계족 몬스터 1장을 대상으로 할 수 있다. 그 몬스터와 같은 원래 공격력 / 수비력을 가진 "클론 토큰" 1장을 특수 소환한다. 자신 필드의 기계족 몬스터가 전투로 상대 몬스터를 파괴할 때마다, 「메탈화 마법반사장갑」의 카드명이 쓰여진 몬스터 1장을 패 / 덱에서 소환 조건을 무시하고 특수 소환한다.',
            'Os monstros Máquina que você controla ganham 600 de ATK. Uma vez por turno, durante sua Fase Final, você pode escolher 1 monstro Máquina com a face para cima que você controla como alvo: Invoque por Invocação-Especial 1 "Ficha de Clone" com o ATK/DEF original daquele monstro. Sempre que um monstro Máquina que você controla destruir um monstro do seu oponente em batalha: Invoque por Invocação-Especial 1 monstro que mencione "Metalmorfo" da sua mão ou Deck, ignorando as condições de Invocação dele.',
            "自己场上的机械族怪兽的攻击力上升600。1回合1次，自己结束阶段，可以以自己场上1只表侧表示的机械族怪兽为对象。把原本攻击力·守备力和那只怪兽相同的1只「克隆衍生物」特殊召唤。每次自己场上的机械族怪兽战斗破坏对方怪兽，从自己的手卡·卡组把1只有「金属化·魔法反射装甲」的卡名记述的怪兽无视召唤条件特殊召唤。",
        ),
    ),
    "living_monolith": (
        (
            "Lebender Monolith",
            "Monolito Viviente",
            "Monolithe Vivant",
            "Monolito Vivente",
            "生ける石碑",
            "살아있는 석비",
            "Monólito Vivo",
            "活体巨石",
        ),
        (
            "Alle Fels-Monster, die du kontrollierst, erhalten 600 ATK/DEF und können ihre Kampfposition in dem Spielzug ändern, in dem sie beschworen oder gesetzt wurden. Zweimal pro Spielzug, während deiner Main Phase: Du kannst 1 offenes Monster, das du kontrollierst, in die verdeckte Verteidigungsposition ändern.",
            "Los monstruos Roca que controles ganan 600 ATK/DEF y pueden cambiar su posición de batalla el turno en que fueron Invocados o Colocados. Dos veces por turno, durante tu Main Phase: Puedes cambiar 1 monstruo boca arriba que controles a Posición de Defensa boca abajo.",
            "Les monstres Rocher que vous contrôlez gagnent 600 ATK/DEF et peuvent changer leur position de combat le tour où ils ont été Invoqués ou Posés. Deux fois par tour, durant votre Main Phase : vous pouvez changer 1 monstre face recto que vous contrôlez en Position de Défense face verso.",
            "I mostri Roccia che controlli guadagnano 600 ATK/DEF e possono cambiare la loro posizione di battaglia nel turno in cui sono stati Evocati o Posizionati. Due volte per turno, durante la tua Main Phase: Puoi mettere 1 mostro scoperto che controlli coperto in Posizione di Difesa.",
            "自分フィールドの岩石族モンスターの攻撃力・守備力は600アップし、召喚・セットされたターンでも表示形式を変更できる。1ターンに2度まで、自分メインフェイズに、自分フィールドの表側表示モンスター1体を裏側守備表示にできる。",
            "자신 필드의 암석족 몬스터의 공격력 / 수비력은 600 올리며, 소환 / 세트된 턴에도 표시 형식을 변경할 수 있다. 1턴에 2번까지, 자신 메인 페이즈에, 자신 필드의 앞면 표시 몬스터 1장을 뒷면 수비 표시로 할 수 있다.",
            "Os monstros Rocha que você controla ganham 600 de ATK/DEF e podem mudar sua posição de batalha no turno em que foram Invocados ou Baixados. Duas vezes por turno, durante sua Fase Principal: você pode colocar 1 monstro com a face para cima que você controla com a face para baixo em Posição de Defesa.",
            "自己场上的岩石族怪兽的攻击力·守备力上升600，在召唤·盖放的回合也可以变更表示形式。1回合最多2次，自己主要阶段，可以把自己场上1只表侧表示怪兽变成里侧守备表示。",
        ),
    ),
    "storm_conduit": (
        (
            "Sturmleiter",
            "Conducto de Tormenta",
            "Conduit de la Tempête",
            "Condotto della Tempesta",
            "嵐の導管",
            "폭풍의 도관",
            "Conduto da Tempestade",
            "风暴导管",
        ),
        (
            "Alle Donner-Monster, die du kontrollierst, erhalten 600 ATK und zusätzlich 300 ATK für jedes andere offene Donner-Monster auf dem Spielfeld. Einmal pro Spielzug, wenn ein Donner-Monster, das du kontrollierst, das Spielfeld verlässt: Beschwöre 1 Donner-Monster von deinem Deck als Spezialbeschwörung.",
            "Los monstruos Trueno que controles ganan 600 ATK, más 300 ATK por cada otro monstruo Trueno boca arriba en el Campo. Una vez por turno, cuando un monstruo Trueno que controles deje el Campo: Invoca de Modo Especial 1 monstruo Trueno de tu Deck.",
            "Les monstres Tonnerre que vous contrôlez gagnent 600 ATK, plus 300 ATK pour chaque autre monstre Tonnerre face recto sur le Terrain. Une fois par tour, lorsqu'un monstre Tonnerre que vous contrôlez quitte le Terrain : Invoquez Spécialement 1 monstre Tonnerre depuis votre Deck.",
            "I mostri Tuono che controlli guadagnano 600 ATK, più 300 ATK per ogni altro mostro Tuono scoperto sul Terreno. Una volta per turno, quando un mostro Tuono che controlli lascia il Terreno: Evoca Specialmente 1 mostro Tuono dal tuo Deck.",
            "自分フィールドの雷族モンスターの攻撃力は600アップし、さらにフィールドの他の表側表示の雷族モンスターの数×300アップする。1ターンに1度、自分フィールドの雷族モンスターがフィールドから離れた場合、デッキから雷族モンスター1体を特殊召喚する。",
            "자신 필드의 번개족 몬스터의 공격력은 600 올리며, 추가로 필드의 다른 앞면 표시 번개족 몬스터의 수 × 300 올린다. 1턴에 1번, 자신 필드의 번개족 몬스터가 필드에서 벗어났을 경우, 덱에서 번개족 몬스터 1장을 특수 소환한다.",
            "Os monstros Trovão que você controla ganham 600 de ATK, mais 300 de ATK para cada outro monstro Trovão com a face para cima no campo. Uma vez por turno, quando um monstro Trovão que você controla sair do campo: Invoque por Invocação-Especial 1 monstro Trovão do seu Deck.",
            "自己场上的雷族怪兽的攻击力上升600，再上升场上的其他表侧表示雷族怪兽数量×300。1回合1次，自己场上的雷族怪兽离开场上的场合，从卡组把1只雷族怪兽特殊召唤。",
        ),
    ),
    "eye_of_the_typhoon": (
        (
            "Auge des Taifuns",
            "Ojo del Tifón",
            "Œil du Typhon",
            "Occhio del Tifone",
            "台風の目",
            "태풍의 눈",
            "Olho do Tufão",
            "台风眼",
        ),
        (
            "Einmal pro Spielzug, während der End Phase deines Gegners, kannst du 1 Zauber- oder Fallenkarte wählen, die dein Gegner kontrolliert: Zerstöre sie und sieh dir danach alle verdeckten Monster an, die dein Gegner kontrolliert. Sie bleiben verdeckt und ihre FLIPP-Effekte werden nicht aktiviert.",
            "Una vez por turno, durante la End Phase de tu adversario, puedes seleccionar 1 Carta Mágica o de Trampa que controle tu adversario: destrúyela y, después, mira todos los monstruos boca abajo que controle tu adversario. Permanecen boca abajo y sus efectos de VOLTEO no se activan.",
            "Une fois par tour, durant la End Phase de votre adversaire, vous pouvez cibler 1 Carte Magie ou Piège contrôlée par votre adversaire : détruisez-la, puis regardez tous les monstres face verso contrôlés par votre adversaire. Ils restent face verso et leurs effets FLIP ne s'activent pas.",
            "Una volta per turno, durante la End Phase dell'avversario, puoi scegliere come bersaglio 1 Carta Magia o Trappola controllata dal tuo avversario: distruggila, poi guarda tutti i mostri coperti controllati dal tuo avversario. Rimangono coperti e i loro effetti SCOPRI non si attivano.",
            "1ターンに1度、相手エンドフェイズに、相手フィールドの魔法・罠カード1枚を対象にできる。そのカードを破壊し、その後相手フィールドの裏側表示モンスターを全て確認する。それらは裏側表示のままで、リバース効果は発動しない。",
            "1턴에 1번, 상대 엔드 페이즈에, 상대 필드의 마법 / 함정 카드 1장을 대상으로 할 수 있다. 그 카드를 파괴하고, 그 후 상대 필드의 뒷면 표시 몬스터를 전부 확인한다. 그 몬스터들은 뒷면 표시인 채로 남으며, 리버스 효과는 발동하지 않는다.",
            "Uma vez por turno, durante a Fase Final do seu oponente, você pode escolher 1 Card de Magia ou Armadilha que seu oponente controla como alvo: destrua-o e, depois, olhe todos os monstros com a face para baixo que seu oponente controla. Eles continuam com a face para baixo e os efeitos de VIRAR deles não são ativados.",
            "1回合1次，对方结束阶段，可以以对方场上1张魔法·陷阱卡为对象。那张卡破坏，那之后确认对方场上的全部里侧表示怪兽。那些怪兽保持里侧表示，反转效果不发动。",
        ),
    ),
    "rallying_banner": (
        (
            "Sammelbanner",
            "Estandarte de Reunión",
            "Bannière de Ralliement",
            "Stendardo di Raccolta",
            "結集の旗",
            "결집의 깃발",
            "Estandarte da União",
            "集结之旗",
        ),
        (
            "Alle Monster der Stufe 4, die du kontrollierst, erhalten 500 ATK/DEF. Solange deine LP niedriger sind als die deines Gegners, erhalten alle Monster, die du kontrollierst, 700 ATK.",
            "Los monstruos de Nivel 4 que controles ganan 500 ATK/DEF. Mientras tus LP sean menores que los de tu adversario, los monstruos que controles ganan 700 ATK.",
            "Les monstres de Niveau 4 que vous contrôlez gagnent 500 ATK/DEF. Tant que vous avez moins de LP que votre adversaire, les monstres que vous contrôlez gagnent 700 ATK.",
            "I mostri di Livello 4 che controlli guadagnano 500 ATK/DEF. Mentre i tuoi LP sono inferiori a quelli del tuo avversario, i mostri che controlli guadagnano 700 ATK.",
            "自分フィールドのレベル4モンスターの攻撃力・守備力は500アップする。自分のLPが相手より少ない限り、自分フィールドのモンスターの攻撃力は700アップする。",
            "자신 필드의 레벨 4 몬스터의 공격력 / 수비력은 500 올린다. 자신의 LP가 상대보다 적은 한, 자신 필드의 몬스터의 공격력은 700 올린다.",
            "Os monstros de Nível 4 que você controla ganham 500 de ATK/DEF. Enquanto seus PV forem menores que os do seu oponente, os monstros que você controla ganham 700 de ATK.",
            "自己场上的4星怪兽的攻击力·守备力上升500。只要自己基本分比对方少，自己场上的怪兽的攻击力上升700。",
        ),
    ),
    "overkill_streak": (
        ("XxOverkillstreak420xX",) * 8,
        (
            "Falls du das Duell gewinnst, erhältst du für je 1000 Schaden, um die der letzte Treffer die verbleibenden LP deines Gegners übersteigt, zufällig 20–100 zusätzliche Münzen.",
            "Si ganas el Duelo, gana entre 20 y 100 monedas adicionales al azar por cada 1000 de daño con que el golpe final supere los LP restantes de tu adversario.",
            "Si vous gagnez le Duel, gagnez entre 20 et 100 pièces supplémentaires au hasard pour chaque tranche de 1000 dommages du coup final au-delà des LP restants de votre adversaire.",
            "Se vinci il Duello, guadagni tra 20 e 100 monete aggiuntive casuali per ogni 1000 danni con cui il colpo finale supera i LP rimanenti del tuo avversario.",
            "デュエルに勝利した場合、最後の一撃が相手の残りLPを超えたダメージ1000につき、ランダムで20～100コインを追加で得る。",
            "듀얼에서 승리했을 경우, 마지막 일격이 상대의 남은 LP를 넘은 데미지 1000당 무작위로 20~100 코인을 추가로 얻는다.",
            "Se você vencer o Duelo, ganhe de 20 a 100 moedas adicionais aleatórias para cada 1000 de dano que o golpe final causou além dos PV restantes do seu oponente.",
            "赢得决斗的场合，最后一击超出对方剩余LP的伤害每有1000，随机额外获得20～100金币。",
        ),
    ),
    "duelist_kingdom_rules": (
        (
            "Regeln des Königreichs der Duellanten",
            "Reglas del Reino de los Duelistas",
            "Règles du Royaume des Duellistes",
            "Regole del Regno dei Duellanti",
            "決闘者の王国ルール",
            "결투자 왕국 룰",
            "Regras do Reino dos Duelistas",
            "决斗者王国规则",
        ),
        (
            "Füge deiner Starthand 1 zufälligen Spielfeldzauber von deinem Deck hinzu. Solange du einen offenen Spielfeldzauber kontrollierst, erhalten alle Monster, die du kontrollierst, ATK/DEF in Höhe von 30 % ihrer Original-ATK/DEF. Du kannst Monster der Stufe 5 oder höher als Normalbeschwörung beschwören oder setzen, ohne Tribut anzubieten.",
            "Añade a tu mano inicial 1 Mágica de Campo aleatoria de tu Deck. Mientras controles una Magia de Campo boca arriba, los monstruos que controles ganan ATK/DEF iguales al 30% de su ATK/DEF original. Puedes Invocar de Modo Normal o Colocar monstruos de Nivel 5 o más sin Sacrificar.",
            "Ajoutez une Magie de Terrain aléatoire depuis votre Deck à votre main de départ. Tant que vous contrôlez une Magie de Terrain face recto, les monstres que vous contrôlez gagnent une ATK/DEF égale à 30 % de leur ATK/DEF d'origine. Vous pouvez Invoquer Normalement ou Poser des monstres de Niveau 5 ou plus sans Sacrifice.",
            "Aggiungi 1 Magia Terreno casuale dal tuo Deck alla tua mano iniziale. Mentre controlli una Magia Terreno scoperta, i mostri che controlli guadagnano ATK/DEF pari al 30% del loro ATK/DEF originale. Puoi Evocare Normalmente o Posizionare mostri di Livello 5 o superiore senza offrire Tributi.",
            "自分のデッキからランダムなフィールド魔法1枚を初期手札に加える。自分が表側表示のフィールド魔法カードをコントロールしている限り、自分フィールドのモンスターの攻撃力・守備力は、それぞれの元々の数値の30％分アップする。自分はレベル５以上のモンスターをリリースなしで召喚・セットできる。",
            "덱에서 무작위 필드 마법 1장을 자신의 첫 패에 넣는다. 자신이 앞면 표시의 필드 마법 카드를 컨트롤하고 있는 한, 자신 필드의 몬스터의 공격력 / 수비력은 각각 원래 수치의 30%만큼 올린다. 자신은 레벨 5 이상의 몬스터를 릴리스 없이 일반 소환 / 세트할 수 있다.",
            "Adicione uma Magia de Campo aleatória do seu Deck à sua mão inicial. Enquanto você controlar uma Magia de Campo com a face para cima, os monstros que você controla ganham ATK/DEF iguais a 30% do ATK/DEF original deles. Você pode Invocar por Invocação-Normal ou Baixar monstros de Nível 5 ou mais sem oferecer Tributos.",
            "从自己卡组随机把1张场地魔法加入自己的起手手卡。只要自己控制表侧表示的场地魔法卡，自己场上的怪兽的攻击力·守备力上升各自原本数值的30%。自己可以不用解放把5星以上的怪兽通常召唤·盖放。",
        ),
    ),
    "ocean_dominion": (
        (
            "Herrschaft des Ozeans",
            "Dominio del Océano",
            "Domination de l'Océan",
            "Dominio dell'Oceano",
            "海の支配",
            "바다의 지배",
            "Domínio do Oceano",
            "海洋统治",
        ),
        (
            "Lege zu Beginn jedes Duells 1 „Umi“ oder „Ein Legendärer Ozean“ offen von deinem Deck in deine Spielfeldzone. Spielfeldzauber, die du kontrollierst, können nicht durch Karteneffekte zerstört werden. Alle Aqua-, Fisch- und Seeschlange-Monster, die du kontrollierst, erhalten 600 ATK.",
            'Al inicio de cada Duelo, coloca boca arriba en tu Zona de Campo 1 "Umi" o "Un Océano Legendario" de tu Deck. Las Magias de Campo que controles no pueden ser destruidas por efectos de cartas. Los monstruos Aqua, Pez y Serpiente Marina que controles ganan 600 ATK.',
            'Au début de chaque Duel, placez face recto 1 "Umi" ou "Océan Légendaire" depuis votre Deck dans votre Zone Terrain. Les Magies de Terrain que vous contrôlez ne peuvent pas être détruites par des effets de carte. Les monstres Aqua, Poisson et Serpent de Mer que vous contrôlez gagnent 600 ATK.',
            'All\'inizio di ogni Duello, posiziona scoperta 1 "Umi" o "Un Oceano Leggendario" dal tuo Deck nella tua Zona Terreno. Le Magie Terreno che controlli non possono essere distrutte da effetti di carte. I mostri Aqua, Pesce e Serpente Marino che controlli guadagnano 600 ATK.',
            "デュエル開始時、自分のデッキから「海」または「伝説の都 アトランティス」1枚を自分のフィールドゾーンに表側表示で置く。自分フィールドのフィールド魔法カードはカードの効果では破壊されない。自分フィールドの水族・魚族・海竜族モンスターの攻撃力は600アップする。",
            "듀얼 개시시, 자신의 덱에서 「바다」 또는 「전설의 도시 아틀란티스」 1장을 자신의 필드 존에 앞면 표시로 놓는다. 자신 필드의 필드 마법 카드는 카드의 효과로는 파괴되지 않는다. 자신 필드의 물족 / 어류족 / 해룡족 몬스터의 공격력은 600 올린다.",
            'No início de cada Duelo, coloque 1 "Umi" ou "Um Oceano Lendário" do seu Deck em sua Zona de Campo com a face para cima. As Magias de Campo que você controla não podem ser destruídas por efeitos de card. Os monstros Aqua, Peixe e Serpente Marinha que você controla ganham 600 de ATK.',
            "每场决斗开始时，从自己卡组把1张「海」或「传说之都 亚特兰蒂斯」表侧表示放置在自己的场地区域。自己场上的场地魔法卡不会被卡的效果破坏。自己场上的水族·鱼族·海龙族怪兽的攻击力上升600。",
        ),
    ),
    "labyrinth_bastion": (
        (
            "Labyrinth-Bastion",
            "Bastión del Laberinto",
            "Bastion du Labyrinthe",
            "Bastione del Labirinto",
            "迷宮の砦",
            "미궁의 요새",
            "Bastião do Labirinto",
            "迷宫堡垒",
        ),
        (
            "Monster in Verteidigungsposition, die du kontrollierst, können angreifen und verwenden für die Schadensberechnung ihre DEF. Du kannst Monster in offener Verteidigungsposition als Normalbeschwörung beschwören. Alle Monster, die du kontrollierst, erhalten 600 DEF. Während deiner End Phase erhältst du LP in Höhe der Hälfte des Kampfschadens, den du deinem Gegner in diesem Spielzug zugefügt hast.",
            "Los monstruos en Posición de Defensa que controles pueden atacar, usando su DEF para el cálculo de daño. Puedes Invocar de Modo Normal monstruos en Posición de Defensa boca arriba. Los monstruos que controles ganan 600 DEF. Durante tu End Phase, gana LP iguales a la mitad del daño de batalla que infligiste a tu adversario este turno.",
            "Les monstres en Position de Défense que vous contrôlez peuvent attaquer, en utilisant leur DEF pour le calcul des dommages. Vous pouvez Invoquer Normalement des monstres en Position de Défense face recto. Les monstres que vous contrôlez gagnent 600 DEF. Durant votre End Phase, gagnez des LP égaux à la moitié des dommages de combat que vous avez infligés à votre adversaire ce tour.",
            "I mostri in Posizione di Difesa che controlli possono attaccare, usando il loro DEF per il calcolo dei danni. Puoi Evocare Normalmente mostri in Posizione di Difesa scoperta. I mostri che controlli guadagnano 600 DEF. Durante la tua End Phase, guadagni LP pari alla metà dei danni da combattimento che hai inflitto al tuo avversario in questo turno.",
            "自分フィールドの守備表示モンスターは攻撃でき、ダメージ計算は守備力を使って行う。自分はモンスターを表側守備表示で通常召喚できる。自分フィールドのモンスターの守備力は600アップする。自分エンドフェイズに、このターン自分が相手に与えた戦闘ダメージの半分の数値分だけ自分のLPを回復する。",
            "자신 필드의 수비 표시 몬스터는 공격할 수 있으며, 데미지 계산은 수비력을 사용한다. 몬스터를 앞면 수비 표시로 일반 소환할 수 있다. 자신 필드의 몬스터의 수비력은 600 올린다. 자신 엔드 페이즈에, 이 턴에 자신이 상대에게 준 전투 데미지의 절반만큼 자신의 LP를 회복한다.",
            "Os monstros em Posição de Defesa que você controla podem atacar, usando a DEF deles para o cálculo de dano. Você pode Invocar monstros por Invocação-Normal com a face para cima em Posição de Defesa. Os monstros que você controla ganham 600 de DEF. Durante sua Fase Final, ganhe PV iguais à metade do dano de batalha que você causou ao seu oponente neste turno.",
            "自己场上的守备表示怪兽可以攻击，用守备力进行伤害计算。自己可以把怪兽表侧守备表示通常召唤。自己场上的怪兽的守备力上升600。自己结束阶段，自己回复这个回合自己给与对方的战斗伤害一半数值的基本分。",
        ),
    ),
    "vampires_feast": (
        (
            "Festmahl des Vampirs",
            "Festín del Vampiro",
            "Festin du Vampire",
            "Banchetto del Vampiro",
            "吸血鬼の饗宴",
            "흡혈귀의 향연",
            "Banquete do Vampiro",
            "吸血鬼的盛宴",
        ),
        (
            "Jedes Mal, wenn ein Monster, das du kontrollierst, ein Monster deines Gegners durch Kampf zerstört, erhältst du LP in Höhe der Hälfte der Original-ATK des zerstörten Monsters. Jedes Mal, wenn du durch einen anderen Effekt als „Festmahl des Vampirs“ LP erhältst, erhältst du 200 zusätzliche LP.",
            'Cada vez que un monstruo que controles destruya en batalla un monstruo de tu adversario, gana LP iguales a la mitad del ATK original del monstruo destruido. Cada vez que ganes LP por un efecto que no sea "Festín del Vampiro", gana 200 LP adicionales.',
            "Chaque fois qu'un monstre que vous contrôlez détruit un monstre de votre adversaire au combat, gagnez des LP égaux à la moitié de l'ATK d'origine du monstre détruit. Chaque fois que vous gagnez des LP par un effet autre que celui de \"Festin du Vampire\", gagnez 200 LP supplémentaires.",
            'Ogni volta che un mostro che controlli distrugge in battaglia un mostro del tuo avversario, guadagni LP pari alla metà dell\'ATK originale del mostro distrutto. Ogni volta che guadagni LP per un effetto diverso da "Banchetto del Vampiro", guadagni 200 LP aggiuntivi.',
            "自分フィールドのモンスターが戦闘で相手モンスターを破壊する度に、破壊されたモンスターの元々の攻撃力の半分の数値分だけ自分のLPを回復する。「吸血鬼の饗宴」以外の効果で自分がLPを回復する度に、自分は追加で200LP回復する。",
            "자신 필드의 몬스터가 전투로 상대 몬스터를 파괴할 때마다, 파괴된 몬스터의 원래 공격력의 절반만큼 자신의 LP를 회복한다. 「흡혈귀의 향연」 이외의 효과로 자신이 LP를 회복할 때마다, 200 LP를 추가로 회복한다.",
            'Sempre que um monstro que você controla destruir um monstro do seu oponente em batalha, ganhe PV iguais à metade do ATK original do monstro destruído. Sempre que você ganhar PV por um efeito diferente de "Banquete do Vampiro", ganhe 200 PV adicionais.',
            "每次自己场上的怪兽战斗破坏对方怪兽，自己回复被破坏的怪兽原本攻击力一半数值的基本分。每次自己因【吸血鬼的盛宴】以外的效果回复基本分时，自己额外回复200基本分。",
        ),
    ),
}


def main():
    from relic_fusions import FUSED

    english = {key: (name, text) for key, name, text, _, _ in FUSED if key in TERMS}
    assert set(english) == set(TERMS), set(TERMS) ^ set(english)
    for i, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        for key, (names, texts) in TERMS.items():
            name, text = english[key]
            table.setdefault(name, names[i])
            table.setdefault(text, texts[i])
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    have = {(r["group"], r["en"]) for r in rows}
    for key, (name, text) in english.items():
        for en, ctx in ((name, f"relic name ({key})"), (text, f"relic effect ({key})")):
            en = re.sub(r"\s+", " ", en).strip()
            if ("relic", en) not in have:
                rows.append({"group": "relic", "en": en, "kind": "exact", "ctx": ctx})
    path.write_text(
        json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )


if __name__ == "__main__":
    main()

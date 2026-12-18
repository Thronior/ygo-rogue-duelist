"""The user's relic picks of 2026-12-09 (relics_dec9.py): 8 relics and 10 fused relics. Name and text in de, es, fr, it,
ja, ko, pt, zh and ar, plus the catalog rows. The English keys are read from relics_dec9.py, so they always match the
game's text. Never overwrites an existing translation (Arabic included)."""

import json
import re
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
import relics_dec9

LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh", "ar"]
NAME = {k: n for k, n, *_ in relics_dec9.ROWS} | {
    k: n for k, n, *_ in relics_dec9.FUSED
}
TEXT = {row[0]: row[3] for row in relics_dec9.ROWS} | {
    k: t for k, _, t, *_ in relics_dec9.FUSED
}

BY_KEY = {
    "infernal_tithe": (
        (
            "Höllischer Zehnt",
            "Diezmo Infernal",
            "Dîme Infernale",
            "Decima Infernale",
            "地獄の貢ぎ物",
            "지옥의 십일조",
            "Dízimo Infernal",
            "地狱什一税",
            "عُشر الجحيم",
        ),
        (
            "Jedes Mal, wenn du LP zahlst oder Effektschaden erhältst, erhalten Unterweltler-Monster, die du kontrollierst, bis zum Ende dieses Spielzugs 400 ATK.",
            "Cada vez que pagues LP o recibas daño de efecto, los monstruos Demonio que controlas ganan 400 ATK hasta el final de este turno.",
            "Chaque fois que vous payez des LP ou subissez des dommages d'effet, les monstres Démon que vous contrôlez gagnent 400 ATK jusqu'à la fin de ce tour.",
            "Ogni volta che paghi LP o subisci danno da effetto, i mostri Demone che controlli guadagnano 400 ATK fino alla fine di questo turno.",
            "自分がLPを払う度、または効果ダメージを受ける度に、自分フィールドの悪魔族モンスターの攻撃力はターン終了時まで400アップする。",
            "자신이 LP를 지불할 때마다, 또는 효과 데미지를 받을 때마다, 자신 필드의 악마족 몬스터의 공격력은 턴 종료시까지 400 올린다.",
            "Cada vez que você pagar LP ou sofrer dano de efeito, os monstros Demônio que você controla ganham 400 de ATK até o final deste turno.",
            "每次自己支付基本分或受到效果伤害，自己场上的恶魔族怪兽的攻击力直到回合结束时上升400。",
            "في كل مرة تدفع فيها نقاط حياة أو تتعرض لضرر تأثير، تكسب وحوش الشيطان التي تتحكم فيها 400 هجوم حتى نهاية هذا الدور.",
        ),
    ),
    "infernal_recruiter": (
        (
            "Höllischer Anwerber",
            "Reclutador Infernal",
            "Recruteur Infernal",
            "Reclutatore Infernale",
            "地獄の徴兵官",
            "지옥의 모집관",
            "Recrutador Infernal",
            "地狱征兵官",
            "مُجنِّد الجحيم",
        ),
        (
            "Einmal pro Duell, falls ein Unterweltler-Monster, das du kontrollierst, zerstört und auf deinen Friedhof gelegt wird: Du kannst 1 Unterweltler-Monster mit 1500 oder weniger ATK von deinem Deck auf deine Hand nehmen.",
            "Una vez por Duelo, si un monstruo Demonio que controlas es destruido y enviado a tu Cementerio: Puedes añadir a tu mano 1 monstruo Demonio con 1500 o menos ATK desde tu Deck.",
            "Une fois par Duel, si un monstre Démon que vous contrôlez est détruit et envoyé dans votre Cimetière : Vous pouvez ajouter 1 monstre Démon avec 1500 ATK ou moins depuis votre Deck à votre main.",
            "Una volta per Duello, se un mostro Demone che controlli viene distrutto e mandato nel tuo Cimitero: Puoi aggiungere alla tua mano 1 mostro Demone con 1500 o meno ATK dal tuo Deck.",
            "デュエル中に1度、自分フィールドの悪魔族モンスターが破壊され墓地へ送られた場合に発動できる。デッキから攻撃力1500以下の悪魔族モンスター1体を手札に加える。",
            "듀얼 중에 1번, 자신 필드의 악마족 몬스터가 파괴되어 묘지로 보내졌을 경우에 발동할 수 있다. 덱에서 공격력 1500 이하의 악마족 몬스터 1장을 패에 넣는다.",
            "Uma vez por Duelo, se um monstro Demônio que você controla for destruído e enviado para o seu Cemitério: Você pode adicionar 1 monstro Demônio com 1500 ou menos de ATK do seu Deck à sua mão.",
            "决斗中1次，自己场上的恶魔族怪兽被破坏送去墓地的场合才能发动。从卡组把1只攻击力1500以下的恶魔族怪兽加入手卡。",
            "مرة واحدة في كل مبارزة، إذا تم تدمير وحش شيطان تتحكم فيه وإرساله إلى مقبرتك: يمكنك إضافة وحش شيطان واحد بهجوم 1500 أو أقل من مجموعتك إلى يدك.",
        ),
    ),
    "vanguard_call": (
        (
            "Ruf der Vorhut",
            "Llamada de la Vanguardia",
            "Appel de l'Avant-Garde",
            "Richiamo dell'Avanguardia",
            "先陣の号令",
            "선봉의 호령",
            "Chamado da Vanguarda",
            "先锋号令",
            "نداء الطليعة",
        ),
        (
            "Einmal pro Spielzug, wenn du ein Krieger-Monster als Normalbeschwörung beschwörst: Du kannst 1 Krieger-Monster der Stufe 4 oder niedriger als Spezialbeschwörung von deiner Hand in Verteidigungsposition beschwören.",
            "Una vez por turno, cuando Invoques de Modo Normal un monstruo Guerrero: Puedes Invocar de Modo Especial 1 monstruo Guerrero de Nivel 4 o menor desde tu mano en Posición de Defensa.",
            "Une fois par tour, lorsque vous Invoquez Normalement un monstre Guerrier : Vous pouvez Invoquer Spécialement 1 monstre Guerrier de Niveau 4 ou moins depuis votre main en Position de Défense.",
            "Una volta per turno, quando Evochi Normalmente un mostro Guerriero: Puoi Evocare Specialmente 1 mostro Guerriero di Livello 4 o inferiore dalla tua mano in Posizione di Difesa.",
            "1ターンに1度、自分が戦士族モンスターを通常召喚した時に発動できる。手札からレベル4以下の戦士族モンスター1体を守備表示で特殊召喚する。",
            "1턴에 1번, 자신이 전사족 몬스터를 일반 소환했을 때에 발동할 수 있다. 패에서 레벨 4 이하의 전사족 몬스터 1장을 수비 표시로 특수 소환한다.",
            "Uma vez por turno, quando você Invocar por Invocação-Normal um monstro Guerreiro: Você pode Invocar por Invocação-Especial 1 monstro Guerreiro de Nível 4 ou menos da sua mão em Posição de Defesa.",
            "1回合1次，自己把战士族怪兽通常召唤时才能发动。从手卡把1只4星以下的战士族怪兽守备表示特殊召唤。",
            "مرة واحدة في كل دور، عندما تقوم باستدعاء عادي لوحش محارب: يمكنك استدعاء خاص لوحش محارب واحد من المستوى 4 أو أقل من يدك في وضع الدفاع.",
        ),
    ),
    "inherited_blade": (
        (
            "Geerbte Klinge",
            "Hoja Heredada",
            "Lame Héritée",
            "Lama Ereditata",
            "受け継がれし刃",
            "계승된 칼날",
            "Lâmina Herdada",
            "传承之刃",
            "النصل الموروث",
        ),
        (
            "Einmal pro Spielzug, falls ein Monster, das du kontrollierst und das mit einem Ausrüstungszauber ausgerüstet ist, zerstört wird: Du kannst jenen Ausrüstungszauber von deinem Friedhof an ein anderes offenes Monster, das du kontrollierst, ausrüsten.",
            "Una vez por turno, si un monstruo que controlas equipado con una Mágica de Equipo es destruido: Puedes equipar esa Mágica de Equipo desde tu Cementerio a otro monstruo boca arriba que controles.",
            "Une fois par tour, si un monstre que vous contrôlez équipé d'une Magie d'Équipement est détruit : Vous pouvez équiper cette Magie d'Équipement depuis votre Cimetière à un autre monstre face recto que vous contrôlez.",
            "Una volta per turno, se un mostro che controlli equipaggiato con una Magia Equipaggiamento viene distrutto: Puoi equipaggiare quella Magia Equipaggiamento dal tuo Cimitero a un altro mostro scoperto che controlli.",
            "1ターンに1度、装備魔法を装備した自分フィールドのモンスターが破壊された場合に発動できる。その装備魔法を自分の墓地から自分フィールドの他の表側表示モンスターに装備する。",
            "1턴에 1번, 장착 마법을 장착한 자신 필드의 몬스터가 파괴되었을 경우에 발동할 수 있다. 그 장착 마법을 자신의 묘지에서 자신 필드의 다른 앞면 표시 몬스터에게 장착한다.",
            "Uma vez por turno, se um monstro que você controla equipado com uma Magia de Equipamento for destruído: Você pode equipar essa Magia de Equipamento do seu Cemitério a outro monstro com a face para cima que você controla.",
            "1回合1次，装备有装备魔法的自己场上的怪兽被破坏的场合才能发动。把那张装备魔法从自己墓地给自己场上的其他表侧表示怪兽装备。",
            "مرة واحدة في كل دور، إذا تم تدمير وحش تتحكم فيه ومجهز بسحر تجهيز: يمكنك تجهيز سحر التجهيز ذلك من مقبرتك إلى وحش آخر مكشوف تتحكم فيه.",
        ),
    ),
    "funeral_pyre": (
        (
            "Scheiterhaufen",
            "Pira Funeraria",
            "Bûcher Funéraire",
            "Pira Funeraria",
            "火葬の薪",
            "화장의 장작",
            "Pira Funerária",
            "火葬柴堆",
            "المحرقة الجنائزية",
        ),
        (
            "Jedes Mal, wenn ein FEUER-Monster, das du kontrollierst, zerstört und auf deinen Friedhof gelegt wird: Füge deinem Gegner 600 Schaden zu.",
            "Cada vez que un monstruo de FUEGO que controlas sea destruido y enviado a tu Cementerio: Inflige 600 de daño a tu adversario.",
            "Chaque fois qu'un monstre FEU que vous contrôlez est détruit et envoyé dans votre Cimetière : Infligez 600 dommages à votre adversaire.",
            "Ogni volta che un mostro FUOCO che controlli viene distrutto e mandato nel tuo Cimitero: Infliggi 600 danni al tuo avversario.",
            "自分フィールドの炎属性モンスターが破壊され墓地へ送られる度に、相手に600ダメージを与える。",
            "자신 필드의 화염 속성 몬스터가 파괴되어 묘지로 보내질 때마다, 상대에게 600 데미지를 준다.",
            "Cada vez que um monstro de FOGO que você controla for destruído e enviado para o seu Cemitério: Cause 600 de dano ao seu oponente.",
            "每次自己场上的炎属性怪兽被破坏送去墓地，给与对方600伤害。",
            "في كل مرة يتم فيها تدمير وحش نار تتحكم فيه وإرساله إلى مقبرتك: ألحق 600 ضرر بخصمك.",
        ),
    ),
    "riptide": (
        (
            "Sog",
            "Resaca",
            "Contre-Courant",
            "Risacca",
            "離岸流",
            "이안류",
            "Contracorrente",
            "离岸流",
            "التيار الساحب",
        ),
        (
            "Einmal pro Duell, falls ein WASSER-Monster, das du kontrollierst, durch Kampf zerstört wird: Gib das Monster, das es zerstört hat, auf die Hand zurück.",
            "Una vez por Duelo, si un monstruo de AGUA que controlas es destruido en batalla: Devuelve a la mano el monstruo que lo destruyó.",
            "Une fois par Duel, si un monstre EAU que vous contrôlez est détruit au combat : Renvoyez dans la main le monstre qui l'a détruit.",
            "Una volta per Duello, se un mostro ACQUA che controlli viene distrutto in battaglia: Fai ritornare nella mano il mostro che lo ha distrutto.",
            "デュエル中に1度、自分フィールドの水属性モンスターが戦闘で破壊された場合、そのモンスターを破壊したモンスターを持ち主の手札に戻す。",
            "듀얼 중에 1번, 자신 필드의 물 속성 몬스터가 전투로 파괴되었을 경우, 그 몬스터를 파괴한 몬스터를 주인의 패로 되돌린다.",
            "Uma vez por Duelo, se um monstro de ÁGUA que você controla for destruído em batalha: Devolva para a mão o monstro que o destruiu.",
            "决斗中1次，自己场上的水属性怪兽被战斗破坏的场合，把破坏那只怪兽的怪兽回到持有者手卡。",
            "مرة واحدة في كل مبارزة، إذا تم تدمير وحش ماء تتحكم فيه بالمعركة: أعِد الوحش الذي دمره إلى اليد.",
        ),
    ),
    "tailwind": (
        (
            "Rückenwind",
            "Viento de Cola",
            "Vent Arrière",
            "Vento in Poppa",
            "追い風",
            "순풍",
            "Vento de Cauda",
            "顺风",
            "الريح المواتية",
        ),
        (
            "Einmal pro Spielzug, wenn du ein WIND-Monster als Normal- oder Flippbeschwörung beschwörst: Du kannst 1 Zauber/Falle, die dein Gegner kontrolliert, wählen; gib sie auf die Hand zurück.",
            "Una vez por turno, cuando Invoques de Modo Normal o por Volteo un monstruo de VIENTO: Puedes seleccionar 1 Mágica/Trampa que controle tu adversario; devuélvela a la mano.",
            "Une fois par tour, lorsque vous Invoquez Normalement ou par Flip un monstre VENT : Vous pouvez cibler 1 Magie/Piège contrôlée par votre adversaire ; renvoyez-la dans la main.",
            "Una volta per turno, quando Evochi Normalmente o Scopri un mostro VENTO: Puoi scegliere come bersaglio 1 Magia/Trappola controllata dal tuo avversario; falla ritornare nella mano.",
            "1ターンに1度、自分が風属性モンスターを通常召喚・反転召喚した時、相手フィールドの魔法・罠カード1枚を対象として発動できる。そのカードを持ち主の手札に戻す。",
            "1턴에 1번, 자신이 바람 속성 몬스터를 일반 소환 / 반전 소환했을 때, 상대 필드의 마법 / 함정 카드 1장을 대상으로 하고 발동할 수 있다. 그 카드를 주인의 패로 되돌린다.",
            "Uma vez por turno, quando você Invocar por Invocação-Normal ou -Virar um monstro de VENTO: Você pode escolher como alvo 1 Magia/Armadilha que seu oponente controla; devolva-a para a mão.",
            "1回合1次，自己把风属性怪兽通常召唤·反转召唤时，以对方场上1张魔法·陷阱卡为对象才能发动。那张卡回到持有者手卡。",
            "مرة واحدة في كل دور، عندما تقوم باستدعاء عادي أو استدعاء بالقلب لوحش رياح: يمكنك استهداف سحر/فخ واحد يتحكم فيه خصمك؛ أعِده إلى اليد.",
        ),
    ),
    "bedrock": (
        (
            "Grundgestein",
            "Lecho de Roca",
            "Socle Rocheux",
            "Roccia Madre",
            "岩盤",
            "암반",
            "Rocha-Mãe",
            "基岩",
            "الصخر الأساسي",
        ),
        (
            "Jeglicher Kampfschaden, den dein Gegner aus Kämpfen erhält, an denen ein ERDE-Monster in Verteidigungsposition beteiligt ist, das du kontrollierst, wird verdoppelt.",
            "Cualquier daño de batalla que recibe tu adversario de batallas en las que participa un monstruo de TIERRA en Posición de Defensa que controlas se duplica.",
            "Tous les dommages de combat que subit votre adversaire lors de combats impliquant un monstre TERRE en Position de Défense que vous contrôlez sont doublés.",
            "Qualsiasi danno da combattimento che il tuo avversario subisce da battaglie che coinvolgono un mostro TERRA in Posizione di Difesa che controlli viene raddoppiato.",
            "自分フィールドの守備表示の地属性モンスターが関わる戦闘で相手が受ける戦闘ダメージは倍になる。",
            "자신 필드의 수비 표시 땅 속성 몬스터가 관련된 전투로 상대가 받는 전투 데미지는 배가 된다.",
            "Qualquer dano de batalha que seu oponente sofrer em batalhas envolvendo um monstro de TERRA em Posição de Defesa que você controla é dobrado.",
            "自己场上的守备表示的地属性怪兽进行战斗让对方受到的战斗伤害变成2倍。",
            "يتضاعف أي ضرر معركة يتلقاه خصمك من المعارك التي يشارك فيها وحش أرض في وضع الدفاع تتحكم فيه.",
        ),
    ),
    "dark_rulers_court": (
        (
            "Hof des Dunklen Herrschers",
            "Corte del Señor Oscuro",
            "Cour du Seigneur des Ténèbres",
            "Corte del Signore Oscuro",
            "暗黒の支配者の宮廷",
            "암흑 지배자의 궁정",
            "Corte do Soberano Sombrio",
            "暗黑支配者的宫廷",
            "بلاط الحاكم المظلم",
        ),
        (
            "Unterweltler-Monster, die du kontrollierst, erhalten 600 ATK. Jedes Mal, wenn du LP zahlst oder Effektschaden erhältst, erhalten Unterweltler-Monster, die du kontrollierst, 300 ATK. Einmal pro Spielzug, falls ein Unterweltler-Monster auf deinen Friedhof gelegt wird: Du kannst 1 Unterweltler-Monster mit 1500 oder weniger ATK als Spezialbeschwörung von deinem Deck beschwören.",
            "Los monstruos Demonio que controlas ganan 600 ATK. Cada vez que pagues LP o recibas daño de efecto, los monstruos Demonio que controlas ganan 300 ATK. Una vez por turno, si un monstruo Demonio es enviado a tu Cementerio: Puedes Invocar de Modo Especial 1 monstruo Demonio con 1500 o menos ATK desde tu Deck.",
            "Les monstres Démon que vous contrôlez gagnent 600 ATK. Chaque fois que vous payez des LP ou subissez des dommages d'effet, les monstres Démon que vous contrôlez gagnent 300 ATK. Une fois par tour, si un monstre Démon est envoyé dans votre Cimetière : Vous pouvez Invoquer Spécialement 1 monstre Démon avec 1500 ATK ou moins depuis votre Deck.",
            "I mostri Demone che controlli guadagnano 600 ATK. Ogni volta che paghi LP o subisci danno da effetto, i mostri Demone che controlli guadagnano 300 ATK. Una volta per turno, se un mostro Demone viene mandato nel tuo Cimitero: Puoi Evocare Specialmente 1 mostro Demone con 1500 o meno ATK dal tuo Deck.",
            "自分フィールドの悪魔族モンスターの攻撃力は600アップする。自分がLPを払う度、または効果ダメージを受ける度に、自分フィールドの悪魔族モンスターの攻撃力は300アップする。1ターンに1度、悪魔族モンスターが自分の墓地へ送られた場合に発動できる。デッキから攻撃力1500以下の悪魔族モンスター1体を特殊召喚する。",
            "자신 필드의 악마족 몬스터의 공격력은 600 올린다. 자신이 LP를 지불할 때마다, 또는 효과 데미지를 받을 때마다, 자신 필드의 악마족 몬스터의 공격력은 300 올린다. 1턴에 1번, 악마족 몬스터가 자신의 묘지로 보내졌을 경우에 발동할 수 있다. 덱에서 공격력 1500 이하의 악마족 몬스터 1장을 특수 소환한다.",
            "Os monstros Demônio que você controla ganham 600 de ATK. Cada vez que você pagar LP ou sofrer dano de efeito, os monstros Demônio que você controla ganham 300 de ATK. Uma vez por turno, se um monstro Demônio for enviado para o seu Cemitério: Você pode Invocar por Invocação-Especial 1 monstro Demônio com 1500 ou menos de ATK do seu Deck.",
            "自己场上的恶魔族怪兽的攻击力上升600。每次自己支付基本分或受到效果伤害，自己场上的恶魔族怪兽的攻击力上升300。1回合1次，恶魔族怪兽被送去自己墓地的场合才能发动。从卡组把1只攻击力1500以下的恶魔族怪兽特殊召唤。",
            "تكسب وحوش الشيطان التي تتحكم فيها 600 هجوم. في كل مرة تدفع فيها نقاط حياة أو تتعرض لضرر تأثير، تكسب وحوش الشيطان التي تتحكم فيها 300 هجوم. مرة واحدة في كل دور، إذا تم إرسال وحش شيطان إلى مقبرتك: يمكنك استدعاء خاص لوحش شيطان واحد بهجوم 1500 أو أقل من مجموعتك.",
        ),
    ),
    "banner_of_the_vanguard": (
        (
            "Banner der Vorhut",
            "Estandarte de la Vanguardia",
            "Bannière de l'Avant-Garde",
            "Stendardo dell'Avanguardia",
            "先陣の旗印",
            "선봉의 깃발",
            "Estandarte da Vanguarda",
            "先锋战旗",
            "راية الطليعة",
        ),
        (
            "Krieger- und Ungeheuer-Krieger-Monster, die du kontrollierst, erhalten 500 ATK. Einmal pro Spielzug, wenn du ein Krieger-Monster als Normalbeschwörung beschwörst: Du kannst 1 Krieger-Monster als Spezialbeschwörung von deiner Hand beschwören.",
            "Los monstruos Guerrero y Guerrero-Bestia que controlas ganan 500 ATK. Una vez por turno, cuando Invoques de Modo Normal un monstruo Guerrero: Puedes Invocar de Modo Especial 1 monstruo Guerrero desde tu mano.",
            "Les monstres Guerrier et Bête-Guerrier que vous contrôlez gagnent 500 ATK. Une fois par tour, lorsque vous Invoquez Normalement un monstre Guerrier : Vous pouvez Invoquer Spécialement 1 monstre Guerrier depuis votre main.",
            "I mostri Guerriero e Guerriero-Bestia che controlli guadagnano 500 ATK. Una volta per turno, quando Evochi Normalmente un mostro Guerriero: Puoi Evocare Specialmente 1 mostro Guerriero dalla tua mano.",
            "自分フィールドの戦士族・獣戦士族モンスターの攻撃力は500アップする。1ターンに1度、自分が戦士族モンスターを通常召喚した時に発動できる。手札から戦士族モンスター1体を特殊召喚する。",
            "자신 필드의 전사족 / 야수전사족 몬스터의 공격력은 500 올린다. 1턴에 1번, 자신이 전사족 몬스터를 일반 소환했을 때에 발동할 수 있다. 패에서 전사족 몬스터 1장을 특수 소환한다.",
            "Os monstros Guerreiro e Besta-Guerreira que você controla ganham 500 de ATK. Uma vez por turno, quando você Invocar por Invocação-Normal um monstro Guerreiro: Você pode Invocar por Invocação-Especial 1 monstro Guerreiro da sua mão.",
            "自己场上的战士族·兽战士族怪兽的攻击力上升500。1回合1次，自己把战士族怪兽通常召唤时才能发动。从手卡把1只战士族怪兽特殊召唤。",
            "تكسب وحوش المحارب والوحش المحارب التي تتحكم فيها 500 هجوم. مرة واحدة في كل دور، عندما تقوم باستدعاء عادي لوحش محارب: يمكنك استدعاء خاص لوحش محارب واحد من يدك.",
        ),
    ),
    "legacy_of_the_sword": (
        (
            "Vermächtnis des Schwertes",
            "Legado de la Espada",
            "L'Héritage de l'Épée",
            "L'Eredità della Spada",
            "剣の遺産",
            "검의 유산",
            "Legado da Espada",
            "剑之遗产",
            "إرث السيف",
        ),
        (
            "Zu Beginn jedes Duells nimm 1 zufälligen Ausrüstungszauber von deinem Deck auf deine Hand. Jedes Mal, wenn ein Monster, das du kontrollierst und das mit 1 oder mehr Ausrüstungszaubern ausgerüstet ist, das Spielfeld verlässt: Du kannst jene Ausrüstungszauber von deinem Friedhof an andere offene Monster, die du kontrollierst, ausrüsten. Monster, die du kontrollierst und die mit 2 oder mehr Ausrüstungszaubern ausgerüstet sind, können in jeder Battle Phase ein zweites Mal angreifen und nicht durch Karteneffekte zerstört werden.",
            "Al comienzo de cada Duelo, añade a tu mano 1 Mágica de Equipo aleatoria desde tu Deck. Cada vez que un monstruo que controlas equipado con 1 o más Mágicas de Equipo deje el Campo: Puedes equipar esas Mágicas de Equipo desde tu Cementerio a otros monstruos boca arriba que controles. Los monstruos que controlas equipados con 2 o más Mágicas de Equipo pueden realizar un segundo ataque durante cada Battle Phase y no pueden ser destruidos por efectos de cartas.",
            "Au début de chaque Duel, ajoutez 1 Magie d'Équipement aléatoire depuis votre Deck à votre main. Chaque fois qu'un monstre que vous contrôlez équipé d'1 Magie d'Équipement ou plus quitte le Terrain : Vous pouvez équiper ces Magies d'Équipement depuis votre Cimetière à d'autres monstres face recto que vous contrôlez. Les monstres que vous contrôlez équipés de 2 Magies d'Équipement ou plus peuvent effectuer une seconde attaque durant chaque Battle Phase et ne peuvent pas être détruits par des effets de carte.",
            "All'inizio di ogni Duello, aggiungi alla tua mano 1 Magia Equipaggiamento casuale dal tuo Deck. Ogni volta che un mostro che controlli equipaggiato con 1 o più Magie Equipaggiamento lascia il Terreno: Puoi equipaggiare quelle Magie Equipaggiamento dal tuo Cimitero ad altri mostri scoperti che controlli. I mostri che controlli equipaggiati con 2 o più Magie Equipaggiamento possono effettuare un secondo attacco durante ogni Battle Phase e non possono essere distrutti dagli effetti delle carte.",
            "各デュエル開始時に、デッキからランダムな装備魔法1枚を手札に加える。1枚以上の装備魔法を装備した自分フィールドのモンスターがフィールドから離れる度に発動できる。それらの装備魔法を自分の墓地から自分フィールドの他の表側表示モンスターに装備する。装備魔法を2枚以上装備した自分フィールドのモンスターは、各バトルフェイズに2回攻撃でき、効果では破壊されない。",
            "각 듀얼 개시시에, 덱에서 무작위 장착 마법 1장을 패에 넣는다. 1장 이상의 장착 마법을 장착한 자신 필드의 몬스터가 필드에서 벗어날 때마다 발동할 수 있다. 그 장착 마법을 자신의 묘지에서 자신 필드의 다른 앞면 표시 몬스터에게 장착한다. 장착 마법을 2장 이상 장착한 자신 필드의 몬스터는, 각 배틀 페이즈에 2번 공격할 수 있으며, 효과로는 파괴되지 않는다.",
            "No início de cada Duelo, adicione 1 Magia de Equipamento aleatória do seu Deck à sua mão. Cada vez que um monstro que você controla equipado com 1 ou mais Magias de Equipamento sair do Campo: Você pode equipar essas Magias de Equipamento do seu Cemitério a outros monstros com a face para cima que você controla. Os monstros que você controla equipados com 2 ou mais Magias de Equipamento podem realizar um segundo ataque durante cada Battle Phase e não podem ser destruídos por efeitos de cards.",
            "每场决斗开始时，从卡组把1张随机的装备魔法加入手卡。每次装备有1张以上装备魔法的自己场上的怪兽离场才能发动。把那些装备魔法从自己墓地给自己场上的其他表侧表示怪兽装备。装备有2张以上装备魔法的自己场上的怪兽，在每次战斗阶段可以作2次攻击，不会被效果破坏。",
            "في بداية كل مبارزة، أضف سحر تجهيز عشوائيًا واحدًا من مجموعتك إلى يدك. في كل مرة يغادر فيها الميدان وحش تتحكم فيه ومجهز بسحر تجهيز واحد أو أكثر: يمكنك تجهيز أسحار التجهيز تلك من مقبرتك إلى وحوش مكشوفة أخرى تتحكم فيها. يمكن للوحوش التي تتحكم فيها والمجهزة بسحرَي تجهيز أو أكثر القيام بهجوم ثانٍ خلال كل مرحلة معركة، ولا يمكن تدميرها بتأثيرات البطاقات.",
        ),
    ),
    "heavenly_court": (
        (
            "Himmlischer Hof",
            "Corte Celestial",
            "Cour Céleste",
            "Corte Celeste",
            "天上の宮廷",
            "천상의 궁정",
            "Corte Celestial",
            "天上宫廷",
            "البلاط السماوي",
        ),
        (
            'Zu Beginn jedes Duells lege 1 "Das Heiligtum im Himmel" offen von deinem Deck in deine Spielfeldzone. Jedes Mal, wenn du LP erhältst: Füge deinem Gegner Schaden in Höhe der erhaltenen LP zu, und Fee-Monster, die du kontrollierst, erhalten bis zum Ende dieses Spielzugs ATK in Höhe der erhaltenen LP. Einmal pro Spielzug, solange "Das Heiligtum im Himmel" offen auf dem Spielfeld liegt: Du kannst 1 Fee-Monster als Tribut anbieten; beschwöre 1 Fee-Monster der Stufe 7 oder höher als Spezialbeschwörung von deiner Hand oder deinem Deck, wobei du seine Beschwörungsbedingungen ignorierst.',
            'Al comienzo de cada Duelo, coloca boca arriba en tu Zona de Campo 1 "El Santuario en el Cielo" desde tu Deck. Cada vez que ganes LP: Inflige a tu adversario daño igual a los LP que ganaste, y los monstruos Hada que controlas ganan ATK igual a los LP que ganaste hasta el final de este turno. Una vez por turno, mientras "El Santuario en el Cielo" esté boca arriba en el Campo: Puedes Sacrificar 1 monstruo Hada; Invoca de Modo Especial 1 monstruo Hada de Nivel 7 o mayor desde tu mano o Deck, ignorando sus condiciones de Invocación.',
            'Au début de chaque Duel, placez 1 "Le Sanctuaire dans le Ciel" depuis votre Deck face recto dans votre Zone Terrain. Chaque fois que vous gagnez des LP : Infligez à votre adversaire des dommages égaux aux LP gagnés, et les monstres Elfe que vous contrôlez gagnent un montant d\'ATK égal aux LP gagnés jusqu\'à la fin de ce tour. Une fois par tour, tant que "Le Sanctuaire dans le Ciel" est face recto sur le Terrain : Vous pouvez Sacrifier 1 monstre Elfe ; Invoquez Spécialement 1 monstre Elfe de Niveau 7 ou plus depuis votre main ou Deck, en ignorant ses conditions d\'Invocation.',
            'All\'inizio di ogni Duello, metti scoperta nella tua Zona Terreno 1 "Il Santuario nel Cielo" dal tuo Deck. Ogni volta che guadagni LP: Infliggi al tuo avversario danni pari agli LP guadagnati, e i mostri Fata che controlli guadagnano ATK pari agli LP guadagnati fino alla fine di questo turno. Una volta per turno, mentre "Il Santuario nel Cielo" è scoperta sul Terreno: Puoi offrire come Tributo 1 mostro Fata; Evoca Specialmente 1 mostro Fata di Livello 7 o superiore dalla tua mano o Deck, ignorando le sue condizioni di Evocazione.',
            "各デュエル開始時に、デッキから「天空の聖域」1枚を自分のフィールドゾーンに表側表示で置く。自分がLPを回復する度に、回復した数値分のダメージを相手に与え、自分フィールドの天使族モンスターの攻撃力はターン終了時まで回復した数値分アップする。「天空の聖域」がフィールドに表側表示で存在する限り1ターンに1度、自分フィールドの天使族モンスター1体をリリースして発動できる。手札・デッキからレベル7以上の天使族モンスター1体を召喚条件を無視して特殊召喚する。",
            '각 듀얼 개시시에, 덱에서 "천공의 성역" 1장을 자신의 필드 존에 앞면 표시로 놓는다. 자신이 LP를 회복할 때마다, 회복한 수치만큼의 데미지를 상대에게 주고, 자신 필드의 천사족 몬스터의 공격력은 턴 종료시까지 회복한 수치만큼 올린다. "천공의 성역"이 필드에 앞면 표시로 존재하는 한 1턴에 1번, 자신 필드의 천사족 몬스터 1장을 릴리스하고 발동할 수 있다. 패 / 덱에서 레벨 7 이상의 천사족 몬스터 1장을 소환 조건을 무시하고 특수 소환한다.',
            'No início de cada Duelo, coloque 1 "O Santuário no Céu" do seu Deck com a face para cima na sua Zona de Campo. Cada vez que você ganhar LP: Cause ao seu oponente dano igual aos LP que você ganhou, e os monstros Fada que você controla ganham ATK igual aos LP que você ganhou até o final deste turno. Uma vez por turno, enquanto "O Santuário no Céu" estiver com a face para cima no campo: Você pode oferecer como Tributo 1 monstro Fada; Invoque por Invocação-Especial 1 monstro Fada de Nível 7 ou mais da sua mão ou Deck, ignorando as condições de Invocação dele.',
            "每场决斗开始时，从卡组把1张「天空圣域」在自己的场地区域表侧表示放置。每次自己回复基本分，给与对方回复数值的伤害，自己场上的天使族怪兽的攻击力直到回合结束时上升回复的数值。只要「天空圣域」在场上表侧表示存在，1回合1次，把自己场上1只天使族怪兽解放才能发动。从手卡·卡组把1只7星以上的天使族怪兽无视召唤条件特殊召唤。",
            'في بداية كل مبارزة، ضع 1 "الملاذ في السماء" من مجموعتك مكشوفًا في منطقة الميدان الخاصة بك. في كل مرة تكسب فيها نقاط حياة: ألحق بخصمك ضررًا يساوي نقاط الحياة التي كسبتها، وتكسب وحوش الجنية التي تتحكم فيها هجومًا يساوي نقاط الحياة التي كسبتها حتى نهاية هذا الدور. مرة واحدة في كل دور، طالما أن "الملاذ في السماء" مكشوف في الميدان: يمكنك تقديم وحش جنية واحد كقربان؛ قم باستدعاء خاص لوحش جنية واحد من المستوى 7 أو أعلى من يدك أو مجموعتك، متجاهلًا شروط استدعائه.',
        ),
    ),
    "dimensional_sovereign": (
        (
            "Dimensionaler Souverän",
            "Soberano Dimensional",
            "Souverain Dimensionnel",
            "Sovrano Dimensionale",
            "次元の覇者",
            "차원의 패자",
            "Soberano Dimensional",
            "次元霸主",
            "سيد الأبعاد",
        ),
        (
            "Monster, die du kontrollierst, erhalten 100 ATK für jede verbannte Karte. Einmal pro Spielzug, während deiner Standby Phase: Du kannst 1 Karte von deinem Deck verbannen. Jedes Mal, wenn ein Monster, das du kontrollierst, deinem Gegner Kampfschaden zufügt: Du kannst 1 Karte in einem der beiden Friedhöfe wählen; verbanne sie. Einmal pro Spielzug, während deiner End Phase: Du kannst 1 deiner verbannten Monster wählen; beschwöre es als Spezialbeschwörung.",
            "Los monstruos que controlas ganan 100 ATK por cada carta desterrada. Una vez por turno, durante tu Standby Phase: Puedes desterrar 1 carta de tu Deck. Cada vez que un monstruo que controlas inflija daño de batalla a tu adversario: Puedes seleccionar 1 carta en cualquier Cementerio; destiérrala. Una vez por turno, durante tu End Phase: Puedes seleccionar 1 de tus monstruos desterrados; Invócalo de Modo Especial.",
            "Les monstres que vous contrôlez gagnent 100 ATK pour chaque carte bannie. Une fois par tour, durant votre Standby Phase : Vous pouvez bannir 1 carte de votre Deck. Chaque fois qu'un monstre que vous contrôlez inflige des dommages de combat à votre adversaire : Vous pouvez cibler 1 carte dans l'un des Cimetières ; bannissez-la. Une fois par tour, durant votre End Phase : Vous pouvez cibler 1 de vos monstres bannis ; Invoquez-le Spécialement.",
            "I mostri che controlli guadagnano 100 ATK per ogni carta bandita. Una volta per turno, durante la tua Standby Phase: Puoi bandire 1 carta dal tuo Deck. Ogni volta che un mostro che controlli infligge danno da combattimento al tuo avversario: Puoi scegliere come bersaglio 1 carta in uno dei due Cimiteri; banniscila. Una volta per turno, durante la tua End Phase: Puoi scegliere come bersaglio 1 dei tuoi mostri banditi; Evocalo Specialmente.",
            "自分フィールドのモンスターの攻撃力は、除外されているカードの数×100アップする。1ターンに1度、自分スタンバイフェイズに発動できる。自分のデッキからカード1枚を除外する。自分フィールドのモンスターが相手に戦闘ダメージを与える度に、お互いの墓地のカード1枚を対象として発動できる。そのカードを除外する。1ターンに1度、自分エンドフェイズに、除外されている自分のモンスター1体を対象として発動できる。そのモンスターを特殊召喚する。",
            "자신 필드의 몬스터의 공격력은, 제외되어 있는 카드의 수 × 100 올린다. 1턴에 1번, 자신 스탠바이 페이즈에 발동할 수 있다. 자신의 덱에서 카드 1장을 제외한다. 자신 필드의 몬스터가 상대에게 전투 데미지를 줄 때마다, 서로의 묘지의 카드 1장을 대상으로 하고 발동할 수 있다. 그 카드를 제외한다. 1턴에 1번, 자신 엔드 페이즈에, 제외되어 있는 자신의 몬스터 1장을 대상으로 하고 발동할 수 있다. 그 몬스터를 특수 소환한다.",
            "Os monstros que você controla ganham 100 de ATK para cada card banido. Uma vez por turno, durante sua Standby Phase: Você pode banir 1 card do seu Deck. Cada vez que um monstro que você controla causar dano de batalha ao seu oponente: Você pode escolher como alvo 1 card em qualquer Cemitério; bana-o. Uma vez por turno, durante sua End Phase: Você pode escolher como alvo 1 dos seus monstros banidos; Invoque-o por Invocação-Especial.",
            "自己场上的怪兽的攻击力上升除外的卡数量×100。1回合1次，自己准备阶段才能发动。从自己卡组把1张卡除外。每次自己场上的怪兽给与对方战斗伤害，以双方墓地1张卡为对象才能发动。那张卡除外。1回合1次，自己结束阶段，以自己1只除外的怪兽为对象才能发动。那只怪兽特殊召唤。",
            "تكسب الوحوش التي تتحكم فيها 100 هجوم لكل بطاقة منفية. مرة واحدة في كل دور، خلال مرحلة الاستعداد الخاصة بك: يمكنك نفي بطاقة واحدة من مجموعتك. في كل مرة يلحق فيها وحش تتحكم فيه ضرر معركة بخصمك: يمكنك استهداف بطاقة واحدة في أي مقبرة؛ انفِها. مرة واحدة في كل دور، خلال مرحلة النهاية الخاصة بك: يمكنك استهداف وحش واحد من وحوشك المنفية؛ قم باستدعائه استدعاءً خاصًا.",
        ),
    ),
    "inferno_crown": (
        (
            "Inferno-Krone",
            "Corona Infernal",
            "Couronne Infernale",
            "Corona Infernale",
            "業火の王冠",
            "업화의 왕관",
            "Coroa Infernal",
            "业火王冠",
            "تاج الجحيم",
        ),
        (
            "FEUER-Monster, die du kontrollierst, erhalten 400 ATK/DEF. Jedes Mal, wenn ein FEUER-Monster, das du kontrollierst, zerstört und auf deinen Friedhof gelegt wird: Füge deinem Gegner 1000 Schaden zu. Einmal pro Spielzug, falls ein FEUER-Monster, das du kontrollierst, ein Monster deines Gegners durch Kampf zerstört: Füge deinem Gegner Schaden in Höhe der Hälfte der Original-ATK jenes Monsters zu.",
            "Los monstruos de FUEGO que controlas ganan 400 ATK/DEF. Cada vez que un monstruo de FUEGO que controlas sea destruido y enviado a tu Cementerio: Inflige 1000 de daño a tu adversario. Una vez por turno, si un monstruo de FUEGO que controlas destruye en batalla un monstruo de tu adversario: Inflige a tu adversario daño igual a la mitad del ATK original de ese monstruo.",
            "Les monstres FEU que vous contrôlez gagnent 400 ATK/DEF. Chaque fois qu'un monstre FEU que vous contrôlez est détruit et envoyé dans votre Cimetière : Infligez 1000 dommages à votre adversaire. Une fois par tour, si un monstre FEU que vous contrôlez détruit un monstre de votre adversaire au combat : Infligez à votre adversaire des dommages égaux à la moitié de l'ATK d'origine de ce monstre.",
            "I mostri FUOCO che controlli guadagnano 400 ATK/DEF. Ogni volta che un mostro FUOCO che controlli viene distrutto e mandato nel tuo Cimitero: Infliggi 1000 danni al tuo avversario. Una volta per turno, se un mostro FUOCO che controlli distrugge in battaglia un mostro del tuo avversario: Infliggi al tuo avversario danni pari alla metà dell'ATK originale di quel mostro.",
            "自分フィールドの炎属性モンスターの攻撃力・守備力は400アップする。自分フィールドの炎属性モンスターが破壊され墓地へ送られる度に、相手に1000ダメージを与える。1ターンに1度、自分フィールドの炎属性モンスターが戦闘で相手モンスターを破壊した場合、そのモンスターの元々の攻撃力の半分のダメージを相手に与える。",
            "자신 필드의 화염 속성 몬스터의 공격력 / 수비력은 400 올린다. 자신 필드의 화염 속성 몬스터가 파괴되어 묘지로 보내질 때마다, 상대에게 1000 데미지를 준다. 1턴에 1번, 자신 필드의 화염 속성 몬스터가 전투로 상대 몬스터를 파괴했을 경우, 그 몬스터의 원래 공격력의 절반만큼의 데미지를 상대에게 준다.",
            "Os monstros de FOGO que você controla ganham 400 de ATK/DEF. Cada vez que um monstro de FOGO que você controla for destruído e enviado para o seu Cemitério: Cause 1000 de dano ao seu oponente. Uma vez por turno, se um monstro de FOGO que você controla destruir um monstro do seu oponente em batalha: Cause ao seu oponente dano igual à metade do ATK original daquele monstro.",
            "自己场上的炎属性怪兽的攻击力·守备力上升400。每次自己场上的炎属性怪兽被破坏送去墓地，给与对方1000伤害。1回合1次，自己场上的炎属性怪兽战斗破坏对方怪兽的场合，给与对方那只怪兽的原本攻击力一半的伤害。",
            "تكسب وحوش النار التي تتحكم فيها 400 هجوم/دفاع. في كل مرة يتم فيها تدمير وحش نار تتحكم فيه وإرساله إلى مقبرتك: ألحق 1000 ضرر بخصمك. مرة واحدة في كل دور، إذا دمر وحش نار تتحكم فيه وحشًا لخصمك بالمعركة: ألحق بخصمك ضررًا يساوي نصف الهجوم الأصلي لذلك الوحش.",
        ),
    ),
    "maelstrom": (
        (
            "Mahlstrom",
            "Remolino",
            "Maelström",
            "Maelstrom",
            "大渦",
            "대소용돌이",
            "Redemoinho",
            "大漩涡",
            "الدوامة",
        ),
        (
            "WASSER-Monster, die du kontrollierst, erhalten 400 ATK/DEF. Jedes Mal, wenn ein WASSER-Monster, das du kontrollierst, durch Kampf zerstört wird, gib das Monster, das es zerstört hat, auf die Hand zurück. Einmal pro Spielzug, während deiner Main Phase, falls du 3 oder mehr offene WASSER-Monster kontrollierst: Du kannst 1 Karte, die dein Gegner kontrolliert, wählen; gib sie auf die Hand zurück.",
            "Los monstruos de AGUA que controlas ganan 400 ATK/DEF. Cada vez que un monstruo de AGUA que controlas sea destruido en batalla, devuelve a la mano el monstruo que lo destruyó. Una vez por turno, durante tu Main Phase, si controlas 3 o más monstruos de AGUA boca arriba: Puedes seleccionar 1 carta que controle tu adversario; devuélvela a la mano.",
            "Les monstres EAU que vous contrôlez gagnent 400 ATK/DEF. Chaque fois qu'un monstre EAU que vous contrôlez est détruit au combat, renvoyez dans la main le monstre qui l'a détruit. Une fois par tour, durant votre Main Phase, si vous contrôlez 3 monstres EAU face recto ou plus : Vous pouvez cibler 1 carte contrôlée par votre adversaire ; renvoyez-la dans la main.",
            "I mostri ACQUA che controlli guadagnano 400 ATK/DEF. Ogni volta che un mostro ACQUA che controlli viene distrutto in battaglia, fai ritornare nella mano il mostro che lo ha distrutto. Una volta per turno, durante la tua Main Phase, se controlli 3 o più mostri ACQUA scoperti: Puoi scegliere come bersaglio 1 carta controllata dal tuo avversario; falla ritornare nella mano.",
            "自分フィールドの水属性モンスターの攻撃力・守備力は400アップする。自分フィールドの水属性モンスターが戦闘で破壊される度に、そのモンスターを破壊したモンスターを持ち主の手札に戻す。1ターンに1度、自分メインフェイズに、自分フィールドに表側表示の水属性モンスターが3体以上存在する場合、相手フィールドのカード1枚を対象として発動できる。そのカードを持ち主の手札に戻す。",
            "자신 필드의 물 속성 몬스터의 공격력 / 수비력은 400 올린다. 자신 필드의 물 속성 몬스터가 전투로 파괴될 때마다, 그 몬스터를 파괴한 몬스터를 주인의 패로 되돌린다. 1턴에 1번, 자신 메인 페이즈에, 자신 필드에 앞면 표시의 물 속성 몬스터가 3장 이상 존재할 경우, 상대 필드의 카드 1장을 대상으로 하고 발동할 수 있다. 그 카드를 주인의 패로 되돌린다.",
            "Os monstros de ÁGUA que você controla ganham 400 de ATK/DEF. Cada vez que um monstro de ÁGUA que você controla for destruído em batalha, devolva para a mão o monstro que o destruiu. Uma vez por turno, durante sua Main Phase, se você controlar 3 ou mais monstros de ÁGUA com a face para cima: Você pode escolher como alvo 1 card que seu oponente controla; devolva-o para a mão.",
            "自己场上的水属性怪兽的攻击力·守备力上升400。每次自己场上的水属性怪兽被战斗破坏，把破坏那只怪兽的怪兽回到持有者手卡。1回合1次，自己主要阶段，自己场上有3只以上表侧表示的水属性怪兽存在的场合，以对方场上1张卡为对象才能发动。那张卡回到持有者手卡。",
            "تكسب وحوش الماء التي تتحكم فيها 400 هجوم/دفاع. في كل مرة يتم فيها تدمير وحش ماء تتحكم فيه بالمعركة، أعِد الوحش الذي دمره إلى اليد. مرة واحدة في كل دور، خلال المرحلة الرئيسية الخاصة بك، إذا كنت تتحكم في 3 وحوش ماء مكشوفة أو أكثر: يمكنك استهداف بطاقة واحدة يتحكم فيها خصمك؛ أعِدها إلى اليد.",
        ),
    ),
    "cyclone_crown": (
        (
            "Zyklon-Krone",
            "Corona Ciclón",
            "Couronne Cyclone",
            "Corona Ciclone",
            "旋風の王冠",
            "선풍의 왕관",
            "Coroa Ciclone",
            "旋风王冠",
            "تاج الإعصار",
        ),
        (
            "WIND-Monster, die du kontrollierst, erhalten 400 ATK. Jedes Mal, wenn du ein WIND-Monster als Normal- oder Flippbeschwörung beschwörst: Du kannst 1 Karte, die dein Gegner kontrolliert, wählen; gib sie auf die Hand zurück. Wenn ein Monster deines Gegners einen Angriff auf ein WIND-Monster, das du kontrollierst, deklariert, solange es das einzige Monster ist, das du kontrollierst: Du kannst jenen Angriff zu einem direkten Angriff machen.",
            "Los monstruos de VIENTO que controlas ganan 400 ATK. Cada vez que Invoques de Modo Normal o por Volteo un monstruo de VIENTO: Puedes seleccionar 1 carta que controle tu adversario; devuélvela a la mano. Cuando un monstruo de tu adversario declare un ataque a un monstruo de VIENTO que controlas, mientras sea el único monstruo que controlas: Puedes convertir ese ataque en un ataque directo.",
            "Les monstres VENT que vous contrôlez gagnent 400 ATK. Chaque fois que vous Invoquez Normalement ou par Flip un monstre VENT : Vous pouvez cibler 1 carte contrôlée par votre adversaire ; renvoyez-la dans la main. Lorsqu'un monstre de votre adversaire déclare une attaque contre un monstre VENT que vous contrôlez, tant que c'est le seul monstre que vous contrôlez : Vous pouvez faire de cette attaque une attaque directe.",
            "I mostri VENTO che controlli guadagnano 400 ATK. Ogni volta che Evochi Normalmente o Scopri un mostro VENTO: Puoi scegliere come bersaglio 1 carta controllata dal tuo avversario; falla ritornare nella mano. Quando un mostro del tuo avversario dichiara un attacco a un mostro VENTO che controlli, mentre è l'unico mostro che controlli: Puoi rendere quell'attacco un attacco diretto.",
            "自分フィールドの風属性モンスターの攻撃力は400アップする。自分が風属性モンスターを通常召喚・反転召喚する度に、相手フィールドのカード1枚を対象として発動できる。そのカードを持ち主の手札に戻す。自分フィールドのモンスターが風属性モンスター1体のみの場合、そのモンスターに相手モンスターが攻撃宣言した時に発動できる。その攻撃を直接攻撃にする。",
            "자신 필드의 바람 속성 몬스터의 공격력은 400 올린다. 자신이 바람 속성 몬스터를 일반 소환 / 반전 소환할 때마다, 상대 필드의 카드 1장을 대상으로 하고 발동할 수 있다. 그 카드를 주인의 패로 되돌린다. 자신 필드의 몬스터가 바람 속성 몬스터 1장뿐일 경우, 그 몬스터에게 상대 몬스터가 공격 선언했을 때에 발동할 수 있다. 그 공격을 직접 공격으로 한다.",
            "Os monstros de VENTO que você controla ganham 400 de ATK. Cada vez que você Invocar por Invocação-Normal ou -Virar um monstro de VENTO: Você pode escolher como alvo 1 card que seu oponente controla; devolva-o para a mão. Quando um monstro do seu oponente declarar um ataque a um monstro de VENTO que você controla, enquanto ele for o único monstro que você controla: Você pode tornar esse ataque um ataque direto.",
            "自己场上的风属性怪兽的攻击力上升400。每次自己把风属性怪兽通常召唤·反转召唤，以对方场上1张卡为对象才能发动。那张卡回到持有者手卡。自己场上的怪兽只有1只风属性怪兽的场合，对方怪兽向那只怪兽攻击宣言时才能发动。那次攻击变成直接攻击。",
            "تكسب وحوش الرياح التي تتحكم فيها 400 هجوم. في كل مرة تقوم فيها باستدعاء عادي أو استدعاء بالقلب لوحش رياح: يمكنك استهداف بطاقة واحدة يتحكم فيها خصمك؛ أعِدها إلى اليد. عندما يعلن وحش لخصمك هجومًا على وحش رياح تتحكم فيه، طالما أنه الوحش الوحيد الذي تتحكم فيه: يمكنك جعل ذلك الهجوم هجومًا مباشرًا.",
        ),
    ),
    "gaias_bulwark": (
        (
            "Gaias Bollwerk",
            "Baluarte de Gaia",
            "Rempart de Gaïa",
            "Baluardo di Gaia",
            "大地母神の城壁",
            "가이아의 성벽",
            "Baluarte de Gaia",
            "盖亚壁垒",
            "حصن غايا",
        ),
        (
            "ERDE-Monster, die du kontrollierst, erhalten 400 ATK/DEF. Jeglicher Kampfschaden, den dein Gegner aus Kämpfen erhält, an denen ein ERDE-Monster in Verteidigungsposition beteiligt ist, das du kontrollierst, wird verdoppelt. Dein Gegner muss seine Battle Phase durchführen, falls möglich, und Monster, die er kontrolliert, müssen angreifen, falls möglich. Zu Beginn der Battle Phase deines Gegners ändere alle Monster, die er kontrolliert, in offene Angriffsposition.",
            "Los monstruos de TIERRA que controlas ganan 400 ATK/DEF. Cualquier daño de batalla que recibe tu adversario de batallas en las que participa un monstruo de TIERRA en Posición de Defensa que controlas se duplica. Tu adversario debe realizar su Battle Phase, si puede, y los monstruos que controla deben atacar, si pueden. Al comienzo de la Battle Phase de tu adversario, cambia a Posición de Ataque boca arriba todos los monstruos que controla.",
            "Les monstres TERRE que vous contrôlez gagnent 400 ATK/DEF. Tous les dommages de combat que subit votre adversaire lors de combats impliquant un monstre TERRE en Position de Défense que vous contrôlez sont doublés. Votre adversaire doit effectuer sa Battle Phase, si possible, et les monstres qu'il contrôle doivent attaquer, si possible. Au début de la Battle Phase de votre adversaire, changez tous les monstres qu'il contrôle en Position d'Attaque face recto.",
            "I mostri TERRA che controlli guadagnano 400 ATK/DEF. Qualsiasi danno da combattimento che il tuo avversario subisce da battaglie che coinvolgono un mostro TERRA in Posizione di Difesa che controlli viene raddoppiato. Il tuo avversario deve effettuare la sua Battle Phase, se possibile, e i mostri che controlla devono attaccare, se possibile. All'inizio della Battle Phase del tuo avversario, cambia tutti i mostri che controlla in Posizione di Attacco scoperta.",
            "自分フィールドの地属性モンスターの攻撃力・守備力は400アップする。自分フィールドの守備表示の地属性モンスターが関わる戦闘で相手が受ける戦闘ダメージは倍になる。相手は可能ならバトルフェイズを行わなければならず、相手フィールドのモンスターは可能なら攻撃しなければならない。相手バトルフェイズ開始時に、相手フィールドのモンスターを全て表側攻撃表示にする。",
            "자신 필드의 땅 속성 몬스터의 공격력 / 수비력은 400 올린다. 자신 필드의 수비 표시 땅 속성 몬스터가 관련된 전투로 상대가 받는 전투 데미지는 배가 된다. 상대는 가능하면 배틀 페이즈를 실행해야 하며, 상대 필드의 몬스터는 가능하면 공격해야 한다. 상대 배틀 페이즈 개시시에, 상대 필드의 몬스터를 전부 앞면 공격 표시로 한다.",
            "Os monstros de TERRA que você controla ganham 400 de ATK/DEF. Qualquer dano de batalha que seu oponente sofrer em batalhas envolvendo um monstro de TERRA em Posição de Defesa que você controla é dobrado. Seu oponente deve realizar a Battle Phase dele, se possível, e os monstros que ele controla devem atacar, se possível. No início da Battle Phase do seu oponente, mude todos os monstros que ele controla para Posição de Ataque com a face para cima.",
            "自己场上的地属性怪兽的攻击力·守备力上升400。自己场上的守备表示的地属性怪兽进行战斗让对方受到的战斗伤害变成2倍。对方可能的话必须进行战斗阶段，对方场上的怪兽可能的话必须作出攻击。对方战斗阶段开始时，对方场上的怪兽全部变成表侧攻击表示。",
            "تكسب وحوش الأرض التي تتحكم فيها 400 هجوم/دفاع. يتضاعف أي ضرر معركة يتلقاه خصمك من المعارك التي يشارك فيها وحش أرض في وضع الدفاع تتحكم فيه. يجب على خصمك إجراء مرحلة المعركة الخاصة به إن أمكن، ويجب على الوحوش التي يتحكم فيها الهجوم إن أمكن. في بداية مرحلة المعركة الخاصة بخصمك، غيّر جميع الوحوش التي يتحكم فيها إلى وضع الهجوم المكشوف.",
        ),
    ),
    "wildfire": (
        (
            "Lauffeuer",
            "Incendio Forestal",
            "Feu de Forêt",
            "Incendio Boschivo",
            "野火",
            "들불",
            "Incêndio Florestal",
            "野火",
            "النار الجامحة",
        ),
        (
            "Pyro-Monster, die du kontrollierst, erhalten 600 ATK. FEUER-Monster, die du kontrollierst, erhalten 200 ATK/DEF. Jedes Mal, wenn ein Pyro-Monster, das du kontrollierst, ein Monster deines Gegners durch Kampf zerstört: Füge deinem Gegner 1000 Schaden zu.",
            "Los monstruos Piro que controlas ganan 600 ATK. Los monstruos de FUEGO que controlas ganan 200 ATK/DEF. Cada vez que un monstruo Piro que controlas destruya en batalla un monstruo de tu adversario: Inflige 1000 de daño a tu adversario.",
            "Les monstres Pyro que vous contrôlez gagnent 600 ATK. Les monstres FEU que vous contrôlez gagnent 200 ATK/DEF. Chaque fois qu'un monstre Pyro que vous contrôlez détruit un monstre de votre adversaire au combat : Infligez 1000 dommages à votre adversaire.",
            "I mostri Pyro che controlli guadagnano 600 ATK. I mostri FUOCO che controlli guadagnano 200 ATK/DEF. Ogni volta che un mostro Pyro che controlli distrugge in battaglia un mostro del tuo avversario: Infliggi 1000 danni al tuo avversario.",
            "自分フィールドの炎族モンスターの攻撃力は600アップする。自分フィールドの炎属性モンスターの攻撃力・守備力は200アップする。自分フィールドの炎族モンスターが戦闘で相手モンスターを破壊する度に、相手に1000ダメージを与える。",
            "자신 필드의 화염족 몬스터의 공격력은 600 올린다. 자신 필드의 화염 속성 몬스터의 공격력 / 수비력은 200 올린다. 자신 필드의 화염족 몬스터가 전투로 상대 몬스터를 파괴할 때마다, 상대에게 1000 데미지를 준다.",
            "Os monstros Piro que você controla ganham 600 de ATK. Os monstros de FOGO que você controla ganham 200 de ATK/DEF. Cada vez que um monstro Piro que você controla destruir um monstro do seu oponente em batalha: Cause 1000 de dano ao seu oponente.",
            "自己场上的炎族怪兽的攻击力上升600。自己场上的炎属性怪兽的攻击力·守备力上升200。每次自己场上的炎族怪兽战斗破坏对方怪兽，给与对方1000伤害。",
            "تكسب وحوش البايرو التي تتحكم فيها 600 هجوم. تكسب وحوش النار التي تتحكم فيها 200 هجوم/دفاع. في كل مرة يدمر فيها وحش بايرو تتحكم فيه وحشًا لخصمك بالمعركة: ألحق 1000 ضرر بخصمك.",
        ),
    ),
}
TERMS = {}
for key, (names, texts) in BY_KEY.items():
    TERMS[NAME[key]] = names
    TERMS[TEXT[key]] = texts


def main():
    assert set(BY_KEY) == set(NAME), sorted(set(NAME) ^ set(BY_KEY))
    for i, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        before = len(table)
        for en, values in TERMS.items():
            table.setdefault(en, values[i])
        if len(table) != before:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
    path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    have = {(r["group"], r["en"]) for r in rows}
    for key in BY_KEY:
        for en, ctx in (
            (NAME[key], f"relic name ({key})"),
            (TEXT[key], f"relic effect ({key})"),
        ):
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

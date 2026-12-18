"""The user's second batch of relic picks of 2026-12-09 (relics_dec9b.py): 12 relics, 5 shadow relics and 6 fused relics.
Name and text in de, es, fr, it, ja, ko, pt, zh and ar, plus the catalog rows. The English keys are read from relics_dec9b.py,
so they always match the game's text. Also the card-choice prompts of Set It Up and Lucky Loot and Set It Up's two shadow
relic screen parts (UI only, no catalog rows). Never overwrites an existing translation (Arabic included).
Archetype and card names follow the game's localized card database (data/i18n/cards)."""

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
import relics_dec9b

LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh", "ar"]
NAME = (
    {k: n for k, n, *_ in relics_dec9b.ROWS}
    | {"cursed_" + k: n for _, k, n, *_ in relics_dec9b.CURSED}
    | {k: n for k, n, *_ in relics_dec9b.FUSED}
)
TEXT = (
    {row[0]: row[3] for row in relics_dec9b.ROWS}
    | {"cursed_" + k: t for _, k, _, t, *_ in relics_dec9b.CURSED}
    | {k: t for k, _, t, *_ in relics_dec9b.FUSED}
)

# Set It Up splits on the shadow relic screen: the upside, then the drawback.
SET_UP_TAIL = "Your starting hand is 3 cards smaller."
SET_UP_HEAD = TEXT["cursed_set_it_up"].split(" " + SET_UP_TAIL)[0]
SET_UP_HEAD_T = (
    "Wenn du dieses Relikt erhältst, wähle 1 Karte in deinem Deck. Zu Beginn jedes Duells nimm jene Karte von deinem Deck auf deine Hand (falls sie nicht in deinem Deck ist, passiert nichts).",
    "Cuando obtengas esta reliquia, elige 1 carta de tu Deck. Al comienzo de cada Duelo, añade esa carta desde tu Deck a tu mano (si no está en tu Deck, no ocurre nada).",
    "Lorsque vous obtenez cette relique, choisissez 1 carte dans votre Deck. Au début de chaque Duel, ajoutez cette carte depuis votre Deck à votre main (si elle n'est pas dans votre Deck, rien ne se passe).",
    "Quando ottieni questa reliquia, scegli 1 carta nel tuo Deck. All'inizio di ogni Duello, aggiungi quella carta dal tuo Deck alla tua mano (se non è nel tuo Deck, non succede nulla).",
    "このレリックを入手した時、自分のデッキのカード1枚を選ぶ。各デュエル開始時に、そのカードをデッキから手札に加える（デッキに存在しない場合は何も起こらない）。",
    "이 유물을 얻었을 때, 자신의 덱의 카드 1장을 고른다. 각 듀얼 개시시에, 그 카드를 덱에서 패에 넣는다(덱에 없을 경우, 아무 일도 일어나지 않는다).",
    "Quando você ganhar esta relíquia, escolha 1 card no seu Deck. No início de cada Duelo, adicione esse card do seu Deck à sua mão (se ele não estiver no seu Deck, nada acontece).",
    "得到这个遗物时，选择自己卡组中的1张卡。每场决斗开始时，把那张卡从卡组加入手卡（不在卡组中的场合，什么也不发生）。",
    "عندما تحصل على هذا الأثر، اختر بطاقة واحدة في مجموعتك. في بداية كل مبارزة، أضف تلك البطاقة من مجموعتك إلى يدك (إذا لم تكن في مجموعتك، فلا يحدث شيء).",
)
SET_UP_TAIL_T = (
    "Deine Starthand ist um 3 Karten kleiner.",
    "Tu mano inicial tiene 3 cartas menos.",
    "Votre main de départ compte 3 cartes de moins.",
    "La tua mano iniziale ha 3 carte in meno.",
    "自分の初期手札は3枚少なくなる。",
    "자신의 첫 패는 3장 적어진다.",
    "Sua mão inicial tem 3 cards a menos.",
    "自己的起手手卡减少3张。",
    "تقل يدك الابتدائية بمقدار 3 بطاقات.",
)

BY_KEY = {
    "substitution_jutsu": (
        (
            "Ersatz-Jutsu",
            "Jutsu de Sustitución",
            "Jutsu de Substitution",
            "Jutsu della Sostituzione",
            "変わり身の術",
            "바꿔치기 술법",
            "Jutsu de Substituição",
            "替身术",
            "تقنية الاستبدال",
        ),
        (
            'Einmal pro Spielzug, wenn dein Gegner eine Karte oder einen Effekt aktiviert, die/der ein "Ninja"-Monster, das du kontrollierst, als Ziel wählt: Du kannst jenes Monster auf die Hand zurückgeben und dann 1 "Ninja"-Monster mit einem anderen Namen als Spezialbeschwörung von deiner Hand oder deinem Deck in verdeckter Verteidigungsposition beschwören.',
            'Una vez por turno, cuando una carta o efecto que active tu adversario seleccione un monstruo "Ninja" que controlas: Puedes devolver ese monstruo a la mano y, después, Invocar de Modo Especial 1 monstruo "Ninja" con un nombre diferente desde tu mano o Deck en Posición de Defensa boca abajo.',
            'Une fois par tour, lorsqu\'une carte ou un effet activé par votre adversaire cible un monstre "Ninja" que vous contrôlez : Vous pouvez renvoyer ce monstre dans la main, puis Invoquer Spécialement 1 monstre "Ninja" avec un nom différent depuis votre main ou Deck en Position de Défense face verso.',
            'Una volta per turno, quando una carta o un effetto attivato dal tuo avversario sceglie come bersaglio un mostro "Ninja" che controlli: Puoi far ritornare quel mostro nella mano, poi Evocare Specialmente 1 mostro "Ninja" con un nome diverso dalla tua mano o dal tuo Deck coperto in Posizione di Difesa.',
            "1ターンに1度、相手が発動したカード・効果が自分フィールドの「忍者」モンスターを対象とした時に発動できる。そのモンスターを手札に戻し、その後、戻したモンスターとはカード名が異なる「忍者」モンスター1体を手札・デッキから裏側守備表示で特殊召喚する。",
            '1턴에 1번, 상대가 발동한 카드 / 효과가 자신 필드의 "닌자" 몬스터를 대상으로 했을 때에 발동할 수 있다. 그 몬스터를 패로 되돌리고, 그 후, 되돌린 몬스터와는 카드명이 다른 "닌자" 몬스터 1장을 패 / 덱에서 뒷면 수비 표시로 특수 소환한다.',
            'Uma vez por turno, quando um card ou efeito que seu oponente ativar escolher como alvo um monstro "Ninja" que você controla: Você pode devolver esse monstro para a mão e, depois, Invocar por Invocação-Especial 1 monstro "Ninja" com um nome diferente da sua mão ou Deck em Posição de Defesa com a face para baixo.',
            "1回合1次，对方发动的卡·效果以自己场上的「忍者」怪兽为对象时才能发动。那只怪兽回到手卡，那之后，从手卡·卡组把1只和回到手卡的怪兽卡名不同的「忍者」怪兽里侧守备表示特殊召唤。",
            'مرة واحدة في كل دور، عندما تستهدف بطاقة أو تأثير يفعّله خصمك وحش "نينجا" تتحكم فيه: يمكنك إعادة ذلك الوحش إلى اليد، ثم استدعاء خاص لوحش "نينجا" واحد باسم مختلف من يدك أو مجموعتك في وضع الدفاع المقلوب.',
        ),
    ),
    "feral_instinct": (
        (
            "Wilder Instinkt",
            "Instinto Salvaje",
            "Instinct Sauvage",
            "Istinto Selvaggio",
            "野生の本能",
            "야성의 본능",
            "Instinto Selvagem",
            "野性本能",
            "الغريزة الوحشية",
        ),
        (
            "Falls ein Ungeheuer-, Ungeheuer-Krieger- oder Geflügeltes-Ungeheuer-Monster, das du kontrollierst, ein Monster in Verteidigungsposition angreift, füge deinem Gegner durchschlagenden Kampfschaden zu. Jene Monster erhalten nur während deiner Battle Phase 300 ATK.",
            "Si un monstruo Bestia, Guerrero-Bestia o Bestia Alada que controlas ataca a un monstruo en Posición de Defensa, inflige daño de batalla de penetración a tu adversario. Esos monstruos ganan 300 ATK solo durante tu Battle Phase.",
            "Si un monstre Bête, Bête-Guerrier ou Bête Ailée que vous contrôlez attaque un monstre en Position de Défense, infligez des dommages de combat perçants à votre adversaire. Ces monstres gagnent 300 ATK durant votre Battle Phase uniquement.",
            "Se un mostro Bestia, Guerriero-Bestia o Bestia Alata che controlli attacca un mostro in Posizione di Difesa, infliggi danno da combattimento perforante al tuo avversario. Quei mostri guadagnano 300 ATK solo durante la tua Battle Phase.",
            "自分フィールドの獣族・獣戦士族・鳥獣族モンスターが守備表示モンスターを攻撃した場合、その守備力を攻撃力が超えた分だけ相手に戦闘ダメージを与える。それらのモンスターの攻撃力は自分バトルフェイズの間のみ300アップする。",
            "자신 필드의 야수족 / 야수전사족 / 비행야수족 몬스터가 수비 표시 몬스터를 공격했을 경우, 그 수비력을 공격력이 넘은 만큼만 상대에게 전투 데미지를 준다. 그 몬스터들의 공격력은 자신 배틀 페이즈 동안에만 300 올린다.",
            "Se um monstro Besta, Besta-Guerreira ou Besta Alada que você controla atacar um monstro em Posição de Defesa, cause dano de batalha perfurante ao seu oponente. Esses monstros ganham 300 de ATK somente durante sua Battle Phase.",
            "自己场上的兽族·兽战士族·鸟兽族怪兽向守备表示怪兽攻击的场合，给与对方攻击力超过那个守备力的数值的战斗伤害。那些怪兽的攻击力只在自己战斗阶段内上升300。",
            "إذا هاجم وحش حيوان أو حيوان محارب أو وحش مجنح تتحكم فيه وحشًا في وضع الدفاع، ألحق بخصمك ضرر معركة خارقًا. تكسب تلك الوحوش 300 هجوم خلال مرحلة المعركة الخاصة بك فقط.",
        ),
    ),
    "territory": (
        (
            "Revier",
            "Territorio",
            "Territoire",
            "Territorio",
            "縄張り",
            "영역",
            "Território",
            "领地",
            "الإقليم",
        ),
        (
            "Solange du 2 oder mehr offene Ungeheuer-Monster kontrollierst, verliert jedes Monster, das dein Gegner als Normal- oder Spezialbeschwörung beschwört, 500 ATK/DEF.",
            "Mientras controles 2 o más monstruos Bestia boca arriba, cada monstruo que tu adversario Invoque de Modo Normal o Especial pierde 500 ATK/DEF.",
            "Tant que vous contrôlez 2 monstres Bête face recto ou plus, chaque monstre que votre adversaire Invoque Normalement ou Spécialement perd 500 ATK/DEF.",
            "Finché controlli 2 o più mostri Bestia scoperti, ogni mostro che il tuo avversario Evoca Normalmente o Specialmente perde 500 ATK/DEF.",
            "自分フィールドに表側表示の獣族モンスターが2体以上存在する限り、相手が通常召喚・特殊召喚したモンスターの攻撃力・守備力は500ダウンする。",
            "자신 필드에 앞면 표시의 야수족 몬스터가 2장 이상 존재하는 한, 상대가 일반 소환 / 특수 소환한 몬스터의 공격력 / 수비력은 500 내려간다.",
            "Enquanto você controlar 2 ou mais monstros Besta com a face para cima, cada monstro que seu oponente Invocar por Invocação-Normal ou -Especial perde 500 de ATK/DEF.",
            "只要自己场上有2只以上表侧表示的兽族怪兽存在，对方通常召唤·特殊召唤的怪兽的攻击力·守备力下降500。",
            "طالما أنك تتحكم في وحشَي حيوان مكشوفين أو أكثر، يخسر كل وحش يستدعيه خصمك استدعاءً عاديًا أو خاصًا 500 هجوم/دفاع.",
        ),
    ),
    "court_audience": (
        (
            "Audienz bei Hofe",
            "Audiencia Real",
            "Audience à la Cour",
            "Udienza a Corte",
            "宮廷の謁見",
            "궁정 알현",
            "Audiência na Corte",
            "宫廷觐见",
            "المثول أمام البلاط",
        ),
        (
            'Während deiner Main Phase kannst du zusätzlich zu deiner Normalbeschwörung oder deinem Setzen 1 "Ritterin der Königin", "Ritter des Königs" oder "Ritter des Buben" als Normalbeschwörung beschwören. (Du kannst diesen Effekt nur einmal pro Spielzug erhalten.) "Ritter des Buben" kann auf diese Weise ohne Tribut als Normalbeschwörung beschworen werden.',
            'Durante tu Main Phase, puedes Invocar de Modo Normal 1 "Escolta de la Reina", "Escolta del Rey" o "Escolta de la Sota", además de tu Invocación Normal o Colocación. (Solo puedes obtener este efecto una vez por turno.) "Escolta de la Sota" puede ser Invocada de Modo Normal de esta forma sin Sacrificar.',
            'Durant votre Main Phase, vous pouvez Invoquer Normalement 1 "Chevalier de la Reine", "Chevalier du Roi" ou "Chevalier du Valet", en plus de votre Invocation Normale ou Pose. (Vous ne pouvez gagner cet effet qu\'une fois par tour.) "Chevalier du Valet" peut être Invoqué Normalement de cette façon sans Sacrifice.',
            'Durante la tua Main Phase, puoi Evocare Normalmente 1 "Cavaliere della Regina", "Cavaliere del Re" o "Cavaliere del Jack", in aggiunta alla tua Evocazione Normale o Posizionamento. (Puoi ottenere questo effetto solo una volta per turno.) "Cavaliere del Jack" può essere Evocato Normalmente in questo modo senza offrire Tributi.',
            "自分メインフェイズに、自分は通常召喚・セットに加えて1度だけ、「クィーンズ・ナイト」「キングス・ナイト」「ジャックス・ナイト」のいずれか1体を召喚できる（この効果は1ターンに1度しか得られない）。この方法で「ジャックス・ナイト」はリリースなしで召喚できる。",
            '자신 메인 페이즈에, 자신은 통상의 일반 소환 / 세트에 더해서 1번만, "퀸즈 나이트", "킹스 나이트", "잭스 나이트" 중 1장을 일반 소환할 수 있다(이 효과는 1턴에 1번만 얻을 수 있다). 이 방법으로 "잭스 나이트"는 릴리스 없이 일반 소환할 수 있다.',
            'Durante sua Main Phase, você pode Invocar por Invocação-Normal 1 "O Cavaleiro da Rainha", "O Cavaleiro do Rei" ou "O Cavaleiro do Valete", além da sua Invocação-Normal ou Baixa. (Você só pode ganhar este efeito uma vez por turno.) "O Cavaleiro do Valete" pode ser Invocado por Invocação-Normal desta forma sem Tributo.',
            "自己主要阶段，自己在通常的召唤·盖放外加上只有1次，可以把1只「王后骑士」「国王骑士」「卫兵骑士」召唤（这个效果1回合只能得到1次）。用这个方法「卫兵骑士」可以不用解放作召唤。",
            'خلال المرحلة الرئيسية الخاصة بك، يمكنك القيام باستدعاء عادي لبطاقة واحدة من "ملكة الفرسان" أو "ملك الفرسان" أو "قائد الفرسان" بالإضافة إلى استدعائك العادي أو وضعك. (يمكنك الحصول على هذا التأثير مرة واحدة فقط في كل دور.) يمكن استدعاء "قائد الفرسان" استدعاءً عاديًا بهذه الطريقة دون تقديم قرابين.',
        ),
    ),
    "crump_card": (
        (
            "Crumps Trumpf",
            "El As de Crump",
            "L'Atout de Crump",
            "L'Asso di Crump",
            "クランプの切り札",
            "크럼프의 비장의 카드",
            "O Trunfo de Crump",
            "克伦普的王牌",
            "ورقة كرامب الرابحة",
        ),
        (
            "Jedes Mal, wenn ein Monster auf dem Spielfeld auf die Hand seines Besitzers zurückgegeben wird, erhalten Monster, die du kontrollierst, 500 ATK/DEF.",
            "Cada vez que un monstruo en el Campo sea devuelto a la mano de su propietario, los monstruos que controlas ganan 500 ATK/DEF.",
            "Chaque fois qu'un monstre sur le Terrain est renvoyé dans la main de son propriétaire, les monstres que vous contrôlez gagnent 500 ATK/DEF.",
            "Ogni volta che un mostro sul Terreno ritorna nella mano del suo proprietario, i mostri che controlli guadagnano 500 ATK/DEF.",
            "フィールドのモンスターが持ち主の手札に戻る度に、自分フィールドのモンスターの攻撃力・守備力は500アップする。",
            "필드의 몬스터가 주인의 패로 되돌아갈 때마다, 자신 필드의 몬스터의 공격력 / 수비력은 500 올린다.",
            "Cada vez que um monstro no campo for devolvido para a mão do dono, os monstros que você controla ganham 500 de ATK/DEF.",
            "每次场上的怪兽回到持有者手卡，自己场上的怪兽的攻击力·守备力上升500。",
            "في كل مرة يُعاد فيها وحش في الميدان إلى يد مالكه، تكسب الوحوش التي تتحكم فيها 500 هجوم/دفاع.",
        ),
    ),
    "tainted_goddess_blessing": (
        (
            "Segen der befleckten Göttin",
            "Bendición de la Diosa Corrompida",
            "Bénédiction de la Déesse Corrompue",
            "Benedizione della Dea Corrotta",
            "穢れし女神の祝福",
            "더럽혀진 여신의 축복",
            "Bênção da Deusa Maculada",
            "污秽女神的祝福",
            "بركة الإلهة المدنسة",
        ),
        (
            "Einmal pro Spielzug, während deiner Main Phase: Du kannst 1 Fusionsmonster in deinem Extra Deck offenbaren und dann 2 Monster, die du kontrollierst, wählen; bis zum Ende dieses Spielzugs werden sie als die Fusionsmaterialien behandelt, die auf dem offenbarten Monster aufgeführt sind.",
            "Una vez por turno, durante tu Main Phase: Puedes revelar 1 Monstruo de Fusión en tu Deck Extra y, después, seleccionar 2 monstruos que controles; hasta el final de este turno, se consideran los Materiales de Fusión indicados en el monstruo revelado.",
            "Une fois par tour, durant votre Main Phase : Vous pouvez révéler 1 Monstre Fusion dans votre Extra Deck, puis cibler 2 monstres que vous contrôlez ; jusqu'à la fin de ce tour, ils sont considérés comme les Matériels de Fusion indiqués sur le monstre révélé.",
            "Una volta per turno, durante la tua Main Phase: Puoi rivelare 1 Mostro Fusione nel tuo Extra Deck, poi scegliere come bersaglio 2 mostri che controlli; fino alla fine di questo turno, sono considerati come i Materiali da Fusione elencati sul mostro rivelato.",
            "1ターンに1度、自分メインフェイズに、エクストラデッキの融合モンスター1体を相手に見せ、自分フィールドのモンスター2体を対象として発動できる。このターン終了時まで、そのモンスターは見せたモンスターに記された融合素材モンスターとして扱う。",
            "1턴에 1번, 자신 메인 페이즈에, 엑스트라 덱의 융합 몬스터 1장을 상대에게 보여주고, 자신 필드의 몬스터 2장을 대상으로 하고 발동할 수 있다. 이 턴 종료시까지, 그 몬스터는 보여준 몬스터에 쓰여진 융합 소재 몬스터로서 취급한다.",
            "Uma vez por turno, durante sua Main Phase: Você pode revelar 1 Monstro de Fusão no seu Deck Adicional e, depois, escolher como alvo 2 monstros que você controla; até o final deste turno, eles são tratados como as Matérias de Fusão listadas no monstro revelado.",
            "1回合1次，自己主要阶段，给对方观看额外卡组1只融合怪兽，以自己场上2只怪兽为对象才能发动。直到这个回合结束时，那些怪兽当作给人观看的怪兽记述的融合素材怪兽使用。",
            "مرة واحدة في كل دور، خلال المرحلة الرئيسية الخاصة بك: يمكنك كشف وحش اندماج واحد في مجموعتك الإضافية، ثم استهداف وحشين تتحكم فيهما؛ حتى نهاية هذا الدور، يُعاملان كمواد الاندماج المذكورة على الوحش المكشوف.",
        ),
    ),
    "resupply": (
        (
            "Nachschub",
            "Reabastecimiento",
            "Réapprovisionnement",
            "Rifornimento",
            "補給",
            "재보급",
            "Reabastecimento",
            "补给",
            "إعادة الإمداد",
        ),
        (
            "Die verstärkte Einzelkarten-Kategorie deines Shops bleibt erhalten, wenn du den Shop aktualisierst, anstatt zum allgemeinen Angebot zu werden.",
            "La categoría de cartas sueltas potenciada de tu tienda se mantiene cuando renuevas la tienda, en lugar de convertirse en artículos generales.",
            "La catégorie de cartes à l'unité renforcée de votre boutique reste lorsque vous relancez la boutique, au lieu de devenir du stock général.",
            "La categoria di carte singole potenziata del tuo negozio rimane quando cambi il negozio, invece di diventare merce generica.",
            "ショップをリロールしても、ショップの強化されたシングルカードのカテゴリーは通常の品にならずにそのまま残る。",
            "상점을 리롤해도, 상점의 강화된 싱글 카드 카테고리는 일반 상품이 되지 않고 그대로 유지된다.",
            "A categoria de cards avulsos reforçada da sua loja permanece quando você atualiza a loja, em vez de virar estoque geral.",
            "刷新商店时，自己商店中被强化的单卡类别会保留，不会变成常规商品。",
            "تبقى فئة البطاقات الفردية المعززة في متجرك عند إعادة تحديث المتجر، بدلًا من أن تصبح جزءًا من المخزون العام.",
        ),
    ),
    "structured_approach": (
        (
            "Strukturierter Ansatz",
            "Enfoque Estructurado",
            "Approche Structurée",
            "Approccio Strutturato",
            "体系的アプローチ",
            "체계적 접근",
            "Abordagem Estruturada",
            "结构化方针",
            "النهج المنظم",
        ),
        (
            "Jeder Shop bietet mit einer Chance von mindestens 20 % ein Starterdeck oder Structure Deck an.",
            "Cada tienda tiene al menos un 20% de probabilidad de ofrecer un Deck de Inicio o un Structure Deck.",
            "Chaque boutique a au moins 20 % de chances de proposer un Deck de Départ ou un Structure Deck.",
            "Ogni negozio ha almeno il 20% di probabilità di offrire un Deck Iniziale o uno Structure Deck.",
            "各ショップは最低20%の確率でスターターデッキまたはストラクチャーデッキを販売する。",
            "각 상점은 최소 20% 확률로 스타터 덱 또는 스트럭처 덱을 진열한다.",
            "Cada loja tem pelo menos 20% de chance de oferecer um Deck Inicial ou um Deck Estrutural.",
            "每个商店至少有20%的概率出售初始卡组或结构卡组。",
            "لكل متجر فرصة لا تقل عن 20% لعرض مجموعة مبتدئين أو مجموعة هيكلية.",
        ),
    ),
    "silent_rite": (
        (
            "Stiller Ritus",
            "Rito Silencioso",
            "Rite Silencieux",
            "Rito Silenzioso",
            "沈黙の儀",
            "침묵의 의식",
            "Rito Silencioso",
            "无声之仪",
            "الطقس الصامت",
        ),
        (
            "Einmal pro Spielzug kannst du 1 Ritualmonster ohne Ritualzauberkarte als Ritualbeschwörung von deiner Hand beschwören, indem du Monster von deiner Hand oder deinem Spielfeld als Tribut anbietest, deren Stufen zusammen gleich oder höher als seine Stufe sind.",
            "Una vez por turno, puedes Invocar por Ritual 1 Monstruo de Ritual desde tu mano sin una Carta Mágica de Ritual, Sacrificando monstruos de tu mano o Campo cuyos Niveles sumen igual o más que su Nivel.",
            "Une fois par tour, vous pouvez Invoquer par Rituel 1 Monstre Rituel depuis votre main sans Carte Magie Rituelle, en Sacrifiant des monstres depuis votre main ou Terrain dont la somme des Niveaux est égale ou supérieure à son Niveau.",
            "Una volta per turno, puoi Evocare tramite Rituale 1 Mostro Rituale dalla tua mano senza una Carta Magia Rituale, offrendo come Tributo mostri dalla tua mano o dal Terreno i cui Livelli totali siano uguali o superiori al suo Livello.",
            "1ターンに1度、自分は儀式魔法カードを使わずに、レベルの合計が儀式召喚するモンスターのレベル以上になるように手札・自分フィールドのモンスターをリリースし、手札から儀式モンスター1体を儀式召喚できる。",
            "1턴에 1번, 자신은 의식 마법 카드를 사용하지 않고, 레벨의 합계가 의식 소환할 몬스터의 레벨 이상이 되도록 패 / 자신 필드의 몬스터를 릴리스하고, 패에서 의식 몬스터 1장을 의식 소환할 수 있다.",
            "Uma vez por turno, você pode Invocar por Invocação-Ritual 1 Monstro de Ritual da sua mão sem um Card de Magia de Ritual, oferecendo como Tributo monstros da sua mão ou campo cuja soma dos Níveis seja igual ou maior que o Nível dele.",
            "1回合1次，自己可以不使用仪式魔法卡，从自己的手卡·场上把等级合计直到仪式召唤的怪兽的等级以上的怪兽解放，从手卡把1只仪式怪兽仪式召唤。",
            "مرة واحدة في كل دور، يمكنك القيام باستدعاء طقوس لوحش طقوس واحد من يدك دون بطاقة سحر طقوس، بتقديم وحوش من يدك أو ميدانك كقرابين يساوي مجموع مستوياتها مستواه أو يتجاوزه.",
        ),
    ),
    "ritual_archive": (
        (
            "Ritualarchiv",
            "Archivo Ritual",
            "Archives Rituelles",
            "Archivio Rituale",
            "儀式の書庫",
            "의식의 서고",
            "Arquivo Ritual",
            "仪式书库",
            "أرشيف الطقوس",
        ),
        (
            "Ritualzauberkarten, die du aktivierst, können ihr Ritualmonster nicht nur von deiner Hand, sondern auch von deinem Deck als Ritualbeschwörung beschwören.",
            "Las Cartas Mágicas de Ritual que actives pueden Invocar por Ritual a su Monstruo de Ritual desde tu Deck, además de desde tu mano.",
            "Les Cartes Magie Rituelle que vous activez peuvent Invoquer par Rituel leur Monstre Rituel depuis votre Deck, en plus de votre main.",
            "Le Carte Magia Rituale che attivi possono Evocare tramite Rituale il loro Mostro Rituale dal tuo Deck, oltre che dalla tua mano.",
            "自分が発動した儀式魔法カードは、手札だけでなくデッキからもその儀式モンスターを儀式召喚できる。",
            "자신이 발동한 의식 마법 카드는, 패뿐만 아니라 덱에서도 그 의식 몬스터를 의식 소환할 수 있다.",
            "Os Cards de Magia de Ritual que você ativar podem Invocar por Invocação-Ritual o Monstro de Ritual deles do seu Deck, além da sua mão.",
            "自己发动的仪式魔法卡不只从手卡，也能从卡组把那只仪式怪兽仪式召唤。",
            "يمكن لبطاقات سحر الطقوس التي تفعّلها القيام باستدعاء طقوس لوحش الطقوس الخاص بها من مجموعتك، إلى جانب يدك.",
        ),
    ),
    "divine_knowledge": (
        (
            "Das göttliche Wissen der Sendboten",
            "El Conocimiento Divino de los Agentes",
            "Le Savoir Divin des Agents",
            "La Conoscenza Divina degli Agenti",
            "代行者の神聖なる叡智",
            "대행자의 신성한 지식",
            "O Conhecimento Divino dos Representantes",
            "代行者的神圣知识",
            "المعرفة الإلهية من النواب",
        ),
        (
            'Einmal pro Spielzug, wenn du ein "Sendbote"-Monster als Normal- oder Spezialbeschwörung beschwörst: Du kannst 1 "Die Zuflucht im Himmel" oder 1 "Sendbote"-Monster mit einem anderen Namen von deinem Deck auf deine Hand nehmen.',
            'Una vez por turno, cuando Invoques de Modo Normal o Especial un monstruo "Agente": Puedes añadir a tu mano 1 "El Santuario en el Cielo", o 1 monstruo "Agente" con un nombre diferente, desde tu Deck.',
            'Une fois par tour, lorsque vous Invoquez Normalement ou Spécialement un monstre "Agent" : Vous pouvez ajouter 1 "Le Sanctuaire Céleste", ou 1 monstre "Agent" avec un nom différent, depuis votre Deck à votre main.',
            'Una volta per turno, quando Evochi Normalmente o Specialmente un mostro "Agente": Puoi aggiungere alla tua mano 1 "Il Santuario nel Cielo", o 1 mostro "Agente" con un nome diverso, dal tuo Deck.',
            "1ターンに1度、自分が「代行者」モンスターを通常召喚・特殊召喚した時に発動できる。デッキから「天空の聖域」1枚、またはそのモンスターとはカード名が異なる「代行者」モンスター1体を手札に加える。",
            '1턴에 1번, 자신이 "대행자" 몬스터를 일반 소환 / 특수 소환했을 때에 발동할 수 있다. 덱에서 "천공의 성역" 1장, 또는 그 몬스터와는 카드명이 다른 "대행자" 몬스터 1장을 패에 넣는다.',
            'Uma vez por turno, quando você Invocar por Invocação-Normal ou -Especial um monstro "Representante": Você pode adicionar 1 "O Santuário no Céu", ou 1 monstro "Representante" com um nome diferente, do seu Deck à sua mão.',
            "1回合1次，自己把「代行者」怪兽通常召唤·特殊召唤时才能发动。从卡组把1张「天空的圣域」或者和那只怪兽卡名不同的1只「代行者」怪兽加入手卡。",
            'مرة واحدة في كل دور، عندما تقوم باستدعاء عادي أو خاص لوحش "نائب": يمكنك إضافة 1 "الملاذ السماوي"، أو وحش "نائب" واحد باسم مختلف، من مجموعتك إلى يدك.',
        ),
    ),
    "blessing_of_mars": (
        (
            "Segen des Mars",
            "Bendición de Marte",
            "Bénédiction de Mars",
            "Benedizione di Marte",
            "マーズの加護",
            "마르스의 가호",
            "Bênção de Marte",
            "玛尔斯的加护",
            "بركة المريخ",
        ),
        (
            'Solange "Die Zuflucht im Himmel" offen auf dem Spielfeld liegt, werden "Sendbote"-Monster, die du kontrollierst, nicht von Zauber- und Fallenkarten außer "Die Zuflucht im Himmel" betroffen.',
            'Mientras "El Santuario en el Cielo" esté boca arriba en el Campo, los monstruos "Agente" que controlas no son afectados por Cartas Mágicas ni de Trampa, excepto "El Santuario en el Cielo".',
            'Tant que "Le Sanctuaire Céleste" est face recto sur le Terrain, les monstres "Agent" que vous contrôlez ne sont pas affectés par les Cartes Magie et Piège autres que "Le Sanctuaire Céleste".',
            'Mentre "Il Santuario nel Cielo" è scoperta sul Terreno, i mostri "Agente" che controlli non sono influenzati dalle Carte Magia e Trappola diverse da "Il Santuario nel Cielo".',
            "「天空の聖域」がフィールドに表側表示で存在する限り、自分フィールドの「代行者」モンスターは「天空の聖域」以外の魔法・罠カードの効果を受けない。",
            '"천공의 성역"이 필드에 앞면 표시로 존재하는 한, 자신 필드의 "대행자" 몬스터는 "천공의 성역" 이외의 마법 / 함정 카드의 효과를 받지 않는다.',
            'Enquanto "O Santuário no Céu" estiver com a face para cima no campo, os monstros "Representante" que você controla não são afetados por Cards de Magia e Armadilha, exceto "O Santuário no Céu".',
            "只要「天空的圣域」在场上表侧表示存在，自己场上的「代行者」怪兽不受「天空的圣域」以外的魔法·陷阱卡的效果影响。",
            'طالما أن "الملاذ السماوي" مكشوف في الميدان، لا تتأثر وحوش "نائب" التي تتحكم فيها ببطاقات السحر والفخ بخلاف "الملاذ السماوي".',
        ),
    ),
    "cursed_sands_of_time": (
        (
            "Sand der Zeit",
            "Arenas del Tiempo",
            "Sables du Temps",
            "Sabbie del Tempo",
            "時の砂",
            "시간의 모래",
            "Areias do Tempo",
            "时之沙",
            "رمال الزمن",
        ),
        (
            "Zu Beginn der End Phase deines Gegners legt er die obersten 2 Karten seines Decks auf den Friedhof. Zu Beginn deiner End Phase lege die obersten 2 Karten deines Decks auf den Friedhof.",
            "Al comienzo de la End Phase de tu adversario, este manda al Cementerio las 2 cartas superiores de su Deck. Al comienzo de tu End Phase, manda al Cementerio las 2 cartas superiores de tu Deck.",
            "Au début de la End Phase de votre adversaire, il envoie les 2 cartes du dessus de son Deck au Cimetière. Au début de votre End Phase, envoyez les 2 cartes du dessus de votre Deck au Cimetière.",
            "All'inizio della End Phase del tuo avversario, egli manda al Cimitero le prime 2 carte del suo Deck. All'inizio della tua End Phase, manda al Cimitero le prime 2 carte del tuo Deck.",
            "相手エンドフェイズ開始時に、相手は自身のデッキの上からカードを2枚墓地へ送る。自分エンドフェイズ開始時に、自分のデッキの上からカードを2枚墓地へ送る。",
            "상대 엔드 페이즈 개시시에, 상대는 자신의 덱 위에서 카드를 2장 묘지로 보낸다. 자신 엔드 페이즈 개시시에, 자신의 덱 위에서 카드를 2장 묘지로 보낸다.",
            "No início da End Phase do seu oponente, ele envia os 2 cards do topo do Deck dele para o Cemitério. No início da sua End Phase, envie os 2 cards do topo do seu Deck para o Cemitério.",
            "对方结束阶段开始时，对方从自身卡组上面把2张卡送去墓地。自己结束阶段开始时，从自己卡组上面把2张卡送去墓地。",
            "في بداية مرحلة النهاية الخاصة بخصمك، يرسل أعلى بطاقتين من مجموعته إلى المقبرة. في بداية مرحلة النهاية الخاصة بك، أرسل أعلى بطاقتين من مجموعتك إلى المقبرة.",
        ),
    ),
    "cursed_barbarians_rage": (
        (
            "Barbarenwut",
            "Furia Bárbara",
            "Rage du Barbare",
            "Furia del Barbaro",
            "蛮族の憤怒",
            "야만인의 분노",
            "Fúria do Bárbaro",
            "蛮族之怒",
            "غضب البربري",
        ),
        (
            "Monster in Angriffsposition, die dein Gegner kontrolliert, müssen angreifen, falls möglich. Monster in Angriffsposition, die du kontrollierst, müssen ebenfalls angreifen, falls möglich.",
            "Los monstruos en Posición de Ataque que controla tu adversario deben atacar, si pueden. Los monstruos en Posición de Ataque que controlas también deben atacar, si pueden.",
            "Les monstres en Position d'Attaque contrôlés par votre adversaire doivent attaquer, si possible. Les monstres en Position d'Attaque que vous contrôlez doivent aussi attaquer, si possible.",
            "I mostri in Posizione di Attacco controllati dal tuo avversario devono attaccare, se possibile. Anche i mostri in Posizione di Attacco che controlli devono attaccare, se possibile.",
            "相手フィールドの攻撃表示モンスターは可能なら攻撃しなければならない。自分フィールドの攻撃表示モンスターも可能なら攻撃しなければならない。",
            "상대 필드의 공격 표시 몬스터는 가능하면 공격해야 한다. 자신 필드의 공격 표시 몬스터도 가능하면 공격해야 한다.",
            "Os monstros em Posição de Ataque que seu oponente controla devem atacar, se possível. Os monstros em Posição de Ataque que você controla também devem atacar, se possível.",
            "对方场上的攻击表示怪兽可能的话必须作出攻击。自己场上的攻击表示怪兽也是可能的话必须作出攻击。",
            "يجب على الوحوش في وضع الهجوم التي يتحكم فيها خصمك الهجوم إن أمكن. ويجب على الوحوش في وضع الهجوم التي تتحكم فيها الهجوم أيضًا إن أمكن.",
        ),
    ),
    "cursed_heartstrings": (
        (
            "Herzensbande",
            "Fibras del Corazón",
            "Cordes Sensibles",
            "Corde del Cuore",
            "心の琴線",
            "심금",
            "Cordas do Coração",
            "心弦",
            "أوتار القلب",
        ),
        (
            "Jedes Mal, wenn du LP erhältst, erhalten Monster, die du kontrollierst, ATK/DEF in Höhe der Hälfte der erhaltenen LP. Jedes Mal, wenn du LP verlierst, verlieren Monster, die du kontrollierst, ATK/DEF in Höhe der Hälfte der verlorenen LP. Zu Beginn deiner End Phase erhältst du 500 Schaden.",
            "Cada vez que ganes LP, los monstruos que controlas ganan ATK/DEF igual a la mitad de los LP que ganaste. Cada vez que pierdas LP, los monstruos que controlas pierden ATK/DEF igual a la mitad de los LP que perdiste. Al comienzo de tu End Phase, recibes 500 de daño.",
            "Chaque fois que vous gagnez des LP, les monstres que vous contrôlez gagnent un montant d'ATK/DEF égal à la moitié des LP gagnés. Chaque fois que vous perdez des LP, les monstres que vous contrôlez perdent un montant d'ATK/DEF égal à la moitié des LP perdus. Au début de votre End Phase, vous subissez 500 dommages.",
            "Ogni volta che guadagni LP, i mostri che controlli guadagnano ATK/DEF pari alla metà degli LP guadagnati. Ogni volta che perdi LP, i mostri che controlli perdono ATK/DEF pari alla metà degli LP persi. All'inizio della tua End Phase, subisci 500 danni.",
            "自分がLPを回復する度に、自分フィールドのモンスターの攻撃力・守備力は回復した数値の半分アップする。自分のLPが減る度に、自分フィールドのモンスターの攻撃力・守備力は減った数値の半分ダウンする。自分エンドフェイズ開始時に、自分は500ダメージを受ける。",
            "자신이 LP를 회복할 때마다, 자신 필드의 몬스터의 공격력 / 수비력은 회복한 수치의 절반만큼 올린다. 자신의 LP가 줄어들 때마다, 자신 필드의 몬스터의 공격력 / 수비력은 줄어든 수치의 절반만큼 내린다. 자신 엔드 페이즈 개시시에, 자신은 500 데미지를 받는다.",
            "Cada vez que você ganhar LP, os monstros que você controla ganham ATK/DEF igual à metade dos LP que você ganhou. Cada vez que você perder LP, os monstros que você controla perdem ATK/DEF igual à metade dos LP que você perdeu. No início da sua End Phase, sofra 500 de dano.",
            "每次自己回复基本分，自己场上的怪兽的攻击力·守备力上升回复数值的一半。每次自己基本分减少，自己场上的怪兽的攻击力·守备力下降减少数值的一半。自己结束阶段开始时，自己受到500伤害。",
            "في كل مرة تكسب فيها نقاط حياة، تكسب الوحوش التي تتحكم فيها هجومًا/دفاعًا يساوي نصف نقاط الحياة التي كسبتها. في كل مرة تخسر فيها نقاط حياة، تخسر الوحوش التي تتحكم فيها هجومًا/دفاعًا يساوي نصف نقاط الحياة التي خسرتها. في بداية مرحلة النهاية الخاصة بك، تلقَّ 500 ضرر.",
        ),
    ),
    "cursed_set_it_up": (
        (
            "Alles vorbereitet",
            "Todo Preparado",
            "Tout est Prêt",
            "Tutto Pronto",
            "仕込み完了",
            "밑준비 완료",
            "Tudo Armado",
            "早有准备",
            "كل شيء مُعدّ",
        ),
        tuple(
            h + ("" if lang in ("ja", "zh") else " ") + t
            for lang, h, t in zip(LANGS, SET_UP_HEAD_T, SET_UP_TAIL_T)
        ),
    ),
    "cursed_speed_duelist": (
        (
            "Speed-Duellant",
            "Duelista Veloz",
            "Duelliste Rapide",
            "Duellante Veloce",
            "スピード・デュエリスト",
            "스피드 듀얼리스트",
            "Duelista Veloz",
            "速度决斗者",
            "المبارز السريع",
        ),
        (
            "Falls du ein Duell bis spätestens Spielzug 8 gewinnst, verdopple die Siegesmünzen jenes Duells. Falls du ein Duell nach Spielzug 12 gewinnst, halbiere die Siegesmünzen jenes Duells.",
            "Si ganas un Duelo en el turno 8 o antes, duplica las monedas por victoria de ese Duelo. Si ganas un Duelo después del turno 12, reduce a la mitad las monedas por victoria de ese Duelo.",
            "Si vous gagnez un Duel au plus tard au tour 8, doublez les pièces de victoire de ce Duel. Si vous gagnez un Duel après le tour 12, divisez par deux les pièces de victoire de ce Duel.",
            "Se vinci un Duello entro il turno 8, raddoppia le monete per la vittoria di quel Duello. Se vinci un Duello dopo il turno 12, dimezza le monete per la vittoria di quel Duello.",
            "8ターン目までにデュエルに勝利した場合、そのデュエルの勝利時のコインは2倍になる。12ターン目より後にデュエルに勝利した場合、そのデュエルの勝利時のコインは半分になる。",
            "8턴째까지 듀얼에 승리했을 경우, 그 듀얼의 승리 코인을 2배로 한다. 12턴째가 지난 후에 듀얼에 승리했을 경우, 그 듀얼의 승리 코인을 절반으로 한다.",
            "Se você vencer um Duelo até o turno 8, dobre as moedas de vitória desse Duelo. Se você vencer um Duelo depois do turno 12, divida pela metade as moedas de vitória desse Duelo.",
            "在第8回合以内赢得决斗的场合，那场决斗的胜利金币变成2倍。在第12回合之后赢得决斗的场合，那场决斗的胜利金币减半。",
            "إذا فزت بمبارزة بحلول الدور 8، تتضاعف عملات النصر لتلك المبارزة. إذا فزت بمبارزة بعد الدور 12، تنخفض عملات النصر لتلك المبارزة إلى النصف.",
        ),
    ),
    "apex_predator": (
        (
            "Spitzenprädator",
            "Superdepredador",
            "Superprédateur",
            "Superpredatore",
            "頂点捕食者",
            "최상위 포식자",
            "Superpredador",
            "顶级掠食者",
            "المفترس الأعلى",
        ),
        (
            "Ungeheuer- und Ungeheuer-Krieger-Monster, die du kontrollierst, erhalten 500 ATK. Solange du ein offenes Ungeheuer-Monster kontrollierst, verliert jedes Monster, das dein Gegner als Normal- oder Spezialbeschwörung beschwört, 800 ATK/DEF. Einmal pro Spielzug, falls ein Ungeheuer-Monster, das du kontrollierst, eines jener Monster durch Kampf zerstört: Erhalte LP in Höhe seiner Original-ATK.",
            "Los monstruos Bestia y Guerrero-Bestia que controlas ganan 500 ATK. Mientras controles un monstruo Bestia boca arriba, cada monstruo que tu adversario Invoque de Modo Normal o Especial pierde 800 ATK/DEF. Una vez por turno, si un monstruo Bestia que controlas destruye en batalla uno de esos monstruos: Ganas LP igual a su ATK original.",
            "Les monstres Bête et Bête-Guerrier que vous contrôlez gagnent 500 ATK. Tant que vous contrôlez un monstre Bête face recto, chaque monstre que votre adversaire Invoque Normalement ou Spécialement perd 800 ATK/DEF. Une fois par tour, si un monstre Bête que vous contrôlez détruit l'un de ces monstres au combat : Gagnez des LP égaux à son ATK d'origine.",
            "I mostri Bestia e Guerriero-Bestia che controlli guadagnano 500 ATK. Finché controlli un mostro Bestia scoperto, ogni mostro che il tuo avversario Evoca Normalmente o Specialmente perde 800 ATK/DEF. Una volta per turno, se un mostro Bestia che controlli distrugge in battaglia uno di quei mostri: Guadagni LP pari al suo ATK originale.",
            "自分フィールドの獣族・獣戦士族モンスターの攻撃力は500アップする。自分フィールドに表側表示の獣族モンスターが存在する限り、相手が通常召喚・特殊召喚したモンスターの攻撃力・守備力は800ダウンする。1ターンに1度、自分フィールドの獣族モンスターがそのモンスターを戦闘で破壊した場合、そのモンスターの元々の攻撃力分だけ自分のLPを回復する。",
            "자신 필드의 야수족 / 야수전사족 몬스터의 공격력은 500 올린다. 자신 필드에 앞면 표시의 야수족 몬스터가 존재하는 한, 상대가 일반 소환 / 특수 소환한 몬스터의 공격력 / 수비력은 800 내려간다. 1턴에 1번, 자신 필드의 야수족 몬스터가 그 몬스터를 전투로 파괴했을 경우, 그 몬스터의 원래 공격력만큼 자신은 LP를 회복한다.",
            "Os monstros Besta e Besta-Guerreira que você controla ganham 500 de ATK. Enquanto você controlar um monstro Besta com a face para cima, cada monstro que seu oponente Invocar por Invocação-Normal ou -Especial perde 800 de ATK/DEF. Uma vez por turno, se um monstro Besta que você controla destruir um desses monstros em batalha: Ganhe LP igual ao ATK original dele.",
            "自己场上的兽族·兽战士族怪兽的攻击力上升500。只要自己场上有表侧表示的兽族怪兽存在，对方通常召唤·特殊召唤的怪兽的攻击力·守备力下降800。1回合1次，自己场上的兽族怪兽战斗破坏那些怪兽之一的场合，自己回复那只怪兽的原本攻击力数值的基本分。",
            "تكسب وحوش الحيوان والحيوان المحارب التي تتحكم فيها 500 هجوم. طالما أنك تتحكم في وحش حيوان مكشوف، يخسر كل وحش يستدعيه خصمك استدعاءً عاديًا أو خاصًا 800 هجوم/دفاع. مرة واحدة في كل دور، إذا دمر وحش حيوان تتحكم فيه أحد تلك الوحوش بالمعركة: اكسب نقاط حياة تساوي هجومه الأصلي.",
        ),
    ),
    "oblivion_fusion_destruction": (
        (
            "Fusionsvernichtung des Vergessens",
            "Destrucción por Fusión del Olvido",
            "Destruction Fusion de l'Oubli",
            "Distruzione Fusione dell'Oblio",
            "忘却の融合破壊",
            "망각의 융합 파괴",
            "Destruição de Fusão do Esquecimento",
            "遗忘融合毁灭",
            "دمار اندماج النسيان",
        ),
        (
            "Einmal pro Duell kannst du 1 Fusionsmonster als Fusionsbeschwörung von deinem Extra Deck beschwören, indem du seine Fusionsmaterialien von deinem Deck verbannst. Einmal pro Duell kannst du 1 Fusionsmonster als Fusionsbeschwörung von deinem Extra Deck beschwören, indem du seine Fusionsmaterialien von deinem Friedhof verbannst. Jedes Mal, wenn ein Fusionsmonster, das du kontrollierst, das Spielfeld verlässt: Beschwöre die für seine Fusionsbeschwörung verwendeten Fusionsmaterialien als Spezialbeschwörung von deinem Friedhof oder aus der Verbannung, falls möglich. Jeder Shop und jede Aktualisierung bietet 1 zusätzliche zufällige Karte aus diesem Vorrat an: Fusions-Unterstützungskarten und Fusionsmonster, für die du mindestens ein Fusionsmaterial besitzt.",
            "Una vez por Duelo, puedes Invocar por Fusión 1 Monstruo de Fusión desde tu Deck Extra desterrando sus Materiales de Fusión desde tu Deck. Una vez por Duelo, puedes Invocar por Fusión 1 Monstruo de Fusión desde tu Deck Extra desterrando sus Materiales de Fusión desde tu Cementerio. Cada vez que un Monstruo de Fusión que controlas deje el Campo: Invoca de Modo Especial desde tu Cementerio o tus cartas desterradas los Materiales de Fusión usados para su Invocación por Fusión, si es posible. Cada tienda y renovación ofrece una carta aleatoria adicional de este grupo: cartas de apoyo de Fusión y Monstruos de Fusión de los que tengas al menos un Material de Fusión.",
            "Une fois par Duel, vous pouvez Invoquer par Fusion 1 Monstre Fusion depuis votre Extra Deck en bannissant ses Matériels de Fusion depuis votre Deck. Une fois par Duel, vous pouvez Invoquer par Fusion 1 Monstre Fusion depuis votre Extra Deck en bannissant ses Matériels de Fusion depuis votre Cimetière. Chaque fois qu'un Monstre Fusion que vous contrôlez quitte le Terrain : Invoquez Spécialement les Matériels de Fusion utilisés pour son Invocation Fusion depuis votre Cimetière ou parmi vos cartes bannies, si possible. Chaque boutique et chaque relance propose 1 carte aléatoire supplémentaire de cette réserve : cartes de soutien Fusion, et Monstres Fusion dont vous possédez au moins un Matériel de Fusion.",
            "Una volta per Duello, puoi Evocare tramite Fusione 1 Mostro Fusione dal tuo Extra Deck bandendo i suoi Materiali da Fusione dal tuo Deck. Una volta per Duello, puoi Evocare tramite Fusione 1 Mostro Fusione dal tuo Extra Deck bandendo i suoi Materiali da Fusione dal tuo Cimitero. Ogni volta che un Mostro Fusione che controlli lascia il Terreno: Evoca Specialmente i Materiali da Fusione usati per la sua Evocazione tramite Fusione dal tuo Cimitero o tra le tue carte bandite, se possibile. Ogni negozio e cambio offre 1 carta casuale aggiuntiva da questo gruppo: carte di supporto Fusione e Mostri Fusione di cui possiedi almeno un Materiale da Fusione.",
            "デュエル中に1度、自分はデッキから融合素材を除外して、エクストラデッキから融合モンスター1体を融合召喚できる。デュエル中に1度、自分は墓地から融合素材を除外して、エクストラデッキから融合モンスター1体を融合召喚できる。自分フィールドの融合モンスターがフィールドから離れる度に、可能ならその融合召喚に使用した融合素材モンスターを自分の墓地・除外状態から特殊召喚する。全てのショップとリロールに、融合サポートカードと、融合素材を1枚以上所持している融合モンスターの中から、ランダムなカードが1枚追加される。",
            "듀얼 중에 1번, 자신은 덱에서 융합 소재를 제외하고, 엑스트라 덱에서 융합 몬스터 1장을 융합 소환할 수 있다. 듀얼 중에 1번, 자신은 묘지에서 융합 소재를 제외하고, 엑스트라 덱에서 융합 몬스터 1장을 융합 소환할 수 있다. 자신 필드의 융합 몬스터가 필드에서 벗어날 때마다, 가능하면 그 융합 소환에 사용한 융합 소재 몬스터를 자신의 묘지 / 제외 상태에서 특수 소환한다. 모든 상점과 리롤에, 융합 서포트 카드와, 융합 소재를 1장 이상 가지고 있는 융합 몬스터 중에서 무작위 카드가 1장 추가로 진열된다.",
            "Uma vez por Duelo, você pode Invocar por Invocação-Fusão 1 Monstro de Fusão do seu Deck Adicional banindo as Matérias de Fusão dele do seu Deck. Uma vez por Duelo, você pode Invocar por Invocação-Fusão 1 Monstro de Fusão do seu Deck Adicional banindo as Matérias de Fusão dele do seu Cemitério. Cada vez que um Monstro de Fusão que você controla sair do campo: Invoque por Invocação-Especial as Matérias de Fusão usadas para a Invocação-Fusão dele do seu Cemitério ou dentre os seus cards banidos, se possível. Cada loja e atualização oferece um card aleatório adicional deste grupo: cards de suporte de Fusão e Monstros de Fusão para os quais você possui pelo menos uma Matéria de Fusão.",
            "决斗中1次，自己可以从卡组把融合素材除外，从额外卡组把1只融合怪兽融合召唤。决斗中1次，自己可以从墓地把融合素材除外，从额外卡组把1只融合怪兽融合召唤。每次自己场上的融合怪兽离场，可能的话，把那次融合召唤使用的融合素材怪兽从自己的墓地·除外状态特殊召唤。每个商店以及每次刷新时，额外从以下卡中随机加入1张：融合支援卡，以及自己持有至少1张融合素材的融合怪兽。",
            "مرة واحدة في كل مبارزة، يمكنك القيام باستدعاء اندماج لوحش اندماج واحد من مجموعتك الإضافية بنفي مواد الاندماج الخاصة به من مجموعتك. مرة واحدة في كل مبارزة، يمكنك القيام باستدعاء اندماج لوحش اندماج واحد من مجموعتك الإضافية بنفي مواد الاندماج الخاصة به من مقبرتك. في كل مرة يغادر فيها وحش اندماج تتحكم فيه الميدان: قم باستدعاء خاص لمواد الاندماج المستخدمة في استدعاء الاندماج الخاص به من مقبرتك أو من بطاقاتك المنفية، إن أمكن. يقدم كل متجر وكل إعادة تحديث بطاقة عشوائية إضافية واحدة من هذه المجموعة: بطاقات دعم الاندماج، ووحوش الاندماج التي تمتلك مادة اندماج واحدة على الأقل لها.",
        ),
    ),
    "unbound_rite": (
        (
            "Entfesselter Ritus",
            "Rito Desatado",
            "Rite Déchaîné",
            "Rito Sfrenato",
            "解き放たれし儀",
            "해방된 의식",
            "Rito Desacorrentado",
            "无拘之仪",
            "الطقس المتحرر",
        ),
        (
            "Einmal pro Spielzug kannst du anstelle deiner Normalbeschwörung oder deines Setzens 1 Ritualmonster als Spezialbeschwörung von deiner Hand beschwören, indem du die Monster als Tribut anbietest, die eine Normalbeschwörung seiner Stufe erfordern würde. Ritualzauberkarten, die du aktivierst, können jedes beliebige Ritualmonster von deiner Hand oder deinem Deck als Ritualbeschwörung beschwören.",
            "Una vez por turno, en lugar de tu Invocación Normal o Colocación, puedes Invocar de Modo Especial 1 Monstruo de Ritual desde tu mano Sacrificando los monstruos que necesitaría una Invocación Normal de su Nivel. Las Cartas Mágicas de Ritual que actives pueden Invocar por Ritual cualquier Monstruo de Ritual desde tu mano o Deck.",
            "Une fois par tour, à la place de votre Invocation Normale ou Pose, vous pouvez Invoquer Spécialement 1 Monstre Rituel depuis votre main en Sacrifiant les monstres qu'une Invocation Normale de son Niveau exigerait. Les Cartes Magie Rituelle que vous activez peuvent Invoquer par Rituel n'importe quel Monstre Rituel depuis votre main ou Deck.",
            "Una volta per turno, al posto della tua Evocazione Normale o Posizionamento, puoi Evocare Specialmente 1 Mostro Rituale dalla tua mano offrendo come Tributo i mostri che richiederebbe un'Evocazione Normale del suo Livello. Le Carte Magia Rituale che attivi possono Evocare tramite Rituale qualsiasi Mostro Rituale dalla tua mano o dal tuo Deck.",
            "1ターンに1度、自分は通常召喚・セットの代わりに、そのレベルのモンスターのアドバンス召喚に必要な数のモンスターをリリースして、手札から儀式モンスター1体を特殊召喚できる。自分が発動した儀式魔法カードは、手札・デッキから任意の儀式モンスターを儀式召喚できる。",
            "1턴에 1번, 자신은 일반 소환 / 세트 대신에, 그 레벨의 몬스터를 어드밴스 소환할 때 필요한 수의 몬스터를 릴리스하고, 패에서 의식 몬스터 1장을 특수 소환할 수 있다. 자신이 발동한 의식 마법 카드는, 패 / 덱에서 아무 의식 몬스터나 의식 소환할 수 있다.",
            "Uma vez por turno, no lugar da sua Invocação-Normal ou Baixa, você pode Invocar por Invocação-Especial 1 Monstro de Ritual da sua mão oferecendo como Tributo os monstros que uma Invocação-Normal do Nível dele exigiria. Os Cards de Magia de Ritual que você ativar podem Invocar por Invocação-Ritual qualquer Monstro de Ritual da sua mão ou Deck.",
            "1回合1次，自己可以代替通常召唤·盖放，把那个等级的怪兽上级召唤所需数量的怪兽解放，从手卡把1只仪式怪兽特殊召唤。自己发动的仪式魔法卡可以从手卡·卡组把任意仪式怪兽仪式召唤。",
            "مرة واحدة في كل دور، بدلًا من استدعائك العادي أو وضعك، يمكنك القيام باستدعاء خاص لوحش طقوس واحد من يدك بتقديم الوحوش التي يحتاجها الاستدعاء العادي لمستواه كقرابين. يمكن لبطاقات سحر الطقوس التي تفعّلها القيام باستدعاء طقوس لأي وحش طقوس من يدك أو مجموعتك.",
        ),
    ),
    "overwhelming_power": (
        (
            "Überwältigende Macht",
            "Poder Abrumador",
            "Puissance Écrasante",
            "Potere Schiacciante",
            "圧倒的な力",
            "압도적인 힘",
            "Poder Esmagador",
            "压倒性的力量",
            "القوة الساحقة",
        ),
        (
            "Einmal pro Duell, während deiner ersten Standby Phase: Beschwöre 1 Monster der Stufe 7 oder höher als Spezialbeschwörung von deinem Deck. Einmal pro Spielzug, wenn dein Gegner eine Karte oder einen Effekt aktiviert, die/der 1 oder mehr Monster der Stufe 7 oder höher, die du kontrollierst, als Ziel wählt: Annulliere jenen Effekt und falls du dies tust, zerstöre jene Karte, dann erhalten die gewählten Monster 500 ATK. Jedes Mal, wenn ein Monster der Stufe 7 oder höher, das du kontrollierst, ein Monster deines Gegners durch Kampf zerstört: Füge deinem Gegner Schaden in Höhe der Original-ATK des zerstörten Monsters zu, dann erhalten Monster der Stufe 7 oder höher, die du kontrollierst, 500 ATK.",
            "Una vez por Duelo, durante tu primera Standby Phase: Invoca de Modo Especial 1 monstruo de Nivel 7 o mayor desde tu Deck. Una vez por turno, cuando tu adversario active una carta o efecto que seleccione 1 o más monstruos de Nivel 7 o mayor que controles: Niega ese efecto y, si lo haces, destruye esa carta; después, los monstruos seleccionados ganan 500 ATK. Cada vez que un monstruo de Nivel 7 o mayor que controlas destruya en batalla un monstruo de tu adversario: Inflige a tu adversario daño igual al ATK original del monstruo destruido; después, los monstruos de Nivel 7 o mayor que controlas ganan 500 ATK.",
            "Une fois par Duel, durant votre première Standby Phase : Invoquez Spécialement 1 monstre de Niveau 7 ou plus depuis votre Deck. Une fois par tour, lorsque votre adversaire active une carte ou un effet qui cible 1 ou plusieurs monstres de Niveau 7 ou plus que vous contrôlez : Annulez cet effet et, si vous le faites, détruisez cette carte, puis le ou les monstres ciblés gagnent 500 ATK. Chaque fois qu'un monstre de Niveau 7 ou plus que vous contrôlez détruit un monstre de votre adversaire au combat : Infligez à votre adversaire des dommages égaux à l'ATK d'origine du monstre détruit, puis les monstres de Niveau 7 ou plus que vous contrôlez gagnent 500 ATK.",
            "Una volta per Duello, durante la tua prima Standby Phase: Evoca Specialmente 1 mostro di Livello 7 o superiore dal tuo Deck. Una volta per turno, quando il tuo avversario attiva una carta o un effetto che sceglie come bersaglio 1 o più mostri di Livello 7 o superiore che controlli: Annulla quell'effetto e, se lo fai, distruggi quella carta, poi il mostro o i mostri scelti come bersaglio guadagnano 500 ATK. Ogni volta che un mostro di Livello 7 o superiore che controlli distrugge in battaglia un mostro del tuo avversario: Infliggi al tuo avversario danni pari all'ATK originale del mostro distrutto, poi i mostri di Livello 7 o superiore che controlli guadagnano 500 ATK.",
            "デュエル中に1度、自分の最初のスタンバイフェイズに、デッキからレベル7以上のモンスター1体を特殊召喚する。1ターンに1度、自分フィールドのレベル7以上のモンスターを対象とする相手のカード・効果が発動した時、その効果を無効にし、そのカードを破壊する。その後、対象となったモンスターの攻撃力は500アップする。自分フィールドのレベル7以上のモンスターが戦闘で相手モンスターを破壊する度に、破壊されたモンスターの元々の攻撃力分のダメージを相手に与え、その後、自分フィールドのレベル7以上のモンスターの攻撃力は500アップする。",
            "듀얼 중에 1번, 자신의 첫 스탠바이 페이즈에, 덱에서 레벨 7 이상의 몬스터 1장을 특수 소환한다. 1턴에 1번, 자신 필드의 레벨 7 이상의 몬스터를 대상으로 하는 상대의 카드 / 효과가 발동했을 때, 그 효과를 무효로 하고, 그 카드를 파괴한다. 그 후, 대상이 된 몬스터의 공격력은 500 올린다. 자신 필드의 레벨 7 이상의 몬스터가 전투로 상대 몬스터를 파괴할 때마다, 파괴된 몬스터의 원래 공격력만큼의 데미지를 상대에게 주고, 그 후, 자신 필드의 레벨 7 이상의 몬스터의 공격력은 500 올린다.",
            "Uma vez por Duelo, durante sua primeira Standby Phase: Invoque por Invocação-Especial 1 monstro de Nível 7 ou mais do seu Deck. Uma vez por turno, quando seu oponente ativar um card ou efeito que escolha como alvo 1 ou mais monstros de Nível 7 ou mais que você controla: Negue esse efeito e, se isso acontecer, destrua esse card; depois, o(s) monstro(s) escolhido(s) como alvo ganha(m) 500 de ATK. Cada vez que um monstro de Nível 7 ou mais que você controla destruir um monstro do seu oponente em batalha: Cause ao seu oponente dano igual ao ATK original do monstro destruído; depois, os monstros de Nível 7 ou mais que você controla ganham 500 de ATK.",
            "决斗中1次，自己的最初的准备阶段，从卡组把1只7星以上的怪兽特殊召唤。1回合1次，以自己场上的7星以上的怪兽为对象的对方的卡·效果发动时，那个效果无效，那张卡破坏。那之后，作为对象的怪兽的攻击力上升500。每次自己场上的7星以上的怪兽战斗破坏对方怪兽，给与对方被破坏的怪兽的原本攻击力数值的伤害，那之后，自己场上的7星以上的怪兽的攻击力上升500。",
            "مرة واحدة في كل مبارزة، خلال أول مرحلة استعداد خاصة بك: قم باستدعاء خاص لوحش واحد من المستوى 7 أو أعلى من مجموعتك. مرة واحدة في كل دور، عندما يفعّل خصمك بطاقة أو تأثيرًا يستهدف وحشًا واحدًا أو أكثر من المستوى 7 أو أعلى تتحكم فيه: ألغِ ذلك التأثير، وإذا فعلت ذلك، دمّر تلك البطاقة، ثم تكسب الوحوش المستهدفة 500 هجوم. في كل مرة يدمر فيها وحش من المستوى 7 أو أعلى تتحكم فيه وحشًا لخصمك بالمعركة: ألحق بخصمك ضررًا يساوي الهجوم الأصلي للوحش المدمَّر، ثم تكسب الوحوش من المستوى 7 أو أعلى التي تتحكم فيها 500 هجوم.",
        ),
    ),
    "lucky_loot": (
        (
            "Glücksbeute",
            "Botín Afortunado",
            "Butin Chanceux",
            "Bottino Fortunato",
            "幸運の戦利品",
            "행운의 전리품",
            "Saque da Sorte",
            "幸运战利品",
            "الغنيمة المحظوظة",
        ),
        (
            "Wähle nach jedem Sieg 1 Karte aus dem Deck deines Gegners; füge deinem Kartenvorrat 3 Exemplare davon hinzu. Gilt nicht für Copycat oder Dueling Engine.",
            "Después de cada victoria, elige 1 carta del Deck de tu adversario; añade 3 copias de ella a tu reserva de cartas. No se aplica a Copycat ni a Dueling Engine.",
            "Après chaque victoire, choisissez 1 carte du Deck de votre adversaire ; ajoutez-en 3 exemplaires à votre réserve de cartes. Ne s'applique pas à Copycat ni à Dueling Engine.",
            "Dopo ogni vittoria, scegli 1 carta dal Deck del tuo avversario; aggiungine 3 copie alla tua riserva di carte. Non si applica a Copycat o Dueling Engine.",
            "勝利するたびに、相手のデッキからカード1枚を選び、そのカード3枚を自分のカードプールに加える。Copycat・Dueling Engineには適用されない。",
            "승리할 때마다, 상대의 덱에서 카드 1장을 골라, 그 카드 3장을 자신의 카드 풀에 넣는다. Copycat / Dueling Engine에는 적용되지 않는다.",
            "Após cada vitória, escolha 1 card do Deck do seu oponente; adicione 3 cópias dele ao seu acervo de cards. Não se aplica a Copycat nem ao Dueling Engine.",
            "每次胜利后，从对手的卡组中选择1张卡，把3张该卡加入自己的卡池。不适用于Copycat和Dueling Engine。",
            "بعد كل انتصار، اختر بطاقة واحدة من مجموعة خصمك؛ أضف 3 نسخ منها إلى مجموعة بطاقاتك. لا ينطبق على Copycat أو Dueling Engine.",
        ),
    ),
    "agents_of_heaven": (
        (
            "Sendboten des Himmels",
            "Agentes del Cielo",
            "Agents du Ciel",
            "Agenti del Cielo",
            "天界の代行者",
            "천계의 대행자",
            "Representantes do Céu",
            "天界的代行者",
            "نواب السماء",
        ),
        (
            'Einmal pro Spielzug, wenn du eine Spielfeldzauberkarte aktivierst: Du kannst bis zu 3 "Sendbote"-Monster als Spezialbeschwörung von deinem Deck beschwören. Jedes Mal, wenn du ein "Sendbote"-Monster als Normalbeschwörung beschwörst: Nimm 1 "Die Zuflucht im Himmel" von deinem Deck auf deine Hand. Solange "Die Zuflucht im Himmel" offen auf dem Spielfeld liegt, werden "Sendbote"-Monster, die du kontrollierst, nicht von Zauber- und Falleneffekten deines Gegners betroffen.',
            'Una vez por turno, cuando actives una Carta Mágica de Campo: Puedes Invocar de Modo Especial hasta 3 monstruos "Agente" desde tu Deck. Cada vez que Invoques de Modo Normal un monstruo "Agente": Añade a tu mano 1 "El Santuario en el Cielo" desde tu Deck. Mientras "El Santuario en el Cielo" esté boca arriba en el Campo, los monstruos "Agente" que controlas no son afectados por los efectos de Mágicas y Trampas de tu adversario.',
            'Une fois par tour, lorsque vous activez une Carte Magie de Terrain : Vous pouvez Invoquer Spécialement jusqu\'à 3 monstres "Agent" depuis votre Deck. Chaque fois que vous Invoquez Normalement un monstre "Agent" : Ajoutez 1 "Le Sanctuaire Céleste" depuis votre Deck à votre main. Tant que "Le Sanctuaire Céleste" est face recto sur le Terrain, les monstres "Agent" que vous contrôlez ne sont pas affectés par les effets de Magie et de Piège de votre adversaire.',
            'Una volta per turno, quando attivi una Carta Magia Terreno: Puoi Evocare Specialmente fino a 3 mostri "Agente" dal tuo Deck. Ogni volta che Evochi Normalmente un mostro "Agente": Aggiungi alla tua mano 1 "Il Santuario nel Cielo" dal tuo Deck. Mentre "Il Santuario nel Cielo" è scoperta sul Terreno, i mostri "Agente" che controlli non sono influenzati dagli effetti di Magie e Trappole del tuo avversario.',
            "1ターンに1度、自分がフィールド魔法カードを発動した時に発動できる。デッキから「代行者」モンスターを3体まで特殊召喚する。自分が「代行者」モンスターを通常召喚する度に、デッキから「天空の聖域」1枚を手札に加える。「天空の聖域」がフィールドに表側表示で存在する限り、自分フィールドの「代行者」モンスターは相手の魔法・罠カードの効果を受けない。",
            '1턴에 1번, 자신이 필드 마법 카드를 발동했을 때에 발동할 수 있다. 덱에서 "대행자" 몬스터를 3장까지 특수 소환한다. 자신이 "대행자" 몬스터를 일반 소환할 때마다, 덱에서 "천공의 성역" 1장을 패에 넣는다. "천공의 성역"이 필드에 앞면 표시로 존재하는 한, 자신 필드의 "대행자" 몬스터는 상대의 마법 / 함정 카드의 효과를 받지 않는다.',
            'Uma vez por turno, quando você ativar um Card de Magia de Campo: Você pode Invocar por Invocação-Especial até 3 monstros "Representante" do seu Deck. Cada vez que você Invocar por Invocação-Normal um monstro "Representante": Adicione 1 "O Santuário no Céu" do seu Deck à sua mão. Enquanto "O Santuário no Céu" estiver com a face para cima no campo, os monstros "Representante" que você controla não são afetados pelos efeitos de Magia e Armadilha do seu oponente.',
            "1回合1次，自己把场地魔法卡发动时才能发动。从卡组把最多3只「代行者」怪兽特殊召唤。每次自己把「代行者」怪兽通常召唤，从卡组把1张「天空的圣域」加入手卡。只要「天空的圣域」在场上表侧表示存在，自己场上的「代行者」怪兽不受对方的魔法·陷阱卡的效果影响。",
            'مرة واحدة في كل دور، عندما تفعّل بطاقة سحر ميدانية: يمكنك القيام باستدعاء خاص لما يصل إلى 3 وحوش "نائب" من مجموعتك. في كل مرة تقوم فيها باستدعاء عادي لوحش "نائب": أضف 1 "الملاذ السماوي" من مجموعتك إلى يدك. طالما أن "الملاذ السماوي" مكشوف في الميدان، لا تتأثر وحوش "نائب" التي تتحكم فيها بتأثيرات السحر والفخ الخاصة بخصمك.',
        ),
    ),
}
# UI only (no catalog rows): the card-choice prompts and Set It Up's two shadow relic screen parts.
EXTRA = {
    "Choose 1 card in your Deck. At the start of each Duel, it is added from your Deck to your hand.": (
        "Wähle 1 Karte in deinem Deck. Zu Beginn jedes Duells wird sie von deinem Deck auf deine Hand genommen.",
        "Elige 1 carta de tu Deck. Al comienzo de cada Duelo, se añade desde tu Deck a tu mano.",
        "Choisissez 1 carte dans votre Deck. Au début de chaque Duel, elle est ajoutée depuis votre Deck à votre main.",
        "Scegli 1 carta nel tuo Deck. All'inizio di ogni Duello, viene aggiunta dal tuo Deck alla tua mano.",
        "自分のデッキのカード1枚を選んでください。各デュエル開始時に、そのカードがデッキから手札に加わります。",
        "자신의 덱의 카드 1장을 고르세요. 각 듀얼 개시시에, 그 카드가 덱에서 패에 들어옵니다.",
        "Escolha 1 card no seu Deck. No início de cada Duelo, ele é adicionado do seu Deck à sua mão.",
        "选择你卡组中的1张卡。每场决斗开始时，那张卡会从卡组加入手卡。",
        "اختر بطاقة واحدة في مجموعتك. في بداية كل مبارزة، تُضاف من مجموعتك إلى يدك.",
    ),
    "Choose 1 card from your opponent's Deck. 3 copies of it are added to your card pool.": (
        "Wähle 1 Karte aus dem Deck deines Gegners. 3 Exemplare davon werden deinem Kartenvorrat hinzugefügt.",
        "Elige 1 carta del Deck de tu adversario. Se añaden 3 copias de ella a tu reserva de cartas.",
        "Choisissez 1 carte du Deck de votre adversaire. 3 exemplaires en sont ajoutés à votre réserve de cartes.",
        "Scegli 1 carta dal Deck del tuo avversario. 3 copie vengono aggiunte alla tua riserva di carte.",
        "相手のデッキからカード1枚を選んでください。そのカード3枚が自分のカードプールに加わります。",
        "상대의 덱에서 카드 1장을 고르세요. 그 카드 3장이 카드 풀에 추가됩니다.",
        "Escolha 1 card do Deck do seu oponente. 3 cópias dele são adicionadas ao seu acervo de cards.",
        "从对手的卡组中选择1张卡。3张该卡会加入你的卡池。",
        "اختر بطاقة واحدة من مجموعة خصمك. تُضاف 3 نسخ منها إلى مجموعة بطاقاتك.",
    ),
    SET_UP_HEAD: SET_UP_HEAD_T,
    SET_UP_TAIL: SET_UP_TAIL_T,
}
TERMS = {}
for key, (names, texts) in BY_KEY.items():
    TERMS[NAME[key]] = names
    TERMS[TEXT[key]] = texts
TERMS.update(EXTRA)


def main():
    assert set(BY_KEY) == set(NAME), sorted(set(NAME) ^ set(BY_KEY))
    assert SET_UP_HEAD != TEXT["cursed_set_it_up"], (
        "Set It Up text no longer ends with its drawback"
    )
    assert all(len(v) == len(LANGS) for v in TERMS.values())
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

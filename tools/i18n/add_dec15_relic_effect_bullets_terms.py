"""Dec 15 (user): the effects a relic gives monsters are listed like a modern card's ("... gain this effect." then one
"●" line per effect), so players see they become the monsters' own effects (Nori could not find Ultimate Gate
Combination's Gate Guardian summon on Sanga of the Thunder). The relics whose effects are monsters' own in the duel (the
"--[[grant:key]]" marks passives.py writes, plus Jin Trio / Ultimate Gate Combination's lasting attack effect):
Jin Trio, Ultimate Gate Combination, Mimicry, Perfect Adaptation, Living Monolith, Maelstrom and Tainted Goddess Blessing.
Summoning procedures a relic allows (Dragon Lord's Decree, Unbound Rite ...) stay as they are: they are not effects.

The relic texts keep their line breaks (relic_fusions.py etc.); the screen and the catalog read them with the breaks as
spaces (i18n.js and build_catalog.py collapse whitespace), so the catalog row and every language's key use that form,
and each translation carries its own line breaks. "●" follows each language's card texts (no space in ja/zh/zh-tw).

The catalog rows of the old texts get the new English; every language gets its translation, from the old translation's
own wording. With --bundles the language bundles (android/web/public/i18n) get the new keys too, so the game shows them before the
next full build (tools/i18n/build_bundles.py writes the same). Existing translations are never overwritten. Re-running
changes nothing."""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
norm = lambda s: re.sub(r"\s+", " ", s).strip()

# key: (old English, (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)). The new English is the relic's text in the Python data.
RELICS = {
    "jin_trio": (
        'Your "Sanga of the Thunder", "Kazejin" and "Suijin" gain effects for each of them you control. 1 or more: When one of them attacks an opponent\'s monster, that monster\'s ATK becomes 0 in the Damage Step, until the End Phase. 2 or more: Once per turn each, during your opponent\'s turn, when your opponent activates a monster effect or a Spell, you can negate that effect, then return that card to the hand. 3: Once per turn, you can Special Summon "Gate Guardian" from your Deck, ignoring its Summoning conditions.',
        (
            "Deine „Sanga des Donners“, „Kazejin“ und „Suijin“ erhalten diese Effekte, je nachdem, wie viele von ihnen du kontrollierst.\n● 1 oder mehr: Wenn diese Karte ein Monster deines Gegners angreift, wird die ATK jenes Monsters im Damage Step bis zur End Phase 0.\n● 2 oder mehr: Einmal pro Spielzug, während des Spielzugs deines Gegners, wenn dein Gegner einen Monstereffekt oder eine Zauberkarte aktiviert, kannst du jenen Effekt annullieren und jene Karte dann auf die Hand zurückgeben.\n● 3: Einmal pro Spielzug kannst du „Torwächter“ als Spezialbeschwörung von deinem Deck beschwören, wobei du seine Beschwörungsbedingungen ignorierst.",
            'Tus "Sanga del Trueno", "Kazejin" y "Suijin" obtienen estos efectos según cuántos de ellos controles.\n● 1 o más: Cuando esta carta ataque a un monstruo de tu adversario, el ATK de ese monstruo pasa a ser 0 en el Damage Step, hasta la End Phase.\n● 2 o más: Una vez por turno, durante el turno de tu adversario, cuando tu adversario active un efecto de monstruo o una Carta Mágica, puedes negar ese efecto y, después, devolver esa carta a la mano.\n● 3: Una vez por turno, puedes Invocar de Modo Especial "Guardián de la Puerta" desde tu Deck, ignorando sus condiciones de Invocación.',
            "Vos « Sanga du Tonnerre », « Kazejin » et « Suijin » gagnent ces effets selon le nombre d'entre eux que vous contrôlez.\n● 1 ou plus : Lorsque cette carte attaque un monstre de votre adversaire, l'ATK de ce monstre devient 0 durant la Damage Step, jusqu'à la End Phase.\n● 2 ou plus : Une fois par tour, durant le tour de votre adversaire, lorsque votre adversaire active un effet de monstre ou une Carte Magie, vous pouvez annuler cet effet, puis renvoyer la carte en question dans la main.\n● 3 : Une fois par tour, vous pouvez Invoquer Spécialement « Gardien de la Porte » depuis votre Deck, en ignorant ses conditions d'Invocation.",
            'I tuoi "Sanga del Tuono", "Kazejin" e "Suijin" ottengono questi effetti in base a quanti di essi controlli.\n● 1 o più: Quando questa carta attacca un mostro del tuo avversario, l\'ATK di quel mostro diventa 0 durante il Damage Step, fino alla End Phase.\n● 2 o più: Una volta per turno, durante il turno del tuo avversario, quando il tuo avversario attiva un effetto di un mostro o una Carta Magia, puoi annullare quell\'effetto, poi far ritornare quella carta nella mano.\n● 3: Una volta per turno, puoi Evocare Specialmente "Guardiano del Cancello" dal tuo Deck, ignorando le sue condizioni di Evocazione.',
            'Seus "Sanga do Trovão", "Kazejin" e "Suijin" ganham estes efeitos de acordo com quantos deles você controla.\n● 1 ou mais: Quando este card atacar um monstro do seu oponente, o ATK desse monstro se torna 0 na Etapa de Dano, até a Fase Final.\n● 2 ou mais: Uma vez por turno, durante o turno do seu oponente, quando seu oponente ativar um efeito de monstro ou um Card de Magia, você pode negar esse efeito e, depois, devolver esse card para a mão.\n● 3: Uma vez por turno, você pode fazer a Invocação-Especial de "Guardião do Portão" do seu Deck, ignorando as condições de Invocação dele.',
            "自分の「雷魔神－サンガ」「風魔神－ヒューガ」「水魔神－スーガ」は、自分がコントロールするそれらの数に応じて以下の効果を得る。\n●1体以上：このカードが相手モンスターに攻撃する場合、ダメージステップにその相手モンスターの攻撃力はエンドフェイズまで０になる。\n●2体以上：1ターンに1度、相手ターンに相手がモンスターの効果または魔法カードを発動した時、その効果を無効にし、そのカードを手札に戻す事ができる。\n●3体：1ターンに1度、デッキから「ゲート・ガーディアン」1体を召喚条件を無視して特殊召喚できる。",
            '자신의 "번개 마신－썬가", "풍 마신－휴가", "수 마신－스가"는 자신이 컨트롤하는 그것들의 수에 따라 이하의 효과를 얻는다.\n● 1장 이상: 이 카드가 상대 몬스터를 공격할 경우, 데미지 스텝에 그 상대 몬스터의 공격력은 엔드 페이즈까지 0이 된다.\n● 2장 이상: 1턴에 1번, 상대 턴에 상대가 몬스터의 효과 또는 마법 카드를 발동했을 때, 그 효과를 무효로 하고, 그 카드를 패로 되돌릴 수 있다.\n● 3장: 1턴에 1번, 덱에서 "게이트 가디언" 1장을 소환 조건을 무시하고 특수 소환할 수 있다.',
            "自己的「雷魔神-桑迦」「风魔神-修迦」「水魔神-斯迦」根据自己控制的这些怪兽数量得到以下效果。\n●1只以上：这张卡攻击对方怪兽的场合，伤害步骤中那只对方怪兽的攻击力直到结束阶段变成0。\n●2只以上：1回合1次，对方回合中对方把怪兽的效果或魔法卡发动时，可以把那个效果无效，那张卡回到手卡。\n●3只：1回合1次，可以从卡组把1只「门之守护神」无视召唤条件特殊召唤。",
            "自己的「雷魔神－桑卡」「風魔神－胡卡」「水魔神－斯卡」根據自己控制的這些怪獸數量得到以下效果。\n●1隻以上：這張卡攻擊對方怪獸的場合，傷害步驟中那隻對方怪獸的攻擊力直到結束階段變成0。\n●2隻以上：1回合1次，對方回合中對方把怪獸的效果或魔法卡發動時，可以把那個效果無效，那張卡回到手牌。\n●3隻：1回合1次，可以從牌組把1隻「門之守護者」無視召喚條件特殊召喚。",
            'تكتسب "سانجا الرعد" و"كازجين" و"سويجين" التي تتحكم فيها التأثيرات التالية، حسب عدد ما تتحكم فيه منها.\n● 1 أو أكثر: عندما تهاجم هذه البطاقة وحشًا للخصم، يصبح هجوم ذلك الوحش 0 في خطوة الضرر، حتى مرحلة النهاية.\n● 2 أو أكثر: مرة واحدة في كل دور، أثناء دور خصمك، عندما يقوم خصمك بتنشيط تأثير وحش أو سحر، يمكنك إلغاء هذا التأثير، ثم إعادة تلك البطاقة إلى اليد.\n● 3: مرة واحدة في كل دور، يمكنك استدعاء "حارس البوابة" بشكل خاص من مجموعتك، متجاهلاً شروط الاستدعاء الخاصة به.',
        ),
    ),
    "ultimate_gate_combination": (
        'At the start of each Duel, add 1 "Sanga of the Thunder", 1 "Kazejin" and 1 "Suijin" from your Deck to your hand, except any already in your hand. Your "Gate Guardian", "Sanga of the Thunder", "Kazejin" and "Suijin" gain these effects, whatever else you control: When it attacks an opponent\'s monster, that monster\'s ATK becomes 0 in the Damage Step, until the End Phase. Once per turn each, during your opponent\'s turn, when your opponent activates a monster effect or a Spell, you can negate that effect, then return that card to the hand. Once per turn, you can Special Summon "Gate Guardian" from your Deck, ignoring its Summoning conditions.',
        (
            "Füge zu Beginn jedes Duells je 1 „Sanga des Donners“, „Kazejin“ und „Suijin“ von deinem Deck deiner Hand hinzu, außer denen, die sich bereits auf deiner Hand befinden. Deine „Torwächter“, „Sanga des Donners“, „Kazejin“ und „Suijin“ erhalten diese Effekte, unabhängig davon, was du sonst kontrollierst.\n● Wenn diese Karte ein Monster deines Gegners angreift, wird die ATK jenes Monsters im Damage Step bis zur End Phase 0.\n● Einmal pro Spielzug, während des Spielzugs deines Gegners, wenn dein Gegner einen Monstereffekt oder eine Zauberkarte aktiviert, kannst du jenen Effekt annullieren und jene Karte dann auf die Hand zurückgeben.\n● Einmal pro Spielzug kannst du „Torwächter“ als Spezialbeschwörung von deinem Deck beschwören, wobei du seine Beschwörungsbedingungen ignorierst.",
            'Al principio de cada Duelo, añade 1 "Sanga del Trueno", 1 "Kazejin" y 1 "Suijin" de tu Deck a tu mano, excepto los que ya estén en tu mano. Tus "Guardián de la Puerta", "Sanga del Trueno", "Kazejin" y "Suijin" obtienen estos efectos, controles lo que controles.\n● Cuando esta carta ataque a un monstruo de tu adversario, el ATK de ese monstruo pasa a ser 0 en el Damage Step, hasta la End Phase.\n● Una vez por turno, durante el turno de tu adversario, cuando tu adversario active un efecto de monstruo o una Carta Mágica, puedes negar ese efecto y, después, devolver esa carta a la mano.\n● Una vez por turno, puedes Invocar de Modo Especial "Guardián de la Puerta" desde tu Deck, ignorando sus condiciones de Invocación.',
            "Au début de chaque Duel, ajoutez 1 « Sanga du Tonnerre », 1 « Kazejin » et 1 « Suijin » depuis votre Deck à votre main, sauf ceux déjà dans votre main. Vos « Gardien de la Porte », « Sanga du Tonnerre », « Kazejin » et « Suijin » gagnent ces effets, quoi que vous contrôliez d'autre.\n● Lorsque cette carte attaque un monstre de votre adversaire, l'ATK de ce monstre devient 0 durant la Damage Step, jusqu'à la End Phase.\n● Une fois par tour, durant le tour de votre adversaire, lorsque votre adversaire active un effet de monstre ou une Carte Magie, vous pouvez annuler cet effet, puis renvoyer la carte en question dans la main.\n● Une fois par tour, vous pouvez Invoquer Spécialement « Gardien de la Porte » depuis votre Deck, en ignorant ses conditions d'Invocation.",
            'All\'inizio di ogni Duello, aggiungi 1 "Sanga del Tuono", 1 "Kazejin" e 1 "Suijin" dal tuo Deck alla tua mano, eccetto quelli già nella tua mano. I tuoi "Guardiano del Cancello", "Sanga del Tuono", "Kazejin" e "Suijin" ottengono questi effetti, qualunque altra cosa tu controlli.\n● Quando questa carta attacca un mostro del tuo avversario, l\'ATK di quel mostro diventa 0 durante il Damage Step, fino alla End Phase.\n● Una volta per turno, durante il turno del tuo avversario, quando il tuo avversario attiva un effetto di un mostro o una Carta Magia, puoi annullare quell\'effetto, poi far ritornare quella carta nella mano.\n● Una volta per turno, puoi Evocare Specialmente "Guardiano del Cancello" dal tuo Deck, ignorando le sue condizioni di Evocazione.',
            'No começo de cada Duelo, adicione 1 "Sanga do Trovão", 1 "Kazejin" e 1 "Suijin" do seu Deck à sua mão, exceto os que já estiverem na sua mão. Seus "Guardião do Portão", "Sanga do Trovão", "Kazejin" e "Suijin" ganham estes efeitos, independentemente do que mais você controle.\n● Quando este card atacar um monstro do seu oponente, o ATK desse monstro se torna 0 na Etapa de Dano, até a Fase Final.\n● Uma vez por turno, durante o turno do seu oponente, quando seu oponente ativar um efeito de monstro ou um Card de Magia, você pode negar esse efeito e, depois, devolver esse card para a mão.\n● Uma vez por turno, você pode fazer a Invocação-Especial de "Guardião do Portão" do seu Deck, ignorando as condições de Invocação dele.',
            "各デュエル開始時に、デッキから「雷魔神－サンガ」「風魔神－ヒューガ」「水魔神－スーガ」を1枚ずつ手札に加える（既に手札にあるものは除く）。自分の「ゲート・ガーディアン」「雷魔神－サンガ」「風魔神－ヒューガ」「水魔神－スーガ」は、他に何をコントロールしていても以下の効果を得る。\n●このカードが相手モンスターに攻撃する場合、ダメージステップにその相手モンスターの攻撃力はエンドフェイズまで０になる。\n●1ターンに1度、相手ターンに相手がモンスターの効果または魔法カードを発動した時、その効果を無効にし、そのカードを手札に戻す事ができる。\n●1ターンに1度、デッキから「ゲート・ガーディアン」1体を召喚条件を無視して特殊召喚できる。",
            '각 듀얼 개시시에, 덱에서 "번개 마신－썬가", "풍 마신－휴가", "수 마신－스가"를 1장씩 패에 넣는다(이미 패에 있는 카드는 제외). 자신의 "게이트 가디언", "번개 마신－썬가", "풍 마신－휴가", "수 마신－스가"는 그 밖에 무엇을 컨트롤하든 이하의 효과를 얻는다.\n● 이 카드가 상대 몬스터를 공격할 경우, 데미지 스텝에 그 상대 몬스터의 공격력은 엔드 페이즈까지 0이 된다.\n● 1턴에 1번, 상대 턴에 상대가 몬스터의 효과 또는 마법 카드를 발동했을 때, 그 효과를 무효로 하고, 그 카드를 패로 되돌릴 수 있다.\n● 1턴에 1번, 덱에서 "게이트 가디언" 1장을 소환 조건을 무시하고 특수 소환할 수 있다.',
            "每场决斗开始时，从卡组把「雷魔神-桑迦」「风魔神-修迦」「水魔神-斯迦」各1张加入手卡（已在手卡的除外）。自己的「门之守护神」「雷魔神-桑迦」「风魔神-修迦」「水魔神-斯迦」不论自己还控制什么都得到以下效果。\n●这张卡攻击对方怪兽的场合，伤害步骤中那只对方怪兽的攻击力直到结束阶段变成0。\n●1回合1次，对方回合中对方把怪兽的效果或魔法卡发动时，可以把那个效果无效，那张卡回到手卡。\n●1回合1次，可以从卡组把1只「门之守护神」无视召唤条件特殊召唤。",
            "每場決鬥開始時，從牌組把「雷魔神－桑卡」「風魔神－胡卡」「水魔神－斯卡」各1張加入手牌（已在手牌的除外）。自己的「門之守護者」「雷魔神－桑卡」「風魔神－胡卡」「水魔神－斯卡」不論自己還控制什麼都得到以下效果。\n●這張卡攻擊對方怪獸的場合，傷害步驟中那隻對方怪獸的攻擊力直到結束階段變成0。\n●1回合1次，對方回合中對方把怪獸的效果或魔法卡發動時，可以把那個效果無效，那張卡回到手牌。\n●1回合1次，可以從牌組把1隻「門之守護者」無視召喚條件特殊召喚。",
            'في بداية كل مبارزة، أضف 1 "سانجا الرعد" و1 "كازجين" و1 "سويجين" من مجموعتك إلى يدك، باستثناء أي منها موجود في يدك بالفعل. تكتسب "حارس البوابة" و"سانجا الرعد" و"كازجين" و"سويجين" التي تتحكم فيها التأثيرات التالية، مهما كان ما تتحكم فيه غيرها.\n● عندما تهجم هذه البطاقة على وحش خصم، يصبح هجوم ذلك الوحش 0 في خطوة الأضرار، حتى نهاية الدور.\n● مرة واحدة في الدور، خلال دور خصمك، عندما يُفعّل خصمك تأثير وحش أو بطاقة سحر، يمكنك إلغاء ذلك التأثير، ثم إعادة تلك البطاقة إلى اليد.\n● مرة واحدة في الدور، يمكنك استدعاء "حارس البوابة" استدعاءً خاصًا من مجموعتك، متجاهلًا شروط استدعائه.',
        ),
    ),
    "mimicry": (
        "Once per turn: You can target 1 Reptile monster you control and 1 monster in either GY; until the end of this turn, that Reptile monster's name and original ATK/DEF become the same as that monster's.",
        (
            "Reptil-Monster, die du kontrollierst, erhalten diesen Effekt.\n● Einmal pro Spielzug: Du kannst diese Karte und 1 Monster in einem der beiden Friedhöfe wählen; bis zum Ende dieses Spielzugs werden Name und Original-ATK/DEF dieser Karte dieselben wie die jenes Monsters.",
            "Los monstruos Reptil que controles obtienen este efecto.\n● Una vez por turno: Puedes seleccionar esta carta y 1 monstruo en cualquier Cementerio; hasta el final de este turno, el nombre y el ATK/DEF original de esta carta pasan a ser los mismos que los de ese monstruo.",
            "Les monstres Reptile que vous contrôlez gagnent cet effet.\n● Une fois par tour : Vous pouvez cibler cette carte et 1 monstre dans l'un des Cimetières ; jusqu'à la fin de ce tour, le nom et l'ATK/DEF d'origine de cette carte deviennent les mêmes que ceux de ce monstre.",
            "I mostri Rettile che controlli ottengono questo effetto.\n● Una volta per turno: Puoi scegliere come bersaglio questa carta e 1 mostro in uno dei due Cimiteri; fino alla fine di questo turno, il nome e l'ATK/DEF originale di questa carta diventano uguali a quelli di quel mostro.",
            "Os monstros Réptil que você controla ganham este efeito.\n● Uma vez por turno: Você pode escolher como alvo este card e 1 monstro em qualquer Cemitério; até o final deste turno, o nome e o ATK/DEF original deste card se tornam iguais aos daquele monstro.",
            "自分フィールドの爬虫類族モンスターは以下の効果を得る。\n●1ターンに1度、このカードとお互いの墓地のモンスター1体を対象として発動できる。このターン終了時まで、このカードのカード名と元々の攻撃力・守備力は、その墓地のモンスターと同じになる。",
            "자신 필드의 파충류족 몬스터는 이하의 효과를 얻는다.\n● 1턴에 1번, 이 카드와 서로의 묘지의 몬스터 1장을 대상으로 하고 발동할 수 있다. 이 턴 종료시까지, 이 카드의 카드명과 원래 공격력 / 수비력은 그 묘지의 몬스터와 같아진다.",
            "自己场上的爬虫类族怪兽得到以下效果。\n●1回合1次，以这张卡和双方墓地1只怪兽为对象才能发动。直到这个回合结束时，这张卡的卡名和原本攻击力·守备力变成和那只墓地的怪兽相同。",
            "自己場上的爬蟲類族怪獸得到以下效果。\n●1回合1次，以這張卡和雙方墓地1隻怪獸為對象才能發動。直到這個回合結束時，這張卡的卡名和原本攻擊力·守備力變成和那隻墓地的怪獸相同。",
            "تكتسب وحوش الزواحف التي تتحكم فيها التأثير التالي.\n● مرة واحدة كل دور: يمكنك استهداف هذه البطاقة ووحش واحد في أي من المقبرتين؛ حتى نهاية هذا الدور، يصبح اسم هذه البطاقة وهجومها/دفاعها الأصلي هو نفسه اسم ذلك الوحش.",
        ),
    ),
    "perfect_adaptation": (
        "Reptile monsters you control gain 600 ATK, and are also treated as every Type and Attribute. Once per turn: You can target 1 monster in either GY; the names, Levels, and original ATK/DEF of all Reptile monsters you control become the same as that monster's.",
        (
            "Reptil-Monster, die du kontrollierst, erhalten 600 ATK, werden auch als jeder Typ und jedes Attribut behandelt und erhalten diesen Effekt.\n● Einmal pro Spielzug: Du kannst 1 Monster in einem der beiden Friedhöfe wählen; Name, Stufe und Original-ATK/DEF aller Reptil-Monster, die du kontrollierst, werden dieselben wie die jenes Monsters.",
            "Los monstruos Reptil que controles ganan 600 ATK, también se consideran de todos los Tipos y Atributos y obtienen este efecto.\n● Una vez por turno: Puedes seleccionar 1 monstruo en cualquier Cementerio; los nombres, Niveles y ATK/DEF originales de todos los monstruos Reptil que controles pasan a ser los mismos que los de ese monstruo.",
            "Les monstres Reptile que vous contrôlez gagnent 600 ATK, sont aussi considérés comme de chaque Type et Attribut, et gagnent cet effet.\n● Une fois par tour : Vous pouvez cibler 1 monstre dans l'un des Cimetières ; les noms, Niveaux et ATK/DEF d'origine de tous les monstres Reptile que vous contrôlez deviennent les mêmes que ceux de ce monstre.",
            "I mostri Rettile che controlli guadagnano 600 ATK, sono considerati anche di ogni Tipo e Attributo, e ottengono questo effetto.\n● Una volta per turno: Puoi scegliere come bersaglio 1 mostro in uno dei due Cimiteri; i nomi, i Livelli e l'ATK/DEF originale di tutti i mostri Rettile che controlli diventano uguali a quelli di quel mostro.",
            "Os monstros Réptil que você controla ganham 600 de ATK, também são tratados como todos os Tipos e Atributos e ganham este efeito.\n● Uma vez por turno: Você pode escolher como alvo 1 monstro em qualquer Cemitério; os nomes, Níveis e ATK/DEF originais de todos os monstros Réptil que você controla se tornam iguais aos daquele monstro.",
            "自分フィールドの爬虫類族モンスターの攻撃力は600アップし、全ての種族・属性としても扱い、以下の効果を得る。\n●1ターンに1度、お互いの墓地のモンスター1体を対象として発動できる。自分フィールドの全ての爬虫類族モンスターのカード名・レベル・元々の攻撃力・守備力は、そのモンスターと同じになる。",
            "자신 필드의 파충류족 몬스터의 공격력은 600 올리며, 모든 종족 / 속성으로도 취급하고, 이하의 효과를 얻는다.\n● 1턴에 1번, 서로의 묘지의 몬스터 1장을 대상으로 하고 발동할 수 있다. 자신 필드의 모든 파충류족 몬스터의 카드명 / 레벨 / 원래 공격력 / 수비력은 그 몬스터와 같아진다.",
            "自己场上的爬虫类族怪兽攻击力上升600，也当作全部种族·属性使用，并得到以下效果。\n●1回合1次，以双方墓地1只怪兽为对象才能发动。自己场上的全部爬虫类族怪兽的卡名·等级·原本攻击力·守备力变成和那只怪兽相同。",
            "自己場上的爬蟲類族怪獸攻擊力上升600，也當作全部種族·屬性使用，並得到以下效果。\n●1回合1次，以雙方墓地1隻怪獸為對象才能發動。自己場上的全部爬蟲類族怪獸的卡名·等級·原本攻擊力·守備力變成和那隻怪獸相同。",
            "تكتسب وحوش الزواحف التي تتحكم فيها 600 نقطة هجوم، ويتم التعامل معها أيضًا على أنها كل نوع وسمة، وتكتسب التأثير التالي.\n● مرة واحدة كل دور: يمكنك استهداف وحش واحد في أي من المقبرتين؛ تصبح الأسماء والمستويات ونقاط الهجوم/الدفاع الأصلية لجميع وحوش الزواحف التي تتحكم فيها هي نفس أسماء ذلك الوحش.",
        ),
    ),
    "living_monolith": (
        "Rock monsters you control gain 600 ATK/DEF and can change their battle positions the turn they are Summoned or Set. Twice per turn, during your Main Phase: You can change 1 face-up monster you control to face-down Defense Position.",
        (
            "Alle Fels-Monster, die du kontrollierst, erhalten 600 ATK/DEF und können ihre Kampfposition in dem Spielzug ändern, in dem sie beschworen oder gesetzt wurden. Monster, die du kontrollierst, erhalten diesen Effekt.\n● Zweimal pro Spielzug, während deiner Main Phase: Du kannst diese Karte in die verdeckte Verteidigungsposition ändern.",
            "Los monstruos Roca que controles ganan 600 ATK/DEF y pueden cambiar su posición de batalla el turno en que fueron Invocados o Colocados. Los monstruos que controles obtienen este efecto.\n● Dos veces por turno, durante tu Main Phase: Puedes cambiar esta carta a Posición de Defensa boca abajo.",
            "Les monstres Rocher que vous contrôlez gagnent 600 ATK/DEF et peuvent changer leur position de combat le tour où ils ont été Invoqués ou Posés. Les monstres que vous contrôlez gagnent cet effet.\n● Deux fois par tour, durant votre Main Phase : vous pouvez changer cette carte en Position de Défense face verso.",
            "I mostri Roccia che controlli guadagnano 600 ATK/DEF e possono cambiare la loro posizione di battaglia nel turno in cui sono stati Evocati o Posizionati. I mostri che controlli ottengono questo effetto.\n● Due volte per turno, durante la tua Main Phase: Puoi mettere questa carta coperta in Posizione di Difesa.",
            "Os monstros Rocha que você controla ganham 600 de ATK/DEF e podem mudar sua posição de batalha no turno em que foram Invocados ou Baixados. Os monstros que você controla ganham este efeito.\n● Duas vezes por turno, durante sua Fase Principal: você pode colocar este card com a face para baixo em Posição de Defesa.",
            "自分フィールドの岩石族モンスターの攻撃力・守備力は600アップし、召喚・セットされたターンでも表示形式を変更できる。自分フィールドのモンスターは以下の効果を得る。\n●1ターンに2度まで、自分メインフェイズに、このカードを裏側守備表示にできる。",
            "자신 필드의 암석족 몬스터의 공격력 / 수비력은 600 올리며, 소환 / 세트된 턴에도 표시 형식을 변경할 수 있다. 자신 필드의 몬스터는 이하의 효과를 얻는다.\n● 1턴에 2번까지, 자신 메인 페이즈에, 이 카드를 뒷면 수비 표시로 할 수 있다.",
            "自己场上的岩石族怪兽的攻击力·守备力上升600，在召唤·盖放的回合也可以变更表示形式。自己场上的怪兽得到以下效果。\n●1回合最多2次，自己主要阶段，可以把这张卡变成里侧守备表示。",
            "自己場上的岩石族怪獸的攻擊力·守備力上升600，在召喚·蓋放的回合也可以變更表示形式。自己場上的怪獸得到以下效果。\n●1回合最多2次，自己主要階段，可以把這張卡變成裡側守備表示。",
            "تكتسب وحوش الصخور التي تتحكم فيها 600 نقطة هجوم/دفاع ويمكنها تغيير مواقعها القتالية عند استدعائها أو تعيينها. تكتسب الوحوش التي تتحكم فيها التأثير التالي.\n● مرتين في كل دور، خلال مرحلتك الرئيسية: يمكنك تغيير هذه البطاقة إلى وضعية الدفاع المقلوبة.",
        ),
    ),
    "maelstrom": (
        "WATER monsters you control gain 400 ATK/DEF. Each time a WATER monster you control is destroyed by battle, return the monster that destroyed it to the hand. Once per turn, during your Main Phase, if you control 3 or more face-up WATER monsters: You can target 1 card your opponent controls; return it to the hand.",
        (
            "WASSER-Monster, die du kontrollierst, erhalten 400 ATK/DEF. Jedes Mal, wenn ein WASSER-Monster, das du kontrollierst, durch Kampf zerstört wird, gib das Monster, das es zerstört hat, auf die Hand zurück. WASSER-Monster, die du kontrollierst, erhalten diesen Effekt.\n● Einmal pro Spielzug, während deiner Main Phase, falls du 3 oder mehr offene WASSER-Monster kontrollierst: Du kannst 1 Karte, die dein Gegner kontrolliert, wählen; gib sie auf die Hand zurück.",
            "Los monstruos de AGUA que controlas ganan 400 ATK/DEF. Cada vez que un monstruo de AGUA que controlas sea destruido en batalla, devuelve a la mano el monstruo que lo destruyó. Los monstruos de AGUA que controlas obtienen este efecto.\n● Una vez por turno, durante tu Main Phase, si controlas 3 o más monstruos de AGUA boca arriba: Puedes seleccionar 1 carta que controle tu adversario; devuélvela a la mano.",
            "Les monstres EAU que vous contrôlez gagnent 400 ATK/DEF. Chaque fois qu'un monstre EAU que vous contrôlez est détruit au combat, renvoyez dans la main le monstre qui l'a détruit. Les monstres EAU que vous contrôlez gagnent cet effet.\n● Une fois par tour, durant votre Main Phase, si vous contrôlez 3 monstres EAU face recto ou plus : Vous pouvez cibler 1 carte contrôlée par votre adversaire ; renvoyez-la dans la main.",
            "I mostri ACQUA che controlli guadagnano 400 ATK/DEF. Ogni volta che un mostro ACQUA che controlli viene distrutto in battaglia, fai ritornare nella mano il mostro che lo ha distrutto. I mostri ACQUA che controlli ottengono questo effetto.\n● Una volta per turno, durante la tua Main Phase, se controlli 3 o più mostri ACQUA scoperti: Puoi scegliere come bersaglio 1 carta controllata dal tuo avversario; falla ritornare nella mano.",
            "Os monstros de ÁGUA que você controla ganham 400 de ATK/DEF. Cada vez que um monstro de ÁGUA que você controla for destruído em batalha, devolva para a mão o monstro que o destruiu. Os monstros de ÁGUA que você controla ganham este efeito.\n● Uma vez por turno, durante sua Main Phase, se você controlar 3 ou mais monstros de ÁGUA com a face para cima: Você pode escolher como alvo 1 card que seu oponente controla; devolva-o para a mão.",
            "自分フィールドの水属性モンスターの攻撃力・守備力は400アップする。自分フィールドの水属性モンスターが戦闘で破壊される度に、そのモンスターを破壊したモンスターを持ち主の手札に戻す。自分フィールドの水属性モンスターは以下の効果を得る。\n●1ターンに1度、自分メインフェイズに、自分フィールドに表側表示の水属性モンスターが3体以上存在する場合、相手フィールドのカード1枚を対象として発動できる。そのカードを持ち主の手札に戻す。",
            "자신 필드의 물 속성 몬스터의 공격력 / 수비력은 400 올린다. 자신 필드의 물 속성 몬스터가 전투로 파괴될 때마다, 그 몬스터를 파괴한 몬스터를 주인의 패로 되돌린다. 자신 필드의 물 속성 몬스터는 이하의 효과를 얻는다.\n● 1턴에 1번, 자신 메인 페이즈에, 자신 필드에 앞면 표시의 물 속성 몬스터가 3장 이상 존재할 경우, 상대 필드의 카드 1장을 대상으로 하고 발동할 수 있다. 그 카드를 주인의 패로 되돌린다.",
            "自己场上的水属性怪兽的攻击力·守备力上升400。每次自己场上的水属性怪兽被战斗破坏，把破坏那只怪兽的怪兽回到持有者手卡。自己场上的水属性怪兽得到以下效果。\n●1回合1次，自己主要阶段，自己场上有3只以上表侧表示的水属性怪兽存在的场合，以对方场上1张卡为对象才能发动。那张卡回到持有者手卡。",
            "自己場上的水屬性怪獸的攻擊力·守備力上升400。每次自己場上的水屬性怪獸被戰鬥破壞，把破壞那隻怪獸的怪獸回到持有者手牌。自己場上的水屬性怪獸得到以下效果。\n●1回合1次，自己主要階段，自己場上有3隻以上正面表示的水屬性怪獸存在的場合，以對方場上1張卡為對象才能發動。那張卡回到持有者手牌。",
            "تكسب وحوش الماء التي تتحكم فيها 400 هجوم/دفاع. في كل مرة يتم فيها تدمير وحش ماء تتحكم فيه بالمعركة، أعِد الوحش الذي دمره إلى اليد. تكتسب وحوش الماء التي تتحكم فيها التأثير التالي.\n● مرة واحدة في كل دور، خلال المرحلة الرئيسية الخاصة بك، إذا كنت تتحكم في 3 وحوش ماء مكشوفة أو أكثر: يمكنك استهداف بطاقة واحدة يتحكم فيها خصمك؛ أعِدها إلى اليد.",
        ),
    ),
    "tainted_goddess_blessing": (
        "Once per turn, during your Main Phase: You can reveal 1 Fusion Monster in your Extra Deck, then target 2 monsters you control; until the end of this turn, they are treated as the Fusion Materials listed on the revealed monster.",
        (
            "Monster, die du kontrollierst, erhalten diesen Effekt.\n● Einmal pro Spielzug, während deiner Main Phase: Du kannst 1 Fusionsmonster in deinem Extra Deck offenbaren und dann 2 Monster, die du kontrollierst, wählen; bis zum Ende dieses Spielzugs werden sie als die Fusionsmaterialien behandelt, die auf dem offenbarten Monster aufgeführt sind.",
            "Los monstruos que controles obtienen este efecto.\n● Una vez por turno, durante tu Main Phase: Puedes revelar 1 Monstruo de Fusión en tu Deck Extra y, después, seleccionar 2 monstruos que controles; hasta el final de este turno, se consideran los Materiales de Fusión indicados en el monstruo revelado.",
            "Les monstres que vous contrôlez gagnent cet effet.\n● Une fois par tour, durant votre Main Phase : Vous pouvez révéler 1 Monstre Fusion dans votre Extra Deck, puis cibler 2 monstres que vous contrôlez ; jusqu'à la fin de ce tour, ils sont considérés comme les Matériels de Fusion indiqués sur le monstre révélé.",
            "I mostri che controlli ottengono questo effetto.\n● Una volta per turno, durante la tua Main Phase: Puoi rivelare 1 Mostro Fusione nel tuo Extra Deck, poi scegliere come bersaglio 2 mostri che controlli; fino alla fine di questo turno, sono considerati come i Materiali da Fusione elencati sul mostro rivelato.",
            "Os monstros que você controla ganham este efeito.\n● Uma vez por turno, durante sua Main Phase: Você pode revelar 1 Monstro de Fusão no seu Deck Adicional e, depois, escolher como alvo 2 monstros que você controla; até o final deste turno, eles são tratados como as Matérias de Fusão listadas no monstro revelado.",
            "自分フィールドのモンスターは以下の効果を得る。\n●1ターンに1度、自分メインフェイズに、エクストラデッキの融合モンスター1体を相手に見せ、自分フィールドのモンスター2体を対象として発動できる。このターン終了時まで、そのモンスターは見せたモンスターに記された融合素材モンスターとして扱う。",
            "자신 필드의 몬스터는 이하의 효과를 얻는다.\n● 1턴에 1번, 자신 메인 페이즈에, 엑스트라 덱의 융합 몬스터 1장을 상대에게 보여주고, 자신 필드의 몬스터 2장을 대상으로 하고 발동할 수 있다. 이 턴 종료시까지, 그 몬스터는 보여준 몬스터에 쓰여진 융합 소재 몬스터로서 취급한다.",
            "自己场上的怪兽得到以下效果。\n●1回合1次，自己主要阶段，给对方观看额外卡组1只融合怪兽，以自己场上2只怪兽为对象才能发动。直到这个回合结束时，那些怪兽当作给人观看的怪兽记述的融合素材怪兽使用。",
            "自己場上的怪獸得到以下效果。\n●1回合1次，自己主要階段，給對方觀看額外牌組1隻融合怪獸，以自己場上2隻怪獸為對象才能發動。直到這個回合結束時，那些怪獸當作給人觀看的怪獸記述的融合素材怪獸使用。",
            "تكتسب الوحوش التي تتحكم فيها التأثير التالي.\n● مرة واحدة في كل دور، خلال المرحلة الرئيسية الخاصة بك: يمكنك كشف وحش اندماج واحد في مجموعتك الإضافية، ثم استهداف وحشين تتحكم فيهما؛ حتى نهاية هذا الدور، يُعاملان كمواد الاندماج المذكورة على الوحش المكشوف.",
        ),
    ),
}


def new_texts():
    """{key: the relic's text in the Python data (with its line breaks)}."""
    sys.path.insert(0, str(ROOT))
    sys.path.insert(0, str(ROOT / "game"))
    import game_path

    game_path.install()
    import content

    return {key: content.ARTIFACTS[key][2] for key in RELICS}


def update_table(table, lang, texts):
    """The new translations missing from one language's table (data/i18n/ui or a bundle's ui), added in place."""
    fresh = {
        norm(texts[key]): values[LANGS.index(lang)]
        for key, (_, values) in RELICS.items()
        if norm(texts[key]) not in table
    }
    table.update(fresh)
    return len(fresh)


def update_catalog(rows, texts):
    """Points each old text's catalog row at the new English; returns how many rows changed or were added."""
    changed = 0
    for key, (old, _) in RELICS.items():
        new = norm(texts[key])
        for row in rows:
            if row.get("group") == "relic" and row.get("en") == old:
                row["en"] = new
                changed += 1
        if not any(row.get("en") == new for row in rows):
            rows.append(
                {
                    "group": "relic",
                    "en": new,
                    "kind": "exact",
                    "ctx": f"relic effect ({key})",
                }
            )
            changed += 1
    return changed


def dump(data):
    return json.dumps(data, ensure_ascii=False, indent=1) + "\n"


def main(bundles=False):
    texts = new_texts()
    for key, text in texts.items():
        assert "\n●" in text and norm(text) != RELICS[key][0], (
            f"{key}: the Python text is not the new one"
        )
    added = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        added[lang] = update_table(table, lang, texts)
        if added[lang]:
            write_text(path, dump(table), encoding="utf8", newline="\n")
        if bundles:
            path = ROOT / f"android/web/public/i18n/{lang}.json"
            bundle = json.loads(path.read_text(encoding="utf8"))
            if update_table(bundle["ui"], lang, texts):
                write_text(
                    path,
                    json.dumps(bundle, ensure_ascii=False, separators=(",", ":")),
                    encoding="utf8",
                    newline="\n",
                )
    path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(path.read_text(encoding="utf8"))
    catalog = update_catalog(rows, texts)
    if catalog:
        write_text(path, dump(rows), encoding="utf8", newline="\n")
    print("added", added, "catalog rows", catalog)


if __name__ == "__main__":
    main(bundles="--bundles" in sys.argv)

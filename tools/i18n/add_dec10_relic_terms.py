"""The user's Dec 10 fused relic pick (relics_dec10.py): name and text in de, es, fr, it, ja, ko, pt, zh and ar, plus the
catalog rows. The English keys are read from relics_dec10.py, so they always match the game's text. Wording follows the
pieces' existing translations (Ominous Clock, Fire Extinguisher). Never overwrites an existing translation."""
import json, re, runpy, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
runpy.run_path(str(ROOT / 'tools/safe_write.py'))['install']()
import relics_dec10
LANGS = ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh', 'ar']
NAME = {k: n for k, n, *_ in relics_dec10.FUSED}
TEXT = {k: t for k, _, t, *_ in relics_dec10.FUSED}
BY_KEY = {
 'doomsday_clock': (
  ('Weltuntergangsuhr', 'Reloj del Juicio Final', "Horloge de l'Apocalypse", 'Orologio del Giorno del Giudizio', '終末の時計', '종말의 시계',
   'Relógio do Juízo Final', '末日之钟', 'ساعة يوم القيامة'),
  ('Zu Beginn der Standby Phase deines Gegners: Füge ihm 300 Schaden zu. Jedes Mal, wenn dieser Effekt Schaden zufügt, erhöht sich der Schaden, den er während dieses Duells zufügt, um 100. Einmal pro Spielzug, wenn du zum ersten Mal Effektschaden erhalten würdest, erhältst du stattdessen keinen Schaden, und der nächste Schaden, den dieser Effekt zufügt, erhöht sich um diesen Betrag.',
   'Al principio de la Standby Phase de tu adversario, inflígele 300 puntos de daño. Cada vez que este efecto inflija daño, el daño que inflige durante este Duelo aumenta en 100. Una vez por turno, la primera vez que fueras a recibir daño de efecto, en su lugar no recibes daño, y el siguiente daño que inflija este efecto aumenta en esa cantidad.',
   "Au début de la Standby Phase de votre adversaire, infligez-lui 300 points de dommages. Chaque fois que cet effet inflige des dommages, les dommages qu'il inflige durant ce Duel augmentent de 100. Une fois par tour, la première fois que vous devriez subir des dommages d'effet, vous ne subissez aucun dommage à la place, et les prochains dommages infligés par cet effet augmentent de ce montant.",
   "All'inizio della Standby Phase del tuo avversario, infliggigli 300 danni. Ogni volta che questo effetto infligge danni, i danni che infligge durante questo Duello aumentano di 100. Una volta per turno, la prima volta che dovresti subire danni da effetto, invece non subisci danni, e i prossimi danni inflitti da questo effetto aumentano di quell'ammontare.",
   '相手スタンバイフェイズ開始時に、相手に300ダメージを与える。この効果でダメージを与える度に、このデュエル中にこの効果で与えるダメージは100アップする。1ターンに1度、自分が効果ダメージを受ける最初の場合、代わりにダメージを受けず、次にこの効果で与えるダメージはその数値分アップする。',
   '상대 스탠바이 페이즈 개시시에, 상대에게 300 데미지를 준다. 이 효과로 데미지를 줄 때마다, 이 듀얼 중에 이 효과로 주는 데미지는 100 올라간다. 1턴에 1번, 자신이 처음으로 효과 데미지를 받을 경우, 대신에 데미지를 받지 않고, 다음에 이 효과로 주는 데미지는 그 수치만큼 올라간다.',
   'No começo da Fase de Apoio do seu oponente, cause 300 de dano a ele. Cada vez que este efeito causar dano, o dano que ele causa durante este Duelo aumenta em 100. Uma vez por turno, na primeira vez que você sofreria dano de efeito, em vez disso você não sofre dano, e o próximo dano causado por este efeito aumenta nesse valor.',
   '对方准备阶段开始时，给与对方300伤害。这个效果每次给与伤害，这次决斗中这个效果给与的伤害上升100。1回合1次，自己第一次要受到效果伤害的场合，作为代替不受到伤害，下次这个效果给与的伤害上升那个数值。',
   'في بداية مرحلة الاستعداد لخصمك، ألحق 300 ضرر به. في كل مرة يُلحق فيها هذا التأثير ضررًا، يزداد الضرر الذي يُلحقه خلال هذه المبارزة بمقدار 100. مرة واحدة كل دور، في أول مرة كنت ستتلقى فيها ضرر تأثير، لا تتلقى أي ضرر بدلاً من ذلك، ويزداد الضرر التالي الذي يُلحقه هذا التأثير بذلك المقدار.')),
}
TERMS = {}
for key, (names, texts) in BY_KEY.items():
    TERMS[NAME[key]] = names
    TERMS[TEXT[key]] = texts


def main():
    assert set(BY_KEY) == set(NAME), sorted(set(NAME) ^ set(BY_KEY))
    assert all(len(v) == len(LANGS) for v in TERMS.values())
    for i, lang in enumerate(LANGS):
        path = ROOT / f'data/i18n/ui/{lang}.json'
        table = json.loads(path.read_text(encoding='utf-8-sig'))
        before = len(table)
        for en, values in TERMS.items():
            table.setdefault(en, values[i])
        if len(table) != before:
            path.write_text(json.dumps(table, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
    path = ROOT / 'data/i18n/catalog.json'
    rows = json.loads(path.read_text(encoding='utf-8-sig'))
    have = {(r['group'], r['en']) for r in rows}
    for key in BY_KEY:
        for en, ctx in ((NAME[key], f'relic name ({key})'), (TEXT[key], f'relic effect ({key})')):
            en = re.sub(r'\s+', ' ', en).strip()
            if ('relic', en) not in have:
                rows.append({'group': 'relic', 'en': en, 'kind': 'exact', 'ctx': ctx})
    path.write_text(json.dumps(rows, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')


if __name__ == '__main__':
    main()

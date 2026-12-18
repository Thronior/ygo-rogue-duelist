"""Shadow Betting's Destiny Duel button and ready bar and the upgrades (money) button (user, 2026-11-30: "Add a destiny duel
button (Capital D as icon) next to the time wizard button", "a large red bar on the center of your screen that asks if you're
ready for a destiny duel with a yes or no option", "make the upgrade menu collapsible with a money icon in the bottom right
of the screen. Make the tutorial explain how to open it"), in the 8 game languages. Yes, No, Next, Got it and Destiny Duel(s)
already exist. Names follow add_nov29b_shadow_betting_terms.py (Schicksalsduell, Zeitzauberer...). Existing translations are
never overwritten. Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Ready for a Destiny Duel?": (
        "Bereit für ein Schicksalsduell?",
        "¿Listo para un Duelo del Destino?",
        "Prêt pour un Duel du Destin ?",
        "Pronto per un Duello del Destino?",
        "Pronto para um Duelo do Destino?",
        "運命のデュエルの準備はいい？",
        "운명의 듀얼을 할 준비가 됐나요?",
        "准备好命运决斗了吗？",
    ),
    "Upgrades": (
        "Upgrades",
        "Mejoras",
        "Améliorations",
        "Potenziamenti",
        "Melhorias",
        "アップグレード",
        "업그레이드",
        "升级",
    ),
    "You can afford an upgrade. Tap the money button to open the upgrades.": (
        "Du kannst dir ein Upgrade leisten. Tippe auf den Geld-Knopf, um die Upgrades zu öffnen.",
        "Puedes pagar una mejora. Toca el botón del dinero para abrir las mejoras.",
        "Vous pouvez vous offrir une amélioration. Touchez le bouton de l'argent pour ouvrir les améliorations.",
        "Puoi permetterti un potenziamento. Tocca il pulsante del denaro per aprire i potenziamenti.",
        "Você pode comprar uma melhoria. Toque no botão do dinheiro para abrir as melhorias.",
        "強化を買えるよ。お金のボタンをタップしてアップグレードを開こう。",
        "업그레이드를 살 수 있습니다. 돈 버튼을 탭해 업그레이드를 여세요.",
        "你可以购买升级了。点击金钱按钮打开升级。",
    ),
    "Tap the money button at the bottom right to open or close the upgrades.": (
        "Tippe unten rechts auf den Geld-Knopf, um die Upgrades zu öffnen oder zu schließen.",
        "Toca el botón del dinero abajo a la derecha para abrir o cerrar las mejoras.",
        "Touchez le bouton de l'argent en bas à droite pour ouvrir ou fermer les améliorations.",
        "Tocca il pulsante del denaro in basso a destra per aprire o chiudere i potenziamenti.",
        "Toque no botão do dinheiro no canto inferior direito para abrir ou fechar as melhorias.",
        "右下のお金のボタンをタップすると、アップグレードを開いたり閉じたりできます。",
        "오른쪽 아래의 돈 버튼을 탭하면 업그레이드를 열고 닫을 수 있습니다.",
        "点击右下角的金钱按钮可打开或关闭升级。",
    ),
    "All the upgrades you can buy are in there.": (
        "Dort findest du alle Upgrades, die du kaufen kannst.",
        "Ahí están todas las mejoras que puedes comprar.",
        "Toutes les améliorations à acheter s'y trouvent.",
        "Lì trovi tutti i potenziamenti che puoi comprare.",
        "Todas as melhorias que você pode comprar ficam ali.",
        "購入できるアップグレードはすべてそこにあります。",
        "구매할 수 있는 업그레이드가 모두 그곳에 있습니다.",
        "所有可购买的升级都在那里。",
    ),
    "Now and then a big red bar asks if you are ready for a Destiny Duel.": (
        "Ab und zu fragt dich ein großer roter Balken, ob du bereit für ein Schicksalsduell bist.",
        "De vez en cuando, una gran barra roja te pregunta si estás listo para un Duelo del Destino.",
        "De temps en temps, une grande barre rouge vous demande si vous êtes prêt pour un Duel du Destin.",
        "Ogni tanto una grande barra rossa ti chiede se sei pronto per un Duello del Destino.",
        "De vez em quando, uma grande barra vermelha pergunta se você está pronto para um Duelo do Destino.",
        "ときどき大きな赤いバーが、運命のデュエルの準備はいいか聞いてきます。",
        "가끔 큰 빨간 막대가 운명의 듀얼을 할 준비가 됐는지 묻습니다.",
        "有时会出现一条红色大横幅，询问你是否准备好命运决斗。",
    ),
    "Yes starts it at once and pauses everything else. No keeps it waiting, and the game goes on.": (
        "Ja startet es sofort und pausiert alles andere. Nein lässt es warten, und das Spiel geht weiter.",
        "Sí lo empieza al instante y pausa todo lo demás. No lo deja en espera y el juego continúa.",
        "Oui le lance aussitôt et met tout le reste en pause. Non le met en attente, et la partie continue.",
        "Sì lo avvia subito e mette in pausa tutto il resto. No lo lascia in attesa e il gioco continua.",
        "Sim começa na hora e pausa todo o resto. Não deixa o duelo esperando, e o jogo continua.",
        "「はい」ですぐに始まり、ほかはすべて一時停止します。「いいえ」なら待機したまま、ゲームは続きます。",
        "예를 누르면 바로 시작하고 나머지는 모두 멈춥니다. 아니요를 누르면 대기 상태로 남고 게임은 계속됩니다.",
        "选“是”会立即开始并暂停其他一切。选“否”则让它等待，游戏继续进行。",
    ),
    "A waiting Destiny Duel lights up the D button next to the Time Wizard. Tap it when you are ready.": (
        "Ein wartendes Schicksalsduell lässt den D-Knopf neben dem Zeitzauberer leuchten. Tippe darauf, wenn du bereit bist.",
        "Un Duelo del Destino en espera ilumina el botón D junto al Mago del Tiempo. Tócalo cuando estés listo.",
        "Un Duel du Destin en attente allume le bouton D à côté du Magicien du Temps. Touchez-le quand vous êtes prêt.",
        "Un Duello del Destino in attesa illumina il pulsante D accanto al Mago del Tempo. Toccalo quando sei pronto.",
        "Um Duelo do Destino em espera acende o botão D ao lado do Mago do Tempo. Toque nele quando estiver pronto.",
        "待機中の運命のデュエルがあると、時の魔術師の隣のDボタンが光ります。準備ができたらタップしてください。",
        "대기 중인 운명의 듀얼이 있으면 시간의 마술사 옆 D 버튼이 빛납니다. 준비되면 탭하세요.",
        "有等待中的命运决斗时，时间魔术师旁的D按钮会亮起。准备好后点击它。",
    ),
    "You can turn Destiny Duels off in Settings.": (
        "In den Einstellungen kannst du Schicksalsduelle ausschalten.",
        "Puedes desactivar los Duelos del Destino en Ajustes.",
        "Vous pouvez désactiver les Duels du Destin dans les Paramètres.",
        "Puoi disattivare i Duelli del Destino nelle Impostazioni.",
        "Você pode desativar os Duelos do Destino nas Configurações.",
        "運命のデュエルは設定でオフにできます。",
        "운명의 듀얼은 설정에서 끌 수 있습니다.",
        "可以在设置中关闭命运决斗。",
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
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": "Shadow Betting Destiny Duel button and upgrades button, 2026-11-30",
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

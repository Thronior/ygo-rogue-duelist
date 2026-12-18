"""Discord 2026-12-01 (NickDemon): cloud save on two devices. When this device's save and the cloud save both changed, the
start asks which one to keep (cloud-save-ui.js cloudSyncMarkup); the replaced save stays on the device and Settings can
bring it back. Existing translations are never overwritten. Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
CTX = "cloud-save-ui.js cloud save and this device differ (2026-12-01)"
# (English, kind, de, es, fr, it, pt, ja, ko, zh)
TERMS = [
    (
        "Your cloud save and this device's save are different.",
        "exact",
        "Dein Cloud-Speicherstand und der Spielstand auf diesem Gerät sind verschieden.",
        "Tu guardado en la nube y el de este dispositivo son distintos.",
        "Ta sauvegarde cloud et celle de cet appareil sont différentes.",
        "Il tuo salvataggio cloud e quello di questo dispositivo sono diversi.",
        "Seu salvamento na nuvem e o deste dispositivo são diferentes.",
        "クラウドセーブとこの端末のセーブデータが一致しません。",
        "클라우드 저장과 이 기기의 저장 데이터가 서로 다릅니다.",
        "你的云存档与此设备上的存档不一致。",
    ),
    (
        "Both changed since they last matched. Choose the save to keep; the other one is kept on this device as a backup.",
        "exact",
        "Beide haben sich seit dem letzten Abgleich geändert. Wähle den Spielstand, den du behalten willst; der andere bleibt als Sicherung auf diesem Gerät.",
        "Ambos cambiaron desde la última vez que coincidieron. Elige cuál conservar; el otro se guarda en este dispositivo como copia de seguridad.",
        "Les deux ont changé depuis leur dernière correspondance. Choisis la sauvegarde à garder ; l'autre est conservée sur cet appareil comme copie de secours.",
        "Entrambi sono cambiati dall'ultima volta che coincidevano. Scegli il salvataggio da tenere; l'altro resta su questo dispositivo come backup.",
        "Os dois mudaram desde a última vez que coincidiram. Escolha qual manter; o outro fica neste dispositivo como backup.",
        "前回一致してから両方とも変更されています。残すセーブデータを選んでください。もう一方はバックアップとしてこの端末に保存されます。",
        "마지막으로 일치한 뒤 양쪽 모두 바뀌었습니다. 남길 저장 데이터를 고르세요. 나머지는 이 기기에 백업으로 보관됩니다.",
        "两者在上次一致后都有变化。请选择要保留的存档；另一个会作为备份保存在此设备上。",
    ),
    (
        "This device",
        "exact",
        "Dieses Gerät",
        "Este dispositivo",
        "Cet appareil",
        "Questo dispositivo",
        "Este dispositivo",
        "この端末",
        "이 기기",
        "此设备",
    ),
    (
        "A run in progress",
        "exact",
        "Ein laufender Durchlauf",
        "Una partida en curso",
        "Une partie en cours",
        "Una run in corso",
        "Uma run em andamento",
        "進行中のラン",
        "진행 중인 런",
        "一局进行中的流程",
    ),
    (
        "Use cloud save",
        "exact",
        "Cloud-Speicherstand verwenden",
        "Usar el guardado en la nube",
        "Utiliser la sauvegarde cloud",
        "Usa il salvataggio cloud",
        "Usar o salvamento na nuvem",
        "クラウドセーブを使う",
        "클라우드 저장 사용",
        "使用云存档",
    ),
    (
        "Keep this device's save",
        "exact",
        "Spielstand dieses Geräts behalten",
        "Conservar el de este dispositivo",
        "Garder la sauvegarde de cet appareil",
        "Tieni il salvataggio di questo dispositivo",
        "Manter o salvamento deste dispositivo",
        "この端末のセーブデータを残す",
        "이 기기의 저장 데이터 유지",
        "保留此设备的存档",
    ),
    (
        "Bring back the replaced save",
        "exact",
        "Ersetzten Spielstand zurückholen",
        "Recuperar el guardado reemplazado",
        "Récupérer la sauvegarde remplacée",
        "Recupera il salvataggio sostituito",
        "Recuperar o salvamento substituído",
        "置き換えたセーブデータを戻す",
        "교체된 저장 데이터 되돌리기",
        "找回被替换的存档",
    ),
    (
        "The replaced save from",
        "exact",
        "Der ersetzte Spielstand vom",
        "El guardado reemplazado de",
        "La sauvegarde remplacée du",
        "Il salvataggio sostituito del",
        "O salvamento substituído de",
        "置き換えたセーブデータ：",
        "교체된 저장 데이터:",
        "被替换的存档，时间：",
    ),
    (
        "Restoring replaces the progress on this device with it, and the next upload sends it to your cloud save.",
        "exact",
        "Beim Wiederherstellen ersetzt er den Fortschritt auf diesem Gerät, und die nächste Sicherung schickt ihn in deinen Cloud-Speicherstand.",
        "Al restaurarlo, sustituye el progreso de este dispositivo y la próxima subida lo envía a tu guardado en la nube.",
        "La restaurer remplace la progression de cet appareil, et le prochain envoi la place dans ta sauvegarde cloud.",
        "Ripristinandolo sostituisce i progressi su questo dispositivo, e il prossimo caricamento lo invia al tuo salvataggio cloud.",
        "Restaurar substitui o progresso deste dispositivo, e o próximo envio o manda para o seu salvamento na nuvem.",
        "復元するとこの端末の進行状況が置き換わり、次のアップロードでクラウドセーブにも送られます。",
        "복원하면 이 기기의 진행 상황이 대체되고, 다음 업로드 때 클라우드 저장으로 보내집니다.",
        "恢复后会替换此设备上的进度，下次上传时会发送到你的云存档。",
    ),
    (
        "No replaced save is kept on this device.",
        "exact",
        "Auf diesem Gerät ist kein ersetzter Spielstand gespeichert.",
        "Este dispositivo no guarda ningún guardado reemplazado.",
        "Aucune sauvegarde remplacée n'est conservée sur cet appareil.",
        "Su questo dispositivo non è conservato alcun salvataggio sostituito.",
        "Nenhum salvamento substituído está guardado neste dispositivo.",
        "この端末に置き換えたセーブデータはありません。",
        "이 기기에 보관된 교체된 저장 데이터가 없습니다.",
        "此设备上没有保存被替换的存档。",
    ),
    (
        "Last saved: {0}",
        "pattern",
        "Zuletzt gespeichert: {0}",
        "Último guardado: {0}",
        "Dernier enregistrement : {0}",
        "Ultimo salvataggio: {0}",
        "Último salvamento: {0}",
        "最終保存：{0}",
        "마지막 저장: {0}",
        "上次保存：{0}",
    ),
    (
        "Duelists unlocked: {0}",
        "pattern",
        "Freigeschaltete Duellanten: {0}",
        "Duelistas desbloqueados: {0}",
        "Duellistes débloqués : {0}",
        "Duellanti sbloccati: {0}",
        "Duelistas desbloqueados: {0}",
        "解放したデュエリスト：{0}",
        "해금한 듀얼리스트: {0}",
        "已解锁决斗者：{0}",
    ),
    (
        "Achievements: {0}",
        "pattern",
        "Erfolge: {0}",
        "Logros: {0}",
        "Succès : {0}",
        "Obiettivi: {0}",
        "Conquistas: {0}",
        "実績：{0}",
        "업적: {0}",
        "成就：{0}",
    ),
    (
        "Wins: {0}",
        "pattern",
        "Siege: {0}",
        "Victorias: {0}",
        "Victoires : {0}",
        "Vittorie: {0}",
        "Vitórias: {0}",
        "勝利数：{0}",
        "승리: {0}",
        "胜利：{0}",
    ),
    (
        "Shadow Betting coins: {0}",
        "pattern",
        "Shadow-Betting-Münzen: {0}",
        "Monedas de Shadow Betting: {0}",
        "Pièces de Shadow Betting : {0}",
        "Monete di Shadow Betting: {0}",
        "Moedas do Shadow Betting: {0}",
        "シャドウ・ベッティングのコイン：{0}",
        "섀도 베팅 코인: {0}",
        "暗影赌局金币：{0}",
    ),
    (
        "Saved from: {0}",
        "pattern",
        "Gespeichert von: {0}",
        "Guardado desde: {0}",
        "Enregistrée depuis : {0}",
        "Salvato da: {0}",
        "Salvo de: {0}",
        "保存元：{0}",
        "저장한 곳: {0}",
        "保存自：{0}",
    ),
    (
        "Replaced save kept on this device: {0}",
        "pattern",
        "Ersetzter Spielstand auf diesem Gerät: {0}",
        "Guardado reemplazado en este dispositivo: {0}",
        "Sauvegarde remplacée conservée sur cet appareil : {0}",
        "Salvataggio sostituito conservato su questo dispositivo: {0}",
        "Salvamento substituído guardado neste dispositivo: {0}",
        "この端末に残した置き換え前のセーブデータ：{0}",
        "이 기기에 보관된 교체된 저장 데이터: {0}",
        "此设备保存的被替换存档：{0}",
    ),
]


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
        for en, kind, *values in TERMS:
            if en not in table:
                table[en] = values[index]
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [(en, kind) for en, kind, *_ in TERMS if en not in known]
    for en, kind in fresh:
        rows.append({"group": "ui", "en": en, "kind": kind, "ctx": CTX})
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()

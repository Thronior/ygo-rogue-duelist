"""itch.io, 2026-12-13: a damaged save no longer stops every start; mobile.js says what was repaired once the title
screen is up (SAVE_DAMAGED, RUN_SET_ASIDE, SAVE_FROM_COPY). Words follow the existing Saved Data, cloud save and run
translations. Existing translations are never overwritten. Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
TERMS = {
    "Part of your save could not be read after an interrupted save and was skipped. If progress is missing and you use cloud save, restore it in Settings › Saved Data › Restore from code.": (
        "Ein Teil deines Spielstands konnte nach einem unterbrochenen Speichern nicht gelesen werden und wurde übersprungen. Wenn Fortschritt fehlt und du den Cloud-Speicherstand nutzt, stelle ihn unter Einstellungen › Gespeicherte Daten › Aus Code wiederherstellen wieder her.",
        "Parte de tu progreso guardado no se pudo leer tras un guardado interrumpido y se omitió. Si falta progreso y usas el guardado en la nube, restáuralo en Ajustes › Datos guardados › Restaurar desde código.",
        "Une partie de ta sauvegarde n'a pas pu être lue après une sauvegarde interrompue et a été ignorée. S'il manque de la progression et que tu utilises la sauvegarde cloud, restaure-la dans Paramètres › Données sauvegardées › Restaurer depuis un code.",
        "Una parte del salvataggio non è stata letta dopo un salvataggio interrotto ed è stata saltata. Se mancano progressi e usi il salvataggio cloud, ripristinalo in Impostazioni › Dati salvati › Ripristina da codice.",
        "Parte do seu salvamento não pôde ser lida após um salvamento interrompido e foi ignorada. Se faltar progresso e você usa o salvamento na nuvem, restaure-o em Configurações › Dados Salvos › Restaurar por código.",
        "保存が中断されたため、セーブデータの一部を読み込めず、スキップしました。進行状況が足りず、クラウドセーブを使っている場合は、設定 › セーブデータ › コードから復元 で復元してください。",
        "저장이 중단되어 저장 데이터의 일부를 읽지 못해 건너뛰었습니다. 진행 상황이 빠져 있고 클라우드 저장을 사용 중이라면 설정 › 저장 데이터 › 코드로 복원에서 복원하세요.",
        "由于保存中断，部分存档无法读取，已跳过。如果进度缺失且你使用云存档，请在 设置 › 存档数据 › 用代码恢复 中恢复。",
        "由於儲存中斷，部分存檔無法讀取，已略過。如果進度缺失且你使用雲存檔，請在 設定 › 存檔資料 › 用代碼恢復 中恢復。",
        "تعذّرت قراءة جزء من حفظك بعد حفظ مقطوع، فتم تخطيه. إذا كان هناك تقدّم مفقود وكنت تستخدم حفظ السحابة، فاستعده من الإعدادات › البيانات المحفوظة › استعادة من التعليمات البرمجية.",
    ),
    "Your run in progress could not be read after an interrupted save, so it was set aside. Your profile, unlocks and collection are safe.": (
        "Dein laufender Durchlauf konnte nach einem unterbrochenen Speichern nicht gelesen werden und wurde beiseitegelegt. Dein Profil, deine Freischaltungen und deine Sammlung sind sicher.",
        "Tu partida en curso no se pudo leer tras un guardado interrumpido, así que se apartó. Tu perfil, tus desbloqueos y tu colección están a salvo.",
        "Ta partie en cours n'a pas pu être lue après une sauvegarde interrompue, elle a donc été mise de côté. Ton profil, tes déblocages et ta collection sont en sécurité.",
        "La partita in corso non è stata letta dopo un salvataggio interrotto, quindi è stata messa da parte. Profilo, sblocchi e collezione sono al sicuro.",
        "Sua jornada em andamento não pôde ser lida após um salvamento interrompido, então foi deixada de lado. Seu perfil, desbloqueios e coleção estão seguros.",
        "保存が中断されたため、進行中のランを読み込めず、別に保管しました。プロフィール、解放したもの、コレクションは無事です。",
        "저장이 중단되어 진행 중인 런을 읽지 못해 따로 보관했습니다. 프로필, 해금 항목과 컬렉션은 안전합니다.",
        "由于保存中断，进行中的冒险无法读取，已另行保存。你的档案、解锁内容和收藏都安然无恙。",
        "由於儲存中斷，進行中的冒險無法讀取，已另行保存。你的檔案、解鎖內容與收藏都安然無恙。",
        "تعذّرت قراءة الجري قيد التقدم بعد حفظ مقطوع، فتم وضعه جانبًا. ملفك الشخصي وما فتحته ومقتنياتك في أمان.",
    ),
    "Your latest save could not be read, so the last good copy kept on this device was loaded.": (
        "Dein neuester Spielstand konnte nicht gelesen werden, deshalb wurde die letzte gute Kopie auf diesem Gerät geladen.",
        "No se pudo leer tu último guardado, así que se cargó la última copia buena guardada en este dispositivo.",
        "Ta dernière sauvegarde n'a pas pu être lue, la dernière copie valide gardée sur cet appareil a donc été chargée.",
        "Impossibile leggere l'ultimo salvataggio, quindi è stata caricata l'ultima copia valida conservata su questo dispositivo.",
        "Não foi possível ler seu último salvamento, então a última cópia boa guardada neste dispositivo foi carregada.",
        "最新のセーブデータを読み込めなかったため、この端末に保管していた最後の正常なコピーを読み込みました。",
        "최신 저장 데이터를 읽지 못해 이 기기에 보관된 마지막 정상 사본을 불러왔습니다.",
        "无法读取最新存档，已载入此设备上保存的最后一份完好副本。",
        "無法讀取最新存檔，已載入這台裝置上保存的最後一份完好副本。",
        "تعذّرت قراءة آخر حفظ لك، لذا تم تحميل آخر نسخة سليمة محفوظة على هذا الجهاز.",
    ),
}
CTX = "mobile.js boot notices after a damaged save (itch.io, 2026-12-13)"


def ui_text(text, lang):
    """data/i18n/ui/<lang>.json text with the terms added (format as the other add_* scripts write it)."""
    table = json.loads(text)
    for key, values in TERMS.items():
        table.setdefault(key, values[LANGS.index(lang)])
    return json.dumps(table, ensure_ascii=False, indent=1) + "\n"


def catalog_text(text):
    catalog = json.loads(text)
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
    for key in TERMS:
        if key not in known:
            rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX})
    return json.dumps(catalog, ensure_ascii=False, indent=1) + "\n"


def bundle_text(text, lang):
    """android/web/public/i18n/<lang>.json (tools/i18n/build_bundles.py format) with the terms in its ui table."""
    bundle = json.loads(text)
    for key, values in TERMS.items():
        bundle["ui"].setdefault(key, values[LANGS.index(lang)])
    return json.dumps(bundle, ensure_ascii=False, separators=(",", ":"))


def main():
    for lang in LANGS:
        for path, fn in (
            (ROOT / f"data/i18n/ui/{lang}.json", lambda t: ui_text(t, lang)),
            (
                ROOT / f"android/web/public/i18n/{lang}.json",
                lambda t: bundle_text(t, lang),
            ),
        ):
            old = path.read_bytes().decode("utf8")
            new = fn(old)
            if new != old:
                path.write_bytes(new.encode("utf8"))
    path = ROOT / "data/i18n/catalog.json"
    old = path.read_bytes().decode("utf8")
    new = catalog_text(old)
    if new != old:
        path.write_bytes(new.encode("utf8"))
    print("added", len(TERMS), "terms in", len(LANGS), "languages")


if __name__ == "__main__":
    main()

# -*- coding: utf-8 -*-
"""生成繁体（zh-TW）提示词包 + 技能名/说明的多语言词条。

为什么要有这个脚本
------------------
提示词资产（21 条内置技能 / 15 组控件字典 / 增强放大指令）整块内联在
server.py 的 PROMPT_PACK_JSON 里，前端启动时通过 /api/prompt-pack 同步取一次。
繁体用户要看繁体，但这份包不能在前端转 —— 前端没有简繁转换能力；
也不能在运行时转 —— 打包环境（build/py312）里没有 opencc。
所以在构建期转好，产物落成两个静态文件随包分发：

  proto/pack-zh-TW.json   整包繁体版（结构与简体版完全一致，只是值不同）
  proto/pack-i18n.json    技能名 / 说明的 8 语言词条

转换铁律（改错了会静默出错，不是报错）
--------------------------------------
1. 只转「值」，绝不转「键」。
   STRUCT 的键是中文（任务 / 指令 / 光照调整…），前端硬编码 preset["指令"] 取值，
   键一转繁体，整片结构化提示词取空。
2. 标识符字段不转：v / id / k / ic / group / ph / grp。
   控件靠 v 匹配（"predawn"），翻了就没有选项能选中。
3. styleRules[].re 是正则，转成简繁双匹配：
   用户输入可能是简体也可能是繁体，两边都得命中。

用法：python tools/gen_pack_i18n.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "proto" / "server.py"
OUT_TW = ROOT / "proto" / "pack-zh-TW.json"
OUT_I18N = ROOT / "proto" / "pack-i18n.json"

# 标识符字段：这些字段的值是程序用来匹配的 key，不是给人看的文字
ID_FIELDS = {"v", "id", "k", "ic", "group", "ph", "grp"}

CJK = re.compile(r"[\u4e00-\u9fff]")


def load_pack() -> dict:
    """从 server.py 里抠出 PROMPT_PACK_JSON（它是被三引号包裹的裸 JSON）。"""
    src = SERVER.read_text(encoding="utf-8")
    marker = 'PROMPT_PACK_JSON = r"""'
    i = src.find(marker)
    if i < 0:
        raise SystemExit("server.py 里找不到 PROMPT_PACK_JSON")
    i += len(marker)
    j = src.find('"""', i)
    if j < 0:
        raise SystemExit("PROMPT_PACK_JSON 没有闭合")
    return json.loads(src[i:j])


def convert_tree(node, cc, path=""):
    """递归转换：只转值，不转键；标识符字段与正则字段特殊处理。"""
    if isinstance(node, dict):
        out = {}
        for k, v in node.items():
            sub = path + "." + k
            if k in ID_FIELDS:
                out[k] = v                      # 标识符原样保留
            elif k == "re" and isinstance(v, str):
                out[k] = dual_regex(v, cc)      # 正则做简繁双匹配
            else:
                out[k] = convert_tree(v, cc, sub)
        return out
    if isinstance(node, list):
        return [convert_tree(x, cc, "%s[%d]" % (path, n)) for n, x in enumerate(node)]
    if isinstance(node, str):
        return cc.convert(node)
    return node


def dual_regex(re_src: str, cc) -> str:
    """把正则里的中文分支扩成「简体|繁体」，英文分支不动。

    原文形如 (现代自然|现代风格|modern\\s*natural)，转繁体后并回去：
    (现代自然|现代风格|modern\\s*natural|現代自然|現代風格|modern\\s*natural)
    重复的分支去重，避免正则无意义膨胀。
    """
    if not CJK.search(re_src):
        return re_src
    tw = cc.convert(re_src)
    if tw == re_src:
        return re_src
    # 剥掉最外层括号，把两边的分支合并去重
    inner = re_src
    if inner.startswith("(") and inner.endswith(")"):
        inner = inner[1:-1]
    tw_inner = tw
    if tw_inner.startswith("(") and tw_inner.endswith(")"):
        tw_inner = tw_inner[1:-1]
    parts, seen = [], set()
    for chunk in inner.split("|") + tw_inner.split("|"):
        if chunk and chunk not in seen:
            seen.add(chunk)
            parts.append(chunk)
    return "(" + "|".join(parts) + ")"


# ---------------------------------------------------------------------------
# 技能名 / 说明的翻译（zh-CN / zh-TW 由 opencc 转，其余 6 语言人工翻译）
# 只翻 name 和 desc；指令正文、参数、选项一律保持中文原文（繁体由上面的整包转换负责）
# ---------------------------------------------------------------------------
SKILL_TEXT = {
    "bi-night": {
        "en-US": ("Night Conversion", "Day to night; keeps structure and camera, warm lights on"),
        "ja-JP": ("夜景変換", "昼景を夜景に。構造とカメラ位置を保ち、暖色の灯りを点灯"),
        "ko-KR": ("야경 변환", "주간 장면을 야간으로. 구조와 카메라 위치 유지, 따뜻한 조명 점등"),
        "fr-FR": ("Conversion nocturne", "Du jour à la nuit ; structure et cadrage conservés, lumières chaudes allumées"),
        "de-DE": ("Nachtumwandlung", "Tag zu Nacht; Struktur und Kamera bleiben, warmes Licht an"),
        "es-ES": ("Conversión nocturna", "De día a noche; se conservan estructura y encuadre, luces cálidas encendidas"),
    },
    "bi-blue": {
        "en-US": ("Blue Hour", "20 minutes after sunset: cool skylight with warm lamps"),
        "ja-JP": ("ブルーアワー", "日没後20分。冷たい天空光に暖色の灯り"),
        "ko-KR": ("블루 아워", "일몰 후 20분. 차가운 하늘빛과 따뜻한 조명"),
        "fr-FR": ("Heure bleue", "20 minutes après le coucher du soleil : ciel froid et lumières chaudes"),
        "de-DE": ("Blaue Stunde", "20 Minuten nach Sonnenuntergang: kühles Himmelslicht, warme Lampen"),
        "es-ES": ("Hora azul", "20 minutos tras la puesta de sol: cielo frío con luces cálidas"),
    },
    "bi-time": {
        "en-US": ("Time Shift", "Change the time of day; light color and shadows follow"),
        "ja-JP": ("時間帯変更", "時刻を変更。光の色と影も連動"),
        "ko-KR": ("시간대 변경", "시간대 변경. 빛의 색과 그림자가 함께 따라옴"),
        "fr-FR": ("Changement d'heure", "Changez l'heure ; la teinte de la lumière et les ombres suivent"),
        "de-DE": ("Zeitwechsel", "Tageszeit ändern; Lichtfarbe und Schatten folgen"),
        "es-ES": ("Cambio de hora", "Cambia la hora; el color de la luz y las sombras la siguen"),
    },
    "bi-season": {
        "en-US": ("Season Shift", "Swap the season; planting and light color follow"),
        "ja-JP": ("季節変更", "四季を入れ替え。植栽と光の色も連動"),
        "ko-KR": ("계절 변경", "계절 교체. 식재와 빛의 색이 함께 따라옴"),
        "fr-FR": ("Changement de saison", "Changez de saison ; végétation et teinte de lumière suivent"),
        "de-DE": ("Jahreszeitenwechsel", "Jahreszeit tauschen; Bepflanzung und Lichtfarbe folgen"),
        "es-ES": ("Cambio de estación", "Cambia la estación; la vegetación y el color de luz la siguen"),
    },
    "bi-style": {
        "en-US": ("Style Shift", "Photo to hand-drawn illustration; structure and composition stay"),
        "ja-JP": ("画風変更", "写真を手描きイラストに。構造と構図はそのまま"),
        "ko-KR": ("화풍 변경", "사진을 손그림 일러스트로. 구조와 구도는 그대로"),
        "fr-FR": ("Changement de style", "Photo en illustration dessinée ; structure et composition conservées"),
        "de-DE": ("Stilwechsel", "Foto zu Handzeichnung; Struktur und Komposition bleiben"),
        "es-ES": ("Cambio de estilo", "Foto a ilustración dibujada; se conservan estructura y composición"),
    },
    "bi-story": {
        "en-US": ("Storyboard", "Split one image into a grid of shots, multiple framings and angles"),
        "ja-JP": ("絵コンテ", "1枚をグリッドのコマ割りに。多様なショットと角度"),
        "ko-KR": ("스토리보드", "한 장을 격자 컷으로 분할. 다양한 숏과 각도"),
        "fr-FR": ("Storyboard", "Une image en grille de cases : plans et angles multiples"),
        "de-DE": ("Storyboard", "Ein Bild in ein Raster aus Einstellungen, mehrere Ausschnitte und Winkel"),
        "es-ES": ("Storyboard", "Una imagen en cuadrícula de planos, con encuadres y ángulos múltiples"),
    },
    "bi-mat": {
        "en-US": ("Material Swap", "Replace paving in the chosen area only; perspective and joints stay"),
        "ja-JP": ("素材置換", "指定範囲の舗装だけ変更。遠近と目地は保持"),
        "ko-KR": ("재질 교체", "지정 영역의 포장만 교체. 원근과 줄눈은 유지"),
        "fr-FR": ("Remplacement de matériau", "Ne changez que le revêtement de la zone choisie ; perspective et joints conservés"),
        "de-DE": ("Materialtausch", "Nur den Belag im gewählten Bereich tauschen; Perspektive und Fugen bleiben"),
        "es-ES": ("Cambio de material", "Solo cambia el pavimento de la zona elegida; se conservan perspectiva y juntas"),
    },
    "bi-view": {
        "en-US": ("View Switch", "Switch to aerial / eye-level / axonometric; element positions stay"),
        "ja-JP": ("視点切替", "鳥瞰・人視・軸測に変更。要素の位置はそのまま"),
        "ko-KR": ("시점 전환", "조감·눈높이·축측으로 변경. 요소 위치는 그대로"),
        "fr-FR": ("Changement de point de vue", "Vue aérienne / à hauteur d'œil / axonométrique ; les éléments ne bougent pas"),
        "de-DE": ("Perspektivwechsel", "Zu Vogelperspektive / Augenhöhe / Axonometrie; Elementpositionen bleiben"),
        "es-ES": ("Cambio de vista", "A vista aérea / a nivel de ojo / axonométrica; los elementos no se mueven"),
    },
    "bi-hand": {
        "en-US": ("Sketch to Render", "Line art and sketches to photorealistic rendering"),
        "ja-JP": ("手描き→完成図", "線画・スケッチを写真レベルのレンダリングに"),
        "ko-KR": ("손그림→렌더링", "선화·스케치를 사진급 렌더링으로"),
        "fr-FR": ("Croquis en rendu", "Traits et esquisses en rendu photoréaliste"),
        "de-DE": ("Skizze zu Rendering", "Strichzeichnungen und Skizzen zu fotorealistischem Rendering"),
        "es-ES": ("Boceto a render", "Líneas y bocetos a render fotorrealista"),
    },
    "bi-plan": {
        "en-US": ("Plan to Color", "Floor plan to colored analysis diagram, ready for presentation"),
        "ja-JP": ("平面図→カラー図", "平面図をカラー分析図に。プレゼンにそのまま使える"),
        "ko-KR": ("평면도→컬러 도면", "평면도를 컬러 분석도로. 보고서에 바로 사용"),
        "fr-FR": ("Plan en couleur", "Plan en diagramme d'analyse coloré, prêt pour la présentation"),
        "de-DE": ("Grundriss zu Farbplan", "Grundriss in farbiges Analysediagramm, direkt für die Präsentation"),
        "es-ES": ("Plano a color", "Plano a diagrama de análisis en color, listo para presentar"),
    },
    "bi-plant": {
        "en-US": ("Planting Add-on", "Add tree, shrub and groundcover layers without hiding the subject"),
        "ja-JP": ("植栽追加", "高木・低木・地被の階層を補い、主題は隠さない"),
        "ko-KR": ("식재 보완", "교목·관목·지피 층위를 보완하고 주제는 가리지 않음"),
        "fr-FR": ("Ajout de végétation", "Complétez les strates arbres, arbustes et couvre-sol sans masquer le sujet"),
        "de-DE": ("Bepflanzung ergänzen", "Baum-, Strauch- und Staudenschichten ergänzen, ohne das Motiv zu verdecken"),
        "es-ES": ("Añadir vegetación", "Completa estratos de árboles, arbustos y tapizante sin tapar el sujeto"),
    },
    "bi-light": {
        "en-US": ("Light Boost", "Strengthen contrast and texture only; nothing added or removed"),
        "ja-JP": ("光と質感の強化", "明暗と質感だけ強化。物体の増減なし"),
        "ko-KR": ("광影 강화", "명암과 질감만 강화. 물체 증감 없음"),
        "fr-FR": ("Renforcement lumière", "Ne renforcez que le contraste et la matière ; rien n'est ajouté ni retiré"),
        "de-DE": ("Licht verstärken", "Nur Kontrast und Materialwirkung stärken; nichts hinzufügen oder entfernen"),
        "es-ES": ("Realce de luz", "Solo refuerza contraste y textura; no se añade ni se quita nada"),
    },
    "bi-people": {
        "en-US": ("People & Mood", "Add naturally active people at the correct scale"),
        "ja-JP": ("人物の雰囲気", "自然な活動をする人を正しい比率で追加"),
        "ko-KR": ("인물 분위기", "자연스러운 활동 인물을 올바른 비율로 추가"),
        "fr-FR": ("Personnages et ambiance", "Ajoutez des personnes actives et naturelles à la bonne échelle"),
        "de-DE": ("Personen und Atmosphäre", "Natürlich aktive Personen im richtigen Maßstab ergänzen"),
        "es-ES": ("Personas y ambiente", "Añade personas activas y naturales a escala correcta"),
    },
    "bi-sky": {
        "en-US": ("Sky Replacement", "Replace only the sky; light color follows"),
        "ja-JP": ("空の置換", "空だけ差し替え。光の色も合わせる"),
        "ko-KR": ("하늘 교체", "하늘만 교체. 빛의 색도 함께 맞춤"),
        "fr-FR": ("Remplacement du ciel", "Ne changez que le ciel ; la teinte de la lumière suit"),
        "de-DE": ("Himmel ersetzen", "Nur den Himmel tauschen; die Lichtfarbe folgt"),
        "es-ES": ("Cambio de cielo", "Solo cambia el cielo; el color de la luz lo acompaña"),
    },
    "bi-persp": {
        "en-US": ("Perspective Fix", "Straighten verticals and horizontals, correct lens distortion"),
        "ja-JP": ("遠近補正", "垂直線と水平線をまっすぐにし、レンズ歪みを修正"),
        "ko-KR": ("원근 보정", "수직선과 수평선을 바로잡고 렌즈 왜곡 수정"),
        "fr-FR": ("Correction de perspective", "Redressez verticales et horizontales, corrigez la distorsion"),
        "de-DE": ("Perspektivkorrektur", "Lotrechte und Waagerechte begradigen, Linsenverzerrung beheben"),
        "es-ES": ("Corrección de perspectiva", "Endereza verticales y horizontales, corrige la distorsión"),
    },
    "bi-water": {
        "en-US": ("Water Mood", "Reflections, ripples and thin mist on the water"),
        "ja-JP": ("水景の雰囲気", "水面の反射、さざ波、薄霧"),
        "ko-KR": ("수경 분위기", "수면 반사, 잔물결, 옅은 안개"),
        "fr-FR": ("Ambiance aquatique", "Reflets, ondulations et brume légère sur l'eau"),
        "de-DE": ("Wasserstimmung", "Spiegelungen, Wellen und dünner Nebel auf dem Wasser"),
        "es-ES": ("Ambiente acuático", "Reflejos, ondas y bruma fina sobre el agua"),
    },
    "bi-channel": {
        "en-US": ("AI Channel Map", "Flat color zones for selections and masks in post"),
        "ja-JP": ("AI チャンネル図", "ベタ塗りの色分け。後期で選択範囲とマスクを作成"),
        "ko-KR": ("AI 채널 맵", "단색 구획. 후반 작업에서 선택 영역과 마스크 제작"),
        "fr-FR": ("Carte de canaux IA", "Zones de couleur unie pour sélections et masques en post-traitement"),
        "de-DE": ("KI-Kanalbild", "Einfarbige Zonen für Auswahlen und Masken in der Nachbearbeitung"),
        "es-ES": ("Mapa de canales IA", "Zonas de color plano para selecciones y máscaras en posproducción"),
    },
    "r-bldg": {
        "en-US": ("Building Render", "Pick building type + time + weather for a photoreal architectural render"),
        "ja-JP": ("建築レンダリング", "建物タイプ＋時間＋天気を選び、写真レベルの建築表現を出力"),
        "ko-KR": ("건축 렌더링", "건물 유형 + 시간 + 날씨를 골라 사진급 건축 표현 생성"),
        "fr-FR": ("Rendu architectural", "Choisissez type de bâtiment + heure + météo pour un rendu photoréaliste"),
        "de-DE": ("Gebäuderendering", "Gebäudetyp + Zeit + Wetter wählen für ein fotorealistisches Rendering"),
        "es-ES": ("Render arquitectónico", "Elige tipo de edificio + hora + clima para un render fotorrealista"),
    },
    "r-aerial": {
        "en-US": ("Aerial Render", "Fixed bird's-eye view; roads and water kept in place segment by segment"),
        "ja-JP": ("鳥瞰レンダリング", "固定の俯瞰視点。道路と水域は区間ごとに原位置を保持"),
        "ko-KR": ("조감 렌더링", "고정 조감 시점. 도로와 수역은 구간별 원위치 유지"),
        "fr-FR": ("Rendu aérien", "Vue plongeante fixe ; routes et plans d'eau conservés segment par segment"),
        "de-DE": ("Vogelperspektiv-Rendering", "Feste Aufsicht; Straßen und Gewässer abschnittsweise am Platz"),
        "es-ES": ("Render aéreo", "Vista cenital fija; vías y agua se conservan tramo por tramo"),
    },
    "r-land": {
        "en-US": ("Landscape Render", "Pick landscape type + time + weather; planting and paving layers in place"),
        "ja-JP": ("ランドスケープレンダリング", "景観タイプ＋時間＋天気を選択。植栽と舗装の階層を再現"),
        "ko-KR": ("조경 렌더링", "조경 유형 + 시간 + 날씨 선택. 식재와 포장 층위 구현"),
        "fr-FR": ("Rendu paysager", "Choisissez type de paysage + heure + météo ; strates végétales et revêtements en place"),
        "de-DE": ("Landschaftsrendering", "Landschaftstyp + Zeit + Wetter wählen; Bepflanzungs- und Belagsschichten stimmen"),
        "es-ES": ("Render paisajístico", "Elige tipo de paisaje + hora + clima; estratos vegetales y pavimentos en su sitio"),
    },
    "r-hand": {
        "en-US": ("Hand-drawn Render", "12 hand-drawn / illustration styles; structure and composition stay"),
        "ja-JP": ("手描きレンダリング", "12種の手描き・イラスト表現。構造と構図はそのまま"),
        "ko-KR": ("손그림 렌더링", "12가지 손그림·일러스트 표현. 구조와 구도는 그대로"),
        "fr-FR": ("Rendu dessiné", "12 styles de rendu dessiné / illustration ; structure et composition conservées"),
        "de-DE": ("Handzeichnungs-Rendering", "12 Handzeichnungs- und Illustrationsstile; Struktur und Komposition bleiben"),
        "es-ES": ("Render dibujado", "12 estilos de dibujo e ilustración; se conservan estructura y composición"),
    },
}

LANGS = ["zh-CN", "zh-TW", "en-US", "ja-JP", "ko-KR", "fr-FR", "de-DE", "es-ES"]


def main() -> int:
    try:
        from opencc import OpenCC
    except ImportError:
        raise SystemExit(
            "缺少 opencc：先装 opencc-python-reimplemented\n"
            "  python -m pip install opencc-python-reimplemented"
        )

    # s2tw：只转字形，不改用词（软件→軟體 那类台湾用词转换会改动提示词语义，不用）
    cc = OpenCC("s2tw")

    pack = load_pack()

    # ---- 1. 繁体整包 ----
    tw = convert_tree(pack, cc)
    OUT_TW.write_text(
        json.dumps(tw, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # ---- 2. 技能名 / 说明词条 ----
    skills = {s["id"]: s for s in pack["skills"]}
    missing = [sid for sid in skills if sid not in SKILL_TEXT]
    if missing:
        raise SystemExit("这些技能还没有翻译词条：" + ", ".join(missing))
    extra = [sid for sid in SKILL_TEXT if sid not in skills]
    if extra:
        raise SystemExit("词条里的技能 id 在包里不存在：" + ", ".join(extra))

    table = {lang: {} for lang in LANGS}
    for sid, sk in skills.items():
        table["zh-CN"][sid] = {"name": sk["name"], "desc": sk.get("desc", "")}
        table["zh-TW"][sid] = {
            "name": cc.convert(sk["name"]),
            "desc": cc.convert(sk.get("desc", "")),
        }
        for lang, (name, desc) in SKILL_TEXT[sid].items():
            table[lang][sid] = {"name": name, "desc": desc}

    OUT_I18N.write_text(
        json.dumps(table, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # ---- 3. 自检：键不能变、标识符不能变、结构必须同形 ----
    problems = []
    if set(tw.keys()) != set(pack.keys()):
        problems.append("顶层键不一致")
    if len(tw["skills"]) != len(pack["skills"]):
        problems.append("技能条数不一致")
    for a, b in zip(pack["skills"], tw["skills"]):
        if a["id"] != b["id"]:
            problems.append("技能 id 被改动：%s" % a["id"])
        if set(a.keys()) != set(b.keys()):
            problems.append("技能字段不一致：%s" % a["id"])
    for k in pack["arco"]["STRUCT"]:
        if k not in tw["arco"]["STRUCT"]:
            problems.append("STRUCT 键丢失：%s" % k)
    for k, v in pack["arco"]["STRUCT"].items():
        if set(v.keys()) != set(tw["arco"]["STRUCT"][k].keys()):
            problems.append("STRUCT[%s] 子键不一致" % k)
    for k, v in pack["arco"]["CONTROLS"].items():
        av = [x["v"] for x in v]
        bv = [x["v"] for x in tw["arco"]["CONTROLS"][k]]
        if av != bv:
            problems.append("CONTROLS[%s] 的 v 被改动" % k)
    for a, b in zip(pack["arco"]["RULES"]["styleRules"],
                    tw["arco"]["RULES"]["styleRules"]):
        if a["id"] != b["id"]:
            problems.append("styleRules id 被改动")

    if problems:
        print("[gen_pack_i18n] 自检未通过：", file=sys.stderr)
        for p in problems:
            print("  - " + p, file=sys.stderr)
        return 1

    print("[gen_pack_i18n] 繁体包  -> %s (%d 字节)" % (OUT_TW.name, OUT_TW.stat().st_size))
    print("[gen_pack_i18n] 技能词条 -> %s (%d 字节)" % (OUT_I18N.name, OUT_I18N.stat().st_size))
    print("[gen_pack_i18n] 自检通过：键未改动、标识符未改动、结构同形")
    return 0


if __name__ == "__main__":
    sys.exit(main())

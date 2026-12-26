/* 实验区多语言（v3.12.11）
   实验区是独立页面，不继承主程序的 I18N，所以这里带一份精简字典。
   语言读主程序同一个 key（snc.lang），两边切换保持一致。
   原则同主程序：查不到就显示原文，绝不留空。 */
(function(){
  var I18N = {
    "zh-CN": {
      "lab.title":"实验 · 节点工作流","lab.back":"← 返回画布","lab.tag":"实验",
      "lab.sub":"节点工作流","lab.untitled":"未命名画布","lab.projects":"实验项目",
      "lab.newProj":"＋ 新建项目","lab.projNote":"每个项目独立存档，和主画布的画布列表互不影响",
      "lab.statZero":"0 节点 · 0 连线","lab.undo":"撤销","lab.redo":"重做","lab.fit":"适应",
      "lab.skin":"皮肤","lab.lib":"节点库","lab.empty":"空白画布",
      "lab.emptyHint":"双击空白处搜工具 · 或从左栏点一个节点加进来",
      "lab.ungroup":"取消分组","lab.props":"属性","lab.tasks":"任务",
      "lab.noTasks":"还没有任务","lab.tryGen":"在节点上点「生成」试试",
      "lab.foot":"实验功能 · 参数与结果都存在本机 · 生成为真实调用，会消耗对应模型的额度",
      "lab.loading":"模型清单：加载中…",
      "lab.noTasksHtml":"还没有任务<br>在节点上点「生成」试试",
      "lab.searchPh":"搜索节点工具…","lab.palPh":"输入工具名称，按回车添加…","lab.group1":"分组 1",
      "lab.projTip":"切换 / 新建 / 删除实验项目","lab.foldTip":"折叠节点库",
      "lab.skinTip":"切换冰雾深海明暗模式（深海夜蓝 / 冰雾浅色）",
      "lab.frostDark":"宵 · 深海","lab.frostLight":"昼 · 冰雾",
      "lab.frostDarkToast":"冰雾深海 · 深海夜蓝","lab.frostLightToast":"冰雾深海 · 冰雾浅色"
    },
    "zh-TW": {
      "lab.title":"實驗 · 節點工作流","lab.back":"← 返回畫布","lab.tag":"實驗",
      "lab.sub":"節點工作流","lab.untitled":"未命名畫布","lab.projects":"實驗專案",
      "lab.newProj":"＋ 新建專案","lab.projNote":"每個專案獨立存檔，和主畫布的畫布列表互不影響",
      "lab.statZero":"0 節點 · 0 連線","lab.undo":"復原","lab.redo":"重做","lab.fit":"適應",
      "lab.skin":"皮膚","lab.lib":"節點庫","lab.empty":"空白畫布",
      "lab.emptyHint":"雙擊空白處搜工具 · 或從左欄點一個節點加進來",
      "lab.ungroup":"取消分組","lab.props":"屬性","lab.tasks":"任務",
      "lab.noTasks":"還沒有任務","lab.tryGen":"在節點上點「生成」試試",
      "lab.foot":"實驗功能 · 參數與結果都存在本機 · 生成為真實調用，會消耗對應模型的額度",
      "lab.loading":"模型清單：載入中…",
      "lab.noTasksHtml": "還沒有任務<br>在節點上點「生成」試試",
      "lab.searchPh":"搜尋節點工具…","lab.palPh":"輸入工具名稱，按 Enter 新增…","lab.group1":"分組 1",
      "lab.projTip":"切換 / 新建 / 刪除實驗專案","lab.foldTip":"折疊節點庫",
      "lab.skinTip":"切換冰霧深海明暗模式（深海夜藍 / 冰霧淺色）",
      "lab.frostDark":"宵 · 深海","lab.frostLight":"晝 · 冰霧",
      "lab.frostDarkToast":"冰霧深海 · 深海夜藍","lab.frostLightToast":"冰霧深海 · 冰霧淺色"
    },
    "en-US": {
      "lab.title":"Lab · Node workflow","lab.back":"← Back to canvas","lab.tag":"Lab",
      "lab.sub":"Node workflow","lab.untitled":"Untitled canvas","lab.projects":"Lab projects",
      "lab.newProj":"＋ New project","lab.projNote":"Each project saves separately, independent of the main canvas list",
      "lab.statZero":"0 nodes · 0 links","lab.undo":"Undo","lab.redo":"Redo","lab.fit":"Fit",
      "lab.skin":"Skin","lab.lib":"Node library","lab.empty":"Empty canvas",
      "lab.emptyHint":"Double-click empty space to search tools · or pick a node on the left",
      "lab.ungroup":"Ungroup","lab.props":"Properties","lab.tasks":"Tasks",
      "lab.noTasks":"No tasks yet","lab.tryGen":"Hit “Generate” on a node to try",
      "lab.foot":"Experimental · parameters and results stay on this machine · generation is real and consumes credits",
      "lab.loading":"Model list: loading…",
      "lab.noTasksHtml": "No tasks yet<br>Hit “Generate” on a node to try",
      "lab.searchPh":"Search tools…","lab.palPh":"Type tool name, press Enter…","lab.group1":"Group 1",
      "lab.projTip":"Switch / create / delete lab projects","lab.foldTip":"Toggle node library",
      "lab.skinTip":"Toggle Frost & Abyss (Abyss Dark / Frost Light)",
      "lab.frostDark":"Abyss","lab.frostLight":"Frost",
      "lab.frostDarkToast":"Frost & Abyss · Abyss Dark","lab.frostLightToast":"Frost & Abyss · Frost Light"
    },
    "ja-JP": {
      "lab.title":"実験 · ノードワークフロー","lab.back":"← キャンバスに戻る","lab.tag":"実験",
      "lab.sub":"ノードワークフロー","lab.untitled":"無題のキャンバス","lab.projects":"実験プロジェクト",
      "lab.newProj":"＋ 新規プロジェクト","lab.projNote":"プロジェクトごとに個別保存。メインのキャンバス一覧とは独立",
      "lab.statZero":"0 ノード · 0 接続","lab.undo":"元に戻す","lab.redo":"やり直し","lab.fit":"フィット",
      "lab.skin":"スキン","lab.lib":"ノードライブラリ","lab.empty":"空白のキャンバス",
      "lab.emptyHint":"空白をダブルクリックでツール検索 · 左からノードを追加",
      "lab.ungroup":"グループ解除","lab.props":"プロパティ","lab.tasks":"タスク",
      "lab.noTasks":"タスクはまだありません","lab.tryGen":"ノードの「生成」を押してみてください",
      "lab.foot":"実験機能 · パラメータと結果はローカル保存 · 生成は実際の呼び出しでクレジットを消費します",
      "lab.loading":"モデル一覧：読み込み中…",
      "lab.noTasksHtml": "タスクはまだありません<br>ノードの「生成」を押してみてください"
    },
    "ko-KR": {
      "lab.title":"실험 · 노드 워크플로","lab.back":"← 캔버스로","lab.tag":"실험",
      "lab.sub":"노드 워크플로","lab.untitled":"제목 없는 캔버스","lab.projects":"실험 프로젝트",
      "lab.newProj":"＋ 새 프로젝트","lab.projNote":"프로젝트마다 따로 저장되며 메인 캔버스 목록과 무관합니다",
      "lab.statZero":"0 노드 · 0 연결","lab.undo":"실행 취소","lab.redo":"다시 실행","lab.fit":"맞춤",
      "lab.skin":"스킨","lab.lib":"노드 라이브러리","lab.empty":"빈 캔버스",
      "lab.emptyHint":"빈 곳을 더블클릭해 도구 검색 · 왼쪽에서 노드 추가",
      "lab.ungroup":"그룹 해제","lab.props":"속성","lab.tasks":"작업",
      "lab.noTasks":"작업이 없습니다","lab.tryGen":"노드에서 '생성'을 눌러 보세요",
      "lab.foot":"실험 기능 · 파라미터와 결과는 로컬 저장 · 생성은 실제 호출로 크레딧을 사용합니다",
      "lab.loading":"모델 목록: 불러오는 중…",
      "lab.noTasksHtml": "작업이 없습니다<br>노드에서 '생성'을 눌러 보세요"
    },
    "fr-FR": {
      "lab.title":"Labo · Flux de nœuds","lab.back":"← Retour au canevas","lab.tag":"Labo",
      "lab.sub":"Flux de nœuds","lab.untitled":"Canevas sans titre","lab.projects":"Projets du labo",
      "lab.newProj":"＋ Nouveau projet","lab.projNote":"Chaque projet est enregistré à part, indépendamment du canevas principal",
      "lab.statZero":"0 nœud · 0 lien","lab.undo":"Annuler","lab.redo":"Rétablir","lab.fit":"Ajuster",
      "lab.skin":"Thème","lab.lib":"Bibliothèque","lab.empty":"Canevas vide",
      "lab.emptyHint":"Double-cliquez pour chercher un outil · ou choisissez un nœud à gauche",
      "lab.ungroup":"Dégrouper","lab.props":"Propriétés","lab.tasks":"Tâches",
      "lab.noTasks":"Aucune tâche","lab.tryGen":"Cliquez sur « Générer » dans un nœud",
      "lab.foot":"Expérimental · paramètres et résultats restent en local · la génération consomme des crédits",
      "lab.loading":"Liste des modèles : chargement…",
      "lab.noTasksHtml": "Aucune tâche<br>Cliquez sur « Générer » dans un nœud"
    },
    "de-DE": {
      "lab.title":"Labor · Knoten-Workflow","lab.back":"← Zurück zur Leinwand","lab.tag":"Labor",
      "lab.sub":"Knoten-Workflow","lab.untitled":"Unbenannte Leinwand","lab.projects":"Laborprojekte",
      "lab.newProj":"＋ Neues Projekt","lab.projNote":"Jedes Projekt speichert separat, unabhängig von der Hauptliste",
      "lab.statZero":"0 Knoten · 0 Verbindungen","lab.undo":"Rückgängig","lab.redo":"Wiederholen","lab.fit":"Einpassen",
      "lab.skin":"Design","lab.lib":"Knotenbibliothek","lab.empty":"Leere Leinwand",
      "lab.emptyHint":"Doppelklick zum Suchen · oder links einen Knoten wählen",
      "lab.ungroup":"Gruppe auflösen","lab.props":"Eigenschaften","lab.tasks":"Aufgaben",
      "lab.noTasks":"Noch keine Aufgaben","lab.tryGen":"„Erzeugen“ an einem Knoten drücken",
      "lab.foot":"Experimentell · Parameter und Ergebnisse bleiben lokal · Erzeugen verbraucht Guthaben",
      "lab.loading":"Modellliste: lädt…",
      "lab.noTasksHtml": "Noch keine Aufgaben<br>„Erzeugen“ an einem Knoten drücken"
    },
    "es-ES": {
      "lab.title":"Laboratorio · Flujo de nodos","lab.back":"← Volver al lienzo","lab.tag":"Lab",
      "lab.sub":"Flujo de nodos","lab.untitled":"Lienzo sin título","lab.projects":"Proyectos del lab",
      "lab.newProj":"＋ Nuevo proyecto","lab.projNote":"Cada proyecto se guarda aparte, independiente de la lista principal",
      "lab.statZero":"0 nodos · 0 enlaces","lab.undo":"Deshacer","lab.redo":"Rehacer","lab.fit":"Ajustar",
      "lab.skin":"Tema","lab.lib":"Biblioteca de nodos","lab.empty":"Lienzo vacío",
      "lab.emptyHint":"Doble clic para buscar herramientas · o elige un nodo a la izquierda",
      "lab.ungroup":"Desagrupar","lab.props":"Propiedades","lab.tasks":"Tareas",
      "lab.noTasks":"Sin tareas","lab.tryGen":"Pulsa «Generar» en un nodo",
      "lab.foot":"Experimental · parámetros y resultados en local · generar consume créditos",
      "lab.loading":"Lista de modelos: cargando…",
      "lab.noTasksHtml": "Sin tareas<br>Pulsa «Generar» en un nodo"
    }
  };
  var TOAST = {
    "zh-TW": {
      "t:8K 只有 Nano Banana 3 支持，已退回 4K": "8K 只有 Nano Banana 3 支援，已退回 4K",
      "t:先写一句要生成什么": "先寫一句要生成什麼",
      "t:先把一张图连到这个节点": "先把一張圖連到這個節點",
      "t:先框选至少 2 个节点": "先框選至少 2 個節點",
      "t:已全选": "已全選",
      "t:已创建分组": "已建立分組",
      "t:已删除节点": "已刪除節點",
      "t:已删除连线": "已刪除連線",
      "t:已删除项目": "已刪除專案",
      "t:已取消分组": "已取消分組",
      "t:已复制一份，可独立编辑": "已複製一份，可獨立編輯",
      "t:已导出 SVG：图层和文字都是活的可编辑": "已匯出 SVG：圖層和文字都是活的可編輯",
      "t:已撤销": "已復原",
      "t:已连接": "已連接",
      "t:已重做": "已重做",
      "t:已重命名": "已重新命名",
      "t:至少保留一个项目": "至少保留一個專案",
      "t:视频请求失败": "影片請求失敗",
      "t:请求失败": "請求失敗",
      "t:超分请求失败": "超分請求失敗",
      "t:这张卡已经不在了": "這張卡已經不在了"
    },
    "en-US": {
      "t:8K 只有 Nano Banana 3 支持，已退回 4K": "8K is Nano Banana 3 only — fell back to 4K",
      "t:先写一句要生成什么": "Describe what to generate first",
      "t:先把一张图连到这个节点": "Connect an image to this node first",
      "t:先框选至少 2 个节点": "Box-select at least 2 nodes first",
      "t:已全选": "All selected",
      "t:已创建分组": "Group created",
      "t:已删除节点": "Node deleted",
      "t:已删除连线": "Link deleted",
      "t:已删除项目": "Project deleted",
      "t:已取消分组": "Group removed",
      "t:已复制一份，可独立编辑": "Duplicated — edit independently",
      "t:已导出 SVG：图层和文字都是活的可编辑": "SVG exported: layers and text stay editable",
      "t:已撤销": "Undone",
      "t:已连接": "Linked",
      "t:已重做": "Redone",
      "t:已重命名": "Renamed",
      "t:至少保留一个项目": "Keep at least one project",
      "t:视频请求失败": "Video request failed",
      "t:请求失败": "Request failed",
      "t:超分请求失败": "Upscale request failed",
      "t:这张卡已经不在了": "That card is gone"
    },
    "ja-JP": {
      "t:8K 只有 Nano Banana 3 支持，已退回 4K": "8K は Nano Banana 3 のみ対応。4K に戻しました",
      "t:先写一句要生成什么": "まず生成したい内容を入力",
      "t:先把一张图连到这个节点": "まず画像をこのノードに接続してください",
      "t:先框选至少 2 个节点": "まず 2 つ以上のノードを囲んで選択",
      "t:已全选": "すべて選択しました",
      "t:已创建分组": "グループを作成しました",
      "t:已删除节点": "ノードを削除しました",
      "t:已删除连线": "接続を削除しました",
      "t:已删除项目": "プロジェクトを削除しました",
      "t:已取消分组": "グループを解除しました",
      "t:已复制一份，可独立编辑": "複製しました。個別に編集できます",
      "t:已导出 SVG：图层和文字都是活的可编辑": "SVG を書き出しました：レイヤーも文字も編集可能",
      "t:已撤销": "元に戻しました",
      "t:已连接": "接続しました",
      "t:已重做": "やり直しました",
      "t:已重命名": "名前を変更しました",
      "t:至少保留一个项目": "プロジェクトは 1 つ以上必要です",
      "t:视频请求失败": "動画リクエストに失敗しました",
      "t:请求失败": "リクエストに失敗しました",
      "t:超分请求失败": "超解像リクエストに失敗しました",
      "t:这张卡已经不在了": "そのカードはもうありません"
    },
    "ko-KR": {
      "t:8K 只有 Nano Banana 3 支持，已退回 4K": "8K은 Nano Banana 3만 지원합니다. 4K로 되돌렸습니다",
      "t:先写一句要生成什么": "먼저 무엇을 생성할지 입력하세요",
      "t:先把一张图连到这个节点": "먼저 이미지를 이 노드에 연결하세요",
      "t:先框选至少 2 个节点": "먼저 노드 2개 이상을 선택하세요",
      "t:已全选": "전체 선택했습니다",
      "t:已创建分组": "그룹을 만들었습니다",
      "t:已删除节点": "노드를 삭제했습니다",
      "t:已删除连线": "연결을 삭제했습니다",
      "t:已删除项目": "프로젝트를 삭제했습니다",
      "t:已取消分组": "그룹을 해제했습니다",
      "t:已复制一份，可独立编辑": "복제했습니다. 따로 편집할 수 있습니다",
      "t:已导出 SVG：图层和文字都是活的可编辑": "SVG를 내보냈습니다: 레이어와 글자 모두 편집 가능",
      "t:已撤销": "실행 취소했습니다",
      "t:已连接": "연결했습니다",
      "t:已重做": "다시 실행했습니다",
      "t:已重命名": "이름을 바꿨습니다",
      "t:至少保留一个项目": "프로젝트는 최소 하나 필요합니다",
      "t:视频请求失败": "비디오 요청 실패",
      "t:请求失败": "요청 실패",
      "t:超分请求失败": "업스케일 요청 실패",
      "t:这张卡已经不在了": "이 카드는 더 이상 없습니다"
    },
    "fr-FR": {
      "t:8K 只有 Nano Banana 3 支持，已退回 4K": "8K réservé à Nano Banana 3 — retour à 4K",
      "t:先写一句要生成什么": "Décrivez d'abord quoi générer",
      "t:先把一张图连到这个节点": "Connectez d'abord une image à ce nœud",
      "t:先框选至少 2 个节点": "Sélectionnez au moins 2 nœuds",
      "t:已全选": "Tout sélectionné",
      "t:已创建分组": "Groupe créé",
      "t:已删除节点": "Nœud supprimé",
      "t:已删除连线": "Lien supprimé",
      "t:已删除项目": "Projet supprimé",
      "t:已取消分组": "Groupe dégroupé",
      "t:已复制一份，可独立编辑": "Dupliqué — éditable séparément",
      "t:已导出 SVG：图层和文字都是活的可编辑": "SVG exporté : calques et texte éditables",
      "t:已撤销": "Annulé",
      "t:已连接": "Relié",
      "t:已重做": "Rétabli",
      "t:已重命名": "Renommé",
      "t:至少保留一个项目": "Gardez au moins un projet",
      "t:视频请求失败": "Échec de la requête vidéo",
      "t:请求失败": "Échec de la requête",
      "t:超分请求失败": "Échec de la requête d'agrandissement",
      "t:这张卡已经不在了": "Cette carte n'existe plus"
    },
    "de-DE": {
      "t:8K 只有 Nano Banana 3 支持，已退回 4K": "8K nur mit Nano Banana 3 — auf 4K zurück",
      "t:先写一句要生成什么": "Zuerst beschreiben, was erzeugt werden soll",
      "t:先把一张图连到这个节点": "Zuerst ein Bild mit diesem Knoten verbinden",
      "t:先框选至少 2 个节点": "Zuerst mindestens 2 Knoten auswählen",
      "t:已全选": "Alle ausgewählt",
      "t:已创建分组": "Gruppe erstellt",
      "t:已删除节点": "Knoten gelöscht",
      "t:已删除连线": "Verbindung gelöscht",
      "t:已删除项目": "Projekt gelöscht",
      "t:已取消分组": "Gruppe aufgelöst",
      "t:已复制一份，可独立编辑": "Dupliziert — separat bearbeitbar",
      "t:已导出 SVG：图层和文字都是活的可编辑": "SVG exportiert: Ebenen und Text editierbar",
      "t:已撤销": "Rückgängig",
      "t:已连接": "Verbunden",
      "t:已重做": "Wiederholt",
      "t:已重命名": "Umbenannt",
      "t:至少保留一个项目": "Mindestens ein Projekt behalten",
      "t:视频请求失败": "Videoanfrage fehlgeschlagen",
      "t:请求失败": "Anfrage fehlgeschlagen",
      "t:超分请求失败": "Skalierungsanfrage fehlgeschlagen",
      "t:这张卡已经不在了": "Diese Karte existiert nicht mehr"
    },
    "es-ES": {
      "t:8K 只有 Nano Banana 3 支持，已退回 4K": "8K solo con Nano Banana 3: vuelto a 4K",
      "t:先写一句要生成什么": "Primero describe qué generar",
      "t:先把一张图连到这个节点": "Primero conecta una imagen a este nodo",
      "t:先框选至少 2 个节点": "Selecciona al menos 2 nodos",
      "t:已全选": "Todo seleccionado",
      "t:已创建分组": "Grupo creado",
      "t:已删除节点": "Nodo eliminado",
      "t:已删除连线": "Enlace eliminado",
      "t:已删除项目": "Proyecto eliminado",
      "t:已取消分组": "Grupo deshecho",
      "t:已复制一份，可独立编辑": "Duplicado: editable por separado",
      "t:已导出 SVG：图层和文字都是活的可编辑": "SVG exportado: capas y texto editables",
      "t:已撤销": "Deshecho",
      "t:已连接": "Enlazado",
      "t:已重做": "Rehecho",
      "t:已重命名": "Renombrado",
      "t:至少保留一个项目": "Conserva al menos un proyecto",
      "t:视频请求失败": "Error en la solicitud de vídeo",
      "t:请求失败": "Error en la solicitud",
      "t:超分请求失败": "Error en la solicitud de escala",
      "t:这张卡已经不在了": "Esa tarjeta ya no existe"
    }
  };
  for(var _l in TOAST){ var _d = I18N[_l] || (I18N[_l] = {}); for(var _k in TOAST[_l]) _d[_k] = TOAST[_l][_k]; }

  function normLang(code){
    var c = String(code || "").trim().replace(/_/g, "-").toLowerCase();
    if(c === "zh" || c === "zh-cn" || c === "zh-hans") return "zh-CN";
    if(c === "zh-tw" || c === "zh-hk" || c === "zh-hant") return "zh-TW";
    if(c.indexOf("en") === 0) return "en-US";
    if(c.indexOf("ja") === 0) return "ja-JP";
    if(c.indexOf("ko") === 0) return "ko-KR";
    if(c.indexOf("fr") === 0) return "fr-FR";
    if(c.indexOf("de") === 0) return "de-DE";
    if(c.indexOf("es") === 0) return "es-ES";
    return c || "en-US";
  }
  var LANG = "en-US";
  try{ var _v = localStorage.getItem("snc.lang"); if(_v) LANG = normLang(_v); }catch(e){}
  if(LANG !== "zh-CN" && !I18N[LANG]) LANG = "en-US";
  function T(key, fb){
    var d = I18N[LANG] || {};
    return d[key] != null ? d[key] : fb;
  }
  window.LAB_T = T;
  window.LAB_LANG = function(){ return LANG; };
  window.LAB_APPLY = function(){
    var els = document.querySelectorAll("[data-i18n]");
    for(var i=0;i<els.length;i++){
      var v = T(els[i].getAttribute("data-i18n"), null);
      if(v != null) els[i].textContent = v;
    }
    var phs = document.querySelectorAll("[data-i18n-ph]");
    for(var p=0;p<phs.length;p++){
      var pv = T(phs[p].getAttribute("data-i18n-ph"), null);
      if(pv != null) phs[p].setAttribute("placeholder", pv);
    }
    var vals = document.querySelectorAll("[data-i18n-val]");
    for(var q=0;q<vals.length;q++){
      var qv = T(vals[q].getAttribute("data-i18n-val"), null);
      if(qv != null && !vals[q].dataset.userEdited) vals[q].value = qv;
    }
    var tits = document.querySelectorAll("[data-i18n-title]");
    for(var t=0;t<tits.length;t++){
      var tv2 = T(tits[t].getAttribute("data-i18n-title"), null);
      if(tv2 != null) tits[t].setAttribute("title", tv2);
    }
    var ttl = document.querySelector("title");
    if(ttl){ var tv = T("lab.title", null); if(tv) ttl.textContent = tv; }
    var hs = document.querySelectorAll("[data-i18n-html]");
    for(var j=0;j<hs.length;j++){
      var hv = T(hs[j].getAttribute("data-i18n-html"), null);
      if(hv != null) hs[j].innerHTML = hv;
    }
    var bt = document.getElementById("btn-theme");
    if(bt){
      var rm = document.documentElement.getAttribute("data-realm") || "inner";
      bt.textContent = rm === "surface" ? T("lab.frostLight", "昼 · 冰雾") : T("lab.frostDark", "宵 · 深海");
    }
    document.documentElement.setAttribute("lang", LANG);
    document.documentElement.setAttribute("data-lang", LANG);
  };
  /* 宿主画布在设置里切语言时实时下发（以前只发 message，但这里根本没定义这个函数） */
  window.SNC_LAB_SET_LANG = function(code){
    var next = normLang(code);
    if(next !== "zh-CN" && !I18N[next]) next = "en-US";
    LANG = next;
    window.LAB_APPLY();
  };
  if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", window.LAB_APPLY);
  }else{
    window.LAB_APPLY();
  }
})();

window.addEventListener('message', function(ev){
  try{
    if(ev && ev.data && ev.data.type === 'snc:lang' && ev.data.lang && window.SNC_LAB_SET_LANG){
      window.SNC_LAB_SET_LANG(ev.data.lang);
    }
  }catch(_e){}
});

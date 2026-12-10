/**
 * Hoyu Physics / Chemistry Self-Study Module (Phase 1)
 * - Step 2: SelfStudyTeacherView (meta/selfStudyIndex + Static GitHub sims/ & questionBank/)
 * - Step 3: SelfStudyStudentNotesView (1-read cached index + Bilingual Sim/HTML Notes Viewer)
 * - Step 4: SelfStudyStudentPracticeView (Placeholder ready -> Full Quiz & Points in Step 4)
 */
(function () {
  "use strict";

  const h = React.createElement;
  const { useState, useEffect, useMemo } = React;

  const DIFFICULTIES = ["EASY", "MEDIUM", "HARD", "HELL"];
  const DIFF_LABELS = {
    EASY: { label: "EASY 基礎", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    MEDIUM: { label: "MEDIUM 標準", cls: "bg-sky-50 text-sky-700 border-sky-200" },
    HARD: { label: "HARD 進階", cls: "bg-amber-50 text-amber-700 border-amber-200" },
    HELL: { label: "HELL 星級挑戰", cls: "bg-rose-50 text-rose-700 border-rose-200" }
  };

  // =========================================================================
  // 共用快取與工具層（20 分鐘 sessionStorage + 記憶體雙層快取，對齊 phy_p0_ 前綴）
  // =========================================================================
  const INDEX_TTL_MS = 20 * 60 * 1000;
  let __memIndexCache = null; // { ts, data }

  async function loadSelfStudyIndex(db, force = false, cacheKey = "phy_p0_selfStudyIndex") {
    if (!force && __memIndexCache && Date.now() - __memIndexCache.ts < INDEX_TTL_MS) {
      return __memIndexCache.data;
    }
    if (!force) {
      try {
        const raw = sessionStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.data && Date.now() - (parsed.ts || 0) < INDEX_TTL_MS) {
            __memIndexCache = parsed;
            return parsed.data;
          }
        }
      } catch (_) {}
    }
    if (!db) return { topics: {} };
    const snap = await db.collection("meta").doc("selfStudyIndex").get();
    const data = snap.exists ? (snap.data() || { topics: {} }) : { topics: {} };
    const payload = { ts: Date.now(), data };
    __memIndexCache = payload;
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify(payload));
    } catch (_) {}
    return data;
  }

  function detectDefaultLang(student) {
    const raw = String(student?.lang || "").trim().toLowerCase();
    if (raw === "en" || raw === "eng" || raw.includes("english") || raw.includes("英")) {
      return "en";
    }
    return "zh";
  }

  function pickBilingual(zhText, enText, lang) {
    if (lang === "en") return (enText && String(enText).trim()) ? enText : (zhText || "");
    return (zhText && String(zhText).trim()) ? zhText : (enText || "");
  }

  function getDomainLabel(tid) {
    if (!tid) return "其他／自訂單元";
    const s = String(tid).trim();
    if (/^e3/i.test(s) || /^energy/i.test(s)) return "E3 能量與能源使用";
    if (/^e4/i.test(s) || /^med/i.test(s) || /^atom/i.test(s)) return "E4 原子世界／醫學物理";
    if (s.startsWith("1") || /^heat/i.test(s)) return "1 熱學";
    if (s.startsWith("2") || /^mech/i.test(s) || /^force/i.test(s)) return "2 力學";
    if (s.startsWith("3") || /^wave/i.test(s) || /^opt/i.test(s)) return "3 波動學";
    if (s.startsWith("4") || /^em/i.test(s) || /^elec/i.test(s)) return "4 電磁學";
    if (s.startsWith("5") || /^rad/i.test(s) || /^nuc/i.test(s)) return "5 放射學";
    return "其他／自訂單元";
  }

  function buildAiQuestionBankPrompt(topic) {
    const tid = topic.syllabusKey || "heat_01";
    const zhName = topic.titleZh || "物理課題";
    const enName = topic.titleEn || "Physics Topic";
    const desc = topic.syllabusDesc || "";
    return `【身份】你是香港中學文憑試（HKDSE）物理科資深雙語出題專家。
【任務】請為以下課題產出一份完整的「中英雙語選擇題題庫 JSON」，供學校 GitHub 靜態自習系統直接讀取。

【目標課題資訊】
- topicId: "${tid}"
- 中文名稱: "${zhName}"
- 英文名稱: "${enName}"
${desc ? `- 課程學習要求參考: ${desc}` : ""}

【題數與難度要求】
請於同一個 "questions" 陣列內產出共 20 題四選一選擇題（每個難度各 5 題）：
1. "EASY"（5 題）：基本定義、SI 單位、直接代公式計算（適合基礎補底）
2. "MEDIUM"（5 題）：標準 HKDSE Paper 1A 計算或概念比較題
3. "HARD"（5 題）：涉及多步驟推理、圖表分析或 (1)(2)(3) 複選邏輯題
4. "HELL"（5 題）：DSE Lv 5*–5** 陷阱題、實驗誤差方向推斷或跨概念綜合題

【⚠️ 防洗牌錯亂鐵律（極重要，必須 100% 遵守）】
- 系統會在前端對 4 個選項進行隨機洗牌（防學生背答案位置）。
- 嚴禁在選項文字中出現「以上皆是 / All of the above」、「以上皆非」或「只有 A 及 B / A and B only」！
- 如需考複選判斷，必須在題幹使用羅馬數字或括號 (1)、(2)、(3)，並在選項寫「只有 (1) 和 (2) / (1) and (2) only」。
- 每題的 "answer" 欄位填寫正確選項物件對應的 "id"（例如 "A"），洗牌時系統會自動追蹤該物件的 "id"。

【JSON 嚴格輸出格式】（請只輸出純 JSON，方便我直接儲存成 ${topic.questionBankUrl || `./questionBank/${tid}.json`}）
{
  "schemaVersion": "1.0",
  "subject": "PHY",
  "topicId": "${tid}",
  "topicName": {
    "zh": "${zhName}",
    "en": "${enName}"
  },
  "updatedAt": "${new Date().toISOString().slice(0, 10)}",
  "questions": [
    {
      "id": "phy_${String(tid).replace(/[^a-zA-Z0-9]/g, "")}_e01",
      "difficulty": "EASY",
      "stem": { "zh": "中文題幹...", "en": "English question stem..." },
      "options": [
        { "id": "A", "zh": "選項1中文", "en": "Option 1 EN" },
        { "id": "B", "zh": "選項2中文", "en": "Option 2 EN" },
        { "id": "C", "zh": "選項3中文", "en": "Option 3 EN" },
        { "id": "D", "zh": "選項4中文", "en": "Option 4 EN" }
      ],
      "answer": "A",
      "explanation": {
        "zh": "中文詳解（指出公式、關鍵概念及常見迷思）...",
        "en": "English explanation..."
      }
    }
  ]
}`;
  }

  // =========================================================================
  // Step 2 教師端元件：SelfStudyTeacherView
  // =========================================================================
  function SelfStudyTeacherView(props) {
    const db = props?.db || (window.firebase ? window.firebase.firestore() : null);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saveMsg, setSaveMsg] = useState("");
    const [syllabusMap, setSyllabusMap] = useState({});
    const [topicsObj, setTopicsObj] = useState({});
    const [selectedKey, setSelectedKey] = useState("");
    const [searchText, setSearchText] = useState("");

    const [newMode, setNewMode] = useState("syllabus");
    const [pickedSylId, setPickedSylId] = useState("");
    const [customKey, setCustomKey] = useState("");
    const [customZh, setCustomZh] = useState("");
    const [customEn, setCustomEn] = useState("");

    const [previewUrl, setPreviewUrl] = useState("");
    const [previewTitle, setPreviewTitle] = useState("");
    const [bankCheck, setBankCheck] = useState(null);
    const [showBankPreview, setShowBankPreview] = useState(false);

    useEffect(() => {
      if (!db) return;
      let cancelled = false;
      (async () => {
        setLoading(true);
        try {
          const sylSnap = await db.collection("syllabus").get();
          const mergedSyl = {};
          sylSnap.forEach(doc => {
            const d = doc.data() || {};
            const body = d.data || d.topics || d;
            if (body && typeof body === "object") {
              const inner = body.data && typeof body.data === "object" ? body.data : body;
              Object.entries(inner).forEach(([k, v]) => {
                if (k !== "updatedAt" && k !== "_id") mergedSyl[k] = v;
              });
            }
          });

          const idxSnap = await db.collection("meta").doc("selfStudyIndex").get();
          const idxData = idxSnap.exists ? (idxSnap.data() || {}) : {};
          const existingTopics = idxData.topics || {};

          if (cancelled) return;
          setSyllabusMap(mergedSyl);
          setTopicsObj(existingTopics);

          const firstKey = Object.keys(existingTopics).sort((a, b) =>
            a.localeCompare(b, undefined, { numeric: true })
          )[0] || "";
          setSelectedKey(firstKey);

          const firstSyl = Object.keys(mergedSyl).sort((a, b) =>
            a.localeCompare(b, undefined, { numeric: true })
          )[0] || "";
          setPickedSylId(firstSyl);
        } catch (err) {
          console.error("載入自習索引失敗:", err);
          alert("讀取雲端自習設定失敗：" + err.message);
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
      return () => { cancelled = true; };
    }, [db]);

    useEffect(() => {
      setBankCheck(null);
      setShowBankPreview(false);
    }, [selectedKey]);

    const sortedTopicKeys = useMemo(() => {
      return Object.keys(topicsObj || {})
        .filter(k => {
          if (!searchText.trim()) return true;
          const q = searchText.trim().toLowerCase();
          const t = topicsObj[k] || {};
          return (
            k.toLowerCase().includes(q) ||
            String(t.titleZh || "").toLowerCase().includes(q) ||
            String(t.titleEn || "").toLowerCase().includes(q)
          );
        })
        .sort((a, b) => {
          const oa = Number(topicsObj[a]?.order ?? 999);
          const ob = Number(topicsObj[b]?.order ?? 999);
          if (oa !== ob) return oa - ob;
          return a.localeCompare(b, undefined, { numeric: true });
        });
    }, [topicsObj, searchText]);

    const currentTopic = selectedKey ? topicsObj[selectedKey] : null;

    const updateCurrentTopic = (patch) => {
      if (!selectedKey) return;
      setTopicsObj(prev => ({
        ...prev,
        [selectedKey]: {
          ...(prev[selectedKey] || {}),
          ...patch
        }
      }));
      setSaveMsg("＊尚有未儲存變更");
    };

    const handleAddTopic = () => {
      if (newMode === "syllabus") {
        if (!pickedSylId) return alert("請先選擇 Syllabus 課題編號");
        if (topicsObj[pickedSylId]) {
          setSelectedKey(pickedSylId);
          return alert("此課題已在自習目錄中，已為你切換至該課題！");
        }
        const info = syllabusMap[pickedSylId];
        const titleZh = typeof info === "object" && info ? (info.topic || info.name || pickedSylId) : String(info || pickedSylId);
        const desc = typeof info === "object" && info ? (info.desc || "") : "";
        const safeFile = pickedSylId.replace(/[^a-zA-Z0-9_-]/g, "_");
        const entry = {
          syllabusKey: pickedSylId,
          domain: getDomainLabel(pickedSylId),
          titleZh,
          titleEn: "",
          syllabusDesc: desc,
          enabled: true,
          order: Object.keys(topicsObj).length + 1,
          notes: [],
          questionBankUrl: `./questionBank/phy_${safeFile}.json`,
          counts: { EASY: 0, MEDIUM: 0, HARD: 0, HELL: 0 }
        };
        setTopicsObj(prev => ({ ...prev, [pickedSylId]: entry }));
        setSelectedKey(pickedSylId);
        setSaveMsg("＊已新增課題（請記得按右上角「儲存並發布」）");
      } else {
        const key = customKey.trim();
        if (!key) return alert("請輸入自訂課題 ID（例如：heat_01）");
        if (!/^[a-zA-Z0-9._-]+$/.test(key)) return alert("課題 ID 只可使用英文字母、數字、底線、點或連字號");
        if (topicsObj[key]) {
          setSelectedKey(key);
          return alert("此課題 ID 已存在，已為你切換至該課題！");
        }
        const entry = {
          syllabusKey: key,
          domain: getDomainLabel(key),
          titleZh: customZh.trim() || key,
          titleEn: customEn.trim() || "",
          syllabusDesc: "",
          enabled: true,
          order: Object.keys(topicsObj).length + 1,
          notes: [],
          questionBankUrl: `./questionBank/${key}.json`,
          counts: { EASY: 0, MEDIUM: 0, HARD: 0, HELL: 0 }
        };
        setTopicsObj(prev => ({ ...prev, [key]: entry }));
        setSelectedKey(key);
        setCustomKey("");
        setCustomZh("");
        setCustomEn("");
        setSaveMsg("＊已新增自訂課題（請記得按右上角「儲存並發布」）");
      }
    };

    const handleDeleteTopic = (key) => {
      if (!confirm(`確定從自習目錄移除課題「${key}」？（不會刪除 GitHub 上的靜態檔案）`)) return;
      const next = { ...topicsObj };
      delete next[key];
      setTopicsObj(next);
      setSelectedKey(Object.keys(next)[0] || "");
      setSaveMsg("＊已移除課題（請記得按右上角「儲存並發布」）");
    };

    const addNoteRow = () => {
      const list = Array.isArray(currentTopic?.notes) ? [...currentTopic.notes] : [];
      list.push({
        id: "n_" + Date.now(),
        type: "sim",
        titleZh: "",
        titleEn: "",
        url: "./sims/"
      });
      updateCurrentTopic({ notes: list });
    };

    const updateNoteRow = (idx, patch) => {
      const list = Array.isArray(currentTopic?.notes) ? [...currentTopic.notes] : [];
      if (!list[idx]) return;
      list[idx] = { ...list[idx], ...patch };
      updateCurrentTopic({ notes: list });
    };

    const removeNoteRow = (idx) => {
      const list = Array.isArray(currentTopic?.notes) ? [...currentTopic.notes] : [];
      list.splice(idx, 1);
      updateCurrentTopic({ notes: list });
    };

    const handleVerifyQuestionBank = async () => {
      const url = (currentTopic?.questionBankUrl || "").trim();
      if (!url) return alert("請先填寫題庫 JSON 相對路徑（例如 ./questionBank/heat_01_temp_heat.json）");
      setBankCheck({ status: "loading", msg: "正在從 GitHub 讀取並驗證 JSON..." });
      try {
        const sep = url.includes("?") ? "&" : "?";
        const res = await fetch(`${url}${sep}_t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}（找不到檔案，請確認 GitHub 路徑大小寫及是否已部署完成）`);
        }
        const data = await res.json();
        const qs = Array.isArray(data.questions) ? data.questions : [];
        const counts = { EASY: 0, MEDIUM: 0, HARD: 0, HELL: 0 };
        const warnings = [];

        qs.forEach((q, idx) => {
          const d = String(q.difficulty || "").toUpperCase();
          if (counts[d] !== undefined) counts[d]++;
          else warnings.push(`第 ${idx + 1} 題難度標籤異常 (${q.difficulty})`);

          if (!q.stem?.zh && !q.stem?.en) warnings.push(`題目 ${q.id || idx + 1} 缺少題幹 (stem)`);
          if (!Array.isArray(q.options) || q.options.length !== 4) {
            warnings.push(`題目 ${q.id || idx + 1} 選項數目不是 4 個`);
          } else {
            const hasAns = q.options.some(o => String(o.id) === String(q.answer));
            if (!hasAns) warnings.push(`題目 ${q.id || idx + 1} 的 answer (${q.answer}) 對應不到選項 id`);
          }
        });

        const patch = { counts };
        if (!currentTopic.titleZh && data.topicName?.zh) patch.titleZh = data.topicName.zh;
        if (!currentTopic.titleEn && data.topicName?.en) patch.titleEn = data.topicName.en;
        updateCurrentTopic(patch);

        setBankCheck({
          status: warnings.length ? "warn" : "ok",
          msg: `成功讀取共 ${qs.length} 題！` + (warnings.length ? `（發現 ${warnings.length} 項格式提醒）` : "（格式 100% 通過驗證）"),
          warnings,
          counts,
          questions: qs
        });
      } catch (err) {
        setBankCheck({
          status: "error",
          msg: "讀取或解析失敗：" + err.message,
          warnings: [],
          counts: null,
          questions: []
        });
      }
    };

    const handleSaveIndex = async () => {
      if (!db) return alert("找不到 Firestore 連線");
      setSaving(true);
      try {
        const payload = {
          subject: "PHY",
          updatedAt: new Date().toISOString(),
          topicCount: Object.keys(topicsObj).length,
          topics: topicsObj
        };
        await db.collection("meta").doc("selfStudyIndex").set(payload);
        __memIndexCache = null;
        try {
          sessionStorage.removeItem("phy_p0_selfStudyIndex");
        } catch (_) {}
        setSaveMsg("✓ 已成功發布至 meta/selfStudyIndex（" + new Date().toLocaleTimeString() + "）");
      } catch (err) {
        alert("儲存失敗：" + err.message);
      } finally {
        setSaving(false);
      }
    };

    const copyAiPrompt = async () => {
      if (!currentTopic) return;
      const text = buildAiQuestionBankPrompt(currentTopic);
      try {
        await navigator.clipboard.writeText(text);
        alert("已複製雙語題庫 AI Prompt！可直接貼到 Gemini 生成 JSON。");
      } catch (e) {
        alert("複製失敗，請檢查瀏覽器權限");
      }
    };

    if (loading) {
      return h("div", { className: "bg-white rounded-2xl border p-8 text-center text-slate-500 font-bold" }, "正在載入自習管理目錄 (meta/selfStudyIndex)...");
    }

    const sylOptions = Object.keys(syllabusMap).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    return h("div", { className: "space-y-5" },
      h("div", { className: "bg-white rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4" },
        h("div", null,
          h("div", { className: "flex items-center gap-2" },
            h("h2", { className: "text-xl font-black text-slate-800" }, "📚 物理自習與雙語題庫管理"),
            h("span", { className: "text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200" }, "Phase 1 外掛模組")
          ),
          h("p", { className: "text-xs text-slate-500 mt-1" },
            "所有模擬器 HTML 及題庫 JSON 均存放於 GitHub Pages（0 次 Firebase 讀取）；按右側儲存只寫入 1 次 meta/selfStudyIndex。"
          )
        ),
        h("div", { className: "flex items-center gap-3" },
          saveMsg && h("span", {
            className: "text-xs font-bold " + (saveMsg.startsWith("✓") ? "text-emerald-600" : "text-amber-600")
          }, saveMsg),
          h("button", {
            onClick: handleSaveIndex,
            disabled: saving,
            className: "bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-black px-5 py-2.5 rounded-xl text-sm shadow-sm transition"
          }, saving ? "儲存中…" : "💾 儲存並發布至學生端")
        )
      ),

      h("div", { className: "bg-white rounded-2xl border p-5 space-y-3" },
        h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
          h("div", { className: "font-bold text-sm text-slate-800" }, "➕ 新增自習課題／單元"),
          h("div", { className: "flex gap-2" },
            h("button", {
              onClick: () => setNewMode("syllabus"),
              className: "px-3 py-1 rounded-lg text-xs font-bold border " + (newMode === "syllabus" ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600")
            }, "從 Syllabus 課題選取"),
            h("button", {
              onClick: () => setNewMode("custom"),
              className: "px-3 py-1 rounded-lg text-xs font-bold border " + (newMode === "custom" ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600")
            }, "自訂合併單元（如 heat_01）")
          )
        ),

        newMode === "syllabus"
          ? h("div", { className: "flex flex-wrap gap-2 items-center" },
              sylOptions.length > 0
                ? h("select", {
                    value: pickedSylId,
                    onChange: e => setPickedSylId(e.target.value),
                    className: "flex-1 min-w-[260px] border rounded-xl px-3 py-2 text-sm font-semibold bg-white"
                  },
                    sylOptions.map(id => {
                      const info = syllabusMap[id];
                      const name = typeof info === "object" && info ? (info.topic || info.name || "") : String(info || "");
                      const exists = !!topicsObj[id];
                      return h("option", { key: id, value: id }, `[${id}] ${name}${exists ? "（已加入）" : ""}`);
                    })
                  )
                : h("div", { className: "text-xs text-amber-600 font-semibold" }, "尚未偵測到雲端 Syllabus，可切換至右側「自訂合併單元」直接建立（例如 heat_01）。"),
              sylOptions.length > 0 && h("button", {
                onClick: handleAddTopic,
                className: "bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl text-sm"
              }, "加入目錄")
            )
          : h("div", { className: "grid grid-cols-1 md:grid-cols-4 gap-2" },
              h("input", {
                placeholder: "單元 ID（如 heat_01）",
                value: customKey,
                onChange: e => setCustomKey(e.target.value),
                className: "border rounded-xl px-3 py-2 text-sm mono"
              }),
              h("input", {
                placeholder: "中文名稱（如 溫度、熱與內能）",
                value: customZh,
                onChange: e => setCustomZh(e.target.value),
                className: "border rounded-xl px-3 py-2 text-sm"
              }),
              h("input", {
                placeholder: "英文名稱（如 Temperature & Heat）",
                value: customEn,
                onChange: e => setCustomEn(e.target.value),
                className: "border rounded-xl px-3 py-2 text-sm"
              }),
              h("button", {
                onClick: handleAddTopic,
                className: "bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl text-sm"
              }, "建立自訂單元")
            )
      ),

      h("div", { className: "grid grid-cols-1 lg:grid-cols-12 gap-5 items-start" },
        h("div", { className: "lg:col-span-4 bg-white rounded-2xl border p-4 space-y-3" },
          h("div", { className: "flex items-center justify-between" },
            h("span", { className: "font-bold text-sm text-slate-700" }, `已設定課題（${Object.keys(topicsObj).length}）`)
          ),
          h("input", {
            placeholder: "搜尋課題編號或名稱…",
            value: searchText,
            onChange: e => setSearchText(e.target.value),
            className: "w-full border rounded-xl px-3 py-1.5 text-xs"
          }),
          sortedTopicKeys.length === 0
            ? h("div", { className: "text-xs text-slate-400 py-8 text-center" }, "尚未加入任何課題，請先從上方新增。")
            : h("div", { className: "space-y-1.5 max-h-[540px] overflow-y-auto pr-1" },
                sortedTopicKeys.map(key => {
                  const t = topicsObj[key] || {};
                  const active = key === selectedKey;
                  const totalQ = DIFFICULTIES.reduce((s, d) => s + (Number(t.counts?.[d]) || 0), 0);
                  const noteCount = Array.isArray(t.notes) ? t.notes.length : 0;
                  return h("button", {
                    key,
                    onClick: () => setSelectedKey(key),
                    className: "w-full text-left p-3 rounded-xl border transition " +
                      (active ? "bg-indigo-50 border-indigo-400 ring-1 ring-indigo-300" : "bg-white hover:bg-slate-50 border-slate-200")
                  },
                    h("div", { className: "flex items-center justify-between gap-1" },
                      h("span", { className: "text-xs font-black mono text-indigo-700" }, `[${key}]`),
                      h("span", {
                        className: "text-[10px] font-bold px-2 py-0.5 rounded-full " +
                          (t.enabled !== false ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")
                      }, t.enabled !== false ? "公開中" : "已隱藏")
                    ),
                    h("div", { className: "font-bold text-sm text-slate-800 mt-1 truncate" }, t.titleZh || "（未命名）"),
                    t.titleEn && h("div", { className: "text-[11px] text-slate-500 truncate" }, t.titleEn),
                    h("div", { className: "flex gap-2 mt-2 text-[11px] text-slate-500 font-semibold" },
                      h("span", null, `📖 筆記/Sim: ${noteCount}`),
                      h("span", null, `🎯 題庫: ${totalQ} 題`)
                    )
                  );
                })
              )
        ),

        h("div", { className: "lg:col-span-8 space-y-4" },
          !currentTopic
            ? h("div", { className: "bg-white rounded-2xl border p-10 text-center text-slate-400 text-sm" }, "請在左側點選或上方新增一個課題開始設定。")
            : h(React.Fragment, null,
                h("div", { className: "bg-white rounded-2xl border p-5 space-y-4" },
                  h("div", { className: "flex flex-wrap items-center justify-between gap-2 border-b pb-3" },
                    h("div", { className: "flex items-center gap-2" },
                      h("span", { className: "px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-black text-xs mono" }, selectedKey),
                      h("span", { className: "text-xs font-bold text-slate-500" }, currentTopic.domain || getDomainLabel(selectedKey))
                    ),
                    h("div", { className: "flex items-center gap-3" },
                      h("label", { className: "flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer" },
                        h("input", {
                          type: "checkbox",
                          checked: currentTopic.enabled !== false,
                          onChange: e => updateCurrentTopic({ enabled: e.target.checked })
                        }),
                        "開放學生端顯示"
                      ),
                      h("button", {
                        onClick: () => handleDeleteTopic(selectedKey),
                        className: "text-xs text-rose-600 hover:underline font-bold"
                      }, "移除課題")
                    )
                  ),

                  h("div", { className: "grid grid-cols-1 md:grid-cols-3 gap-3" },
                    h("label", { className: "block text-xs font-bold text-slate-600" }, "中文課題名稱",
                      h("input", {
                        value: currentTopic.titleZh || "",
                        onChange: e => updateCurrentTopic({ titleZh: e.target.value }),
                        className: "mt-1 w-full border rounded-xl px-3 py-2 text-sm font-semibold text-slate-800"
                      })
                    ),
                    h("label", { className: "block text-xs font-bold text-slate-600" }, "英文課題名稱 (English Title)",
                      h("input", {
                        value: currentTopic.titleEn || "",
                        onChange: e => updateCurrentTopic({ titleEn: e.target.value }),
                        placeholder: "e.g. Temperature, Heat and Internal Energy",
                        className: "mt-1 w-full border rounded-xl px-3 py-2 text-sm font-semibold text-slate-800"
                      })
                    ),
                    h("label", { className: "block text-xs font-bold text-slate-600" }, "所屬範疇分類",
                      h("input", {
                        value: currentTopic.domain || getDomainLabel(selectedKey),
                        onChange: e => updateCurrentTopic({ domain: e.target.value }),
                        className: "mt-1 w-full border rounded-xl px-3 py-2 text-sm text-slate-700"
                      })
                    )
                  )
                ),

                h("div", { className: "bg-white rounded-2xl border p-5 space-y-4" },
                  h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
                    h("div", null,
                      h("h3", { className: "font-bold text-slate-800 text-base" }, "🔬 HTML 互動筆記／物理模擬器（GitHub 靜態路徑）"),
                      h("p", { className: "text-xs text-slate-500" }, "建議放入 ./sims/ 資料夾，支援相對路徑（如 ./sims/heat_sim.html）或完整網址。")
                    ),
                    h("button", {
                      onClick: addNoteRow,
                      className: "bg-sky-600 hover:bg-sky-700 text-white font-bold px-3.5 py-1.5 rounded-xl text-xs"
                    }, "＋ 新增筆記／模擬器")
                  ),

                  (!currentTopic.notes || currentTopic.notes.length === 0)
                    ? h("div", { className: "text-xs text-slate-400 border border-dashed rounded-xl p-5 text-center" }, "尚未綁定任何 HTML 筆記或模擬器。")
                    : h("div", { className: "space-y-3" },
                        currentTopic.notes.map((n, idx) =>
                          h("div", { key: n.id || idx, className: "border rounded-xl p-3 bg-slate-50 space-y-2" },
                            h("div", { className: "grid grid-cols-1 md:grid-cols-12 gap-2 items-center" },
                              h("select", {
                                value: n.type || "sim",
                                onChange: e => updateNoteRow(idx, { type: e.target.value }),
                                className: "md:col-span-2 border rounded-lg px-2 py-1.5 text-xs font-bold bg-white"
                              },
                                h("option", { value: "sim" }, "⚡ 模擬器 Sim"),
                                h("option", { value: "note" }, "📖 互動筆記")
                              ),
                              h("input", {
                                placeholder: "中文標題（如：內能與分子運動模擬）",
                                value: n.titleZh || "",
                                onChange: e => updateNoteRow(idx, { titleZh: e.target.value }),
                                className: "md:col-span-5 border rounded-lg px-2.5 py-1.5 text-xs bg-white"
                              }),
                              h("input", {
                                placeholder: "English Title (Optional)",
                                value: n.titleEn || "",
                                onChange: e => updateNoteRow(idx, { titleEn: e.target.value }),
                                className: "md:col-span-5 border rounded-lg px-2.5 py-1.5 text-xs bg-white"
                              })
                            ),
                            h("div", { className: "flex flex-wrap gap-2 items-center" },
                              h("input", {
                                placeholder: "./sims/example.html",
                                value: n.url || "",
                                onChange: e => updateNoteRow(idx, { url: e.target.value }),
                                className: "flex-1 border rounded-lg px-2.5 py-1.5 text-xs mono bg-white"
                              }),
                              h("button", {
                                onClick: () => {
                                  if (!n.url) return;
                                  setPreviewTitle(n.titleZh || n.url);
                                  setPreviewUrl(n.url);
                                },
                                className: "px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold hover:bg-indigo-100"
                              }, "👁️ 內嵌預覽"),
                              h("a", {
                                href: n.url || "#",
                                target: "_blank",
                                rel: "noopener noreferrer",
                                className: "px-3 py-1.5 rounded-lg bg-white border text-slate-700 text-xs font-bold hover:bg-slate-100"
                              }, "↗ 新分頁打開"),
                              h("button", {
                                onClick: () => removeNoteRow(idx),
                                className: "px-2.5 py-1.5 rounded-lg text-rose-600 text-xs font-bold hover:bg-rose-50"
                              }, "刪除")
                            )
                          )
                        )
                      )
                ),

                h("div", { className: "bg-white rounded-2xl border p-5 space-y-4" },
                  h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
                    h("div", null,
                      h("h3", { className: "font-bold text-slate-800 text-base" }, "🎯 雙語課題題庫 JSON（GitHub 靜態題庫）"),
                      h("p", { className: "text-xs text-slate-500" }, "每個難度建議至少 5 題，系統每次隨機抽 5 題並自動洗牌選項順序。")
                    ),
                    h("button", {
                      onClick: copyAiPrompt,
                      className: "bg-violet-600 hover:bg-violet-700 text-white font-bold px-3.5 py-1.5 rounded-xl text-xs"
                    }, "🤖 複製 AI 雙語出題 Prompt")
                  ),

                  h("div", { className: "flex flex-wrap gap-2" },
                    h("input", {
                      value: currentTopic.questionBankUrl || "",
                      onChange: e => updateCurrentTopic({ questionBankUrl: e.target.value }),
                      placeholder: "./questionBank/heat_01_temp_heat.json",
                      className: "flex-1 border rounded-xl px-3 py-2 text-xs mono bg-slate-50"
                    }),
                    h("button", {
                      onClick: handleVerifyQuestionBank,
                      className: "bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl text-xs"
                    }, "🔍 測試讀取並統計題數")
                  ),

                  h("div", { className: "grid grid-cols-2 sm:grid-cols-4 gap-2" },
                    DIFFICULTIES.map(d => {
                      const cnt = Number(currentTopic.counts?.[d]) || 0;
                      const meta = DIFF_LABELS[d];
                      const ready = cnt >= 5;
                      return h("div", { key: d, className: `border rounded-xl p-2.5 ${meta.cls}` },
                        h("div", { className: "text-[11px] font-black" }, meta.label),
                        h("div", { className: "text-lg font-black mt-0.5" }, `${cnt} 題`),
                        h("div", { className: "text-[10px] font-semibold opacity-80" }, ready ? "✓ 可隨機抽 5 題" : "（未滿 5 題）")
                      );
                    })
                  ),

                  bankCheck && h("div", {
                    className: "rounded-xl border p-3.5 text-xs space-y-2 " +
                      (bankCheck.status === "ok" ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : bankCheck.status === "warn" ? "bg-amber-50 border-amber-200 text-amber-900"
                        : bankCheck.status === "loading" ? "bg-slate-50 border-slate-200 text-slate-600"
                        : "bg-rose-50 border-rose-200 text-rose-800")
                  },
                    h("div", { className: "flex flex-wrap items-center justify-between gap-2 font-bold" },
                      h("span", null, bankCheck.msg),
                      bankCheck.questions && bankCheck.questions.length > 0 && h("button", {
                        onClick: () => setShowBankPreview(!showBankPreview),
                        className: "underline text-indigo-700 font-black"
                      }, showBankPreview ? "收起題目預覽 ▲" : `展開預覽全部 ${bankCheck.questions.length} 題 ▼`)
                    ),
                    bankCheck.warnings && bankCheck.warnings.length > 0 && h("ul", { className: "list-disc pl-5 space-y-0.5 text-[11px]" },
                      bankCheck.warnings.map((w, i) => h("li", { key: i }, w))
                    ),
                    showBankPreview && bankCheck.questions && h("div", { className: "mt-3 space-y-2.5 max-h-96 overflow-y-auto bg-white rounded-xl p-3 border text-slate-800" },
                      bankCheck.questions.map((q, i) =>
                        h("div", { key: q.id || i, className: "border-b last:border-b-0 pb-2.5 space-y-1" },
                          h("div", { className: "flex items-center gap-2" },
                            h("span", { className: "text-[10px] font-black px-2 py-0.5 rounded bg-slate-100 mono" }, `#${i + 1} ${q.difficulty}`),
                            h("span", { className: "text-[10px] text-slate-400 mono" }, q.id || "")
                          ),
                          h("div", { className: "font-bold text-xs" }, q.stem?.zh || ""),
                          q.stem?.en && h("div", { className: "text-[11px] text-slate-600" }, q.stem.en),
                          h("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-1 pl-2 pt-1" },
                            (q.options || []).map(opt => {
                              const isCorrect = String(opt.id) === String(q.answer);
                              return h("div", {
                                key: opt.id,
                                className: "text-[11px] px-2 py-1 rounded border " + (isCorrect ? "bg-emerald-50 border-emerald-300 font-bold text-emerald-800" : "bg-slate-50 border-slate-200")
                              }, `[${opt.id}] ${opt.zh || ""} / ${opt.en || ""}`);
                            })
                          ),
                          (q.explanation?.zh || q.explanation?.en) && h("div", { className: "text-[11px] text-indigo-700 bg-indigo-50 rounded p-2 mt-1" },
                            "💡 詳解：", q.explanation?.zh || "", q.explanation?.en ? ` | ${q.explanation.en}` : ""
                          )
                        )
                      )
                    )
                  )
                )
              )
        )
      ),

      previewUrl && h("div", { className: "fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" },
        h("div", { className: "bg-white rounded-2xl w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden shadow-2xl" },
          h("div", { className: "px-4 py-3 border-b flex items-center justify-between bg-slate-50" },
            h("div", { className: "font-bold text-sm text-slate-800 truncate" }, `👁️ 預覽：${previewTitle}`),
            h("div", { className: "flex items-center gap-2" },
              h("a", {
                href: previewUrl,
                target: "_blank",
                rel: "noopener noreferrer",
                className: "text-xs font-bold px-3 py-1 rounded-lg border bg-white hover:bg-slate-100"
              }, "↗ 全螢幕新分頁"),
              h("button", {
                onClick: () => setPreviewUrl(""),
                className: "text-xs font-black px-3 py-1 rounded-lg bg-rose-600 text-white hover:bg-rose-700"
              }, "關閉 ✕")
            )
          ),
          h("iframe", {
            src: previewUrl,
            title: previewTitle,
            className: "w-full flex-1 border-0 bg-white"
          })
        )
      )
    );
  }

  // =========================================================================
  // Step 3 學生端元件：SelfStudyStudentNotesView（課題筆記與物理模擬器瀏覽）
  // =========================================================================
  function SelfStudyStudentNotesView(props) {
    const { student, refreshTick, onGoPractice } = props || {};
    const db = props?.db || (window.firebase ? window.firebase.firestore() : null);

    const [lang, setLang] = useState(() => detectDefaultLang(student));
    const [loading, setLoading] = useState(true);
    const [indexData, setIndexData] = useState({ topics: {} });
    const [domainFilter, setDomainFilter] = useState("ALL");
    const [search, setSearch] = useState("");
    const [activeNote, setActiveNote] = useState(null); // { title, url, topicKey }

    useEffect(() => {
      setLang(detectDefaultLang(student));
    }, [student?.lang]);

    useEffect(() => {
      let cancelled = false;
      (async () => {
        setLoading(true);
        try {
          const force = (refreshTick || 0) > 0;
          const data = await loadSelfStudyIndex(db, force, "phy_p0_selfStudyIndex");
          if (!cancelled) setIndexData(data || { topics: {} });
        } catch (err) {
          console.warn("讀取自習目錄失敗:", err);
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
      return () => { cancelled = true; };
    }, [db, refreshTick]);

    const visibleTopics = useMemo(() => {
      const rawTopics = indexData?.topics || {};
      return Object.entries(rawTopics)
        .filter(([, t]) => t && t.enabled !== false)
        .map(([key, t]) => {
          const notes = (Array.isArray(t.notes) ? t.notes : []).filter(n => n && n.url && String(n.url).trim() !== "" && String(n.url).trim() !== "./sims/");
          const totalQ = DIFFICULTIES.reduce((s, d) => s + (Number(t.counts?.[d]) || 0), 0);
          return {
            key,
            ...t,
            domainLabel: t.domain || getDomainLabel(key),
            validNotes: notes,
            totalQ
          };
        })
        .sort((a, b) => {
          const oa = Number(a.order ?? 999);
          const ob = Number(b.order ?? 999);
          if (oa !== ob) return oa - ob;
          return String(a.key).localeCompare(String(b.key), undefined, { numeric: true });
        });
    }, [indexData]);

    const domains = useMemo(() => {
      const set = new Set();
      visibleTopics.forEach(t => set.add(t.domainLabel));
      return Array.from(set);
    }, [visibleTopics]);

    const filteredTopics = useMemo(() => {
      return visibleTopics.filter(t => {
        if (domainFilter !== "ALL" && t.domainLabel !== domainFilter) return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          const matchTopic =
            t.key.toLowerCase().includes(q) ||
            String(t.titleZh || "").toLowerCase().includes(q) ||
            String(t.titleEn || "").toLowerCase().includes(q);
          const matchNote = t.validNotes.some(n =>
            String(n.titleZh || "").toLowerCase().includes(q) ||
            String(n.titleEn || "").toLowerCase().includes(q)
          );
          if (!matchTopic && !matchNote) return false;
        }
        return true;
      });
    }, [visibleTopics, domainFilter, search]);

    if (loading) {
      return h("div", { className: "bg-white rounded-3xl border p-12 text-center text-slate-400 font-bold" },
        lang === "en" ? "Loading self-study notes & simulators..." : "正在載入課題筆記與物理模擬器…"
      );
    }

    return h("div", { className: "space-y-5" },
      // 頂部標題與語言切換
      h("div", { className: "flex flex-wrap items-start justify-between gap-3" },
        h("div", null,
          h("h2", { className: "text-2xl font-black text-slate-800" },
            lang === "en" ? "🔬 Topic Notes & Simulators" : "🔬 課題筆記與物理模擬器"
          ),
          h("p", { className: "text-sm text-slate-500 mt-1" },
            lang === "en"
              ? "Explore interactive physics simulations and bilingual revision notes at your own pace."
              : "互動物理模擬器與重點溫習筆記，支援頁內直接操作或全螢幕開啟。"
          )
        ),
        h("div", { className: "flex items-center gap-1 bg-white border rounded-2xl p-1 shadow-sm" },
          h("button", {
            type: "button",
            onClick: () => setLang("zh"),
            className: "px-3.5 py-1.5 rounded-xl text-xs font-black transition " +
              (lang === "zh" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100")
          }, "繁體中文"),
          h("button", {
            type: "button",
            onClick: () => setLang("en"),
            className: "px-3.5 py-1.5 rounded-xl text-xs font-black transition " +
              (lang === "en" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100")
          }, "English")
        )
      ),

      // 範疇篩選與搜尋列
      h("div", { className: "bg-white rounded-3xl border p-4 shadow-sm space-y-3" },
        h("div", { className: "flex flex-wrap gap-2" },
          h("button", {
            type: "button",
            onClick: () => setDomainFilter("ALL"),
            className: "px-3.5 py-1.5 rounded-full text-xs font-black border transition " +
              (domainFilter === "ALL" ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100")
          }, lang === "en" ? "All Topics" : "全部範疇"),
          domains.map(dom =>
            h("button", {
              key: dom,
              type: "button",
              onClick: () => setDomainFilter(dom),
              className: "px-3.5 py-1.5 rounded-full text-xs font-black border transition " +
                (domainFilter === dom ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100")
            }, dom)
          )
        ),
        h("input", {
          value: search,
          onChange: e => setSearch(e.target.value),
          placeholder: lang === "en" ? "Search topic code, title or simulator..." : "搜尋課題編號、課題名稱或模擬器關鍵字…",
          className: "w-full border rounded-2xl px-4 py-2.5 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
        })
      ),

      // 課題卡片列表
      filteredTopics.length === 0
        ? h("div", { className: "bg-white rounded-3xl border p-12 text-center text-slate-400" },
            lang === "en" ? "No published notes or simulators found." : "目前尚無已公開的課題筆記或模擬器。"
          )
        : h("div", { className: "grid grid-cols-1 md:grid-cols-2 gap-4" },
            filteredTopics.map(t => {
              const displayTitle = pickBilingual(t.titleZh, t.titleEn, lang) || t.key;
              const subTitle = lang === "en" ? t.titleZh : t.titleEn;
              return h("div", {
                key: t.key,
                className: "bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between space-y-4"
              },
                h("div", { className: "space-y-2" },
                  h("div", { className: "flex items-center justify-between gap-2" },
                    h("span", { className: "px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-black mono" }, t.key),
                    h("span", { className: "text-xs font-bold text-slate-400" }, t.domainLabel)
                  ),
                  h("div", { className: "text-lg font-black text-slate-800 leading-snug" }, displayTitle),
                  subTitle && subTitle !== displayTitle && h("div", { className: "text-xs text-slate-400 font-medium" }, subTitle),

                  // 筆記與模擬器清單
                  t.validNotes.length === 0
                    ? h("div", { className: "text-xs text-slate-400 bg-slate-50 rounded-2xl p-3.5 text-center mt-2" },
                        lang === "en" ? "Notes / Simulator coming soon" : "此課題暫未掛載筆記／模擬器"
                      )
                    : h("div", { className: "space-y-2 pt-2" },
                        t.validNotes.map((n, idx) => {
                          const isSim = (n.type || "sim") === "sim";
                          const nTitle = pickBilingual(n.titleZh, n.titleEn, lang) || (isSim ? "Physics Simulator" : "Revision Note");
                          return h("div", {
                            key: n.id || idx,
                            className: "rounded-2xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2"
                          },
                            h("div", { className: "flex items-center gap-2 min-w-0 flex-1" },
                              h("span", {
                                className: "text-[11px] font-black px-2 py-0.5 rounded-lg shrink-0 " +
                                  (isSim ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800")
                              }, isSim ? (lang === "en" ? "⚡ SIM" : "⚡ 模擬器") : (lang === "en" ? "📖 NOTE" : "📖 筆記")),
                              h("span", { className: "text-sm font-bold text-slate-800 truncate" }, nTitle)
                            ),
                            h("div", { className: "flex items-center gap-1.5 shrink-0" },
                              h("button", {
                                type: "button",
                                onClick: () => setActiveNote({ title: nTitle, url: n.url, topicKey: t.key }),
                                className: "px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-sm"
                              }, lang === "en" ? "Open" : "頁內開啟"),
                              h("a", {
                                href: n.url,
                                target: "_blank",
                                rel: "noopener noreferrer",
                                title: lang === "en" ? "Open in new tab" : "新分頁全螢幕開啟",
                                className: "px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-black"
                              }, "↗")
                            )
                          );
                        })
                      )
                ),

                // 底部一鍵前往課題操練按鈕
                t.totalQ > 0 && onGoPractice && h("div", { className: "pt-2 border-t border-slate-100 flex items-center justify-between" },
                  h("span", { className: "text-xs font-bold text-slate-400" },
                    lang === "en" ? `${t.totalQ} practice MCQs available` : `已備有 ${t.totalQ} 題雙語練習`
                  ),
                  h("button", {
                    type: "button",
                    onClick: () => onGoPractice(t.key),
                    className: "text-xs font-black text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-1.5 rounded-xl transition"
                  }, lang === "en" ? "🎯 Practice This Topic →" : "🎯 操練此課題 →")
                )
              );
            })
          ),

      // 沉浸式模擬器／HTML 筆記頁內檢視彈窗
      activeNote && h("div", { className: "fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4" },
        h("div", { className: "bg-white rounded-3xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden shadow-2xl border" },
          h("div", { className: "px-4 py-3 border-b bg-slate-50 flex flex-wrap items-center justify-between gap-2" },
            h("div", { className: "flex items-center gap-2 min-w-0" },
              h("span", { className: "px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-xs font-black mono shrink-0" }, activeNote.topicKey),
              h("span", { className: "font-black text-sm text-slate-800 truncate" }, activeNote.title)
            ),
            h("div", { className: "flex items-center gap-2 shrink-0" },
              onGoPractice && h("button", {
                type: "button",
                onClick: () => {
                  const tk = activeNote.topicKey;
                  setActiveNote(null);
                  onGoPractice(tk);
                },
                className: "text-xs font-black px-3 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
              }, lang === "en" ? "🎯 Go Practice" : "🎯 做題操練"),
              h("a", {
                href: activeNote.url,
                target: "_blank",
                rel: "noopener noreferrer",
                className: "text-xs font-bold px-3 py-1.5 rounded-xl border bg-white text-slate-700 hover:bg-slate-100"
              }, lang === "en" ? "↗ Fullscreen Tab" : "↗ 全螢幕新分頁"),
              h("button", {
                type: "button",
                onClick: () => setActiveNote(null),
                className: "text-xs font-black px-3.5 py-1.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700"
              }, lang === "en" ? "Close ✕" : "關閉 ✕")
            )
          ),
          h("iframe", {
            src: activeNote.url,
            title: activeNote.title,
            allow: "fullscreen",
            className: "w-full flex-1 border-0 bg-white"
          })
        )
      )
    );
  }

  // =========================================================================
  // Step 4 預留元件（下一步即升級為完整 5 題洗牌抽題 + 跨科積分結算）
  // =========================================================================
  function SelfStudyStudentPracticeView(props) {
    const topicHint = props?.initialTopicKey ? `（已預選課題：${props.initialTopicKey}）` : "";
    return h("div", { className: "bg-white rounded-3xl border p-12 text-center space-y-2" },
      h("div", { className: "text-xl font-black text-indigo-700" }, `🎯 課題操練模組已就緒 ${topicHint}`),
      h("p", { className: "text-sm text-slate-500" }, "Step 3 掛載測試成功！下一步（Step 4）只需更新 selfStudy.js 即可啟用隨機抽 5 題與跨科積分派發。")
    );
  }

  window.SelfStudyTeacherView = SelfStudyTeacherView;
  window.SelfStudyStudentNotesView = SelfStudyStudentNotesView;
  window.SelfStudyStudentPracticeView = SelfStudyStudentPracticeView;
})();

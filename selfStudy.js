/**
 * Hoyu Physics / Chemistry Self-Study Plugin Module (Phase 1 - Anti-Reroll Ticket Edition)
 * - Difficulty Rewards: EASY +3 | NORMAL (MEDIUM) +5 | HARD +8 | HELL +10
 * - Anti-Reroll Quota Lock: Deducts 1/3 daily reward chance IMMEDIATELY upon starting a round
 * - Reset Timer: Live countdown to Hong Kong Midnight (00:00 Asia/Hong_Kong)
 */
(function () {
  "use strict";

  const h = React.createElement;
  const { useState, useEffect, useMemo, useRef } = React;

  // =========================================================================
  // 核心獎分與防亂撞門檻設定（老師可隨時微調）
  // =========================================================================
  // 最低答對率門檻：0 = 完成全部題目即獲分；如改為 0.6 = 須答對至少 60%（如 3/5 題）才獲發該次獎分
  const MIN_PASS_RATIO = 0.8;

  // 自動偵測物理或化學環境（支援日後零修改複製至 ChemTeacher / ChemStudent）
  const IS_CHEM = /chem/i.test(window.SUBJECT_CODE || "") || /chem/i.test(location.pathname || "") || /chem/i.test(document.title || "");
  const SUBJECT_TAG = IS_CHEM ? "CHEM" : "PHY";
  const CACHE_PREFIX = IS_CHEM ? "chem_p0_" : "phy_p0_";
  const CACHE_KEY_INDEX = `${CACHE_PREFIX}selfStudyIndex`;

  const DIFFICULTIES = ["EASY", "NORMAL", "HARD", "HELL"];
  const DIFF_CONFIG = {
    EASY: {
      points: 3,
      zh: "EASY 基礎",
      en: "EASY Basic",
      descZh: "基本定義、單位與直接公式運算",
      descEn: "Definitions, SI units & direct formulas",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      activeCls: "bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-200"
    },
    NORMAL: {
      points: 5,
      zh: "NORMAL 標準",
      en: "NORMAL Standard",
      descZh: "HKDSE Paper 1A 常規計算與概念題",
      descEn: "Standard HKDSE Paper 1A MCQs",
      cls: "bg-sky-50 text-sky-700 border-sky-200",
      activeCls: "bg-sky-600 text-white border-sky-600 ring-2 ring-sky-200"
    },
    HARD: {
      points: 8,
      zh: "HARD 進階",
      en: "HARD Advanced",
      descZh: "多步推理、圖表分析及 (1)(2)(3) 題型",
      descEn: "Multi-step reasoning & graphs",
      cls: "bg-amber-50 text-amber-700 border-amber-200",
      activeCls: "bg-amber-600 text-white border-amber-600 ring-2 ring-amber-200"
    },
    HELL: {
      points: 10,
      zh: "HELL 地獄挑戰",
      en: "HELL Challenge",
      descZh: "DSE 5*–5** 陷阱題與實驗誤差推斷",
      descEn: "Lv 5*–5** traps & error analysis",
      cls: "bg-rose-50 text-rose-700 border-rose-200",
      activeCls: "bg-rose-600 text-white border-rose-600 ring-2 ring-rose-200"
    }
  };

  // 相容舊 JSON 的 "MEDIUM" 與新版的 "NORMAL"
  function normalizeDiff(raw) {
    const u = String(raw || "").trim().toUpperCase();
    if (u === "MEDIUM" || u === "NORMAL") return "NORMAL";
    if (DIFF_CONFIG[u]) return u;
    return "";
  }

  // =========================================================================
  // 香港時區（Asia/Hong_Kong, UTC+8）日期與午夜 00:00 重置倒數工具
  // =========================================================================
  function getHkDateString() {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Hong_Kong",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(new Date());
      const y = parts.find(p => p.type === "year")?.value;
      const m = parts.find(p => p.type === "month")?.value;
      const d = parts.find(p => p.type === "day")?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch (_) {}
    const hk = new Date(Date.now() + 8 * 3600 * 1000);
    return hk.toISOString().slice(0, 10);
  }

  function getHkMidnightCountdownText() {
    const hkNowMs = Date.now() + 8 * 3600 * 1000;
    const msPerDay = 24 * 3600 * 1000;
    const elapsed = ((hkNowMs % msPerDay) + msPerDay) % msPerDay;
    const remainSec = Math.max(0, Math.floor((msPerDay - elapsed) / 1000));
    const hh = String(Math.floor(remainSec / 3600)).padStart(2, "0");
    const mm = String(Math.floor((remainSec % 3600) / 60)).padStart(2, "0");
    const ss = String(remainSec % 60).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }

  // =========================================================================
  // 跨科 Game Hub 資料庫連線與「開局即扣次數＋完場憑券領分」雙階段交易
  // =========================================================================
  let __pluginGameDb = null;
  let __pluginGameDbPromise = null;

  async function getPluginGameHubDb(subjectDb) {
    if (__pluginGameDb) return __pluginGameDb;
    if (!window.firebase) return null;

    // 1. 優先重用主頁已初始化的 hoyuGameHub 實例（0 額外讀取）
    const existing = (window.firebase.apps || []).find(a => a.name === "hoyuGameHub");
    if (existing) {
      __pluginGameDb = existing.firestore();
      return __pluginGameDb;
    }

    if (__pluginGameDbPromise) return __pluginGameDbPromise;
    __pluginGameDbPromise = (async () => {
      try {
        let cfg = null;
        try {
          const raw = sessionStorage.getItem(`${CACHE_PREFIX}gameHubConfig`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.data?.projectId && parsed?.data?.apiKey) cfg = parsed.data;
          }
        } catch (_) {}

        if (!cfg && subjectDb) {
          const snap = await subjectDb.collection("meta").doc("gameHubConfig").get();
          const remoteCfg = snap.exists ? (snap.data()?.config || {}) : {};
          if (remoteCfg.projectId && remoteCfg.apiKey) cfg = remoteCfg;
        }
        if (!cfg || !cfg.projectId || !cfg.apiKey) return null;

        const app = (window.firebase.apps || []).find(a => a.name === "hoyuGameHub")
          || window.firebase.initializeApp(cfg, "hoyuGameHub");
        __pluginGameDb = app.firestore();
        return __pluginGameDb;
      } catch (e) {
        console.warn("GameHub 連線失敗:", e);
        return null;
      }
    })();
    return __pluginGameDbPromise;
  }

  /** 讀取學生目前今日已用獎勵次數與總分 */
  async function fetchPlayerQuotaStatus(student, subjectDb) {
    if (!student?.id) return null;
    const gDb = await getPluginGameHubDb(subjectDb);
    if (!gDb) return null;
    try {
      const today = getHkDateString();
      const snap = await gDb.collection("players").doc(String(student.id)).get();
      if (!snap.exists) {
        return { points: 0, dailyRewardCount: 0, dailyDate: today };
      }
      const d = snap.data() || {};
      const isToday = d.dailyDate === today;
      return {
        points: Number(d.points) || 0,
        dailyRewardCount: isToday ? (Number(d.dailyRewardCount) || 0) : 0,
        dailyDate: today
      };
    } catch (e) {
      console.warn("讀取玩家額度失敗:", e);
      return null;
    }
  }

  /**
   * 階段 A（按下開始時呼叫）：
   * 若今日獎勵次數 < 3，立即扣除 1 次機會並簽發 activePracticeTicket（防跳出重刷題目）
   */
  async function startRoundAndLockQuota(student, subjectDb, roundInfo) {
    const gDb = await getPluginGameHubDb(subjectDb);
    if (!gDb || !student?.id) {
      return { reason: "NO_GAME_HUB", hasTicket: false, ticketId: null, dailyRewardCount: 0, points: 0 };
    }
    const sid = String(student.id);
    const today = getHkDateString();
    const ticketId = `tk_${SUBJECT_TAG}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const playerRef = gDb.collection("players").doc(sid);

    return await gDb.runTransaction(async (tx) => {
      const snap = await tx.get(playerRef);
      const prev = snap.exists ? (snap.data() || {}) : {};
      const isToday = prev.dailyDate === today;
      const usedCount = isToday ? (Number(prev.dailyRewardCount) || 0) : 0;
      const bySub = isToday && prev.dailyBySubject ? { ...prev.dailyBySubject } : { PHY: 0, CHEM: 0 };
      const curPoints = Number(prev.points) || 0;
      const totalEarned = Number(prev.totalPointsEarned) || 0;

      // 今日 3 次獎勵額度已滿 -> 允許無獎自習，不寫入資料庫
      if (usedCount >= 3) {
        return {
          reason: "DAILY_LIMIT_REACHED",
          hasTicket: false,
          ticketId: null,
          dailyRewardCount: usedCount,
          points: curPoints
        };
      }

      const nextCount = usedCount + 1;
      bySub[SUBJECT_TAG] = (Number(bySub[SUBJECT_TAG]) || 0) + 1;
      const nowIso = new Date().toISOString();

      const payload = {
        studentId: sid,
        name: student.name || prev.name || "",
        class: student.class || prev.class || "",
        num: student.num ?? prev.num ?? "",
        cohort: student.cohort || prev.cohort || "",
        lang: student.lang || prev.lang || "",
        points: curPoints,
        totalPointsEarned: totalEarned,
        gold: Number(prev.gold) || 0,
        dailyDate: today,
        dailyRewardCount: nextCount,
        dailyBySubject: bySub,
        activePracticeTicket: {
          ticketId,
          subject: SUBJECT_TAG,
          topicId: roundInfo.topicId || "",
          difficulty: roundInfo.difficulty || "EASY",
          potentialPoints: Number(roundInfo.potentialPoints) || 0,
          date: today,
          claimed: false,
          startedAt: nowIso
        },
        updatedAt: nowIso
      };

      if (!prev.rpg) {
        payload.rpg = {
          job: null, level: 1, exp: 0, unspentStatPoints: 0, maxUnlockedFloor: 1,
          baseStats: { hp: 100, mp: 30, str: 10, vit: 10, agi: 10, int: 10, spr: 10, luk: 10 },
          equipment: { weapon: null, armor: null, accessory: null },
          inventory: [], skills: []
        };
      }

      tx.set(playerRef, payload, { merge: true });
      return {
        reason: "TICKET_LOCKED",
        hasTicket: true,
        ticketId,
        potentialPoints: Number(roundInfo.potentialPoints) || 0,
        dailyRewardCount: nextCount,
        points: curPoints
      };
    });
  }

  /**
   * 階段 B（完成全部題目按結算時呼叫）：
   * 驗證剛才開局鎖定的 ticketId，派發對應難度積分（不重複扣次數）
   */
  async function claimTicketRewardOnFinish(student, subjectDb, ticketId, resultMeta) {
    const gDb = await getPluginGameHubDb(subjectDb);
    if (!gDb || !student?.id) {
      return { awarded: 0, reason: "NO_GAME_HUB", dailyRewardCount: 0, points: 0 };
    }
    const sid = String(student.id);
    const today = getHkDateString();
    const playerRef = gDb.collection("players").doc(sid);

    return await gDb.runTransaction(async (tx) => {
      const snap = await tx.get(playerRef);
      if (!snap.exists) {
        return { awarded: 0, reason: "INVALID_TICKET", dailyRewardCount: 0, points: 0 };
      }
      const prev = snap.data() || {};
      const isToday = prev.dailyDate === today;
      const curCount = isToday ? (Number(prev.dailyRewardCount) || 0) : 0;
      const curPoints = Number(prev.points) || 0;
      const totalEarned = Number(prev.totalPointsEarned) || 0;
      const tk = prev.activePracticeTicket;

      if (!tk || tk.ticketId !== ticketId || tk.claimed === true) {
        return { awarded: 0, reason: "INVALID_OR_CLAIMED_TICKET", dailyRewardCount: curCount, points: curPoints };
      }

      // 檢查最低答對率門檻（預設 MIN_PASS_RATIO = 0 即完成即獲全額）
      const ratio = resultMeta.total > 0 ? (resultMeta.correct / resultMeta.total) : 0;
      const passed = ratio >= MIN_PASS_RATIO;
      const addPts = passed ? Math.max(0, Number(tk.potentialPoints) || 0) : 0;
      const nowIso = new Date().toISOString();

      const updatePayload = {
        points: curPoints + addPts,
        totalPointsEarned: totalEarned + addPts,
        activePracticeTicket: {
          ...tk,
          claimed: true,
          claimedAt: nowIso,
          awarded: addPts,
          correct: resultMeta.correct,
          total: resultMeta.total
        },
        lastPracticeAt: nowIso,
        lastPracticeMeta: {
          subject: SUBJECT_TAG,
          topicId: tk.topicId,
          difficulty: tk.difficulty,
          correct: resultMeta.correct,
          total: resultMeta.total,
          awarded: addPts
        },
        updatedAt: nowIso
      };

      // 若跨午夜（例如 23:59 開局、00:01 完場），順手重置新一日計數器
      if (!isToday) {
        updatePayload.dailyDate = today;
        updatePayload.dailyRewardCount = 0;
        updatePayload.dailyBySubject = { PHY: 0, CHEM: 0 };
      }

      tx.set(playerRef, updatePayload, { merge: true });
      return {
        awarded: addPts,
        reason: passed ? "OK" : "BELOW_PASS_RATIO",
        dailyRewardCount: isToday ? curCount : 0,
        points: curPoints + addPts
      };
    });
  }

  // =========================================================================
  // 共用快取與工具函數（20 分鐘 sessionStorage + 記憶體快取，0 額外 Firebase 讀取）
  // =========================================================================
  const INDEX_TTL_MS = 20 * 60 * 1000;
  let __memIndexCache = null;
  const __questionBankMemCache = {};

  async function loadSelfStudyIndex(db, force = false, cacheKey = CACHE_KEY_INDEX) {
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

  async function fetchQuestionBankJson(url, force = false) {
    const cleanUrl = String(url || "").trim();
    if (!cleanUrl) throw new Error("未設定題庫 JSON 路徑");
    if (!force && __questionBankMemCache[cleanUrl]) {
      return __questionBankMemCache[cleanUrl];
    }
    const sep = cleanUrl.includes("?") ? "&" : "?";
    const target = force ? `${cleanUrl}${sep}_t=${Date.now()}` : cleanUrl;
    const res = await fetch(target, force ? { cache: "no-store" } : undefined);
    if (!res.ok) {
      throw new Error(`無法載入題庫 (HTTP ${res.status})`);
    }
    const json = await res.json();
    __questionBankMemCache[cleanUrl] = json;
    return json;
  }

  function shuffleArray(list) {
    const arr = Array.isArray(list) ? [...list] : [];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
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

  function isTeacherPreviewMode() {
    try {
      return new URLSearchParams(window.location.search).get("teacherView") === "1";
    } catch (_) {
      return false;
    }
  }

  function getDomainLabel(tid) {
    if (!tid) return "其他／自訂單元";
    const s = String(tid).trim();
    if (IS_CHEM) return "化學課題";
    if (/^e3/i.test(s) || /^energy/i.test(s)) return "E3 能量與能源使用";
    if (/^e4/i.test(s) || /^med/i.test(s) || /^atom/i.test(s)) return "E4 原子世界／醫學物理";
    if (s.startsWith("1") || /^heat/i.test(s)) return "1 熱學";
    if (s.startsWith("2") || /^mech/i.test(s) || /^force/i.test(s)) return "2 力學";
    if (s.startsWith("3") || /^wave/i.test(s) || /^opt/i.test(s)) return "3 波動學";
    if (s.startsWith("4") || /^em/i.test(s) || /^elec/i.test(s)) return "4 電磁學";
    if (s.startsWith("5") || /^rad/i.test(s) || /^nuc/i.test(s)) return "5 放射學";
    return "其他／自訂單元";
  }

  function readNormalizedCounts(countsObj) {
    const out = { EASY: 0, NORMAL: 0, HARD: 0, HELL: 0 };
    if (!countsObj || typeof countsObj !== "object") return out;
    out.EASY = Number(countsObj.EASY) || 0;
    out.NORMAL = (Number(countsObj.NORMAL) || 0) + (Number(countsObj.MEDIUM) || 0);
    out.HARD = Number(countsObj.HARD) || 0;
    out.HELL = Number(countsObj.HELL) || 0;
    return out;
  }

  function buildAiQuestionBankPrompt(topic) {
    const tid = topic.syllabusKey || "heat_01";
    const subName = IS_CHEM ? "化學科（Chemistry）" : "物理科（Physics）";
    const zhName = topic.titleZh || "理科課題";
    const enName = topic.titleEn || "Science Topic";
    const desc = topic.syllabusDesc || "";
    return `【身份】你是香港中學文憑試（HKDSE）${subName}資深雙語出題專家。
【任務】請為以下課題產出一份完整的「中英雙語選擇題題庫 JSON」，供學校 GitHub 靜態自習系統直接讀取。

【目標課題資訊】
- topicId: "${tid}"
- 中文名稱: "${zhName}"
- 英文名稱: "${enName}"
${desc ? `- 課程學習要求參考: ${desc}` : ""}

【題數與難度要求】
請於同一個 "questions" 陣列內產出共 20 題四選一選擇題（每個難度各 5 題）：
1. "EASY"（5 題，+3分）：基本定義、SI 單位、直接代公式或基本概念
2. "NORMAL"（5 題，+5分）：標準 HKDSE Paper 1A 計算或概念比較題
3. "HARD"（5 題，+8分）：涉及多步驟推理、圖表分析或 (1)(2)(3) 複選邏輯題
4. "HELL"（5 題，+10分）：DSE Lv 5*–5** 陷阱題、實驗誤差方向推斷或跨概念綜合題

【⚠️ 防洗牌錯亂鐵律（極重要，必須 100% 遵守）】
- 系統會在前端對 4 個選項進行隨機洗牌（防學生背答案位置）。
- 嚴禁在選項文字中出現「以上皆是 / All of the above」、「以上皆非」或「只有 A 及 B / A and B only」！
- 如需考複選判斷，必須在題幹使用羅馬數字或括號 (1)、(2)、(3)，並在選項寫「只有 (1) 和 (2) / (1) and (2) only」。
- 每題的 "answer" 欄位填寫正確選項物件對應的 "id"（例如 "A"），洗牌時系統會自動追蹤該物件的 "id"。

【JSON 嚴格輸出格式】（請只輸出純 JSON，方便我直接儲存成 ${topic.questionBankUrl || `./questionBank/${tid}.json`}）
{
  "schemaVersion": "1.0",
  "subject": "${SUBJECT_TAG}",
  "topicId": "${tid}",
  "topicName": {
    "zh": "${zhName}",
    "en": "${enName}"
  },
  "updatedAt": "${new Date().toISOString().slice(0, 10)}",
  "questions": [
    {
      "id": "${SUBJECT_TAG.toLowerCase()}_${String(tid).replace(/[^a-zA-Z0-9]/g, "")}_e01",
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
  // 1. 教師端元件：SelfStudyTeacherView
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
          questionBankUrl: `./questionBank/${SUBJECT_TAG.toLowerCase()}_${safeFile}.json`,
          counts: { EASY: 0, NORMAL: 0, HARD: 0, HELL: 0 }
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
          counts: { EASY: 0, NORMAL: 0, HARD: 0, HELL: 0 }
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
        const data = await fetchQuestionBankJson(url, true);
        const qs = Array.isArray(data.questions) ? data.questions : [];
        const counts = { EASY: 0, NORMAL: 0, HARD: 0, HELL: 0 };
        const warnings = [];

        qs.forEach((q, idx) => {
          const d = normalizeDiff(q.difficulty);
          if (d) counts[d]++;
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
          subject: SUBJECT_TAG,
          updatedAt: new Date().toISOString(),
          topicCount: Object.keys(topicsObj).length,
          topics: topicsObj
        };
        await db.collection("meta").doc("selfStudyIndex").set(payload);
        __memIndexCache = null;
        try {
          sessionStorage.removeItem(CACHE_KEY_INDEX);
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
    const currentCounts = readNormalizedCounts(currentTopic?.counts);

    return h("div", { className: "space-y-5" },
      h("div", { className: "bg-white rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4" },
        h("div", null,
          h("div", { className: "flex items-center gap-2" },
            h("h2", { className: "text-xl font-black text-slate-800" }, "📚 自習與雙語題庫管理"),
            h("span", { className: "text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200" }, "EASY+3 / NORMAL+5 / HARD+8 / HELL+10")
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
                  const nc = readNormalizedCounts(t.counts);
                  const totalQ = DIFFICULTIES.reduce((s, d) => s + (nc[d] || 0), 0);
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
                      h("h3", { className: "font-bold text-slate-800 text-base" }, "🔬 HTML 互動筆記／模擬器（GitHub 靜態路徑）"),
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
                      h("p", { className: "text-xs text-slate-500" }, "自動兼容 NORMAL 與 MEDIUM 標籤；每個難度建議至少 5 題。")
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
                      const cnt = currentCounts[d] || 0;
                      const meta = DIFF_CONFIG[d];
                      const ready = cnt >= 5;
                      return h("div", { key: d, className: `border rounded-xl p-2.5 ${meta.cls}` },
                        h("div", { className: "flex items-center justify-between" },
                          h("span", { className: "text-[11px] font-black" }, meta.zh),
                          h("span", { className: "text-[11px] font-black" }, `+${meta.points}💎`)
                        ),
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
                            h("span", { className: "text-[10px] font-black px-2 py-0.5 rounded bg-slate-100 mono" }, `#${i + 1} ${normalizeDiff(q.difficulty) || q.difficulty}`),
                            h("span", { className: "text-[10px] text-slate-400 mono" }, q.id || "")
                          ),
                          h("div", { className: "font-bold text-xs whitespace-pre-line" }, q.stem?.zh || ""),
                          q.stem?.en && h("div", { className: "text-[11px] text-slate-600 whitespace-pre-line" }, q.stem.en),
                          h("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-1 pl-2 pt-1" },
                            (q.options || []).map(opt => {
                              const isCorrect = String(opt.id) === String(q.answer);
                              return h("div", {
                                key: opt.id,
                                className: "text-[11px] px-2 py-1 rounded border " + (isCorrect ? "bg-emerald-50 border-emerald-300 font-bold text-emerald-800" : "bg-slate-50 border-slate-200")
                              }, `[${opt.id}] ${opt.zh || ""} / ${opt.en || ""}`);
                            })
                          ),
                          (q.explanation?.zh || q.explanation?.en) && h("div", { className: "text-[11px] text-indigo-700 bg-indigo-50 rounded p-2 mt-1 whitespace-pre-line" },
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
  // 2. 學生端元件：SelfStudyStudentNotesView（課題筆記與模擬器瀏覽）
  // =========================================================================
  function SelfStudyStudentNotesView(props) {
    const { student, refreshTick, onGoPractice } = props || {};
    const db = props?.db || (window.firebase ? window.firebase.firestore() : null);

    const [lang, setLang] = useState(() => detectDefaultLang(student));
    const [loading, setLoading] = useState(true);
    const [indexData, setIndexData] = useState({ topics: {} });
    const [domainFilter, setDomainFilter] = useState("ALL");
    const [search, setSearch] = useState("");
    const [activeNote, setActiveNote] = useState(null);

    useEffect(() => {
      setLang(detectDefaultLang(student));
    }, [student?.lang]);

    useEffect(() => {
      let cancelled = false;
      (async () => {
        setLoading(true);
        try {
          const force = (refreshTick || 0) > 0;
          const data = await loadSelfStudyIndex(db, force, CACHE_KEY_INDEX);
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
          const notes = (Array.isArray(t.notes) ? t.notes : []).filter(
            n => n && n.url && String(n.url).trim() !== "" && String(n.url).trim() !== "./sims/"
          );
          const nc = readNormalizedCounts(t.counts);
          const totalQ = DIFFICULTIES.reduce((s, d) => s + (nc[d] || 0), 0);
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
        lang === "en" ? "Loading self-study notes & simulators..." : "正在載入課題筆記與模擬器…"
      );
    }

    return h("div", { className: "space-y-5" },
      h("div", { className: "flex flex-wrap items-start justify-between gap-3" },
        h("div", null,
          h("h2", { className: "text-2xl font-black text-slate-800" },
            lang === "en" ? "🔬 Topic Notes & Simulators" : "🔬 課題筆記與互動模擬器"
          ),
          h("p", { className: "text-sm text-slate-500 mt-1" },
            lang === "en"
              ? "Explore interactive simulations and bilingual revision notes at your own pace."
              : "互動模擬器與重點溫習筆記，支援頁內直接操作或全螢幕開啟。"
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

      filteredTopics.length === 0
        ? h("div", { className: "bg-white rounded-3xl border p-12 text-center text-slate-400" },
            lang === "en" ? "No published notes or simulators found." : "目前尚無已公開的課題筆記或模擬器。"
          )
        : h("div", { className: "grid grid-cols-1 md:grid-cols-2 gap-4" },
            filteredTopics.map(t => {
              const displayTitle = pickBilingual(t.titleZh, t.titleEn, lang) || t.key;
              const subTitle = lang === "en" ? t.titleZh : t.titleEn;
              const hasBank = Boolean((t.questionBankUrl || "").trim()) || t.totalQ > 0;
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

                  t.validNotes.length === 0
                    ? h("div", { className: "text-xs text-slate-400 bg-slate-50 rounded-2xl p-3.5 text-center mt-2" },
                        lang === "en" ? "Notes / Simulator coming soon" : "此課題暫未掛載筆記／模擬器"
                      )
                    : h("div", { className: "space-y-2 pt-2" },
                        t.validNotes.map((n, idx) => {
                          const isSim = (n.type || "sim") === "sim";
                          const nTitle = pickBilingual(n.titleZh, n.titleEn, lang) || (isSim ? "Simulator" : "Revision Note");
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

                hasBank && onGoPractice && h("div", { className: "pt-2 border-t border-slate-100 flex items-center justify-between" },
                  h("span", { className: "text-xs font-bold text-slate-400" },
                    t.totalQ > 0
                      ? (lang === "en" ? `${t.totalQ} practice MCQs available` : `已備有 ${t.totalQ} 題雙語練習`)
                      : (lang === "en" ? "Bilingual MCQ practice ready" : "已備有雙語課題練習")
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
  // 3. 學生端元件：SelfStudyStudentPracticeView
  // （EASY+3 / NORMAL+5 / HARD+8 / HELL+10 · 開局即扣次數防跳出洗題 · 午夜重置倒數）
  // =========================================================================
  function SelfStudyStudentPracticeView(props) {
    const { student, refreshTick, initialTopicKey, onPointsUpdated } = props || {};
    const db = props?.db || (window.firebase ? window.firebase.firestore() : null);

    const [lang, setLang] = useState(() => detectDefaultLang(student));
    const [loadingIndex, setLoadingIndex] = useState(true);
    const [indexData, setIndexData] = useState({ topics: {} });
    const [domainFilter, setDomainFilter] = useState("ALL");

    // 每日獎勵額度狀態 & 香港午夜 00:00 重置倒數計時
    const [quotaInfo, setQuotaInfo] = useState(null); // { points, dailyRewardCount, dailyDate }
    const [countdownStr, setCountdownStr] = useState(() => getHkMidnightCountdownText());

    // 選題狀態
    const [selectedTopicKey, setSelectedTopicKey] = useState(initialTopicKey || "");
    const [selectedDiff, setSelectedDiff] = useState("EASY");
    const [bankLoading, setBankLoading] = useState(false);
    const [startingRound, setStartingRound] = useState(false);
    const [bankError, setBankError] = useState("");
    const [loadedBank, setLoadedBank] = useState(null);

    // 作答回合狀態：select | quiz | result
    const [stage, setStage] = useState("select");
    const [quizItems, setQuizItems] = useState([]);
    const [currentIdx, setCurrentIdx] = useState(0);
    const [answersMap, setAnswersMap] = useState({});
    const [roundTicket, setRoundTicket] = useState(null); // { hasTicket, ticketId, potentialPoints, reason }
    const [rewardState, setRewardState] = useState(null);
    const settledTicketRef = useRef("");

    // 每秒更新香港午夜 00:00 倒數計時；若剛好跨過 00:00 自動將顯示額度歸零
    useEffect(() => {
      const timer = setInterval(() => {
        setCountdownStr(getHkMidnightCountdownText());
        setQuotaInfo(prev => {
          if (!prev) return prev;
          const nowDate = getHkDateString();
          if (prev.dailyDate && prev.dailyDate !== nowDate) {
            const resetState = { ...prev, dailyDate: nowDate, dailyRewardCount: 0 };
            if (typeof onPointsUpdated === "function") {
              onPointsUpdated({ points: resetState.points, dailyRewardCount: 0 });
            }
            return resetState;
          }
          return prev;
        });
      }, 1000);
      return () => clearInterval(timer);
    }, [onPointsUpdated]);

    useEffect(() => {
      setLang(detectDefaultLang(student));
    }, [student?.lang]);

    useEffect(() => {
      if (initialTopicKey) {
        setSelectedTopicKey(initialTopicKey);
        setStage("select");
      }
    }, [initialTopicKey]);

    // 載入自習總目錄 + 同步玩家目前今日獎勵次數
    useEffect(() => {
      let cancelled = false;
      (async () => {
        setLoadingIndex(true);
        try {
          const force = (refreshTick || 0) > 0;
          const [idxRes, pQuota] = await Promise.all([
            loadSelfStudyIndex(db, force, CACHE_KEY_INDEX),
            fetchPlayerQuotaStatus(student, db)
          ]);
          if (cancelled) return;
          setIndexData(idxRes || { topics: {} });
          if (pQuota) {
            setQuotaInfo(pQuota);
            if (typeof onPointsUpdated === "function") {
              onPointsUpdated({ points: pQuota.points, dailyRewardCount: pQuota.dailyRewardCount });
            }
          }
        } catch (err) {
          console.warn("載入課題操練資料失敗:", err);
        } finally {
          if (!cancelled) setLoadingIndex(false);
        }
      })();
      return () => { cancelled = true; };
    }, [db, student?.id, refreshTick]);

    const practiceTopics = useMemo(() => {
      const raw = indexData?.topics || {};
      return Object.entries(raw)
        .filter(([, t]) => t && t.enabled !== false && String(t.questionBankUrl || "").trim() !== "")
        .map(([key, t]) => ({
          key,
          ...t,
          domainLabel: t.domain || getDomainLabel(key)
        }))
        .sort((a, b) => {
          const oa = Number(a.order ?? 999);
          const ob = Number(b.order ?? 999);
          if (oa !== ob) return oa - ob;
          return String(a.key).localeCompare(String(b.key), undefined, { numeric: true });
        });
    }, [indexData]);

    useEffect(() => {
      if (!selectedTopicKey && practiceTopics.length > 0) {
        setSelectedTopicKey(practiceTopics[0].key);
      } else if (selectedTopicKey && practiceTopics.length > 0 && !practiceTopics.some(t => t.key === selectedTopicKey)) {
        setSelectedTopicKey(practiceTopics[0].key);
      }
    }, [practiceTopics, selectedTopicKey]);

    const currentTopicMeta = useMemo(
      () => practiceTopics.find(t => t.key === selectedTopicKey) || null,
      [practiceTopics, selectedTopicKey]
    );

    // 預載當前課題題庫 JSON（0 次 Firebase 讀取）
    useEffect(() => {
      if (!currentTopicMeta?.questionBankUrl) {
        setLoadedBank(null);
        setBankError("");
        return;
      }
      let cancelled = false;
      (async () => {
        setBankLoading(true);
        setBankError("");
        try {
          const json = await fetchQuestionBankJson(currentTopicMeta.questionBankUrl, false);
          if (cancelled) return;
          setLoadedBank(json);

          const qs = Array.isArray(json?.questions) ? json.questions : [];
          const hasSelected = qs.some(q => normalizeDiff(q.difficulty) === selectedDiff);
          if (!hasSelected) {
            const firstAvail = DIFFICULTIES.find(d => qs.some(q => normalizeDiff(q.difficulty) === d));
            if (firstAvail) setSelectedDiff(firstAvail);
          }
        } catch (err) {
          if (!cancelled) {
            setLoadedBank(null);
            setBankError(err.message || "題庫讀取失敗");
          }
        } finally {
          if (!cancelled) setBankLoading(false);
        }
      })();
      return () => { cancelled = true; };
    }, [currentTopicMeta?.questionBankUrl]);

    const liveCounts = useMemo(() => {
      const counts = { EASY: 0, NORMAL: 0, HARD: 0, HELL: 0 };
      if (loadedBank && Array.isArray(loadedBank.questions)) {
        loadedBank.questions.forEach(q => {
          const d = normalizeDiff(q.difficulty);
          if (d) counts[d]++;
        });
        return counts;
      }
      return readNormalizedCounts(currentTopicMeta?.counts);
    }, [loadedBank, currentTopicMeta]);

    const domains = useMemo(() => {
      const set = new Set();
      practiceTopics.forEach(t => set.add(t.domainLabel));
      return Array.from(set);
    }, [practiceTopics]);

    const filteredTopics = useMemo(() => {
      if (domainFilter === "ALL") return practiceTopics;
      return practiceTopics.filter(t => t.domainLabel === domainFilter);
    }, [practiceTopics, domainFilter]);

    // =====================================================================
    // 按下「開始」：確認題庫可用 -> 立即鎖定並扣除 1 次今日獎勵機會（防跳出洗題）
    // =====================================================================
    const startPracticeRound = async (diffOverride, skipConfirm = false) => {
      const targetDiff = normalizeDiff(diffOverride || selectedDiff) || "EASY";
      const diffMeta = DIFF_CONFIG[targetDiff];
      if (!currentTopicMeta?.questionBankUrl || startingRound) return;

      const usedSoFar = quotaInfo ? (Number(quotaInfo.dailyRewardCount) || 0) : 0;
      const preview = isTeacherPreviewMode();

      // 若學生今日仍有獎勵額度（< 3），開局前清楚提醒「一按開始即扣除 1 次機會」
      if (!preview && !skipConfirm && usedSoFar < 3) {
        const msg = lang === "en"
          ? `Start [${selectedTopicKey} · ${diffMeta.en} (+${diffMeta.points} pts)]?\n\n⚠️ Starting immediately uses 1 of your 3 daily reward chances (even if you quit or refresh mid-round). Proceed?`
          : `確定開始【${selectedTopicKey} · ${diffMeta.zh}（完成可獲 +${diffMeta.points} 積分）】？\n\n⚠️ 注意：按下確定即會扣除 1 次「今日獎勵」機會！中途跳出或重整網頁將視作放棄該次機會，不獲退還。`;
        if (!confirm(msg)) return;
      }

      try {
        setStartingRound(true);
        // 1. 先在本地載入及洗牌題目（確保題庫無誤才扣雲端額度！）
        const bank = loadedBank || await fetchQuestionBankJson(currentTopicMeta.questionBankUrl, false);
        const allQs = Array.isArray(bank?.questions) ? bank.questions : [];
        const pool = allQs.filter(q => normalizeDiff(q.difficulty) === targetDiff);

        if (pool.length === 0) {
          alert(lang === "en" ? "No questions in this difficulty yet." : "此難度暫時未有題目，請選擇其他難度。");
          return;
        }

        const picked = shuffleArray(pool).slice(0, 5).map(q => ({
          ...q,
          shuffledOptions: shuffleArray(q.options || [])
        }));

        // 2. 向 GameHub 鎖定並扣除 1 次今日獎勵機會（老師預覽模式除外）
        let ticketRes = { reason: "PREVIEW", hasTicket: false, ticketId: null };
        if (!preview) {
          ticketRes = await startRoundAndLockQuota(student, db, {
            topicId: selectedTopicKey,
            difficulty: targetDiff,
            potentialPoints: diffMeta.points
          });

          if (ticketRes && typeof ticketRes.dailyRewardCount === "number") {
            const nextQuota = {
              points: ticketRes.points ?? quotaInfo?.points ?? 0,
              dailyRewardCount: ticketRes.dailyRewardCount,
              dailyDate: getHkDateString()
            };
            setQuotaInfo(nextQuota);
            if (typeof onPointsUpdated === "function") {
              onPointsUpdated({ points: nextQuota.points, dailyRewardCount: nextQuota.dailyRewardCount });
            }
          }
        }

        settledTicketRef.current = "";
        setSelectedDiff(targetDiff);
        setRoundTicket(ticketRes);
        setQuizItems(picked);
        setCurrentIdx(0);
        setAnswersMap({});
        setRewardState(null);
        setStage("quiz");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (err) {
        alert((lang === "en" ? "Failed to start practice: " : "啟動練習失敗：") + err.message);
      } finally {
        setStartingRound(false);
      }
    };

    const handleSelectOption = (optId) => {
      if (answersMap[currentIdx] !== undefined) return;
      setAnswersMap(prev => ({ ...prev, [currentIdx]: optId }));
    };

    // =====================================================================
    // 完成最後一題按結算：若有本局鎖定 Ticket，派發對應難度積分（不重複扣次數）
    // =====================================================================
    const finishAndSettlePoints = async () => {
      setStage("result");
      window.scrollTo({ top: 0, behavior: "smooth" });

      const correctCount = quizItems.reduce((acc, q, idx) => {
        return acc + (String(answersMap[idx]) === String(q.answer) ? 1 : 0);
      }, 0);

      if (isTeacherPreviewMode()) {
        setRewardState({ status: "preview", data: null });
        return;
      }

      // 開局時今日已滿 3/3 次（無入場券）-> 0 次 Firebase 寫入，直接顯示無獎完成
      if (!roundTicket?.hasTicket || !roundTicket?.ticketId) {
        if (roundTicket?.reason === "NO_GAME_HUB") {
          setRewardState({ status: "error", msg: "NO_GAME_HUB" });
        } else {
          setRewardState({
            status: "no_quota",
            data: {
              points: quotaInfo?.points ?? 0,
              dailyRewardCount: quotaInfo?.dailyRewardCount ?? 3
            }
          });
        }
        return;
      }

      if (settledTicketRef.current === roundTicket.ticketId) return;
      settledTicketRef.current = roundTicket.ticketId;

      setRewardState({ status: "loading", data: null });
      try {
        const res = await claimTicketRewardOnFinish(student, db, roundTicket.ticketId, {
          correct: correctCount,
          total: quizItems.length
        });
        setRewardState({ status: "done", data: res });
        if (res && typeof res.points === "number") {
          setQuotaInfo({
            points: res.points,
            dailyRewardCount: res.dailyRewardCount,
            dailyDate: getHkDateString()
          });
          if (typeof onPointsUpdated === "function") {
            onPointsUpdated({ points: res.points, dailyRewardCount: res.dailyRewardCount });
          }
        }
      } catch (err) {
        console.warn("結算派分失敗:", err);
        setRewardState({ status: "error", msg: err?.message || "積分連線異常" });
      }
    };

    // 頂部標題 + 今日獎勵狀態與香港午夜 00:00 重置時間卡
    const usedCount = Math.min(3, Number(quotaInfo?.dailyRewardCount) || 0);
    const remainCount = Math.max(0, 3 - usedCount);

    const renderTopHeaderAndQuotaBar = () =>
      h("div", { className: "space-y-4" },
        h("div", { className: "flex flex-wrap items-start justify-between gap-3" },
          h("div", null,
            h("h2", { className: "text-2xl font-black text-slate-800" },
              lang === "en" ? "🎯 Bilingual Topic Practice" : "🎯 雙語課題操練"
            ),
            h("p", { className: "text-sm text-slate-500 mt-1" },
              lang === "en"
                ? "Rewards: EASY +3 · NORMAL +5 · HARD +8 · HELL +10 (1 daily chance is used immediately upon starting)."
                : "獎勵積分：EASY +3 · NORMAL +5 · HARD +8 · HELL +10（按下開始即扣除 1 次今日獎勵機會，防中途跳出洗題）。"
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

        // 今日跨科獎勵進度與午夜 00:00 重置倒數橫幅
        h("div", {
          className: "rounded-3xl border p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs " +
            (remainCount > 0 ? "bg-amber-50/80 border-amber-200" : "bg-slate-100 border-slate-200")
        },
          h("div", { className: "flex flex-wrap items-center gap-2.5" },
            h("span", {
              className: "px-3 py-1 rounded-xl text-xs font-black " +
                (remainCount > 0 ? "bg-amber-500 text-white" : "bg-slate-500 text-white")
            }, lang === "en"
              ? `🎟️ Today's Reward Quota: ${usedCount} / 3 used`
              : `🎟️ 今日獎勵已用：${usedCount} / 3 次（剩餘 ${remainCount} 次有獎機會）`
            ),
            h("span", { className: "text-xs font-bold text-slate-600" },
              remainCount > 0
                ? (lang === "en" ? "Physics & Chemistry share 3 daily reward chances." : "物理＋化學跨科共用每日 3 次有獎額度")
                : (lang === "en" ? "Daily reward limit reached — free unlimited practice active!" : "今日有獎額度已滿，現可無限次自由刷題溫習！")
            )
          ),
          h("div", { className: "text-xs font-black text-indigo-700 bg-white/90 border border-indigo-100 px-3 py-1.5 rounded-xl mono" },
            lang === "en"
              ? `🕛 Resets daily at 00:00 HKT (in ${countdownStr})`
              : `🕛 每日香港時間 00:00 重置（倒數 ${countdownStr}）`
          )
        )
      );

    if (loadingIndex) {
      return h("div", { className: "bg-white rounded-3xl border p-12 text-center text-slate-400 font-bold" },
        lang === "en" ? "Loading practice topics..." : "正在載入課題操練題庫目錄…"
      );
    }

    if (practiceTopics.length === 0) {
      return h("div", { className: "space-y-5" },
        renderTopHeaderAndQuotaBar(),
        h("div", { className: "bg-white rounded-3xl border p-12 text-center text-slate-400" },
          lang === "en" ? "No published practice topics yet." : "目前尚未有開放操練的課題題庫。"
        )
      );
    }

    // =======================================================================
    // 畫面二：作答進行中 (stage === "quiz")
    // =======================================================================
    if (stage === "quiz" && quizItems.length > 0) {
      const q = quizItems[currentIdx];
      const chosenId = answersMap[currentIdx];
      const hasAnswered = chosenId !== undefined;
      const isLast = currentIdx === quizItems.length - 1;
      const diffMeta = DIFF_CONFIG[selectedDiff] || DIFF_CONFIG.EASY;
      const topicTitle = pickBilingual(currentTopicMeta?.titleZh, currentTopicMeta?.titleEn, lang) || selectedTopicKey;
      const stemText = pickBilingual(q.stem?.zh, q.stem?.en, lang);
      const expText = pickBilingual(q.explanation?.zh, q.explanation?.en, lang);
      const SLOT_LETTERS = ["A", "B", "C", "D"];

      const correctSlotIdx = (q.shuffledOptions || []).findIndex(o => String(o.id) === String(q.answer));
      const correctSlotLetter = correctSlotIdx >= 0 ? SLOT_LETTERS[correctSlotIdx] : "";

      return h("div", { className: "space-y-5" },
        renderTopHeaderAndQuotaBar(),

        h("div", { className: "bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5" },
          // 本回合入場券狀態提示列
          h("div", { className: "flex flex-wrap items-center justify-between gap-2 pb-3 border-b" },
            h("div", { className: "flex flex-wrap items-center gap-2" },
              h("span", { className: "px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-black mono" }, selectedTopicKey),
              h("span", { className: "font-bold text-sm text-slate-700" }, topicTitle),
              h("span", { className: `px-2.5 py-0.5 rounded-full text-xs font-black border ${diffMeta.cls}` },
                `${lang === "en" ? diffMeta.en : diffMeta.zh} (+${diffMeta.points}💎)`
              ),
              roundTicket?.hasTicket
                ? h("span", { className: "px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-900" },
                    lang === "en" ? `🎟️ Quota Locked (+${diffMeta.points} pts on finish)` : `🎟️ 已使用 1 次今日獎勵（完場獲 +${diffMeta.points} 分）`
                  )
                : h("span", { className: "px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600" },
                    lang === "en" ? "Free Practice Mode (0 pts)" : "無獎自由溫習模式"
                  )
            ),
            h("button", {
              type: "button",
              onClick: () => {
                const warnMsg = roundTicket?.hasTicket
                  ? (lang === "en"
                      ? `⚠️ 1 daily reward chance has ALREADY been used for this round! Quitting now forfeits the +${diffMeta.points} points and will NOT refund your chance. Quit anyway?`
                      : `⚠️ 本回合已扣除 1 次「今日獎勵」機會！現在中途離開將無法領取 +${diffMeta.points} 積分，且機會不獲退還。確定放棄並離開？`)
                  : (lang === "en" ? "Quit current practice round?" : "確定離開本次自由練習？");
                if (confirm(warnMsg)) {
                  setStage("select");
                }
              },
              className: "text-xs font-bold text-slate-400 hover:text-rose-600 px-2 py-1"
            }, lang === "en" ? "✕ Quit" : "✕ 離開練習")
          ),

          // 題號進度條
          h("div", { className: "space-y-1.5" },
            h("div", { className: "flex justify-between text-xs font-black text-slate-500" },
              h("span", null, lang === "en" ? `Question ${currentIdx + 1} of ${quizItems.length}` : `第 ${currentIdx + 1} / ${quizItems.length} 題`),
              h("span", null, `${Math.round(((currentIdx + (hasAnswered ? 1 : 0)) / quizItems.length) * 100)}%`)
            ),
            h("div", { className: "w-full h-2.5 bg-slate-100 rounded-full overflow-hidden" },
              h("div", {
                className: "h-full bg-indigo-600 transition-all duration-300",
                style: { width: `${((currentIdx + (hasAnswered ? 1 : 0)) / quizItems.length) * 100}%` }
              })
            )
          ),

          // 題幹
          h("div", { className: "text-base sm:text-lg font-bold text-slate-800 leading-relaxed whitespace-pre-line bg-slate-50/80 rounded-2xl p-4 border border-slate-100" },
            stemText
          ),

          // 4 個隨機洗牌選項按鈕
          h("div", { className: "space-y-2.5" },
            (q.shuffledOptions || []).map((opt, idx) => {
              const letter = SLOT_LETTERS[idx] || String(idx + 1);
              const optText = pickBilingual(opt.zh, opt.en, lang);
              const isCorrectOpt = String(opt.id) === String(q.answer);
              const isChosen = String(chosenId) === String(opt.id);

              let btnStyle = "bg-white hover:bg-indigo-50/60 border-slate-200 text-slate-800";
              let badgeStyle = "bg-slate-100 text-slate-700";

              if (hasAnswered) {
                if (isCorrectOpt) {
                  btnStyle = "bg-emerald-50 border-emerald-400 text-emerald-950 ring-2 ring-emerald-200";
                  badgeStyle = "bg-emerald-600 text-white";
                } else if (isChosen && !isCorrectOpt) {
                  btnStyle = "bg-rose-50 border-rose-400 text-rose-950 ring-2 ring-rose-200";
                  badgeStyle = "bg-rose-600 text-white";
                } else {
                  btnStyle = "bg-slate-50 border-slate-200 text-slate-400 opacity-75";
                  badgeStyle = "bg-slate-200 text-slate-500";
                }
              }

              return h("button", {
                key: opt.id || idx,
                type: "button",
                disabled: hasAnswered,
                onClick: () => handleSelectOption(opt.id),
                className: `w-full text-left p-4 rounded-2xl border transition flex items-start gap-3 ${btnStyle}`
              },
                h("span", { className: `w-7 h-7 rounded-xl font-black text-xs flex items-center justify-center shrink-0 mt-0.5 ${badgeStyle}` }, letter),
                h("span", { className: "font-semibold text-sm sm:text-base flex-1 leading-snug" }, optText),
                hasAnswered && isCorrectOpt && h("span", { className: "text-emerald-600 font-black text-sm shrink-0" }, "✓"),
                hasAnswered && isChosen && !isCorrectOpt && h("span", { className: "text-rose-600 font-black text-sm shrink-0" }, "✕")
              );
            })
          ),

          // 即時正誤與雙語詳解
          hasAnswered && h("div", { className: "space-y-4 pt-2" },
            h("div", {
              className: "rounded-2xl border p-4 space-y-1.5 " +
                (String(chosenId) === String(q.answer)
                  ? "bg-emerald-50/90 border-emerald-200 text-emerald-950"
                  : "bg-amber-50/90 border-amber-200 text-slate-900")
            },
              h("div", { className: "font-black text-sm" },
                String(chosenId) === String(q.answer)
                  ? (lang === "en" ? "🎉 Correct!" : "🎉 答對了！")
                  : (lang === "en" ? `💡 Not quite — Correct option is ${correctSlotLetter}` : `💡 答錯了，正確選項為 ${correctSlotLetter}`)
              ),
              expText && h("div", { className: "text-sm leading-relaxed whitespace-pre-line text-slate-700 pt-1" },
                expText
              )
            ),

            h("div", { className: "flex justify-end" },
              !isLast
                ? h("button", {
                    type: "button",
                    onClick: () => setCurrentIdx(i => i + 1),
                    className: "bg-indigo-600 hover:bg-indigo-700 text-white font-black px-6 py-3 rounded-2xl text-sm shadow-sm transition"
                  }, lang === "en" ? "Next Question →" : "下一題 →")
                : h("button", {
                    type: "button",
                    onClick: finishAndSettlePoints,
                    className: "bg-emerald-600 hover:bg-emerald-700 text-white font-black px-6 py-3 rounded-2xl text-sm shadow-sm transition"
                  }, roundTicket?.hasTicket
                    ? (lang === "en" ? `🏆 Finish & Claim +${diffMeta.points} Pts` : `🏆 完成並領取 +${diffMeta.points} 積分`)
                    : (lang === "en" ? "🏆 Finish Practice" : "🏆 完成練習並檢視成績")
                  )
            )
          )
        )
      );
    }

    // =======================================================================
    // 畫面三：完成結算與跨科積分通知 (stage === "result")
    // =======================================================================
    if (stage === "result") {
      const correctCount = quizItems.reduce((acc, q, idx) => {
        return acc + (String(answersMap[idx]) === String(q.answer) ? 1 : 0);
      }, 0);
      const pct = quizItems.length ? Math.round((correctCount / quizItems.length) * 100) : 0;
      const topicTitle = pickBilingual(currentTopicMeta?.titleZh, currentTopicMeta?.titleEn, lang) || selectedTopicKey;
      const diffMeta = DIFF_CONFIG[selectedDiff] || DIFF_CONFIG.EASY;

      return h("div", { className: "space-y-5" },
        renderTopHeaderAndQuotaBar(),

        h("div", { className: "bg-white rounded-3xl border p-6 sm:p-8 shadow-sm text-center space-y-4" },
          h("div", { className: "inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-black" },
            `${selectedTopicKey} · ${topicTitle} · ${lang === "en" ? diffMeta.en : diffMeta.zh} (+${diffMeta.points}💎)`
          ),
          h("div", { className: "text-4xl sm:text-5xl font-black text-slate-800" },
            `${correctCount} / ${quizItems.length}`,
            h("span", { className: "text-xl text-indigo-600 ml-2" }, `(${pct}%)`)
          ),

          rewardState?.status === "loading" && h("div", { className: "max-w-lg mx-auto rounded-2xl bg-slate-50 border p-3.5 text-sm font-bold text-slate-600" },
            lang === "en" ? "Claiming reward points from RPG Hub..." : "正在憑本局入場券領取跨科自習積分…"
          ),

          rewardState?.status === "preview" && h("div", { className: "max-w-lg mx-auto rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm font-bold text-amber-900" },
            lang === "en"
              ? `👀 Teacher Preview Mode: Would award +${diffMeta.points} pts (student's daily quota was NOT consumed).`
              : `👀 老師預覽模式：已完成結算模擬（正式模式下可獲 +${diffMeta.points} 分；預覽不會消耗學生的每日獎勵次數）。`
          ),

          rewardState?.status === "done" && rewardState.data?.reason === "OK" && h("div", {
            className: "max-w-lg mx-auto rounded-2xl bg-emerald-50 border border-emerald-300 p-4 space-y-1 text-emerald-950"
          },
            h("div", { className: "text-base font-black" },
              lang === "en"
                ? `💎 +${rewardState.data.awarded} Cross-Subject Points Awarded!`
                : `💎 恭喜獲得 +${rewardState.data.awarded} 跨科自習積分！`
            ),
            h("div", { className: "text-xs font-bold text-emerald-800" },
              lang === "en"
                ? `Today's Quota Used: ${rewardState.data.dailyRewardCount}/3 · Total Points: ${rewardState.data.points} · Resets at 00:00 HKT (${countdownStr})`
                : `今日獎勵進度：${rewardState.data.dailyRewardCount} / 3 次 · 目前總積分：${rewardState.data.points} 分 · 重置倒數：${countdownStr}`
            )
          ),

          rewardState?.status === "done" && rewardState.data?.reason === "BELOW_PASS_RATIO" && h("div", {
            className: "max-w-lg mx-auto rounded-2xl bg-amber-50 border border-amber-300 p-4 space-y-1 text-amber-950"
          },
            h("div", { className: "text-sm font-black" },
              lang === "en"
                ? `⚠️ Accuracy below ${Math.round(MIN_PASS_RATIO * 100)}% threshold — 0 points awarded for this attempt.`
                : `⚠️ 答對率未達 ${Math.round(MIN_PASS_RATIO * 100)}% 領獎門檻，本次機會未能獲得積分。`
            )
          ),

          rewardState?.status === "no_quota" && h("div", {
            className: "max-w-lg mx-auto rounded-2xl bg-sky-50 border border-sky-200 p-4 space-y-1 text-sky-950"
          },
            h("div", { className: "text-sm font-black" },
              lang === "en"
                ? "✅ Practice Completed! (Daily 3/3 reward chances already used)"
                : "✅ 自由溫習完成！（你今日的 3/3 次獎勵機會已用完，本次不額外加分）"
            ),
            h("div", { className: "text-xs font-semibold text-sky-800" },
              lang === "en"
                ? `Total Points: ${rewardState.data.points} · Quota resets at 00:00 HKT (in ${countdownStr})`
                : `目前總積分：${rewardState.data.points} 分 · 每日香港時間 00:00 重置額度（尚餘 ${countdownStr}）`
            )
          ),

          rewardState?.status === "error" && h("div", {
            className: "max-w-lg mx-auto rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-bold text-rose-800"
          },
            lang === "en"
              ? "Practice completed, but RPG Game Hub points could not be synced right now."
              : "練習已完成，但暫時未能連線至跨科積分庫（請確認已設定 meta/gameHubConfig）。"
          ),

          h("div", { className: "flex flex-wrap justify-center gap-3 pt-2" },
            h("button", {
              type: "button",
              disabled: startingRound,
              onClick: () => startPracticeRound(selectedDiff, false),
              className: "bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-black px-5 py-2.5 rounded-2xl text-sm shadow-sm transition"
            }, lang === "en" ? "🔄 Practice Again (Reshuffle)" : "🔄 同難度再練一次（重新抽題洗牌）"),
            h("button", {
              type: "button",
              onClick: () => setStage("select"),
              className: "bg-slate-100 hover:bg-slate-200 text-slate-700 font-black px-5 py-2.5 rounded-2xl text-sm transition"
            }, lang === "en" ? "🎚️ Change Topic / Difficulty" : "🎚️ 轉換課題或難度")
          )
        ),

        // 本回合題目與詳解重溫
        h("div", { className: "bg-white rounded-3xl border p-5 sm:p-6 shadow-sm space-y-4" },
          h("h3", { className: "font-black text-base text-slate-800" },
            lang === "en" ? "📝 Round Review & Explanations" : "📝 本次題目與詳解重溫"
          ),
          h("div", { className: "space-y-3" },
            quizItems.map((q, idx) => {
              const chosenId = answersMap[idx];
              const isCorrect = String(chosenId) === String(q.answer);
              const chosenOpt = (q.shuffledOptions || []).find(o => String(o.id) === String(chosenId));
              const rightOpt = (q.shuffledOptions || []).find(o => String(o.id) === String(q.answer));
              return h("div", {
                key: q.id || idx,
                className: "rounded-2xl border p-4 space-y-2 " + (isCorrect ? "border-emerald-200 bg-emerald-50/30" : "border-rose-200 bg-rose-50/30")
              },
                h("div", { className: "flex items-center justify-between gap-2" },
                  h("span", { className: "text-xs font-black text-slate-500" }, `#${idx + 1}`),
                  h("span", {
                    className: "text-xs font-black px-2.5 py-0.5 rounded-full " +
                      (isCorrect ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")
                  }, isCorrect ? (lang === "en" ? "✓ Correct" : "✓ 答對") : (lang === "en" ? "✕ Incorrect" : "✕ 答錯"))
                ),
                h("div", { className: "font-bold text-sm text-slate-800 whitespace-pre-line" },
                  pickBilingual(q.stem?.zh, q.stem?.en, lang)
                ),
                !isCorrect && chosenOpt && h("div", { className: "text-xs font-bold text-rose-700" },
                  (lang === "en" ? "Your choice: " : "你的選擇：") + pickBilingual(chosenOpt.zh, chosenOpt.en, lang)
                ),
                rightOpt && h("div", { className: "text-xs font-bold text-emerald-700" },
                  (lang === "en" ? "Correct answer: " : "正確答案：") + pickBilingual(rightOpt.zh, rightOpt.en, lang)
                ),
                (q.explanation?.zh || q.explanation?.en) && h("div", { className: "text-xs text-slate-600 bg-white/80 rounded-xl p-3 border whitespace-pre-line" },
                  "💡 " + pickBilingual(q.explanation?.zh, q.explanation?.en, lang)
                )
              );
            })
          )
        )
      );
    }

    // =======================================================================
    // 畫面一：選擇課題與難度 (stage === "select")
    // =======================================================================
    const selectedDiffCount = Number(liveCounts[selectedDiff]) || 0;
    const selectedDiffMeta = DIFF_CONFIG[selectedDiff] || DIFF_CONFIG.EASY;

    return h("div", { className: "space-y-5" },
      renderTopHeaderAndQuotaBar(),

      // Step 1: 選擇課題
      h("div", { className: "bg-white rounded-3xl border p-5 shadow-sm space-y-4" },
        h("div", { className: "text-base font-black text-slate-800" },
          lang === "en" ? "① Select a Topic" : "① 選擇操練課題"
        ),
        domains.length > 1 && h("div", { className: "flex flex-wrap gap-2" },
          h("button", {
            type: "button",
            onClick: () => setDomainFilter("ALL"),
            className: "px-3 py-1 rounded-full text-xs font-black border " +
              (domainFilter === "ALL" ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600 border-slate-200")
          }, lang === "en" ? "All" : "全部"),
          domains.map(dom =>
            h("button", {
              key: dom,
              type: "button",
              onClick: () => setDomainFilter(dom),
              className: "px-3 py-1 rounded-full text-xs font-black border " +
                (domainFilter === dom ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600 border-slate-200")
            }, dom)
          )
        ),

        h("div", { className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" },
          filteredTopics.map(t => {
            const active = t.key === selectedTopicKey;
            const title = pickBilingual(t.titleZh, t.titleEn, lang) || t.key;
            return h("button", {
              key: t.key,
              type: "button",
              onClick: () => setSelectedTopicKey(t.key),
              className: "text-left p-4 rounded-2xl border transition " +
                (active ? "bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200" : "bg-slate-50/60 hover:bg-slate-100 border-slate-200")
            },
              h("div", { className: "flex items-center justify-between gap-2" },
                h("span", { className: "text-xs font-black mono text-indigo-700" }, t.key),
                h("span", { className: "text-[11px] font-bold text-slate-400" }, t.domainLabel)
              ),
              h("div", { className: "font-black text-sm text-slate-800 mt-1 line-clamp-2" }, title)
            );
          })
        )
      ),

      // Step 2: 選擇難度並開始
      currentTopicMeta && h("div", { className: "bg-white rounded-3xl border p-5 shadow-sm space-y-4" },
        h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
          h("div", { className: "text-base font-black text-slate-800" },
            lang === "en" ? "② Select Difficulty & Reward Tier" : "② 選擇挑戰難度與獎勵分數"
          ),
          bankLoading && h("span", { className: "text-xs font-bold text-indigo-600" },
            lang === "en" ? "Checking question pool..." : "正在同步題庫題數…"
          )
        ),

        bankError && h("div", { className: "rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-bold text-rose-700" },
          (lang === "en" ? "Question bank error: " : "題庫檔案暫時無法讀取：") + bankError
        ),

        h("div", { className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" },
          DIFFICULTIES.map(d => {
            const meta = DIFF_CONFIG[d];
            const cnt = Number(liveCounts[d]) || 0;
            const active = selectedDiff === d;
            const disabled = cnt === 0;
            return h("button", {
              key: d,
              type: "button",
              disabled,
              onClick: () => setSelectedDiff(d),
              className: "text-left p-4 rounded-2xl border transition " +
                (disabled
                  ? "bg-slate-50 border-slate-200 text-slate-300 cursor-not-allowed opacity-60"
                  : active ? meta.activeCls : `${meta.cls} hover:opacity-90`)
            },
              h("div", { className: "flex items-center justify-between gap-1" },
                h("span", { className: "font-black text-sm" }, lang === "en" ? meta.en : meta.zh),
                h("span", {
                  className: "px-2 py-0.5 rounded-lg text-xs font-black " +
                    (active && !disabled ? "bg-white/20 text-white" : "bg-white/80 text-slate-800")
                }, `+${meta.points} 💎`)
              ),
              h("div", { className: "text-xs mt-1.5 opacity-90" }, lang === "en" ? meta.descEn : meta.descZh),
              h("div", { className: "text-xs font-black mt-3 pt-2 border-t border-current/15 flex justify-between" },
                h("span", null, disabled
                  ? (lang === "en" ? "Coming soon" : "準備中")
                  : cnt >= 5
                    ? (lang === "en" ? "Draws 5 MCQs" : "隨機抽 5 題")
                    : (lang === "en" ? `Demo (${cnt} Q)` : `示範池（共 ${cnt} 題）`)
                ),
                h("span", null, `${cnt} Q`)
              )
            );
          })
        ),

        h("div", { className: "pt-2 flex flex-wrap items-center justify-between gap-3" },
          h("div", { className: "text-xs text-slate-500 font-semibold space-y-0.5" },
            h("div", null,
              remainCount > 0
                ? (lang === "en"
                    ? `⚠️ Clicking Start immediately uses 1 daily reward chance (Remaining today: ${remainCount}/3).`
                    : `⚠️ 按下開始即會使用 1 次今日獎勵機會（今日尚餘 ${remainCount}/3 次，中途跳出不獲退還）。`)
                : (lang === "en"
                    ? "Today's 3 reward chances are used up. You may practice freely with 0 point cost!"
                    : "你今日的 3 次有獎機會已用完，現在開始屬於自由溫習模式（不加分、無限任做）。")
            )
          ),
          h("button", {
            type: "button",
            disabled: bankLoading || startingRound || selectedDiffCount === 0 || !!bankError,
            onClick: () => startPracticeRound(selectedDiff, false),
            className: "bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-black px-7 py-3.5 rounded-2xl text-base shadow-md transition"
          }, startingRound
            ? (lang === "en" ? "Locking Quota..." : "正在鎖定機會並抽題…")
            : remainCount > 0
              ? (lang === "en" ? `🚀 Start (${selectedDiff} +${selectedDiffMeta.points}💎)` : `🚀 開始操練（完成獲 +${selectedDiffMeta.points}💎）`)
              : (lang === "en" ? "🚀 Start Free Practice" : "🚀 開始自由刷題（無獎模式）")
          )
        )
      )
    );
  }

  window.SelfStudyTeacherView = SelfStudyTeacherView;
  window.SelfStudyStudentNotesView = SelfStudyStudentNotesView;
  window.SelfStudyStudentPracticeView = SelfStudyStudentPracticeView;
})();

/**
 * Hoyu Physics / Chemistry Self-Study Plugin v2.0 (Interactive Schema v2.0 + Teacher Daily History)
 * - Types: mc | multi | short (numeric+tolerance+unit / text) | hotspot | drag (list & diagram overlay)
 * - Media: Inline responsive <svg> & static images (0 Firebase reads)
 * - Rewards: EASY +3 | NORMAL (MEDIUM) +5 | HARD +8 | HELL +10 (Locks 1/3 quota on start)
 */
(function () {
  "use strict";

  const h = React.createElement;
  const { useState, useEffect, useMemo, useRef } = React;

  const MIN_PASS_RATIO = 0;
  const IS_CHEM = /chem/i.test(window.SUBJECT_CODE || "") || /chem/i.test(location.pathname || "") || /chem/i.test(document.title || "");
  const SUBJECT_TAG = IS_CHEM ? "CHEM" : "PHY";
  const CACHE_PREFIX = IS_CHEM ? "chem_p0_" : "phy_p0_";
  const CACHE_KEY_INDEX = `${CACHE_PREFIX}selfStudyIndex`;
  const DAILY_LOG_COLLECTION = "selfStudyDailyLogs";

  const DIFFICULTIES = ["EASY", "NORMAL", "HARD", "HELL"];
  const DIFF_CONFIG = {
    EASY: { points: 3, zh: "EASY 基礎", en: "EASY Basic", descZh: "基本定義、單位與直接公式運算", descEn: "Definitions, SI units & direct formulas", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", activeCls: "bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-200" },
    NORMAL: { points: 5, zh: "NORMAL 標準", en: "NORMAL Standard", descZh: "HKDSE 常規計算、概念與實驗圖題", descEn: "Standard HKDSE calculations & diagrams", cls: "bg-sky-50 text-sky-700 border-sky-200", activeCls: "bg-sky-600 text-white border-sky-600 ring-2 ring-sky-200" },
    HARD: { points: 8, zh: "HARD 進階", en: "HARD Advanced", descZh: "多步推理、圖表分析、多選與配對", descEn: "Multi-step reasoning, graphs & multi-select", cls: "bg-amber-50 text-amber-700 border-amber-200", activeCls: "bg-amber-600 text-white border-amber-600 ring-2 ring-amber-200" },
    HELL: { points: 10, zh: "HELL 地獄挑戰", en: "HELL Challenge", descZh: "DSE 5*–5** 陷阱題與實驗誤差推斷", descEn: "Lv 5*–5** traps & error analysis", cls: "bg-rose-50 text-rose-700 border-rose-200", activeCls: "bg-rose-600 text-white border-rose-600 ring-2 ring-rose-200" }
  };

  const QUESTION_TYPES = {
    mc: { zh: "單選 MC", en: "Single Choice", badge: "bg-slate-100 text-slate-700 border-slate-200" },
    multi: { zh: "多選題", en: "Multi-Select", badge: "bg-violet-50 text-violet-700 border-violet-200" },
    short: { zh: "短答／計算", en: "Short / Calc", badge: "bg-sky-50 text-sky-700 border-sky-200" },
    hotspot: { zh: "圖中點選", en: "Diagram Hotspot", badge: "bg-amber-50 text-amber-800 border-amber-200" },
    drag: { zh: "拖拉配對", en: "Drag & Match", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" }
  };

  function normalizeDiff(raw) {
    const u = String(raw || "").trim().toUpperCase();
    if (u === "MEDIUM" || u === "NORMAL") return "NORMAL";
    return DIFF_CONFIG[u] ? u : "";
  }

  function normalizeQuestionType(q) {
    const t = String(q?.type || "mc").trim().toLowerCase();
    if (t === "multiple" || t === "checkbox" || t === "multi_select") return "multi";
    if (t === "numeric" || t === "fill" || t === "short_answer") return "short";
    if (t === "point" || t === "image_click") return "hotspot";
    if (t === "match" || t === "dnd" || t === "drag_drop") return "drag";
    return QUESTION_TYPES[t] ? t : "mc";
  }

  // =========================================================================
  // 香港時區（Asia/Hong_Kong）工具
  // =========================================================================
  function getHkDateString(dateObj) {
    const target = dateObj || new Date();
    try {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(target);
      const y = parts.find(p => p.type === "year")?.value;
      const m = parts.find(p => p.type === "month")?.value;
      const d = parts.find(p => p.type === "day")?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch (_) {}
    return new Date(target.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  }

  function shiftDateStr(yyyyMmDd, deltaDays) {
    const parts = String(yyyyMmDd || "").split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return getHkDateString();
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays, 12, 0, 0)).toISOString().slice(0, 10);
  }

  function formatHkTime(isoStr, includeDate = false) {
    if (!isoStr) return "—";
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return isoStr;
      return new Intl.DateTimeFormat("zh-HK", {
        timeZone: "Asia/Hong_Kong",
        month: includeDate ? "2-digit" : undefined,
        day: includeDate ? "2-digit" : undefined,
        hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
      }).format(d);
    } catch (_) { return isoStr; }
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
  // SVG 等比例處理與 v2.0 統一判分核心
  // =========================================================================
  function parseAndPrepareSvg(rawSvg) {
    const str = String(rawSvg || "").trim();
    if (!str) return { html: "", vbW: 400, vbH: 240, aspect: 0.6 };
    let clean = str.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "").replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, "");
    let vbW = 400, vbH = 240;
    const vbMatch = clean.match(/viewBox\s*=\s*['"]([^'"]+)['"]/i);
    if (vbMatch) {
      const nums = vbMatch[1].trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && nums[2] > 0 && nums[3] > 0) { vbW = nums[2]; vbH = nums[3]; }
    } else {
      const wM = clean.match(/\bwidth\s*=\s*['"](\d+(?:\.\d+)?)/i);
      const hM = clean.match(/\bheight\s*=\s*['"](\d+(?:\.\d+)?)/i);
      if (wM && hM && Number(wM[1]) > 0 && Number(hM[1]) > 0) {
        vbW = Number(wM[1]); vbH = Number(hM[1]);
        clean = clean.replace(/<svg\b/i, `<svg viewBox="0 0 ${vbW} ${vbH}"`);
      }
    }
    clean = clean.replace(/<svg\b([^>]*)>/i, (_, attrs) => {
      const stripped = attrs.replace(/\bwidth\s*=\s*(['"]).*?\1/gi, "").replace(/\bheight\s*=\s*(['"]).*?\1/gi, "");
      return `<svg${stripped} width="100%" height="100%" style="display:block;width:100%;height:100%;">`;
    });
    return { html: clean, vbW, vbH, aspect: vbH / vbW };
  }

  function detectDefaultLang(student) {
    const raw = String(student?.lang || "").trim().toLowerCase();
    return (raw === "en" || raw === "eng" || raw.includes("english") || raw.includes("英")) ? "en" : "zh";
  }

  function pickBilingual(zhText, enText, lang) {
    if (lang === "en") return (enText && String(enText).trim()) ? enText : (zhText || "");
    return (zhText && String(zhText).trim()) ? zhText : (enText || "");
  }

  function isShortNumericMode(q) {
    const m = String(q?.inputMode || "").toLowerCase();
    if (m === "text") return false;
    if (m === "numeric") return true;
    return typeof q?.answer === "number" || q?.tolerance !== undefined;
  }

  function getMultiExpectedIds(q) {
    if (Array.isArray(q?.answers)) return q.answers.map(x => String(x).trim()).filter(Boolean).sort();
    if (Array.isArray(q?.answer)) return q.answer.map(x => String(x).trim()).filter(Boolean).sort();
    return String(q?.answer || "").split(",").map(x => x.trim()).filter(Boolean).sort();
  }

  function isPointInsideZone(pt, zone, aspect = 0.6) {
    if (!pt || !zone) return false;
    if (String(zone.shape || "circle").toLowerCase() === "rect") {
      const zx = Number(zone.x) || 0, zy = Number(zone.y) || 0, zw = Number(zone.w) || 10, zh = Number(zone.h) || 10;
      return pt.x >= zx && pt.x <= zx + zw && pt.y >= zy && pt.y <= zy + zh;
    }
    const cx = Number(zone.x) || 50, cy = Number(zone.y) || 50, r = Number(zone.r) || 8;
    return Math.hypot(pt.x - cx, (pt.y - cy) * (aspect > 0 ? aspect : 0.6)) <= r;
  }

  function getZoneAcceptIds(zone) {
    if (Array.isArray(zone?.acceptIds)) return zone.acceptIds.map(String);
    return (zone?.acceptId !== undefined && zone?.acceptId !== null) ? [String(zone.acceptId)] : [];
  }

  function evaluateQuestion(q, userAns, lang = "zh") {
    const qType = normalizeQuestionType(q);

    if (qType === "mc") {
      const pickedId = userAns !== undefined && userAns !== null ? String(userAns) : "";
      const ansId = String(q.answer ?? "");
      const ok = pickedId !== "" && pickedId === ansId;
      const opts = q.shuffledOptions || q.options || [];
      const pOpt = opts.find(o => String(o.id) === pickedId);
      const rOpt = opts.find(o => String(o.id) === ansId);
      return {
        type: "mc", ok, answered: pickedId !== "", logPick: pickedId || null, logAns: ansId,
        userSummary: pOpt ? pickBilingual(pOpt.zh, pOpt.en, lang) : (pickedId || "—"),
        correctSummary: rOpt ? pickBilingual(rOpt.zh, rOpt.en, lang) : ansId
      };
    }

    if (qType === "multi") {
      const rawArr = Array.isArray(userAns) ? userAns : (Array.isArray(userAns?.selected) ? userAns.selected : []);
      const pickedIds = Array.from(new Set(rawArr.map(x => String(x).trim()).filter(Boolean))).sort();
      const expIds = getMultiExpectedIds(q);
      const ok = pickedIds.length > 0 && pickedIds.length === expIds.length && pickedIds.every((id, i) => id === expIds[i]);
      const opts = q.options || [];
      const mapIds = (ids) => ids.map(id => {
        const f = opts.find(o => String(o.id) === id);
        return f ? `[${id}] ${pickBilingual(f.zh, f.en, lang)}` : `[${id}]`;
      }).join("；");
      return {
        type: "multi", ok, answered: pickedIds.length > 0,
        logPick: pickedIds.length ? pickedIds.join(",") : null, logAns: expIds.join(","),
        userSummary: pickedIds.length ? mapIds(pickedIds) : (lang === "en" ? "(None)" : "（未選擇）"),
        correctSummary: mapIds(expIds)
      };
    }

    if (qType === "short") {
      const valStr = typeof userAns === "object" && userAns !== null ? String(userAns.value ?? "").trim() : String(userAns ?? "").trim();
      const pickedUnit = typeof userAns === "object" && userAns !== null ? String(userAns.unit ?? "").trim() : "";
      const hasUnitSel = Array.isArray(q.unitOptions) && q.unitOptions.length > 0 && Boolean(q.correctUnit);

      if (isShortNumericMode(q)) {
        const num = Number(valStr), target = Number(q.answer);
        const tol = q.tolerance !== undefined ? Math.abs(Number(q.tolerance)) : 0.0001;
        const numOk = valStr !== "" && !isNaN(num) && !isNaN(target) && Math.abs(num - target) <= tol;
        const unitOk = hasUnitSel ? (pickedUnit === String(q.correctUnit).trim()) : true;
        const ok = numOk && unitOk;
        const uDisp = hasUnitSel ? (pickedUnit ? ` ${pickedUnit}` : " (未選單位)") : (q.unitSuffix ? ` ${q.unitSuffix}` : "");
        const ansU = hasUnitSel ? ` ${q.correctUnit}` : (q.unitSuffix ? ` ${q.unitSuffix}` : "");
        const tolDisp = tol > 0.001 ? ` (±${tol})` : "";
        return {
          type: "short", ok, numOk, unitOk, answered: valStr !== "",
          logPick: valStr !== "" ? `${valStr}${hasUnitSel && pickedUnit ? " " + pickedUnit : ""}` : null,
          logAns: `${q.answer}${tolDisp}${ansU}`,
          userSummary: valStr !== "" ? `${valStr}${uDisp}` : "—",
          correctSummary: `${q.answer}${tolDisp}${ansU}`
        };
      } else {
        const accepted = Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0
          ? q.acceptedAnswers.map(s => String(s).trim()).filter(Boolean)
          : [String(q.answer ?? "").trim()].filter(Boolean);
        const norm = s => { const c = String(s).trim().replace(/\s+/g, " "); return q.caseSensitive ? c : c.toLowerCase(); };
        const ok = valStr !== "" && accepted.some(a => norm(a) === norm(valStr));
        return {
          type: "short", ok, answered: valStr !== "",
          logPick: valStr || null, logAns: accepted.join(" / "),
          userSummary: valStr || "—", correctSummary: accepted.join(" / ")
        };
      }
    }

    if (qType === "hotspot") {
      const pts = Array.isArray(userAns?.points) ? userAns.points : [];
      const svgMeta = q.media?.type === "svg" ? parseAndPrepareSvg(q.media.svg) : null;
      const aspect = Number(userAns?.aspect) || svgMeta?.aspect || 0.65;
      const zones = Array.isArray(q.targetZones) ? q.targetZones : [];
      const requireAll = Boolean(q.requireAllZones) && zones.length > 1;
      let ok = false;
      if (pts.length > 0 && zones.length > 0) {
        ok = requireAll
          ? (pts.length === zones.length && zones.every(z => pts.some(pt => isPointInsideZone(pt, z, aspect))))
          : zones.some(z => isPointInsideZone(pts[0], z, aspect));
      }
      const ptStr = pts.map(p => `(${Math.round(p.x)}%, ${Math.round(p.y)}%)`).join(", ");
      const zoneDesc = zones.map((z, i) => pickBilingual(z.label?.zh, z.label?.en, lang) || (lang === "en" ? `Target ${i + 1} (${Math.round(z.x)}%,${Math.round(z.y)}%)` : `目標區 ${i + 1} (${Math.round(z.x)}%,${Math.round(z.y)}%)`)).join(" / ");
      return {
        type: "hotspot", ok, answered: pts.length > 0,
        logPick: ptStr || null, logAns: zoneDesc,
        userSummary: ptStr ? `${ok ? "🎯" : "✕"} ${ptStr}` : "—",
        correctSummary: zoneDesc
      };
    }

    if (qType === "drag") {
      const placements = (userAns && typeof userAns === "object" && userAns.placements) ? userAns.placements : (userAns || {});
      const zones = Array.isArray(q.dropZones) ? q.dropZones : [];
      const drags = Array.isArray(q.draggables) ? q.draggables : [];
      const dTxt = did => { const d = drags.find(x => String(x.id) === String(did)); return d ? pickBilingual(d.zh, d.en, lang) : String(did || "—"); };
      const zTxt = (z, i) => pickBilingual(z.zh, z.en, lang) || z.id || `#${i + 1}`;
      const answered = zones.some(z => Boolean(placements[z.id]));
      const ok = zones.length > 0 && zones.every(z => {
        const p = String(placements[z.id] || "");
        return p !== "" && getZoneAcceptIds(z).includes(p);
      });
      return {
        type: "drag", ok, answered,
        logPick: answered ? zones.map(z => `${z.id}:${placements[z.id] || "-"}`).join(",") : null,
        logAns: zones.map(z => `${z.id}:${getZoneAcceptIds(z).join("|")}`).join(","),
        userSummary: answered ? zones.map((z, i) => `${zTxt(z, i)} ➔ ${placements[z.id] ? dTxt(placements[z.id]) : "—"}`).join("；") : "—",
        correctSummary: zones.map((z, i) => `${zTxt(z, i)} ➔ ${getZoneAcceptIds(z).map(dTxt).join(" / ")}`).join("；")
      };
    }

    return { type: "mc", ok: false, answered: false, logPick: null, logAns: "", userSummary: "—", correctSummary: "—" };
  }

  // =========================================================================
  // 每日操練紀錄寫入（selfStudyDailyLogs/{YYYY-MM-DD}）
  // =========================================================================
  async function logPracticeAttemptStart(subjectDb, student, attemptInfo) {
    if (!subjectDb || !student?.id || !attemptInfo?.attemptId) return;
    try {
      const logDate = attemptInfo.logDate || getHkDateString();
      const nowIso = new Date().toISOString();
      const safeId = String(attemptInfo.attemptId).replace(/[^a-zA-Z0-9_-]/g, "_");
      const items = (attemptInfo.quizItems || []).map((q, idx) => {
        const ev = evaluateQuestion(q, undefined, "zh");
        return {
          qid: String(q.id || `${attemptInfo.topicKey}_${attemptInfo.difficulty}_${idx + 1}`),
          type: normalizeQuestionType(q), pick: null, ans: String(ev.logAns || ""), ok: false,
          s: String(q.stem?.zh || q.stem?.en || "").slice(0, 42)
        };
      });
      const rec = {
        id: safeId, date: logDate, sid: String(student.id), name: student.name || "",
        cls: student.class || "", num: student.num ?? "", cohort: student.cohort || "",
        topic: attemptInfo.topicKey || "", topicZh: attemptInfo.topicZh || "",
        diff: attemptInfo.difficulty || "EASY", status: "STARTED", hasTicket: !!attemptInfo.hasTicket,
        score: 0, total: items.length, pts: 0, startedAt: nowIso, finishedAt: null, items
      };
      await subjectDb.collection(DAILY_LOG_COLLECTION).doc(logDate).set({
        date: logDate, subject: SUBJECT_TAG, updatedAt: nowIso, records: { [safeId]: rec }
      }, { merge: true });
    } catch (e) { console.warn("寫入開局紀錄失敗:", e); }
  }

  async function logPracticeAttemptFinish(subjectDb, student, finishInfo) {
    if (!subjectDb || !student?.id || !finishInfo?.attemptId) return;
    try {
      const logDate = finishInfo.logDate || getHkDateString();
      const nowIso = new Date().toISOString();
      const safeId = String(finishInfo.attemptId).replace(/[^a-zA-Z0-9_-]/g, "_");
      const answersMap = finishInfo.answersMap || {};
      const quizItems = finishInfo.quizItems || [];
      let correctCount = 0;
      const items = quizItems.map((q, idx) => {
        const ev = evaluateQuestion(q, answersMap[idx], "zh");
        if (ev.ok) correctCount++;
        return {
          qid: String(q.id || `${finishInfo.topicKey}_${finishInfo.difficulty}_${idx + 1}`),
          type: ev.type, pick: ev.logPick, ans: String(ev.logAns || ""), ok: ev.ok,
          s: String(q.stem?.zh || q.stem?.en || "").slice(0, 42)
        };
      });
      const rec = {
        id: safeId, date: logDate, sid: String(student.id), name: student.name || "",
        cls: student.class || "", num: student.num ?? "", cohort: student.cohort || "",
        topic: finishInfo.topicKey || "", topicZh: finishInfo.topicZh || "",
        diff: finishInfo.difficulty || "EASY", status: "DONE", hasTicket: !!finishInfo.hasTicket,
        score: correctCount, total: items.length, pts: Number(finishInfo.awardedPoints) || 0,
        startedAt: finishInfo.startedAt || nowIso, finishedAt: nowIso, items
      };
      await subjectDb.collection(DAILY_LOG_COLLECTION).doc(logDate).set({
        date: logDate, subject: SUBJECT_TAG, updatedAt: nowIso, records: { [safeId]: rec }
      }, { merge: true });
    } catch (e) { console.warn("更新完場紀錄失敗:", e); }
  }

  // =========================================================================
  // 跨科 Game Hub 資料庫連線與雙階段交易（開局鎖定 1/3 額度 + 完場領分）
  // =========================================================================
  let __pluginGameDb = null;
  let __pluginGameDbPromise = null;

  async function getPluginGameHubDb(subjectDb) {
    if (__pluginGameDb) return __pluginGameDb;
    if (!window.firebase) return null;
    const existing = (window.firebase.apps || []).find(a => a.name === "hoyuGameHub");
    if (existing) { __pluginGameDb = existing.firestore(); return __pluginGameDb; }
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
        const app = (window.firebase.apps || []).find(a => a.name === "hoyuGameHub") || window.firebase.initializeApp(cfg, "hoyuGameHub");
        __pluginGameDb = app.firestore();
        return __pluginGameDb;
      } catch (e) { console.warn("GameHub 連線失敗:", e); return null; }
    })();
    return __pluginGameDbPromise;
  }

  async function fetchPlayerQuotaStatus(student, subjectDb) {
    if (!student?.id) return null;
    const gDb = await getPluginGameHubDb(subjectDb);
    if (!gDb) return null;
    try {
      const today = getHkDateString();
      const snap = await gDb.collection("players").doc(String(student.id)).get();
      if (!snap.exists) return { points: 0, dailyRewardCount: 0, dailyDate: today };
      const d = snap.data() || {};
      const isToday = d.dailyDate === today;
      return { points: Number(d.points) || 0, dailyRewardCount: isToday ? (Number(d.dailyRewardCount) || 0) : 0, dailyDate: today };
    } catch (e) { return null; }
  }

  async function startRoundAndLockQuota(student, subjectDb, roundInfo) {
    const gDb = await getPluginGameHubDb(subjectDb);
    if (!gDb || !student?.id) return { reason: "NO_GAME_HUB", hasTicket: false, ticketId: null, dailyRewardCount: 0, points: 0 };
    const sid = String(student.id), today = getHkDateString();
    const ticketId = `tk_${SUBJECT_TAG}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const playerRef = gDb.collection("players").doc(sid);

    return await gDb.runTransaction(async (tx) => {
      const snap = await tx.get(playerRef);
      const prev = snap.exists ? (snap.data() || {}) : {};
      const isToday = prev.dailyDate === today;
      const usedCount = isToday ? (Number(prev.dailyRewardCount) || 0) : 0;
      const bySub = isToday && prev.dailyBySubject ? { ...prev.dailyBySubject } : { PHY: 0, CHEM: 0 };
      const curPoints = Number(prev.points) || 0, totalEarned = Number(prev.totalPointsEarned) || 0;

      if (usedCount >= 3) {
        return { reason: "DAILY_LIMIT_REACHED", hasTicket: false, ticketId: null, dailyRewardCount: usedCount, points: curPoints };
      }
      const nextCount = usedCount + 1;
      bySub[SUBJECT_TAG] = (Number(bySub[SUBJECT_TAG]) || 0) + 1;
      const nowIso = new Date().toISOString();

      const payload = {
        studentId: sid, name: student.name || prev.name || "", class: student.class || prev.class || "",
        num: student.num ?? prev.num ?? "", cohort: student.cohort || prev.cohort || "", lang: student.lang || prev.lang || "",
        points: curPoints, totalPointsEarned: totalEarned, gold: Number(prev.gold) || 0,
        dailyDate: today, dailyRewardCount: nextCount, dailyBySubject: bySub,
        activePracticeTicket: {
          ticketId, subject: SUBJECT_TAG, topicId: roundInfo.topicId || "", difficulty: roundInfo.difficulty || "EASY",
          potentialPoints: Number(roundInfo.potentialPoints) || 0, date: today, claimed: false, startedAt: nowIso
        },
        updatedAt: nowIso
      };
      if (!prev.rpg) {
        payload.rpg = {
          job: null, level: 1, exp: 0, unspentStatPoints: 0, maxUnlockedFloor: 1,
          baseStats: { hp: 100, mp: 30, str: 10, vit: 10, agi: 10, int: 10, spr: 10, luk: 10 },
          equipment: { weapon: null, armor: null, accessory: null }, inventory: [], skills: []
        };
      }
      tx.set(playerRef, payload, { merge: true });
      return { reason: "TICKET_LOCKED", hasTicket: true, ticketId, potentialPoints: Number(roundInfo.potentialPoints) || 0, dailyRewardCount: nextCount, points: curPoints };
    });
  }

  async function claimTicketRewardOnFinish(student, subjectDb, ticketId, resultMeta) {
    const gDb = await getPluginGameHubDb(subjectDb);
    if (!gDb || !student?.id) return { awarded: 0, reason: "NO_GAME_HUB", dailyRewardCount: 0, points: 0 };
    const sid = String(student.id), today = getHkDateString();
    const playerRef = gDb.collection("players").doc(sid);

    return await gDb.runTransaction(async (tx) => {
      const snap = await tx.get(playerRef);
      if (!snap.exists) return { awarded: 0, reason: "INVALID_TICKET", dailyRewardCount: 0, points: 0 };
      const prev = snap.data() || {};
      const isToday = prev.dailyDate === today;
      const curCount = isToday ? (Number(prev.dailyRewardCount) || 0) : 0;
      const curPoints = Number(prev.points) || 0, totalEarned = Number(prev.totalPointsEarned) || 0;
      const tk = prev.activePracticeTicket;

      if (!tk || tk.ticketId !== ticketId || tk.claimed === true) {
        return { awarded: 0, reason: "INVALID_OR_CLAIMED_TICKET", dailyRewardCount: curCount, points: curPoints };
      }
      const ratio = resultMeta.total > 0 ? (resultMeta.correct / resultMeta.total) : 0;
      const passed = ratio >= MIN_PASS_RATIO;
      const addPts = passed ? Math.max(0, Number(tk.potentialPoints) || 0) : 0;
      const nowIso = new Date().toISOString();

      const updatePayload = {
        points: curPoints + addPts, totalPointsEarned: totalEarned + addPts,
        activePracticeTicket: { ...tk, claimed: true, claimedAt: nowIso, awarded: addPts, correct: resultMeta.correct, total: resultMeta.total },
        lastPracticeAt: nowIso,
        lastPracticeMeta: { subject: SUBJECT_TAG, topicId: tk.topicId, difficulty: tk.difficulty, correct: resultMeta.correct, total: resultMeta.total, awarded: addPts },
        updatedAt: nowIso
      };
      if (!isToday) { updatePayload.dailyDate = today; updatePayload.dailyRewardCount = 0; updatePayload.dailyBySubject = { PHY: 0, CHEM: 0 }; }
      tx.set(playerRef, updatePayload, { merge: true });
      return { awarded: addPts, reason: passed ? "OK" : "BELOW_PASS_RATIO", dailyRewardCount: isToday ? curCount : 0, points: curPoints + addPts };
    });
  }

  // =========================================================================
  // 快取與題庫載入工具
  // =========================================================================
  const INDEX_TTL_MS = 20 * 60 * 1000;
  let __memIndexCache = null;
  const __questionBankMemCache = {};

  async function loadSelfStudyIndex(db, force = false, cacheKey = CACHE_KEY_INDEX) {
    if (!force && __memIndexCache && Date.now() - __memIndexCache.ts < INDEX_TTL_MS) return __memIndexCache.data;
    if (!force) {
      try {
        const raw = sessionStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.data && Date.now() - (parsed.ts || 0) < INDEX_TTL_MS) { __memIndexCache = parsed; return parsed.data; }
        }
      } catch (_) {}
    }
    if (!db) return { topics: {} };
    const snap = await db.collection("meta").doc("selfStudyIndex").get();
    const data = snap.exists ? (snap.data() || { topics: {} }) : { topics: {} };
    __memIndexCache = { ts: Date.now(), data };
    try { sessionStorage.setItem(cacheKey, JSON.stringify(__memIndexCache)); } catch (_) {}
    return data;
  }

  async function fetchQuestionBankJson(url, force = false) {
    const cleanUrl = String(url || "").trim();
    if (!cleanUrl) throw new Error("未設定題庫 JSON 路徑");
    if (!force && __questionBankMemCache[cleanUrl]) return __questionBankMemCache[cleanUrl];
    const sep = cleanUrl.includes("?") ? "&" : "?";
    const target = force ? `${cleanUrl}${sep}_t=${Date.now()}` : cleanUrl;
    const res = await fetch(target, force ? { cache: "no-store" } : undefined);
    if (!res.ok) throw new Error(`無法載入題庫 (HTTP ${res.status})`);
    const json = await res.json();
    __questionBankMemCache[cleanUrl] = json;
    return json;
  }

  function shuffleArray(list) {
    const arr = Array.isArray(list) ? [...list] : [];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function isTeacherPreviewMode() {
    try { return new URLSearchParams(window.location.search).get("teacherView") === "1"; } catch (_) { return false; }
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

  // =========================================================================
  // v2.0 視覺媒體與五大互動題型元件
  // =========================================================================
  function MediaBlock(props) {
    const { media, lang = "zh", showZones = null, userPoints = null } = props || {};
    if (!media || (!media.svg && !media.url)) return null;
    const caption = pickBilingual(media.caption?.zh || media.alt?.zh, media.caption?.en || media.alt?.en, lang);
    const maxW = Number(media.maxWidth) || 500;

    if (media.type === "svg" && media.svg) {
      const prep = parseAndPrepareSvg(media.svg);
      return h("div", { className: "my-2 flex flex-col items-center" },
        h("div", { className: "w-full bg-white rounded-2xl border border-slate-200 p-2 shadow-2xs", style: { maxWidth: `${maxW}px` } },
          h("div", { className: "relative w-full overflow-hidden rounded-xl select-none", style: { aspectRatio: `${prep.vbW} / ${prep.vbH}` } },
            h("div", { className: "w-full h-full", dangerouslySetInnerHTML: { __html: prep.html } }),
            Array.isArray(showZones) && showZones.map((z, idx) => {
              if (String(z.shape || "circle").toLowerCase() === "rect") {
                return h("div", { key: z.id || idx, className: "absolute border-2 border-dashed border-emerald-500 bg-emerald-400/20 rounded-lg pointer-events-none", style: { left: `${z.x}%`, top: `${z.y}%`, width: `${z.w || 12}%`, height: `${z.h || 12}%` } });
              }
              const r = Number(z.r) || 8;
              return h("div", { key: z.id || idx, className: "absolute border-2 border-dashed border-emerald-500 bg-emerald-400/20 rounded-full pointer-events-none", style: { left: `${z.x}%`, top: `${z.y}%`, width: `${r * 2}%`, aspectRatio: "1 / 1", transform: "translate(-50%, -50%)" } });
            }),
            Array.isArray(userPoints) && userPoints.map((pt, idx) =>
              h("div", { key: idx, className: "absolute w-6 h-6 -ml-3 -mt-3 rounded-full border-2 border-white shadow-md flex items-center justify-center text-[11px] font-black pointer-events-none " + (pt.ok ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"), style: { left: `${pt.x}%`, top: `${pt.y}%` } }, pt.ok ? "✓" : "✕")
            )
          )
        ),
        caption && h("div", { className: "text-xs text-slate-500 font-semibold mt-1.5 text-center" }, caption)
      );
    }

    if (media.url) {
      return h("div", { className: "my-2 flex flex-col items-center" },
        h("div", { className: "bg-white rounded-2xl border border-slate-200 p-2 shadow-2xs", style: { maxWidth: `${maxW}px` } },
          h("img", { src: media.url, alt: caption || "diagram", className: "block max-w-full max-h-80 h-auto rounded-xl mx-auto" })
        ),
        caption && h("div", { className: "text-xs text-slate-500 font-semibold mt-1.5 text-center" }, caption)
      );
    }
    return null;
  }

  function MultiQuestionWidget({ q, lang, submittedAns, onSubmit }) {
    const [draftIds, setDraftIds] = useState([]);
    const hasAnswered = submittedAns !== undefined;
    useEffect(() => { setDraftIds([]); }, [q.id]);

    const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const opts = q.shuffledOptions || q.options || [];
    const expectedIds = getMultiExpectedIds(q);
    const activeIds = hasAnswered ? (Array.isArray(submittedAns) ? submittedAns : []) : draftIds;

    const toggleOpt = (id) => {
      if (hasAnswered) return;
      const sId = String(id);
      setDraftIds(prev => prev.includes(sId) ? prev.filter(x => x !== sId) : [...prev, sId]);
    };

    return h("div", { className: "space-y-3" },
      q.media && h(MediaBlock, { media: q.media, lang }),
      h("div", { className: "text-xs font-black text-violet-700 bg-violet-50 border border-violet-200 rounded-xl px-3 py-2 flex items-center justify-between" },
        h("span", null, lang === "en" ? "☑️ Multi-Select: Tick ALL correct options, then click Confirm." : "☑️ 多選題：請勾選【全部】正確選項（可選多於一項），選好後按「確認提交」。"),
        !hasAnswered && h("span", { className: "mono" }, lang === "en" ? `Selected: ${draftIds.length}` : `已選 ${draftIds.length} 項`)
      ),
      h("div", { className: "space-y-2.5" },
        opts.map((opt, idx) => {
          const sId = String(opt.id);
          const isChecked = activeIds.includes(sId);
          const isExpected = expectedIds.includes(sId);
          let btnStyle = isChecked ? "bg-violet-50 border-violet-500 text-violet-950 ring-2 ring-violet-200" : "bg-white hover:bg-slate-50 border-slate-200 text-slate-800";
          let boxStyle = isChecked ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-500 border-slate-300";
          let statusTag = null;

          if (hasAnswered) {
            if (isExpected && isChecked) {
              btnStyle = "bg-emerald-50 border-emerald-400 text-emerald-950 ring-2 ring-emerald-200";
              boxStyle = "bg-emerald-600 text-white border-emerald-600";
              statusTag = h("span", { className: "text-xs font-black text-emerald-700 shrink-0" }, "✓ 正確");
            } else if (isExpected && !isChecked) {
              btnStyle = "bg-amber-50 border-amber-400 text-amber-950 border-dashed";
              boxStyle = "bg-amber-500 text-white border-amber-500";
              statusTag = h("span", { className: "text-xs font-black text-amber-700 shrink-0" }, lang === "en" ? "Missed" : "漏選");
            } else if (!isExpected && isChecked) {
              btnStyle = "bg-rose-50 border-rose-400 text-rose-950 ring-2 ring-rose-200";
              boxStyle = "bg-rose-600 text-white border-rose-600";
              statusTag = h("span", { className: "text-xs font-black text-rose-700 shrink-0" }, "✕ 誤選");
            } else {
              btnStyle = "bg-slate-50 border-slate-200 text-slate-400 opacity-70";
              boxStyle = "bg-slate-100 text-slate-400 border-slate-200";
            }
          }

          return h("button", { key: sId, type: "button", disabled: hasAnswered, onClick: () => toggleOpt(sId), className: `w-full text-left p-4 rounded-2xl border transition flex items-start gap-3 ${btnStyle}` },
            h("span", { className: `w-7 h-7 rounded-lg border-2 font-black text-xs flex items-center justify-center shrink-0 mt-0.5 ${boxStyle}` }, isChecked ? "✓" : (LETTERS[idx] || idx + 1)),
            h("span", { className: "font-semibold text-sm sm:text-base flex-1 leading-snug" }, pickBilingual(opt.zh, opt.en, lang)),
            statusTag
          );
        })
      ),
      !hasAnswered && h("div", { className: "flex justify-end pt-1" },
        h("button", { type: "button", disabled: draftIds.length === 0, onClick: () => onSubmit(draftIds), className: "bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white font-black px-6 py-2.5 rounded-2xl text-sm shadow-sm transition" }, lang === "en" ? "Confirm Selection ✓" : "確認提交選項 ✓")
      )
    );
  }

  function ShortQuestionWidget({ q, lang, submittedAns, onSubmit }) {
    const isNumeric = isShortNumericMode(q);
    const units = q.shuffledUnits || q.unitOptions || [];
    const hasUnits = isNumeric && Array.isArray(units) && units.length > 0 && Boolean(q.correctUnit);
    const [val, setVal] = useState("");
    const [unit, setUnit] = useState("");
    const hasAnswered = submittedAns !== undefined;
    useEffect(() => { setVal(""); setUnit(""); }, [q.id]);

    const displayVal = hasAnswered ? (submittedAns?.value ?? "") : val;
    const displayUnit = hasAnswered ? (submittedAns?.unit ?? "") : unit;
    const canSubmit = String(val).trim() !== "" && (!hasUnits || String(unit).trim() !== "");
    const triggerSubmit = () => { if (!hasAnswered && canSubmit) onSubmit({ value: String(val).trim(), unit: String(unit).trim() }); };
    const placeholder = pickBilingual(q.placeholder?.zh, q.placeholder?.en, lang) || (isNumeric ? (lang === "en" ? "Enter value (e.g. 37.5)" : "輸入數值答案（例如 37.5）") : (lang === "en" ? "Type short answer..." : "輸入文字／符號答案…"));
    const ev = hasAnswered ? evaluateQuestion(q, submittedAns, lang) : null;

    return h("div", { className: "space-y-4" },
      q.media && h(MediaBlock, { media: q.media, lang }),
      h("div", { className: "rounded-2xl border border-sky-200 bg-sky-50/50 p-4 space-y-3" },
        h("div", { className: "text-xs font-black text-sky-800" },
          isNumeric
            ? (hasUnits ? (lang === "en" ? "🔢 Enter value AND select the correct unit:" : "🔢 請輸入計算數值，並選擇正確單位：") : (lang === "en" ? "🔢 Enter numerical value:" : "🔢 請輸入計算數值："))
            : (lang === "en" ? "✏️ Enter your short answer:" : "✏️ 請輸入短答答案：")
        ),
        h("div", { className: "flex flex-wrap items-center gap-2.5" },
          h("input", {
            type: isNumeric ? "number" : "text", step: "any", inputMode: isNumeric ? "decimal" : "text",
            disabled: hasAnswered, value: displayVal, placeholder,
            onChange: e => setVal(e.target.value),
            onKeyDown: e => { if (e.key === "Enter") { e.preventDefault(); triggerSubmit(); } },
            className: "flex-1 min-w-[180px] border-2 rounded-xl px-4 py-3 text-base font-black bg-white focus:outline-none focus:border-indigo-500 " + (hasAnswered ? (ev?.ok ? "border-emerald-500 text-emerald-900 bg-emerald-50" : "border-rose-400 text-rose-900 bg-rose-50") : "border-slate-300 text-slate-800")
          }),
          !hasUnits && q.unitSuffix && h("span", { className: "px-3 py-3 rounded-xl bg-slate-100 border font-black text-sm text-slate-700 mono" }, q.unitSuffix),
          hasUnits && h("select", {
            disabled: hasAnswered, value: displayUnit, onChange: e => setUnit(e.target.value),
            className: "border-2 rounded-xl px-3.5 py-3 text-sm font-black bg-white focus:outline-none focus:border-indigo-500 " + (hasAnswered ? (ev?.unitOk ? "border-emerald-500 text-emerald-900" : "border-rose-400 text-rose-900") : "border-slate-300 text-slate-800")
          },
            h("option", { value: "" }, lang === "en" ? "— Unit —" : "— 選擇單位 —"),
            units.map(u => h("option", { key: u, value: u }, u))
          ),
          !hasAnswered && h("button", { type: "button", disabled: !canSubmit, onClick: triggerSubmit, className: "bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white font-black px-6 py-3 rounded-xl text-sm shadow-sm transition" }, lang === "en" ? "Submit ✓" : "確認提交 ✓")
        ),
        hasAnswered && !ev?.ok && h("div", { className: "text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2" }, (lang === "en" ? "✓ Accepted Answer: " : "✓ 標準答案：") + ev.correctSummary)
      )
    );
  }

  function HotspotQuestionWidget({ q, lang, submittedAns, onSubmit }) {
    const stageRef = useRef(null);
    const [points, setPoints] = useState([]);
    const hasAnswered = submittedAns !== undefined;
    const zones = Array.isArray(q.targetZones) ? q.targetZones : [];
    const maxPins = (Boolean(q.requireAllZones) && zones.length > 1) ? zones.length : 1;
    const svgMeta = useMemo(() => (q.media?.type === "svg" && q.media?.svg ? parseAndPrepareSvg(q.media.svg) : null), [q.media?.svg, q.media?.type]);
    useEffect(() => { setPoints([]); }, [q.id]);

    const activePoints = hasAnswered ? (submittedAns?.points || []) : points;
    const maxW = Number(q.media?.maxWidth) || 520;
    const currentAspect = (hasAnswered && submittedAns?.aspect) ? submittedAns.aspect : (svgMeta?.aspect || 0.65);

    const handleStageClick = (e) => {
      if (hasAnswered || !stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      if (maxPins === 1) setPoints([{ x, y }]);
      else setPoints(prev => {
        const nearIdx = prev.findIndex(p => Math.hypot(p.x - x, p.y - y) < 6);
        if (nearIdx >= 0) return prev.filter((_, i) => i !== nearIdx);
        return prev.length >= maxPins ? [...prev.slice(1), { x, y }] : [...prev, { x, y }];
      });
    };

    const confirmSpot = () => {
      if (hasAnswered || points.length < maxPins) return;
      let aspect = svgMeta?.aspect || 0.65;
      if (stageRef.current) {
        const r = stageRef.current.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) aspect = r.height / r.width;
      }
      onSubmit({ points, aspect });
    };

    return h("div", { className: "space-y-3" },
      h("div", { className: "text-xs font-black text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2" },
        h("span", null, maxPins > 1
          ? (lang === "en" ? `🎯 Tap ${maxPins} target spots on the diagram (${activePoints.length}/${maxPins}):` : `🎯 請直接在圖中點擊標出 ${maxPins} 個目標位置（已標 ${activePoints.length}/${maxPins}）：`)
          : (lang === "en" ? "🎯 Tap directly on the diagram to place your crosshair, then click Confirm:" : "🎯 請直接在下方圖中點擊目標／錯誤位置放置準星，再按「確認標記位置」：")
        ),
        !hasAnswered && points.length > 0 && h("button", { type: "button", onClick: () => setPoints([]), className: "text-xs underline text-amber-800" }, lang === "en" ? "Clear Pin" : "重設準星")
      ),
      h("div", { className: "flex flex-col items-center" },
        h("div", { className: "w-full bg-white rounded-2xl border-2 border-slate-200 p-2 shadow-xs", style: { maxWidth: `${maxW}px` } },
          h("div", {
            ref: stageRef, onClick: handleStageClick,
            className: "relative w-full overflow-hidden rounded-xl select-none " + (hasAnswered ? "cursor-default" : "cursor-crosshair"),
            style: svgMeta ? { aspectRatio: `${svgMeta.vbW} / ${svgMeta.vbH}` } : undefined
          },
            svgMeta
              ? h("div", { className: "w-full h-full pointer-events-none", dangerouslySetInnerHTML: { __html: svgMeta.html } })
              : h("img", { src: q.media?.url || "", alt: "diagram", className: "block w-full h-auto pointer-events-none select-none" }),
            hasAnswered && zones.map((z, idx) => {
              const lbl = pickBilingual(z.label?.zh, z.label?.en, lang);
              if (String(z.shape || "circle").toLowerCase() === "rect") {
                return h("div", { key: z.id || idx, className: "absolute border-2 border-dashed border-emerald-500 bg-emerald-400/20 rounded-lg pointer-events-none flex items-end justify-center", style: { left: `${z.x}%`, top: `${z.y}%`, width: `${z.w || 12}%`, height: `${z.h || 12}%` } }, lbl && h("span", { className: "text-[10px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded -mb-5 whitespace-nowrap shadow" }, lbl));
              }
              const r = Number(z.r) || 8;
              return h("div", { key: z.id || idx, className: "absolute border-2 border-dashed border-emerald-500 bg-emerald-400/20 rounded-full pointer-events-none flex items-end justify-center", style: { left: `${z.x}%`, top: `${z.y}%`, width: `${r * 2}%`, aspectRatio: "1 / 1", transform: "translate(-50%, -50%)" } }, lbl && h("span", { className: "text-[10px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded -mb-5 whitespace-nowrap shadow" }, lbl));
            }),
            activePoints.map((pt, idx) => {
              const hit = zones.some(z => isPointInsideZone(pt, z, currentAspect));
              const pinCls = !hasAnswered ? "bg-indigo-600 border-white text-white ring-4 ring-indigo-400/40 animate-pulse" : (hit ? "bg-emerald-600 border-white text-white ring-4 ring-emerald-400/40" : "bg-rose-600 border-white text-white ring-4 ring-rose-400/40");
              return h("div", { key: idx, className: `absolute w-7 h-7 -ml-3.5 -mt-3.5 rounded-full border-2 shadow-lg flex items-center justify-center text-xs font-black pointer-events-none ${pinCls}`, style: { left: `${pt.x}%`, top: `${pt.y}%` } }, !hasAnswered ? "🎯" : (hit ? "✓" : "✕"));
            })
          )
        )
      ),
      !hasAnswered && h("div", { className: "flex justify-end pt-1" },
        h("button", { type: "button", disabled: points.length < maxPins, onClick: confirmSpot, className: "bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white font-black px-6 py-2.5 rounded-2xl text-sm shadow-sm transition" }, lang === "en" ? "Confirm Target Spot ✓" : "確認標記位置 ✓")
      )
    );
  }

  function DragQuestionWidget({ q, lang, submittedAns, onSubmit }) {
    const hasAnswered = submittedAns !== undefined;
    const drags = q.shuffledDraggables || q.draggables || [];
    const zones = Array.isArray(q.dropZones) ? q.dropZones : [];
    const isDiagramOverlay = Boolean(q.media && (q.media.svg || q.media.url)) && zones.some(z => z.x !== undefined && z.y !== undefined);

    const [placements, setPlacements] = useState({});
    const [pickedDragId, setPickedDragId] = useState("");
    const [ghost, setGhost] = useState(null);
    const svgMeta = useMemo(() => (q.media?.type === "svg" && q.media?.svg ? parseAndPrepareSvg(q.media.svg) : null), [q.media?.svg, q.media?.type]);

    useEffect(() => { setPlacements({}); setPickedDragId(""); setGhost(null); }, [q.id]);

    const activePlacements = hasAnswered ? (submittedAns?.placements || {}) : placements;
    const allowReuse = Boolean(q.allowReuse);

    const assignToZone = (zoneId, dragId) => {
      if (hasAnswered || !zoneId || !dragId) return;
      setPlacements(prev => {
        const next = { ...prev };
        if (!allowReuse) Object.keys(next).forEach(zid => { if (String(next[zid]) === String(dragId)) delete next[zid]; });
        next[zoneId] = String(dragId);
        return next;
      });
      setPickedDragId("");
    };

    const handleZoneTap = (zoneId) => {
      if (hasAnswered) return;
      if (pickedDragId) assignToZone(zoneId, pickedDragId);
      else if (placements[zoneId]) setPlacements(prev => { const n = { ...prev }; delete n[zoneId]; return n; });
    };

    const startPointerDrag = (e, dragItem) => {
      if (hasAnswered) return;
      const startX = e.clientX, startY = e.clientY;
      const itemId = String(dragItem.id), itemLabel = pickBilingual(dragItem.zh, dragItem.en, lang);
      let dragging = false;

      const onMove = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 7) dragging = true;
        if (!dragging) return;
        let overZoneId = "";
        for (const el of (document.elementsFromPoint(ev.clientX, ev.clientY) || [])) {
          const zid = el.getAttribute && el.getAttribute("data-dropzone-id");
          if (zid) { overZoneId = zid; break; }
        }
        setGhost({ id: itemId, label: itemLabel, x: ev.clientX, y: ev.clientY, overZoneId });
      };

      const onUp = (ev) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        if (dragging) {
          for (const el of (document.elementsFromPoint(ev.clientX, ev.clientY) || [])) {
            const zid = el.getAttribute && el.getAttribute("data-dropzone-id");
            if (zid) { assignToZone(zid, itemId); break; }
          }
          setGhost(null);
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    };

    const findDrag = did => drags.find(d => String(d.id) === String(did));
    const usedIds = new Set(Object.values(activePlacements).map(String));
    const allZonesFilled = zones.length > 0 && zones.every(z => Boolean(placements[z.id]));
    const maxW = Number(q.media?.maxWidth) || 540;

    return h("div", { className: "space-y-4" },
      !isDiagramOverlay && q.media && h(MediaBlock, { media: q.media, lang }),
      h("div", { className: "text-xs font-black text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2" },
        h("span", null, lang === "en" ? "🧩 Drag items into slots (or tap an item, then tap a slot):" : "🧩 請將選項卡「拖拉」至目標格（iPad 亦可先點一下選項卡，再點一下目標格放入）："),
        !hasAnswered && Object.keys(placements).length > 0 && h("button", { type: "button", onClick: () => { setPlacements({}); setPickedDragId(""); }, className: "text-xs underline text-emerald-800" }, lang === "en" ? "Reset All" : "全部重設")
      ),

      !hasAnswered && h("div", { className: "flex flex-wrap gap-2 p-3.5 rounded-2xl bg-slate-100/90 border border-slate-200" },
        drags.map(d => {
          const sId = String(d.id), isSel = pickedDragId === sId, isUsed = !allowReuse && usedIds.has(sId);
          return h("button", {
            key: sId, type: "button",
            onPointerDown: e => startPointerDrag(e, d),
            onClick: () => setPickedDragId(prev => prev === sId ? "" : sId),
            style: { touchAction: "none" },
            className: "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-black border-2 transition select-none cursor-grab active:cursor-grabbing " +
              (isSel ? "bg-indigo-600 text-white border-indigo-700 ring-2 ring-indigo-300 shadow" : isUsed ? "bg-white/60 text-slate-400 border-slate-200 line-through" : "bg-white text-slate-800 border-slate-300 hover:border-indigo-400 shadow-2xs")
          }, `⠿ ${pickBilingual(d.zh, d.en, lang)}`);
        })
      ),

      isDiagramOverlay
        ? h("div", { className: "flex flex-col items-center" },
            h("div", { className: "w-full bg-white rounded-2xl border-2 border-slate-200 p-2 shadow-xs", style: { maxWidth: `${maxW}px` } },
              h("div", { className: "relative w-full overflow-hidden rounded-xl select-none", style: svgMeta ? { aspectRatio: `${svgMeta.vbW} / ${svgMeta.vbH}` } : undefined },
                svgMeta
                  ? h("div", { className: "w-full h-full pointer-events-none", dangerouslySetInnerHTML: { __html: svgMeta.html } })
                  : h("img", { src: q.media?.url || "", alt: "diagram", className: "block w-full h-auto pointer-events-none" }),
                zones.map((z, idx) => {
                  const placedId = activePlacements[z.id], placedObj = placedId ? findDrag(placedId) : null;
                  const isCorrect = hasAnswered && placedId && getZoneAcceptIds(z).includes(String(placedId));
                  const isOver = ghost?.overZoneId === String(z.id);
                  let boxCls = "bg-white/90 border-dashed border-indigo-400 text-slate-500";
                  if (pickedDragId && !hasAnswered) boxCls = "bg-indigo-50/95 border-indigo-600 text-indigo-800 ring-2 ring-indigo-300";
                  if (isOver) boxCls = "bg-emerald-100 border-emerald-600 scale-105";
                  if (placedObj && !hasAnswered) boxCls = "bg-indigo-600 border-indigo-700 text-white shadow";
                  if (hasAnswered) boxCls = isCorrect ? "bg-emerald-600 border-emerald-700 text-white shadow" : "bg-rose-600 border-rose-700 text-white shadow";

                  return h("button", {
                    key: z.id || idx, type: "button", "data-dropzone-id": String(z.id), disabled: hasAnswered,
                    onClick: () => handleZoneTap(String(z.id)),
                    style: { left: `${z.x}%`, top: `${z.y}%`, transform: "translate(-50%, -50%)" },
                    className: `absolute px-2.5 py-1.5 rounded-xl border-2 text-[11px] sm:text-xs font-black transition min-w-[74px] text-center ${boxCls}`
                  }, placedObj ? pickBilingual(placedObj.zh, placedObj.en, lang) : (pickBilingual(z.zh, z.en, lang) || `#${idx + 1}`));
                })
              )
            )
          )
        : h("div", { className: "space-y-2.5" },
            zones.map((z, idx) => {
              const placedId = activePlacements[z.id], placedObj = placedId ? findDrag(placedId) : null;
              const accepts = getZoneAcceptIds(z);
              const isCorrect = hasAnswered && placedId && accepts.includes(String(placedId));
              const rightText = accepts.map(aid => { const dobj = findDrag(aid); return dobj ? pickBilingual(dobj.zh, dobj.en, lang) : aid; }).join(" / ");
              const isOver = ghost?.overZoneId === String(z.id);

              return h("div", {
                key: z.id || idx, "data-dropzone-id": String(z.id), onClick: () => handleZoneTap(String(z.id)),
                className: "rounded-2xl border-2 p-3.5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer " +
                  (hasAnswered ? (isCorrect ? "bg-emerald-50/70 border-emerald-300" : "bg-rose-50/70 border-rose-300") : isOver ? "bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200" : pickedDragId ? "bg-white border-indigo-300 hover:bg-indigo-50/40" : "bg-white border-slate-200")
              },
                h("div", { className: "font-bold text-sm text-slate-800 flex-1" }, pickBilingual(z.zh, z.en, lang) || z.id),
                h("div", { className: "flex flex-col items-end gap-1 shrink-0" },
                  h("div", {
                    className: "px-3.5 py-2 rounded-xl border-2 text-xs sm:text-sm font-black min-w-[165px] text-center " +
                      (!placedObj ? "border-dashed border-slate-300 bg-slate-50 text-slate-400" : !hasAnswered ? "border-indigo-600 bg-indigo-600 text-white" : isCorrect ? "border-emerald-600 bg-emerald-600 text-white" : "border-rose-600 bg-rose-600 text-white")
                  }, placedObj ? `${hasAnswered ? (isCorrect ? "✓ " : "✕ ") : ""}${pickBilingual(placedObj.zh, placedObj.en, lang)}` : (pickedDragId ? (lang === "en" ? "Tap here to place" : "點擊此處放入") : (lang === "en" ? "Drop item here" : "拖拉或點選放入"))),
                  hasAnswered && !isCorrect && h("div", { className: "text-[11px] font-bold text-emerald-700" }, (lang === "en" ? "✓ Correct: " : "✓ 正解：") + rightText)
                )
              );
            })
          ),

      ghost && h("div", { style: { left: `${ghost.x}px`, top: `${ghost.y}px`, transform: "translate(-50%, -120%)" }, className: "fixed z-50 pointer-events-none px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black shadow-xl ring-2 ring-white" }, ghost.label),

      !hasAnswered && h("div", { className: "flex justify-end pt-1" },
        h("button", { type: "button", disabled: !allZonesFilled, onClick: () => onSubmit({ placements }), className: "bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-black px-6 py-2.5 rounded-2xl text-sm shadow-sm transition" }, lang === "en" ? "Confirm Matching ✓" : "確認提交配對 ✓")
      )
    );
  }

  // =========================================================================
  // AI v2.0 雙語互動題庫 Prompt 產生器
  // =========================================================================
  function buildAiQuestionBankPrompt(topic, targetDiff = "ALL") {
    const tid = topic.syllabusKey || "1.1.1";
    const safeFile = `${SUBJECT_TAG.toLowerCase()}_${String(tid).replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
    const subName = IS_CHEM ? "化學科（Chemistry）" : "物理科（Physics）";
    const zhName = topic.titleZh || "理科課題", enName = topic.titleEn || "Science Topic";
    const batchText = targetDiff === "ALL"
      ? `請於同一個 "questions" 陣列內產出共 20 題（EASY、NORMAL、HARD、HELL 四個難度各 5 題），SVG 請保持精簡乾淨以防截斷。`
      : `請專注為【"${targetDiff}"】難度產出 5 題高品質雙語互動題（含清晰精緻的內嵌 SVG 圖形）。`;

    return `【身份】你是 HKDSE ${subName}資深雙語互動教材設計師。
【任務】請按 **JSON Schema v2.0** 產出中英雙語多元互動題庫 JSON（儲存路徑：${topic.questionBankUrl || `./questionBank/${safeFile}`}）。
- topicId: "${tid}" | 中文: "${zhName}" | 英文: "${enName}"
${topic.syllabusDesc ? `- 學習要求: ${topic.syllabusDesc}` : ""}

【題數與多元互動題型要求】
${batchText}
請靈活混合以下 5 種 "type"：
1. "mc"（配圖單選）：options 4 個 + answer:"A"，可附 "media": { "type": "svg", "svg": "<svg viewBox='0 0 400 220'>...</svg>" }。禁出現「以上皆是 / 只有 A 及 B」。
2. "multi"（多選題）：options 4–6 個 + "answers": ["A","C"]（至少 2 個正解）。
3. "short"（數值＋單位 或 文字短答）：
   - 數值："inputMode":"numeric", "answer":37.5, "tolerance":0.2, "unitOptions":["°C","K","cm","J"], "correctUnit":"°C"
   - 文字："inputMode":"text", "acceptedAnswers":["純水","pure water"]
4. "hotspot"（圖中點選）：必附 SVG media，並用百分比座標 (0–100) 定義 "targetZones": [{"id":"z1","shape":"circle","x":50,"y":65,"r":9,"label":{"zh":"...","en":"..."}}]。注意：若 viewBox="0 0 400 240"，SVG 內 cx="200" cy="156" 對應 x:50, y:65！
5. "drag"（拖拉配對）："draggables": [{"id":"d1","zh":"...","en":"..."}]（可加干擾項）及 "dropZones": [{"id":"z1","zh":"...","en":"...","acceptId":"d1"}]。

請只輸出純 JSON：
{
  "schemaVersion": "2.0",
  "subject": "${SUBJECT_TAG}",
  "topicId": "${tid}",
  "topicName": { "zh": "${zhName}", "en": "${enName}" },
  "updatedAt": "${new Date().toISOString().slice(0, 10)}",
  "questions": [ ... ]
}`;
  }

  // =========================================================================
  // 教師端子元件：📊 每日學生操練紀錄與錯題雷達
  // =========================================================================
  function TeacherHistorySubView({ db, topicsObj }) {
    const [rangeMode, setRangeMode] = useState("day");
    const [targetDate, setTargetDate] = useState(() => getHkDateString());
    const [loading, setLoading] = useState(true);
    const [rawRecords, setRawRecords] = useState([]);
    const [reloadTick, setReloadTick] = useState(0);

    const [cohortFilter, setCohortFilter] = useState("ALL");
    const [classFilter, setClassFilter] = useState("ALL");
    const [topicFilter, setTopicFilter] = useState("ALL");
    const [statusFilter, setStatusFilter] = useState("ALL");
    const [studentSearch, setStudentSearch] = useState("");
    const [displayTab, setDisplayTab] = useState("students");

    const [expandedSid, setExpandedSid] = useState("");
    const [bankQuestionMap, setBankQuestionMap] = useState({});
    const [loadingTopicBank, setLoadingTopicBank] = useState({});

    useEffect(() => {
      if (!db) return;
      let cancelled = false;
      (async () => {
        setLoading(true);
        try {
          const dates = rangeMode === "day" ? [targetDate] : [0, -1, -2, -3, -4, -5, -6].map(o => shiftDateStr(targetDate, o));
          const snaps = await Promise.all(dates.map(d => db.collection(DAILY_LOG_COLLECTION).doc(d).get()));
          const list = [];
          snaps.forEach(snap => {
            if (!snap.exists) return;
            Object.values(snap.data()?.records || {}).forEach(r => { if (r && r.sid) list.push(r); });
          });
          list.sort((a, b) => String(b.startedAt || "").localeCompare(String(a.startedAt || "")));
          if (!cancelled) setRawRecords(list);
        } catch (err) { alert("讀取操練紀錄失敗：" + err.message); }
        finally { if (!cancelled) setLoading(false); }
      })();
      return () => { cancelled = true; };
    }, [db, targetDate, rangeMode, reloadTick]);

    const ensureTopicQuestionsLoaded = async (topicKeys) => {
      for (const tk of Array.from(new Set(topicKeys.filter(Boolean)))) {
        if (bankQuestionMap[tk] || loadingTopicBank[tk]) continue;
        const url = topicsObj?.[tk]?.questionBankUrl;
        if (!url) continue;
        setLoadingTopicBank(p => ({ ...p, [tk]: true }));
        try {
          const json = await fetchQuestionBankJson(url, false);
          const qMap = {};
          (json?.questions || []).forEach((q, idx) => {
            if (q.id) qMap[String(q.id)] = q;
            qMap[`${tk}_${normalizeDiff(q.difficulty) || q.difficulty}_${idx + 1}`] = q;
          });
          setBankQuestionMap(p => ({ ...p, [tk]: qMap }));
        } catch (_) {}
        finally { setLoadingTopicBank(p => ({ ...p, [tk]: false })); }
      }
    };

    useEffect(() => {
      if (displayTab === "wrongTop" && rawRecords.length > 0) ensureTopicQuestionsLoaded(rawRecords.map(r => r.topic));
    }, [displayTab, rawRecords]);

    const filterOptions = useMemo(() => {
      const cohorts = new Set(), classes = new Set(), topics = new Set();
      rawRecords.forEach(r => {
        if (r.cohort) cohorts.add(String(r.cohort));
        if (r.cls) classes.add(String(r.cls));
        if (r.topic) topics.add(String(r.topic));
      });
      return { cohorts: Array.from(cohorts).sort(), classes: Array.from(classes).sort(), topics: Array.from(topics).sort() };
    }, [rawRecords]);

    const filteredRecords = useMemo(() => rawRecords.filter(r => {
      if (cohortFilter !== "ALL" && String(r.cohort || "") !== cohortFilter) return false;
      if (classFilter !== "ALL" && String(r.cls || "") !== classFilter) return false;
      if (topicFilter !== "ALL" && String(r.topic || "") !== topicFilter) return false;
      if (statusFilter !== "ALL" && String(r.status || "") !== statusFilter) return false;
      if (studentSearch.trim()) {
        const q = studentSearch.trim().toLowerCase();
        if (!String(r.sid || "").toLowerCase().includes(q) && !String(r.name || "").toLowerCase().includes(q) && !String(r.cls || "").toLowerCase().includes(q)) return false;
      }
      return true;
    }), [rawRecords, cohortFilter, classFilter, topicFilter, statusFilter, studentSearch]);

    const kpi = useMemo(() => {
      const stuSet = new Set();
      let doneRounds = 0, rewardedRounds = 0, freeRounds = 0, quitRounds = 0, totalCorrect = 0, totalAnsweredQ = 0, totalPts = 0;
      filteredRecords.forEach(r => {
        stuSet.add(r.sid);
        if (r.status === "DONE") {
          doneRounds++;
          if (r.hasTicket) rewardedRounds++; else freeRounds++;
          totalCorrect += Number(r.score) || 0;
          totalAnsweredQ += Number(r.total) || 0;
          totalPts += Number(r.pts) || 0;
        } else quitRounds++;
      });
      return { studentCount: stuSet.size, doneRounds, rewardedRounds, freeRounds, quitRounds, avgPct: totalAnsweredQ > 0 ? Math.round((totalCorrect / totalAnsweredQ) * 100) : 0, totalPts };
    }, [filteredRecords]);

    const studentSummaries = useMemo(() => {
      const map = {};
      filteredRecords.forEach(r => {
        if (!map[r.sid]) map[r.sid] = { sid: r.sid, name: r.name || r.sid, cls: r.cls || "", num: r.num ?? "", cohort: r.cohort || "", doneCount: 0, quitCount: 0, correctSum: 0, totalSum: 0, ptsSum: 0, topicsSet: new Set(), attempts: [] };
        const st = map[r.sid];
        st.attempts.push(r);
        if (r.topic) st.topicsSet.add(r.topic);
        if (r.status === "DONE") { st.doneCount++; st.correctSum += Number(r.score) || 0; st.totalSum += Number(r.total) || 0; st.ptsSum += Number(r.pts) || 0; }
        else st.quitCount++;
      });
      return Object.values(map).sort((a, b) => (b.doneCount - a.doneCount) || String(a.cls).localeCompare(String(b.cls)) || ((Number(a.num) || 0) - (Number(b.num) || 0)));
    }, [filteredRecords]);

    const wrongQuestionsRank = useMemo(() => {
      const qStats = {};
      filteredRecords.forEach(r => {
        if (r.status !== "DONE" || !Array.isArray(r.items)) return;
        r.items.forEach(it => {
          if (!it.qid) return;
          const key = `${r.topic}__${it.qid}`;
          if (!qStats[key]) qStats[key] = { key, topic: r.topic, diff: r.diff, qid: it.qid, type: it.type || "mc", stemShort: it.s || "", ans: it.ans || "", attempts: 0, wrong: 0, pickCounts: {} };
          const st = qStats[key];
          st.attempts++;
          if (!it.ok) st.wrong++;
          if (it.pick) st.pickCounts[it.pick] = (st.pickCounts[it.pick] || 0) + 1;
        });
      });
      return Object.values(qStats).filter(x => x.wrong > 0).sort((a, b) => (b.wrong - a.wrong) || ((b.wrong / b.attempts) - (a.wrong / a.attempts)));
    }, [filteredRecords]);

    const handleExportCsv = () => {
      if (!filteredRecords.length) return alert("目前篩選條件下沒有紀錄可匯出");
      const headers = ["日期", "開始時間(HKT)", "完成時間(HKT)", "屆別", "班別", "學號", "學生ID", "姓名", "課題", "難度", "狀態", "答對", "總題數", "獲得積分", "作答題目明細"];
      const rows = filteredRecords.map(r => {
        const detail = (r.items || []).map(it => `${it.qid}(${it.type || "mc"})[選:${it.pick || "-"}|正:${it.ans}|${it.ok ? "O" : "X"}]`).join(" ; ");
        return [r.date || targetDate, formatHkTime(r.startedAt, true), r.finishedAt ? formatHkTime(r.finishedAt, true) : "未完成", r.cohort || "", r.cls || "", r.num ?? "", r.sid || "", r.name || "", r.topic || "", r.diff || "", r.status === "DONE" ? "已完成" : "中途跳出", r.score ?? 0, r.total ?? 0, r.pts ?? 0, detail].map(v => `"${String(v).replace(/"/g, '""')}"`).join(",");
      });
      const blob = new Blob(["\uFEFF" + [headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${SUBJECT_TAG}_SelfStudy_${rangeMode === "day" ? targetDate : targetDate + "_7days"}.csv`; a.click();
      URL.revokeObjectURL(url);
    };

    const formatLogAnswerReadable = (topicKey, it, rawVal) => {
      if (!rawVal) return "（未作答）";
      const qObj = bankQuestionMap[topicKey]?.[it.qid];
      const qType = it.type || normalizeQuestionType(qObj);
      if (qType === "mc") {
        const f = qObj?.options?.find(o => String(o.id) === String(rawVal));
        return f ? `[${rawVal}] ${f.zh || f.en || ""}` : `選項 [${rawVal}]`;
      }
      if (qType === "multi") {
        return String(rawVal).split(",").map(s => s.trim()).filter(Boolean).map(id => {
          const f = qObj?.options?.find(o => String(o.id) === id);
          return f ? `[${id}] ${f.zh || f.en || ""}` : `[${id}]`;
        }).join("；");
      }
      if (qType === "drag" && qObj && Array.isArray(qObj.dropZones)) {
        return String(rawVal).split(",").map(p => p.trim()).filter(Boolean).map(pair => {
          const [zid, did] = pair.split(":");
          const z = qObj.dropZones.find(x => String(x.id) === String(zid));
          const d = (qObj.draggables || []).find(x => String(x.id) === String(did));
          return `${z ? (z.zh || z.en || zid) : zid} ➔ ${d ? (d.zh || d.en || did) : (did || "—")}`;
        }).join("；");
      }
      return String(rawVal);
    };

    return h("div", { className: "space-y-4" },
      h("div", { className: "bg-white rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3" },
        h("div", { className: "flex flex-wrap items-center gap-2" },
          h("div", { className: "flex bg-slate-100 rounded-xl p-1" },
            h("button", { onClick: () => setRangeMode("day"), className: "px-3 py-1.5 rounded-lg text-xs font-black transition " + (rangeMode === "day" ? "bg-indigo-600 text-white" : "text-slate-600") }, "📅 單日檢視（1 次讀取）"),
            h("button", { onClick: () => setRangeMode("week"), className: "px-3 py-1.5 rounded-lg text-xs font-black transition " + (rangeMode === "week" ? "bg-indigo-600 text-white" : "text-slate-600") }, "📆 近 7 日累計")
          ),
          h("div", { className: "flex items-center gap-1" },
            h("button", { onClick: () => setTargetDate(d => shiftDateStr(d, -1)), className: "px-2.5 py-1.5 rounded-lg border bg-slate-50 hover:bg-slate-100 text-xs font-black" }, "◀"),
            h("input", { type: "date", value: targetDate, onChange: e => e.target.value && setTargetDate(e.target.value), className: "border rounded-xl px-3 py-1.5 text-xs font-bold mono bg-white" }),
            h("button", { onClick: () => setTargetDate(d => shiftDateStr(d, 1)), className: "px-2.5 py-1.5 rounded-lg border bg-slate-50 hover:bg-slate-100 text-xs font-black" }, "▶"),
            h("button", { onClick: () => setTargetDate(getHkDateString()), className: "px-2.5 py-1.5 rounded-lg border bg-indigo-50 text-indigo-700 border-indigo-200 text-xs font-bold" }, "今日")
          )
        ),
        h("div", { className: "flex items-center gap-2" },
          h("button", { onClick: () => setReloadTick(t => t + 1), className: "px-3.5 py-1.5 rounded-xl border bg-white hover:bg-slate-50 text-xs font-bold text-slate-700" }, "↻ 重新整理"),
          h("button", { onClick: handleExportCsv, className: "px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black" }, "📥 匯出 CSV")
        )
      ),

      h("div", { className: "grid grid-cols-2 lg:grid-cols-4 gap-3" },
        h("div", { className: "bg-white rounded-2xl border p-4" }, h("div", { className: "text-xs font-bold text-slate-400" }, "參與操練人數"), h("div", { className: "text-2xl font-black text-slate-800 mt-1" }, `${kpi.studentCount} 人`), h("div", { className: "text-[11px] text-slate-500 mt-0.5" }, rangeMode === "day" ? `日期：${targetDate}` : `截至 ${targetDate} 近 7 日`)),
        h("div", { className: "bg-white rounded-2xl border p-4" }, h("div", { className: "text-xs font-bold text-slate-400" }, "完成總局數"), h("div", { className: "text-2xl font-black text-indigo-700 mt-1" }, `${kpi.doneRounds} 局`), h("div", { className: "text-[11px] text-slate-500 mt-0.5" }, `有獎 ${kpi.rewardedRounds} 局 · 自由加練 ${kpi.freeRounds} 局`)),
        h("div", { className: "bg-white rounded-2xl border p-4" }, h("div", { className: "text-xs font-bold text-slate-400" }, "平均答對率 & 總派分"), h("div", { className: "text-2xl font-black text-emerald-700 mt-1" }, `${kpi.avgPct}%`), h("div", { className: "text-[11px] text-emerald-700 font-bold mt-0.5" }, `共派發 +${kpi.totalPts} 💎`)),
        h("div", { className: "bg-white rounded-2xl border p-4" }, h("div", { className: "text-xs font-bold text-slate-400" }, "中途跳出／未完成"), h("div", { className: "text-2xl font-black mt-1 " + (kpi.quitRounds > 0 ? "text-rose-600" : "text-slate-400") }, `${kpi.quitRounds} 次`), h("div", { className: "text-[11px] text-slate-500 mt-0.5" }, "開局即記錄，防跳出洗題"))
      ),

      h("div", { className: "bg-white rounded-2xl border p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5" },
        h("select", { value: cohortFilter, onChange: e => setCohortFilter(e.target.value), className: "border rounded-xl px-3 py-2 text-xs font-bold bg-white" }, h("option", { value: "ALL" }, "全部屆別"), filterOptions.cohorts.map(c => h("option", { key: c, value: c }, c))),
        h("select", { value: classFilter, onChange: e => setClassFilter(e.target.value), className: "border rounded-xl px-3 py-2 text-xs font-bold bg-white" }, h("option", { value: "ALL" }, "全部班別"), filterOptions.classes.map(c => h("option", { key: c, value: c }, c))),
        h("select", { value: topicFilter, onChange: e => setTopicFilter(e.target.value), className: "border rounded-xl px-3 py-2 text-xs font-bold bg-white" }, h("option", { value: "ALL" }, "全部課題"), filterOptions.topics.map(tk => h("option", { key: tk, value: tk }, `[${tk}] ${topicsObj?.[tk]?.titleZh || ""}`))),
        h("select", { value: statusFilter, onChange: e => setStatusFilter(e.target.value), className: "border rounded-xl px-3 py-2 text-xs font-bold bg-white" }, h("option", { value: "ALL" }, "全部狀態"), h("option", { value: "DONE" }, "✓ 只看已完成"), h("option", { value: "STARTED" }, "⚠️ 只看中途跳出")),
        h("input", { placeholder: "搜尋學生姓名／學號／ID…", value: studentSearch, onChange: e => setStudentSearch(e.target.value), className: "border rounded-xl px-3 py-2 text-xs bg-slate-50 focus:bg-white" })
      ),

      h("div", { className: "flex gap-2" },
        h("button", { onClick: () => setDisplayTab("students"), className: "px-4 py-2 rounded-xl text-xs font-black border transition " + (displayTab === "students" ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 hover:bg-slate-50") }, `👨‍🎓 按學生檢視明細（${studentSummaries.length} 人）`),
        h("button", { onClick: () => setDisplayTab("wrongTop"), className: "px-4 py-2 rounded-xl text-xs font-black border transition " + (displayTab === "wrongTop" ? "bg-rose-600 text-white border-rose-600" : "bg-white text-slate-600 hover:bg-slate-50") }, `🔥 常錯題目雷達（${wrongQuestionsRank.length} 題）`)
      ),

      loading
        ? h("div", { className: "bg-white rounded-2xl border p-12 text-center text-slate-400 font-bold" }, "正在讀取操練紀錄…")
        : filteredRecords.length === 0
          ? h("div", { className: "bg-white rounded-2xl border p-12 text-center text-slate-400 text-sm" }, "所選日期／篩選條件下尚無學生操練紀錄。")
          : displayTab === "students"
            ? h("div", { className: "space-y-2.5" },
                studentSummaries.map(stu => {
                  const isOpen = expandedSid === stu.sid;
                  const acc = stu.totalSum > 0 ? Math.round((stu.correctSum / stu.totalSum) * 100) : 0;
                  return h("div", { key: stu.sid, className: "bg-white rounded-2xl border overflow-hidden" },
                    h("button", {
                      onClick: () => { if (isOpen) setExpandedSid(""); else { setExpandedSid(stu.sid); ensureTopicQuestionsLoaded(Array.from(stu.topicsSet)); } },
                      className: "w-full text-left p-4 hover:bg-slate-50 transition flex flex-wrap items-center justify-between gap-3"
                    },
                      h("div", { className: "flex flex-wrap items-center gap-2.5" },
                        h("span", { className: "px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-black mono" }, stu.cls ? `${stu.cls} (${stu.num || "-"})` : stu.sid),
                        h("span", { className: "font-black text-base text-slate-800" }, stu.name),
                        h("span", { className: "text-xs text-slate-400 mono" }, stu.sid),
                        Array.from(stu.topicsSet).map(tk => h("span", { key: tk, className: "px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-bold mono" }, tk))
                      ),
                      h("div", { className: "flex flex-wrap items-center gap-3 text-xs font-bold" },
                        h("span", { className: "text-indigo-700" }, `✓ 完成 ${stu.doneCount} 局`),
                        stu.quitCount > 0 && h("span", { className: "px-2 py-0.5 rounded-full bg-rose-50 text-rose-700" }, `⚠️ 跳出 ${stu.quitCount} 次`),
                        stu.totalSum > 0 && h("span", { className: "text-slate-700" }, `答對 ${stu.correctSum}/${stu.totalSum} (${acc}%)`),
                        h("span", { className: "px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-black" }, `+${stu.ptsSum} 💎`),
                        h("span", { className: "text-slate-400" }, isOpen ? "▲ 收起" : "▼ 檢視做過的題目")
                      )
                    ),
                    isOpen && h("div", { className: "border-t bg-slate-50/70 p-4 space-y-3" },
                      stu.attempts.map((att, aIdx) => {
                        const isDone = att.status === "DONE";
                        const diffMeta = DIFF_CONFIG[normalizeDiff(att.diff)] || DIFF_CONFIG.EASY;
                        return h("div", { key: att.id || aIdx, className: "bg-white rounded-xl border p-4 space-y-3" },
                          h("div", { className: "flex flex-wrap items-center justify-between gap-2 pb-2 border-b" },
                            h("div", { className: "flex flex-wrap items-center gap-2" },
                              h("span", { className: "text-xs font-black mono text-slate-500" }, rangeMode === "week" ? `${att.date || ""} ${formatHkTime(att.startedAt)}` : formatHkTime(att.startedAt)),
                              h("span", { className: "px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-xs font-black mono" }, att.topic),
                              h("span", { className: "font-bold text-xs text-slate-700" }, topicsObj?.[att.topic]?.titleZh || att.topicZh || att.topic),
                              h("span", { className: `px-2 py-0.5 rounded text-[11px] font-black border ${diffMeta.cls}` }, diffMeta.zh)
                            ),
                            h("div", { className: "flex items-center gap-2 text-xs font-black" },
                              isDone
                                ? h(React.Fragment, null, h("span", { className: "text-slate-700" }, `得分：${att.score} / ${att.total}`), att.pts > 0 ? h("span", { className: "px-2 py-0.5 rounded bg-emerald-100 text-emerald-800" }, `+${att.pts} 💎`) : h("span", { className: "px-2 py-0.5 rounded bg-slate-100 text-slate-500" }, "自由加練 (0💎)"))
                                : h("span", { className: "px-2 py-0.5 rounded bg-rose-100 text-rose-800" }, att.hasTicket ? "⚠️ 中途跳出（已扣 1 次機會）" : "⚠️ 中途離開（自由練習）")
                            )
                          ),
                          h("div", { className: "space-y-2" },
                            (att.items || []).map((it, qIdx) => {
                              const fullQ = bankQuestionMap[att.topic]?.[it.qid];
                              const qType = it.type || normalizeQuestionType(fullQ);
                              const typeMeta = QUESTION_TYPES[qType] || QUESTION_TYPES.mc;
                              return h("div", { key: it.qid || qIdx, className: "rounded-xl border p-3 text-xs space-y-1 " + (!isDone ? "bg-slate-50 border-slate-200" : it.ok ? "bg-emerald-50/40 border-emerald-200" : "bg-rose-50/40 border-rose-200") },
                                h("div", { className: "flex items-center justify-between gap-2" },
                                  h("div", { className: "flex items-center gap-1.5" },
                                    h("span", { className: "font-black mono text-slate-500" }, `Q${qIdx + 1} · ${it.qid}`),
                                    h("span", { className: `text-[10px] font-black px-2 py-0.5 rounded border ${typeMeta.badge}` }, typeMeta.zh)
                                  ),
                                  isDone ? h("span", { className: "font-black " + (it.ok ? "text-emerald-700" : "text-rose-700") }, it.ok ? "✓ 答對" : "✕ 答錯") : h("span", { className: "text-slate-400 font-bold" }, "未完成")
                                ),
                                h("div", { className: "font-bold text-slate-800 whitespace-pre-line" }, fullQ ? (fullQ.stem?.zh || fullQ.stem?.en) : (it.s ? `${it.s}…` : it.qid)),
                                isDone && h("div", { className: "flex flex-wrap gap-x-4 gap-y-1 pt-1" },
                                  h("span", { className: it.ok ? "text-emerald-700 font-bold" : "text-rose-700 font-bold" }, `學生作答：${formatLogAnswerReadable(att.topic, it, it.pick)}`),
                                  !it.ok && h("span", { className: "text-emerald-700 font-bold" }, `標準答案：${formatLogAnswerReadable(att.topic, it, it.ans)}`)
                                )
                              );
                            })
                          )
                        );
                      })
                    )
                  );
                })
              )
            : h("div", { className: "space-y-3" },
                wrongQuestionsRank.length === 0
                  ? h("div", { className: "bg-white rounded-2xl border p-10 text-center text-emerald-700 font-bold text-sm" }, "🎉 目前所有已完成題目均全數答對，沒有錯題紀錄。")
                  : wrongQuestionsRank.map((wq, idx) => {
                      const fullQ = bankQuestionMap[wq.topic]?.[wq.qid];
                      const qType = wq.type || normalizeQuestionType(fullQ);
                      const typeMeta = QUESTION_TYPES[qType] || QUESTION_TYPES.mc;
                      const errRate = Math.round((wq.wrong / wq.attempts) * 100);
                      const topPicks = Object.entries(wq.pickCounts || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);

                      return h("div", { key: wq.key, className: "bg-white rounded-2xl border p-4 space-y-2.5" },
                        h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
                          h("div", { className: "flex items-center gap-2" },
                            h("span", { className: "px-2.5 py-0.5 rounded-lg bg-rose-600 text-white text-xs font-black" }, `TOP ${idx + 1}`),
                            h("span", { className: "px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-xs font-black mono" }, wq.topic),
                            h("span", { className: `px-2 py-0.5 rounded text-[11px] font-black border ${typeMeta.badge}` }, typeMeta.zh),
                            h("span", { className: "text-xs font-bold text-slate-500 mono" }, wq.qid)
                          ),
                          h("div", { className: "text-xs font-black text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1 rounded-xl" }, `答錯 ${wq.wrong} / ${wq.attempts} 人次（錯誤率 ${errRate}%）`)
                        ),
                        h("div", { className: "font-bold text-sm text-slate-800 whitespace-pre-line pt-1" }, fullQ ? (fullQ.stem?.zh || fullQ.stem?.en) : (wq.stemShort ? `${wq.stemShort}…` : wq.qid)),
                        fullQ?.media && h(MediaBlock, { media: fullQ.media, lang: "zh", showZones: qType === "hotspot" ? fullQ.targetZones : null }),
                        qType === "mc" && fullQ && Array.isArray(fullQ.options)
                          ? h("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1" },
                              fullQ.options.map(opt => {
                                const isRight = String(opt.id) === String(fullQ.answer);
                                const pickedCnt = wq.pickCounts[opt.id] || 0;
                                return h("div", { key: opt.id, className: "text-xs px-3 py-1.5 rounded-xl border flex justify-between items-center " + (isRight ? "bg-emerald-50 border-emerald-300 font-bold text-emerald-900" : "bg-slate-50 border-slate-200 text-slate-700") },
                                  h("span", null, `[${opt.id}] ${opt.zh || opt.en}`),
                                  h("span", { className: "font-black mono " + (!isRight && pickedCnt > 0 ? "text-rose-600" : "text-slate-500") }, `${pickedCnt} 人選`)
                                );
                              })
                            )
                          : h("div", { className: "space-y-1.5 pt-1 text-xs" },
                              h("div", { className: "px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 font-bold text-emerald-900" }, `✓ 標準答案：${formatLogAnswerReadable(wq.topic, wq, wq.ans)}`),
                              topPicks.length > 0 && h("div", { className: "flex flex-wrap gap-1.5" }, topPicks.map(([pk, cnt]) => h("span", { key: pk, className: "px-2.5 py-1 rounded-lg bg-slate-100 border text-slate-700 font-semibold" }, `${formatLogAnswerReadable(wq.topic, wq, pk)}（${cnt} 人）`)))
                            )
                      );
                    })
              )
    );
  }

  // =========================================================================
  // 1. 教師端主元件：SelfStudyTeacherView
  // =========================================================================
  function SelfStudyTeacherView(props) {
    const db = props?.db || (window.firebase ? window.firebase.firestore() : null);
    const [teacherTab, setTeacherTab] = useState("manage");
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
    const [promptDiff, setPromptDiff] = useState("ALL");
    const [showMerger, setShowMerger] = useState(false);
    const [mergeInput, setMergeInput] = useState("");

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
              Object.entries(inner).forEach(([k, v]) => { if (k !== "updatedAt" && k !== "_id") mergedSyl[k] = v; });
            }
          });
          const idxSnap = await db.collection("meta").doc("selfStudyIndex").get();
          const existingTopics = (idxSnap.exists ? idxSnap.data() : {})?.topics || {};
          if (cancelled) return;
          setSyllabusMap(mergedSyl);
          setTopicsObj(existingTopics);
          setSelectedKey(Object.keys(existingTopics).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0] || "");
          setPickedSylId(Object.keys(mergedSyl).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0] || "");
        } catch (err) { alert("讀取雲端自習設定失敗：" + err.message); }
        finally { if (!cancelled) setLoading(false); }
      })();
      return () => { cancelled = true; };
    }, [db]);

    useEffect(() => { setBankCheck(null); setShowBankPreview(false); }, [selectedKey]);

    const sortedTopicKeys = useMemo(() => Object.keys(topicsObj || {}).filter(k => {
      if (!searchText.trim()) return true;
      const q = searchText.trim().toLowerCase(), t = topicsObj[k] || {};
      return k.toLowerCase().includes(q) || String(t.titleZh || "").toLowerCase().includes(q) || String(t.titleEn || "").toLowerCase().includes(q);
    }).sort((a, b) => (Number(topicsObj[a]?.order ?? 999) - Number(topicsObj[b]?.order ?? 999)) || a.localeCompare(b, undefined, { numeric: true })), [topicsObj, searchText]);

    const currentTopic = selectedKey ? topicsObj[selectedKey] : null;
    const updateCurrentTopic = (patch) => {
      if (!selectedKey) return;
      setTopicsObj(prev => ({ ...prev, [selectedKey]: { ...(prev[selectedKey] || {}), ...patch } }));
      setSaveMsg("＊尚有未儲存變更");
    };

    const handleAddTopic = () => {
      if (newMode === "syllabus") {
        if (!pickedSylId) return alert("請先選擇 Syllabus 課題編號");
        if (topicsObj[pickedSylId]) { setSelectedKey(pickedSylId); return alert("此課題已在自習目錄中！"); }
        const info = syllabusMap[pickedSylId];
        const titleZh = typeof info === "object" && info ? (info.topic || info.name || pickedSylId) : String(info || pickedSylId);
        const safeFile = pickedSylId.replace(/[^a-zA-Z0-9_-]/g, "_");
        setTopicsObj(p => ({ ...p, [pickedSylId]: { syllabusKey: pickedSylId, domain: getDomainLabel(pickedSylId), titleZh, titleEn: "", syllabusDesc: (typeof info === "object" && info?.desc) || "", enabled: true, order: Object.keys(p).length + 1, notes: [], questionBankUrl: `./questionBank/${SUBJECT_TAG.toLowerCase()}_${safeFile}.json`, counts: { EASY: 0, NORMAL: 0, HARD: 0, HELL: 0 } } }));
        setSelectedKey(pickedSylId);
        setSaveMsg("＊已新增課題（請記得按右上角「儲存並發布」）");
      } else {
        const key = customKey.trim();
        if (!key || !/^[a-zA-Z0-9._-]+$/.test(key)) return alert("請輸入有效課題 ID（如 1.1.1 或 heat_01）");
        if (topicsObj[key]) { setSelectedKey(key); return alert("此課題 ID 已存在！"); }
        const safeFile = key.replace(/[^a-zA-Z0-9_-]/g, "_");
        setTopicsObj(p => ({ ...p, [key]: { syllabusKey: key, domain: getDomainLabel(key), titleZh: customZh.trim() || key, titleEn: customEn.trim() || "", syllabusDesc: "", enabled: true, order: Object.keys(p).length + 1, notes: [], questionBankUrl: `./questionBank/${SUBJECT_TAG.toLowerCase()}_${safeFile}.json`, counts: { EASY: 0, NORMAL: 0, HARD: 0, HELL: 0 } } }));
        setSelectedKey(key); setCustomKey(""); setCustomZh(""); setCustomEn("");
        setSaveMsg("＊已新增課題（請記得按右上角「儲存並發布」）");
      }
    };

    const handleVerifyQuestionBank = async () => {
      const url = (currentTopic?.questionBankUrl || "").trim();
      if (!url) return alert("請先填寫題庫 JSON 相對路徑（如 ./questionBank/phy_1_1_1.json）");
      setBankCheck({ status: "loading", msg: "正在從 GitHub 讀取並驗證 v2.0 JSON..." });
      try {
        const data = await fetchQuestionBankJson(url, true);
        const qs = Array.isArray(data.questions) ? data.questions : [];
        const counts = { EASY: 0, NORMAL: 0, HARD: 0, HELL: 0 };
        const typeCounts = { mc: 0, multi: 0, short: 0, hotspot: 0, drag: 0 };
        const warnings = [];

        qs.forEach((q, idx) => {
          const label = q.id || `#${idx + 1}`;
          const d = normalizeDiff(q.difficulty);
          if (d) counts[d]++; else warnings.push(`題目 ${label} 難度異常 (${q.difficulty})`);
          const qt = normalizeQuestionType(q);
          typeCounts[qt] = (typeCounts[qt] || 0) + 1;
          if (!q.stem?.zh && !q.stem?.en) warnings.push(`題目 ${label} 缺少題幹`);
          if (qt === "mc" && (!Array.isArray(q.options) || !q.options.some(o => String(o.id) === String(q.answer)))) warnings.push(`單選題 ${label} 選項或答案對應異常`);
          if (qt === "multi" && (!Array.isArray(q.options) || getMultiExpectedIds(q).length === 0)) warnings.push(`多選題 ${label} 缺少 answers 陣列`);
          if (qt === "short" && isShortNumericMode(q) && isNaN(Number(q.answer))) warnings.push(`數值短答題 ${label} 的 answer 須為數字`);
          if (qt === "hotspot" && (!q.media || !Array.isArray(q.targetZones) || !q.targetZones.length)) warnings.push(`點圖題 ${label} 缺少 media 或 targetZones`);
          if (qt === "drag" && (!Array.isArray(q.draggables) || !Array.isArray(q.dropZones))) warnings.push(`拖拉題 ${label} 缺少 draggables 或 dropZones`);
        });

        const patch = { counts, typeCounts };
        if (!currentTopic.titleZh && data.topicName?.zh) patch.titleZh = data.topicName.zh;
        if (!currentTopic.titleEn && data.topicName?.en) patch.titleEn = data.topicName.en;
        updateCurrentTopic(patch);

        const typeSummary = Object.entries(typeCounts).filter(([, c]) => c > 0).map(([k, c]) => `${QUESTION_TYPES[k].zh}:${c}`).join(" · ");
        setBankCheck({ status: warnings.length ? "warn" : "ok", msg: `成功讀取共 ${qs.length} 題（${typeSummary || "無"}）！` + (warnings.length ? ` 發現 ${warnings.length} 項提醒` : " 格式 100% 通過驗證"), warnings, counts, questions: qs });
      } catch (err) { setBankCheck({ status: "error", msg: "讀取失敗：" + err.message, warnings: [], questions: [] }); }
    };

    const handleSaveIndex = async () => {
      if (!db) return alert("找不到 Firestore 連線");
      setSaving(true);
      try {
        await db.collection("meta").doc("selfStudyIndex").set({ subject: SUBJECT_TAG, updatedAt: new Date().toISOString(), topicCount: Object.keys(topicsObj).length, topics: topicsObj });
        __memIndexCache = null;
        try { sessionStorage.removeItem(CACHE_KEY_INDEX); } catch (_) {}
        setSaveMsg("✓ 已成功發布至 meta/selfStudyIndex（" + new Date().toLocaleTimeString() + "）");
      } catch (err) { alert("儲存失敗：" + err.message); }
      finally { setSaving(false); }
    };

    const handleDownloadMergedJson = () => {
      if (!currentTopic || !mergeInput.trim()) return alert("請先貼上 JSON 內容");
      try {
        const blocks = mergeInput.replace(/```json|```/gi, "").split(/\n\s*---+\s*\n/).map(s => s.trim()).filter(Boolean);
        const allQs = [];
        blocks.forEach(b => { const p = JSON.parse(b); (Array.isArray(p) ? p : (p.questions || [])).forEach(q => allQs.push(q)); });
        const prefix = `${SUBJECT_TAG.toLowerCase()}_${String(selectedKey).replace(/[^a-zA-Z0-9]/g, "")}`;
        const out = { schemaVersion: "2.0", subject: SUBJECT_TAG, topicId: selectedKey, topicName: { zh: currentTopic.titleZh || selectedKey, en: currentTopic.titleEn || selectedKey }, updatedAt: new Date().toISOString().slice(0, 10), questions: allQs.map((q, i) => ({ ...q, id: q.id || `${prefix}_${String(i + 1).padStart(2, "0")}` })) };
        const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url; a.download = (currentTopic.questionBankUrl || "").split("/").pop() || `${prefix}.json`; a.click();
        URL.revokeObjectURL(url);
      } catch (err) { alert("合併失敗（兩段 JSON 之間請用一行 --- 分隔）：\n" + err.message); }
    };

    if (loading) return h("div", { className: "bg-white rounded-2xl border p-8 text-center text-slate-500 font-bold" }, "正在載入自習管理目錄...");
    const sylOptions = Object.keys(syllabusMap).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const currentCounts = readNormalizedCounts(currentTopic?.counts);

    return h("div", { className: "space-y-5" },
      h("div", { className: "bg-white rounded-2xl border p-5 space-y-4" },
        h("div", { className: "flex flex-wrap items-center justify-between gap-4" },
          h("div", null,
            h("div", { className: "flex flex-wrap items-center gap-2" },
              h("h2", { className: "text-xl font-black text-slate-800" }, "📚 自習與雙語互動題庫系統 v2.0"),
              h("span", { className: "text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200" }, "MC · 多選 · 短答 · 點圖 · 拖拉")
            ),
            h("p", { className: "text-xs text-slate-500 mt-1" }, "支援內嵌 SVG 互動題庫（0 Firebase 讀取），並可按日（僅 1 次讀取）檢視全校學生的操練明細與錯題雷達。")
          ),
          teacherTab === "manage" && h("div", { className: "flex items-center gap-3" },
            saveMsg && h("span", { className: "text-xs font-bold " + (saveMsg.startsWith("✓") ? "text-emerald-600" : "text-amber-600") }, saveMsg),
            h("button", { onClick: handleSaveIndex, disabled: saving, className: "bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-black px-5 py-2.5 rounded-xl text-sm shadow-sm transition" }, saving ? "儲存中…" : "💾 儲存並發布至學生端")
          )
        ),
        h("div", { className: "flex flex-wrap gap-2 pt-2 border-t" },
          h("button", { onClick: () => setTeacherTab("manage"), className: "px-4 py-2 rounded-xl text-sm font-black transition " + (teacherTab === "manage" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200") }, "🛠️ 課題筆記與題庫設定"),
          h("button", { onClick: () => setTeacherTab("history"), className: "px-4 py-2 rounded-xl text-sm font-black transition " + (teacherTab === "history" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200") }, "📊 每日學生操練紀錄 (History)")
        )
      ),

      teacherTab === "history"
        ? h(TeacherHistorySubView, { db, topicsObj })
        : h(React.Fragment, null,
            h("div", { className: "bg-white rounded-2xl border p-5 space-y-3" },
              h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
                h("div", { className: "font-bold text-sm text-slate-800" }, "➕ 新增自習課題／單元"),
                h("div", { className: "flex gap-2" },
                  h("button", { onClick: () => setNewMode("syllabus"), className: "px-3 py-1 rounded-lg text-xs font-bold border " + (newMode === "syllabus" ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600") }, "從 Syllabus 課題選取"),
                  h("button", { onClick: () => setNewMode("custom"), className: "px-3 py-1 rounded-lg text-xs font-bold border " + (newMode === "custom" ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600") }, "自訂課題 ID（如 1.1.1）")
                )
              ),
              newMode === "syllabus"
                ? h("div", { className: "flex flex-wrap gap-2 items-center" },
                    sylOptions.length > 0
                      ? h("select", { value: pickedSylId, onChange: e => setPickedSylId(e.target.value), className: "flex-1 min-w-[260px] border rounded-xl px-3 py-2 text-sm font-semibold bg-white" },
                          sylOptions.map(id => {
                            const info = syllabusMap[id], name = typeof info === "object" && info ? (info.topic || info.name || "") : String(info || "");
                            return h("option", { key: id, value: id }, `[${id}] ${name}${topicsObj[id] ? "（已加入）" : ""}`);
                          })
                        )
                      : h("div", { className: "text-xs text-amber-600 font-semibold" }, "尚未偵測到雲端 Syllabus，可切換至「自訂課題 ID」直接建立（例如 1.1.1）。"),
                    sylOptions.length > 0 && h("button", { onClick: handleAddTopic, className: "bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl text-sm" }, "加入目錄")
                  )
                : h("div", { className: "grid grid-cols-1 md:grid-cols-4 gap-2" },
                    h("input", { placeholder: "課題 ID（如 1.1.1）", value: customKey, onChange: e => setCustomKey(e.target.value), className: "border rounded-xl px-3 py-2 text-sm mono" }),
                    h("input", { placeholder: "中文名稱（如 溫度、溫標與溫度計）", value: customZh, onChange: e => setCustomZh(e.target.value), className: "border rounded-xl px-3 py-2 text-sm" }),
                    h("input", { placeholder: "英文名稱（如 Temperature & Thermometers）", value: customEn, onChange: e => setCustomEn(e.target.value), className: "border rounded-xl px-3 py-2 text-sm" }),
                    h("button", { onClick: handleAddTopic, className: "bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl text-sm" }, "建立課題")
                  )
            ),

            h("div", { className: "grid grid-cols-1 lg:grid-cols-12 gap-5 items-start" },
              h("div", { className: "lg:col-span-4 bg-white rounded-2xl border p-4 space-y-3" },
                h("div", { className: "font-bold text-sm text-slate-700" }, `已設定課題（${Object.keys(topicsObj).length}）`),
                h("input", { placeholder: "搜尋課題編號或名稱…", value: searchText, onChange: e => setSearchText(e.target.value), className: "w-full border rounded-xl px-3 py-1.5 text-xs" }),
                sortedTopicKeys.length === 0
                  ? h("div", { className: "text-xs text-slate-400 py-8 text-center" }, "尚未加入任何課題。")
                  : h("div", { className: "space-y-1.5 max-h-[540px] overflow-y-auto pr-1" },
                      sortedTopicKeys.map(key => {
                        const t = topicsObj[key] || {}, nc = readNormalizedCounts(t.counts);
                        const totalQ = DIFFICULTIES.reduce((s, d) => s + (nc[d] || 0), 0);
                        return h("button", { key, onClick: () => setSelectedKey(key), className: "w-full text-left p-3 rounded-xl border transition " + (key === selectedKey ? "bg-indigo-50 border-indigo-400 ring-1 ring-indigo-300" : "bg-white hover:bg-slate-50 border-slate-200") },
                          h("div", { className: "flex items-center justify-between gap-1" },
                            h("span", { className: "text-xs font-black mono text-indigo-700" }, `[${key}]`),
                            h("span", { className: "text-[10px] font-bold px-2 py-0.5 rounded-full " + (t.enabled !== false ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500") }, t.enabled !== false ? "公開中" : "已隱藏")
                          ),
                          h("div", { className: "font-bold text-sm text-slate-800 mt-1 truncate" }, t.titleZh || "（未命名）"),
                          t.titleEn && h("div", { className: "text-[11px] text-slate-500 truncate" }, t.titleEn),
                          h("div", { className: "flex gap-2 mt-2 text-[11px] text-slate-500 font-semibold" },
                            h("span", null, `📖 筆記/Sim: ${Array.isArray(t.notes) ? t.notes.length : 0}`),
                            h("span", null, `🎯 題庫: ${totalQ} 題`)
                          )
                        );
                      })
                    )
              ),

              h("div", { className: "lg:col-span-8 space-y-4" },
                !currentTopic
                  ? h("div", { className: "bg-white rounded-2xl border p-10 text-center text-slate-400 text-sm" }, "請在左側點選課題開始設定。")
                  : h(React.Fragment, null,
                      h("div", { className: "bg-white rounded-2xl border p-5 space-y-4" },
                        h("div", { className: "flex flex-wrap items-center justify-between gap-2 border-b pb-3" },
                          h("div", { className: "flex items-center gap-2" },
                            h("span", { className: "px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-black text-xs mono" }, selectedKey),
                            h("span", { className: "text-xs font-bold text-slate-500" }, currentTopic.domain || getDomainLabel(selectedKey))
                          ),
                          h("div", { className: "flex items-center gap-3" },
                            h("label", { className: "flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer" },
                              h("input", { type: "checkbox", checked: currentTopic.enabled !== false, onChange: e => updateCurrentTopic({ enabled: e.target.checked }) }),
                              "開放學生端顯示"
                            ),
                            h("button", { onClick: () => { if (confirm(`確定移除課題「${selectedKey}」？`)) { const n = { ...topicsObj }; delete n[selectedKey]; setTopicsObj(n); setSelectedKey(Object.keys(n)[0] || ""); setSaveMsg("＊已移除課題"); } }, className: "text-xs text-rose-600 hover:underline font-bold" }, "移除課題")
                          )
                        ),
                        h("div", { className: "grid grid-cols-1 md:grid-cols-3 gap-3" },
                          h("label", { className: "block text-xs font-bold text-slate-600" }, "中文課題名稱", h("input", { value: currentTopic.titleZh || "", onChange: e => updateCurrentTopic({ titleZh: e.target.value }), className: "mt-1 w-full border rounded-xl px-3 py-2 text-sm font-semibold text-slate-800" })),
                          h("label", { className: "block text-xs font-bold text-slate-600" }, "英文課題名稱", h("input", { value: currentTopic.titleEn || "", onChange: e => updateCurrentTopic({ titleEn: e.target.value }), className: "mt-1 w-full border rounded-xl px-3 py-2 text-sm font-semibold text-slate-800" })),
                          h("label", { className: "block text-xs font-bold text-slate-600" }, "所屬範疇分類", h("input", { value: currentTopic.domain || getDomainLabel(selectedKey), onChange: e => updateCurrentTopic({ domain: e.target.value }), className: "mt-1 w-full border rounded-xl px-3 py-2 text-sm text-slate-700" }))
                        )
                      ),

                      h("div", { className: "bg-white rounded-2xl border p-5 space-y-4" },
                        h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
                          h("div", null, h("h3", { className: "font-bold text-slate-800 text-base" }, "🔬 HTML 互動筆記／模擬器"), h("p", { className: "text-xs text-slate-500" }, "支援相對路徑（如 ./sims/heat_sim.html）或完整網址。")),
                          h("button", { onClick: () => updateCurrentTopic({ notes: [...(currentTopic.notes || []), { id: "n_" + Date.now(), type: "sim", titleZh: "", titleEn: "", url: "./sims/" }] }), className: "bg-sky-600 hover:bg-sky-700 text-white font-bold px-3.5 py-1.5 rounded-xl text-xs" }, "＋ 新增筆記／模擬器")
                        ),
                        (!currentTopic.notes || !currentTopic.notes.length)
                          ? h("div", { className: "text-xs text-slate-400 border border-dashed rounded-xl p-5 text-center" }, "尚未綁定任何 HTML 筆記或模擬器。")
                          : h("div", { className: "space-y-3" },
                              currentTopic.notes.map((n, idx) => {
                                const patchRow = p => { const l = [...currentTopic.notes]; l[idx] = { ...l[idx], ...p }; updateCurrentTopic({ notes: l }); };
                                return h("div", { key: n.id || idx, className: "border rounded-xl p-3 bg-slate-50 space-y-2" },
                                  h("div", { className: "grid grid-cols-1 md:grid-cols-12 gap-2 items-center" },
                                    h("select", { value: n.type || "sim", onChange: e => patchRow({ type: e.target.value }), className: "md:col-span-2 border rounded-lg px-2 py-1.5 text-xs font-bold bg-white" }, h("option", { value: "sim" }, "⚡ 模擬器"), h("option", { value: "note" }, "📖 筆記")),
                                    h("input", { placeholder: "中文標題", value: n.titleZh || "", onChange: e => patchRow({ titleZh: e.target.value }), className: "md:col-span-5 border rounded-lg px-2.5 py-1.5 text-xs bg-white" }),
                                    h("input", { placeholder: "English Title", value: n.titleEn || "", onChange: e => patchRow({ titleEn: e.target.value }), className: "md:col-span-5 border rounded-lg px-2.5 py-1.5 text-xs bg-white" })
                                  ),
                                  h("div", { className: "flex flex-wrap gap-2 items-center" },
                                    h("input", { placeholder: "./sims/example.html", value: n.url || "", onChange: e => patchRow({ url: e.target.value }), className: "flex-1 border rounded-lg px-2.5 py-1.5 text-xs mono bg-white" }),
                                    h("button", { onClick: () => { if (n.url) { setPreviewTitle(n.titleZh || n.url); setPreviewUrl(n.url); } }, className: "px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold" }, "👁️ 預覽"),
                                    h("a", { href: n.url || "#", target: "_blank", rel: "noopener noreferrer", className: "px-3 py-1.5 rounded-lg bg-white border text-slate-700 text-xs font-bold" }, "↗ 新分頁"),
                                    h("button", { onClick: () => { const l = [...currentTopic.notes]; l.splice(idx, 1); updateCurrentTopic({ notes: l }); }, className: "px-2.5 py-1.5 rounded-lg text-rose-600 text-xs font-bold" }, "刪除")
                                  )
                                );
                              })
                            )
                      ),

                      h("div", { className: "bg-white rounded-2xl border p-5 space-y-4" },
                        h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
                          h("div", null, h("h3", { className: "font-bold text-slate-800 text-base" }, "🎯 雙語互動題庫 JSON v2.0"), h("p", { className: "text-xs text-slate-500" }, "支援 MC、多選、短答計算、圖中點選、拖拉配對及內嵌 SVG。")),
                          h("div", { className: "flex flex-wrap items-center gap-1.5" },
                            h("select", { value: promptDiff, onChange: e => setPromptDiff(e.target.value), className: "border rounded-xl px-2.5 py-1.5 text-xs font-bold bg-slate-50" },
                              h("option", { value: "ALL" }, "一次生全 20 題"),
                              h("option", { value: "EASY" }, "分批：EASY 5 題"),
                              h("option", { value: "NORMAL" }, "分批：NORMAL 5 題"),
                              h("option", { value: "HARD" }, "分批：HARD 5 題"),
                              h("option", { value: "HELL" }, "分批：HELL 5 題")
                            ),
                            h("button", { onClick: async () => { try { await navigator.clipboard.writeText(buildAiQuestionBankPrompt(currentTopic, promptDiff)); alert("已複製 v2.0 雙語互動題庫 Prompt！"); } catch (_) { alert("複製失敗"); } }, className: "bg-violet-600 hover:bg-violet-700 text-white font-bold px-3 py-1.5 rounded-xl text-xs" }, "🤖 複製 v2.0 Prompt"),
                            h("button", { onClick: () => setShowMerger(v => !v), className: "bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3 py-1.5 rounded-xl text-xs border" }, "🧩 合併 JSON")
                          )
                        ),

                        showMerger && h("div", { className: "rounded-2xl bg-violet-50/70 border border-violet-200 p-3.5 space-y-2" },
                          h("div", { className: "text-xs font-black text-violet-900" }, "🧩 多份難度 JSON 合併器（兩份 JSON 之間請用一行 `---` 分隔）"),
                          h("textarea", { rows: 5, value: mergeInput, onChange: e => setMergeInput(e.target.value), placeholder: "{ \"questions\": [...] }\n---\n{ \"questions\": [...] }", className: "w-full border rounded-xl p-2.5 text-xs mono bg-white" }),
                          h("div", { className: "flex justify-end gap-2" },
                            h("button", { onClick: () => setMergeInput(""), className: "px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600" }, "清空"),
                            h("button", { onClick: handleDownloadMergedJson, className: "px-4 py-1.5 rounded-xl text-xs font-black bg-violet-600 text-white" }, "📥 合併並下載 .json")
                          )
                        ),

                        h("div", { className: "flex flex-wrap gap-2" },
                          h("input", { value: currentTopic.questionBankUrl || "", onChange: e => updateCurrentTopic({ questionBankUrl: e.target.value }), placeholder: "./questionBank/phy_1_1_1.json", className: "flex-1 border rounded-xl px-3 py-2 text-xs mono bg-slate-50" }),
                          h("button", { onClick: handleVerifyQuestionBank, className: "bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl text-xs" }, "🔍 測試讀取並驗證 v2.0")
                        ),

                        h("div", { className: "grid grid-cols-2 sm:grid-cols-4 gap-2" },
                          DIFFICULTIES.map(d => {
                            const cnt = currentCounts[d] || 0, meta = DIFF_CONFIG[d];
                            return h("div", { key: d, className: `border rounded-xl p-2.5 ${meta.cls}` },
                              h("div", { className: "flex items-center justify-between text-[11px] font-black" }, h("span", null, meta.zh), h("span", null, `+${meta.points}💎`)),
                              h("div", { className: "text-lg font-black mt-0.5" }, `${cnt} 題`),
                              h("div", { className: "text-[10px] font-semibold opacity-80" }, cnt >= 5 ? "✓ 可隨機抽 5 題" : "（未滿 5 題）")
                            );
                          })
                        ),

                        bankCheck && h("div", { className: "rounded-xl border p-3.5 text-xs space-y-2 " + (bankCheck.status === "ok" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : bankCheck.status === "warn" ? "bg-amber-50 border-amber-200 text-amber-900" : bankCheck.status === "loading" ? "bg-slate-50 border-slate-200 text-slate-600" : "bg-rose-50 border-rose-200 text-rose-800") },
                          h("div", { className: "flex flex-wrap items-center justify-between gap-2 font-bold" },
                            h("span", null, bankCheck.msg),
                            bankCheck.questions?.length > 0 && h("button", { onClick: () => setShowBankPreview(!showBankPreview), className: "underline text-indigo-700 font-black" }, showBankPreview ? "收起預覽 ▲" : `展開預覽全部 ${bankCheck.questions.length} 題 ▼`)
                          ),
                          bankCheck.warnings?.length > 0 && h("ul", { className: "list-disc pl-5 space-y-0.5 text-[11px]" }, bankCheck.warnings.map((w, i) => h("li", { key: i }, w))),
                          showBankPreview && bankCheck.questions && h("div", { className: "mt-3 space-y-3 max-h-[520px] overflow-y-auto bg-white rounded-xl p-3.5 border text-slate-800" },
                            bankCheck.questions.map((q, i) => {
                              const qt = normalizeQuestionType(q), qtMeta = QUESTION_TYPES[qt] || QUESTION_TYPES.mc, ev = evaluateQuestion(q, undefined, "zh");
                              return h("div", { key: q.id || i, className: "border-b last:border-b-0 pb-3 space-y-1.5" },
                                h("div", { className: "flex flex-wrap items-center gap-2" },
                                  h("span", { className: "text-[10px] font-black px-2 py-0.5 rounded bg-slate-100 mono" }, `#${i + 1} ${normalizeDiff(q.difficulty) || q.difficulty}`),
                                  h("span", { className: `text-[10px] font-black px-2 py-0.5 rounded border ${qtMeta.badge}` }, qtMeta.zh),
                                  h("span", { className: "text-[10px] text-slate-400 mono" }, q.id || "")
                                ),
                                h("div", { className: "font-bold text-xs whitespace-pre-line" }, q.stem?.zh || ""),
                                q.stem?.en && h("div", { className: "text-[11px] text-slate-500 whitespace-pre-line" }, q.stem.en),
                                q.media && h(MediaBlock, { media: q.media, lang: "zh", showZones: qt === "hotspot" ? q.targetZones : null }),
                                (qt === "mc" || qt === "multi") && Array.isArray(q.options) && h("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1" },
                                  q.options.map(opt => {
                                    const rightIds = qt === "multi" ? getMultiExpectedIds(q) : [String(q.answer)];
                                    const isC = rightIds.includes(String(opt.id));
                                    return h("div", { key: opt.id, className: "text-[11px] px-2 py-1 rounded border " + (isC ? "bg-emerald-50 border-emerald-300 font-bold text-emerald-800" : "bg-slate-50 border-slate-200") }, `[${opt.id}] ${opt.zh || ""} / ${opt.en || ""}`);
                                  })
                                ),
                                (qt === "short" || qt === "hotspot" || qt === "drag") && h("div", { className: "text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5" }, `✓ 標準答案：${ev.correctSummary}`),
                                (q.explanation?.zh || q.explanation?.en) && h("div", { className: "text-[11px] text-indigo-700 bg-indigo-50 rounded p-2 mt-1 whitespace-pre-line" }, "💡 詳解：", q.explanation?.zh || "", q.explanation?.en ? ` | ${q.explanation.en}` : "")
                              );
                            })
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
              h("a", { href: previewUrl, target: "_blank", rel: "noopener noreferrer", className: "text-xs font-bold px-3 py-1 rounded-lg border bg-white" }, "↗ 新分頁"),
              h("button", { onClick: () => setPreviewUrl(""), className: "text-xs font-black px-3 py-1 rounded-lg bg-rose-600 text-white" }, "關閉 ✕")
            )
          ),
          h("iframe", { src: previewUrl, title: previewTitle, className: "w-full flex-1 border-0 bg-white" })
        )
      )
    );
  }

  // =========================================================================
  // 2. 學生端元件：SelfStudyStudentNotesView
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

    useEffect(() => { setLang(detectDefaultLang(student)); }, [student?.lang]);
    useEffect(() => {
      let cancelled = false;
      (async () => {
        setLoading(true);
        try {
          const data = await loadSelfStudyIndex(db, (refreshTick || 0) > 0, CACHE_KEY_INDEX);
          if (!cancelled) setIndexData(data || { topics: {} });
        } catch (_) {}
        finally { if (!cancelled) setLoading(false); }
      })();
      return () => { cancelled = true; };
    }, [db, refreshTick]);

    const visibleTopics = useMemo(() => Object.entries(indexData?.topics || {}).filter(([, t]) => t && t.enabled !== false).map(([key, t]) => {
      const validNotes = (Array.isArray(t.notes) ? t.notes : []).filter(n => n?.url && String(n.url).trim() !== "" && String(n.url).trim() !== "./sims/");
      const nc = readNormalizedCounts(t.counts);
      return { key, ...t, domainLabel: t.domain || getDomainLabel(key), validNotes, totalQ: DIFFICULTIES.reduce((s, d) => s + (nc[d] || 0), 0) };
    }).sort((a, b) => (Number(a.order ?? 999) - Number(b.order ?? 999)) || String(a.key).localeCompare(String(b.key), undefined, { numeric: true })), [indexData]);

    const domains = useMemo(() => Array.from(new Set(visibleTopics.map(t => t.domainLabel))), [visibleTopics]);
    const filteredTopics = useMemo(() => visibleTopics.filter(t => {
      if (domainFilter !== "ALL" && t.domainLabel !== domainFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit = t.key.toLowerCase().includes(q) || String(t.titleZh || "").toLowerCase().includes(q) || String(t.titleEn || "").toLowerCase().includes(q) || t.validNotes.some(n => String(n.titleZh || "").toLowerCase().includes(q) || String(n.titleEn || "").toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    }), [visibleTopics, domainFilter, search]);

    if (loading) return h("div", { className: "bg-white rounded-3xl border p-12 text-center text-slate-400 font-bold" }, lang === "en" ? "Loading notes & simulators..." : "正在載入課題筆記與模擬器…");

    return h("div", { className: "space-y-5" },
      h("div", { className: "flex flex-wrap items-start justify-between gap-3" },
        h("div", null,
          h("h2", { className: "text-2xl font-black text-slate-800" }, lang === "en" ? "🔬 Topic Notes & Simulators" : "🔬 課題筆記與互動模擬器"),
          h("p", { className: "text-sm text-slate-500 mt-1" }, lang === "en" ? "Explore interactive simulations and bilingual revision notes." : "互動模擬器與重點溫習筆記，支援頁內直接操作或全螢幕開啟。")
        ),
        h("div", { className: "flex items-center gap-1 bg-white border rounded-2xl p-1 shadow-sm" },
          h("button", { type: "button", onClick: () => setLang("zh"), className: "px-3.5 py-1.5 rounded-xl text-xs font-black transition " + (lang === "zh" ? "bg-indigo-600 text-white" : "text-slate-600") }, "繁體中文"),
          h("button", { type: "button", onClick: () => setLang("en"), className: "px-3.5 py-1.5 rounded-xl text-xs font-black transition " + (lang === "en" ? "bg-indigo-600 text-white" : "text-slate-600") }, "English")
        )
      ),
      h("div", { className: "bg-white rounded-3xl border p-4 shadow-sm space-y-3" },
        h("div", { className: "flex flex-wrap gap-2" },
          h("button", { type: "button", onClick: () => setDomainFilter("ALL"), className: "px-3.5 py-1.5 rounded-full text-xs font-black border " + (domainFilter === "ALL" ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600 border-slate-200") }, lang === "en" ? "All Topics" : "全部範疇"),
          domains.map(dom => h("button", { key: dom, type: "button", onClick: () => setDomainFilter(dom), className: "px-3.5 py-1.5 rounded-full text-xs font-black border " + (domainFilter === dom ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600 border-slate-200") }, dom))
        ),
        h("input", { value: search, onChange: e => setSearch(e.target.value), placeholder: lang === "en" ? "Search topic or simulator..." : "搜尋課題編號、名稱或模擬器…", className: "w-full border rounded-2xl px-4 py-2.5 text-sm bg-slate-50 focus:bg-white focus:outline-none" })
      ),
      filteredTopics.length === 0
        ? h("div", { className: "bg-white rounded-3xl border p-12 text-center text-slate-400" }, lang === "en" ? "No published notes found." : "目前尚無已公開的課題筆記或模擬器。")
        : h("div", { className: "grid grid-cols-1 md:grid-cols-2 gap-4" },
            filteredTopics.map(t => {
              const displayTitle = pickBilingual(t.titleZh, t.titleEn, lang) || t.key;
              const hasBank = Boolean((t.questionBankUrl || "").trim()) || t.totalQ > 0;
              return h("div", { key: t.key, className: "bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between space-y-4" },
                h("div", { className: "space-y-2" },
                  h("div", { className: "flex items-center justify-between gap-2" },
                    h("span", { className: "px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-black mono" }, t.key),
                    h("span", { className: "text-xs font-bold text-slate-400" }, t.domainLabel)
                  ),
                  h("div", { className: "text-lg font-black text-slate-800 leading-snug" }, displayTitle),
                  t.validNotes.length === 0
                    ? h("div", { className: "text-xs text-slate-400 bg-slate-50 rounded-2xl p-3.5 text-center mt-2" }, lang === "en" ? "Notes coming soon" : "此課題暫未掛載筆記／模擬器")
                    : h("div", { className: "space-y-2 pt-2" },
                        t.validNotes.map((n, idx) => {
                          const isSim = (n.type || "sim") === "sim";
                          const nTitle = pickBilingual(n.titleZh, n.titleEn, lang) || (isSim ? "Simulator" : "Note");
                          return h("div", { key: n.id || idx, className: "rounded-2xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between gap-2" },
                            h("div", { className: "flex items-center gap-2 min-w-0 flex-1" },
                              h("span", { className: "text-[11px] font-black px-2 py-0.5 rounded-lg shrink-0 " + (isSim ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800") }, isSim ? (lang === "en" ? "⚡ SIM" : "⚡ 模擬器") : (lang === "en" ? "📖 NOTE" : "📖 筆記")),
                              h("span", { className: "text-sm font-bold text-slate-800 truncate" }, nTitle)
                            ),
                            h("div", { className: "flex items-center gap-1.5 shrink-0" },
                              h("button", { type: "button", onClick: () => setActiveNote({ title: nTitle, url: n.url, topicKey: t.key }), className: "px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-black" }, lang === "en" ? "Open" : "頁內開啟"),
                              h("a", { href: n.url, target: "_blank", rel: "noopener noreferrer", className: "px-2.5 py-1.5 rounded-xl bg-white border text-slate-600 text-xs font-black" }, "↗")
                            )
                          );
                        })
                      )
                ),
                hasBank && onGoPractice && h("div", { className: "pt-2 border-t border-slate-100 flex items-center justify-between" },
                  h("span", { className: "text-xs font-bold text-slate-400" }, t.totalQ > 0 ? (lang === "en" ? `${t.totalQ} interactive Qs` : `已備有 ${t.totalQ} 題互動練習`) : (lang === "en" ? "Interactive practice ready" : "已備有雙語互動練習")),
                  h("button", { type: "button", onClick: () => onGoPractice(t.key), className: "text-xs font-black text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-1.5 rounded-xl" }, lang === "en" ? "🎯 Practice →" : "🎯 操練此課題 →")
                )
              );
            })
          ),
      activeNote && h("div", { className: "fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-2 sm:p-4" },
        h("div", { className: "bg-white rounded-3xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden shadow-2xl border" },
          h("div", { className: "px-4 py-3 border-b bg-slate-50 flex items-center justify-between gap-2" },
            h("div", { className: "flex items-center gap-2 min-w-0" },
              h("span", { className: "px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-xs font-black mono" }, activeNote.topicKey),
              h("span", { className: "font-black text-sm text-slate-800 truncate" }, activeNote.title)
            ),
            h("div", { className: "flex items-center gap-2 shrink-0" },
              onGoPractice && h("button", { type: "button", onClick: () => { const tk = activeNote.topicKey; setActiveNote(null); onGoPractice(tk); }, className: "text-xs font-black px-3 py-1.5 rounded-xl bg-emerald-600 text-white" }, lang === "en" ? "🎯 Practice" : "🎯 做題操練"),
              h("a", { href: activeNote.url, target: "_blank", rel: "noopener noreferrer", className: "text-xs font-bold px-3 py-1.5 rounded-xl border bg-white text-slate-700" }, "↗"),
              h("button", { type: "button", onClick: () => setActiveNote(null), className: "text-xs font-black px-3.5 py-1.5 rounded-xl bg-rose-600 text-white" }, "✕")
            )
          ),
          h("iframe", { src: activeNote.url, title: activeNote.title, allow: "fullscreen", className: "w-full flex-1 border-0 bg-white" })
        )
      )
    );
  }

  // =========================================================================
  // 3. 學生端元件：SelfStudyStudentPracticeView（v2.0 多元互動操練引擎）
  // =========================================================================
  // =========================================================================
// 錯題概念追問引擎（標準一換一確認：自動比對物理/化學概念詞彙抽同類新題）
// =========================================================================
const __ZH_STOP = new Set(["如圖","所示","下列","哪項","哪些","正確","錯誤","什麼","甚麼","多少","計算","求該","溫度","物體","學生","實驗","因為","所以","代表","可以","一個","之間","過程","變化","關係","情況","敘述","推斷","分析","比較","圖中","直接","點擊","位置","標記","拖拉","配對","假設","已知","時間","單位"]);
const __EN_STOP = new Set(["which","following","shown","correct","statements","statement","temperature","what","when","where","that","this","with","from","into","have","does","will","find","below","above","diagram","graph","click","directly","match","each","true","false","assuming"]);

function preparePracticeQuestion(q) {
  return {
    ...q,
    origId: q.origId || q.id,
    shuffledOptions: Array.isArray(q.options) ? shuffleArray(q.options) : [],
    shuffledDraggables: Array.isArray(q.draggables) ? shuffleArray(q.draggables) : [],
    shuffledUnits: Array.isArray(q.unitOptions) ? shuffleArray(q.unitOptions) : []
  };
}

function extractConceptTokens(q) {
  const tokens = new Set();
  const raw = [q?.stem?.zh, q?.stem?.en, q?.explanation?.zh, q?.explanation?.en].filter(Boolean).join(" ");
  const zhChunks = raw.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  zhChunks.forEach(chunk => {
    for (let i = 0; i <= chunk.length - 2; i++) {
      const bi = chunk.slice(i, i + 2);
      if (!__ZH_STOP.has(bi)) tokens.add(bi);
    }
  });
  const enWords = raw.toLowerCase().match(/[a-z]{4,}/g) || [];
  enWords.forEach(w => { if (!__EN_STOP.has(w)) tokens.add(w); });
  return tokens;
}

function pickTwinFollowupQuestion(missedQ, allBankQs, usedIdsSet) {
  const DIFF_RANK = { EASY: 1, NORMAL: 2, HARD: 3, HELL: 4 };
  const targetRank = DIFF_RANK[normalizeDiff(missedQ?.difficulty)] || 2;
  const targetTokens = extractConceptTokens(missedQ);
  const missedOrigId = String(missedQ?.origId || missedQ?.id || "");
  const pool = (Array.isArray(allBankQs) ? allBankQs : []).filter(c => {
    const cid = String(c?.id || "");
    return cid && cid !== missedOrigId && !(usedIdsSet && usedIdsSet.has(cid));
  });

  if (pool.length > 0) {
    let best = null, bestScore = -1;
    pool.forEach(cand => {
      let score = Math.random() * 0.4;
      if (missedQ?.concept && cand?.concept && missedQ.concept === cand.concept) score += 100;
      const cTokens = extractConceptTokens(cand);
      cTokens.forEach(t => { if (targetTokens.has(t)) score += 3; });
      const cRank = DIFF_RANK[normalizeDiff(cand.difficulty)] || 2;
      if (cRank === targetRank) score += 2.5;
      else if (cRank <= Math.max(2, targetRank)) score += 1.5;
      if (score > bestScore) { bestScore = score; best = cand; }
    });
    if (best) {
      if (usedIdsSet && best.id) usedIdsSet.add(String(best.id));
      return preparePracticeQuestion(best);
    }
  }
  // 保底：若題庫無其他未用題目，將原錯題重新洗牌再考一次
  return preparePracticeQuestion(missedQ);
}

  function SelfStudyStudentPracticeView(props) {
    const { student, refreshTick, initialTopicKey, onPointsUpdated } = props || {};
    const db = props?.db || (window.firebase ? window.firebase.firestore() : null);

    const [lang, setLang] = useState(() => detectDefaultLang(student));
    const [loadingIndex, setLoadingIndex] = useState(true);
    const [indexData, setIndexData] = useState({ topics: {} });
    const [domainFilter, setDomainFilter] = useState("ALL");
    const [quotaInfo, setQuotaInfo] = useState(null);
    const [countdownStr, setCountdownStr] = useState(() => getHkMidnightCountdownText());

    const [selectedTopicKey, setSelectedTopicKey] = useState(initialTopicKey || "");
    const [selectedDiff, setSelectedDiff] = useState("EASY");
    const [bankLoading, setBankLoading] = useState(false);
    const [startingRound, setStartingRound] = useState(false);
    const [bankError, setBankError] = useState("");
    const [loadedBank, setLoadedBank] = useState(null);

    const [stage, setStage] = useState("select");
    const [quizItems, setQuizItems] = useState([]);
    const [currentIdx, setCurrentIdx] = useState(0);
    const [answersMap, setAnswersMap] = useState({});
    const [roundTicket, setRoundTicket] = useState(null);
    const [roundLogMeta, setRoundLogMeta] = useState(null);
    const [rewardState, setRewardState] = useState(null);
const [followupQueue, setFollowupQueue] = useState([]);
const [followupAns, setFollowupAns] = useState(undefined);
const [followupStats, setFollowupStats] = useState({ totalConcepts: 0, cleared: 0, attempts: 0 });
const followupUsedIdsRef = useRef(new Set());

    const settledAttemptRef = useRef("");

    useEffect(() => {
      const timer = setInterval(() => {
        setCountdownStr(getHkMidnightCountdownText());
        setQuotaInfo(prev => {
          if (!prev) return prev;
          const nowDate = getHkDateString();
          if (prev.dailyDate && prev.dailyDate !== nowDate) {
            const reset = { ...prev, dailyDate: nowDate, dailyRewardCount: 0 };
            if (typeof onPointsUpdated === "function") onPointsUpdated({ points: reset.points, dailyRewardCount: 0 });
            return reset;
          }
          return prev;
        });
      }, 1000);
      return () => clearInterval(timer);
    }, [onPointsUpdated]);

    useEffect(() => { setLang(detectDefaultLang(student)); }, [student?.lang]);
    useEffect(() => { if (initialTopicKey) { setSelectedTopicKey(initialTopicKey); setStage("select"); } }, [initialTopicKey]);

    useEffect(() => {
      let cancelled = false;
      (async () => {
        setLoadingIndex(true);
        try {
          const [idxRes, pQuota] = await Promise.all([loadSelfStudyIndex(db, (refreshTick || 0) > 0, CACHE_KEY_INDEX), fetchPlayerQuotaStatus(student, db)]);
          if (cancelled) return;
          setIndexData(idxRes || { topics: {} });
          if (pQuota) {
            setQuotaInfo(pQuota);
            if (typeof onPointsUpdated === "function") onPointsUpdated({ points: pQuota.points, dailyRewardCount: pQuota.dailyRewardCount });
          }
        } catch (_) {}
        finally { if (!cancelled) setLoadingIndex(false); }
      })();
      return () => { cancelled = true; };
    }, [db, student?.id, refreshTick]);

    const practiceTopics = useMemo(() => Object.entries(indexData?.topics || {}).filter(([, t]) => t && t.enabled !== false && String(t.questionBankUrl || "").trim() !== "").map(([key, t]) => ({ key, ...t, domainLabel: t.domain || getDomainLabel(key) })).sort((a, b) => (Number(a.order ?? 999) - Number(b.order ?? 999)) || String(a.key).localeCompare(String(b.key), undefined, { numeric: true })), [indexData]);

    useEffect(() => {
      if (!selectedTopicKey && practiceTopics.length > 0) setSelectedTopicKey(practiceTopics[0].key);
      else if (selectedTopicKey && practiceTopics.length > 0 && !practiceTopics.some(t => t.key === selectedTopicKey)) setSelectedTopicKey(practiceTopics[0].key);
    }, [practiceTopics, selectedTopicKey]);

    const currentTopicMeta = useMemo(() => practiceTopics.find(t => t.key === selectedTopicKey) || null, [practiceTopics, selectedTopicKey]);

    useEffect(() => {
      if (!currentTopicMeta?.questionBankUrl) { setLoadedBank(null); setBankError(""); return; }
      let cancelled = false;
      (async () => {
        setBankLoading(true); setBankError("");
        try {
          const json = await fetchQuestionBankJson(currentTopicMeta.questionBankUrl, false);
          if (cancelled) return;
          setLoadedBank(json);
          const qs = Array.isArray(json?.questions) ? json.questions : [];
          if (!qs.some(q => normalizeDiff(q.difficulty) === selectedDiff)) {
            const firstAvail = DIFFICULTIES.find(d => qs.some(q => normalizeDiff(q.difficulty) === d));
            if (firstAvail) setSelectedDiff(firstAvail);
          }
        } catch (err) { if (!cancelled) { setLoadedBank(null); setBankError(err.message || "題庫讀取失敗"); } }
        finally { if (!cancelled) setBankLoading(false); }
      })();
      return () => { cancelled = true; };
    }, [currentTopicMeta?.questionBankUrl]);

    const liveCounts = useMemo(() => {
      if (loadedBank && Array.isArray(loadedBank.questions)) {
        const c = { EASY: 0, NORMAL: 0, HARD: 0, HELL: 0 };
        loadedBank.questions.forEach(q => { const d = normalizeDiff(q.difficulty); if (d) c[d]++; });
        return c;
      }
      return readNormalizedCounts(currentTopicMeta?.counts);
    }, [loadedBank, currentTopicMeta]);

    const domains = useMemo(() => Array.from(new Set(practiceTopics.map(t => t.domainLabel))), [practiceTopics]);
    const filteredTopics = useMemo(() => domainFilter === "ALL" ? practiceTopics : practiceTopics.filter(t => t.domainLabel === domainFilter), [practiceTopics, domainFilter]);

    const startPracticeRound = async (diffOverride, skipConfirm = false) => {
      const targetDiff = normalizeDiff(diffOverride || selectedDiff) || "EASY";
      const diffMeta = DIFF_CONFIG[targetDiff];
      if (!currentTopicMeta?.questionBankUrl || startingRound) return;

      const usedSoFar = quotaInfo ? (Number(quotaInfo.dailyRewardCount) || 0) : 0;
      const preview = isTeacherPreviewMode();

      if (!preview && !skipConfirm && usedSoFar < 3) {
        const msg = lang === "en"
          ? `Start [${selectedTopicKey} · ${diffMeta.en} (+${diffMeta.points} pts)]?\n\n⚠️ Starting immediately uses 1 of your 3 daily reward chances. Proceed?`
          : `確定開始【${selectedTopicKey} · ${diffMeta.zh}（完成可獲 +${diffMeta.points} 積分）】？\n\n⚠️ 注意：按下確定即會扣除 1 次「今日獎勵」機會！中途跳出或重整網頁將視作放棄該次機會，不獲退還。`;
        if (!confirm(msg)) return;
      }

      try {
        setStartingRound(true);
        const bank = loadedBank || await fetchQuestionBankJson(currentTopicMeta.questionBankUrl, false);
        const pool = (Array.isArray(bank?.questions) ? bank.questions : []).filter(q => normalizeDiff(q.difficulty) === targetDiff);
        if (!pool.length) { alert(lang === "en" ? "No questions in this difficulty yet." : "此難度暫未有題目。"); return; }

        const picked = shuffleArray(pool).slice(0, 5).map(q => ({
          ...q,
          shuffledOptions: Array.isArray(q.options) ? shuffleArray(q.options) : [],
          shuffledDraggables: Array.isArray(q.draggables) ? shuffleArray(q.draggables) : [],
          shuffledUnits: Array.isArray(q.unitOptions) ? shuffleArray(q.unitOptions) : []
        }));

        let ticketRes = { reason: "PREVIEW", hasTicket: false, ticketId: null };
        const logDate = getHkDateString(), startedAt = new Date().toISOString();
        const attemptId = `att_${Date.now()}_${String(student?.id || "stu").replace(/[^a-zA-Z0-9]/g, "")}_${Math.random().toString(36).slice(2, 6)}`;

        if (!preview) {
          ticketRes = await startRoundAndLockQuota(student, db, { topicId: selectedTopicKey, difficulty: targetDiff, potentialPoints: diffMeta.points });
          if (ticketRes && typeof ticketRes.dailyRewardCount === "number") {
            const nextQ = { points: ticketRes.points ?? quotaInfo?.points ?? 0, dailyRewardCount: ticketRes.dailyRewardCount, dailyDate: logDate };
            setQuotaInfo(nextQ);
            if (typeof onPointsUpdated === "function") onPointsUpdated({ points: nextQ.points, dailyRewardCount: nextQ.dailyRewardCount });
          }
          logPracticeAttemptStart(db, student, { attemptId, logDate, topicKey: selectedTopicKey, topicZh: currentTopicMeta?.titleZh || "", difficulty: targetDiff, hasTicket: !!ticketRes?.hasTicket, quizItems: picked });
        }

        settledAttemptRef.current = "";
             if (!loadedBank && bank) setLoadedBank(bank);
      followupUsedIdsRef.current = new Set(picked.map((x, idx) => String(x.id || idx)));
      setFollowupQueue([]); setFollowupAns(undefined); setFollowupStats({ totalConcepts: 0, cleared: 0, attempts: 0 });
      setSelectedDiff(targetDiff); setRoundTicket(ticketRes); setRoundLogMeta({ attemptId, logDate, startedAt });
      setQuizItems(picked); setCurrentIdx(0); setAnswersMap({}); setRewardState(null); setStage("quiz");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) { alert((lang === "en" ? "Failed to start: " : "啟動練習失敗：") + err.message); }
    finally { setStartingRound(false); }
  };

  const submitQuestionAnswer = (ansPayload) => {
    if (stage === "followup") {
      if (followupAns !== undefined) return;
      setFollowupAns(ansPayload);
      return;
    }
    if (answersMap[currentIdx] !== undefined) return;
    setAnswersMap(prev => ({ ...prev, [currentIdx]: ansPayload }));
  };

  const getAllLoadedQuestions = () => {
    const cacheUrl = String(currentTopicMeta?.questionBankUrl || "").trim();
    const bankObj = loadedBank || __questionBankMemCache[cacheUrl];
    return Array.isArray(bankObj?.questions) ? bankObj.questions : quizItems;
  };

  const startFollowupOrFinish = () => {
    const missed = quizItems
      .map((item, idx) => ({ item, idx, ok: evaluateQuestion(item, answersMap[idx], lang).ok }))
      .filter(x => !x.ok);
    if (missed.length === 0) {
      finishAndSettlePoints();
      return;
    }
    const allQs = getAllLoadedQuestions();
    const queue = missed.map((m, i) => ({
      fuKey: `fu_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      origIdx: m.idx,
      missedQ: m.item,
      question: pickTwinFollowupQuestion(m.item, allQs, followupUsedIdsRef.current),
      failCount: 0
    }));
    setFollowupQueue(queue);
    setFollowupAns(undefined);
    setFollowupStats({ totalConcepts: queue.length, cleared: 0, attempts: 0 });
    setStage("followup");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const advanceFollowupAfterAnswer = (isCorrect) => {
    if (!followupQueue.length) { finishAndSettlePoints(); return; }
    if (isCorrect) {
      const nextCleared = followupStats.cleared + 1;
      const nextAttempts = followupStats.attempts + 1;
      setFollowupStats(prev => ({ ...prev, cleared: nextCleared, attempts: nextAttempts }));
      if (followupQueue.length <= 1) {
        setFollowupQueue([]);
        setFollowupAns(undefined);
        finishAndSettlePoints();
        return;
      }
      setFollowupQueue(prev => prev.slice(1));
      setFollowupAns(undefined);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      const cur = followupQueue[0];
      const allQs = getAllLoadedQuestions();
      const nextTwin = pickTwinFollowupQuestion(cur.missedQ, allQs, followupUsedIdsRef.current);
      const retryItem = {
        ...cur,
        fuKey: `fu_${Date.now()}_r_${Math.random().toString(36).slice(2, 6)}`,
        question: nextTwin,
        failCount: (cur.failCount || 0) + 1
      };
      setFollowupStats(prev => ({ ...prev, attempts: prev.attempts + 1 }));
      setFollowupQueue(prev => [...prev.slice(1), retryItem]);
      setFollowupAns(undefined);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

    const finishAndSettlePoints = async () => {
      setStage("result");
      window.scrollTo({ top: 0, behavior: "smooth" });
      const attemptId = roundLogMeta?.attemptId || `att_fallback_${Date.now()}`;
      if (settledAttemptRef.current === attemptId) return;
      settledAttemptRef.current = attemptId;

      const correctCount = quizItems.reduce((acc, q, idx) => acc + (evaluateQuestion(q, answersMap[idx], lang).ok ? 1 : 0), 0);
      if (isTeacherPreviewMode()) { setRewardState({ status: "preview", data: null }); return; }

      let awardedPts = 0;
      if (!roundTicket?.hasTicket || !roundTicket?.ticketId) {
        setRewardState(roundTicket?.reason === "NO_GAME_HUB" ? { status: "error", msg: "NO_GAME_HUB" } : { status: "no_quota", data: { points: quotaInfo?.points ?? 0, dailyRewardCount: quotaInfo?.dailyRewardCount ?? 3 } });
      } else {
        setRewardState({ status: "loading", data: null });
        try {
          const res = await claimTicketRewardOnFinish(student, db, roundTicket.ticketId, { correct: correctCount, total: quizItems.length });
          awardedPts = Number(res?.awarded) || 0;
          setRewardState({ status: "done", data: res });
          if (res && typeof res.points === "number") {
            setQuotaInfo({ points: res.points, dailyRewardCount: res.dailyRewardCount, dailyDate: getHkDateString() });
            if (typeof onPointsUpdated === "function") onPointsUpdated({ points: res.points, dailyRewardCount: res.dailyRewardCount });
          }
        } catch (err) { setRewardState({ status: "error", msg: err?.message || "積分連線異常" }); }
      }

      logPracticeAttemptFinish(db, student, {
        attemptId, logDate: roundLogMeta?.logDate || getHkDateString(), startedAt: roundLogMeta?.startedAt,
        topicKey: selectedTopicKey, topicZh: currentTopicMeta?.titleZh || "", difficulty: selectedDiff,
        hasTicket: !!roundTicket?.hasTicket, awardedPoints: awardedPts, quizItems, answersMap
      });
    };

    const usedCount = Math.min(3, Number(quotaInfo?.dailyRewardCount) || 0);
    const remainCount = Math.max(0, 3 - usedCount);

    const renderTopHeaderAndQuotaBar = () =>
      h("div", { className: "space-y-4" },
        h("div", { className: "flex flex-wrap items-start justify-between gap-3" },
          h("div", null,
            h("h2", { className: "text-2xl font-black text-slate-800" }, lang === "en" ? "🎯 Bilingual Interactive Practice" : "🎯 雙語多元課題操練"),
            h("p", { className: "text-sm text-slate-500 mt-1" }, lang === "en" ? "EASY +3 · NORMAL +5 · HARD +8 · HELL +10 (1 daily chance locked upon starting)." : "獎勵積分：EASY +3 · NORMAL +5 · HARD +8 · HELL +10（按下開始即扣除 1 次今日獎勵機會）。")
          ),
          h("div", { className: "flex items-center gap-1 bg-white border rounded-2xl p-1 shadow-sm" },
            h("button", { type: "button", onClick: () => setLang("zh"), className: "px-3.5 py-1.5 rounded-xl text-xs font-black transition " + (lang === "zh" ? "bg-indigo-600 text-white" : "text-slate-600") }, "繁體中文"),
            h("button", { type: "button", onClick: () => setLang("en"), className: "px-3.5 py-1.5 rounded-xl text-xs font-black transition " + (lang === "en" ? "bg-indigo-600 text-white" : "text-slate-600") }, "English")
          )
        ),
        h("div", { className: "rounded-3xl border p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs " + (remainCount > 0 ? "bg-amber-50/80 border-amber-200" : "bg-slate-100 border-slate-200") },
          h("div", { className: "flex flex-wrap items-center gap-2.5" },
            h("span", { className: "px-3 py-1 rounded-xl text-xs font-black " + (remainCount > 0 ? "bg-amber-500 text-white" : "bg-slate-500 text-white") }, lang === "en" ? `🎟️ Today's Quota: ${usedCount} / 3 used` : `🎟️ 今日獎勵已用：${usedCount} / 3 次（尚餘 ${remainCount} 次）`),
            h("span", { className: "text-xs font-bold text-slate-600" }, remainCount > 0 ? (lang === "en" ? "Physics & Chemistry share 3 daily reward chances." : "物理＋化學跨科共用每日 3 次有獎額度") : (lang === "en" ? "Daily limit reached — free unlimited practice!" : "今日有獎額度已滿，現可無限次自由刷題溫習！"))
          ),
          h("div", { className: "text-xs font-black text-indigo-700 bg-white/90 border border-indigo-100 px-3 py-1.5 rounded-xl mono" }, lang === "en" ? `🕛 Resets 00:00 HKT (${countdownStr})` : `🕛 每日 00:00 重置（倒數 ${countdownStr}）`)
        )
      );

    if (loadingIndex) return h("div", { className: "bg-white rounded-3xl border p-12 text-center text-slate-400 font-bold" }, lang === "en" ? "Loading practice topics..." : "正在載入課題操練題庫目錄…");

    if (practiceTopics.length === 0) {
      return h("div", { className: "space-y-5" }, renderTopHeaderAndQuotaBar(), h("div", { className: "bg-white rounded-3xl border p-12 text-center text-slate-400" }, lang === "en" ? "No published practice topics yet." : "目前尚未有開放操練的課題題庫。"));
    }

    if ((stage === "quiz" && quizItems.length > 0) || (stage === "followup" && followupQueue.length > 0)) {
  const isFollowup = stage === "followup";
  const curFu = isFollowup ? followupQueue[0] : null;
  const q = isFollowup ? { ...curFu.question, id: curFu.fuKey } : quizItems[currentIdx];
  const qType = normalizeQuestionType(q), qTypeMeta = QUESTION_TYPES[qType] || QUESTION_TYPES.mc;
  const submittedAns = isFollowup ? followupAns : answersMap[currentIdx], hasAnswered = submittedAns !== undefined;
  const ev = hasAnswered ? evaluateQuestion(q, submittedAns, lang) : null;
  const isLast = !isFollowup && (currentIdx === quizItems.length - 1);
  const missedCountNow = (!isFollowup && isLast && hasAnswered)
    ? quizItems.reduce((acc, item, idx) => acc + (evaluateQuestion(item, answersMap[idx], lang).ok ? 0 : 1), 0)
    : 0;
  const diffMeta = DIFF_CONFIG[selectedDiff] || DIFF_CONFIG.EASY;
  const topicTitle = pickBilingual(currentTopicMeta?.titleZh, currentTopicMeta?.titleEn, lang) || selectedTopicKey;
  const stemText = pickBilingual(q.stem?.zh, q.stem?.en, lang);
  const expText = pickBilingual(q.explanation?.zh, q.explanation?.en, lang);
  const missedHintText = (isFollowup && curFu?.failCount >= 1)
    ? pickBilingual(curFu.missedQ?.explanation?.zh, curFu.missedQ?.explanation?.en, lang)
    : "";
  const LETTERS = ["A", "B", "C", "D", "E", "F"];
  const correctSlotIdx = qType === "mc" ? (q.shuffledOptions || []).findIndex(o => String(o.id) === String(q.answer)) : -1;
  const correctSlotLetter = correctSlotIdx >= 0 ? LETTERS[correctSlotIdx] : "";

  return h("div", { className: "space-y-5" },
    renderTopHeaderAndQuotaBar(),
    h("div", { className: "bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5" },
      h("div", { className: "flex flex-wrap items-center justify-between gap-2 pb-3 border-b" },
        h("div", { className: "flex flex-wrap items-center gap-2" },
          h("span", { className: "px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-black mono" }, selectedTopicKey),
          h("span", { className: "font-bold text-sm text-slate-700" }, topicTitle),
          h("span", { className: `px-2.5 py-0.5 rounded-full text-xs font-black border ${diffMeta.cls}` }, `${lang === "en" ? diffMeta.en : diffMeta.zh} (+${diffMeta.points}💎)`)
        ),
        h("button", {
          type: "button",
          onClick: () => {
            const msg = roundTicket?.hasTicket
              ? (lang === "en" ? `⚠️ 1 daily reward chance was ALREADY used! Quitting forfeits +${diffMeta.points} pts. Quit anyway?` : `⚠️ 本局已扣除 1 次「今日獎勵」機會！中途離開將無法領取 +${diffMeta.points} 積分且不獲退還。確定離開？`)
              : (lang === "en" ? "Quit practice?" : "確定離開本次練習？");
            if (confirm(msg)) setStage("select");
          },
          className: "text-xs font-bold text-slate-400 hover:text-rose-600 px-2 py-1"
        }, lang === "en" ? "✕ Quit" : "✕ 離開練習")
      ),
      isFollowup && h("div", { className: "rounded-2xl bg-amber-50 border-2 border-amber-300 px-4 py-3 flex flex-wrap items-center justify-between gap-2" },
        h("div", { className: "text-xs sm:text-sm font-black text-amber-950" },
          lang === "en"
            ? `🩺 Concept Mastery Follow-up (From missed Q${curFu.origIdx + 1}) — Answer correctly to confirm understanding!`
            : `🩺 錯題概念追問確認（源自第 ${curFu.origIdx + 1} 題錯題）—— 答對同類題即可確認掌握！`
        ),
        h("span", { className: "px-2.5 py-1 rounded-xl bg-white border border-amber-300 text-xs font-black text-amber-900" },
          lang === "en"
            ? `Cleared ${followupStats.cleared}/${followupStats.totalConcepts} · ${followupQueue.length} left`
            : `已掌握 ${followupStats.cleared}/${followupStats.totalConcepts} · 剩餘 ${followupQueue.length} 題待清零`
        )
      ),
      missedHintText && h("div", { className: "rounded-2xl bg-indigo-50 border border-indigo-200 p-3.5 text-xs text-indigo-950 space-y-1" },
        h("div", { className: "font-black text-indigo-700" }, lang === "en" ? "💡 Concept Hint (Review before answering):" : "💡 概念錦囊提示（請先溫習以下重點再作答）："),
        h("div", { className: "leading-relaxed font-medium" }, missedHintText)
      ),
      h("div", { className: "space-y-1.5" },
        h("div", { className: "flex justify-between text-xs font-black text-slate-500" },
          h("span", null, isFollowup
            ? (lang === "en" ? `Follow-up Queue: ${followupStats.cleared + 1} / ${followupStats.totalConcepts}` : `概念清零進度：${followupStats.cleared + 1} / ${followupStats.totalConcepts}`)
            : (lang === "en" ? `Question ${currentIdx + 1} / ${quizItems.length}` : `第 ${currentIdx + 1} / ${quizItems.length} 題`)),
          h("span", { className: `px-2 py-0.5 rounded-md border text-[11px] ${qTypeMeta.badge}` }, lang === "en" ? qTypeMeta.en : qTypeMeta.zh)
        ),
        h("div", { className: "h-2 rounded-full bg-slate-100 overflow-hidden" },
          h("div", {
            className: "h-full transition-all duration-300 " + (isFollowup ? "bg-emerald-500" : "bg-indigo-600"),
            style: { width: `${isFollowup ? ((followupStats.cleared + (hasAnswered && ev?.ok ? 1 : 0)) / Math.max(1, followupStats.totalConcepts)) * 100 : ((currentIdx + 1) / quizItems.length) * 100}%` }
          })
        )
      ),


          h("div", { className: "text-base sm:text-lg font-bold text-slate-800 leading-relaxed whitespace-pre-line bg-slate-50/80 rounded-2xl p-4 border border-slate-100" }, stemText),

          qType === "mc" && h(React.Fragment, null,
            q.media && h(MediaBlock, { media: q.media, lang }),
            h("div", { className: "space-y-2.5" },
              (q.shuffledOptions || []).map((opt, idx) => {
                const letter = LETTERS[idx] || String(idx + 1);
                const isCorrectOpt = String(opt.id) === String(q.answer);
                const isChosen = String(submittedAns) === String(opt.id);
                let btnStyle = "bg-white hover:bg-indigo-50/60 border-slate-200 text-slate-800", badgeStyle = "bg-slate-100 text-slate-700";
                if (hasAnswered) {
                  if (isCorrectOpt) { btnStyle = "bg-emerald-50 border-emerald-400 text-emerald-950 ring-2 ring-emerald-200"; badgeStyle = "bg-emerald-600 text-white"; }
                  else if (isChosen) { btnStyle = "bg-rose-50 border-rose-400 text-rose-950 ring-2 ring-rose-200"; badgeStyle = "bg-rose-600 text-white"; }
                  else { btnStyle = "bg-slate-50 border-slate-200 text-slate-400 opacity-75"; badgeStyle = "bg-slate-200 text-slate-500"; }
                }
                return h("button", { key: opt.id || idx, type: "button", disabled: hasAnswered, onClick: () => submitQuestionAnswer(opt.id), className: `w-full text-left p-4 rounded-2xl border transition flex items-start gap-3 ${btnStyle}` },
                  h("span", { className: `w-7 h-7 rounded-xl font-black text-xs flex items-center justify-center shrink-0 mt-0.5 ${badgeStyle}` }, letter),
                  h("span", { className: "font-semibold text-sm sm:text-base flex-1 leading-snug" }, pickBilingual(opt.zh, opt.en, lang)),
                  hasAnswered && isCorrectOpt && h("span", { className: "text-emerald-600 font-black text-sm shrink-0" }, "✓"),
                  hasAnswered && isChosen && !isCorrectOpt && h("span", { className: "text-rose-600 font-black text-sm shrink-0" }, "✕")
                );
              })
            )
          ),

          qType === "multi" && h(MultiQuestionWidget, { key: q.id || currentIdx, q, lang, submittedAns, onSubmit: submitQuestionAnswer }),
          qType === "short" && h(ShortQuestionWidget, { key: q.id || currentIdx, q, lang, submittedAns, onSubmit: submitQuestionAnswer }),
          qType === "hotspot" && h(HotspotQuestionWidget, { key: q.id || currentIdx, q, lang, submittedAns, onSubmit: submitQuestionAnswer }),
          qType === "drag" && h(DragQuestionWidget, { key: q.id || currentIdx, q, lang, submittedAns, onSubmit: submitQuestionAnswer }),

          hasAnswered && h("div", { className: "space-y-4 pt-2" },
            h("div", { className: "rounded-2xl border p-4 space-y-1.5 " + (ev?.ok ? "bg-emerald-50/90 border-emerald-200 text-emerald-950" : "bg-amber-50/90 border-amber-200 text-slate-900") },
              h("div", { className: "font-black text-sm" },
                ev?.ok
                  ? (lang === "en" ? "🎉 Correct!" : "🎉 答對了！")
                  : (qType === "mc" && correctSlotLetter ? (lang === "en" ? `💡 Not quite — Correct option is ${correctSlotLetter}` : `💡 答錯了，正確選項為 ${correctSlotLetter}`) : (lang === "en" ? "💡 Not quite — Check the explanation below:" : "💡 答錯了，請參考以下標準答案與解說："))
              ),
              expText && h("div", { className: "text-sm leading-relaxed whitespace-pre-line text-slate-700 pt-1" }, expText)
            ),
                        h("div", { className: "flex justify-end" },
              isFollowup
                ? (ev?.ok
                    ? h("button", {
                        type: "button", onClick: () => advanceFollowupAfterAnswer(true),
                        className: "bg-emerald-600 hover:bg-emerald-700 text-white font-black px-6 py-3 rounded-2xl text-sm shadow-sm transition"
                      }, followupQueue.length <= 1
                        ? (roundTicket?.hasTicket
                            ? (lang === "en" ? `🏆 All Concepts Mastered! Claim +${diffMeta.points} Pts` : `🏆 錯題概念全數清零！領取 +${diffMeta.points} 積分`)
                            : (lang === "en" ? "🏆 All Concepts Mastered! View Results" : "🏆 錯題概念全數清零！檢視成績"))
                        : (lang === "en" ? `✅ Concept Mastered! Next (${followupQueue.length - 1} left) →` : `✅ 概念已確認明白！下一個（剩餘 ${followupQueue.length - 1} 個） →`))
                    : h("button", {
                        type: "button", onClick: () => advanceFollowupAfterAnswer(false),
                        className: "bg-amber-600 hover:bg-amber-700 text-white font-black px-6 py-3 rounded-2xl text-sm shadow-sm transition"
                      }, lang === "en" ? "🔄 Not Yet Mastered — Try Another Question on This Concept →" : "🔄 尚未掌握，換題再確認此概念 →"))
                : !isLast
                  ? h("button", { type: "button", onClick: () => { setCurrentIdx(i => i + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }, className: "bg-indigo-600 hover:bg-indigo-700 text-white font-black px-6 py-2.5 rounded-2xl text-sm shadow-sm" }, lang === "en" ? "Next Question →" : "下一題 →")
                  : missedCountNow > 0
                    ? h("button", { type: "button", onClick: startFollowupOrFinish, className: "bg-amber-600 hover:bg-amber-700 text-white font-black px-6 py-3 rounded-2xl text-sm shadow-sm transition" }, lang === "en" ? `🩺 Clear ${missedCountNow} Missed Concept(s) to Finish →` : `🩺 進入錯題概念鞏固（共 ${missedCountNow} 個概念待確認） →`)
                    : h("button", { type: "button", onClick: finishAndSettlePoints, className: "bg-emerald-600 hover:bg-emerald-700 text-white font-black px-6 py-3 rounded-2xl text-sm shadow-sm transition" }, roundTicket?.hasTicket ? (lang === "en" ? `🏆 Finish & Claim +${diffMeta.points} Pts` : `🏆 完成並領取 +${diffMeta.points} 積分`) : (lang === "en" ? "🏆 Finish Practice" : "🏆 完成練習並檢視成績"))
            )

          )
        )
      );
    }

    if (stage === "result") {
      const evaluations = quizItems.map((q, idx) => evaluateQuestion(q, answersMap[idx], lang));
      const correctCount = evaluations.filter(e => e.ok).length;
      const pct = quizItems.length ? Math.round((correctCount / quizItems.length) * 100) : 0;
      const topicTitle = pickBilingual(currentTopicMeta?.titleZh, currentTopicMeta?.titleEn, lang) || selectedTopicKey;
      const diffMeta = DIFF_CONFIG[selectedDiff] || DIFF_CONFIG.EASY;

      return h("div", { className: "space-y-5" },
        renderTopHeaderAndQuotaBar(),
        h("div", { className: "bg-white rounded-3xl border p-6 sm:p-8 shadow-sm text-center space-y-4" },
          h("div", { className: "inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-black" }, `${selectedTopicKey} · ${topicTitle} · ${lang === "en" ? diffMeta.en : diffMeta.zh} (+${diffMeta.points}💎)`),
          h("div", { className: "text-4xl sm:text-5xl font-black text-slate-800" }, `${correctCount} / ${quizItems.length}`, h("span", { className: "text-xl text-indigo-600 ml-2" }, `(${pct}%)`)),
          followupStats.totalConcepts > 0 && h("div", { className: "inline-block px-4 py-1.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-black" },
  lang === "en"
    ? `🩺 All ${followupStats.totalConcepts} missed concept(s) 100% mastered via ${followupStats.attempts} follow-up Q(s)!`
    : `🩺 初試錯題已透過 ${followupStats.attempts} 題追問 100% 確認掌握！`
),

          rewardState?.status === "loading" && h("div", { className: "max-w-lg mx-auto rounded-2xl bg-slate-50 border p-3.5 text-sm font-bold text-slate-600" }, lang === "en" ? "Claiming reward points..." : "正在憑本局入場券領取跨科自習積分…"),
          rewardState?.status === "preview" && h("div", { className: "max-w-lg mx-auto rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm font-bold text-amber-900" }, lang === "en" ? `👀 Teacher Preview: Would award +${diffMeta.points} pts.` : `👀 老師預覽模式：正式模式下可獲 +${diffMeta.points} 分（預覽不扣次數）。`),
          rewardState?.status === "done" && rewardState.data?.reason === "OK" && h("div", { className: "max-w-lg mx-auto rounded-2xl bg-emerald-50 border border-emerald-300 p-4 space-y-1 text-emerald-950" },
            h("div", { className: "text-base font-black" }, lang === "en" ? `💎 +${rewardState.data.awarded} Points Awarded!` : `💎 恭喜獲得 +${rewardState.data.awarded} 跨科自習積分！`),
            h("div", { className: "text-xs font-bold text-emerald-800" }, lang === "en" ? `Today's Quota: ${rewardState.data.dailyRewardCount}/3 · Total: ${rewardState.data.points}` : `今日進度：${rewardState.data.dailyRewardCount}/3 次 · 目前總積分：${rewardState.data.points} 分`)
          ),
          rewardState?.status === "done" && rewardState.data?.reason === "BELOW_PASS_RATIO" && h("div", { className: "max-w-lg mx-auto rounded-2xl bg-amber-50 border border-amber-300 p-4 text-sm font-black text-amber-950" }, lang === "en" ? "⚠️ Accuracy below threshold — 0 pts awarded." : `⚠️ 答對率未達 ${Math.round(MIN_PASS_RATIO * 100)}% 門檻，未能獲得積分。`),
          rewardState?.status === "no_quota" && h("div", { className: "max-w-lg mx-auto rounded-2xl bg-sky-50 border border-sky-200 p-4 space-y-1 text-sky-950" },
            h("div", { className: "text-sm font-black" }, lang === "en" ? "✅ Free Practice Completed!" : "✅ 自由溫習完成！（今日 3/3 次獎勵機會已用完）"),
            h("div", { className: "text-xs font-semibold text-sky-800" }, lang === "en" ? `Total Points: ${rewardState.data.points} · Resets in ${countdownStr}` : `目前總積分：${rewardState.data.points} 分 · 重置倒數：${countdownStr}`)
          ),
          rewardState?.status === "error" && h("div", { className: "max-w-lg mx-auto rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-bold text-rose-800" }, lang === "en" ? "Could not sync points to Game Hub." : "練習已完成，但暫未能連線至跨科積分庫。"),
          h("div", { className: "flex flex-wrap justify-center gap-3 pt-2" },
            h("button", { type: "button", disabled: startingRound, onClick: () => startPracticeRound(selectedDiff, false), className: "bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-black px-5 py-2.5 rounded-2xl text-sm shadow-sm" }, lang === "en" ? "🔄 Practice Again" : "🔄 同難度再練一次"),
            h("button", { type: "button", onClick: () => setStage("select"), className: "bg-slate-100 hover:bg-slate-200 text-slate-700 font-black px-5 py-2.5 rounded-2xl text-sm" }, lang === "en" ? "🎚️ Change Topic / Difficulty" : "🎚️ 轉換課題或難度")
          )
        ),

        h("div", { className: "bg-white rounded-3xl border p-5 sm:p-6 shadow-sm space-y-4" },
          h("h3", { className: "font-black text-base text-slate-800" }, lang === "en" ? "📝 Round Review & Explanations" : "📝 本次題目與詳解重溫"),
          h("div", { className: "space-y-3" },
            quizItems.map((q, idx) => {
              const ev = evaluations[idx], qType = ev.type, qTypeMeta = QUESTION_TYPES[qType] || QUESTION_TYPES.mc;
              const hotspotUserPts = qType === "hotspot" && Array.isArray(answersMap[idx]?.points)
                ? answersMap[idx].points.map(p => ({ ...p, ok: (q.targetZones || []).some(z => isPointInsideZone(p, z, answersMap[idx]?.aspect || 0.65)) }))
                : null;
              return h("div", { key: q.id || idx, className: "rounded-2xl border p-4 space-y-2 " + (ev.ok ? "border-emerald-200 bg-emerald-50/30" : "border-rose-200 bg-rose-50/30") },
                h("div", { className: "flex items-center justify-between gap-2" },
                  h("div", { className: "flex items-center gap-2" },
                    h("span", { className: "text-xs font-black text-slate-500" }, `#${idx + 1}`),
                    h("span", { className: `text-[11px] font-black px-2 py-0.5 rounded border ${qTypeMeta.badge}` }, lang === "en" ? qTypeMeta.en : qTypeMeta.zh)
                  ),
                  h("span", { className: "text-xs font-black px-2.5 py-0.5 rounded-full " + (ev.ok ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800") }, ev.ok ? (lang === "en" ? "✓ Correct" : "✓ 答對") : (lang === "en" ? "✕ Incorrect" : "✕ 答錯"))
                ),
                h("div", { className: "font-bold text-sm text-slate-800 whitespace-pre-line" }, pickBilingual(q.stem?.zh, q.stem?.en, lang)),
                q.media && h(MediaBlock, { media: q.media, lang, showZones: qType === "hotspot" ? q.targetZones : null, userPoints: hotspotUserPts }),
                !ev.ok && h("div", { className: "text-xs font-bold text-rose-700" }, (lang === "en" ? "Your answer: " : "你的作答：") + ev.userSummary),
                h("div", { className: "text-xs font-bold text-emerald-700" }, (lang === "en" ? "Correct answer: " : "正確答案：") + ev.correctSummary),
                (q.explanation?.zh || q.explanation?.en) && h("div", { className: "text-xs text-slate-600 bg-white/80 rounded-xl p-3 border whitespace-pre-line" }, "💡 " + pickBilingual(q.explanation?.zh, q.explanation?.en, lang))
              );
            })
          )
        )
      );
    }

    const selectedDiffCount = Number(liveCounts[selectedDiff]) || 0;
    const selectedDiffMeta = DIFF_CONFIG[selectedDiff] || DIFF_CONFIG.EASY;

    return h("div", { className: "space-y-5" },
      renderTopHeaderAndQuotaBar(),
      h("div", { className: "bg-white rounded-3xl border p-5 shadow-sm space-y-4" },
        h("div", { className: "text-base font-black text-slate-800" }, lang === "en" ? "① Select a Topic" : "① 選擇操練課題"),
        domains.length > 1 && h("div", { className: "flex flex-wrap gap-2" },
          h("button", { type: "button", onClick: () => setDomainFilter("ALL"), className: "px-3 py-1 rounded-full text-xs font-black border " + (domainFilter === "ALL" ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600 border-slate-200") }, lang === "en" ? "All" : "全部"),
          domains.map(dom => h("button", { key: dom, type: "button", onClick: () => setDomainFilter(dom), className: "px-3 py-1 rounded-full text-xs font-black border " + (domainFilter === dom ? "bg-indigo-600 text-white border-indigo-600" : "bg-slate-50 text-slate-600 border-slate-200") }, dom))
        ),
        h("div", { className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" },
          filteredTopics.map(t => {
            const active = t.key === selectedTopicKey;
            return h("button", {
              key: t.key, type: "button", onClick: () => setSelectedTopicKey(t.key),
              className: "text-left p-4 rounded-2xl border transition " + (active ? "bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200" : "bg-slate-50/60 hover:bg-slate-100 border-slate-200")
            },
              h("div", { className: "flex items-center justify-between gap-2" },
                h("span", { className: "text-xs font-black mono text-indigo-700" }, t.key),
                h("span", { className: "text-[11px] font-bold text-slate-400" }, t.domainLabel)
              ),
              h("div", { className: "font-black text-sm text-slate-800 mt-1 line-clamp-2" }, pickBilingual(t.titleZh, t.titleEn, lang) || t.key)
            );
          })
        )
      ),

      currentTopicMeta && h("div", { className: "bg-white rounded-3xl border p-5 shadow-sm space-y-4" },
        h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
          h("div", { className: "text-base font-black text-slate-800" }, lang === "en" ? "② Select Difficulty & Reward Tier" : "② 選擇挑戰難度與獎勵分數"),
          bankLoading && h("span", { className: "text-xs font-bold text-indigo-600" }, lang === "en" ? "Checking question pool..." : "正在同步題庫題數…")
        ),
        bankError && h("div", { className: "rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-bold text-rose-700" }, (lang === "en" ? "Question bank error: " : "題庫讀取失敗：") + bankError),
        h("div", { className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" },
          DIFFICULTIES.map(d => {
            const meta = DIFF_CONFIG[d], cnt = Number(liveCounts[d]) || 0, active = selectedDiff === d, disabled = cnt === 0;
            return h("button", {
              key: d, type: "button", disabled, onClick: () => setSelectedDiff(d),
              className: "text-left p-4 rounded-2xl border transition " + (disabled ? "bg-slate-50 border-slate-200 text-slate-300 cursor-not-allowed opacity-60" : active ? meta.activeCls : `${meta.cls} hover:opacity-90`)
            },
              h("div", { className: "flex items-center justify-between gap-1" },
                h("span", { className: "font-black text-sm" }, lang === "en" ? meta.en : meta.zh),
                h("span", { className: "px-2 py-0.5 rounded-lg text-xs font-black " + (active && !disabled ? "bg-white/20 text-white" : "bg-white/80 text-slate-800") }, `+${meta.points} 💎`)
              ),
              h("div", { className: "text-xs mt-1.5 opacity-90" }, lang === "en" ? meta.descEn : meta.descZh),
              h("div", { className: "text-xs font-black mt-3 pt-2 border-t border-current/15 flex justify-between" },
                h("span", null, disabled ? (lang === "en" ? "Coming soon" : "準備中") : cnt >= 5 ? (lang === "en" ? "Draws 5 Qs" : "隨機抽 5 題") : (lang === "en" ? `Pool (${cnt} Q)` : `共 ${cnt} 題`)),
                h("span", null, `${cnt} Q`)
              )
            );
          })
        ),
        h("div", { className: "pt-2 flex flex-wrap items-center justify-between gap-3" },
          h("div", { className: "text-xs text-slate-500 font-semibold" },
            remainCount > 0
              ? (lang === "en" ? `⚠️ Clicking Start immediately uses 1 daily reward chance (${remainCount}/3 left).` : `⚠️ 按下開始即會使用 1 次今日獎勵機會（今日尚餘 ${remainCount}/3 次，中途跳出不獲退還）。`)
              : (lang === "en" ? "Today's 3 reward chances are used up. Free unlimited practice active!" : "今日 3 次有獎機會已用完，現在開始屬於自由溫習模式（不加分、無限任做）。")
          ),
          h("button", {
            type: "button",
            disabled: bankLoading || startingRound || selectedDiffCount === 0 || !!bankError,
            onClick: () => startPracticeRound(selectedDiff, false),
            className: "bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-black px-7 py-3.5 rounded-2xl text-base shadow-md transition"
          }, startingRound ? (lang === "en" ? "Locking Quota..." : "正在鎖定機會並抽題…") : remainCount > 0 ? (lang === "en" ? `🚀 Start (${selectedDiff} +${selectedDiffMeta.points}💎)` : `🚀 開始操練（完成獲 +${selectedDiffMeta.points}💎）`) : (lang === "en" ? "🚀 Start Free Practice" : "🚀 開始自由刷題（無獎模式）"))
        )
      )
    );
  }

  window.SelfStudyTeacherView = SelfStudyTeacherView;
  window.SelfStudyStudentNotesView = SelfStudyStudentNotesView;
  window.SelfStudyStudentPracticeView = SelfStudyStudentPracticeView;
})();

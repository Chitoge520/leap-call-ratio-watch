import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ensureResearchSchema,
  getResearchPool,
  getLatestResearchSelection,
  listResearchReports
} from "./research-core.mjs";
import { getSerenityBottleneckPrompt } from "./serenity-skill.mjs";

const root = fileURLToPath(new URL("../", import.meta.url)).replace(/[\\/]$/, "");
const DATA_DIR = path.join(root, "data");
const OUTPUT_DIR = path.join(DATA_DIR, "research-briefs");
const TUSHARE_CACHE_DIR = path.join(DATA_DIR, "tushare-cache");
const STOCK_OVERRIDES = new Map([
  ["300234.SZ", { name: "开尔新材", industry: "陶瓷", theme: "材料" }],
  ["002937.SZ", { name: "兴瑞科技", industry: "元器件", theme: "AI/算力" }],
  ["688432.SH", { name: "有研硅", industry: "半导体", theme: "半导体" }],
  ["300936.SZ", { name: "中英科技", industry: "元器件", theme: "AI/算力" }],
  ["301373.SZ", { name: "凌玮科技", industry: "化工原料", theme: "化工材料" }],
  ["002733.SZ", { name: "雄韬股份", industry: "电气设备", theme: "新能源" }],
  ["601958.SH", { name: "金钼股份", industry: "小金属", theme: "资源周期" }],
  ["603269.SH", { name: "海鸥股份", industry: "机械基件", theme: "液冷" }],
  ["600226.SH", { name: "亨通股份", industry: "通信设备", theme: "光纤光缆" }],
  ["300252.SZ", { name: "金信诺", industry: "通信设备", theme: "AI/算力" }],
  ["002903.SZ", { name: "宇环数控", industry: "机械制造", theme: "机器人/高端制造" }],
  ["003018.SZ", { name: "金富科技", industry: "塑料", theme: "液冷" }],
  ["002838.SZ", { name: "道恩股份", industry: "塑料", theme: "新材料" }],
  ["300852.SZ", { name: "四会富仕", industry: "元器件", theme: "PCB" }],
  ["603608.SH", { name: "天创时尚", industry: "服饰", theme: "消费" }],
  ["001359.SZ", { name: "平安电工", industry: "矿物制品", theme: "新材料" }],
  ["688545.SH", { name: "兴福电子", industry: "元器件", theme: "半导体材料" }],
  ["300508.SZ", { name: "维宏股份", industry: "软件服务", theme: "机器人/高端制造" }],
  ["603458.SH", { name: "勘设股份", industry: "建筑工程", theme: "基建" }],
  ["603124.SH", { name: "江南新材", industry: "铜", theme: "资源周期" }],
  ["688163.SH", { name: "赛伦生物", industry: "生物制药", theme: "医药" }],
  ["600500.SH", { name: "中化国际", industry: "塑料", theme: "化工材料" }],
  ["300005.SZ", { name: "探路者", industry: "服饰", theme: "消费" }],
  ["688766.SH", { name: "普冉股份", industry: "半导体", theme: "半导体" }],
  ["300475.SZ", { name: "香农芯创", industry: "元器件", theme: "AI/算力" }]
]);
let stockBasicMapCache = null;

export async function buildResearchBrief() {
  const [selectionPayload, reportsPayload] = await Promise.all([
    safeLatestSelection(),
    safeListReports()
  ]);
  const selection = selectionPayload?.selection || selectionPayload || {};
  const candidates = Array.isArray(selection.candidates) ? selection.candidates : [];
  const reports = Array.isArray(reportsPayload?.reports) ? reportsPayload.reports : [];
  const themes = buildThemeBlocks(selection, candidates);
  const hotReports = buildHotReports(reports);
  const topCandidates = candidates.slice(0, 16).map(normalizeCandidate);
  const brief = {
    generatedAt: new Date().toISOString(),
    source: "datayes-research-db",
    crawler: {
      mode: "programmatic",
      status: "adapter_ready",
      note: "页面、接口和研报库分析链路已就绪；真实登录态下载器可接入同一入口。"
    },
    metrics: [
      { label: "观察窗口", value: "5天" },
      { label: "候选股票", value: String(candidates.length || 0) },
      { label: "主线数量", value: String(themes.length || 0) },
      { label: "研报入库", value: `${reports.length || 0}+` }
    ],
    alert: buildMarketPulse(themes, topCandidates),
    themes,
    hotReports,
    reportAcquisition: buildReportAcquisition(reports),
    marketStructure: buildMarketStructure(themes, topCandidates),
    chainSections: buildChainSections(topCandidates),
    topCandidates
  };
  persistJson("latest-research-brief.json", brief);
  return brief;
}

export async function generateAiResearchBrief({ triggerType = "manual", windowDays = 7 } = {}) {
  const generatedAt = new Date();
  const fallbackBrief = await buildResearchBrief();
  const model = researchBriefModel();
  try {
    const context = await buildAiBriefContext({ windowDays, fallbackBrief });
    const aiBrief = await callResearchBriefModel(context, { model, windowDays });
    const brief = normalizeAiBrief(aiBrief, { context, fallbackBrief, model, generatedAt, triggerType, windowDays });
    const stored = await saveResearchBriefRecord({
      brief,
      generatedAt,
      triggerType,
      model,
      status: "success",
      errorMessage: ""
    });
    return { brief: { ...brief, historyId: stored.id }, record: stored };
  } catch (error) {
    const failedBrief = normalizeAiBrief(null, {
      context: null,
      fallbackBrief,
      model,
      generatedAt,
      triggerType,
      windowDays,
      errorMessage: error.message
    });
    const stored = await saveResearchBriefRecord({
      brief: failedBrief,
      generatedAt,
      triggerType,
      model,
      status: "failed",
      errorMessage: error.message
    });
    error.record = stored;
    error.brief = failedBrief;
    throw error;
  }
}

export async function getLatestStoredResearchBrief() {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    const [rows] = await pool.query(
      `SELECT * FROM research_briefs
       WHERE status = 'success'
       ORDER BY generated_at DESC, id DESC
       LIMIT 1`
    );
    if (!rows.length) return null;
    return normalizeResearchBriefRecord(rows[0], { includeBrief: true });
  } finally {
    await pool.end();
  }
}

export async function listResearchBriefHistory({ date = todayBriefDate() } = {}) {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    const [rows] = await pool.query(
      `SELECT id, brief_date, generated_at, trigger_type, model, status, title, core_summary,
              report_count, theme_count, stock_count, time_window, error_message, created_at, updated_at
       FROM research_briefs
       WHERE brief_date = ?
       ORDER BY generated_at DESC, id DESC`,
      [date]
    );
    return { date, records: rows.map((row) => normalizeResearchBriefRecord(row)) };
  } finally {
    await pool.end();
  }
}

export async function getResearchBriefHistoryRecord(id) {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    const [rows] = await pool.query("SELECT * FROM research_briefs WHERE id = ? LIMIT 1", [id]);
    if (!rows.length) return null;
    return normalizeResearchBriefRecord(rows[0], { includeBrief: true });
  } finally {
    await pool.end();
  }
}

export async function deleteResearchBriefHistoryRecord(id) {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    const [result] = await pool.execute("DELETE FROM research_briefs WHERE id = ?", [id]);
    return { ok: true, id: Number(id), deleted: result.affectedRows || 0 };
  } finally {
    await pool.end();
  }
}

async function buildAiBriefContext({ windowDays = 7, fallbackBrief = null } = {}) {
  const [selectionPayload, reportsPayload, reportTexts] = await Promise.all([
    safeLatestSelection(),
    safeListReports(),
    listRecentReportTextSnippets()
  ]);
  const selection = selectionPayload?.selection || selectionPayload || {};
  const reports = Array.isArray(reportsPayload?.reports) ? reportsPayload.reports : [];
  const candidates = Array.isArray(selection.candidates) ? selection.candidates.slice(0, 60) : [];
  const themes = Array.isArray(selection?.summary?.topThemes)
    ? selection.summary.topThemes
    : Array.isArray(selection.themes)
      ? selection.themes
      : [];
  return {
    windowDays,
    generatedAt: new Date().toISOString(),
    dataPolicy: {
      localTruth: "股票、题材、板块、候选股排序以本地研报库、Tushare、同花顺题材和行情数据为准。",
      externalSupplement: "允许使用模型已知公开资料补充产业链解释，但必须标注为外部补充，不能覆盖本地数据。"
    },
    selection: {
      generatedAt: selection.generatedAt || "",
      model: selection.model || "",
      aiStatus: selection.aiStatus || {},
      summary: selection.summary || {},
      themes: themes.slice(0, 12),
      candidates: candidates.map((item) => ({
        name: item.name,
        tsCode: item.tsCode,
        theme: item.theme,
        industry: item.industry,
        chainSegment: item.chainSegment,
        priceLogic: item.priceLogic,
        barrierReason: item.barrierReason,
        totalScore: item.totalScore,
        evidenceCount: item.evidenceCount,
        evidence: Array.isArray(item.evidence) ? item.evidence.slice(0, 3) : []
      }))
    },
    reports: reports.slice(0, 80).map((report) => ({
      id: report.id,
      title: report.title || report.fileName,
      broker: report.broker || "",
      reportDate: formatDate(report.reportDate || report.uploadedAt),
      status: report.status,
      textChars: report.textChars
    })),
    snippets: reportTexts,
    fallbackBrief
  };
}

async function listRecentReportTextSnippets({ limit = 60 } = {}) {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    const [rows] = await pool.query(
      `SELECT id, title, file_name AS fileName, broker, report_date AS reportDate,
              uploaded_at AS uploadedAt, text_path AS textPath, text_chars AS textChars
       FROM research_reports
       WHERE status = 'parsed'
       ORDER BY uploaded_at DESC
       LIMIT ?`,
      [limit]
    );
    return rows.map((row) => {
      const text = row.textPath && existsSync(row.textPath) ? readFileSync(row.textPath, "utf8") : "";
      return {
        id: row.id,
        title: row.title || row.fileName,
        broker: row.broker || "",
        reportDate: formatDate(row.reportDate || row.uploadedAt),
        snippets: buildBriefSnippets(text).slice(0, 6)
      };
    }).filter((row) => row.snippets.length);
  } finally {
    await pool.end();
  }
}

function buildBriefSnippets(text) {
  const trigger = /涨价|提价|供需|订单|产能|客户|认证|壁垒|景气|需求|库存|国产替代|AI|算力|服务器|PCB|CCL|CPO|MLCC|半导体|材料|液冷|光模块|机器人|龙头|份额|利润|毛利|扩产|紧缺|缺口/i;
  return String(text || "")
    .replace(/\s+/g, " ")
    .split(/[。！？；\n]/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 24 && item.length <= 420 && trigger.test(item))
    .slice(0, 30);
}

async function callResearchBriefModel(context, { model, windowDays }) {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY 未配置，无法调用 DeepSeek 生成 AI 主线内参。");
  }
  const baseUrl = (process.env.DEEPSEEK_BASE_URL || process.env.OPENAI_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
  const schema = {
    title: "绝参小作文内参",
    timeWindow: `近${windowDays}日`,
    coreSummary: "一句话核心摘要",
    marketPulse: { title: "盘面", body: "盘面和情绪摘要" },
    metrics: [{ label: "研报", value: "0", note: "" }],
    mainThemes: [{
      title: "主线名称",
      summary: "主线逻辑",
      tone: "orange",
      evidenceCards: [{
        title: "证据卡标题",
        body: "证据和推演",
        stars: 3,
        sourceType: "research",
        reportIds: [1],
        stocks: [{ name: "公司", tsCode: "000000.SZ" }],
        tags: ["上游", "涨价"]
      }]
    }],
    trackingDirections: [{ title: "追踪方向", chain: ["上游", "中游", "下游"], body: "后续验证点" }],
    quickScans: [{ title: "更多赛道", body: "简要逻辑", tags: ["外部补充"] }],
    resonance: [{ title: "观点共振", body: "多篇研报共同指向", reportIds: [1] }],
    sources: [{ type: "research", id: 1, title: "研报标题" }],
    externalSupplements: [{ title: "外部补充", body: "模型公开知识补充，不能覆盖本地数据" }]
  };
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.18,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `你是A股研报主线内参编辑。必须返回严格JSON，不要Markdown。股票、题材、板块、候选股只能使用输入中的本地数据；允许把公开行业常识写入externalSupplements，但必须明确标注，不能替代研报证据。\n${getSerenityBottleneckPrompt()}`
        },
        {
          role: "user",
          content: `请按这个JSON形状生成类似“绝参小作文内参”的结构化内容：${JSON.stringify(schema)}\n\n可用数据：${JSON.stringify(context).slice(0, 110000)}`
        }
      ]
    })
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`AI API ${response.status}: ${text.slice(0, 300)}`);
  const json = JSON.parse(text);
  return parseJsonObject(json.choices?.[0]?.message?.content || "{}");
}

function normalizeAiBrief(aiBrief, { context, fallbackBrief, model, generatedAt, triggerType, windowDays, errorMessage = "" }) {
  const fallback = fallbackBrief || {};
  const mainThemes = Array.isArray(aiBrief?.mainThemes) ? aiBrief.mainThemes : [];
  const topCandidates = Array.isArray(context?.selection?.candidates)
    ? context.selection.candidates.slice(0, 16).map(normalizeCandidate)
    : Array.isArray(fallback.topCandidates) ? fallback.topCandidates : [];
  const reportIds = collectBriefSourceReportIds(aiBrief, context);
  return {
    generatedAt: generatedAt.toISOString(),
    source: errorMessage ? "ai-brief-failed-fallback" : "ai-research-brief",
    title: aiBrief?.title || "绝参小作文内参",
    timeWindow: aiBrief?.timeWindow || `近${windowDays}日`,
    triggerType,
    model,
    status: errorMessage ? "failed" : "success",
    errorMessage,
    coreSummary: aiBrief?.coreSummary || fallback.alert || "等待 AI 主线内参生成。",
    marketPulse: aiBrief?.marketPulse || null,
    mainThemes,
    trackingDirections: Array.isArray(aiBrief?.trackingDirections) ? aiBrief.trackingDirections : [],
    quickScans: Array.isArray(aiBrief?.quickScans) ? aiBrief.quickScans : [],
    resonance: Array.isArray(aiBrief?.resonance) ? aiBrief.resonance : [],
    sources: Array.isArray(aiBrief?.sources) ? aiBrief.sources : [],
    externalSupplements: Array.isArray(aiBrief?.externalSupplements) ? aiBrief.externalSupplements : [],
    sourceReportIds: reportIds,
    metrics: Array.isArray(aiBrief?.metrics) && aiBrief.metrics.length ? aiBrief.metrics : [
      { label: "研报", value: String(context?.reports?.length || fallback.hotReports?.length || 0), note: "已入库" },
      { label: "主线", value: String(mainThemes.length || fallback.themes?.length || 0), note: "AI/规则聚合" },
      { label: "个股", value: String(topCandidates.length || 0), note: "候选池" },
      { label: "窗口", value: `近${windowDays}日`, note: model }
    ],
    alert: aiBrief?.coreSummary || fallback.alert || "",
    themes: fallback.themes || [],
    hotReports: fallback.hotReports || [],
    reportAcquisition: fallback.reportAcquisition || {},
    marketStructure: fallback.marketStructure || [],
    chainSections: fallback.chainSections || [],
    topCandidates
  };
}

async function saveResearchBriefRecord({ brief, generatedAt, triggerType, model, status, errorMessage }) {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    const metrics = extractBriefCounts(brief);
    const [result] = await pool.query(
      `INSERT INTO research_briefs
        (brief_date, generated_at, trigger_type, model, status, title, core_summary,
         report_count, theme_count, stock_count, time_window, brief_json,
         source_report_ids, error_message, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        todayBriefDate(generatedAt),
        mysqlDateTime(generatedAt),
        triggerType,
        model,
        status,
        brief.title || "绝参小作文内参",
        brief.coreSummary || brief.alert || "",
        metrics.reportCount,
        metrics.themeCount,
        metrics.stockCount,
        brief.timeWindow || "",
        JSON.stringify(brief),
        JSON.stringify(brief.sourceReportIds || []),
        errorMessage || "",
        mysqlDateTime(generatedAt),
        mysqlDateTime(new Date())
      ]
    );
    return { id: result.insertId, ...normalizeResearchBriefRecord({ id: result.insertId, ...briefRecordFromBrief(brief, generatedAt, triggerType, model, status, errorMessage, metrics) }) };
  } finally {
    await pool.end();
  }
}

function briefRecordFromBrief(brief, generatedAt, triggerType, model, status, errorMessage, metrics) {
  return {
    brief_date: todayBriefDate(generatedAt),
    generated_at: mysqlDateTime(generatedAt),
    trigger_type: triggerType,
    model,
    status,
    title: brief.title || "绝参小作文内参",
    core_summary: brief.coreSummary || brief.alert || "",
    report_count: metrics.reportCount,
    theme_count: metrics.themeCount,
    stock_count: metrics.stockCount,
    time_window: brief.timeWindow || "",
    error_message: errorMessage || "",
    created_at: mysqlDateTime(generatedAt),
    updated_at: mysqlDateTime(new Date())
  };
}

function normalizeResearchBriefRecord(row, { includeBrief = false } = {}) {
  const record = {
    id: Number(row.id),
    briefDate: formatDate(row.brief_date),
    generatedAt: normalizeDateTime(row.generated_at),
    triggerType: row.trigger_type || "",
    model: row.model || "",
    status: row.status || "",
    title: row.title || "",
    coreSummary: row.core_summary || "",
    reportCount: Number(row.report_count || 0),
    themeCount: Number(row.theme_count || 0),
    stockCount: Number(row.stock_count || 0),
    timeWindow: row.time_window || "",
    errorMessage: row.error_message || "",
    createdAt: normalizeDateTime(row.created_at),
    updatedAt: normalizeDateTime(row.updated_at)
  };
  if (includeBrief) {
    record.brief = parseJsonObject(row.brief_json || "{}");
    if (record.brief && typeof record.brief === "object") record.brief.historyId = record.id;
    record.sourceReportIds = parseJsonObject(row.source_report_ids || "[]");
  }
  return record;
}

function extractBriefCounts(brief = {}) {
  return {
    reportCount: Array.isArray(brief.sourceReportIds) ? brief.sourceReportIds.length : Array.isArray(brief.hotReports) ? brief.hotReports.length : 0,
    themeCount: Array.isArray(brief.mainThemes) && brief.mainThemes.length ? brief.mainThemes.length : Array.isArray(brief.themes) ? brief.themes.length : 0,
    stockCount: Array.isArray(brief.topCandidates) ? brief.topCandidates.length : 0
  };
}

function collectBriefSourceReportIds(aiBrief, context) {
  const ids = new Set();
  const scan = (value) => {
    if (!value) return;
    if (Array.isArray(value)) {
      value.forEach(scan);
      return;
    }
    if (typeof value !== "object") return;
    if (value.id && (value.type === "research" || value.title)) ids.add(Number(value.id));
    if (Array.isArray(value.reportIds)) value.reportIds.forEach((id) => ids.add(Number(id)));
    Object.values(value).forEach(scan);
  };
  scan(aiBrief);
  if (!ids.size && Array.isArray(context?.reports)) {
    context.reports.slice(0, 20).forEach((report) => ids.add(Number(report.id)));
  }
  return Array.from(ids).filter((id) => Number.isFinite(id));
}

function parseJsonObject(text) {
  if (typeof text === "object" && text) return text;
  try {
    return JSON.parse(String(text || "{}"));
  } catch {
    const match = String(text || "").match(/\{[\s\S]*\}/);
    return match ? JSON.parse(match[0]) : {};
  }
}

function researchBriefModel() {
  return process.env.RESEARCH_BRIEF_MODEL
    || process.env.DEEPSEEK_V4_PRO_MODEL
    || process.env.DEEPSEEK_PRO_MODEL
    || process.env.RESEARCH_ANALYSIS_MODEL
    || process.env.OPENAI_MODEL
    || "deepseek-chat";
}

function mysqlDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 19).replace("T", " ");
}

function todayBriefDate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return new Date().toISOString().slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.RESEARCH_BRIEF_TIMEZONE || "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function normalizeDateTime(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

export async function buildStockReview(codes = []) {
  const [selectionPayload, cnReview] = await Promise.all([
    safeLatestSelection(),
    safeCnReview()
  ]);
  const selection = selectionPayload?.selection || selectionPayload || {};
  const candidates = Array.isArray(selection.candidates) ? selection.candidates.map(normalizeCandidate) : [];
  const marketRows = collectMarketRows(cnReview);
  const requested = normalizeCodes(codes);
  const stockBasicMap = loadStockBasicMap();
  const pool = requested.length
    ? requested.map((code) => findStock(code, candidates, marketRows, stockBasicMap)).filter(Boolean)
    : [...candidates.slice(0, 3), ...marketRows.slice(0, 3)].slice(0, 3);
  const unique = dedupeByCode(pool).slice(0, 5);
  const cards = unique.map((stock, index) => buildStockCard(stock, index));
  const review = {
    generatedAt: new Date().toISOString(),
    title: `${cards.map((card) => card.name).join("、") || "研报候选"} · 联合投研复盘`,
    codes: cards.map((card) => card.code).filter(Boolean),
    summary: buildStockReviewSummary(cards),
    cards,
    chain: buildStockChain(cards),
    comparison: buildComparison(cards),
    focus: buildFocus(cards[0]),
    qna: buildFiveQuestions(cards),
    priority: cards.map((card, index) => ({
      rank: index + 1,
      stock: card.name,
      action: index === 0 ? "回调低吸" : index === 1 ? "等待确认" : "中线跟踪",
      logic: card.coreLogic,
      evidence: card.evidenceState
    })),
    risks: [
      "研报直接证据不足的股票必须降权，不能只按同产业链映射处理。",
      "若成交额放大但次日无法维持强度，说明资金可能只是短线博弈。",
      "上游涨价若无法向公司利润传导，主题强度会高于公司兑现度。",
      "DeepSeek 输出需要以 ts_code 精确匹配和研报证据摘录复核。"
    ]
  };
  persistJson("latest-stock-review.json", review);
  return review;
}

export async function runDatayesHotReportJob(options = {}) {
  const keywords = normalizeKeywords(options.keywords);
  const windowDays = Number(options.windowDays || 7);
  const brief = await buildResearchBrief();
  return {
    jobId: `datayes-${Date.now()}`,
    status: "ready_for_crawler",
    mode: keywords.length ? "keyword-hot" : "market-hot",
    keywords,
    windowDays,
    message: "程序化任务入口已就绪。当前版本使用已入库萝卜投研 PDF 生成报告；真实登录态抓取器可接入 datayes crawler adapter。",
    nextAdapter: {
      name: "DatayesHotReportCrawler",
      inputs: ["Chrome登录态或Cookie", "报告类型=行业研究", "热度排序", "时间窗口"],
      outputs: ["reportId", "title", "broker", "date", "heat", "pdfPath"]
    },
    brief
  };
}

async function safeLatestSelection() {
  try {
    return await getLatestResearchSelection();
  } catch {
    return null;
  }
}

async function safeListReports() {
  try {
    return await listResearchReports();
  } catch {
    return { reports: [] };
  }
}

async function safeCnReview() {
  const file = path.join(DATA_DIR, "latest-cn-review.json");
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

function buildThemeBlocks(selection, candidates) {
  const rawThemes = Array.isArray(selection?.themes) && selection.themes.length
    ? selection.themes
    : Array.isArray(selection?.summary?.topThemes)
      ? selection.summary.topThemes
      : [];
  const themes = rawThemes.slice(0, 8).map((theme, index) => {
    const name = theme.theme || theme.name || "未分类主线";
    const related = candidates.filter((item) => item.theme === name).slice(0, 6).map(normalizeCandidate);
    return {
      title: name,
      subtitle: index === 0 ? "今日最强研报共识" : "五日新增研报共识",
      count: Number(theme.count || related.length || 0),
      tone: ["orange", "blue", "red", "cyan", "purple"][index % 5],
      reports: related.slice(0, 3).map((item) => item.evidence?.[0]?.reportTitle || item.name).filter(Boolean),
      bullets: buildThemeBullets(name, related)
    };
  });
  return themes.length ? themes : [{
    title: "等待研报入库",
    subtitle: "暂无可展示主线",
    count: 0,
    tone: "blue",
    reports: [],
    bullets: ["导入研报并运行 AI 分析后，将自动生成主线、涨价逻辑和高壁垒环节。"]
  }];
}

function buildThemeBullets(theme, related) {
  const first = related[0];
  return [
    `${theme} 相关候选 ${related.length} 个，优先检查是否有直接研报点名。`,
    first?.priceLogic || "关注价格、订单、供需缺口和产能变化。",
    first?.barrierReason || "优先选择技术壁垒、客户认证和产能稀缺更强的环节。"
  ];
}

function buildHotReports(reports) {
  return reports
    .filter((report) => report.status === "parsed" || report.status === "duplicate")
    .sort((a, b) => String(b.reportDate || b.uploadedAt || "").localeCompare(String(a.reportDate || a.uploadedAt || "")))
    .slice(0, 12)
    .map((report, index) => ({
      rank: index + 1,
      title: report.title || report.fileName || "未命名研报",
      broker: report.broker || inferBroker(report.fileName),
      date: formatDate(report.reportDate || report.uploadedAt),
      pages: report.metadata?.pages || "",
      heat: Math.max(35, 92 - index * 4),
      status: report.status,
      fileName: report.fileName
    }));
}

function buildReportAcquisition(reports) {
  const parsed = reports.filter((report) => report.status === "parsed" || report.status === "duplicate").length;
  const failed = reports.filter((report) => String(report.status || "").includes("failed")).length;
  return {
    title: "研报获取中枢",
    summary: "主线内参的核心不是让 AI 猜，而是稳定拿到行业研报 PDF，抽文本入库，再做主题、产业链、公司证据聚合。",
    statusCards: [
      { label: "已入库研报", value: String(reports.length || 0), note: "本地 research_reports 表" },
      { label: "可解析", value: String(parsed), note: "PDF 文本可抽取" },
      { label: "解析异常", value: String(failed), note: "扫描版/加密/空文本" },
      { label: "采集方式", value: "Python HTTP", note: "搜索、下载、入库自动执行" }
    ],
    channels: [
      {
        name: "萝卜投研 / Datayes",
        mode: "推荐主通道",
        capability: "行业研报搜索、热度排序、PDF下载",
        crawler: "Python requests 直接调用研报搜索和下载接口，按时间窗口与热度筛选，保存 PDF 后写入 MySQL。",
        limitation: "需要在服务器环境变量中配置获授权的 DATAYES_COOKIE；接口变更时更新 DATAYES_SEARCH_URL。"
      },
      {
        name: "本地上传 / 目录导入",
        mode: "稳定兜底",
        capability: "手工上传 PDF，或把文件放入 data/research-inbox 后批量导入",
        crawler: "无需爬虫，适合券商公众号、微信群、网页手动下载后的统一入库。",
        limitation: "效率取决于人工收集。"
      },
      {
        name: "公开网页/券商公开库",
        mode: "可扩展",
        capability: "抓取公开 PDF 链接、标题、日期、券商名",
        crawler: "可以写站点适配器，但要按站点 robots、登录限制和下载权限逐个处理。",
        limitation: "不同站点 DOM/API 差异大，不能保证一个爬虫通吃。"
      }
    ],
    pipeline: [
      "搜索关键词/行业：PCB、MLCC、CPO、液冷、半导体材料等",
      "按热度、日期、行业研报类型筛选",
      "爬虫拿 reportId、标题、日期、券商、PDF 下载地址",
      "PDF 保存到 data/research-inbox/datayes-YYYYMMDD",
      "research-import 抽文本并入库",
      "research-selection 用规则 + DeepSeek 生成主线、涨价逻辑、壁垒和候选股",
      "主线内参聚合成摘要、时间线、重点方向和个股证据"
    ],
    crawlerAnswer: "已切换为 Python HTTP 爬虫，不启动浏览器、不注入页面脚本；抓取完成后自动抽取 PDF 正文并写入 MySQL。"
  };
}

function buildMarketPulse(themes, candidates) {
  const main = themes[0]?.title || "AI算力";
  const names = candidates.slice(0, 5).map((item) => item.name).filter(Boolean).join("、");
  return `${main} 仍是研报共识最密集方向，候选集中在 ${names || "高壁垒材料、核心部件和资源涨价"}。后续必须用直接研报证据、成交放量和财报兑现三重确认。`;
}

function buildMarketStructure(themes, candidates) {
  return [
    {
      title: "主线共振",
      body: `${themes.slice(0, 3).map((item) => item.title).join(" / ")} 构成当前研报主线池，优先看多篇研报交叉验证。`
    },
    {
      title: "涨价弹性",
      body: "涨价逻辑优先级：供需缺口 > 明确提价 > 库存周期 > 政策或订单催化。"
    },
    {
      title: "公司落点",
      body: `${candidates.slice(0, 4).map((item) => item.name).join("、")} 等需要结合 ts_code、成交额、K线与财报期逐一复核。`
    },
    {
      title: "风险过滤",
      body: "仅出现在免责声明、券商名称、作者介绍中的公司必须剔除；同产业链映射不能等同于研报推荐。"
    }
  ];
}

function buildChainSections(candidates) {
  const groups = new Map();
  for (const item of candidates) {
    const key = item.chainSegment || item.industry || "产业链核心环节";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return Array.from(groups.entries()).slice(0, 7).map(([title, items], index) => ({
    title,
    tone: ["green", "orange", "pink", "blue", "cyan"][index % 5],
    cards: items.slice(0, 2).map((item) => ({
      name: item.name,
      code: item.tsCode,
      title: item.priceLogic || item.theme,
      body: item.barrierReason || item.explanation || "等待更多研报证据。",
      tags: [item.theme, item.industry, `${formatNumber(item.totalScore)}分`].filter(Boolean)
    }))
  }));
}

function normalizeCandidate(item = {}) {
  return {
    name: item.name || item.entityName || item.entity_name || "-",
    tsCode: item.tsCode || item.ts_code || item.code || "",
    theme: item.theme || "-",
    industry: item.industry || "-",
    chainSegment: item.chainSegment || item.chain_segment || "-",
    priceLogic: item.priceLogic || item.price_logic || "",
    barrierReason: item.barrierReason || item.barrier_reason || "",
    evidenceCount: Number(item.evidenceCount || item.evidence_count || 0),
    totalScore: Number(item.totalScore || item.total_score || 0),
    scores: item.scores || {},
    evidence: Array.isArray(item.evidence) ? item.evidence : [],
    technical: item.technical || {}
  };
}

function collectMarketRows(cnReview) {
  const rows = [
    ...(Array.isArray(cnReview.strategyCandidates) ? cnReview.strategyCandidates : []),
    ...(Array.isArray(cnReview.activeTurnover) ? cnReview.activeTurnover : []),
    ...(Array.isArray(cnReview.leaders) ? cnReview.leaders : [])
  ];
  return dedupeByCode(rows.map((item) => ({
    name: item.name,
    tsCode: item.code || item.ticker || item.ts_code,
    theme: item.theme,
    industry: item.industry,
    totalScore: Number(item.totalScore || item.factorScores?.total || 0),
    priceLogic: item.buyPointType || "",
    barrierReason: item.strategyDecision?.invalidation || "",
    technical: item
  })));
}

function findStock(code, candidates, marketRows, stockBasicMap = new Map()) {
  return candidates.find((item) => item.tsCode === code)
    || marketRows.find((item) => item.tsCode === code)
    || stockBasicMap.get(code)
    || makeUnknownStock(code);
}

function makeUnknownStock(code) {
  if (!/^\d{6}\.(SH|SZ|BJ)$/.test(code)) return null;
  return {
    name: code,
    tsCode: code,
    theme: "待研报确认",
    industry: "待研报确认",
    chainSegment: "待研报确认",
    priceLogic: "当前研报候选池未直接命中该代码，需先从萝卜投研补充对应行业研报。",
    barrierReason: "暂无可验证壁垒证据。",
    evidenceCount: 0,
    totalScore: 0,
    technical: {}
  };
}

function buildStockCard(stock, index) {
  const technical = stock.technical || {};
  return {
    name: stock.name,
    code: stock.tsCode,
    badge: index === 0 ? "重点拆解" : index === 1 ? "强映射" : "跟踪",
    theme: stock.theme || "-",
    industry: stock.industry || "-",
    lastPrice: technical.lastPrice || technical.close || "",
    changeRate: technical.changeRate ?? technical.pct_chg ?? "",
    turnover: technical.turnover ? technical.turnover / 100000000 : "",
    volumeRatio: technical.volumeRatio || technical.volume_ratio || technical.volumeRatio5 || "",
    coreLogic: stock.priceLogic || "等待研报直接证据补强",
    barrier: stock.barrierReason || "关注技术壁垒、客户认证和产能兑现",
    evidenceState: stock.evidenceCount ? `${stock.evidenceCount}条研报证据` : "同产业链映射/交易验证",
    score: stock.totalScore || 0
  };
}

function buildStockReviewSummary(cards) {
  const names = cards.map((card) => card.name).join("、") || "候选股";
  return `${names} 的共同复盘重点是：先确认产业链卡位，再看涨价逻辑是否能传导到利润，最后用成交量、K线和财报期验证兑现度。`;
}

function buildStockChain(cards) {
  return [
    {
      stage: "上游材料/资源",
      companies: cards.filter((card) => /材料|资源|化工|铜|钼|半导体/.test(`${card.industry}${card.theme}`)).map((card) => card.name)
    },
    {
      stage: "核心部件/制造",
      companies: cards.filter((card) => /元器件|通信|设备|PCB|CPO|MLCC/.test(`${card.industry}${card.theme}`)).map((card) => card.name)
    },
    {
      stage: "下游应用",
      companies: ["AI服务器", "数据中心", "半导体制造", "高端制造"]
    }
  ].map((item) => ({ ...item, companies: item.companies.length ? item.companies : ["待研报确认"] }));
}

function buildComparison(cards) {
  return cards.map((card) => ({
    stock: card.name,
    product: card.industry,
    position: card.theme,
    logic: card.coreLogic,
    volume: card.volumeRatio ? `量比 ${Number(card.volumeRatio).toFixed(2)}` : "待确认",
    evidence: card.evidenceState,
    score: Number(card.score || 0).toFixed(1)
  }));
}

function buildFocus(card) {
  if (!card) return null;
  return {
    title: `${card.name} · 重点拆解`,
    points: [
      `核心逻辑：${card.coreLogic}`,
      `产业位置：${card.theme} / ${card.industry}`,
      `证据状态：${card.evidenceState}`,
      `交易确认：${card.volumeRatio ? `量比 ${Number(card.volumeRatio).toFixed(2)}` : "等待放量确认"}`
    ]
  };
}

function buildFiveQuestions(cards) {
  return [
    { q: "为什么会涨？", a: cards.map((card) => `${card.name}：${card.coreLogic}`).join("；") || "等待候选输入。" },
    { q: "核心产品是什么？", a: cards.map((card) => `${card.name}：${card.industry}`).join("；") || "等待研报确认。" },
    { q: "谁是一环？", a: cards[0] ? `${cards[0].name} 证据/交易综合优先级最高。` : "暂无。" },
    { q: "上下游？", a: "上游看高壁垒材料，中游看核心部件，下游看 AI 服务器、数据中心和半导体制造。" },
    { q: "能否延续？", a: "需要次日成交额维持、研报证据补强、财报期兑现三项确认。" }
  ];
}

function dedupeByCode(rows) {
  const seen = new Set();
  const output = [];
  for (const row of rows) {
    const key = row.tsCode || row.code || row.name;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(row);
  }
  return output;
}

function normalizeCodes(codes) {
  if (Array.isArray(codes)) {
    return codes.map((code) => String(code).trim().toUpperCase()).filter(Boolean);
  }
  return String(codes || "")
    .split(/[\s,，;；]+/)
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);
}

function normalizeKeywords(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return String(value || "")
    .split(/[\s,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function loadStockBasicMap() {
  if (stockBasicMapCache) return stockBasicMapCache;
  const map = new Map();
  for (const [code, item] of STOCK_OVERRIDES.entries()) {
    map.set(code, stockFromBasic(code, item));
  }
  try {
    const latest = readdirSync(TUSHARE_CACHE_DIR)
      .filter((file) => file.startsWith("stock_basic-") && file.endsWith(".json"))
      .map((file) => path.join(TUSHARE_CACHE_DIR, file))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
    if (latest) {
      const payload = JSON.parse(readFileSync(latest, "utf8"));
      for (const row of Array.isArray(payload.rows) ? payload.rows : []) {
        const code = String(row.ts_code || "").toUpperCase();
        if (!code || map.has(code)) continue;
        map.set(code, stockFromBasic(code, {
          name: row.name,
          industry: row.industry,
          theme: row.industry
        }));
      }
    }
  } catch {
    // Cache is optional; requested codes still stay visible through makeUnknownStock.
  }
  stockBasicMapCache = map;
  return map;
}

function stockFromBasic(code, basic = {}) {
  return {
    name: basic.name || code,
    tsCode: code,
    theme: basic.theme || basic.industry || "待研报确认",
    industry: basic.industry || "待研报确认",
    chainSegment: basic.theme || basic.industry || "待研报确认",
    priceLogic: "该股票已按 ts_code 保留，等待萝卜投研行业研报补充直接证据。",
    barrierReason: "需要研报证据验证壁垒、客户认证、产能或市场份额。",
    evidenceCount: 0,
    totalScore: 0,
    technical: {}
  };
}

function inferBroker(fileName = "") {
  const parts = String(fileName).split("_");
  return parts.length > 1 ? parts[1] : "";
}

function formatDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = String(value || "");
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  if (/^\d{8}$/.test(text)) return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  return text.slice(0, 10) || "-";
}

function formatNumber(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number.toFixed(1) : "-";
}

function persistJson(fileName, payload) {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(path.join(OUTPUT_DIR, fileName), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

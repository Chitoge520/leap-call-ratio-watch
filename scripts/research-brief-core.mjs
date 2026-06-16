import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getLatestResearchSelection,
  listResearchReports
} from "./research-core.mjs";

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
    marketStructure: buildMarketStructure(themes, topCandidates),
    chainSections: buildChainSections(topCandidates),
    topCandidates
  };
  persistJson("latest-research-brief.json", brief);
  return brief;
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

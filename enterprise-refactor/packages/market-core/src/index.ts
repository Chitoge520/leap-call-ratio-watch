import type {
  FeaturedLogicBlock,
  FeaturedPool,
  FeaturedStockCard,
  FeaturedStockGroup,
  FeaturedTrack,
  MarketStat,
  Tone
} from "@leap-watch/shared";

export interface CnReviewSummary {
  reviewDate?: string;
  tradeDate?: string;
  stockCoverage?: number;
  advancers?: number;
  decliners?: number;
  flat?: number;
  upRatio?: number;
  limitUp?: number;
  limitDown?: number;
  totalTurnover?: number;
  medianChangeRate?: number;
  emotionScore?: number;
  marketState?: string;
}

export interface CnReviewStock {
  code?: string;
  name?: string;
  industry?: string;
  theme?: string;
  lastPrice?: number;
  changeRate?: number;
  turnover?: number;
  volume?: number;
  turnoverRate?: number;
  volumeRatio?: number;
  peTtm?: number;
  pb?: number;
  totalScore?: number;
  rating?: string;
  stockState?: string;
  actionState?: string;
  factorScores?: Record<string, number>;
  strategyDecision?: {
    decision?: string;
    buyConditions?: string[];
    sellConditions?: string[];
    riskFlags?: string[];
    invalidation?: string;
  };
}

export interface CnReviewTheme {
  theme?: string;
  stockCount?: number;
  averageChangeRate?: number;
  breadth?: number;
  limitUp?: number;
  turnover?: number;
  heatScore?: number;
  leaders?: CnReviewStock[];
}

export interface CnReviewIndex {
  code?: string;
  name?: string;
  lastPrice?: number;
  changeRate?: number;
  turnover?: number;
  dataStatus?: string;
}

export interface CnReviewReport {
  generatedAt?: string;
  source?: string;
  summary?: CnReviewSummary;
  indices?: CnReviewIndex[];
  themes?: CnReviewTheme[];
  leaders?: CnReviewStock[];
  activeTurnover?: CnReviewStock[];
  strategyCandidates?: CnReviewStock[];
  dataGaps?: string[];
}

export interface AiFeaturedPoolDraft {
  headline?: string;
  notes?: Array<{ title: string; text: string; tone?: Tone }>;
  tracks?: Array<{ title: string; subtitle: string; evidence?: string[] }>;
  logic?: Array<{ title: string; text: string; evidence?: string[] }>;
  stockNotes?: Array<{ code: string; note?: string; rankLogic?: string; risk?: string; nextValidation?: string }>;
}

export function buildFeaturedPoolFromReview(
  review: CnReviewReport,
  aiDraft?: AiFeaturedPoolDraft | null
): FeaturedPool {
  const summary = review.summary ?? {};
  const themes = normalizeThemes(review.themes);
  const stockUniverse = buildStockUniverse(review, themes);
  const scored = stockUniverse.map((stock) => scoreStock(stock, themes, summary));
  const selected = dedupeStocks(scored)
    .sort((a, b) => b.score - a.score)
    .slice(0, 24);
  const topThemes = themes.slice(0, 3);
  const groups = buildGroups(selected, topThemes);
  const tracks = buildTracks(topThemes);
  const pool: FeaturedPool = {
    meta: {
      tradeDate: summary.reviewDate || tradeDateToIso(summary.tradeDate) || "-",
      generatedAt: review.generatedAt || new Date().toISOString(),
      source: review.source || "tushare_cn_review",
      aiStatus: aiDraft ? "success" : "disabled",
      dataGaps: review.dataGaps || []
    },
    headline: buildHeadline(summary, topThemes),
    dateLabel: formatDateLabel(summary.reviewDate || tradeDateToIso(summary.tradeDate)),
    stats: buildStats(summary, review.indices || []),
    notes: buildNotes(summary, topThemes),
    tracks,
    groups,
    logic: buildLogicBlocks(topThemes, summary),
    deepList: selected.slice(0, 8)
  };
  return applyAiDraft(pool, aiDraft);
}

function normalizeThemes(themes?: CnReviewTheme[]): Required<CnReviewTheme>[] {
  return (themes || [])
    .filter((item) => cleanText(item.theme))
    .map((item) => ({
      theme: cleanText(item.theme) || "其他强势方向",
      stockCount: number(item.stockCount),
      averageChangeRate: number(item.averageChangeRate),
      breadth: number(item.breadth),
      limitUp: number(item.limitUp),
      turnover: number(item.turnover),
      heatScore: number(item.heatScore),
      leaders: item.leaders || []
    }))
    .sort((a, b) => b.heatScore - a.heatScore);
}

function buildStockUniverse(review: CnReviewReport, themes: Required<CnReviewTheme>[]): CnReviewStock[] {
  const rows: CnReviewStock[] = [];
  rows.push(...(review.strategyCandidates || []));
  rows.push(...(review.leaders || []));
  rows.push(...(review.activeTurnover || []));
  for (const theme of themes.slice(0, 8)) rows.push(...theme.leaders);
  return rows.filter((row) => row.code && row.name);
}

function scoreStock(
  stock: CnReviewStock,
  themes: Required<CnReviewTheme>[],
  summary: CnReviewSummary
): FeaturedStockCard {
  const stockTheme = cleanText(stock.theme) || cleanText(stock.industry) || "其他强势方向";
  const stockIndustry = cleanText(stock.industry);
  const theme = themes.find((item) => item.theme === stockTheme);
  const themeHeat = number(theme?.heatScore);
  const change = number(stock.changeRate);
  const turnover = number(stock.turnover);
  const strategyScore = number(stock.totalScore);
  const liquidityScore = Math.min(turnover / 1_000_000_000, 1) * 20;
  const strengthScore = clamp((change + 3) * 4, 0, 25);
  const limitScore = change >= limitThreshold(stock.code) - 0.1 ? 10 : 0;
  const technicalScore = strategyScore ? Math.min(strategyScore / 100, 1) * 20 : 8;
  const marketScore = Math.min(number(summary.emotionScore) / 100, 1) * 5;
  const score = Math.round(themeHeat * 0.3 + liquidityScore + strengthScore + limitScore + technicalScore + marketScore);
  const tags = [stockTheme, stockIndustry, cleanText(stock.rating), cleanText(stock.stockState)].filter(Boolean).slice(0, 4);
  const note = `${stock.name} 属于 ${stockTheme}，当日涨幅 ${formatPct(change)}，成交额 ${formatMoney(turnover)}，在当前主线中兼具强度与流动性。`;
  return {
    code: String(stock.code),
    name: String(stock.name),
    price: formatPrice(stock.lastPrice),
    change: formatSignedPct(change),
    turnover: formatMoney(turnover),
    score,
    tags,
    note,
    rankLogic: buildRankLogic(stock, theme, score),
    risk: buildRisk(stock),
    nextValidation: buildNextValidation(stock),
    raw: {
      theme: stockTheme,
      industry: stockIndustry,
      turnoverRate: stock.turnoverRate,
      volumeRatio: stock.volumeRatio,
      peTtm: stock.peTtm,
      pb: stock.pb
    }
  };
}

function buildGroups(stocks: FeaturedStockCard[], themes: Required<CnReviewTheme>[]): FeaturedStockGroup[] {
  const byTheme = new Map<string, FeaturedStockCard[]>();
  for (const stock of stocks) {
    const theme = stock.tags[0] || "其他强势股";
    if (!byTheme.has(theme)) byTheme.set(theme, []);
    byTheme.get(theme)?.push(stock);
  }
  const heatByTheme = new Map(themes.map((item) => [item.theme, item.heatScore]));
  return Array.from(byTheme.entries())
    .map(([title, items]) => ({
      title,
      heatScore: Math.round(heatByTheme.get(title) || average(items.map((item) => item.score))),
      summary: `${title} 今日按热度、涨幅、成交额和板块宽度入选，优先看组内高分股能否继续带动跟风扩散。`,
      items: items.sort((a, b) => b.score - a.score).slice(0, 6)
    }))
    .sort((a, b) => b.heatScore - a.heatScore)
    .slice(0, 6);
}

function buildTracks(themes: Required<CnReviewTheme>[]): FeaturedTrack[] {
  const tones: Tone[] = ["blue", "green", "purple"];
  return themes.slice(0, 3).map((theme, index) => ({
    title: `主线${index + 1}：${theme.theme}`,
    subtitle: `热度 ${theme.heatScore}，均涨幅 ${formatSignedPct(theme.averageChangeRate)}，上涨占比 ${(theme.breadth * 100).toFixed(1)}%。`,
    tone: tones[index] || "blue",
    heatScore: theme.heatScore,
    evidence: [
      `成交额 ${formatMoney(theme.turnover)}`,
      `涨停 ${theme.limitUp} 只`,
      `领涨：${theme.leaders.slice(0, 3).map((row) => row.name).join(" / ") || "-"}`
    ]
  }));
}

function buildStats(summary: CnReviewSummary, indices: CnReviewIndex[]): MarketStat[] {
  const indexNames = ["上证指数", "深证成指", "创业板指", "科创50"];
  const picked = indexNames.map((name) => {
    const row = indices.find((item) => (item.name || "").includes(name.slice(0, 2)) || item.name === name);
    return {
      value: formatIndex(row?.lastPrice),
      label: name,
      tone: number(row?.changeRate) >= 0 ? "red" : "green",
      help: formatSignedPct(row?.changeRate)
    } satisfies MarketStat;
  });
  return [
    ...picked,
    { value: formatSignedPct(summary.medianChangeRate), label: "中位涨跌", tone: number(summary.medianChangeRate) >= 0 ? "red" : "green" },
    { value: formatMoney(summary.totalTurnover), label: "两市成交额", tone: "ink" },
    { value: `${number(summary.limitUp)}只`, label: "涨停家数", tone: "red" }
  ];
}

function buildNotes(summary: CnReviewSummary, themes: Required<CnReviewTheme>[]) {
  const top = themes[0];
  return [
    {
      tone: "blue" as Tone,
      title: "大盘概况",
      text: `市场状态为 ${summary.marketState || "-"}，上涨占比 ${(number(summary.upRatio) * 100).toFixed(1)}%，成交额 ${formatMoney(summary.totalTurnover)}。`
    },
    {
      tone: "red" as Tone,
      title: "核心筛选思路",
      text: `优先选择主题热度高、成交额可承接、涨幅有辨识度且技术候选评分不弱的股票；今日主线优先看 ${top?.theme || "暂无明确主线"}。`
    },
    {
      tone: "green" as Tone,
      title: "明日跟踪",
      text: `观察 ${themes.slice(0, 3).map((item) => item.theme).join("、") || "强势方向"} 能否继续放量，若主线退潮或指数放量长阴，降低仓位优先级。`
    }
  ];
}

function buildLogicBlocks(themes: Required<CnReviewTheme>[], summary: CnReviewSummary): FeaturedLogicBlock[] {
  return themes.slice(0, 4).map((theme, index) => ({
    title: `${String(index + 1).padStart(2, "0")} ${theme.theme}`,
    text: `${theme.theme} 的入选来自主题热度 ${theme.heatScore}、成交额 ${formatMoney(theme.turnover)}、涨停 ${theme.limitUp} 只和上涨占比 ${(theme.breadth * 100).toFixed(1)}%。在 ${summary.marketState || "当前市场"} 下，只有领涨股继续放量且组内扩散，才视为主线延续。`,
    evidence: theme.leaders.slice(0, 4).map((row) => `${row.name} ${formatSignedPct(row.changeRate)}`)
  }));
}

function buildHeadline(summary: CnReviewSummary, themes: Required<CnReviewTheme>[]) {
  const top = themes[0]?.theme || "暂无明确主线";
  return `${summary.marketState || "市场复盘"}：主线看 ${top}，情绪温度 ${number(summary.emotionScore)}/100`;
}

function applyAiDraft(pool: FeaturedPool, draft?: AiFeaturedPoolDraft | null): FeaturedPool {
  if (!draft) return pool;
  const stockNoteByCode = new Map((draft.stockNotes || []).map((item) => [item.code, item]));
  return {
    ...pool,
    headline: draft.headline || pool.headline,
    notes: draft.notes?.length ? draft.notes.map((item, index) => ({ ...pool.notes[index], ...item, tone: item.tone || pool.notes[index]?.tone || "blue" })) : pool.notes,
    tracks: pool.tracks.map((track, index) => ({ ...track, ...(draft.tracks?.[index] || {}) })),
    logic: draft.logic?.length ? draft.logic.map((item, index) => ({ ...pool.logic[index], ...item, evidence: item.evidence || pool.logic[index]?.evidence || [] })) : pool.logic,
    groups: pool.groups.map((group) => ({
      ...group,
      items: group.items.map((stock) => ({ ...stock, ...(stockNoteByCode.get(stock.code) || {}) }))
    })),
    deepList: pool.deepList.map((stock) => ({ ...stock, ...(stockNoteByCode.get(stock.code) || {}) }))
  };
}

function buildRankLogic(stock: CnReviewStock, theme: Required<CnReviewTheme> | undefined, score: number) {
  return `综合分 ${score}；板块热度 ${number(theme?.heatScore)}，涨幅 ${formatSignedPct(stock.changeRate)}，成交额 ${formatMoney(stock.turnover)}。`;
}

function buildRisk(stock: CnReviewStock) {
  const flags = toTextArray(stock.strategyDecision?.riskFlags);
  if (flags.length) return flags[0];
  if (number(stock.turnoverRate) > 20) return "换手率偏高，次日若不能继续放量，短线筹码容易松动。";
  if (number(stock.changeRate) >= limitThreshold(stock.code) - 0.1) return "接近涨停或已涨停，次日需要观察封单和竞价承接。";
  return "风险主要来自板块退潮、成交额缩量和指数环境转弱。";
}

function buildNextValidation(stock: CnReviewStock) {
  const conditions = toTextArray(stock.strategyDecision?.buyConditions);
  if (conditions.length) return conditions[0];
  return `次日不破 ${formatPrice(number(stock.lastPrice) * 0.97)}，成交额维持在 ${formatMoney(number(stock.turnover) * 0.7)} 以上。`;
}

function limitThreshold(code?: string) {
  const text = String(code || "");
  if (text.startsWith("300") || text.startsWith("301") || text.startsWith("688")) return 20;
  return 10;
}

function formatDateLabel(value?: string) {
  if (!value) return "-";
  const date = new Date(`${value}T12:00:00+08:00`);
  if (Number.isNaN(date.getTime())) return value;
  const week = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][date.getDay()];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日（${week}）`;
}

function tradeDateToIso(value?: string) {
  const text = String(value || "");
  const match = text.match(/^(\d{4})(\d{2})(\d{2})$/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
}

function formatIndex(value?: number) {
  return number(value) ? number(value).toFixed(2) : "-";
}

function formatPrice(value?: number) {
  return number(value) ? number(value).toFixed(2) : "-";
}

function formatPct(value?: number) {
  return `${number(value).toFixed(2)}%`;
}

function formatSignedPct(value?: number) {
  const n = number(value);
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
}

function formatMoney(value?: number) {
  const n = number(value);
  if (!n) return "-";
  if (Math.abs(n) >= 1e12) return `${(n / 1e12).toFixed(2)}万亿`;
  if (Math.abs(n) >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (Math.abs(n) >= 1e4) return `${(n / 1e4).toFixed(2)}万`;
  return n.toFixed(0);
}

function dedupeStocks(stocks: FeaturedStockCard[]) {
  const map = new Map<string, FeaturedStockCard>();
  for (const stock of stocks) {
    const existing = map.get(stock.code);
    if (!existing || stock.score > existing.score) map.set(stock.code, stock);
  }
  return Array.from(map.values());
}

function number(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cleanText(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text || /^(nan|null|undefined|none)$/i.test(text)) return "";
  return text;
}

function toTextArray(value: unknown) {
  if (Array.isArray(value)) return value.map(cleanText).filter(Boolean);
  const text = cleanText(value);
  if (!text) return [];
  return text
    .split(/[。；;]\s*/)
    .map(cleanText)
    .filter(Boolean);
}

function average(values: number[]) {
  return values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : 0;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

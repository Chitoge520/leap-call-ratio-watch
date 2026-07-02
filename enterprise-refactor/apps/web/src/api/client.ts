import type { ApiEnvelope, FeaturedPool, RunFeaturedPoolRequest, WorkspaceFeature } from "@leap-watch/shared";

const API_BASE = import.meta.env.VITE_API_BASE || "";

export async function getLatestFeaturedPool(): Promise<FeaturedPool> {
  const response = await fetch(`${API_BASE}/api/featured-pool/latest`, { cache: "no-store" });
  return unwrap<FeaturedPool>(response);
}

export async function runFeaturedPool(input: RunFeaturedPoolRequest): Promise<FeaturedPool> {
  const response = await fetch(`${API_BASE}/api/featured-pool/run`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  return unwrap<FeaturedPool>(response);
}

export async function startFeaturedPoolJob(input: RunFeaturedPoolRequest): Promise<{ jobId: string }> {
  const response = await fetch(`${API_BASE}/api/featured-pool/run-job`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  return unwrap<{ jobId: string }>(response);
}

export async function getWorkspaceFeatures(): Promise<WorkspaceFeature[]> {
  const response = await fetch(`${API_BASE}/api/workspace/features`, { cache: "no-store" });
  return unwrap<WorkspaceFeature[]>(response);
}

export async function getLatestMarketReview(): Promise<MarketReviewDto> {
  const response = await fetch(`${API_BASE}/api/market-review/latest`, { cache: "no-store" });
  return unwrap<MarketReviewDto>(response);
}

export async function runMarketReview(input: { date?: string }): Promise<MarketReviewDto> {
  const response = await fetch(`${API_BASE}/api/market-review/run`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  return unwrap<MarketReviewDto>(response);
}

export async function startMarketReviewJob(input: { date?: string }): Promise<{ jobId: string }> {
  const response = await fetch(`${API_BASE}/api/market-review/run-job`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  return unwrap<{ jobId: string }>(response);
}

export async function getJob<T = unknown>(jobId: string): Promise<JobDto<T>> {
  const response = await fetch(`${API_BASE}/api/jobs/${jobId}`, { cache: "no-store" });
  return unwrap<JobDto<T>>(response);
}

export async function runAtrTool(input: AtrToolRequest): Promise<AtrToolResult> {
  const response = await fetch(`${API_BASE}/api/atr-trailing-stop`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  return unwrap<AtrToolResult>(response);
}

export async function startAtrToolJob(input: AtrToolRequest): Promise<{ jobId: string }> {
  const response = await fetch(`${API_BASE}/api/atr-trailing-stop/run-job`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  return unwrap<{ jobId: string }>(response);
}

export async function getStockReview(codes: string): Promise<StockReviewDto> {
  const params = new URLSearchParams();
  if (codes.trim()) params.set("codes", codes.trim());
  const response = await fetch(`${API_BASE}/api/research-stock-review?${params.toString()}`, { cache: "no-store" });
  return unwrap<StockReviewDto>(response);
}

export async function getResearchBriefLatest(): Promise<ResearchBriefDto> {
  const response = await fetch(`${API_BASE}/api/research-brief/latest`, { cache: "no-store" });
  return unwrap<ResearchBriefDto>(response);
}

export async function getOptionsReport(market = "US"): Promise<OptionsReportDto> {
  const params = new URLSearchParams({ market });
  const response = await fetch(`${API_BASE}/api/report?${params.toString()}`, { cache: "no-store" });
  return unwrap<OptionsReportDto>(response);
}

export async function getOpsStatus(): Promise<OpsStatusDto> {
  const response = await fetch(`${API_BASE}/api/ops/status`, { cache: "no-store" });
  return unwrap<OpsStatusDto>(response);
}

export async function getTickerHistory(ticker: string): Promise<TickerHistoryDto> {
  const params = new URLSearchParams({ ticker });
  const response = await fetch(`${API_BASE}/api/history?${params.toString()}`, { cache: "no-store" });
  return unwrap<TickerHistoryDto>(response);
}

export async function runDatayesHotReports(input: { keywords?: string; limit?: number; windowDays?: number }): Promise<DatayesRunDto> {
  const response = await fetch(`${API_BASE}/api/datayes/hot-reports/run`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  return unwrap<DatayesRunDto>(response);
}

export async function getDatayesCollectorScript(query: { keywords?: string; limit?: number }): Promise<{ script: string }> {
  const params = new URLSearchParams();
  if (query.keywords) params.set("keywords", query.keywords);
  if (query.limit) params.set("limit", String(query.limit));
  const response = await fetch(`${API_BASE}/api/datayes/collector-script?${params.toString()}`, { cache: "no-store" });
  return unwrap<{ script: string }>(response);
}

export async function listResearchReports(limit = 100): Promise<{ reports: ResearchReportDto[] }> {
  const params = new URLSearchParams({ limit: String(limit) });
  const response = await fetch(`${API_BASE}/api/research-reports?${params.toString()}`, { cache: "no-store" });
  return unwrap<{ reports: ResearchReportDto[] }>(response);
}

export async function importResearchReports(directory?: string): Promise<{ imported: number; reports: ResearchReportDto[] }> {
  const response = await fetch(`${API_BASE}/api/research-reports/import`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(directory ? { directory } : {})
  });
  return unwrap<{ imported: number; reports: ResearchReportDto[] }>(response);
}

export async function uploadResearchReports(files: File[]): Promise<{ imported: number; reports: ResearchReportDto[] }> {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  const response = await fetch(`${API_BASE}/api/research-reports/upload`, { method: "POST", body: form });
  return unwrap<{ imported: number; reports: ResearchReportDto[] }>(response);
}

export async function getLatestResearchSelection(): Promise<ResearchSelectionDto> {
  const response = await fetch(`${API_BASE}/api/research-selection/latest`, { cache: "no-store" });
  return unwrap<ResearchSelectionDto>(response);
}

export async function runResearchSelection(requireAi = false): Promise<ResearchSelectionDto> {
  const response = await fetch(`${API_BASE}/api/research-selection/${requireAi ? "run-ai" : "run"}`, { method: "POST" });
  return unwrap<ResearchSelectionDto>(response);
}

export async function analyzeScreenshotStocks(input: { ocrText?: string; files?: File[] }): Promise<ScreenshotAnalysisDto> {
  const form = new FormData();
  if (input.ocrText) form.append("ocrText", input.ocrText);
  for (const file of input.files || []) form.append("files", file);
  const response = await fetch(`${API_BASE}/api/screenshot-stocks/analyze`, { method: "POST", body: form });
  return unwrap<ScreenshotAnalysisDto>(response);
}

export async function askScreenshotAgent(question: string, analysis: ScreenshotAnalysisDto | Record<string, unknown>): Promise<ScreenshotAgentDto> {
  const response = await fetch(`${API_BASE}/api/screenshot-stocks/agent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question, analysis })
  });
  return unwrap<ScreenshotAgentDto>(response);
}

export function screenshotStocksExportUrl(analysis: ScreenshotAnalysisDto) {
  const payload = encodeURIComponent(JSON.stringify({ stocks: analysis.stocks || [], themes: analysis.themes || [], summary: analysis.summary || {} }));
  return `${API_BASE}/api/screenshot-stocks/export-excel?payload=${payload}`;
}

export async function listResearchBriefHistory(date?: string): Promise<{ records: ResearchBriefRecordDto[] }> {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  const response = await fetch(`${API_BASE}/api/research-brief/history?${params.toString()}`, { cache: "no-store" });
  return unwrap<{ records: ResearchBriefRecordDto[] }>(response);
}

export async function getInfoRadarMetrics(): Promise<InfoRadarMetricsDto> {
  const response = await fetch(`${API_BASE}/api/info-radar/metrics`, { cache: "no-store" });
  return unwrap<InfoRadarMetricsDto>(response);
}

export async function listInfoRadarItems(query: Record<string, string | number | undefined>): Promise<InfoRadarListDto> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const response = await fetch(`${API_BASE}/api/info-radar/items?${params.toString()}`, { cache: "no-store" });
  return unwrap<InfoRadarListDto>(response);
}

export async function getInfoRadarItem(id: string | number): Promise<InfoRadarItemDto> {
  const response = await fetch(`${API_BASE}/api/info-radar/items/${id}`, { cache: "no-store" });
  return unwrap<InfoRadarItemDto>(response);
}

export async function collectInfoRadar(limit = 12): Promise<unknown> {
  const response = await fetch(`${API_BASE}/api/info-radar/collect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ limit })
  });
  return unwrap<unknown>(response);
}

export async function translateInfoRadar(limit = 40): Promise<unknown> {
  const response = await fetch(`${API_BASE}/api/info-radar/translate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ limit })
  });
  return unwrap<unknown>(response);
}

export async function listStockPool(query: { q?: string; limit?: number }): Promise<StockPoolListDto> {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.limit) params.set("limit", String(query.limit));
  const response = await fetch(`${API_BASE}/api/screenshot-stock-pool?${params.toString()}`, { cache: "no-store" });
  return unwrap<StockPoolListDto>(response);
}

export async function saveStockPoolStock(input: Partial<StockPoolItemDto> & { tsCode: string }): Promise<{ stock: StockPoolItemDto }> {
  const response = await fetch(`${API_BASE}/api/screenshot-stock-pool`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  return unwrap<{ stock: StockPoolItemDto }>(response);
}

export async function deleteStockPoolStock(tsCode: string): Promise<{ ok: boolean; tsCode: string }> {
  const response = await fetch(`${API_BASE}/api/screenshot-stock-pool/${encodeURIComponent(tsCode)}`, { method: "DELETE" });
  return unwrap<{ ok: boolean; tsCode: string }>(response);
}

export function stockPoolExportUrl(q: string) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  params.set("limit", "5000");
  return `${API_BASE}/api/screenshot-stock-pool/export-excel?${params.toString()}`;
}

async function unwrap<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.message || payload?.error || `请求失败：${response.status}`);
  }
  return (payload as ApiEnvelope<T>).data ?? payload;
}

export interface MarketReviewDto {
  generatedAt?: string;
  source?: string;
  metrics: {
    tradeDate: string;
    marketState: string;
    emotionScore: number;
    stockCoverage: number;
    upRatio: number;
    limitUp: number;
    limitDown: number;
    totalTurnover: number;
    medianChangeRate: number;
    topTheme: string;
  };
  summary: Record<string, unknown>;
  indices: Array<Record<string, any>>;
  themes: Array<Record<string, any>>;
  strategyCandidates: Array<Record<string, any>>;
  reviewMode: Array<Record<string, any>>;
  playbook: Record<string, any>;
  dataGaps: string[];
}

export interface JobDto<T = unknown> {
  id: string;
  type: string;
  status: "queued" | "running" | "success" | "failed";
  progress: number;
  stage: string;
  logs: string[];
  result?: T;
  error?: string;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
}

export interface AtrToolRequest {
  query: string;
  timeframe?: string;
  bars?: number;
  atrPeriod?: number;
  atrMultiplier?: number;
  breakoutWindow?: number;
  takeProfitR?: number;
  maFast?: number;
  maSlow?: number;
}

export interface AtrToolResult {
  stock?: { tsCode?: string; name?: string; industry?: string; market?: string; area?: string };
  timeframe?: string;
  params?: Record<string, number>;
  summary?: {
    latestDatetime?: string;
    latestClose?: number;
    atr?: number;
    atrPct?: number;
    maFast?: number;
    maSlow?: number;
    buyTrigger?: number;
    suggestedStop?: number;
    suggestedTarget?: number;
    trendState?: string;
    action?: { state?: string; label?: string; message?: string };
  };
  currentPosition?: Record<string, unknown> | null;
  trades?: Array<Record<string, any>>;
  bars?: Array<Record<string, any>>;
  error?: string;
}

export interface StockReviewDto {
  generatedAt?: string;
  title?: string;
  codes?: string[];
  summary?: string;
  cards: Array<Record<string, any>>;
  chain: Array<Record<string, any>>;
  comparison: Array<Record<string, any>>;
  focus?: { title?: string; points?: string[] };
  qna: Array<Record<string, any>>;
  priority: Array<Record<string, any>>;
  risks: string[];
}

export interface ResearchBriefDto {
  generatedAt?: string;
  title?: string;
  source?: string;
  status?: string;
  model?: string;
  coreSummary?: string;
  alert?: string;
  timeWindow?: string;
  metrics?: Array<{ label?: string; value?: string; note?: string }>;
  mainThemes?: Array<Record<string, any>>;
  trackingDirections?: Array<Record<string, any>>;
  quickScans?: Array<Record<string, any>>;
  resonance?: Array<Record<string, any>>;
  sources?: Array<Record<string, any>>;
  themes?: Array<Record<string, any>>;
  hotReports?: Array<Record<string, any>>;
  topCandidates?: Array<Record<string, any>>;
  historyId?: number;
  historyRecord?: ResearchBriefRecordDto;
}

export interface ResearchBriefRecordDto {
  id: number;
  briefDate: string;
  generatedAt: string;
  triggerType: string;
  model: string;
  status: string;
  title: string;
  coreSummary: string;
  reportCount: number;
  themeCount: number;
  stockCount: number;
  timeWindow: string;
}

export interface OptionsReportDto {
  generatedAt?: string;
  source?: string;
  config?: Record<string, any>;
  summary?: Record<string, any>;
  records: Array<Record<string, any>>;
  topOptionAlerts?: Array<Record<string, any>>;
  metrics?: {
    total: number;
    avgLeapRatio: number;
    avgCpRatio: number;
    strongSignals: number;
    totalOptionVolume: number;
  };
}

export interface OpsStatusDto {
  service: Record<string, any>;
  features: { total: number; native: number; bridge: number; planned: number; items: WorkspaceFeature[] };
  database: Record<string, any>;
  legacy: Record<string, any>;
  ai?: {
    openAiConfigured?: boolean;
    deepSeekBalance?: {
      enabled?: boolean;
      provider?: string;
      configured?: boolean;
      available?: boolean;
      lastCheckedAt?: string;
      balanceInfos?: Array<{ currency?: string; totalBalance?: string; grantedBalance?: string; toppedUpBalance?: string }>;
      error?: string;
    };
  };
  config: Record<string, any>;
}

export interface TickerHistoryDto {
  ticker: string;
  history: Array<Record<string, any>>;
}

export interface DatayesRunDto {
  status?: string;
  message?: string;
  crawler?: Record<string, any>;
  imported?: Record<string, any>;
  brief?: ResearchBriefDto;
}

export interface ResearchReportDto {
  id: number;
  fileName?: string;
  title?: string;
  broker?: string;
  author?: string;
  reportDate?: string;
  uploadedAt?: string;
  status?: string;
  errorMessage?: string;
  textChars?: number;
}

export interface ResearchSelectionDto {
  generatedAt?: string;
  runDate?: string;
  status?: string;
  model?: string;
  aiStatus?: Record<string, any>;
  summary?: {
    reportCount?: number;
    candidateCount?: number;
    elapsedMs?: number;
    topThemes?: Array<Record<string, any>>;
  };
  candidates: Array<Record<string, any>>;
}

export interface ScreenshotAnalysisDto {
  stocks: Array<Record<string, any>>;
  themes?: Array<Record<string, any>>;
  summary?: Record<string, any>;
  ocr?: { text?: string; engine?: string; error?: string };
}

export interface ScreenshotAgentDto {
  agent?: string;
  status?: string;
  model?: string;
  answer?: string;
  summaryBullets?: string[];
  leaderCandidates?: Array<Record<string, any>>;
  caveats?: string[];
}

export interface InfoRadarMetricsDto {
  total?: number;
  today?: number;
  highSignal?: number;
  translated?: number;
  pendingTranslation?: number;
  averageScore?: number;
  totalSources?: number;
  healthySources?: number;
  primarySources?: number;
  latestRun?: Record<string, any> | null;
}

export interface InfoRadarItemDto {
  id: number | string;
  title: string;
  titleZh?: string;
  url: string;
  summary?: string;
  summaryZh?: string;
  sourceName?: string;
  sourceKey?: string;
  tier?: string;
  category?: string;
  region?: string;
  publishedAt?: string;
  collectedAt?: string;
  totalScore?: number;
  reliabilityScore?: number;
  relevanceScore?: number;
  impactScore?: number;
  translationStatus?: string;
  themes?: string[];
}

export interface InfoRadarListDto {
  page: number;
  pageSize: number;
  total: number;
  items: InfoRadarItemDto[];
}

export interface StockPoolItemDto {
  tsCode: string;
  name: string;
  theme: string;
  sector: string;
  tags: string;
  note: string;
  source: string;
  createdAt: string;
  updatedAt: string;
  lastAnalyzedAt: string;
}

export interface StockPoolListDto {
  stocks: StockPoolItemDto[];
  summary: {
    total: number;
    themeCount: number;
    topThemes: Array<{ theme: string; count: number }>;
    sources: Record<string, number>;
  };
}

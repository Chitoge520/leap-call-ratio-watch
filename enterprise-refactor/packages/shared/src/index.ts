export type Tone = "red" | "green" | "blue" | "purple" | "ink" | "neutral";

export interface MarketStat {
  value: string;
  label: string;
  tone: Tone;
  help?: string;
}

export interface FeaturedTrack {
  title: string;
  subtitle: string;
  tone: Tone;
  heatScore: number;
  evidence: string[];
}

export interface FeaturedStockCard {
  code: string;
  name: string;
  price: string;
  change: string;
  turnover: string;
  score: number;
  tags: string[];
  note: string;
  rankLogic: string;
  risk: string;
  nextValidation: string;
  raw?: Record<string, unknown>;
}

export interface FeaturedStockGroup {
  title: string;
  heatScore: number;
  summary: string;
  items: FeaturedStockCard[];
}

export interface FeaturedLogicBlock {
  title: string;
  text: string;
  evidence: string[];
}

export interface FeaturedPoolMeta {
  runId?: string;
  tradeDate: string;
  generatedAt: string;
  source: string;
  aiStatus: "disabled" | "success" | "failed" | "skipped";
  aiModel?: string;
  dataGaps: string[];
}

export interface FeaturedPool {
  meta: FeaturedPoolMeta;
  headline: string;
  dateLabel: string;
  stats: MarketStat[];
  notes: Array<{ tone: Tone; title: string; text: string }>;
  tracks: FeaturedTrack[];
  groups: FeaturedStockGroup[];
  logic: FeaturedLogicBlock[];
  deepList: FeaturedStockCard[];
}

export interface ApiEnvelope<T> {
  data: T;
  requestId: string;
}

export interface RunFeaturedPoolRequest {
  date?: string;
  ai?: boolean;
}

export interface WorkspaceFeature {
  key: string;
  title: string;
  description: string;
  status: "native" | "legacy-bridge" | "planned";
  apiPrefix: string;
  route: string;
}

export const workspaceFeatures: WorkspaceFeature[] = [
  {
    key: "featuredPool",
    title: "精选池",
    description: "基于 Tushare 行情、主题热度、成交额、规则评分与可选 AI 增强生成每日精选池。",
    status: "native",
    apiPrefix: "/api/featured-pool",
    route: "/featured-pool"
  },
  {
    key: "optionsDashboard",
    title: "期权异常榜",
    description: "美股/港股期权异动、LEAP Call Ratio、盘后自动扫描与 AI 解读。",
    status: "legacy-bridge",
    apiPrefix: "/api/report",
    route: "/options-dashboard"
  },
  {
    key: "researchNote",
    title: "研究报告",
    description: "基于期权异动生成个股研究卡片、产业链和交易验证计划。",
    status: "legacy-bridge",
    apiPrefix: "/api/reports",
    route: "/research-note"
  },
  {
    key: "cnReview",
    title: "A股复盘",
    description: "Tushare 全市场复盘、指数结构、主题热度和策略候选榜。",
    status: "native",
    apiPrefix: "/api/market-review",
    route: "/cn-review"
  },
  {
    key: "researchSelection",
    title: "研报选股",
    description: "导入卖方研报，抽取 A 股候选、证据、主题、产业链卡位和技术确认。",
    status: "legacy-bridge",
    apiPrefix: "/api/research-selection",
    route: "/research-selection"
  },
  {
    key: "researchBrief",
    title: "主线内参",
    description: "Datayes 研报与研究库聚合，生成热门主线、时间线和 AI 内参。",
    status: "legacy-bridge",
    apiPrefix: "/api/research-brief",
    route: "/research-brief"
  },
  {
    key: "stockReview",
    title: "联合复盘",
    description: "多只股票联合对比，拆解产业链位置、核心逻辑、风险和优先级。",
    status: "legacy-bridge",
    apiPrefix: "/api/research-stock-review",
    route: "/stock-review"
  },
  {
    key: "screenshotStocks",
    title: "截图选股",
    description: "从截图 OCR 或文本中识别股票，结合 Tushare 数据做结构化分析与问答。",
    status: "legacy-bridge",
    apiPrefix: "/api/screenshot-stocks",
    route: "/screenshot-stocks"
  },
  {
    key: "stockPool",
    title: "股票池库",
    description: "保存截图选股与人工维护股票池，支持查询、编辑、删除和 Excel 导出。",
    status: "native",
    apiPrefix: "/api/screenshot-stock-pool",
    route: "/stock-pool"
  },
  {
    key: "atrTool",
    title: "ATR 止盈止损",
    description: "基于 Tushare K 线计算 ATR 移动止损、突破买点和交易计划。",
    status: "legacy-bridge",
    apiPrefix: "/api/atr-trailing-stop",
    route: "/atr-tool"
  },
  {
    key: "infoRadar",
    title: "信息雷达",
    description: "全球科技信息源采集、翻译、评分、检索与详情追踪。",
    status: "native",
    apiPrefix: "/api/info-radar",
    route: "/info-radar"
  },
  {
    key: "datayes",
    title: "Datayes 研报",
    description: "萝卜投研热报采集、PDF 接收、入库和主线内参联动。",
    status: "legacy-bridge",
    apiPrefix: "/api/datayes",
    route: "/datayes"
  },
  {
    key: "history",
    title: "历史/回测",
    description: "历史扫描报告、个股历史、Top5 期权信号回测。",
    status: "legacy-bridge",
    apiPrefix: "/api/history",
    route: "/history"
  },
  {
    key: "ops",
    title: "系统运维",
    description: "任务状态、OpenD 健康、DeepSeek 余额、数据库状态和调度器。",
    status: "legacy-bridge",
    apiPrefix: "/api/job",
    route: "/ops"
  }
];

const STORAGE_KEY = "leap-watch-records-v2";

const demoRecords = [
  {
    ticker: "NOK",
    name: "Nokia",
    theme: "AI 网络基础设施、光网络、5G/国防通信供应链重估",
    date: "2026-05-27",
    cpRatio: 5.32,
    leapRatio: 16.64,
    totalVolume: 345900,
    callVolume: 291200,
    hotContract: "260618.C.15",
    premiumFlow: 18800000,
    stockDollarVolume: 420000000,
    relativeStrength: 72,
    streak: 3,
    oiTrend: "增长",
    marketTheme: "疑似主线",
    valuationView: "有重估预期",
    researchLevel: "中",
    industry: "通信设备 / 光网络 / AI 网络基础设施",
    upstream: "光模块、射频器件、芯片、制造外包",
    downstream: "电信运营商、云厂商、政府/国防、企业专网",
    competitors: "ERIC、CSCO、CIEN、ANET",
    catalyst:
      "远月 call 连续多日高浓度，资金可能在押 Network Infrastructure 恢复、AI/Cloud 订单、光网络需求和可信通信供应链的估值身份切换。",
    risk:
      "NOK 历史上有散户抱团痕迹。若最热合约 OI 停止增长，或宽价差吞掉入场优势，异动可能从 conviction bet 退化为 meme flow。"
  },
  {
    ticker: "INTC",
    name: "Intel",
    theme: "晶圆制造周期反转、政策补贴和代工订单兑现",
    date: "2026-05-27",
    cpRatio: 3.18,
    leapRatio: 9.42,
    totalVolume: 228600,
    callVolume: 171300,
    hotContract: "270115.C.45",
    premiumFlow: 24600000,
    stockDollarVolume: 1600000000,
    relativeStrength: 64,
    streak: 2,
    oiTrend: "增长",
    marketTheme: "疑似主线",
    valuationView: "低估修复",
    researchLevel: "高",
    industry: "半导体制造 / 晶圆代工 / CPU",
    upstream: "半导体设备、EDA、硅片、材料",
    downstream: "PC、服务器、云厂商、政府项目",
    competitors: "AMD、TSM、NVDA、AVGO",
    catalyst:
      "远月资金更像押制造业务拐点和美国本土半导体政策红利，而不是短线财报波动。若毛利率和代工订单连续改善，估值弹性会放大。",
    risk:
      "资本开支重、执行周期长。若订单兑现慢或现金流继续承压，远月 call 会变成时间价值消耗。"
  },
  {
    ticker: "SOFI",
    name: "SoFi",
    theme: "金融科技盈利能力和信贷周期改善",
    date: "2026-05-27",
    cpRatio: 4.44,
    leapRatio: 6.85,
    totalVolume: 164000,
    callVolume: 133900,
    hotContract: "SOFI260116C00020000",
    premiumFlow: 8200000,
    stockDollarVolume: 690000000,
    relativeStrength: 58,
    streak: 1,
    oiTrend: "未知",
    marketTheme: "否",
    valuationView: "有改善预期",
    researchLevel: "中",
    industry: "金融科技 / 消费金融",
    upstream: "存款、资本市场、银行牌照、风控模型",
    downstream: "个人贷款、学生贷、投资账户、支付服务",
    competitors: "AFRM、LC、HOOD、ALLY",
    catalyst: "资金可能押信贷成本稳定、盈利能力改善和金融科技估值修复。",
    risk: "单日信号还没有跨天确认，且低价成长股容易混入散户情绪。"
  },
  {
    ticker: "PLTR",
    name: "Palantir",
    theme: "AI 软件平台商业化和政府订单扩张",
    date: "2026-05-27",
    cpRatio: 1.78,
    leapRatio: 4.9,
    totalVolume: 412000,
    callVolume: 249200,
    hotContract: "260618.C.90",
    premiumFlow: 31400000,
    stockDollarVolume: 2200000000,
    relativeStrength: 81,
    streak: 4,
    oiTrend: "增长",
    marketTheme: "是",
    valuationView: "预期充分",
    researchLevel: "高",
    industry: "AI 软件 / 数据平台 / 政府科技",
    upstream: "云基础设施、数据源、模型能力、系统集成",
    downstream: "政府、国防、企业运营、金融机构",
    competitors: "MSFT、SNOW、DDOG、CRM",
    catalyst:
      "连续上榜和权利金强，但 LEAP 浓度不算极端。资金更像继续押 AI 软件收入扩张，而不是刚刚发现的新重估。",
    risk:
      "估值已经拥挤。若 C/P 不高而权利金大，可能混有对冲、滚仓或波动率交易。"
  }
];

let records = loadRecords();
let activeView = "dashboard";
let sortKey = "score";
let selectedTicker = records[0]?.ticker || "";
let topOptionAlerts = [];
let cnReview = null;
let expandedStrategyCode = "";
let cnReviewRequestId = 0;
let researchSelection = null;
let researchReports = [];
let expandedResearchCandidate = "";
const researchKlineCache = new Map();
let researchBrief = null;
let researchBriefHistory = [];
let selectedResearchBriefDate = new Date().toISOString().slice(0, 10);
let selectedResearchBriefHistoryId = null;
let stockReview = null;
let screenshotStockAnalysis = null;
let screenshotStockSearch = "";
let screenshotStockPage = 1;
let screenshotStockPageSize = 20;
let screenshotAgentAnswer = null;
let stockPoolRows = [];
let atrResult = null;
let infoRadarItems = [];
let infoRadarPage = 1;
let infoRadarTotal = 0;
let selectedInfoRadarId = null;

const els = {
  pageTitle: document.querySelector("#pageTitle"),
  sampleCount: document.querySelector("#sampleCount"),
  sideSummary: document.querySelector("#sideSummary"),
  searchInput: document.querySelector("#searchInput"),
  resetData: document.querySelector("#resetData"),
  loadAutoReport: document.querySelector("#loadAutoReport"),
  loadHkReport: document.querySelector("#loadHkReport"),
  avgLeap: document.querySelector("#avgLeap"),
  avgCp: document.querySelector("#avgCp"),
  streakCount: document.querySelector("#streakCount"),
  strongCount: document.querySelector("#strongCount"),
  onlyActionable: document.querySelector("#onlyActionable"),
  alertRows: document.querySelector("#alertRows"),
  optionAlertRows: document.querySelector("#optionAlertRows"),
  refreshHistory: document.querySelector("#refreshHistory"),
  historyReportRows: document.querySelector("#historyReportRows"),
  historyTicker: document.querySelector("#historyTicker"),
  loadTickerHistory: document.querySelector("#loadTickerHistory"),
  tickerHistoryRows: document.querySelector("#tickerHistoryRows"),
  tickerList: document.querySelector("#tickerList"),
  noteTitle: document.querySelector("#noteTitle"),
  noteScore: document.querySelector("#noteScore"),
  noteContent: document.querySelector("#noteContent"),
  entryForm: document.querySelector("#entryForm"),
  jsonBox: document.querySelector("#jsonBox"),
  jsonOutput: document.querySelector("#jsonOutput"),
  importJson: document.querySelector("#importJson"),
  exportJson: document.querySelector("#exportJson"),
  jobStatusText: document.querySelector("#jobStatusText"),
  jobStatusGrid: document.querySelector("#jobStatusGrid"),
  refreshBacktest: document.querySelector("#refreshBacktest"),
  backtestSummaryRows: document.querySelector("#backtestSummaryRows"),
  backtestSignalRows: document.querySelector("#backtestSignalRows"),
  backtestTicker: document.querySelector("#backtestTicker"),
  backtestHorizon: document.querySelector("#backtestHorizon"),
  cnReviewDate: document.querySelector("#cnReviewDate"),
  loadCnReviewDate: document.querySelector("#loadCnReviewDate"),
  refreshCnReview: document.querySelector("#refreshCnReview"),
  cnReviewHeadline: document.querySelector("#cnReviewHeadline"),
  cnReviewMeta: document.querySelector("#cnReviewMeta"),
  cnStrategyRows: document.querySelector("#cnStrategyRows"),
  cnIndexGrid: document.querySelector("#cnIndexGrid"),
  cnThemeGrid: document.querySelector("#cnThemeGrid"),
  cnPlaybook: document.querySelector("#cnPlaybook"),
  cnLeaderRows: document.querySelector("#cnLeaderRows"),
  cnActiveRows: document.querySelector("#cnActiveRows"),
  cnDataGaps: document.querySelector("#cnDataGaps"),
  researchReportFiles: document.querySelector("#researchReportFiles"),
  uploadResearchReports: document.querySelector("#uploadResearchReports"),
  importResearchReports: document.querySelector("#importResearchReports"),
  runResearchSelection: document.querySelector("#runResearchSelection"),
  runResearchAiSelection: document.querySelector("#runResearchAiSelection"),
  refreshResearchSelection: document.querySelector("#refreshResearchSelection"),
  researchSelectionHeadline: document.querySelector("#researchSelectionHeadline"),
  researchSelectionMeta: document.querySelector("#researchSelectionMeta"),
  researchCandidateRows: document.querySelector("#researchCandidateRows"),
  researchReportRows: document.querySelector("#researchReportRows"),
  researchThemeGrid: document.querySelector("#researchThemeGrid"),
  screenshotStockImages: document.querySelector("#screenshotStockImages"),
  screenshotStockText: document.querySelector("#screenshotStockText"),
  analyzeScreenshotStocks: document.querySelector("#analyzeScreenshotStocks"),
  screenshotStockHeadline: document.querySelector("#screenshotStockHeadline"),
  screenshotStockMeta: document.querySelector("#screenshotStockMeta"),
  screenshotThemeGrid: document.querySelector("#screenshotThemeGrid"),
  screenshotStockSearch: document.querySelector("#screenshotStockSearch"),
  screenshotStockPageSize: document.querySelector("#screenshotStockPageSize"),
  screenshotStockPageInfo: document.querySelector("#screenshotStockPageInfo"),
  screenshotStockPrev: document.querySelector("#screenshotStockPrev"),
  screenshotStockNext: document.querySelector("#screenshotStockNext"),
  exportScreenshotStocks: document.querySelector("#exportScreenshotStocks"),
  screenshotStockRows: document.querySelector("#screenshotStockRows"),
  screenshotOcrStatus: document.querySelector("#screenshotOcrStatus"),
  screenshotAgentQuestion: document.querySelector("#screenshotAgentQuestion"),
  screenshotAgentAsk: document.querySelector("#screenshotAgentAsk"),
  screenshotAgentSummary: document.querySelector("#screenshotAgentSummary"),
  screenshotAgentLeaders: document.querySelector("#screenshotAgentLeaders"),
  screenshotAgentAnswer: document.querySelector("#screenshotAgentAnswer"),
  stockPoolSearch: document.querySelector("#stockPoolSearch"),
  stockPoolRefresh: document.querySelector("#stockPoolRefresh"),
  stockPoolExport: document.querySelector("#stockPoolExport"),
  stockPoolForm: document.querySelector("#stockPoolForm"),
  stockPoolRows: document.querySelector("#stockPoolRows"),
  stockPoolStatus: document.querySelector("#stockPoolStatus"),
  atrForm: document.querySelector("#atrForm"),
  atrHeadline: document.querySelector("#atrHeadline"),
  atrMetrics: document.querySelector("#atrMetrics"),
  atrTradeRows: document.querySelector("#atrTradeRows"),
  atrBarRows: document.querySelector("#atrBarRows")
};

function ensureResearchSelectionUiClean() {
  if (!document.querySelector('[data-view="researchSelection"]')) {
    const cnButton = document.querySelector('[data-view="cnReview"]');
    cnButton?.insertAdjacentHTML("afterend", `<button class="nav-button" data-view="researchSelection">研报选股</button>`);
  }
  if (!document.querySelector("#researchSelectionView")) {
    const framework = document.querySelector("#frameworkView");
    framework?.insertAdjacentHTML("beforebegin", `
      <section id="researchSelectionView" class="view">
        <section class="cn-review-hero">
          <div>
            <p class="eyebrow">Research Driven Selection</p>
            <h3>研报驱动选股</h3>
            <p id="researchSelectionHeadline">等待导入研报并运行分析。</p>
          </div>
          <div class="cn-review-actions">
            <input id="researchReportFiles" type="file" accept="application/pdf,.pdf" multiple />
            <button id="uploadResearchReports" class="primary" type="button">上传PDF</button>
            <button id="importResearchReports" class="secondary" type="button">导入目录</button>
            <button id="runResearchSelection" class="secondary" type="button">运行分析</button>
            <button id="runResearchAiSelection" class="primary" type="button" title="发送压缩后的研报片段到 DeepSeek API 做结构化拆解">DeepSeek AI分析</button>
            <button id="refreshResearchSelection" class="secondary" type="button">刷新结果</button>
          </div>
        </section>
        <div id="researchSelectionMeta" class="cn-review-meta"></div>
        <section class="cn-strategy-panel">
          <div class="section-head">
            <div>
              <p class="eyebrow">Four Layer Logic</p>
              <h3>主线 + 涨价逻辑 + 壁垒 + 技术确认</h3>
            </div>
            <span>先并行验证，不替换现有A股策略榜</span>
          </div>
          <div class="strategy-table-wrap">
            <table class="strategy-table">
              <thead>
                <tr>
                  <th>排名</th><th>公司</th><th>代码</th><th>主线</th><th>行业</th><th>环节</th>
                  <th>总分</th><th>主线</th><th>涨价</th><th>壁垒</th><th>证据</th><th>技术</th><th>可交易</th>
                </tr>
              </thead>
              <tbody id="researchCandidateRows"></tbody>
            </table>
          </div>
        </section>
        <div class="cn-review-tables">
          <section class="form-card">
            <h3>研报库</h3>
            <div class="table-frame compact-frame">
              <table class="history-table">
                <thead><tr><th>文件</th><th>标题</th><th>状态</th><th>文字数</th><th>上传时间</th></tr></thead>
                <tbody id="researchReportRows"></tbody>
              </table>
            </div>
          </section>
          <section class="form-card">
            <h3>主线共识</h3>
            <div id="researchThemeGrid" class="cn-theme-grid"></div>
          </section>
        </div>
      </section>
    `);
  }
}

function ensureResearchBriefUi() {
  if (!document.querySelector('[data-view="researchBrief"]')) {
    const researchButton = document.querySelector('[data-view="researchSelection"]') || document.querySelector('[data-view="research"]');
    researchButton?.insertAdjacentHTML("afterend", `<button class="nav-button" data-view="researchBrief">主线内参</button>`);
  }
  if (!document.querySelector('[data-view="stockReview"]')) {
    const briefButton = document.querySelector('[data-view="researchBrief"]');
    briefButton?.insertAdjacentHTML("afterend", `<button class="nav-button" data-view="stockReview">联合复盘</button>`);
  }
  if (!document.querySelector("#researchBriefView")) {
    const framework = document.querySelector("#frameworkView");
    framework?.insertAdjacentHTML("beforebegin", `
      <section id="researchBriefView" class="view">
        <div class="brief-shell">
          <section class="brief-hero">
            <div>
              <p class="eyebrow">Datayes Hot Research Brief</p>
              <h3>绝参小作文内参</h3>
              <p id="briefSubtitle">程序化读取研报库，生成热门主线、涨价逻辑和产业链卡位。</p>
            </div>
            <div class="brief-actions">
              <input id="datayesKeywords" placeholder="PCB MLCC 六氟化钨 CPO 液冷" />
              <button id="runDatayesHotReports" class="primary" type="button">自动抓取并入库</button>
              <button id="refreshResearchBrief" class="secondary" type="button">刷新内参</button>
            </div>
          </section>
          <div id="briefMetricGrid" class="brief-metrics"></div>
          <section id="datayesCollectorPanel" class="collector-panel">
            <div>
              <strong>Python HTTP 研报采集器</strong>
              <p>服务端直接搜索萝卜投研、下载 PDF、提取正文并写入 MySQL，不使用浏览器脚本。</p>
            </div>
            <div class="collector-controls">
              <span>鉴权读取服务器环境变量 DATAYES_COOKIE；关键词、时间窗口和热度筛选由采集器处理。</span>
            </div>
          </section>
          <section id="briefAlert" class="brief-alert"></section>
          <section class="brief-block brief-orange">
            <div class="brief-block-head">
              <strong>🔥 热门主线时间线</strong>
              <span>五日新增研报全景</span>
            </div>
            <div id="briefTimeline" class="brief-timeline"></div>
          </section>
          <section class="brief-block brief-blue">
            <div class="brief-block-head">
              <strong>🔎 行业研报热榜</strong>
              <span>按时间和热度综合排序</span>
            </div>
            <div id="briefHotReports" class="brief-report-list"></div>
          </section>
          <section class="brief-block brief-crawler">
            <div class="brief-block-head">
              <strong>研报获取中枢</strong>
              <span>来源、爬虫、入库、分析链路</span>
            </div>
            <div id="briefReportAcquisition"></div>
          </section>
          <section class="brief-market">
            <h3>方向市场结构</h3>
            <div id="briefMarketStructure" class="brief-market-list"></div>
          </section>
          <section id="briefChainSections" class="brief-chain"></section>
        </div>
      </section>
    `);
  }
  enhanceResearchBriefUi();
  if (!document.querySelector("#stockReviewView")) {
    const framework = document.querySelector("#frameworkView");
    framework?.insertAdjacentHTML("beforebegin", `
      <section id="stockReviewView" class="view">
        <div class="stock-review-shell">
          <section class="stock-review-hero">
            <div>
              <p class="eyebrow">Joint Research Review</p>
              <h3 id="stockReviewTitle">联合投研复盘</h3>
              <p id="stockReviewSubtitle">输入2-5只股票，自动汇总研报证据、产业链卡位和交易验证。</p>
            </div>
            <div class="stock-review-actions">
              <input id="stockReviewCodes" value="002937.SZ 603269.SH 003018.SZ" placeholder="002937.SZ 603269.SH 003018.SZ" />
              <button id="generateStockReview" class="primary" type="button">生成复盘</button>
            </div>
          </section>
          <div id="stockReviewCards" class="stock-card-grid"></div>
          <section class="stock-review-section">
            <h3>一、产业链卡位</h3>
            <div id="stockReviewChain" class="stock-chain-flow"></div>
          </section>
          <section class="stock-review-section">
            <h3>二、核心对比</h3>
            <div class="table-frame compact-frame">
              <table class="history-table stock-comparison-table">
                <thead><tr><th>股票</th><th>产品/行业</th><th>主线位置</th><th>核心逻辑</th><th>交易确认</th><th>证据</th><th>评分</th></tr></thead>
                <tbody id="stockReviewComparison"></tbody>
              </table>
            </div>
          </section>
          <section class="stock-review-section">
            <h3 id="stockReviewFocusTitle">三、重点拆解</h3>
            <div id="stockReviewFocus" class="stock-focus-card"></div>
          </section>
          <section class="stock-review-section">
            <h3>四、涨停溯源 · 五问五答</h3>
            <div id="stockReviewQna" class="stock-qna-table"></div>
          </section>
          <section class="stock-review-section">
            <h3>五、操作优先级</h3>
            <div id="stockReviewPriority" class="stock-priority-list"></div>
          </section>
          <section class="stock-risk-box">
            <h3>⚠ 共同风险</h3>
            <ol id="stockReviewRisks"></ol>
          </section>
        </div>
      </section>
    `);
  }
}

function enhanceResearchBriefUi() {
  const view = document.querySelector("#researchBriefView .brief-shell");
  if (!view || view.dataset.enhanced === "1") return;
  view.dataset.enhanced = "1";
  view.innerHTML = `
    <section class="brief-hero">
      <div>
        <p class="eyebrow">Datayes Hot Research Brief</p>
        <h3>绝参小作文内参</h3>
        <p id="briefSubtitle">读取研报库、Tushare 与同花顺题材，生成主线、证据卡片和产业链追踪。</p>
      </div>
      <div class="brief-actions">
        <input id="datayesKeywords" placeholder="PCB MLCC 六氟磷酸锂 CPO 液冷" />
        <button id="runDatayesHotReports" class="primary" type="button">自动抓取并入库</button>
        <button id="generateAiResearchBrief" class="primary" type="button">生成AI内参</button>
        <button id="refreshResearchBrief" class="secondary" type="button">查看最新</button>
      </div>
    </section>
    <section class="brief-history-panel">
      <div class="brief-history-controls">
        <label>内参日期 <input id="researchBriefDate" type="date" /></label>
        <button id="loadResearchBriefHistory" class="secondary" type="button">按日期查询</button>
      </div>
      <div id="researchBriefHistoryList" class="brief-history-list"></div>
    </section>
    <div id="briefMetricGrid" class="brief-metrics"></div>
    <section id="datayesCollectorPanel" class="collector-panel">
      <div>
        <strong>Python HTTP 研报采集器</strong>
        <p>服务端直接搜索萝卜投研、下载 PDF、提取正文并写入 MySQL，不使用浏览器脚本。</p>
      </div>
      <div class="collector-controls">
        <span>鉴权读取服务器环境变量 DATAYES_COOKIE；关键词、时间窗口和热度筛选由采集器处理。</span>
      </div>
    </section>
    <section id="briefAlert" class="brief-alert"></section>
    <section id="briefAiSections" class="brief-ai-sections"></section>
    <section class="brief-block brief-orange">
      <div class="brief-block-head">
        <strong>热门主线时间线</strong>
        <span>研报与候选股规则聚合</span>
      </div>
      <div id="briefTimeline" class="brief-timeline"></div>
    </section>
    <section class="brief-block brief-blue">
      <div class="brief-block-head">
        <strong>行业研报热榜</strong>
        <span>按时间和热度综合排序</span>
      </div>
      <div id="briefHotReports" class="brief-report-list"></div>
    </section>
    <section class="brief-block brief-crawler">
      <div class="brief-block-head">
        <strong>研报获取中枢</strong>
        <span>来源、爬虫、入库、分析链路</span>
      </div>
      <div id="briefReportAcquisition"></div>
    </section>
    <section class="brief-market">
      <h3>方向市场结构</h3>
      <div id="briefMarketStructure" class="brief-market-list"></div>
    </section>
    <section id="briefChainSections" class="brief-chain"></section>
  `;
  document.querySelector("#researchBriefDate").value = selectedResearchBriefDate;
  document.querySelector("#runDatayesHotReports")?.addEventListener("click", runDatayesHotReportsV2);
  document.querySelector("#generateAiResearchBrief")?.addEventListener("click", generateAiResearchBrief);
  document.querySelector("#refreshResearchBrief")?.addEventListener("click", () => loadResearchBriefV2());
  document.querySelector("#loadResearchBriefHistory")?.addEventListener("click", () => loadResearchBriefHistory());
  document.querySelector("#researchBriefDate")?.addEventListener("change", (event) => {
    selectedResearchBriefDate = event.target.value || new Date().toISOString().slice(0, 10);
    loadResearchBriefHistory({ silent: true });
  });
}

function ensureScreenshotStockUi() {
  if (!document.querySelector('[data-view="screenshotStocks"]')) {
    const stockReviewButton = document.querySelector('[data-view="stockReview"]') || document.querySelector('[data-view="researchBrief"]');
    stockReviewButton?.insertAdjacentHTML("afterend", `<button class="nav-button" data-view="screenshotStocks">截图选股</button>`);
  }
  if (!document.querySelector("#screenshotStocksView")) {
    const framework = document.querySelector("#frameworkView");
    framework?.insertAdjacentHTML("beforebegin", `
      <section id="screenshotStocksView" class="view">
        <div class="screenshot-stock-shell">
          <section class="screenshot-stock-hero">
            <div>
              <p class="eyebrow">Screenshot Stock Basket</p>
              <h3>截图股票池分析</h3>
              <p id="screenshotStockHeadline">上传截图或手工输入股票代码/名称，用 Tushare 拉取行情和基础数据，自动拆题材、板块、产业链和炒作逻辑。</p>
            </div>
            <div class="screenshot-stock-actions">
              <input id="screenshotStockImages" type="file" accept="image/*" multiple />
              <button id="analyzeScreenshotStocks" class="primary" type="button">分析截图股票池</button>
            </div>
          </section>
          <section class="screenshot-input-panel">
            <div>
              <strong>手工输入 / OCR修正</strong>
              <p>可直接输入股票名称、6位代码或完整代码；也可粘贴图片 OCR 文本。会和上传图片识别结果合并分析。</p>
            </div>
            <textarea id="screenshotStockText" placeholder="例如：江南新材 中英科技 有研硅，或 603124 300936 688432.SH"></textarea>
          </section>
          <div id="screenshotStockMeta" class="cn-review-meta"></div>
          <section id="screenshotOcrStatus" class="brief-alert"></section>
          <section class="stock-review-section">
            <div class="section-head">
              <div>
                <p class="eyebrow">Theme Buckets</p>
                <h3>一、按题材分类</h3>
              </div>
              <span>同题材看扩散，跨题材看资金轮动</span>
            </div>
            <div id="screenshotThemeGrid" class="screenshot-theme-grid"></div>
          </section>
          <section class="screenshot-agent-panel">
            <div class="section-head">
              <div>
                <p class="eyebrow">TradingAgents-style Q&A</p>
                <h3>AI总结 / 问答 / 龙头检索</h3>
              </div>
              <span>DeepSeek + 当前股票池 + 按需 Tushare 全市场候选</span>
            </div>
            <div class="screenshot-agent-controls">
              <textarea id="screenshotAgentQuestion" placeholder="例如：总结当前股票池；半导体板块谁更像龙头？找这些题材里成交额和市值最强的股票。"></textarea>
              <div>
                <button id="screenshotAgentSummary" class="secondary" type="button">总结股票池</button>
                <button id="screenshotAgentLeaders" class="secondary" type="button">找题材/板块龙头</button>
                <button id="screenshotAgentAsk" class="primary" type="button">提问</button>
              </div>
            </div>
            <div id="screenshotAgentAnswer" class="screenshot-agent-answer"></div>
          </section>
          <section class="stock-review-section">
            <div class="section-head">
              <div>
                <p class="eyebrow">Stock Details</p>
                <h3>二、板块 · 产业链 · 炒作逻辑 · 走势数据</h3>
              </div>
              <span>Tushare daily / daily_basic / 同花顺ths_member</span>
            </div>
            <div class="table-frame">
              <div class="screenshot-stock-tools">
                <label class="search">
                  <span>⌕</span>
                  <input id="screenshotStockSearch" type="search" placeholder="搜索代码 / 名称 / 题材 / 板块 / 产业链" />
                </label>
                <label>
                  <span>每页</span>
                  <select id="screenshotStockPageSize">
                    <option value="20">20</option>
                    <option value="50">50</option>
                    <option value="100">100</option>
                  </select>
                </label>
                <button id="screenshotStockPrev" class="secondary" type="button">上一页</button>
                <span id="screenshotStockPageInfo">0 / 0</span>
                <button id="screenshotStockNext" class="secondary" type="button">下一页</button>
                <button id="exportScreenshotStocks" class="secondary" type="button">导出Excel</button>
              </div>
              <table class="screenshot-stock-table">
                <thead>
                  <tr>
                    <th>股票</th><th>题材</th><th>板块</th><th>产业链逻辑</th><th>炒作逻辑</th>
                    <th>走势</th><th>基础数据</th>
                  </tr>
                </thead>
                <tbody id="screenshotStockRows"></tbody>
              </table>
            </div>
          </section>
        </div>
      </section>
    `);
  }
}

function ensureStockPoolUi() {
  if (!document.querySelector('[data-view="stockPool"]')) {
    const screenshotButton = document.querySelector('[data-view="screenshotStocks"]') || document.querySelector('[data-view="stockReview"]');
    screenshotButton?.insertAdjacentHTML("afterend", `<button class="nav-button" data-view="stockPool">股票池库</button>`);
  }
  if (!document.querySelector("#stockPoolView")) {
    const framework = document.querySelector("#frameworkView");
    framework?.insertAdjacentHTML("beforebegin", `
      <section id="stockPoolView" class="view">
        <div class="stock-pool-shell">
          <section class="screenshot-stock-hero">
            <div>
              <p class="eyebrow">Saved A-share Pool</p>
              <h3>股票池库</h3>
              <p>截图选股分析成功后会自动保存股票代码；这里可以手工新增、搜索、编辑标签/备注和删除。</p>
            </div>
            <div class="stock-pool-actions">
              <label class="search">
                <span>⌕</span>
                <input id="stockPoolSearch" type="search" placeholder="搜索代码 / 名称 / 题材 / 标签 / 备注" />
              </label>
              <button id="stockPoolRefresh" class="secondary" type="button">刷新</button>
              <button id="stockPoolExport" class="secondary" type="button">导出Excel</button>
            </div>
          </section>
          <form id="stockPoolForm" class="stock-pool-form">
            <input name="tsCode" placeholder="603124.SH" required />
            <input name="name" placeholder="股票名称" />
            <input name="theme" placeholder="题材" />
            <input name="sector" placeholder="板块" />
            <input name="tags" placeholder="标签，如 铜/半导体材料" />
            <input name="note" placeholder="备注" />
            <button class="primary" type="submit">新增 / 保存</button>
          </form>
          <div id="stockPoolStatus" class="small"></div>
          <div class="table-frame">
            <table class="history-table stock-pool-table">
              <thead>
                <tr>
                  <th>代码</th><th>名称</th><th>题材</th><th>板块</th><th>标签</th><th>备注</th><th>更新时间</th><th>操作</th>
                </tr>
              </thead>
              <tbody id="stockPoolRows"></tbody>
            </table>
          </div>
        </div>
      </section>
    `);
  }
}

function ensureAtrToolUi() {
  if (!document.querySelector('[data-view="atrTool"]')) {
    const poolButton = document.querySelector('[data-view="stockPool"]') || document.querySelector('[data-view="screenshotStocks"]');
    poolButton?.insertAdjacentHTML("afterend", `<button class="nav-button" data-view="atrTool">ATR止盈止损</button>`);
  }
  if (!document.querySelector("#atrToolView")) {
    const framework = document.querySelector("#frameworkView");
    framework?.insertAdjacentHTML("beforebegin", `
      <section id="atrToolView" class="view">
        <div class="atr-tool-shell">
          <section class="atr-hero">
            <div>
              <p class="eyebrow">ATR Trailing Stop</p>
              <h3>ATR移动止损止盈</h3>
              <p id="atrHeadline">输入股票代码或名称，从 Tushare 拉取日K/分钟K，生成买点、移动止损和止盈计划。</p>
            </div>
            <div class="atr-hero-badges">
              <span>突破买点</span>
              <span>ATR移动止损</span>
              <span>R倍数止盈</span>
            </div>
          </section>
          <section class="atr-workbench">
            <form id="atrForm" class="atr-form">
              <div class="atr-form-group primary-group">
                <strong>标的与周期</strong>
                <label>
                  <span>股票</span>
                  <input name="query" placeholder="603124.SH 或 江南新材" required />
                  <small>输入完整代码、6位代码或股票名称。</small>
                </label>
                <label>
                  <span>K线周期</span>
                  <select name="timeframe">
                    <option value="day">日K</option>
                    <option value="60min">60分钟</option>
                    <option value="30min">30分钟</option>
                    <option value="15min">15分钟</option>
                    <option value="5min">5分钟</option>
                    <option value="1min">1分钟</option>
                  </select>
                  <small>日K适合波段，分钟K适合短线。</small>
                </label>
                <label>
                  <span>K线数量</span>
                  <input name="bars" type="number" value="240" min="80" max="1000" />
                  <small>样本越多，均线和历史信号越稳定。</small>
                </label>
              </div>
              <div class="atr-form-group">
                <strong>风控参数</strong>
                <label>
                  <span>ATR周期</span>
                  <input name="atrPeriod" type="number" value="14" min="2" max="60" />
                  <small>平均真实波幅周期，常用14。</small>
                </label>
                <label>
                  <span>ATR倍数</span>
                  <input name="atrMultiplier" type="number" value="3" min="0.5" max="10" step="0.1" />
                  <small>止损宽度，越大越能容忍波动。</small>
                </label>
                <label>
                  <span>突破窗口</span>
                  <input name="breakoutWindow" type="number" value="20" min="5" max="120" />
                  <small>买点为突破过去N根K线高点。</small>
                </label>
                <label>
                  <span>止盈R倍数</span>
                  <input name="takeProfitR" type="number" value="2" min="0.5" max="10" step="0.1" />
                  <small>按初始风险倍数止盈，2表示2R。</small>
                </label>
              </div>
              <button class="primary" type="submit">生成买卖点</button>
            </form>
            <div class="atr-empty-state">
              <strong>输出内容</strong>
              <p>生成后会显示当前动作、观察买点、建议止损、建议止盈、历史信号和最近K线指标。</p>
            </div>
          </section>
          <div id="atrMetrics" class="atr-metrics"></div>
          <div class="atr-tables">
            <section class="form-card">
              <h3>历史买卖点</h3>
              <div class="table-frame compact-frame">
                <table class="history-table">
                  <thead><tr><th>时间</th><th>类型</th><th>价格</th><th>原因</th><th>止损</th><th>止盈/收益</th></tr></thead>
                  <tbody id="atrTradeRows"></tbody>
                </table>
              </div>
            </section>
            <section class="form-card">
              <h3>最近K线指标</h3>
              <div class="table-frame compact-frame">
                <table class="history-table">
                  <thead><tr><th>时间</th><th>收盘</th><th>ATR</th><th>MA快</th><th>MA慢</th><th>TR</th></tr></thead>
                  <tbody id="atrBarRows"></tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      </section>
    `);
  }
}

const featuredPoolData = {
  date: "2026年7月1日（周三）",
  stats: [
    ["4112.45", "上证指数", "red"],
    ["16119.77", "深证成指", "green"],
    ["4260.73", "创业板指", "green"],
    ["2153.04", "科创50", "green"],
    ["+1.10%", "平均涨幅", "red"],
    ["3.66万亿", "两市成交额", "ink"],
    ["73只", "涨停家数", "red"]
  ],
  tracks: [
    { title: "主线1：机器人&人形机器人", tone: "blue", text: "减速器、丝杠、传感器、控制系统继续扩散，资金偏好有业绩兑现或稀缺卡位的细分环节。" },
    { title: "主线2：先进封装/半导体材料", tone: "green", text: "光刻胶、电子气体、封装基板、MLCC 等方向共振，偏向国产替代和 AI 算力链补短板。" },
    { title: "主线3：芯片/半导体设备", tone: "purple", text: "设备、零部件、EDA 与材料联动，强度来自政策预期、订单验证和板块容量。" }
  ],
  groups: [
    {
      title: "电子气体/晶圆/湿电子化学品",
      items: [
        { code: "688548", name: "广钢气体", price: "55.00", change: "+5.56%", tags: ["电子气体", "先进封装", "国产替代"], note: "大宗气体与特气平台，受益半导体扩产和国产供应链导入。" },
        { code: "603078", name: "江化微", price: "52.66", change: "+4.41%", tags: ["湿电子化学品", "光刻胶配套"], note: "湿电子化学品核心供应商，订单弹性与国产替代逻辑清晰。" },
        { code: "601678", name: "滨化股份", price: "7.08", change: "+4.67%", tags: ["环氧丙烷", "电子材料"], note: "化工基础材料与电子材料预期叠加，适合跟踪放量持续性。" },
        { code: "605020", name: "永和股份", price: "43.28", change: "+4.81%", tags: ["氟化工", "制冷剂", "含氟材料"], note: "氟化工景气和电子级材料延伸带来估值修复。" },
        { code: "300596", name: "利安隆", price: "54.30", change: "+3.18%", tags: ["高分子材料", "光稳定剂"], note: "材料平台型公司，关注新材料订单和利润率拐点。" }
      ]
    },
    {
      title: "半导体设备/材料",
      items: [
        { code: "300480", name: "光力科技", price: "44.49", change: "+5.17%", tags: ["切割设备", "半导体设备"], note: "设备国产化与先进封装切割需求共振，趋势弹性较高。" },
        { code: "603061", name: "金海通", price: "52.10", change: "+4.11%", tags: ["测试分选机", "封测设备"], note: "封测设备细分卡位，受益国产替代和先进封装扩产。" },
        { code: "603678", name: "火炬电子", price: "87.50", change: "+5.46%", tags: ["MLCC", "军工电子"], note: "MLCC 与高可靠电子元件，兼具军工和半导体景气线索。" },
        { code: "301095", name: "广立微", price: "123.21", change: "+4.48%", tags: ["EDA", "良率提升"], note: "EDA 与良率管理稀缺标的，产业链卡位辨识度高。" }
      ]
    },
    {
      title: "面板/消费电子/显示",
      items: [
        { code: "600707", name: "联瑞新材", price: "17.66", change: "+4.66%", tags: ["硅微粉", "封装材料"], note: "先进封装填料方向，关注 AI 封装材料需求验证。" },
        { code: "300323", name: "中航电测", price: "22.14", change: "+8.56%", tags: ["传感器", "军工电子"], note: "传感器与军工资产预期，适合作为高弹性观察位。" }
      ]
    },
    {
      title: "面板/阻力方向",
      items: [
        { code: "601178", name: "时代电气", price: "103.43", change: "+10.00%", tags: ["功率半导体", "轨交"], note: "IGBT 与轨交装备双主线，强度来自业绩和行业景气共振。" },
        { code: "603950", name: "长源东谷", price: "87.01", change: "+4.14%", tags: ["汽车零部件", "新能源车"], note: "新能源车链条修复，适合观察成交额能否继续放大。" },
        { code: "002025", name: "航天电器", price: "88.20", change: "+5.25%", tags: ["军工连接器", "电子元件"], note: "军工电子核心资产，强势时通常具备板块锚定作用。" },
        { code: "603010", name: "万盛股份", price: "18.94", change: "+4.87%", tags: ["阻燃剂", "功能材料"], note: "化工材料修复线，关注价格周期与下游需求。" },
        { code: "301099", name: "雅创电子", price: "108.00", change: "+4.71%", tags: ["汽车电子", "分销"], note: "汽车电子景气与国产芯片分销逻辑，弹性偏交易型。" },
        { code: "300643", name: "万通智控", price: "118.58", change: "+4.21%", tags: ["传感器", "汽车电子"], note: "智能胎压和传感器方向，观察机器人传感器映射。" },
        { code: "300821", name: "东岳硅材", price: "81.41", change: "+7.09%", tags: ["有机硅", "材料"], note: "有机硅涨价预期驱动，适合跟踪商品价格和库存。" }
      ]
    }
  ],
  logic: [
    ["机器人执行器/传感器", "减速器、丝杠、传感器和控制系统形成强扩散，资金从整机向核心零部件切换，重点看订单和量产节奏。"],
    ["MLCC/高端被动元件", "AI 服务器、汽车电子和军工电子同时拉动高可靠元件，火炬电子等标的具备板块辨识度。"],
    ["半导体设备材料", "电子气体、湿电子化学品、EDA、封测设备构成国产替代链条，重点验证客户导入和毛利率。"],
    ["面板/消费电子/显示", "OLED、MiniLED、MicroLED 和消费电子复苏线索出现，强弱取决于终端需求和价格修复。"]
  ]
};

function ensureFeaturedPoolUi() {
  if (!document.querySelector('[data-view="featuredPool"]')) {
    const cnButton = document.querySelector('[data-view="cnReview"]');
    cnButton?.insertAdjacentHTML("afterend", `<button class="nav-button" data-view="featuredPool">精选池</button>`);
  }
  if (!document.querySelector("#featuredPoolView")) {
    const framework = document.querySelector("#frameworkView");
    framework?.insertAdjacentHTML("beforebegin", `
      <section id="featuredPoolView" class="view">
        <div class="featured-shell">
          <section class="featured-hero">
            <div>
              <p class="eyebrow">精选筛选池</p>
              <h3>精选筛选池</h3>
              <p>市场指数 · 7月1日（周三） · A股 · 产业链精选观察</p>
            </div>
            <div class="featured-controls">
              <input id="featuredSearch" type="search" placeholder="搜索股票/代码/题材" />
              <select id="featuredGroup">
                <option value="">全部板块</option>
                ${featuredPoolData.groups.map((group) => `<option value="${escapeHtmlAttr(group.title)}">${escapeHtmlText(group.title)}</option>`).join("")}
              </select>
            </div>
          </section>
          <section class="featured-section">
            <h3>1. 今日行情复盘与入选逻辑 - ${featuredPoolData.date}</h3>
            <div class="featured-stat-grid">
              ${featuredPoolData.stats.map(([value, label, tone]) => `<article class="${tone}"><strong>${value}</strong><span>${label}</span></article>`).join("")}
            </div>
            <div class="featured-note blue"><strong>大盘概况：</strong>指数延续放量上攻，成交额维持高位，科技成长与半导体材料链条承接资金，涨停数量显示情绪活跃。</div>
            <div class="featured-note red"><strong>核心筛选思路：</strong>优先选择“主题强、成交放量、产业链位置清晰、短线有验证点”的公司，避开纯情绪和缺乏流动性的标的。</div>
            <div class="featured-note green"><strong>明日跟踪：</strong>观察半导体材料、机器人执行器、MLCC、面板显示能否继续共振，若分歧后仍能回流，关注龙头与补涨切换。</div>
            <div class="featured-track-grid">
              ${featuredPoolData.tracks.map((track) => `<article class="${track.tone}"><strong>${escapeHtmlText(track.title)}</strong><p>${escapeHtmlText(track.text)}</p></article>`).join("")}
            </div>
            <div class="featured-blackboard">
              <strong>确认逻辑后的操作框架</strong>
              <p>只跟踪成交额有效放大、板块内有联动、次日不破关键均线的个股；若高开低走且板块掉队，降低优先级。</p>
            </div>
          </section>
          <section class="featured-section">
            <h3>2. 板块分类梳理（18只标的）</h3>
            <div id="featuredCards"></div>
          </section>
          <section class="featured-section">
            <h3>3. 概念 - 逻辑深度挖掘</h3>
            <div class="featured-insight">7月最大变化是资金从宽泛主题转向“有产业链环节、有订单线索、有价格验证”的细分方向。半导体材料、机器人零部件、MLCC 和显示材料，是本页关注池的四条主线。</div>
            <div class="featured-logic-list">
              ${featuredPoolData.logic.map(([title, text], index) => `<article><b>0${index + 1} ${escapeHtmlText(title)}</b><p>${escapeHtmlText(text)}</p></article>`).join("")}
            </div>
          </section>
          <section class="featured-section">
            <h3>4. 精选池深度点评（5强 + A股）</h3>
            <div id="featuredDeepList" class="featured-deep-list"></div>
          </section>
        </div>
      </section>
    `);
  }
  document.querySelector("#featuredSearch")?.addEventListener("input", renderFeaturedPool);
  document.querySelector("#featuredGroup")?.addEventListener("change", renderFeaturedPool);
  renderFeaturedPool();
}

function renderFeaturedPool() {
  const cardTarget = document.querySelector("#featuredCards");
  const deepTarget = document.querySelector("#featuredDeepList");
  if (!cardTarget || !deepTarget) return;
  const query = String(document.querySelector("#featuredSearch")?.value || "").trim().toLowerCase();
  const selectedGroup = document.querySelector("#featuredGroup")?.value || "";
  const groups = featuredPoolData.groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const text = `${group.title} ${item.code} ${item.name} ${item.tags.join(" ")} ${item.note}`.toLowerCase();
        return (!selectedGroup || group.title === selectedGroup) && (!query || text.includes(query));
      })
    }))
    .filter((group) => group.items.length);
  cardTarget.innerHTML = groups.length
    ? groups.map((group) => `
      <section class="featured-group">
        <h4>${escapeHtmlText(group.title)}</h4>
        <div class="featured-card-grid">
          ${group.items.map((item) => renderFeaturedStockCard(item, group.title)).join("")}
        </div>
      </section>
    `).join("")
    : `<p class="muted">没有匹配的股票。</p>`;
  const deepItems = groups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.title }))).slice(0, 8);
  deepTarget.innerHTML = deepItems.map((item) => `
    <article>
      <header><strong>${escapeHtmlText(item.name)}（${escapeHtmlText(item.code)}）</strong><span>${escapeHtmlText(item.price)} · ${escapeHtmlText(item.change)}</span></header>
      <p><b>核心逻辑：</b>${escapeHtmlText(item.note)}</p>
      <p><b>板块位置：</b>${escapeHtmlText(item.group)} · ${item.tags.map((tag) => `<em>${escapeHtmlText(tag)}</em>`).join("")}</p>
      <p><b>次日验证：</b>放量不破当日实体中位，且同板块至少有2只股票继续走强，才视为有效跟踪。</p>
    </article>
  `).join("");
}

function renderFeaturedStockCard(item, groupTitle) {
  return `
    <article class="featured-stock-card">
      <div><strong>${escapeHtmlText(item.name)} ${escapeHtmlText(item.code)}</strong><span>${escapeHtmlText(item.price)} ${escapeHtmlText(item.change)}</span></div>
      <p>${escapeHtmlText(item.note)}</p>
      <small>${escapeHtmlText(groupTitle)}</small>
      <footer>${item.tags.map((tag) => `<em>${escapeHtmlText(tag)}</em>`).join("")}</footer>
    </article>
  `;
}

function ensureInfoRadarUi() {
  if (!document.querySelector('[data-view="infoRadar"]')) {
    const briefButton = document.querySelector('[data-view="researchBrief"]');
    briefButton?.insertAdjacentHTML("afterend", `<button class="nav-button" data-view="infoRadar">信息雷达</button>`);
  }
  if (document.querySelector("#infoRadarView")) return;
  const framework = document.querySelector("#frameworkView");
  framework?.insertAdjacentHTML("beforebegin", `
    <section id="infoRadarView" class="view info-radar-view">
      <div class="info-radar-shell">
        <header class="info-radar-header">
          <div>
            <p class="eyebrow">Market Intelligence Radar</p>
            <h3>全球科技信息雷达</h3>
            <p>追踪公司原始发布、论文与技术社区信号，所有事实保留来源、时间和原文链接。</p>
          </div>
          <div class="info-radar-header-actions">
            <span id="infoRadarRunStatus">尚未读取采集状态</span>
            <button id="infoRadarTranslate" class="secondary" type="button">补全翻译</button>
            <button id="infoRadarCollect" class="primary" type="button">立即采集</button>
          </div>
        </header>

        <section id="infoRadarMetrics" class="info-radar-metrics"></section>

        <div class="info-radar-workbench">
          <aside class="info-radar-filters">
            <div class="info-radar-panel-head"><strong>检索条件</strong><button id="infoRadarReset" class="secondary" type="button">重置</button></div>
            <label>全文搜索<input id="infoRadarSearch" type="search" placeholder="公司、技术、题材或关键词" /></label>
            <label>日期<input id="infoRadarDate" type="date" /></label>
            <label>信源等级
              <select id="infoRadarTier"><option value="">全部等级</option><option value="A">A 原始信源</option><option value="B">B 专业资料</option><option value="C">C 社区线索</option></select>
            </label>
            <label>信息类型
              <select id="infoRadarCategory"><option value="">全部类型</option><option value="company">公司发布</option><option value="paper">论文</option><option value="community">社区</option></select>
            </label>
            <div class="info-radar-legend">
              <strong>评分口径</strong>
              <p><b>可靠性</b>衡量信源是否为公司、监管或专业原始资料。</p>
              <p><b>相关性</b>衡量内容与科技产业主题的匹配程度。</p>
              <p><b>影响力</b>衡量发布、订单、产能、政策等潜在催化强度。</p>
            </div>
          </aside>

          <section class="info-radar-stream">
            <div class="info-radar-panel-head">
              <div><strong>事件流</strong><span id="infoRadarCount">0 条</span></div>
              <select id="infoRadarPageSize" aria-label="每页数量"><option value="20">20 / 页</option><option value="40">40 / 页</option><option value="80">80 / 页</option></select>
            </div>
            <div id="infoRadarList" class="info-radar-list"><p class="info-radar-empty">进入页面后读取真实数据。</p></div>
            <footer class="info-radar-pagination">
              <button id="infoRadarPrev" class="secondary" type="button">上一页</button>
              <span id="infoRadarPageLabel">第 1 页</span>
              <button id="infoRadarNext" class="secondary" type="button">下一页</button>
            </footer>
          </section>

          <aside id="infoRadarDetail" class="info-radar-detail">
            <div class="info-radar-empty"><strong>证据详情</strong><p>选择一条事件，查看来源、原始摘要和三项评分。</p></div>
          </aside>
        </div>
      </div>
    </section>
  `);
  const refresh = () => { infoRadarPage = 1; loadInfoRadar(); };
  document.querySelector("#infoRadarCollect")?.addEventListener("click", collectInfoRadar);
  document.querySelector("#infoRadarTranslate")?.addEventListener("click", translateInfoRadar);
  document.querySelector("#infoRadarSearch")?.addEventListener("input", debounce(refresh, 320));
  document.querySelector("#infoRadarDate")?.addEventListener("change", refresh);
  document.querySelector("#infoRadarTier")?.addEventListener("change", refresh);
  document.querySelector("#infoRadarCategory")?.addEventListener("change", refresh);
  document.querySelector("#infoRadarPageSize")?.addEventListener("change", refresh);
  document.querySelector("#infoRadarReset")?.addEventListener("click", () => {
    ["#infoRadarSearch", "#infoRadarDate", "#infoRadarTier", "#infoRadarCategory"].forEach((selector) => {
      const field = document.querySelector(selector);
      if (field) field.value = "";
    });
    refresh();
  });
  document.querySelector("#infoRadarPrev")?.addEventListener("click", () => {
    if (infoRadarPage > 1) { infoRadarPage -= 1; loadInfoRadar(); }
  });
  document.querySelector("#infoRadarNext")?.addEventListener("click", () => {
    const pageSize = Number(document.querySelector("#infoRadarPageSize")?.value || 20);
    if (infoRadarPage * pageSize < infoRadarTotal) { infoRadarPage += 1; loadInfoRadar(); }
  });
}

async function loadInfoRadar() {
  const list = document.querySelector("#infoRadarList");
  if (!list) return;
  list.innerHTML = `<p class="info-radar-empty">正在读取信息库...</p>`;
  const params = new URLSearchParams({
    page: String(infoRadarPage),
    pageSize: document.querySelector("#infoRadarPageSize")?.value || "20"
  });
  const fields = { search: "#infoRadarSearch", date: "#infoRadarDate", tier: "#infoRadarTier", category: "#infoRadarCategory" };
  Object.entries(fields).forEach(([key, selector]) => {
    const value = document.querySelector(selector)?.value?.trim();
    if (value) params.set(key, value);
  });
  try {
    const [itemsResponse, metricsResponse] = await Promise.all([
      fetch(`/api/info-radar/items?${params}`, { cache: "no-store" }),
      fetch("/api/info-radar/metrics", { cache: "no-store" })
    ]);
    if (!itemsResponse.ok) throw new Error((await itemsResponse.json()).error || "信息列表读取失败");
    const payload = await itemsResponse.json();
    const metrics = metricsResponse.ok ? await metricsResponse.json() : {};
    infoRadarItems = payload.items || [];
    infoRadarTotal = Number(payload.total || 0);
    renderInfoRadarMetrics(metrics);
    renderInfoRadarList();
  } catch (error) {
    list.innerHTML = `<p class="info-radar-empty">${escapeHtmlText(error.message)}</p>`;
  }
}

function renderInfoRadarMetrics(metrics) {
  const target = document.querySelector("#infoRadarMetrics");
  if (!target) return;
  const healthy = `${Number(metrics.healthySources || 0)} / ${Number(metrics.totalSources || 0)}`;
  target.innerHTML = [
    [metrics.today || 0, "今日新增", "按原文发布时间统计"],
    [metrics.highSignal || 0, "高信号", "综合评分达到 75"],
    [healthy, "健康信源", "最近采集未返回错误"],
    [`${Number(metrics.translated || 0)} / ${Number(metrics.total || 0)}`, "中文翻译", `待翻译 ${Number(metrics.pendingTranslation || 0)} 条`],
    [metrics.averageScore || 0, "平均评分", "可靠性、相关性、影响力加权"]
  ].map(([value, label, note]) => `<article><strong>${value}</strong><span>${label}</span><small>${note}</small></article>`).join("");
  const run = metrics.latestRun;
  document.querySelector("#infoRadarRunStatus").textContent = run
    ? `最近采集 ${formatInfoRadarDate(run.finishedAt || run.startedAt)} · ${run.status} · 新增 ${run.inserted || 0}`
    : "尚无采集记录";
}

function renderInfoRadarList() {
  const list = document.querySelector("#infoRadarList");
  const pageSize = Number(document.querySelector("#infoRadarPageSize")?.value || 20);
  document.querySelector("#infoRadarCount").textContent = `${infoRadarTotal} 条`;
  document.querySelector("#infoRadarPageLabel").textContent = `第 ${infoRadarPage} / ${Math.max(1, Math.ceil(infoRadarTotal / pageSize))} 页`;
  document.querySelector("#infoRadarPrev").disabled = infoRadarPage <= 1;
  document.querySelector("#infoRadarNext").disabled = infoRadarPage * pageSize >= infoRadarTotal;
  if (!infoRadarItems.length) {
    list.innerHTML = `<p class="info-radar-empty">当前条件下没有信息。可以调整筛选或执行一次采集。</p>`;
    return;
  }
  list.innerHTML = infoRadarItems.map((item) => `
    <button class="info-radar-row ${selectedInfoRadarId === item.id ? "active" : ""}" data-info-id="${item.id}" type="button">
      <div class="info-radar-row-meta"><span class="source-tier tier-${item.tier}">${item.tier}</span><b>${escapeHtmlText(item.sourceName)}</b><time>${formatInfoRadarDate(item.publishedAt || item.collectedAt)}</time><em>${Math.round(Number(item.totalScore || 0))}</em></div>
      <strong>${escapeHtmlText(item.titleZh || item.title)}</strong>
      <p>${escapeHtmlText(item.summaryZh || item.summary || "暂无摘要")}</p>
      <div class="info-radar-tags">${(item.themes || []).map((theme) => `<span>${escapeHtmlText(theme)}</span>`).join("") || `<span>待归类</span>`}</div>
    </button>
  `).join("");
  list.querySelectorAll("[data-info-id]").forEach((button) => button.addEventListener("click", () => showInfoRadarDetail(Number(button.dataset.infoId))));
}

async function showInfoRadarDetail(id) {
  selectedInfoRadarId = id;
  renderInfoRadarList();
  const target = document.querySelector("#infoRadarDetail");
  target.innerHTML = `<p class="info-radar-empty">正在读取证据...</p>`;
  try {
    const response = await fetch(`/api/info-radar/items/${id}`, { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "详情读取失败");
    const item = await response.json();
    target.innerHTML = `
      <header><span class="source-tier tier-${item.tier}">${item.tier}</span><div><strong>${escapeHtmlText(item.sourceName)}</strong><small>${escapeHtmlText(item.category)} · ${escapeHtmlText(item.region)}</small></div></header>
      <h4>${escapeHtmlText(item.titleZh || item.title)}</h4>
      <p class="info-radar-detail-time">发布 ${formatInfoRadarDate(item.publishedAt)} · 收集 ${formatInfoRadarDate(item.collectedAt)}</p>
      <div class="info-radar-score-grid">
        ${renderInfoRadarScore("可靠性", item.reliabilityScore)}
        ${renderInfoRadarScore("相关性", item.relevanceScore)}
        ${renderInfoRadarScore("影响力", item.impactScore)}
      </div>
      <section><strong>中文摘要</strong><p>${escapeHtmlText(item.summaryZh || "翻译尚未完成，当前显示英文原文。")}</p></section>
      <section class="info-radar-original"><strong>英文原文</strong><h5>${escapeHtmlText(item.title)}</h5><p>${escapeHtmlText(item.summary || "来源未提供摘要。")}</p><small>翻译状态：${escapeHtmlText(item.translationStatus || "pending")} · ${escapeHtmlText(item.translationModel || "-")}</small></section>
      <section><strong>主题映射</strong><div class="info-radar-tags">${(item.themes || []).map((theme) => `<span>${escapeHtmlText(theme)}</span>`).join("") || "待归类"}</div></section>
      <a class="primary info-radar-source-link" href="${escapeHtmlText(item.url)}" target="_blank" rel="noopener noreferrer">打开原始来源</a>
    `;
  } catch (error) {
    target.innerHTML = `<p class="info-radar-empty">${escapeHtmlText(error.message)}</p>`;
  }
}

function renderInfoRadarScore(label, value) {
  const score = Math.max(0, Math.min(100, Number(value || 0)));
  return `<div><span>${label}</span><strong>${Math.round(score)}</strong><i><b style="width:${score}%"></b></i></div>`;
}

async function collectInfoRadar() {
  const button = document.querySelector("#infoRadarCollect");
  button.disabled = true;
  button.textContent = "采集中...";
  try {
    const response = await fetch("/api/info-radar/collect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ limit: 12 })
    });
    if (!response.ok) throw new Error((await response.json()).error || "采集失败");
    infoRadarPage = 1;
    await loadInfoRadar();
  } catch (error) {
    alert(`信息采集失败：${error.message}`);
  } finally {
    button.disabled = false;
    button.textContent = "立即采集";
  }
}

async function translateInfoRadar() {
  const button = document.querySelector("#infoRadarTranslate");
  button.disabled = true;
  button.textContent = "翻译中...";
  try {
    const response = await fetch("/api/info-radar/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ limit: 60 })
    });
    if (!response.ok) throw new Error((await response.json()).error || "翻译失败");
    const result = await response.json();
    await loadInfoRadar();
    if (result.failed) alert(`已翻译 ${result.translated} 条，${result.failed} 条失败，可稍后重试。`);
  } catch (error) {
    alert(`信息翻译失败：${error.message}`);
  } finally {
    button.disabled = false;
    button.textContent = "补全翻译";
  }
}

function formatInfoRadarDate(value) {
  if (!value) return "时间未知";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function debounce(fn, wait) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), wait); };
}

function loadRecords() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return demoRecords;
  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) && parsed.length ? parsed : demoRecords;
  } catch {
    return demoRecords;
  }
}

function saveRecords() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

async function loadGeneratedReport({ silent = false, market = "US" } = {}) {
  try {
    const response = await fetch(market === "HK" ? "data/latest-hk-report.json" : "data/latest-report.json", { cache: "no-store" });
    if (!response.ok) throw new Error("没有找到自动扫描报告");
    const report = await response.json();
    if (!Array.isArray(report.records)) throw new Error("报告格式不正确");
    records = report.records.map(normalizeRecord);
    topOptionAlerts = Array.isArray(report.topOptionAlerts) ? dedupeOptionAlerts(report.topOptionAlerts) : buildTopStockOptionAlerts(records);
    selectedTicker = records[0]?.ticker || "";
    saveRecords();
    renderAll();
    if (!silent) alert(`已载入${market === "HK" ? "港股" : "美股"}期权异动报告：${records.length} 条记录`);
  } catch (error) {
    if (!silent) alert(`读取失败：${error.message}。请先运行 npm run scan:futu，并通过 npm start 打开网页。`);
  }
}

async function loadReportFromApi({ date, generatedAt } = {}) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (generatedAt) params.set("generatedAt", generatedAt);
  const response = await fetch(`/api/report?${params.toString()}`, { cache: "no-store" });
  if (!response.ok) throw new Error((await response.json()).error || "读取历史报告失败");
  const report = await response.json();
  records = report.records.map(normalizeRecord);
  topOptionAlerts = Array.isArray(report.topOptionAlerts) ? dedupeOptionAlerts(report.topOptionAlerts) : buildTopStockOptionAlerts(records);
  selectedTicker = records[0]?.ticker || "";
  saveRecords();
  renderAll();
}

async function renderHistoryReports() {
  if (!els.historyReportRows) return;
  try {
    const response = await fetch("/api/reports", { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "没有历史数据");
    const payload = await response.json();
    els.historyReportRows.innerHTML = payload.reports.length
      ? payload.reports.map((report) => `
        <tr>
          <td>${report.report_date}</td>
          <td>${String(report.generated_at || "").slice(11, 19)}</td>
          <td>${report.source || "-"}</td>
          <td>${report.scanned_symbols}</td>
          <td>${report.qualified_symbols}</td>
          <td><button class="mini-btn" data-generated-at="${report.generated_at}">载入</button></td>
        </tr>
      `).join("")
      : `<tr><td colspan="6">暂无历史报告。请先运行 npm run scan:futu。</td></tr>`;
    document.querySelectorAll(".mini-btn[data-generated-at]").forEach((button) => {
      button.addEventListener("click", async () => {
        await loadReportFromApi({ generatedAt: button.dataset.generatedAt });
        switchView("dashboard");
      });
    });
  } catch (error) {
    els.historyReportRows.innerHTML = `<tr><td colspan="6">${error.message}</td></tr>`;
  }
}

async function renderTickerHistory() {
  const ticker = els.historyTicker.value.trim().toUpperCase();
  if (!ticker) return;
  try {
    const response = await fetch(`/api/history?ticker=${encodeURIComponent(ticker)}`, { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "查询失败");
    const payload = await response.json();
    els.tickerHistoryRows.innerHTML = payload.history.length
      ? payload.history.map((row) => `
        <tr>
          <td>${row.report_date}</td>
          <td>${number(row.score).toFixed(0)}</td>
          <td>${number(row.cp_ratio).toFixed(2)}</td>
          <td>${number(row.leap_ratio).toFixed(2)}</td>
          <td>${compactNumber(row.total_volume)}</td>
          <td>${compactNumber(row.premium_flow)}</td>
          <td>${row.hot_contract || "-"}</td>
        </tr>
      `).join("")
      : `<tr><td colspan="7">没有找到 ${ticker} 的历史记录。</td></tr>`;
  } catch (error) {
    els.tickerHistoryRows.innerHTML = `<tr><td colspan="7">${error.message}</td></tr>`;
  }
}

async function renderJobStatus() {
  if (!els.jobStatusGrid) return;
  try {
    const response = await fetch("/api/job/status", { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "job status failed");
    const status = await response.json();
    els.jobStatusText.textContent = status.running ? "running" : status.lastStatus || "idle";
    const openD = status.openD || {};
    const deepSeek = status.deepSeekBalance || {};
    els.jobStatusGrid.innerHTML = [
      ["Enabled", status.enabled ? "yes" : "no"],
      ["OpenD", openD.connected ? "connected" : "disconnected"],
      ["Trading day", openD.isTradingDay ? "yes" : "no"],
      ["DeepSeek", formatDeepSeekBalance(deepSeek)],
      ["DeepSeek check", deepSeek.lastCheckedAt ? deepSeek.lastCheckedAt.slice(0, 19).replace("T", " ") : "-"],
      ["Last run", status.lastRunAt ? status.lastRunAt.slice(0, 19).replace("T", " ") : "-"],
      ["Next ET", status.nextRunEt || "-"],
      ["Error", status.error || "-"]
    ].map(([label, value]) => `<article><span>${label}</span><strong>${value}</strong></article>`).join("");
  } catch (error) {
    els.jobStatusText.textContent = "unavailable";
    els.jobStatusGrid.innerHTML = `<article><span>Error</span><strong>${error.message}</strong></article>`;
  }
}

function formatDeepSeekBalance(balance) {
  if (!balance.enabled) return "disabled";
  if (!balance.configured) return "not configured";
  if (balance.error) return "error";
  const infos = Array.isArray(balance.balanceInfos) ? balance.balanceInfos : [];
  if (!infos.length) return balance.available ? "available" : "unavailable";
  return infos.map((row) => `${row.currency || ""} ${row.totalBalance || "-"}`.trim()).join(" / ");
}

async function loadCnReview({ silent = false } = {}) {
  try {
    let response = await fetch("/api/cn-review", { cache: "no-store" });
    if (!response.ok) {
      response = await fetch("data/latest-cn-review.json", { cache: "no-store" });
    }
    if (!response.ok) throw new Error("A股复盘读取失败");
    cnReview = await response.json();
    renderCnReview();
    if (!silent) alert("已载入 A股全面复盘");
  } catch (error) {
    cnReview = null;
    renderCnReviewError(error.message);
    if (!silent) alert(`${error.message}。请先运行 npm run review:cn。`);
  }
}

async function loadCnReviewForDate({ silent = false, requireDate = true } = {}) {
  const date = els.cnReviewDate?.value || "";
  if (requireDate && !date) {
    alert("请先选择一个交易日期。");
    return;
  }
  const requestId = ++cnReviewRequestId;
  const button = els.loadCnReviewDate;
  const refreshButton = els.refreshCnReview;
  const previousText = button?.textContent || "";
  try {
    if (button) {
      button.disabled = true;
      button.textContent = "获取中...";
    }
    if (refreshButton) refreshButton.disabled = true;
    if (els.cnReviewHeadline) els.cnReviewHeadline.textContent = date ? `正在获取 ${date} 的A股复盘数据...` : "正在从 Tushare 获取最近交易日A股复盘数据...";
    const query = date ? `?date=${encodeURIComponent(date)}` : "";
    const response = await fetch(`/api/cn-review/run${query}`, { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "该日期复盘生成失败");
    if (requestId !== cnReviewRequestId) return;
    cnReview = payload;
    renderCnReview();
    if (!silent) alert(date ? `已生成 ${date} 的A股复盘。` : "已生成最近交易日A股复盘。");
  } catch (error) {
    if (requestId !== cnReviewRequestId) return;
    renderCnReviewError(error.message);
    if (!silent) alert(`${error.message}。如果是 Tushare 频控，请稍后重试或换一个已缓存日期。`);
  } finally {
    if (requestId === cnReviewRequestId && button) {
      button.disabled = false;
      button.textContent = previousText || "获取该日期";
    }
    if (requestId === cnReviewRequestId && refreshButton) refreshButton.disabled = false;
  }
}

function renderCnReview() {
  if (!els.cnReviewHeadline) return;
  if (!cnReview) {
    renderCnReviewError("暂无 A股复盘。请先运行 npm run review:cn。");
    return;
  }
  const summary = cnReview.summary || {};
  const playbook = cnReview.playbook || {};
  if (els.cnReviewDate && summary.reviewDate) {
    els.cnReviewDate.value = summary.reviewDate;
  }
  els.cnReviewHeadline.textContent = playbook.headline || "A股全面复盘已生成。";
  els.cnReviewMeta.innerHTML = [
    ["市场状态", summary.marketState || "-"],
    ["情绪温度", `${summary.emotionScore ?? "-"} / 100`],
    ["上涨/下跌", `${summary.advancers ?? 0} / ${summary.decliners ?? 0}`],
    ["涨停/跌停", `${summary.limitUp ?? 0} / ${summary.limitDown ?? 0}`],
    ["成交额", compactCn(summary.totalTurnover)],
    ["覆盖股票", `${summary.stockCoverage ?? 0}`],
    ["策略K线", `${summary.strategyTechnicalCoverage ?? 0} / ${(cnReview.strategyCandidates || []).length}`]
  ].map(([label, value]) => `<article><span>${label}</span><strong>${value}</strong></article>`).join("");

  els.cnIndexGrid.innerHTML = (cnReview.indices || []).map((row) => `
    <article>
      <span>${row.name || row.code}</span>
      <strong class="${number(row.changeRate) >= 0 ? "positive" : "negative"}">${formatSignedPct(row.changeRate)}</strong>
      <small>${row.style || row.code || ""} · ${formatPrice(row.lastPrice)} · ${compactCn(row.turnover)}</small>
    </article>
  `).join("");

  els.cnThemeGrid.innerHTML = (cnReview.themes || []).slice(0, 8).map((theme) => `
    <article>
      <div class="cn-theme-head">
        <strong>${theme.theme}</strong>
        <span>${theme.heatScore}</span>
      </div>
      <p>均涨幅 ${formatSignedPct(theme.averageChangeRate)} · 上涨占比 ${(number(theme.breadth) * 100).toFixed(1)}% · 涨停 ${theme.limitUp}</p>
      <small>${(theme.leaders || []).slice(0, 3).map((row) => `${row.name} ${formatSignedPct(row.changeRate)}`).join(" / ") || "-"}</small>
    </article>
  `).join("");

  els.cnPlaybook.innerHTML = `
    ${(cnReview.reviewMode || []).length ? `
      <article class="cn-review-mode">
        <h4>固定复盘模式</h4>
        ${(cnReview.reviewMode || []).map((item) => `
          <div class="cn-review-step">
            <strong>${item.section || "-"}</strong>
            <p>${item.conclusion || "-"}</p>
            <small>${item.evidence || item.focus || ""}</small>
          </div>
        `).join("")}
      </article>
    ` : ""}
    <article>
      <h4>仓位与节奏</h4>
      <p>${playbook.position || "-"}</p>
    </article>
    <article>
      <h4>确认信号</h4>
      ${renderCnList(playbook.confirmations)}
    </article>
    <article>
      <h4>风险线</h4>
      ${renderCnList(playbook.risks)}
    </article>
    <article>
      <h4>观察名单</h4>
      ${renderCnStockChips(playbook.watchlist)}
    </article>
  `;

  renderStrategyBoard(cnReview.strategyCandidates || []);
  renderCnRows(els.cnLeaderRows, (cnReview.leaders || []).slice(0, 12));
  renderCnRows(els.cnActiveRows, (cnReview.activeTurnover || []).slice(0, 12));
  els.cnDataGaps.innerHTML = renderCnList(cnReview.dataGaps);
}

function renderCnReviewError(message) {
  if (!els.cnReviewHeadline) return;
  els.cnReviewHeadline.textContent = message;
  if (els.cnReviewMeta) els.cnReviewMeta.innerHTML = "";
  if (els.cnIndexGrid) els.cnIndexGrid.innerHTML = "";
  if (els.cnThemeGrid) els.cnThemeGrid.innerHTML = "";
  if (els.cnPlaybook) els.cnPlaybook.innerHTML = "";
  if (els.cnStrategyRows) els.cnStrategyRows.innerHTML = `<tr><td colspan="20">${message}</td></tr>`;
  if (els.cnLeaderRows) els.cnLeaderRows.innerHTML = `<tr><td colspan="5">${message}</td></tr>`;
  if (els.cnActiveRows) els.cnActiveRows.innerHTML = `<tr><td colspan="5">${message}</td></tr>`;
  if (els.cnDataGaps) els.cnDataGaps.innerHTML = "";
}

function renderStrategyBoard(rows) {
  if (!els.cnStrategyRows) return;
  const visible = Array.isArray(rows) ? rows.slice(0, 10) : [];
  els.cnStrategyRows.innerHTML = visible.length
    ? visible.map((row, index) => `
      <tr class="strategy-main-row ${expandedStrategyCode === row.code ? "expanded" : ""}" data-code="${row.code}">
        <td>${index + 1}</td>
        <td><strong>${row.code || "-"}</strong></td>
        <td>${row.name || "-"}</td>
        <td>${strategyPill(row.theme || "-", "neutral")}</td>
        <td>${strategyPill(row.signalLight || "-", signalTone(row.signalLight))}</td>
        <td>${strategyPill(row.stockState || "-", stockStateTone(row.stockState))}</td>
        <td>${strategyPill(row.pivotStage || "-", pivotStageTone(row.pivotStage))}</td>
        <td>${strategyPill(row.buyPointType || "-", buyPointTone(row.buyPointType))}</td>
        <td>${strategyPill(row.buyPointGrade || "-", "cream")}</td>
        <td>${strategyPill(row.actionState || "-", actionTone(row.actionState))}</td>
        <td>${strategyPill(row.buyPointQuality || "-", qualityTone(row.buyPointQuality))}</td>
        <td>${number(row.commentScore).toFixed(1)}</td>
        <td>${strategyPill(row.rating || "-", row.rating?.startsWith("A") ? "red" : "orange")}</td>
        <td>${row.selected ? "入选" : "-"}</td>
        <td>${number(row.totalScore).toFixed(1)}</td>
        <td>${number(row.rs).toFixed(1)}</td>
        <td>${number(row.pivotScore).toFixed(1)}</td>
        <td>${formatPct(row.distanceToPivotPct, 1)}</td>
        <td>${row.financialQuality || "-"}</td>
        <td>${row.earlyVcp || "-"}</td>
      </tr>
      ${expandedStrategyCode === row.code ? renderStrategyDetailRow(row) : ""}
    `).join("")
    : `<tr><td colspan="20">暂无策略候选。请重新运行 <code>npm run review:cn</code> 生成包含技术面指标的复盘。</td></tr>`;

  document.querySelectorAll(".strategy-main-row[data-code]").forEach((row) => {
    row.addEventListener("click", () => {
      expandedStrategyCode = expandedStrategyCode === row.dataset.code ? "" : row.dataset.code;
      renderStrategyBoard(rows);
    });
  });
}

function renderStrategyDetailRow(row) {
  const decision = row.strategyDecision || {};
  const scores = decision.scores || {};
  const technical = row.technical || {};
  const entry = decision.entryZone || {};
  return `
    <tr class="strategy-detail-row">
      <td colspan="20">
        <div class="strategy-detail-card">
          <section>
            <h4>TradingAgents 决策</h4>
            <div class="strategy-detail-grid">
              <article><span>决策</span><strong>${decision.decision || "-"}</strong></article>
              <article><span>市场门控</span><strong>${decision.marketRegime || "-"}</strong></article>
              <article><span>入场区</span><strong>${formatPrice(entry.low)} - ${formatPrice(entry.high)}</strong></article>
              <article><span>止损</span><strong>${formatPrice(decision.stopLoss)}</strong></article>
              <article><span>目标</span><strong>${formatPrice(decision.takeProfit)}</strong></article>
              <article><span>仓位</span><strong>${number(decision.positionWeightPct).toFixed(1)}%</strong></article>
              <article><span>财报期</span><strong>${formatCnReportDate(row.financialReportDate)}</strong></article>
              <article><span>公告日</span><strong>${formatCnReportDate(row.financialAnnouncementDate)}</strong></article>
            </div>
          </section>
          <section>
            <h4>分项得分</h4>
            <div class="strategy-score-bars">
              ${renderScoreBar("市场环境", scores.market)}
              ${renderScoreBar("主题强度", scores.newsTheme)}
              ${renderScoreBar("流动性", scores.buyPoint)}
              ${renderScoreBar("技术面", scores.technical)}
              ${renderScoreBar("估值质量", scores.valueQuality)}
              ${renderScoreBar("风险控制", scores.riskControl)}
              ${renderScoreBar("风险扣分", scores.riskPenalty, true)}
            </div>
            <p>${decision.scoreModel || ""}</p>
          </section>
          <section>
            <h4>技术读数</h4>
            <div class="strategy-tech-list">
              <span>MA20 ${formatPrice(technical.ma20)}</span>
              <span>MA60 ${formatPrice(technical.ma60)}</span>
              <span>RSI ${number(technical.rsi14).toFixed(1)}</span>
              <span>MACD柱 ${number(technical.macdHist).toFixed(3)}</span>
              <span>量比 ${number(technical.volumeRatio).toFixed(1)}</span>
              <span>5日量比 ${number(technical.volumeRatio5 || technical.volumeRatio).toFixed(1)}</span>
              <span>当日量 ${number(technical.latestVolume).toFixed(0)}</span>
              <span>5日均量 ${number(technical.avg5Volume).toFixed(0)}</span>
              <span>ATR ${formatPrice(technical.atr14)}</span>
            </div>
          </section>
          <section>
            <h4>买入条件</h4>
            ${renderCnList(decision.buyConditions)}
          </section>
          <section>
            <h4>卖出/降级条件</h4>
            ${renderCnList(decision.sellConditions)}
          </section>
          <section>
            <h4>风险标记</h4>
            ${renderCnList(decision.riskFlags)}
            <p class="strategy-invalidation">${decision.invalidation || ""}</p>
          </section>
        </div>
      </td>
    </tr>
  `;
}

function renderScoreBar(label, value, inverse = false) {
  const score = Math.max(0, Math.min(number(value), 100));
  return `
    <div class="strategy-score-bar">
      <span>${label}</span>
      <div><i style="width:${score}%"></i></div>
      <strong class="${inverse && score > 20 ? "negative" : ""}">${score.toFixed(1)}</strong>
    </div>
  `;
}

function strategyPill(label, tone) {
  return `<span class="strategy-pill ${tone || "neutral"}">${label}</span>`;
}

function signalTone(label) {
  if (/金钻|突破|触发|达标/.test(label || "")) return "orange";
  if (/观察|回踩|待破/.test(label || "")) return "gold";
  if (/过滤|弱势/.test(label || "")) return "red";
  return "neutral";
}

function stockStateTone(label) {
  if (/主升|右侧|强势/.test(label || "")) return "gold";
  if (/高位|下方/.test(label || "")) return "red";
  return "neutral";
}

function pivotStageTone(label) {
  if (/VCP|首次|回踩/.test(label || "")) return "orange";
  if (/延伸/.test(label || "")) return "red";
  return "neutral";
}

function buyPointTone(label) {
  if (/突破|VCP/.test(label || "")) return "orange";
  if (/回踩/.test(label || "")) return "green";
  if (/延伸/.test(label || "")) return "red";
  return "neutral";
}

function actionTone(label) {
  if (/可执行/.test(label || "")) return "green";
  if (/等待|观察/.test(label || "")) return "orange";
  return "red";
}

function qualityTone(label) {
  if (/A\+|A/.test(label || "")) return "green";
  if (/过热|C/.test(label || "")) return "red";
  return "orange";
}

function renderCnRows(target, rows) {
  if (!target) return;
  target.innerHTML = rows.length
    ? rows.map((row) => `
      <tr>
        <td><strong>${row.code || row.ticker || "-"}</strong></td>
        <td>${row.name || "-"}</td>
        <td class="${number(row.changeRate) >= 0 ? "positive" : "negative"}">${formatSignedPct(row.changeRate)}</td>
        <td>${compactCn(row.turnover)}</td>
        <td>${row.theme || "-"}</td>
      </tr>
    `).join("")
    : `<tr><td colspan="5">暂无数据</td></tr>`;
}

function renderCnList(items) {
  if (!Array.isArray(items) || !items.length) return "<p>暂无</p>";
  return `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
}

function renderCnStockChips(items) {
  if (!Array.isArray(items) || !items.length) return "<p>暂无</p>";
  return `<div class="cn-stock-chips">${items.map((row) => `
    <span><strong>${row.name || row.code}</strong>${formatSignedPct(row.changeRate)} · ${row.theme || "-"}</span>
  `).join("")}</div>`;
}

function compactCn(value) {
  const n = number(value);
  if (Math.abs(n) >= 100_000_000) return `${(n / 100_000_000).toFixed(2)}亿`;
  if (Math.abs(n) >= 10_000) return `${(n / 10_000).toFixed(1)}万`;
  return `${Math.round(n)}`;
}

function formatSignedPct(value) {
  const n = number(value, NaN);
  if (!Number.isFinite(n)) return "-";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
}

async function renderBacktest() {
  await Promise.all([renderBacktestSummary(), renderBacktestSignals()]);
}

async function renderBacktestSummary() {
  if (!els.backtestSummaryRows) return;
  try {
    const response = await fetch("/api/backtest/summary", { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "backtest summary failed");
    const payload = await response.json();
    const rows = (payload.summary || []).sort((a, b) => a.horizonDays - b.horizonDays || String(a.group).localeCompare(String(b.group)));
    els.backtestSummaryRows.innerHTML = rows.length
      ? rows.map((row) => `
        <tr>
          <td>${row.horizonDays}D</td>
          <td>${formatGroup(row.group)}</td>
          <td>${row.completedSamples} / ${row.totalSamples}</td>
          <td>${formatPct(row.winRate, 1, true)}</td>
          <td>${formatPct(row.averageReturnPct)}</td>
          <td>${formatPct(row.medianReturnPct)}</td>
          <td>${formatPct(row.maxDrawdownPct)}</td>
        </tr>
      `).join("")
      : `<tr><td colspan="7">No completed backtest data yet. New Top5 signals start as pending until enough trading days pass.</td></tr>`;
  } catch (error) {
    els.backtestSummaryRows.innerHTML = `<tr><td colspan="7">${error.message}</td></tr>`;
  }
}

async function renderBacktestSignals() {
  if (!els.backtestSignalRows) return;
  const params = new URLSearchParams();
  const ticker = els.backtestTicker?.value.trim().toUpperCase();
  const horizon = els.backtestHorizon?.value;
  if (ticker) params.set("ticker", ticker);
  if (horizon) params.set("horizon", horizon);
  try {
    const response = await fetch(`/api/backtest/signals?${params.toString()}`, { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "backtest signals failed");
    const payload = await response.json();
    els.backtestSignalRows.innerHTML = (payload.signals || []).length
      ? payload.signals.map((row) => `
        <tr>
          <td>${row.report_date || "-"}</td>
          <td><strong>${row.ticker}</strong><div class="small">${row.qualified_by_leap ? "LEAP qualified" : "LEAP unqualified"}</div></td>
          <td>${row.horizon_days ? `${row.horizon_days}D` : "-"}</td>
          <td>${row.entry_date || "-"}<div class="small">${formatPrice(row.entry_close)}</div></td>
          <td>${row.exit_date || row.status || "-"}<div class="small">${formatPrice(row.exit_close)}</div></td>
          <td>${row.status === "complete" ? formatPct(row.return_pct) : "pending"}</td>
          <td>${number(row.score).toFixed(0)}<div class="small">Opt vol ${compactNumber(row.option_volume)}</div></td>
          <td>${formatContracts(row.sourceTopOptionContracts)}</td>
        </tr>
      `).join("")
      : `<tr><td colspan="8">No signal rows found.</td></tr>`;
  } catch (error) {
    els.backtestSignalRows.innerHTML = `<tr><td colspan="8">${error.message}</td></tr>`;
  }
}

function normalizeRecord(record) {
  const ticker = String(record.ticker || "").toUpperCase();
  const normalized = {
    ...record,
    ticker,
    name: record.name && record.name !== ticker ? record.name : inferCompanyName(ticker),
    cpRatio: number(record.cpRatio),
    leapRatio: number(record.leapRatio),
    totalVolume: number(record.totalVolume),
    callVolume: number(record.callVolume),
    premiumFlow: number(record.premiumFlow),
    stockDollarVolume: number(record.stockDollarVolume),
    relativeStrength: number(record.relativeStrength),
    streak: number(record.streak, 1),
    catalyst: record.catalyst || record.note || "",
    risk: record.risk || "自动扫描记录需要继续确认 OI、价差、公司催化和股价相对强度。"
  };
  return {
    ...normalized,
    marketTheme: record.marketTheme || inferMarketTheme(normalized).label,
    valuationView: record.valuationView || inferValuation(normalized).label,
    researchLevel: record.researchLevel || inferResearchProfile(normalized).level,
    industry: record.industry || inferResearchProfile(normalized).industry,
    upstream: record.upstream || inferResearchProfile(normalized).upstream,
    downstream: record.downstream || inferResearchProfile(normalized).downstream,
    competitors: record.competitors || inferResearchProfile(normalized).competitors
  };
}

function displayName(record) {
  return `${record.ticker}${record.name && record.name !== record.ticker ? ` · ${record.name}` : ""}`;
}

function inferCompanyName(ticker) {
  const names = {
    NOK: "Nokia",
    INTC: "Intel",
    T: "AT&T",
    PLTR: "Palantir",
    AAPL: "Apple",
    MSFT: "Microsoft",
    NVDA: "NVIDIA",
    AMD: "AMD",
    TSLA: "Tesla",
    AMZN: "Amazon",
    GOOGL: "Alphabet",
    META: "Meta Platforms",
    SMCI: "Super Micro Computer",
    SOFI: "SoFi Technologies",
    RIVN: "Rivian"
  };
  return names[ticker] || ticker;
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function compactNumber(value) {
  const n = number(value);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function formatPct(value, digits = 2, ratio = false) {
  if (value === null || value === undefined || value === "") return "-";
  const n = number(value, NaN);
  if (!Number.isFinite(n)) return "-";
  return `${(ratio ? n * 100 : n).toFixed(digits)}%`;
}

function formatPrice(value) {
  const n = number(value, NaN);
  return Number.isFinite(n) ? n.toFixed(2) : "-";
}

function formatGroup(group) {
  const labels = {
    all: "All Top5",
    leap_qualified: "LEAP qualified",
    leap_unqualified: "LEAP unqualified",
    call_dominant: "Call dominant",
    put_dominant: "Put dominant",
    score_high: "Score high",
    score_mid: "Score mid",
    score_low: "Score low"
  };
  return labels[group] || group || "-";
}

function formatContracts(contracts) {
  if (!Array.isArray(contracts) || !contracts.length) return "-";
  return contracts.slice(0, 3).map((item) => {
    const name = item.code || item.name || "-";
    const volume = compactNumber(item.volume);
    return `<div><strong>${name}</strong><span class="small"> ${item.type || ""} vol ${volume}</span></div>`;
  }).join("");
}

function callShare(record) {
  const total = number(record.totalVolume);
  return total ? number(record.callVolume) / total : 0;
}

function normalize(value, max) {
  return Math.min(number(value) / max, 1);
}

function scoreRecord(record) {
  const leap = normalize(record.leapRatio, 18) * 30;
  const cp = normalize(record.cpRatio, 6) * 16;
  const call = callShare(record) * 12;
  const premium = normalize(record.premiumFlow, 35_000_000) * 12;
  const streak = normalize(record.streak, 5) * 10;
  const oi = record.oiTrend === "增长" ? 8 : record.oiTrend === "持平" ? 3 : record.oiTrend === "下降" ? -8 : 1;
  const theme = inferMarketTheme(record).score * 0.08;
  const liquidity = inferLiquidity(record).score * 0.04;
  return Math.max(0, Math.min(100, Math.round(leap + cp + call + premium + streak + oi + theme + liquidity)));
}

function classify(record) {
  const score = scoreRecord(record);
  if (record.oiTrend === "下降") return "退场警报";
  if (score >= 78 && number(record.streak) >= 2 && number(record.leapRatio) >= 8) return "Conviction bet";
  if (number(record.leapRatio) >= 6 && number(record.cpRatio) >= 2.5) return "定向押注";
  if (number(record.premiumFlow) >= 20_000_000 && number(record.cpRatio) < 2) return "混合资金流";
  return "待确认异动";
}

function badgeClass(record) {
  const label = classify(record);
  if (label === "Conviction bet" || label === "定向押注") return "good";
  if (label === "退场警报") return "bad";
  return "warn";
}

function inferMarketTheme(record) {
  const text = `${record.theme || ""} ${record.industry || ""} ${record.catalyst || ""}`.toLowerCase();
  const hotWords = ["ai", "人工智能", "半导体", "gpu", "光网络", "数据中心", "电力", "核能", "机器人", "国防", "crypto", "加密"];
  const themeHits = hotWords.filter((word) => text.includes(word.toLowerCase())).length;
  const rs = number(record.relativeStrength);
  const flowScore = scoreRecordLight(record);
  const score = Math.min(100, themeHits * 22 + normalize(rs, 100) * 24 + normalize(flowScore, 100) * 28 + normalize(record.streak, 3) * 26);
  let label = "否";
  if (record.marketTheme) label = record.marketTheme;
  else if (score >= 75) label = "是";
  else if (score >= 52) label = "疑似";
  return { label, score: Math.round(score), hits: themeHits };
}

function scoreRecordLight(record) {
  return normalize(record.leapRatio, 10) * 40 + normalize(record.cpRatio, 4) * 25 + callShare(record) * 20 + normalize(record.premiumFlow, 25_000_000) * 15;
}

function inferLiquidity(record) {
  const stockDollarVolume = number(record.stockDollarVolume);
  const optionVolume = number(record.totalVolume);
  const premium = number(record.premiumFlow);
  let label = "一般";
  let score = 45;
  if (stockDollarVolume >= 100_000_000 || optionVolume >= 100_000 || premium >= 10_000_000) {
    label = "充足";
    score = 82;
  }
  if ((stockDollarVolume > 0 && stockDollarVolume < 30_000_000) || optionVolume < 20_000) {
    label = "不足";
    score = 30;
  }
  return { label, score, stockDollarVolume, optionVolume, premium };
}

function inferValuation(record) {
  if (record.valuationView) return { label: record.valuationView, score: 70 };
  const text = `${record.theme || ""} ${record.catalyst || ""}`.toLowerCase();
  if (text.includes("重估") || text.includes("修复") || text.includes("turnaround")) return { label: "有重估预期", score: 78 };
  if (text.includes("ai") || text.includes("人工智能") || text.includes("gpu")) return { label: "预期较充分，需要业绩兑现", score: 62 };
  if (number(record.leapRatio) >= 8 && number(record.cpRatio) >= 2.5) return { label: "有预期差", score: 70 };
  return { label: "需要补充估值数据", score: 45 };
}

function inferResearchProfile(record) {
  const map = {
    NOK: ["中", "通信设备 / 光网络 / AI 网络基础设施", "光模块、射频器件、芯片、制造外包", "电信运营商、云厂商、政府/国防、企业专网", "ERIC、CSCO、CIEN、ANET"],
    INTC: ["高", "半导体制造 / 晶圆代工 / CPU", "半导体设备、EDA、硅片、材料", "PC、服务器、云厂商、政府项目", "AMD、TSM、NVDA、AVGO"],
    NVDA: ["高", "AI 加速计算 / GPU / 数据中心", "台积电、HBM、先进封装、服务器 ODM", "云厂商、企业 AI、主权 AI、汽车", "AMD、AVGO、GOOGL、MSFT"],
    AMD: ["高", "AI GPU / CPU / 数据中心芯片", "台积电、HBM、主板、服务器 ODM", "云厂商、企业服务器、PC", "NVDA、INTC、AVGO"],
    PLTR: ["高", "AI 软件 / 数据平台 / 政府科技", "云基础设施、数据源、模型能力、系统集成", "政府、国防、企业运营、金融机构", "MSFT、SNOW、DDOG、CRM"],
    SOFI: ["中", "金融科技 / 消费金融", "存款、资本市场、银行牌照、风控模型", "个人贷款、学生贷、投资账户、支付服务", "AFRM、LC、HOOD、ALLY"],
    T: ["中", "电信运营商 / 现金流资产", "网络设备、频谱、光纤建设", "移动用户、企业连接、宽带家庭", "VZ、TMUS、CMCSA"]
  };
  const row = map[record.ticker] || ["低", record.industry || "待补充行业", record.upstream || "待补充上游", record.downstream || "待补充下游", record.competitors || "待补充竞争对手"];
  return { level: row[0], industry: row[1], upstream: row[2], downstream: row[3], competitors: row[4] };
}

function buildTradePlan(record) {
  const score = scoreRecord(record);
  const liquidity = inferLiquidity(record);
  const theme = inferMarketTheme(record);
  const stance =
    record.oiTrend === "下降"
      ? "避免新开仓，先观察资金是否重新回来。"
      : score >= 78 && liquidity.label !== "不足"
        ? "可以小仓试，等待 OI 和股价结构二次确认后再加。"
        : score >= 62
          ? "进入 watchlist，先等次日 OI、板块强度和价差确认。"
          : "只观察，不急着交易。";

  return {
    stance,
    buy: [
      "股价不破关键支撑，或放量突破最近平台。",
      `${record.hotContract || "最热远月合约"} 的 OI 次日继续增长。`,
      `主题判断维持在“${theme.label}”，且板块不是单票孤立异动。`
    ],
    add: [
      "期权成交继续集中在 call 侧，C/P 没有快速回落。",
      "股票成交额和相对强度同步放大。",
      "新闻、财报或订单验证当前叙事。"
    ],
    sell: [
      "LEAP call OI 停止增长或转为下降。",
      "股价跌破突破位或关键均线，且板块同步走弱。",
      "估值预期无法兑现，或催化被证伪。"
    ],
    risk: liquidity.label === "不足" ? "流动性不足时只允许限价单，并降低仓位。" : "避免市价追远月宽价差合约。"
  };
}

function renderOptionChain(record) {
  const rows = Array.isArray(record.optionChain) ? record.optionChain : [];
  const expirations = Array.isArray(record.optionChainExpirations) ? record.optionChainExpirations : [];
  if (!rows.length) {
    return `<p>当前报告没有包含期权链原始数据。请重新运行 <code>npm run scan:futu</code> 生成包含 optionChain 的报告。</p>`;
  }
  return `
    <div class="chain-toolbar">
      <span>共保留 ${rows.length} 条记录，覆盖 ${expirations.length || "-"} 个到期日${expirations.length ? `：${expirations.slice(0, 6).join(" / ")}${expirations.length > 6 ? " ..." : ""}` : ""}</span>
    </div>
    <div class="chain-table-wrap">
      <table class="chain-table">
        <thead>
          <tr>
            <th>合约代码</th>
            <th>类型</th>
            <th>到期日</th>
            <th>DTE</th>
            <th>Strike</th>
            <th>Volume</th>
            <th>OI</th>
            <th>Bid/Ask</th>
            <th>IV</th>
            <th>Delta</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((row) => `
            <tr>
              <td><strong>${row.code || "-"}</strong><div class="small">${row.name || ""}</div></td>
              <td><span class="tag ${row.type === "call" ? "good" : "warn"}">${row.type || "-"}</span>${row.isLeap ? '<div class="small">LEAP</div>' : ""}</td>
              <td>${row.expiration || "-"}</td>
              <td>${row.daysToExpiration ?? "-"}</td>
              <td>${number(row.strike).toFixed(2)}</td>
              <td>${compactNumber(row.volume)}</td>
              <td>${compactNumber(row.openInterest)}</td>
              <td>${number(row.bid).toFixed(2)} / ${number(row.ask).toFixed(2)}</td>
              <td>${number(row.iv).toFixed(2)}</td>
              <td>${number(row.delta).toFixed(3)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function filteredRecords() {
  const q = els.searchInput.value.trim().toLowerCase();
  const onlyActionable = els.onlyActionable?.checked;
  return records
    .map(normalizeRecord)
    .filter((record) => {
      const haystack = [
        record.ticker,
        record.name,
        record.theme,
        record.hotContract,
        record.catalyst,
        record.risk,
        record.industry,
        record.upstream,
        record.downstream,
        record.competitors,
        record.marketTheme,
        record.valuationView
      ].join(" ").toLowerCase();
      return (!q || haystack.includes(q)) && (!onlyActionable || scoreRecord(record) >= 65);
    })
    .sort((a, b) => {
      if (sortKey === "score") return scoreRecord(b) - scoreRecord(a);
      return number(b[sortKey]) - number(a[sortKey]);
    });
}

function renderDashboard() {
  const rows = filteredRecords();
  renderOptionAlerts();
  els.alertRows.innerHTML = rows
    .map((record) => {
      const score = scoreRecord(record);
      const share = callShare(record);
      const theme = inferMarketTheme(record);
      const liquidity = inferLiquidity(record);
      return `
        <tr data-ticker="${record.ticker}">
          <td class="ticker-cell"><strong>${record.ticker}</strong><span>${record.name || ""}</span></td>
          <td><span class="score">${score}</span></td>
          <td>${number(record.cpRatio).toFixed(2)}</td>
          <td>${number(record.leapRatio).toFixed(2)}</td>
          <td><strong>${record.hotContract || "-"}</strong><div class="small">权利金 ${compactNumber(record.premiumFlow)}</div><div class="small">来源期权量 ${compactNumber(record.stockOptionVolume || record.totalVolume)}</div></td>
          <td>${(share * 100).toFixed(1)}%<div class="small">${compactNumber(record.callVolume)} / ${compactNumber(record.totalVolume)}</div></td>
          <td><span class="tag ${theme.label === "是" ? "good" : theme.label === "否" ? "bad" : "warn"}">${theme.label}</span><div class="small">${record.theme || "-"}</div></td>
          <td><span class="tag ${liquidity.label === "充足" ? "good" : liquidity.label === "不足" ? "bad" : "warn"}">${liquidity.label}</span><div class="small">成交额 ${compactNumber(liquidity.stockDollarVolume || 0)}</div></td>
          <td><span class="tag ${badgeClass(record)}">${classify(record)}</span></td>
        </tr>
      `;
    })
    .join("");

  document.querySelectorAll("#alertRows tr").forEach((row) => {
    row.addEventListener("click", () => {
      selectedTicker = row.dataset.ticker;
      switchView("research");
      renderAll();
    });
  });
}

function buildTopOptionAlerts(sourceRecords) {
  const alerts = [];
  for (const record of sourceRecords.map(normalizeRecord)) {
    const chain = Array.isArray(record.optionChain) ? record.optionChain : [];
    for (const row of chain) {
      const volume = number(row.volume);
      const oi = number(row.openInterest);
      const premium = number(row.premium);
      const volumeToOi = volume / Math.max(oi, 1);
      const isLeapCall = row.isLeap && row.type === "call";
      const score =
        normalize(volume, 25_000) * 35 +
        normalize(premium, 5_000_000) * 25 +
        normalize(volumeToOi, 1.5) * 20 +
        (isLeapCall ? 15 : 0) +
        (row.type === "call" ? 5 : 0);
      alerts.push({
        ticker: record.ticker,
        name: record.name,
        contract: row.code,
        type: row.type,
        expiration: row.expiration,
        daysToExpiration: row.daysToExpiration,
        strike: row.strike,
        volume,
        openInterest: oi,
        volumeToOi,
        premium,
        bid: row.bid,
        ask: row.ask,
        iv: row.iv,
        delta: row.delta,
        isLeap: row.isLeap,
        score: Math.round(Math.min(100, score)),
        reason: `${isLeapCall ? "LEAP call / " : ""}${volumeToOi >= 1 ? "成交量接近/超过 OI" : premium >= 2_000_000 ? "权利金流大" : "高成交合约"}`
      });
    }
  }
  return alerts.sort((a, b) => b.score - a.score).slice(0, 5);
}

function dedupeOptionAlerts(alerts) {
  const bestByTicker = new Map();
  for (const alert of alerts) {
    const ticker = String(alert.ticker || "").toUpperCase();
    if (!ticker) continue;
    const normalized = { ...alert, ticker };
    const current = bestByTicker.get(ticker);
    if (!current || number(normalized.score) > number(current.score)) {
      bestByTicker.set(ticker, normalized);
    }
  }
  return Array.from(bestByTicker.values()).sort((a, b) => number(b.score) - number(a.score)).slice(0, 5);
}

function buildTopStockOptionAlerts(sourceRecords) {
  return dedupeOptionAlerts(buildTopOptionAlerts(sourceRecords));
}

function renderOptionAlerts() {
  const alerts = topOptionAlerts.length ? dedupeOptionAlerts(topOptionAlerts) : buildTopStockOptionAlerts(records);
  if (!els.optionAlertRows) return;
  els.optionAlertRows.innerHTML = alerts.length
    ? alerts.map((alert) => `
      <tr data-ticker="${alert.ticker}">
        <td class="ticker-cell"><strong>${alert.ticker}</strong><span>${alert.name || ""}</span></td>
        <td><strong>${alert.contract || "-"}</strong><div class="small">${alert.type || "-"} ${alert.isLeap ? "· LEAP" : ""}</div></td>
        <td><span class="score">${alert.score}</span></td>
        <td>${alert.expiration || "-"}<div class="small">DTE ${alert.daysToExpiration ?? "-"} · ${number(alert.strike).toFixed(2)}</div></td>
        <td>${compactNumber(alert.volume)} / ${compactNumber(alert.openInterest)}<div class="small">V/OI ${number(alert.volumeToOi).toFixed(2)}</div></td>
        <td>${compactNumber(alert.premium)}<div class="small">${number(alert.bid).toFixed(2)} / ${number(alert.ask).toFixed(2)}</div></td>
        <td><span class="tag ${alert.isLeap && alert.type === "call" ? "good" : "warn"}">${alert.reason || "异动"}</span></td>
      </tr>
    `).join("")
    : `<tr><td colspan="7">当前没有合约级原始数据。请运行富途扫描并点击 ⇣ 读取报告。</td></tr>`;

  document.querySelectorAll("#optionAlertRows tr[data-ticker]").forEach((row) => {
    row.addEventListener("click", () => {
      selectedTicker = row.dataset.ticker;
      switchView("research");
      renderAll();
    });
  });
}

function buildStockTradePlan(record) {
  const score = scoreRecord(record);
  const liquidity = inferLiquidity(record);
  const theme = inferMarketTheme(record);
  const stance =
    record.oiTrend === "下降"
      ? "股票避免新开仓，先观察期权资金是否重新回来。"
      : score >= 78 && liquidity.label !== "不足"
        ? "股票可以小仓试，等待 OI 和股价结构二次确认后再加。"
        : score >= 62
          ? "股票进入 watchlist，先等次日 OI、板块强度和股价关键位确认。"
          : "只观察产业逻辑和资金流，不急着交易股票。";

  return {
    stance,
    buy: [
      "股价不破关键支撑，或放量突破最近平台后再考虑买入股票。",
      `${record.hotContract || "最热远月合约"} 的 OI 次日继续增长，说明期权资金没有离场。`,
      `主题判断维持在“${theme.label}”，且板块不是单票孤立异动。`
    ],
    add: [
      "期权成交继续集中在 call 侧，C/P 没有快速回落。",
      "股票成交额、股价趋势和相对强度同步放大。",
      "新闻、财报、订单或产业链数据验证当前叙事。"
    ],
    sell: [
      "LEAP call OI 停止增长或转为下降，说明跟踪逻辑降级。",
      "股价跌破突破位或关键均线，且板块同步走弱。",
      "估值预期无法兑现，或产业催化被证伪。"
    ],
    risk: liquidity.label === "不足"
      ? "股票流动性不足时降低仓位，避免因为期权异动追高。"
      : "期权只作为资金流证据，实际交易计划以股票价格结构为准。"
  };
}

function renderStats() {
  const count = records.length || 1;
  const avgLeap = records.reduce((sum, r) => sum + number(r.leapRatio), 0) / count;
  const avgCp = records.reduce((sum, r) => sum + number(r.cpRatio), 0) / count;
  const streakCount = records.filter((r) => number(r.streak) >= 2).length;
  const strongCount = records.filter((r) => scoreRecord(normalizeRecord(r)) >= 75).length;
  els.sampleCount.textContent = records.length;
  els.avgLeap.textContent = avgLeap.toFixed(2);
  els.avgCp.textContent = avgCp.toFixed(2);
  els.streakCount.textContent = streakCount;
  els.strongCount.textContent = strongCount;
  els.sideSummary.textContent = strongCount ? `${strongCount} 个强信号需要写入观察报告` : "当前没有强信号，等待更多跨天确认";
}

function renderTickerList() {
  const rows = filteredRecords();
  if (!rows.some((record) => record.ticker === selectedTicker)) {
    selectedTicker = rows[0]?.ticker || records[0]?.ticker || "";
  }
  els.tickerList.innerHTML = rows
    .map((record) => `
      <button class="ticker-card ${record.ticker === selectedTicker ? "active" : ""}" data-ticker="${record.ticker}">
        <h4>${displayName(record)} <span class="tag ${badgeClass(record)}">${scoreRecord(record)}</span></h4>
        <p>${record.theme || "暂无主题逻辑"}</p>
      </button>
    `)
    .join("");

  document.querySelectorAll(".ticker-card").forEach((card) => {
    card.addEventListener("click", () => {
      selectedTicker = card.dataset.ticker;
      renderAll();
    });
  });
}

function generateNote(record) {
  const score = scoreRecord(record);
  const share = callShare(record);
  const theme = inferMarketTheme(record);
  const liquidity = inferLiquidity(record);
  const valuation = inferValuation(record);
  const research = inferResearchProfile(record);
  const plan = buildStockTradePlan(record);
  const ai = record.aiAnalysis;

  return `
    ${ai ? renderAiAnalysis(record, ai) : renderAiUnavailable()}
    ${renderPremarketSnapshot(record)}
    <section class="local-analysis-panel">
      <div class="section-head">
        <div>
          <p class="eyebrow">Local Rule Reference</p>
          <h3>本地规则参考</h3>
        </div>
        <span>非大模型分析，仅用于快速校验数据结构</span>
      </div>
    <div class="summary-grid">
      <article><span>主线判断</span><strong>${theme.label}</strong><small>${theme.score}/100</small></article>
      <article><span>流动性</span><strong>${liquidity.label}</strong><small>期权 ${compactNumber(liquidity.optionVolume)}</small></article>
      <article><span>估值预期</span><strong>${valuation.label}</strong><small>需结合财报验证</small></article>
      <article><span>研究深度</span><strong>${research.level}</strong><small>${research.industry}</small></article>
    </div>

    <h4>期权结构</h4>
    <p>${displayName(record)} 当前评分 ${score}/100。C/P ${number(record.cpRatio).toFixed(2)}，LEAP 比 ${number(record.leapRatio).toFixed(2)}，总期权成交 ${compactNumber(record.totalVolume)}，其中 call ${compactNumber(record.callVolume)}，call 占比 ${(share * 100).toFixed(1)}%。最热合约是 ${record.hotContract || "-"}，远月权利金流约 ${compactNumber(record.premiumFlow)}。</p>

    <h4>1. 是否是现在市场上的主线</h4>
    <p>判断：<strong>${theme.label}</strong>。${record.theme || "当前缺少明确主题标签。"} ${theme.label === "是" ? "它和当前强势主题、资金流和相对强度形成了较好共振。" : theme.label === "疑似" || theme.label === "疑似主线" ? "它具备主线苗头，但还需要板块内更多股票同步和新闻催化确认。" : "它更像个股异动，暂时不能当成市场主线处理。"}</p>

    <h4>2. 成交量是否充足</h4>
    <p>判断：<strong>${liquidity.label}</strong>。期权成交 ${compactNumber(record.totalVolume)}，股票成交额 ${liquidity.stockDollarVolume ? compactNumber(liquidity.stockDollarVolume) : "待补充"}。${liquidity.label === "充足" ? "这类标的适合进入交易计划，但远月合约仍要盯 bid-ask spread。" : liquidity.label === "不足" ? "流动性不足时不适合追价，尤其是远月合约。" : "可以研究，但仓位和订单方式要保守。"}</p>

    <h4>3. 估值是否有预期</h4>
    <p>判断：<strong>${valuation.label}</strong>。${record.catalyst || "目前还需要补充订单、财报、政策、产品周期或行业变化，才能判断估值是否有上修空间。"} 重点问题是：市场是否愿意给它更高倍数，还是当前价格已经充分反映预期。</p>

    <h4>4. 研究深度和产业链</h4>
    <p>研究深度：<strong>${research.level}</strong>。行业位置：${research.industry}。</p>
    <ul>
      <li>上游：${research.upstream}</li>
      <li>下游：${research.downstream}</li>
      <li>竞争/对标：${research.competitors}</li>
    </ul>

    <h4>5. 股票买入卖出计划</h4>
    <p>交易态度：<strong>${plan.stance}</strong></p>
    <div class="plan-grid">
      <section><h5>买入条件</h5><ul>${plan.buy.map((item) => `<li>${item}</li>`).join("")}</ul></section>
      <section><h5>加仓条件</h5><ul>${plan.add.map((item) => `<li>${item}</li>`).join("")}</ul></section>
      <section><h5>卖出/降级条件</h5><ul>${plan.sell.map((item) => `<li>${item}</li>`).join("")}</ul></section>
    </div>
    <p>${plan.risk}</p>

    <h4>雷点</h4>
    <p>${record.risk || "主要风险是 OI 不增长、bid-ask spread 过宽、公司催化无法兑现，或者这笔 call flow 其实是组合单的一部分。"}</p>

    <h4>期权链原始数据</h4>
    ${renderOptionChain(record)}
    </section>
  `;
}

function renderAiAnalysis(record, ai) {
  const plan = ai.stockTradePlan || {};
  const industry = ai.industryResearch || {};
  const flow = ai.optionFlowRead || {};
  const futuBrief = ai.futuStyleBrief || {};
  return `
    <section class="ai-panel">
      <div class="section-head">
        <div>
          <p class="eyebrow">AI Research</p>
          <h3>AI 基于富途真实数据的分析</h3>
        </div>
        <span>${record.ticker} · ${record.name || ""}</span>
      </div>
      <div class="summary-grid">
        <article><span>主线判断</span><strong>${ai.marketMainline?.verdict || "-"}</strong><small>${ai.marketMainline?.confidence ?? "-"} / 100</small></article>
        <article><span>流动性</span><strong>${ai.liquidity?.verdict || "-"}</strong><small>股票和期权合并判断</small></article>
        <article><span>估值预期</span><strong>${ai.valuationExpectation?.verdict || "-"}</strong><small>不编造估值数字</small></article>
        <article><span>研究深度</span><strong>${industry.level || "-"}</strong><small>产业链覆盖度</small></article>
      </div>
      ${renderFutuStyleBrief(futuBrief)}
      <h4>AI 对期权资金流的解读</h4>
      <p>${flow.summary || "暂无 AI 解读。"}</p>
      ${renderList("异常证据", flow.abnormalEvidence)}
      <h4>AI 产业链判断</h4>
      ${renderList("上游", industry.upstream)}
      ${renderList("下游", industry.downstream)}
      ${renderList("竞争/对标", industry.competitors)}
      ${renderList("关键问题", industry.keyQuestions)}
      <h4>AI 股票交易计划</h4>
      <p><strong>${plan.stance || "暂无明确态度"}</strong></p>
      <div class="plan-grid">
        <section><h5>买入股票条件</h5>${renderPlainList(plan.buyConditions)}</section>
        <section><h5>加仓股票条件</h5>${renderPlainList(plan.addConditions)}</section>
        <section><h5>卖出/降级条件</h5>${renderPlainList(plan.sellOrDowngradeConditions)}</section>
      </div>
      <p>${plan.invalidation || ""}</p>
      ${renderList("风险", ai.risks)}
      ${renderList("下一步研究", ai.nextResearchTasks)}
    </section>
  `;
}

function renderFutuStyleBrief(brief) {
  if (!brief || !Object.keys(brief).length) return "";
  return `
    <div class="futu-brief">
      <div class="futu-brief-head">
        <span>异动速读</span>
        <strong>${brief.headline || "期权异动结构解读"}</strong>
        <small>confidence ${brief.confidence ?? "-"}</small>
      </div>
      ${renderBriefBlock("背景/催化", brief.openingContext)}
      ${renderBriefBlock("板块与同行", brief.sectorAndPeers)}
      ${renderBriefBlock("期权成交", brief.optionTape)}
      ${renderBriefBlock("波动率与持仓", brief.volatilityAndPositioning)}
      ${renderBriefBlock("解读", brief.interpretation)}
      ${renderList("观察项", brief.watchItems)}
    </div>
  `;
}

function renderBriefBlock(title, body) {
  if (!body) return "";
  return `<article class="brief-block"><span>${title}</span><p>${body}</p></article>`;
}

function renderAiUnavailable() {
  return `
    <section class="ai-panel ai-missing">
      <div class="section-head">
        <div>
          <p class="eyebrow">AI Research</p>
          <h3>大模型研究未运行</h3>
        </div>
        <span>OPENAI_API_KEY 未配置或尚未执行 AI 分析</span>
      </div>
      <p>当前页面展示的是本地规则参考，不是大模型投研报告。配置 <code>OPENAI_API_KEY</code> 后运行 <code>npm run analyze:ai</code>，或等待盘后自动任务生成 AI 报告。</p>
    </section>
  `;
}

function renderPremarketSnapshot(record) {
  const snapshot = record.premarketSnapshot;
  if (!snapshot) {
    return `
      <section class="premarket-panel">
        <div class="section-head">
          <div>
            <p class="eyebrow">Premarket Check</p>
            <h3>盘前正股确认</h3>
          </div>
          <span>尚未拉取盘前快照</span>
        </div>
        <p>运行 <code>npm run premarket:futu</code> 后，这里会显示当前 Top5 标的的盘前价格、涨跌幅、成交量和市场状态。</p>
      </section>
    `;
  }
  const change = number(snapshot.change);
  const changeRate = number(snapshot.changeRate);
  const direction = change > 0 ? "good" : change < 0 ? "bad" : "warn";
  return `
    <section class="premarket-panel">
      <div class="section-head">
        <div>
          <p class="eyebrow">Premarket Check</p>
          <h3>盘前正股确认</h3>
        </div>
        <span>${snapshot.session || "unknown"} · ${snapshot.marketState || "-"}</span>
      </div>
      <div class="summary-grid">
        <article><span>盘前/最新价</span><strong>${formatPrice(snapshot.lastPrice)}</strong><small>昨收 ${formatPrice(snapshot.prevClose)}</small></article>
        <article><span>涨跌幅</span><strong class="${direction}">${change >= 0 ? "+" : ""}${formatPrice(change)}</strong><small>${changeRate >= 0 ? "+" : ""}${changeRate.toFixed(2)}%</small></article>
        <article><span>成交量</span><strong>${compactNumber(snapshot.volume)}</strong><small>成交额 ${compactNumber(snapshot.turnover)}</small></article>
        <article><span>更新时间</span><strong>${snapshot.quoteTime || "-"}</strong><small>${String(snapshot.capturedAt || "").slice(0, 19)}</small></article>
      </div>
      <p>这块数据用于验证盘后期权异动是否在次日盘前得到正股价格确认，不改变期权成交量 Top5 的原始排序。</p>
    </section>
  `;
}

function renderList(title, items) {
  if (!Array.isArray(items) || !items.length) return "";
  return `<h5>${title}</h5>${renderPlainList(items)}`;
}

function renderPlainList(items) {
  if (!Array.isArray(items) || !items.length) return "<p>暂无</p>";
  return `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
}

async function loadResearchSelection({ silent = false } = {}) {
  if (!els.researchSelectionHeadline) return;
  try {
    const [selectionResponse, reportsResponse] = await Promise.all([
      fetch("/api/research-selection/latest", { cache: "no-store" }),
      fetch("/api/research-reports", { cache: "no-store" })
    ]);
    if (!reportsResponse.ok) throw new Error((await reportsResponse.json()).error || "读取研报库失败");
    if (selectionResponse.ok) {
      const selectionPayload = await selectionResponse.json();
      researchSelection = selectionPayload.selection || selectionPayload;
    } else if (selectionResponse.status === 404) {
      researchSelection = null;
    } else {
      throw new Error((await selectionResponse.json()).error || "读取研报选股结果失败");
    }
    const reportsPayload = await reportsResponse.json();
    researchReports = reportsPayload.reports || [];
    renderResearchSelection();
  } catch (error) {
    renderResearchSelectionError(error.message);
    if (!silent) alert(error.message);
  }
}

async function uploadResearchReportFiles() {
  const files = Array.from(els.researchReportFiles?.files || []);
  if (!files.length) {
    alert("请选择要上传的 PDF 研报。");
    return;
  }
  const form = new FormData();
  files.forEach((file) => form.append("files", file));
  await runResearchAction(els.uploadResearchReports, "上传中...", async () => {
    const response = await fetch("/api/research-reports/upload", { method: "POST", body: form });
    if (!response.ok) throw new Error((await response.json()).error || "上传失败");
    const payload = await response.json();
    alert(`已处理 ${payload.imported?.length || 0} 份研报。`);
  });
}

async function importResearchReportDirectory() {
  await runResearchAction(els.importResearchReports, "导入中...", async () => {
    const response = await fetch("/api/research-reports/import", { method: "POST" });
    if (!response.ok) throw new Error((await response.json()).error || "目录导入失败");
    const payload = await response.json();
    alert(`已从目录导入 ${payload.imported?.length || 0} 份研报。`);
  });
}

async function runResearchSelectionAnalysis() {
  await runResearchAction(els.runResearchSelection, "分析中...", async () => {
    const response = await fetch("/api/research-selection/run", { method: "POST" });
    if (!response.ok) throw new Error((await response.json()).error || "研报分析失败");
    const payload = await response.json();
    researchSelection = payload.selection || payload || null;
  });
}

async function runResearchSelectionAiAnalysis() {
  const accepted = window.confirm(
    "将把压缩后的研报片段、候选公司和证据摘录发送到 DeepSeek API 做结构化拆解。确认继续？"
  );
  if (!accepted) return;
  await runResearchAction(els.runResearchAiSelection, "AI分析中...", async () => {
    const response = await fetch("/api/research-selection/run-ai", { method: "POST" });
    if (!response.ok) throw new Error((await response.json()).error || "DeepSeek AI分析失败");
    const payload = await response.json();
    researchSelection = payload.selection || payload || null;
  });
}

async function runResearchAction(button, busyText, action) {
  const previousText = button?.textContent || "";
  try {
    if (button) {
      button.disabled = true;
      button.textContent = busyText;
    }
    await action();
    await loadResearchSelection({ silent: true });
  } catch (error) {
    renderResearchSelectionError(error.message);
    alert(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = previousText;
    }
  }
}

function renderResearchSelection(reports = researchReports) {
  if (!els.researchSelectionHeadline) return;
  const summary = researchSelection?.summary || {};
  const candidates = researchSelection?.candidates || [];
  const themes = researchSelection?.themes || [];
  const aiStatus = researchSelection?.aiStatus || {};
  const runDate = summary.runDate || researchSelection?.runDate || "-";
  const generatedAt = summary.generatedAt || researchSelection?.generatedAt || "";
  els.researchSelectionHeadline.textContent = researchSelection
    ? `最新批次 ${runDate}：${candidates.length} 个候选，来自 ${summary.reportCount ?? 0} 份研报。`
    : "暂无研报选股结果。请先导入研报并运行分析。";
  els.researchSelectionMeta.innerHTML = [
    ["研报数", summary.reportCount ?? reports.length],
    ["候选数", candidates.length],
    ["AI状态", aiStatus.status || "unknown"],
    ["模型", researchSelection?.model || "-"],
    ["更新时间", generatedAt ? String(generatedAt).slice(0, 19).replace("T", " ") : "-"]
  ].map(([label, value]) => `<article><span>${label}</span><strong>${escapeHtmlText(value)}</strong></article>`).join("");

  els.researchThemeGrid.innerHTML = themes.length
    ? themes.slice(0, 8).map((theme) => `
      <article>
        <div class="cn-theme-head">
          <strong>${escapeHtmlText(theme.theme || "-")}</strong>
          <span>${number(theme.count).toFixed(0)}</span>
        </div>
        <p>研报共识密度：${number(theme.count).toFixed(0)} 条证据</p>
      </article>
    `).join("")
    : `<article><strong>暂无主线</strong><p>导入可抽文本 PDF 后运行分析。</p></article>`;

  els.researchReportRows.innerHTML = reports.length
    ? reports.map((report) => `
      <tr>
        <td><strong>${escapeHtmlText(report.fileName || "-")}</strong><div class="small">${escapeHtmlText(report.broker || "")}</div></td>
        <td>${escapeHtmlText(report.title || "-")}<div class="small">${escapeHtmlText(report.errorMessage || "")}</div></td>
        <td>${strategyPill(report.status || "-", researchStatusTone(report.status))}</td>
        <td>${compactNumber(report.textChars || 0)}</td>
        <td>${report.uploadedAt ? String(report.uploadedAt).slice(0, 19).replace("T", " ") : "-"}</td>
      </tr>
    `).join("")
    : `<tr><td colspan="5">研报库为空。可上传 PDF，或把 PDF 放入 <code>data/research-inbox</code> 后点击导入目录。</td></tr>`;

  els.researchCandidateRows.innerHTML = candidates.length
    ? candidates.map((row, index) => {
      const key = row.tsCode || row.name || String(index);
      return `
        <tr class="research-main-row ${expandedResearchCandidate === key ? "expanded" : ""}" data-key="${escapeHtmlText(key)}">
          <td>${index + 1}</td>
          <td><strong>${escapeHtmlText(row.name || "-")}</strong></td>
          <td>${escapeHtmlText(row.tsCode || "-")}</td>
          <td>${strategyPill(row.theme || "-", "neutral")}</td>
          <td>${escapeHtmlText(row.industry || "-")}</td>
          <td>${escapeHtmlText(row.chainSegment || "-")}</td>
          <td><strong>${number(row.totalScore).toFixed(1)}</strong></td>
          <td>${number(row.scores?.mainline).toFixed(1)}</td>
          <td>${number(row.scores?.priceLogic).toFixed(1)}</td>
          <td>${number(row.scores?.barrier).toFixed(1)}</td>
          <td>${number(row.evidenceCount).toFixed(0)}</td>
          <td>${number(row.scores?.technical).toFixed(1)}</td>
          <td>${row.tradable ? "是" : "否"}</td>
        </tr>
        ${expandedResearchCandidate === key ? renderResearchCandidateDetail(row) : ""}
      `;
    }).join("")
    : `<tr><td colspan="13">暂无候选。导入 3-5 篇可抽文本研报后运行分析。</td></tr>`;

  document.querySelectorAll(".research-main-row[data-key]").forEach((row) => {
    row.addEventListener("click", () => {
      expandedResearchCandidate = expandedResearchCandidate === row.dataset.key ? "" : row.dataset.key;
      renderResearchSelection(reports);
    });
  });
  hydrateResearchKlines();
}

function renderResearchCandidateDetail(row) {
  const technical = row.technical || {};
  return `
    <tr class="strategy-detail-row">
      <td colspan="13">
        <div class="strategy-detail-card">
          <section>
            <h4>四层逻辑</h4>
            <p><strong>主线：</strong>${escapeHtmlText(row.theme || "-")}</p>
            <p><strong>涨价逻辑：</strong>${escapeHtmlText(row.priceLogic || "-")}</p>
            <p><strong>壁垒原因：</strong>${escapeHtmlText(row.barrierReason || "-")}</p>
            <p><strong>公司确认：</strong>${escapeHtmlText(row.explanation || "-")}</p>
          </section>
          <section>
            <h4>评分拆解</h4>
            <div class="strategy-score-bars">
              ${renderScoreBar("主线强度 20%", row.scores?.mainline)}
              ${renderScoreBar("涨价逻辑 25%", row.scores?.priceLogic)}
              ${renderScoreBar("壁垒质量 25%", row.scores?.barrier)}
              ${renderScoreBar("公司证据 15%", row.scores?.companyEvidence)}
              ${renderScoreBar("技术确认 15%", row.scores?.technical)}
            </div>
          </section>
          <section>
            <h4>研报证据</h4>
            ${renderResearchScoreDetails(row.scoreDetails)}
            ${renderResearchEvidenceV2(row.evidence)}
          </section>
          <section>
            <h4>技术面确认</h4>
            <div class="strategy-tech-list">
              <span>趋势 ${escapeHtmlText(technical.trendState || "-")}</span>
              <span>风险 ${escapeHtmlText(technical.riskState || "-")}</span>
              <span>MA20 ${formatPrice(technical.technical?.ma20)}</span>
              <span>MA60 ${formatPrice(technical.technical?.ma60)}</span>
              <span>RSI ${formatPrice(technical.technical?.rsi14)}</span>
              <span>量比 ${formatPrice(technical.technical?.volumeRatio)}</span>
            </div>
            ${renderResearchKlineShell(row)}
          </section>
        </div>
      </td>
    </tr>
  `;
}

function renderResearchKlineShell(row) {
  if (!row.tradable || !row.tsCode) return `<p class="small">未匹配 A 股代码，暂不展示 K 线。</p>`;
  return `
    <div class="research-kline-card">
      <div class="research-kline-head">
        <strong>近期走势 K线</strong>
        <span>${escapeHtmlText(row.tsCode)} · 最近120个交易日</span>
      </div>
      <div class="research-kline-chart" data-kline-code="${escapeHtmlText(row.tsCode)}">加载K线...</div>
    </div>
  `;
}

function hydrateResearchKlines() {
  document.querySelectorAll(".research-kline-chart[data-kline-code]").forEach((target) => {
    const code = target.dataset.klineCode || "";
    if (!code || target.dataset.loaded === "1") return;
    target.dataset.loaded = "1";
    loadResearchKline(code, target);
  });
}

async function loadResearchKline(code, target) {
  try {
    let payload = researchKlineCache.get(code);
    if (!payload) {
      const response = await fetch(`/api/research-kline?ts_code=${encodeURIComponent(code)}&days=120`, { cache: "no-store" });
      if (!response.ok) throw new Error((await response.json()).error || "K线读取失败");
      payload = await response.json();
      researchKlineCache.set(code, payload);
    }
    target.innerHTML = renderResearchKlineChart(payload?.bars || []);
  } catch (error) {
    target.innerHTML = `<div class="research-kline-empty">${escapeHtmlText(error.message || "K线加载失败")}</div>`;
  }
}

function renderResearchKlineChart(bars) {
  const rows = Array.isArray(bars) ? bars.filter((bar) => number(bar.high) > 0 && number(bar.low) > 0) : [];
  if (rows.length < 10) return `<div class="research-kline-empty">K线样本不足</div>`;
  const width = 720;
  const height = 280;
  const pad = { left: 42, right: 16, top: 14, bottom: 48 };
  const priceBottom = 205;
  const volumeTop = 222;
  const plotWidth = width - pad.left - pad.right;
  const highs = rows.map((bar) => number(bar.high));
  const lows = rows.map((bar) => number(bar.low));
  const maxPrice = Math.max(...highs);
  const minPrice = Math.min(...lows);
  const priceRange = Math.max(maxPrice - minPrice, 0.01);
  const maxVolume = Math.max(...rows.map((bar) => number(bar.volume)), 1);
  const step = plotWidth / rows.length;
  const candleWidth = Math.max(2.4, Math.min(8, step * 0.58));
  const closes = rows.map((bar) => number(bar.close));
  const ma20 = movingAverage(closes, 20);
  const ma60 = movingAverage(closes, 60);
  const xFor = (index) => pad.left + index * step + step / 2;
  const yFor = (price) => pad.top + (maxPrice - price) / priceRange * (priceBottom - pad.top);
  const volumeY = (volume) => height - pad.bottom - (volume / maxVolume) * (height - pad.bottom - volumeTop);
  const priceTicks = [maxPrice, minPrice + priceRange * 0.5, minPrice];
  const dateLabels = [rows[0], rows[Math.floor(rows.length / 2)], rows[rows.length - 1]];
  const candles = rows.map((bar, index) => {
    const open = number(bar.open);
    const close = number(bar.close);
    const x = xFor(index);
    const up = close >= open;
    const color = up ? "#d14b3f" : "#178a5c";
    const yOpen = yFor(open);
    const yClose = yFor(close);
    const bodyY = Math.min(yOpen, yClose);
    const bodyHeight = Math.max(Math.abs(yClose - yOpen), 1);
    const volumeHeight = height - pad.bottom - volumeY(number(bar.volume));
    return `
      <line x1="${x.toFixed(2)}" x2="${x.toFixed(2)}" y1="${yFor(number(bar.high)).toFixed(2)}" y2="${yFor(number(bar.low)).toFixed(2)}" stroke="${color}" stroke-width="1" />
      <rect x="${(x - candleWidth / 2).toFixed(2)}" y="${bodyY.toFixed(2)}" width="${candleWidth.toFixed(2)}" height="${bodyHeight.toFixed(2)}" fill="${color}" rx="0.8" />
      <rect x="${(x - candleWidth / 2).toFixed(2)}" y="${volumeY(number(bar.volume)).toFixed(2)}" width="${candleWidth.toFixed(2)}" height="${Math.max(volumeHeight, 1).toFixed(2)}" fill="${color}" opacity="0.24" />
    `;
  }).join("");
  return `
    <svg class="research-kline-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="最近K线图">
      <rect x="0" y="0" width="${width}" height="${height}" fill="#fbfffd" />
      ${priceTicks.map((tick) => `
        <line x1="${pad.left}" x2="${width - pad.right}" y1="${yFor(tick).toFixed(2)}" y2="${yFor(tick).toFixed(2)}" stroke="#e2ece7" />
        <text x="8" y="${(yFor(tick) + 4).toFixed(2)}" fill="#6f7973" font-size="11">${formatPrice(tick)}</text>
      `).join("")}
      <line x1="${pad.left}" x2="${width - pad.right}" y1="${volumeTop}" y2="${volumeTop}" stroke="#edf1ef" />
      ${candles}
      ${renderMaPath(ma20, xFor, yFor, "#315f9b")}
      ${renderMaPath(ma60, xFor, yFor, "#9d6a16")}
      ${dateLabels.map((bar, index) => `
        <text x="${index === 0 ? pad.left : index === 1 ? width / 2 : width - pad.right - 58}" y="${height - 14}" fill="#6f7973" font-size="11">${formatKlineDate(bar.date)}</text>
      `).join("")}
      <text x="${width - 144}" y="22" fill="#315f9b" font-size="11">MA20</text>
      <text x="${width - 94}" y="22" fill="#9d6a16" font-size="11">MA60</text>
    </svg>
  `;
}

function renderMaPath(values, xFor, yFor, color) {
  const points = values
    .map((value, index) => (value ? `${xFor(index).toFixed(2)},${yFor(value).toFixed(2)}` : ""))
    .filter(Boolean);
  if (points.length < 2) return "";
  return `<polyline points="${points.join(" ")}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />`;
}

function movingAverage(values, windowSize) {
  return values.map((_, index) => {
    if (index + 1 < windowSize) return null;
    const slice = values.slice(index + 1 - windowSize, index + 1);
    return slice.reduce((sum, value) => sum + number(value), 0) / windowSize;
  });
}

function formatKlineDate(value) {
  const text = String(value || "");
  return /^\d{8}$/.test(text) ? `${text.slice(4, 6)}/${text.slice(6, 8)}` : text.slice(0, 10);
}

function formatCnReportDate(value) {
  const text = String(value || "").trim();
  if (!text) return "-";
  if (/^\d{8}$/.test(text)) return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  return text;
}

function renderResearchScoreDetails(details) {
  if (!details) return "";
  const groups = [
    ["主线", details.mainline],
    ["涨价", details.priceLogic],
    ["壁垒", details.barrier],
    ["公司", details.companyEvidence]
  ].filter(([, items]) => Array.isArray(items) && items.length);
  if (!groups.length) return "";
  return `
    <div class="research-score-details">
      <strong>评分依据</strong>
      ${groups.map(([label, items]) => `
        <p><span>${escapeHtmlText(label)}：</span>${items.map((item) => escapeHtmlText(item)).join("；")}</p>
      `).join("")}
      ${details.note ? `<small>${escapeHtmlText(details.note)}</small>` : ""}
    </div>
  `;
}

function renderResearchEvidence(items) {
  if (!Array.isArray(items) || !items.length) return "<p>暂无研报摘录。</p>";
  return `<ul class="research-evidence-list">${items.map((item) => `
    <li><strong>${escapeHtmlText(item.reportTitle || `报告 ${item.reportId || ""}`)}</strong>：${escapeHtmlText(item.excerpt || "-")}</li>
  `).join("")}</ul>`;
}

function renderResearchEvidenceV2(items) {
  if (!Array.isArray(items) || !items.length) return "<p>暂无研报摘录。</p>";
  return `<ul class="research-evidence-list">${items.map((item) => `
    <li>
      <div class="research-evidence-meta">
        <strong>${escapeHtmlText(item.reportTitle || `报告 ${item.reportId || ""}`)}</strong>
        <span>${escapeHtmlText(formatResearchEvidenceDate(item.reportDate) || "报告日期未识别")}</span>
        ${item.broker ? `<span>${escapeHtmlText(item.broker)}</span>` : ""}
      </div>
      <p>${escapeHtmlText(item.excerpt || "-")}</p>
      ${item.fileName ? `<small>${escapeHtmlText(item.fileName)}</small>` : ""}
    </li>
  `).join("")}</ul>`;
}

function formatResearchEvidenceDate(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (/^\d{8}$/.test(text)) return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? text.slice(0, 20) : date.toISOString().slice(0, 10);
}

function renderResearchSelectionError(message) {
  if (els.researchSelectionHeadline) els.researchSelectionHeadline.textContent = message;
  if (els.researchSelectionMeta) els.researchSelectionMeta.innerHTML = "";
  if (els.researchThemeGrid) els.researchThemeGrid.innerHTML = "";
  if (els.researchCandidateRows) els.researchCandidateRows.innerHTML = `<tr><td colspan="13">${escapeHtmlText(message)}</td></tr>`;
  if (els.researchReportRows) els.researchReportRows.innerHTML = `<tr><td colspan="5">${escapeHtmlText(message)}</td></tr>`;
}

function researchStatusTone(status) {
  if (status === "parsed") return "green";
  if (status === "duplicate") return "cream";
  if (String(status || "").includes("failed")) return "red";
  return "orange";
}

async function loadResearchBrief({ silent = false } = {}) {
  try {
    const response = await fetch("/api/research-brief/latest", { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "主线内参生成失败");
    researchBrief = await response.json();
    renderResearchBriefV2();
  } catch (error) {
    if (!silent) alert(error.message);
  }
}

async function loadResearchBriefV2({ silent = false } = {}) {
  try {
    const response = await fetch("/api/research-brief/latest", { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "Research brief load failed");
    researchBrief = await response.json();
    selectedResearchBriefHistoryId = researchBrief.historyId || researchBrief.historyRecord?.id || null;
    selectedResearchBriefDate = (researchBrief.historyRecord?.briefDate || researchBrief.generatedAt || new Date().toISOString()).slice(0, 10);
    const dateInput = document.querySelector("#researchBriefDate");
    if (dateInput) dateInput.value = selectedResearchBriefDate;
    renderResearchBriefV2();
    await loadResearchBriefHistory({ silent: true });
  } catch (error) {
    if (!silent) alert(error.message);
  }
}

async function generateAiResearchBrief() {
  const button = document.querySelector("#generateAiResearchBrief");
  const previous = button?.textContent || "";
  try {
    if (button) {
      button.disabled = true;
      button.textContent = "生成中...";
    }
    const response = await fetch("/api/research-brief/generate-ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ triggerType: "manual", windowDays: 7 })
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "AI brief generation failed");
    researchBrief = payload.brief || null;
    selectedResearchBriefHistoryId = payload.record?.id || researchBrief?.historyId || null;
    selectedResearchBriefDate = (payload.record?.briefDate || researchBrief?.generatedAt || new Date().toISOString()).slice(0, 10);
    const dateInput = document.querySelector("#researchBriefDate");
    if (dateInput) dateInput.value = selectedResearchBriefDate;
    renderResearchBriefV2();
    await loadResearchBriefHistory({ silent: true });
  } catch (error) {
    await loadResearchBriefHistory({ silent: true });
    alert(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = previous;
    }
  }
}

async function loadResearchBriefHistory({ silent = false } = {}) {
  const dateInput = document.querySelector("#researchBriefDate");
  const date = dateInput?.value || selectedResearchBriefDate || new Date().toISOString().slice(0, 10);
  selectedResearchBriefDate = date;
  try {
    const response = await fetch(`/api/research-brief/history?date=${encodeURIComponent(date)}`, { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "Research brief history load failed");
    const payload = await response.json();
    researchBriefHistory = payload.records || [];
    renderResearchBriefHistory();
  } catch (error) {
    researchBriefHistory = [];
    renderResearchBriefHistory();
    if (!silent) alert(error.message);
  }
}

async function loadResearchBriefHistoryRecord(id) {
  const response = await fetch(`/api/research-brief/history/${encodeURIComponent(id)}`, { cache: "no-store" });
  if (!response.ok) throw new Error((await response.json()).error || "Research brief history record load failed");
  const payload = await response.json();
  researchBrief = payload.record?.brief || null;
  selectedResearchBriefHistoryId = payload.record?.id || id;
  renderResearchBriefV2();
  renderResearchBriefHistory();
}

async function deleteResearchBriefHistory(id) {
  if (!confirm("确定删除这条内参历史记录吗？")) return;
  const response = await fetch(`/api/research-brief/history/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) throw new Error((await response.json()).error || "Delete failed");
  if (selectedResearchBriefHistoryId === id) {
    selectedResearchBriefHistoryId = null;
    researchBrief = null;
  }
  await loadResearchBriefHistory({ silent: true });
  if (!researchBrief) await loadResearchBriefV2({ silent: true });
}

async function runDatayesHotReports() {
  const keywords = document.querySelector("#datayesKeywords")?.value || "";
  const button = document.querySelector("#runDatayesHotReports");
  const previous = button?.textContent || "";
  try {
    if (button) {
      button.disabled = true;
      button.textContent = "任务运行中...";
    }
    const response = await fetch("/api/datayes/hot-reports/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywords, windowDays: 7 })
    });
    if (!response.ok) throw new Error((await response.json()).error || "热门研报任务失败");
    const payload = await response.json();
    researchBrief = payload.brief || null;
    renderResearchBriefV2();
    alert(payload.message || "任务已完成");
  } catch (error) {
    alert(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = previous;
    }
  }
}

async function runDatayesHotReportsV2() {
  const keywords = document.querySelector("#datayesKeywords")?.value || "";
  const button = document.querySelector("#runDatayesHotReports");
  const previous = button?.textContent || "";
  try {
    if (button) {
      button.disabled = true;
      button.textContent = "抓取并入库中...";
    }
    const response = await fetch("/api/datayes/hot-reports/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywords, windowDays: 90, limit: 8 })
    });
    if (!response.ok) throw new Error((await response.json()).error || "热门研报任务失败");
    const payload = await response.json();
    researchBrief = payload.brief || null;
    renderResearchBriefV2();
    alert(payload.message || "研报抓取与入库已完成");
  } catch (error) {
    alert(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = previous;
    }
  }
}

function renderResearchBriefV2() {
  if (!document.querySelector("#researchBriefView")) return;
  const brief = researchBrief;
  if (!brief) {
    document.querySelector("#briefMetricGrid").innerHTML = "";
    document.querySelector("#briefAlert").innerHTML = "等待生成主线内参。";
    document.querySelector("#briefAiSections").innerHTML = "";
    renderResearchBriefHistory();
    return;
  }
  document.querySelector("#briefSubtitle").textContent = `生成时间 ${formatResearchEvidenceDate(brief.generatedAt)} · ${brief.source || "research-db"} · ${brief.model || ""}`;
  document.querySelector("#briefMetricGrid").innerHTML = (brief.metrics || []).map((metric) => `
    <article>
      <span>${escapeHtmlText(metric.label)}</span>
      <strong>${escapeHtmlText(metric.value)}</strong>
      ${metric.note ? `<small>${escapeHtmlText(metric.note)}</small>` : ""}
    </article>
  `).join("");
  document.querySelector("#briefAlert").innerHTML = `<strong>${brief.status === "failed" ? "AI 生成失败" : "主线提示"}</strong><p>${escapeHtmlText(brief.errorMessage || brief.coreSummary || brief.alert || "-")}</p>`;
  document.querySelector("#briefAiSections").innerHTML = renderAiResearchBriefSections(brief);
  renderResearchBriefHistory();
  document.querySelector("#briefTimeline").innerHTML = (brief.themes || []).map((theme, index) => `
    <article class="brief-timeline-item tone-${escapeHtmlText(theme.tone || "blue")}">
      <div class="brief-date">${index < 3 ? "TOP" + (index + 1) : "近7日"}</div>
      <div>
        <h4>${escapeHtmlText(theme.title)}</h4>
        <p>${escapeHtmlText((theme.bullets || [])[0] || theme.subtitle || "")}</p>
        <small>${escapeHtmlText((theme.reports || []).slice(0, 2).join(" / ") || "等待更多研报证据")}</small>
      </div>
    </article>
  `).join("");
  document.querySelector("#briefHotReports").innerHTML = (brief.hotReports || []).map((report) => `
    <article>
      <div>
        <strong>${escapeHtmlText(report.title)}</strong>
        <p>${escapeHtmlText(report.broker || "-")} · ${escapeHtmlText(report.date || "-")} · ${escapeHtmlText(report.status || "-")}</p>
      </div>
      <span>${number(report.heat).toFixed(0)}</span>
    </article>
  `).join("");
  const acquisitionTarget = document.querySelector("#briefReportAcquisition");
  if (acquisitionTarget) acquisitionTarget.innerHTML = renderReportAcquisition(brief.reportAcquisition || {});
  document.querySelector("#briefMarketStructure").innerHTML = (brief.marketStructure || []).map((item) => `
    <article>
      <strong>${escapeHtmlText(item.title)}</strong>
      <p>${escapeHtmlText(item.body)}</p>
    </article>
  `).join("");
  document.querySelector("#briefChainSections").innerHTML = (brief.chainSections || []).map((section) => `
    <section class="brief-chain-section tone-${escapeHtmlText(section.tone || "blue")}">
      <h3>${escapeHtmlText(section.title)}</h3>
      <div class="brief-chain-grid">
        ${(section.cards || []).map((card) => `
          <article>
            <strong>${escapeHtmlText(card.name)} ${card.code ? `<small>${escapeHtmlText(card.code)}</small>` : ""}</strong>
            <h4>${escapeHtmlText(card.title || "-")}</h4>
            <p>${escapeHtmlText(card.body || "-")}</p>
            <div>${(card.tags || []).map((tag) => `<span>${escapeHtmlText(tag)}</span>`).join("")}</div>
          </article>
        `).join("")}
      </div>
    </section>
  `).join("");
}

function renderResearchBrief() {
  if (!document.querySelector("#researchBriefView")) return;
  const brief = researchBrief;
  if (!brief) {
    document.querySelector("#briefMetricGrid").innerHTML = "";
    document.querySelector("#briefAlert").innerHTML = "等待生成主线内参。";
    return;
  }
  document.querySelector("#briefSubtitle").textContent = `生成时间 ${formatResearchEvidenceDate(brief.generatedAt)} · ${brief.source || "research-db"}`;
  document.querySelector("#briefMetricGrid").innerHTML = (brief.metrics || []).map((metric) => `
    <article>
      <span>${escapeHtmlText(metric.label)}</span>
      <strong>${escapeHtmlText(metric.value)}</strong>
    </article>
  `).join("");
  document.querySelector("#briefAlert").innerHTML = `<strong>主线提示</strong><p>${escapeHtmlText(brief.alert || "-")}</p>`;
  document.querySelector("#briefTimeline").innerHTML = (brief.themes || []).map((theme, index) => `
    <article class="brief-timeline-item tone-${escapeHtmlText(theme.tone || "blue")}">
      <div class="brief-date">${index < 3 ? "6/" + String(15 - index).padStart(2, "0") : "近7日"}</div>
      <div>
        <h4>${escapeHtmlText(theme.title)}</h4>
        <p>${escapeHtmlText((theme.bullets || [])[0] || theme.subtitle || "")}</p>
        <small>${escapeHtmlText((theme.reports || []).slice(0, 2).join(" / ") || "等待更多研报证据")}</small>
      </div>
    </article>
  `).join("");
  document.querySelector("#briefHotReports").innerHTML = (brief.hotReports || []).map((report) => `
    <article>
      <div>
        <strong>${escapeHtmlText(report.title)}</strong>
        <p>${escapeHtmlText(report.broker || "-")} · ${escapeHtmlText(report.date || "-")} · ${escapeHtmlText(report.status || "-")}</p>
      </div>
      <span>${number(report.heat).toFixed(0)}</span>
    </article>
  `).join("");
  const acquisition = brief.reportAcquisition || {};
  const acquisitionTarget = document.querySelector("#briefReportAcquisition");
  if (acquisitionTarget) {
    acquisitionTarget.innerHTML = renderReportAcquisition(acquisition);
  }
  document.querySelector("#briefMarketStructure").innerHTML = (brief.marketStructure || []).map((item) => `
    <article>
      <strong>${escapeHtmlText(item.title)}</strong>
      <p>${escapeHtmlText(item.body)}</p>
    </article>
  `).join("");
  document.querySelector("#briefChainSections").innerHTML = (brief.chainSections || []).map((section) => `
    <section class="brief-chain-section tone-${escapeHtmlText(section.tone || "blue")}">
      <h3>${escapeHtmlText(section.title)}</h3>
      <div class="brief-chain-grid">
        ${(section.cards || []).map((card) => `
          <article>
            <strong>${escapeHtmlText(card.name)} ${card.code ? `<small>${escapeHtmlText(card.code)}</small>` : ""}</strong>
            <h4>${escapeHtmlText(card.title || "-")}</h4>
            <p>${escapeHtmlText(card.body || "-")}</p>
            <div>${(card.tags || []).map((tag) => `<span>${escapeHtmlText(tag)}</span>`).join("")}</div>
          </article>
        `).join("")}
      </div>
    </section>
  `).join("");
}

function renderResearchBriefHistory() {
  const target = document.querySelector("#researchBriefHistoryList");
  if (!target) return;
  if (!researchBriefHistory.length) {
    target.innerHTML = `<article class="brief-history-empty">该日期暂无 AI 内参记录，可点击“生成AI内参”创建一条。</article>`;
    return;
  }
  target.innerHTML = researchBriefHistory.map((record) => `
    <article class="${selectedResearchBriefHistoryId === record.id ? "active" : ""}">
      <button type="button" data-brief-history-id="${record.id}">
        <strong>${escapeHtmlText(formatBriefTime(record.generatedAt))}</strong>
        <span>${escapeHtmlText(formatBriefTrigger(record.triggerType))}</span>
        <small>${escapeHtmlText(record.status)} · ${escapeHtmlText(record.model || "-")} · 研报${number(record.reportCount)} / 主线${number(record.themeCount)} / 个股${number(record.stockCount)}</small>
        ${record.errorMessage ? `<em>${escapeHtmlText(record.errorMessage)}</em>` : ""}
      </button>
      <button class="brief-history-delete" type="button" data-brief-delete-id="${record.id}">删除</button>
    </article>
  `).join("");
  target.querySelectorAll("[data-brief-history-id]").forEach((button) => {
    button.addEventListener("click", () => {
      loadResearchBriefHistoryRecord(Number(button.dataset.briefHistoryId)).catch((error) => alert(error.message));
    });
  });
  target.querySelectorAll("[data-brief-delete-id]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      deleteResearchBriefHistory(Number(button.dataset.briefDeleteId)).catch((error) => alert(error.message));
    });
  });
}

function renderAiResearchBriefSections(brief = {}) {
  const mainThemes = Array.isArray(brief.mainThemes) ? brief.mainThemes : [];
  const tracking = Array.isArray(brief.trackingDirections) ? brief.trackingDirections : [];
  const quickScans = Array.isArray(brief.quickScans) ? brief.quickScans : [];
  const resonance = Array.isArray(brief.resonance) ? brief.resonance : [];
  const external = Array.isArray(brief.externalSupplements) ? brief.externalSupplements : [];
  if (!mainThemes.length && !tracking.length && !quickScans.length && !resonance.length && !external.length) return "";
  return `
    ${brief.marketPulse ? `
      <section class="brief-ai-market">
        <strong>${escapeHtmlText(brief.marketPulse.title || "盘面")}</strong>
        <p>${escapeHtmlText(brief.marketPulse.body || brief.marketPulse.summary || "")}</p>
      </section>
    ` : ""}
    ${mainThemes.map((theme, index) => `
      <section class="brief-ai-theme tone-${escapeHtmlText(theme.tone || ["orange", "blue", "cyan", "pink"][index % 4])}">
        <div class="brief-block-head">
          <strong>${escapeHtmlText(theme.title || `主线${index + 1}`)}</strong>
          <span>${escapeHtmlText(theme.summary || "")}</span>
        </div>
        <div class="brief-ai-card-grid">
          ${(theme.evidenceCards || theme.cards || []).map((card) => `
            <article>
              <div>
                <strong>${escapeHtmlText(card.title || "-")}</strong>
                <span>${"★".repeat(Math.max(1, Math.min(5, Number(card.stars || 3))))}</span>
              </div>
              <p>${escapeHtmlText(card.body || card.summary || "-")}</p>
              <small>${escapeHtmlText(card.sourceType || "research")} ${Array.isArray(card.reportIds) && card.reportIds.length ? `#${card.reportIds.join(" #")}` : ""}</small>
              <div class="brief-ai-tags">
                ${(card.tags || []).map((tag) => `<b>${escapeHtmlText(tag)}</b>`).join("")}
                ${(card.stocks || []).slice(0, 5).map((stock) => `<b>${escapeHtmlText(stock.name || stock.tsCode || stock)}</b>`).join("")}
              </div>
            </article>
          `).join("")}
        </div>
      </section>
    `).join("")}
    ${tracking.length ? renderBriefMiniSection("追踪方向", tracking) : ""}
    ${quickScans.length ? renderBriefMiniSection("更多赛道速览", quickScans) : ""}
    ${resonance.length ? renderBriefMiniSection("观点共振", resonance) : ""}
    ${external.length ? renderBriefMiniSection("外部补充", external) : ""}
  `;
}

function renderBriefMiniSection(title, rows) {
  return `
    <section class="brief-ai-mini">
      <div class="brief-block-head"><strong>${escapeHtmlText(title)}</strong><span>${rows.length} 条</span></div>
      <div class="brief-ai-mini-grid">
        ${rows.map((row) => `
          <article>
            <strong>${escapeHtmlText(row.title || "-")}</strong>
            <p>${escapeHtmlText(row.body || row.summary || "")}</p>
            ${Array.isArray(row.chain) ? `<small>${row.chain.map(escapeHtmlText).join(" -> ")}</small>` : ""}
            <div class="brief-ai-tags">${(row.tags || []).map((tag) => `<b>${escapeHtmlText(tag)}</b>`).join("")}</div>
          </article>
        `).join("")}
      </div>
    </section>
  `;
}

function formatBriefTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value || "-") : date.toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit" });
}

function formatBriefTrigger(value) {
  if (value === "manual") return "手动生成";
  if (value === "auto-datayes-finish") return "爬虫自动";
  return value || "生成";
}

function renderReportAcquisition(acquisition = {}) {
  const statusCards = Array.isArray(acquisition.statusCards) ? acquisition.statusCards : [];
  const channels = Array.isArray(acquisition.channels) ? acquisition.channels : [];
  const pipeline = Array.isArray(acquisition.pipeline) ? acquisition.pipeline : [];
  return `
    <div class="brief-crawler-summary">
      <div>
        <strong>${escapeHtmlText(acquisition.title || "研报获取中枢")}</strong>
        <p>${escapeHtmlText(acquisition.summary || "等待研报入库后生成来源和采集链路。")}</p>
      </div>
      <span>${escapeHtmlText(acquisition.crawlerAnswer || "可接入登录态爬虫、手工上传和公开站点适配器。")}</span>
    </div>
    <div class="brief-crawler-metrics">
      ${statusCards.map((item) => `
        <article>
          <span>${escapeHtmlText(item.label || "-")}</span>
          <strong>${escapeHtmlText(item.value || "-")}</strong>
          <small>${escapeHtmlText(item.note || "")}</small>
        </article>
      `).join("")}
    </div>
    <div class="brief-crawler-channels">
      ${channels.map((channel) => `
        <article>
          <div>
            <strong>${escapeHtmlText(channel.name || "-")}</strong>
            <span>${escapeHtmlText(channel.mode || "-")}</span>
          </div>
          <p>${escapeHtmlText(channel.capability || "-")}</p>
          <small>${escapeHtmlText(channel.crawler || "-")}</small>
          <small>${escapeHtmlText(channel.limitation || "")}</small>
        </article>
      `).join("")}
    </div>
    <ol class="brief-crawler-pipeline">
      ${pipeline.map((item) => `<li>${escapeHtmlText(item)}</li>`).join("")}
    </ol>
  `;
}

async function loadStockReview({ silent = false } = {}) {
  const codes = document.querySelector("#stockReviewCodes")?.value || "";
  try {
    const query = codes.trim() ? `?codes=${encodeURIComponent(codes)}` : "";
    const response = await fetch(`/api/research-stock-review${query}`, { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error || "联合复盘生成失败");
    stockReview = await response.json();
    renderStockReview();
  } catch (error) {
    if (!silent) alert(error.message);
  }
}

function renderStockReview() {
  if (!document.querySelector("#stockReviewView") || !stockReview) return;
  document.querySelector("#stockReviewTitle").textContent = stockReview.title || "联合投研复盘";
  document.querySelector("#stockReviewSubtitle").textContent = stockReview.summary || "等待生成复盘。";
  document.querySelector("#stockReviewCards").innerHTML = (stockReview.cards || []).map((card, index) => `
    <article class="stock-core-card accent-${index % 3}">
      <div><span>${escapeHtmlText(card.badge || "跟踪")}</span><strong>${escapeHtmlText(card.name)}</strong><small>${escapeHtmlText(card.code || "")}</small></div>
      <dl>
        <dt>${escapeHtmlText(card.industry || "-")}</dt><dd>${escapeHtmlText(card.theme || "-")}</dd>
        <dt>${card.volumeRatio ? Number(card.volumeRatio).toFixed(2) : "-"}</dt><dd>量比</dd>
        <dt>${card.score ? Number(card.score).toFixed(1) : "-"}</dt><dd>综合分</dd>
      </dl>
      <p>${escapeHtmlText(card.coreLogic || "-")}</p>
    </article>
  `).join("");
  document.querySelector("#stockReviewChain").innerHTML = (stockReview.chain || []).map((item, index) => `
    <article>
      <strong>${escapeHtmlText(item.stage)}</strong>
      <p>${(item.companies || []).map((name) => `<span>${escapeHtmlText(name)}</span>`).join("")}</p>
    </article>
    ${index < (stockReview.chain || []).length - 1 ? "<b>→</b>" : ""}
  `).join("");
  document.querySelector("#stockReviewComparison").innerHTML = (stockReview.comparison || []).map((row) => `
    <tr>
      <td><strong>${escapeHtmlText(row.stock)}</strong></td>
      <td>${escapeHtmlText(row.product)}</td>
      <td>${escapeHtmlText(row.position)}</td>
      <td>${escapeHtmlText(row.logic)}</td>
      <td>${escapeHtmlText(row.volume)}</td>
      <td>${escapeHtmlText(row.evidence)}</td>
      <td>${escapeHtmlText(row.score)}</td>
    </tr>
  `).join("");
  const focus = stockReview.focus || {};
  document.querySelector("#stockReviewFocusTitle").textContent = focus.title ? `三、${focus.title}` : "三、重点拆解";
  document.querySelector("#stockReviewFocus").innerHTML = (focus.points || []).map((point) => `<p>${escapeHtmlText(point)}</p>`).join("");
  document.querySelector("#stockReviewQna").innerHTML = (stockReview.qna || []).map((item, index) => `
    <article>
      <strong>${index + 1}. ${escapeHtmlText(item.q)}</strong>
      <p>${escapeHtmlText(item.a)}</p>
    </article>
  `).join("");
  document.querySelector("#stockReviewPriority").innerHTML = (stockReview.priority || []).map((item) => `
    <article>
      <span>${item.rank}</span>
      <strong>${escapeHtmlText(item.stock)}</strong>
      <em>${escapeHtmlText(item.action)}</em>
      <p>${escapeHtmlText(item.logic)}</p>
      <small>${escapeHtmlText(item.evidence)}</small>
    </article>
  `).join("");
  document.querySelector("#stockReviewRisks").innerHTML = (stockReview.risks || []).map((risk) => `<li>${escapeHtmlText(risk)}</li>`).join("");
}

async function analyzeScreenshotStocks() {
  if (!els.analyzeScreenshotStocks) return;
  const files = Array.from(els.screenshotStockImages?.files || []);
  const text = els.screenshotStockText?.value || "";
  if (!files.length && !text.trim()) {
    alert("请上传截图，或输入股票代码/股票名称。");
    return;
  }
  const form = new FormData();
  files.forEach((file) => form.append("images", file));
  form.append("ocrText", text);
  const original = els.analyzeScreenshotStocks.textContent;
  els.analyzeScreenshotStocks.disabled = true;
  els.analyzeScreenshotStocks.textContent = "分析中...";
  if (els.screenshotStockHeadline) els.screenshotStockHeadline.textContent = "正在识别截图并请求 Tushare 数据...";
  try {
    const response = await fetch("/api/screenshot-stocks/analyze", { method: "POST", body: form });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "截图股票池分析失败");
    screenshotStockAnalysis = payload;
    screenshotAgentAnswer = null;
    screenshotStockPage = 1;
    renderScreenshotStockAnalysis();
    if (els.screenshotAgentAnswer) els.screenshotAgentAnswer.innerHTML = "";
  } catch (error) {
    alert(error.message);
    if (els.screenshotStockHeadline) els.screenshotStockHeadline.textContent = error.message;
  } finally {
    els.analyzeScreenshotStocks.disabled = false;
    els.analyzeScreenshotStocks.textContent = original;
  }
}

function renderScreenshotStockAnalysis() {
  if (!document.querySelector("#screenshotStocksView")) return;
  const payload = screenshotStockAnalysis;
  if (!payload) {
    if (els.screenshotThemeGrid) els.screenshotThemeGrid.innerHTML = "";
    if (els.screenshotStockRows) els.screenshotStockRows.innerHTML = `<tr><td colspan="7">等待上传截图或粘贴股票代码。</td></tr>`;
    return;
  }
  const summary = payload.summary || {};
  if (els.screenshotStockHeadline) {
    els.screenshotStockHeadline.textContent = `已识别 ${summary.stockCount || 0} 只股票，分为 ${summary.themeCount || 0} 个题材。`;
  }
  if (els.screenshotStockMeta) {
    const aiStatus = payload.aiStatus || {};
    els.screenshotStockMeta.innerHTML = [
      ["交易日", summary.tradeDate || "-"],
      ["数据源", summary.source || "-"],
      ["DeepSeek拆链", aiStatus.status === "completed" ? `已接入 ${aiStatus.model || ""}` : aiStatus.status || "skipped"],
      ["生成时间", formatResearchEvidenceDate(summary.generatedAt) || "-"],
      ["异常", summary.error || aiStatus.error || aiStatus.reason || "无"]
    ].map(([label, value]) => `<article><span>${label}</span><strong>${escapeHtmlText(value)}</strong></article>`).join("");
  }
  if (els.screenshotOcrStatus) {
    const ocr = payload.ocr || {};
    els.screenshotOcrStatus.innerHTML = ocr.error
      ? `<strong>OCR提示</strong><p>${escapeHtmlText(ocr.error)}。可继续使用文本框粘贴识别结果。</p>`
      : `<strong>OCR状态</strong><p>${escapeHtmlText(ocr.engine || "none")} ${ocr.text ? "已返回文本" : "未返回文本，已使用文本框内容或代码列表。"}</p>`;
  }
  if (els.screenshotThemeGrid) {
    els.screenshotThemeGrid.innerHTML = (payload.themes || []).length
      ? payload.themes.map((theme) => `
        <article>
          <span>${theme.count || 0}只</span>
          <strong>${escapeHtmlText(theme.theme || "-")}</strong>
          <p>${escapeHtmlText(theme.logic || "-")}</p>
          <small>${escapeHtmlText((theme.stocks || []).join(" / "))}</small>
        </article>
      `).join("")
      : `<article><strong>暂无题材分组</strong><p>等待识别股票池。</p></article>`;
  }
  if (els.screenshotStockRows) {
    const filteredStocks = filterScreenshotStocks(payload.stocks || []);
    const totalPages = Math.max(1, Math.ceil(filteredStocks.length / screenshotStockPageSize));
    screenshotStockPage = Math.min(Math.max(1, screenshotStockPage), totalPages);
    const start = (screenshotStockPage - 1) * screenshotStockPageSize;
    const pageRows = filteredStocks.slice(start, start + screenshotStockPageSize);
    els.screenshotStockRows.innerHTML = pageRows.length
      ? pageRows.map((stock) => renderScreenshotStockRow(stock)).join("")
      : `<tr><td colspan="7">没有匹配的股票。</td></tr>`;
    updateScreenshotStockPager(filteredStocks.length, totalPages);
  }
}

function filterScreenshotStocks(stocks) {
  const keyword = screenshotStockSearch.trim().toLowerCase();
  if (!keyword) return stocks;
  return stocks.filter((stock) => screenshotStockSearchText(stock).includes(keyword));
}

function screenshotStockSearchText(stock) {
  const chain = stock.deepseekChain || stock.chain || {};
  return [
    stock.tsCode,
    stock.name,
    stock.theme,
    stock.sector,
    ...(stock.thsConcepts || []),
    ...(stock.thsIndustries || []),
    stock.area,
    stock.market,
    stock.speculationLogic,
    chain.chainSegment,
    chain.upstream,
    chain.midstream,
    chain.downstream,
    chain.evidence,
    stock.trend?.state
  ].filter(Boolean).join(" ").toLowerCase();
}

function updateScreenshotStockPager(totalRows, totalPages) {
  if (els.screenshotStockPageInfo) {
    const start = totalRows ? (screenshotStockPage - 1) * screenshotStockPageSize + 1 : 0;
    const end = Math.min(totalRows, screenshotStockPage * screenshotStockPageSize);
    els.screenshotStockPageInfo.textContent = `${start}-${end} / ${totalRows} · 第 ${screenshotStockPage}/${totalPages} 页`;
  }
  if (els.screenshotStockPrev) els.screenshotStockPrev.disabled = screenshotStockPage <= 1;
  if (els.screenshotStockNext) els.screenshotStockNext.disabled = screenshotStockPage >= totalPages;
}

async function askScreenshotAgent(question) {
  if (!screenshotStockAnalysis) {
    alert("请先运行一次截图选股分析，再使用 AI 问答。");
    return;
  }
  const prompt = String(question || els.screenshotAgentQuestion?.value || "").trim();
  if (!prompt) {
    alert("请输入问题。");
    return;
  }
  const buttons = [els.screenshotAgentAsk, els.screenshotAgentSummary, els.screenshotAgentLeaders].filter(Boolean);
  buttons.forEach((button) => { button.disabled = true; });
  if (els.screenshotAgentAnswer) els.screenshotAgentAnswer.innerHTML = `<p>TradingAgents-style 助手正在读取当前股票池和 Tushare 数据...</p>`;
  try {
    const response = await fetch("/api/screenshot-stocks/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: prompt, analysis: screenshotStockAnalysis })
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "AI问答失败");
    screenshotAgentAnswer = payload;
    renderScreenshotAgentAnswer();
  } catch (error) {
    if (els.screenshotAgentAnswer) els.screenshotAgentAnswer.innerHTML = `<p>${escapeHtmlText(error.message)}</p>`;
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function renderScreenshotAgentAnswer() {
  const target = els.screenshotAgentAnswer;
  if (!target || !screenshotAgentAnswer) return;
  const result = screenshotAgentAnswer;
  target.innerHTML = `
    <article>
      <strong>${escapeHtmlText(result.agent || "TradingAgents-style")} ${result.model ? `<small>${escapeHtmlText(result.model)}</small>` : ""}</strong>
      <p>${escapeHtmlText(result.answer || "-")}</p>
    </article>
    ${renderScreenshotAgentList("研究要点", result.summaryBullets)}
    ${renderScreenshotLeaderCandidates(result.leaderCandidates)}
    ${renderScreenshotAgentList("后续问题", result.followUps)}
    ${renderScreenshotAgentList("数据来源", result.dataUsed)}
    ${renderScreenshotAgentList("限制", result.caveats)}
  `;
}

function renderScreenshotAgentList(title, items) {
  const rows = Array.isArray(items) ? items.filter(Boolean) : [];
  if (!rows.length) return "";
  return `
    <section>
      <h4>${escapeHtmlText(title)}</h4>
      <ul>${rows.map((item) => `<li>${escapeHtmlText(typeof item === "string" ? item : JSON.stringify(item))}</li>`).join("")}</ul>
    </section>
  `;
}

function renderScreenshotLeaderCandidates(items) {
  const rows = Array.isArray(items) ? items.filter(Boolean).slice(0, 12) : [];
  if (!rows.length) return "";
  return `
    <section>
      <h4>候选龙头</h4>
      <div class="screenshot-agent-leaders">
        ${rows.map((item, index) => `
          <article>
            <span>${index + 1}</span>
            <strong>${escapeHtmlText(item.name || "-")} <small>${escapeHtmlText(item.tsCode || "")}</small></strong>
            <p>${escapeHtmlText(item.reason || item.rankLogic || item.industry || item.theme || "-")}</p>
            ${item.leaderScore ? `<small>score ${escapeHtmlText(item.leaderScore)}</small>` : ""}
          </article>
        `).join("")}
      </div>
    </section>
  `;
}

function renderScreenshotStockRow(stock) {
  const basic = stock.basic || {};
  const trend = stock.trend || {};
  const baseChain = stock.chain || {};
  const deepseekChain = stock.deepseekChain || {};
  const chain = deepseekChain.upstream || deepseekChain.midstream || deepseekChain.downstream ? deepseekChain : baseChain;
  return `
    <tr>
      <td><strong>${escapeHtmlText(stock.name || "-")}</strong><small>${escapeHtmlText(stock.tsCode || "")}</small></td>
      <td>${strategyPill(stock.theme || "-", "neutral")}</td>
      <td>
        ${escapeHtmlText(stock.sector || "-")}
        <small>${escapeHtmlText([stock.area, stock.market].filter(Boolean).join(" / "))}</small>
        <small>${escapeHtmlText([stock.themeSource, stock.sectorSource].filter(Boolean).join(" / "))}</small>
      </td>
      <td>
        <strong>${deepseekChain.upstream || deepseekChain.midstream || deepseekChain.downstream ? "DeepSeek拆链" : "规则拆链"}</strong>
        ${chain.chainSegment ? `<small>环节：${escapeHtmlText(chain.chainSegment)}</small>` : ""}
        <p>${escapeHtmlText(chain.upstream || "-")}</p>
        <p>${escapeHtmlText(chain.midstream || "-")}</p>
        <p>${escapeHtmlText(chain.downstream || "-")}</p>
        ${chain.evidence ? `<small>依据：${escapeHtmlText(chain.evidence)}</small>` : ""}
      </td>
      <td>${escapeHtmlText(stock.speculationLogic || "-")}</td>
      <td>
        <strong>${escapeHtmlText(trend.state || "-")}</strong>
        <small>20日 ${formatSignedPct(trend.return20)} / 60日 ${formatSignedPct(trend.return60)}</small>
        <small>MA5 ${formatPrice(trend.ma5)} · MA20 ${formatPrice(trend.ma20)} · MA60 ${formatPrice(trend.ma60)}</small>
        <small>距60日高点 ${formatSignedPct(trend.distanceFromHigh60)}</small>
      </td>
      <td>
        <small>收盘 ${formatPrice(basic.close)} / 涨跌 ${formatSignedPct(basic.pctChg)}</small>
        <small>换手 ${formatPct(basic.turnoverRate)} / 量比 ${formatPrice(basic.volumeRatio)}</small>
        <small>PE ${formatPrice(basic.peTtm)} / PB ${formatPrice(basic.pb)}</small>
        <small>市值 ${basic.totalMv ? compactCn(basic.totalMv * 10000) : "-"}</small>
      </td>
    </tr>
  `;
}

async function loadStockPool({ silent = false } = {}) {
  if (!els.stockPoolRows) return;
  const query = els.stockPoolSearch?.value || "";
  try {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    params.set("limit", "1000");
    const response = await fetch(`/api/screenshot-stock-pool?${params.toString()}`, { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "股票池读取失败");
    stockPoolRows = payload.stocks || [];
    renderStockPool();
  } catch (error) {
    if (!silent) alert(error.message);
    if (els.stockPoolStatus) els.stockPoolStatus.textContent = error.message;
  }
}

function renderStockPool() {
  if (!els.stockPoolRows) return;
  if (els.stockPoolStatus) {
    els.stockPoolStatus.textContent = `共 ${stockPoolRows.length} 条记录。截图选股分析成功后会自动入库。`;
  }
  els.stockPoolRows.innerHTML = stockPoolRows.length
    ? stockPoolRows.map((row) => `
      <tr data-code="${escapeHtmlText(row.tsCode)}">
        <td><strong>${escapeHtmlText(row.tsCode)}</strong><small>${escapeHtmlText(row.source || "")}</small></td>
        <td><input data-field="name" value="${escapeHtmlAttr(row.name)}" /></td>
        <td><input data-field="theme" value="${escapeHtmlAttr(row.theme)}" /></td>
        <td><input data-field="sector" value="${escapeHtmlAttr(row.sector)}" /></td>
        <td><input data-field="tags" value="${escapeHtmlAttr(row.tags)}" /></td>
        <td><input data-field="note" value="${escapeHtmlAttr(row.note)}" /></td>
        <td><small>${escapeHtmlText(formatResearchEvidenceDate(row.updatedAt) || "-")}</small></td>
        <td>
          <button class="secondary stock-pool-save" type="button">保存</button>
          <button class="secondary stock-pool-delete" type="button">删除</button>
        </td>
      </tr>
    `).join("")
    : `<tr><td colspan="8">股票池为空。可先运行截图选股分析，或在上方手工新增。</td></tr>`;
  document.querySelectorAll(".stock-pool-save").forEach((button) => {
    button.addEventListener("click", () => saveStockPoolRow(button.closest("tr")));
  });
  document.querySelectorAll(".stock-pool-delete").forEach((button) => {
    button.addEventListener("click", () => deleteStockPoolRow(button.closest("tr")));
  });
}

async function saveStockPoolForm(event) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  await saveStockPoolPayload({
    tsCode: String(data.get("tsCode") || "").trim().toUpperCase(),
    name: String(data.get("name") || "").trim(),
    theme: String(data.get("theme") || "").trim(),
    sector: String(data.get("sector") || "").trim(),
    tags: String(data.get("tags") || "").trim(),
    note: String(data.get("note") || "").trim()
  });
  event.currentTarget.reset();
}

async function saveStockPoolRow(row) {
  if (!row) return;
  const payload = { tsCode: row.dataset.code };
  row.querySelectorAll("input[data-field]").forEach((input) => {
    payload[input.dataset.field] = input.value.trim();
  });
  await saveStockPoolPayload(payload);
}

async function saveStockPoolPayload(payload) {
  const response = await fetch("/api/screenshot-stock-pool", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "保存失败");
  await loadStockPool({ silent: true });
}

async function deleteStockPoolRow(row) {
  if (!row) return;
  const tsCode = row.dataset.code;
  if (!window.confirm(`删除 ${tsCode}？`)) return;
  const response = await fetch(`/api/screenshot-stock-pool/${encodeURIComponent(tsCode)}`, { method: "DELETE" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "删除失败");
  await loadStockPool({ silent: true });
}

async function exportScreenshotStocksExcel() {
  if (!screenshotStockAnalysis?.stocks?.length) {
    alert("请先运行一次截图选股分析，再导出Excel。");
    return;
  }
  const filteredStocks = filterScreenshotStocks(screenshotStockAnalysis.stocks || []);
  await downloadExcelFromResponse("/api/screenshot-stocks/export-excel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      summary: screenshotStockAnalysis.summary || {},
      stocks: filteredStocks,
      query: screenshotStockSearch
    })
  });
}

async function exportStockPoolExcel() {
  const params = new URLSearchParams();
  const query = els.stockPoolSearch?.value?.trim() || "";
  if (query) params.set("q", query);
  params.set("limit", "5000");
  await downloadExcelFromResponse(`/api/screenshot-stock-pool/export-excel?${params.toString()}`);
}

async function downloadExcelFromResponse(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    let message = "导出失败";
    try {
      const payload = await response.json();
      message = payload.error || message;
    } catch {
      message = await response.text() || message;
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const disposition = response.headers.get("content-disposition") || "";
  const fileNameMatch = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^"]+)"?/i);
  link.href = objectUrl;
  link.download = decodeURIComponent(fileNameMatch?.[1] || fileNameMatch?.[2] || `stock-export-${Date.now()}.xls`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

async function runAtrTool(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const payload = {
    query: String(data.get("query") || "").trim(),
    timeframe: String(data.get("timeframe") || "day"),
    bars: Number(data.get("bars") || 240),
    atrPeriod: Number(data.get("atrPeriod") || 14),
    atrMultiplier: Number(data.get("atrMultiplier") || 3),
    breakoutWindow: Number(data.get("breakoutWindow") || 20),
    takeProfitR: Number(data.get("takeProfitR") || 2)
  };
  const button = form.querySelector("button[type='submit']");
  const original = button?.textContent || "";
  if (button) {
    button.disabled = true;
    button.textContent = "计算中...";
  }
  if (els.atrHeadline) els.atrHeadline.textContent = "正在从 Tushare 拉取K线并计算 ATR...";
  try {
    const response = await fetch("/api/atr-trailing-stop", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || "ATR计算失败");
    atrResult = result;
    renderAtrTool();
  } catch (error) {
    if (els.atrHeadline) els.atrHeadline.textContent = error.message;
    alert(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = original;
    }
  }
}

function renderAtrTool() {
  if (!document.querySelector("#atrToolView") || !atrResult) return;
  const stock = atrResult.stock || {};
  const summary = atrResult.summary || {};
  const action = summary.action || {};
  if (els.atrHeadline) {
    els.atrHeadline.textContent = `${stock.name || "-"} ${stock.tsCode || ""} · ${summary.trendState || "-"} · ${action.label || "-"}`;
  }
  if (els.atrMetrics) {
    els.atrMetrics.innerHTML = [
      ["最新收盘", formatPrice(summary.latestClose), "最近一根K线的收盘价。"],
      ["ATR", `${formatPrice(summary.atr)} (${formatPct(summary.atrPct)})`, "平均真实波幅，衡量当前波动大小。"],
      ["观察买点", formatPrice(summary.buyTrigger), "突破窗口内前高，收盘突破才触发买点。"],
      ["建议止损", formatPrice(summary.suggestedStop), "按最新收盘价和ATR倍数计算的保护价。"],
      ["建议止盈", formatPrice(summary.suggestedTarget), "按止盈R倍数计算的目标价。"],
      ["当前动作", action.label || "-", "当前K线结构给出的操作状态。"]
    ].map(([label, value, help]) => `<article><span>${label}</span><strong>${escapeHtmlText(value)}</strong><small>${escapeHtmlText(help)}</small></article>`).join("") +
      `<section><strong>计划说明</strong><p>${escapeHtmlText(action.message || "-")}</p></section>`;
  }
  if (els.atrTradeRows) {
    const trades = atrResult.trades || [];
    els.atrTradeRows.innerHTML = trades.length
      ? trades.slice().reverse().map((trade) => `
        <tr>
          <td>${escapeHtmlText(trade.datetime || "-")}</td>
          <td>${strategyPill(formatAtrTradeType(trade.type), atrTradeTone(trade.type))}</td>
          <td>${formatPrice(trade.price)}</td>
          <td>${escapeHtmlText(trade.reason || "-")}</td>
          <td>${trade.stop ? formatPrice(trade.stop) : "-"}</td>
          <td>${trade.target ? formatPrice(trade.target) : trade.returnPct !== undefined ? formatSignedPct(trade.returnPct) : "-"}</td>
        </tr>
      `).join("")
      : `<tr><td colspan="6">暂无历史信号。可能尚未出现突破买点。</td></tr>`;
  }
  if (els.atrBarRows) {
    const bars = atrResult.bars || [];
    els.atrBarRows.innerHTML = bars.slice(-30).reverse().map((bar) => `
      <tr>
        <td>${escapeHtmlText(bar.datetime || "-")}</td>
        <td>${formatPrice(bar.close)}</td>
        <td>${formatPrice(bar.atr)}</td>
        <td>${formatPrice(bar.maFast)}</td>
        <td>${formatPrice(bar.maSlow)}</td>
        <td>${formatPrice(bar.tr)}</td>
      </tr>
    `).join("");
  }
}

function formatAtrTradeType(type) {
  if (type === "buy") return "买入";
  if (type === "sell") return "止损";
  if (type === "take_profit") return "止盈";
  return type || "-";
}

function atrTradeTone(type) {
  if (type === "buy") return "green";
  if (type === "sell") return "red";
  if (type === "take_profit") return "orange";
  return "neutral";
}

function escapeHtmlAttr(value) {
  return escapeHtmlText(value).replace(/`/g, "&#96;");
}

function escapeHtmlText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function renderNote() {
  const record = normalizeRecord(records.find((item) => item.ticker === selectedTicker) || records[0]);
  if (!record) return;
  els.noteTitle.textContent = `${displayName(record)} - ${record.theme || "观察报告"}`;
  els.noteScore.textContent = `${scoreRecord(record)} / 100`;
  els.noteContent.innerHTML = generateNote(record);
}

function renderAll() {
  renderStats();
  renderDashboard();
  renderTickerList();
  renderNote();
  renderJobStatus();
  renderCnReview();
  renderResearchSelection();
  renderResearchBriefV2();
  renderStockReview();
  renderScreenshotStockAnalysis();
  renderFeaturedPool();
}

function switchView(view) {
  if (view === "backtest") view = "dashboard";
  activeView = view;
  document.querySelectorAll(".view").forEach((el) => el.classList.remove("active"));
  document.querySelector(`#${view}View`)?.classList.add("active");
  document.querySelectorAll(".nav-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  const titleMap = {
    dashboard: "异常榜",
    research: "研究报告",
    cnReview: "A股全面复盘",
    history: "历史查询",
    pipeline: "数据录入",
    framework: "监控框架"
  };
  if (view === "researchBrief") titleMap.researchBrief = "主线内参";
  if (view === "infoRadar") titleMap.infoRadar = "全球科技信息雷达";
  if (view === "stockReview") titleMap.stockReview = "联合投研复盘";
  if (view === "screenshotStocks") titleMap.screenshotStocks = "截图选股";
  if (view === "stockPool") titleMap.stockPool = "股票池库";
  if (view === "atrTool") titleMap.atrTool = "ATR止盈止损";
  if (view === "featuredPool") titleMap.featuredPool = "精选筛选池";
  els.pageTitle.textContent = view === "researchSelection" ? "研报驱动选股" : titleMap[view];
  if (view === "cnReview" && !cnReview) loadCnReview({ silent: true });
  if (view === "researchSelection") loadResearchSelection({ silent: true });
  if (view === "researchBrief" && !researchBrief) loadResearchBriefV2({ silent: true });
  if (view === "infoRadar") loadInfoRadar();
  if (view === "stockReview" && !stockReview) loadStockReview({ silent: true });
  if (view === "screenshotStocks") renderScreenshotStockAnalysis();
  if (view === "stockPool") loadStockPool({ silent: true });
  if (view === "atrTool") renderAtrTool();
  if (view === "featuredPool") renderFeaturedPool();
  if (view === "history") renderHistoryReports();
}

function readForm(form) {
  const data = new FormData(form);
  return normalizeRecord({
    ticker: String(data.get("ticker") || "").trim().toUpperCase(),
    name: String(data.get("name") || "").trim(),
    theme: String(data.get("theme") || "").trim(),
    date: String(data.get("date") || "").trim(),
    cpRatio: number(data.get("cpRatio")),
    leapRatio: number(data.get("leapRatio")),
    totalVolume: number(data.get("totalVolume")),
    callVolume: number(data.get("callVolume")),
    hotContract: String(data.get("hotContract") || "").trim().toUpperCase(),
    premiumFlow: number(data.get("premiumFlow")),
    stockDollarVolume: number(data.get("stockDollarVolume")),
    relativeStrength: number(data.get("relativeStrength")),
    streak: number(data.get("streak"), 1),
    oiTrend: String(data.get("oiTrend") || "未知"),
    marketTheme: String(data.get("marketTheme") || "").trim(),
    valuationView: String(data.get("valuationView") || "").trim(),
    researchLevel: String(data.get("researchLevel") || "").trim(),
    industry: String(data.get("industry") || "").trim(),
    upstream: String(data.get("upstream") || "").trim(),
    downstream: String(data.get("downstream") || "").trim(),
    competitors: String(data.get("competitors") || "").trim(),
    catalyst: String(data.get("catalyst") || "").trim(),
    risk: String(data.get("risk") || "").trim()
  });
}

ensureResearchSelectionUiClean();
ensureResearchBriefUi();
ensureInfoRadarUi();
ensureScreenshotStockUi();
ensureStockPoolUi();
ensureAtrToolUi();
ensureFeaturedPoolUi();

document.querySelectorAll(".nav-button").forEach((button) => {
  button.addEventListener("click", () => switchView(button.dataset.view));
});

document.querySelectorAll(".segment").forEach((button) => {
  button.addEventListener("click", () => {
    sortKey = button.dataset.sort;
    document.querySelectorAll(".segment").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    renderAll();
  });
});

els.searchInput.addEventListener("input", renderAll);
els.onlyActionable.addEventListener("change", renderAll);

els.resetData.addEventListener("click", () => {
  records = demoRecords;
  topOptionAlerts = [];
  selectedTicker = records[0].ticker;
  saveRecords();
  renderAll();
});

els.loadAutoReport.addEventListener("click", () => {
  loadGeneratedReport();
});
els.loadHkReport?.addEventListener("click", () => {
  loadGeneratedReport({ market: "HK" });
});
els.refreshCnReview?.addEventListener("click", () => {
  loadCnReviewForDate({ requireDate: false });
});
els.loadCnReviewDate?.addEventListener("click", () => {
  loadCnReviewForDate();
});
els.cnReviewDate?.addEventListener("change", () => {
  if (els.cnReviewDate.value) loadCnReviewForDate({ silent: true });
});
els.uploadResearchReports?.addEventListener("click", uploadResearchReportFiles);
els.importResearchReports?.addEventListener("click", importResearchReportDirectory);
els.runResearchSelection?.addEventListener("click", runResearchSelectionAnalysis);
els.runResearchAiSelection?.addEventListener("click", runResearchSelectionAiAnalysis);
els.refreshResearchSelection?.addEventListener("click", () => loadResearchSelection());
document.querySelector("#generateStockReview")?.addEventListener("click", () => loadStockReview());
els.analyzeScreenshotStocks?.addEventListener("click", analyzeScreenshotStocks);
els.screenshotStockSearch?.addEventListener("input", (event) => {
  screenshotStockSearch = event.target.value || "";
  screenshotStockPage = 1;
  renderScreenshotStockAnalysis();
});
els.screenshotStockPageSize?.addEventListener("change", (event) => {
  screenshotStockPageSize = Number(event.target.value || 20) || 20;
  screenshotStockPage = 1;
  renderScreenshotStockAnalysis();
});
els.screenshotStockPrev?.addEventListener("click", () => {
  screenshotStockPage = Math.max(1, screenshotStockPage - 1);
  renderScreenshotStockAnalysis();
});
els.screenshotStockNext?.addEventListener("click", () => {
  screenshotStockPage += 1;
  renderScreenshotStockAnalysis();
});
els.exportScreenshotStocks?.addEventListener("click", () => {
  exportScreenshotStocksExcel().catch((error) => alert(error.message));
});
els.screenshotAgentAsk?.addEventListener("click", () => askScreenshotAgent());
els.screenshotAgentSummary?.addEventListener("click", () => {
  if (els.screenshotAgentQuestion) els.screenshotAgentQuestion.value = "请用TradingAgents-style研究委员会方式总结当前股票池：主线、强弱、风险和明日验证点。";
  askScreenshotAgent(els.screenshotAgentQuestion?.value);
});
els.screenshotAgentLeaders?.addEventListener("click", () => {
  if (els.screenshotAgentQuestion) els.screenshotAgentQuestion.value = "请基于当前股票池的题材和板块，调用Tushare数据，找各题材/板块里更像龙头的股票，并说明排序逻辑。";
  askScreenshotAgent(els.screenshotAgentQuestion?.value);
});
els.stockPoolRefresh?.addEventListener("click", () => loadStockPool());
els.stockPoolSearch?.addEventListener("input", () => loadStockPool({ silent: true }));
els.stockPoolExport?.addEventListener("click", () => {
  exportStockPoolExcel().catch((error) => alert(error.message));
});
els.stockPoolForm?.addEventListener("submit", (event) => {
  saveStockPoolForm(event).catch((error) => alert(error.message));
});
els.atrForm?.addEventListener("submit", runAtrTool);

els.refreshHistory?.addEventListener("click", renderHistoryReports);
// Backtest UI is temporarily disabled.
els.loadTickerHistory?.addEventListener("click", renderTickerHistory);
els.historyTicker?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") renderTickerHistory();
});

els.entryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const record = readForm(event.currentTarget);
  if (!record.ticker) return;
  const index = records.findIndex((item) => item.ticker === record.ticker);
  if (index >= 0) records[index] = { ...records[index], ...record };
  else records.unshift(record);
  selectedTicker = record.ticker;
  saveRecords();
  event.currentTarget.reset();
  renderAll();
  switchView("research");
});

els.exportJson.addEventListener("click", () => {
  els.jsonOutput.textContent = JSON.stringify(records, null, 2);
});

els.importJson.addEventListener("click", () => {
  try {
    const parsed = JSON.parse(els.jsonBox.value);
    if (!Array.isArray(parsed)) throw new Error("JSON 必须是数组");
    records = parsed.map(normalizeRecord);
    selectedTicker = records[0]?.ticker || "";
    saveRecords();
    els.jsonOutput.textContent = `已导入 ${records.length} 条记录`;
    renderAll();
  } catch (error) {
    els.jsonOutput.textContent = `导入失败：${error.message}`;
  }
});

renderAll();
loadGeneratedReport({ silent: true });
setInterval(renderJobStatus, 60_000);

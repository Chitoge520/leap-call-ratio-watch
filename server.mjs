import { createServer } from "node:http";
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import sqlite3 from "sqlite3";
import {
  getLatestResearchSelection,
  importResearchReportBuffers,
  importResearchReportsFromDirectory,
  listResearchReports,
  runResearchSelection
} from "./scripts/research-core.mjs";
import {
  buildResearchBrief,
  buildStockReview,
  deleteResearchBriefHistoryRecord,
  generateAiResearchBrief,
  getLatestStoredResearchBrief,
  getResearchBriefHistoryRecord,
  listResearchBriefHistory
} from "./scripts/research-brief-core.mjs";
import { runDatayesPythonCrawler } from "./scripts/datayes-python-run.mjs";
import {
  buildDatayesCollectorScript,
  datayesDownloadDir,
  saveDatayesPdfPayload
} from "./scripts/datayes-collector.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
loadDotenv(path.join(root, ".env"));
const port = Number(process.env.PORT || 4173);
const dbPath = path.join(root, "data", "leap_watch.db");
const mysqlUrl = process.env.MYSQL_URL || "";
const jobStatusPath = path.join(root, "data", "job-status.json");
const autoScanEnabled = process.env.AUTO_SCAN_ENABLED !== "0";
const autoScanTimeEt = process.env.AUTO_SCAN_TIME_ET || "16:30";
const autoPremarketEnabled = process.env.AUTO_PREMARKET_ENABLED !== "0";
const autoPremarketTimeEt = process.env.AUTO_PREMARKET_TIME_ET || "08:30";
const autoHkScanEnabled = process.env.AUTO_HK_SCAN_ENABLED !== "0";
const autoHkScanTimeHkt = process.env.AUTO_HK_SCAN_TIME_HKT || "16:30";
const autoJobRetryMinutes = Math.max(5, Number(process.env.AUTO_JOB_RETRY_MINUTES || 60));
const autoPremarketProtectMinutes = Math.max(0, Number(process.env.AUTO_PREMARKET_PROTECT_MINUTES || 90));
const deepSeekBalanceEnabled = process.env.DEEPSEEK_BALANCE_ENABLED !== "0";
const deepSeekBalanceCacheMs = Math.max(30_000, Number(process.env.DEEPSEEK_BALANCE_CACHE_MS || 5 * 60_000));
const jobState = loadJobState();
let openDHealthPromise = null;
let deepSeekBalanceState = {
  enabled: deepSeekBalanceEnabled,
  provider: "deepseek",
  configured: isDeepSeekConfigured(),
  lastCheckedAt: "",
  available: false,
  balanceInfos: [],
  error: ""
};
let deepSeekBalancePromise = null;

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
};

createServer(async (request, response) => {
  const url = new URL(request.url, `http://localhost:${port}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(url, response, request);
      return;
    }
    serveStatic(url, response);
  } catch (error) {
    sendJson(response, 500, { error: error.message });
  }
}).listen(port, () => {
  console.log(`LEAP Watch is running at http://localhost:${port}`);
  startScheduler();
});

async function handleApi(url, response, request) {
  if (url.pathname === "/api/datayes/receive-pdf" && request.method === "OPTIONS") {
    sendCorsJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === "/api/job/status") {
    sendJson(response, 200, buildPublicJobState());
    return;
  }

  if (url.pathname === "/api/cn-review") {
    const reviewPath = path.join(root, "data", "latest-cn-review.json");
    if (!existsSync(reviewPath)) {
      sendJson(response, 404, { error: "A-share review not found. Run npm run review:cn first." });
      return;
    }
    sendJson(response, 200, JSON.parse(readFileSync(reviewPath, "utf8")));
    return;
  }

  if (url.pathname === "/api/cn-review/run") {
    const rawDate = url.searchParams.get("date");
    const requestedDate = rawDate ? normalizeCnReviewDate(rawDate) : "";
    if (rawDate && !requestedDate) {
      sendJson(response, 400, { error: "date must use YYYY-MM-DD or YYYYMMDD." });
      return;
    }
    await runProcess("python", ["scripts/cn_review.py"], {
      envOverrides: requestedDate ? { CN_REVIEW_TRADE_DATE: requestedDate } : {}
    });
    const reviewPath = path.join(root, "data", "latest-cn-review.json");
    if (!existsSync(reviewPath)) {
      sendJson(response, 500, { error: "A-share review did not generate data/latest-cn-review.json." });
      return;
    }
    sendJson(response, 200, JSON.parse(readFileSync(reviewPath, "utf8")));
    return;
  }

  if (url.pathname === "/api/deepseek/balance") {
    const force = url.searchParams.get("force") === "1";
    const balance = await refreshDeepSeekBalance({ force });
    sendJson(response, 200, balance);
    return;
  }

  if (url.pathname === "/api/db/status") {
    const status = await buildDbStatus();
    sendJson(response, 200, status);
    return;
  }

  if (url.pathname === "/api/info-radar/collect" && request.method === "POST") {
    const body = await readJsonBody(request);
    const result = await runInfoRadarCollection({ limit: Number(body.limit || 12) });
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname === "/api/info-radar/translate" && request.method === "POST") {
    const body = await readJsonBody(request);
    const result = await translatePendingInfoRadarItems({ limit: Number(body.limit || 40) });
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname === "/api/info-radar/items" && request.method === "GET") {
    sendJson(response, 200, await listInfoRadarItems(url.searchParams));
    return;
  }

  if (url.pathname === "/api/info-radar/metrics" && request.method === "GET") {
    sendJson(response, 200, await getInfoRadarMetrics());
    return;
  }

  if (url.pathname === "/api/info-radar/sources" && request.method === "GET") {
    await ensureInfoRadarSchema();
    const sources = await mysqlAll(`SELECT source_key AS sourceKey, name, tier, category, region, homepage_url AS homepageUrl,
      enabled, last_success_at AS lastSuccessAt, last_error AS lastError FROM info_sources ORDER BY tier, name`);
    sendJson(response, 200, { sources });
    return;
  }

  if (url.pathname.startsWith("/api/info-radar/items/") && request.method === "GET") {
    const id = Number(url.pathname.replace("/api/info-radar/items/", ""));
    if (!Number.isInteger(id) || id < 1) {
      sendJson(response, 400, { error: "Invalid information item id." });
      return;
    }
    const item = await getInfoRadarItem(id);
    sendJson(response, item ? 200 : 404, item || { error: "Information item not found." });
    return;
  }

  if (url.pathname === "/api/research-reports" && request.method === "GET") {
    const reports = await listResearchReports();
    sendJson(response, 200, reports);
    return;
  }

  if (url.pathname === "/api/research-selection/latest") {
    const latest = await getLatestResearchSelection();
    if (!latest) {
      sendJson(response, 404, { error: "Research selection not found. Run npm run research:analyze first." });
      return;
    }
    sendJson(response, 200, latest);
    return;
  }

  if (url.pathname === "/api/research-kline" && request.method === "GET") {
    const tsCode = String(url.searchParams.get("ts_code") || "").trim().toUpperCase();
    const days = Math.min(180, Math.max(40, Number(url.searchParams.get("days") || 120)));
    if (!/^\d{6}\.(SH|SZ|BJ)$/.test(tsCode)) {
      sendJson(response, 400, { error: "ts_code must look like 688146.SH." });
      return;
    }
    const output = await runProcess("python", ["scripts/tushare-kline.py", tsCode, String(days)]);
    sendJson(response, 200, JSON.parse(extractJsonLine(output)));
    return;
  }

  if (url.pathname === "/api/research-reports/import" && request.method === "POST") {
    const result = await importResearchReportsFromDirectory();
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname === "/api/research-reports/upload" && request.method === "POST") {
    const files = await readMultipartPdfFiles(request);
    if (!files.length) {
      sendJson(response, 400, { error: "No PDF files found in upload." });
      return;
    }
    const result = await importResearchReportBuffers(files);
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname === "/api/research-selection/run" && request.method === "POST") {
    const result = await runResearchSelection();
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname === "/api/research-selection/run-ai" && request.method === "POST") {
    const result = await runResearchSelection({ requireAi: true });
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname === "/api/research-brief/generate-ai" && request.method === "POST") {
    const body = await readJsonBody(request);
    try {
      const result = await generateAiResearchBrief({
        triggerType: body.triggerType || "manual",
        windowDays: body.windowDays || 7
      });
      sendJson(response, 200, result);
    } catch (error) {
      sendJson(response, 502, {
        error: error.message,
        brief: error.brief || null,
        record: error.record || null
      });
    }
    return;
  }

  if (url.pathname === "/api/research-brief/history" && request.method === "GET") {
    const date = normalizeBriefDate(url.searchParams.get("date"));
    const result = await listResearchBriefHistory({ date });
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname.startsWith("/api/research-brief/history/")) {
    const id = Number(url.pathname.replace("/api/research-brief/history/", ""));
    if (!Number.isFinite(id) || id <= 0) {
      sendJson(response, 400, { error: "Invalid research brief history id." });
      return;
    }
    if (request.method === "GET") {
      const record = await getResearchBriefHistoryRecord(id);
      if (!record) {
        sendJson(response, 404, { error: "Research brief history record not found." });
        return;
      }
      sendJson(response, 200, { record });
      return;
    }
    if (request.method === "DELETE") {
      const result = await deleteResearchBriefHistoryRecord(id);
      sendJson(response, 200, result);
      return;
    }
  }

  if (url.pathname === "/api/research-brief/latest" && request.method === "GET") {
    const stored = await getLatestStoredResearchBrief().catch(() => null);
    if (stored?.brief) {
      sendJson(response, 200, { ...stored.brief, historyId: stored.id, historyRecord: stored });
      return;
    }
    const result = await buildResearchBrief();
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname === "/api/research-stock-review" && request.method === "GET") {
    const codes = String(url.searchParams.get("codes") || "");
    const result = await buildStockReview(codes);
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname === "/api/atr-trailing-stop" && request.method === "POST") {
    const body = await readJsonBody(request);
    const uploadDir = path.join(root, "data", "screenshot-stock-uploads");
    mkdirSync(uploadDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const inputPath = path.join(uploadDir, `${stamp}-atr-input.json`);
    writeFileSync(inputPath, JSON.stringify(body, null, 2), "utf8");
    const output = await runProcess("python", ["scripts/atr-trailing-stop.py", inputPath]);
    sendJson(response, 200, JSON.parse(extractJsonLine(output)));
    return;
  }

  if (url.pathname === "/api/screenshot-stocks/analyze" && request.method === "POST") {
    const form = await readMultipartForm(request);
    const uploadDir = path.join(root, "data", "screenshot-stock-uploads");
    mkdirSync(uploadDir, { recursive: true });
    const imageFiles = [];
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    for (const [index, file] of form.files.entries()) {
      if (!/^image\//i.test(file.contentType || "") && !/\.(png|jpe?g|webp|bmp)$/i.test(file.fileName || "")) continue;
      const safeName = `${stamp}-${index}-${path.basename(file.fileName || "upload.png").replace(/[^\w.-]+/g, "_")}`;
      const filePath = path.join(uploadDir, safeName);
      writeFileSync(filePath, file.buffer);
      imageFiles.push(filePath);
    }
    let ocrResult = { text: "", engine: "none", error: "" };
    if (imageFiles.length) {
      try {
        const output = await runProcess("python", ["scripts/screenshot-ocr.py", ...imageFiles]);
        ocrResult = JSON.parse(extractJsonLine(output));
      } catch (error) {
        ocrResult = { text: "", engine: "unavailable", error: error.message };
      }
    }
    const rawText = [form.fields.ocrText, ocrResult.text].filter(Boolean).join("\n");
    const entries = extractStockEntries(rawText);
    if (!entries.length && !rawText.trim()) {
      sendJson(response, 400, {
        error: "未能从图片或文本中识别到股票信息。请上传清晰截图，或在文本框输入股票代码/股票名称。",
        ocr: ocrResult
      });
      return;
    }
    const inputPath = path.join(uploadDir, `${stamp}-analysis-input.json`);
    writeFileSync(inputPath, JSON.stringify({ entries, rawText, imageCount: imageFiles.length }, null, 2), "utf8");
    const output = await runProcess("python", ["scripts/screenshot-stock-analysis.py", inputPath]);
    const result = JSON.parse(extractJsonLine(output));
    await saveScreenshotStockPool(result.stocks || [], { source: "screenshot-analysis" });
    sendJson(response, 200, { ...result, ocr: ocrResult });
    return;
  }

  if (url.pathname === "/api/screenshot-stocks/agent" && request.method === "POST") {
    const body = await readJsonBody(request);
    const uploadDir = path.join(root, "data", "screenshot-stock-uploads");
    mkdirSync(uploadDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const inputPath = path.join(uploadDir, `${stamp}-agent-input.json`);
    writeFileSync(
      inputPath,
      JSON.stringify({
        question: body.question || "请总结当前股票池。",
        analysis: body.analysis || {}
      }, null, 2),
      "utf8"
    );
    const output = await runProcess("python", ["scripts/screenshot-stock-agent.py", inputPath]);
    sendJson(response, 200, JSON.parse(extractJsonLine(output)));
    return;
  }

  if (url.pathname === "/api/screenshot-stocks/export-excel" && request.method === "POST") {
    const body = await readJsonBody(request);
    const stocks = Array.isArray(body.stocks) ? body.stocks : [];
    if (!stocks.length) {
      sendJson(response, 400, { error: "No stocks to export." });
      return;
    }
    sendExcelHtml(response, {
      fileName: `screenshot-stocks-${dateStamp()}.xls`,
      title: "截图选股个股数据",
      rows: stocks.map(normalizeScreenshotAnalysisExportRow),
      meta: [
        ["导出时间", new Date().toLocaleString("zh-CN", { hour12: false })],
        ["交易日", body.summary?.tradeDate || ""],
        ["搜索过滤", body.query || ""],
        ["股票数量", stocks.length]
      ]
    });
    return;
  }

  if (url.pathname === "/api/screenshot-stock-pool/export-excel" && request.method === "GET") {
    const query = String(url.searchParams.get("q") || "").trim();
    const limit = Math.min(5000, Math.max(20, Number(url.searchParams.get("limit") || 5000)));
    const rows = await listScreenshotStockPool(query, limit);
    sendExcelHtml(response, {
      fileName: `stock-pool-${dateStamp()}.xls`,
      title: "股票池库",
      rows: rows.map(normalizeStockPoolExportRow),
      meta: [
        ["导出时间", new Date().toLocaleString("zh-CN", { hour12: false })],
        ["搜索过滤", query],
        ["记录数量", rows.length]
      ]
    });
    return;
  }

  if (url.pathname === "/api/screenshot-stock-pool" && request.method === "GET") {
    const query = String(url.searchParams.get("q") || "").trim();
    const limit = Math.min(1000, Math.max(20, Number(url.searchParams.get("limit") || 500)));
    const rows = await listScreenshotStockPool(query, limit);
    sendJson(response, 200, { stocks: rows });
    return;
  }

  if (url.pathname === "/api/screenshot-stock-pool" && request.method === "POST") {
    const body = await readJsonBody(request);
    const saved = await upsertScreenshotStockPool({
      tsCode: body.tsCode,
      name: body.name,
      theme: body.theme,
      sector: body.sector,
      tags: body.tags,
      note: body.note,
      source: body.source || "manual"
    });
    sendJson(response, 200, { stock: saved });
    return;
  }

  if (url.pathname.startsWith("/api/screenshot-stock-pool/")) {
    const tsCode = decodeURIComponent(url.pathname.replace("/api/screenshot-stock-pool/", "")).toUpperCase();
    if (!/^\d{6}\.(SH|SZ|BJ)$/.test(tsCode)) {
      sendJson(response, 400, { error: "ts_code must look like 603124.SH." });
      return;
    }
    if (request.method === "PUT") {
      const body = await readJsonBody(request);
      const saved = await upsertScreenshotStockPool({ ...body, tsCode, source: body.source || "manual" });
      sendJson(response, 200, { stock: saved });
      return;
    }
    if (request.method === "DELETE") {
      await deleteScreenshotStockPool(tsCode);
      sendJson(response, 200, { ok: true, tsCode });
      return;
    }
  }

  if (url.pathname === "/api/datayes/hot-reports/run" && request.method === "POST") {
    const body = await readJsonBody(request);
    const result = await runDatayesPythonCrawler(body);
    result.brief = await buildResearchBrief();
    sendJson(response, 200, result);
    return;
  }

  if (url.pathname === "/api/datayes/collector-script" && request.method === "GET") {
    const script = buildDatayesCollectorScript({
      keywords: url.searchParams.get("keywords") || "",
      limit: url.searchParams.get("limit") || 8,
      scrollRounds: url.searchParams.get("scrollRounds") || 5,
      crawlDelayMs: url.searchParams.get("crawlDelayMs") || 900,
      endpoint: `http://localhost:${port}/api/datayes/receive-pdf`,
      finishEndpoint: `http://localhost:${port}/api/datayes/finish`
    });
    response.writeHead(200, {
      "content-type": "text/javascript; charset=utf-8",
      "access-control-allow-origin": "*"
    });
    response.end(script);
    return;
  }

  if (url.pathname === "/api/datayes/receive-pdf" && request.method === "POST") {
    const body = await readJsonBody(request);
    const saved = await saveDatayesPdfPayload(body);
    let imported = null;
    try {
      imported = await importResearchReportsFromDirectory({ directory: path.dirname(saved.filePath) });
    } catch (error) {
      imported = { error: error.message };
    }
    sendCorsJson(response, 200, { ...saved, imported });
    return;
  }

  if (url.pathname === "/api/datayes/finish" && request.method === "OPTIONS") {
    sendCorsJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === "/api/datayes/finish" && request.method === "POST") {
    const body = await readJsonBody(request);
    const imported = await importResearchReportsFromDirectory({ directory: datayesDownloadDir() });
    let selection;
    let aiError = "";
    try {
      selection = await runResearchSelection({ requireAi: body.requireAi !== false });
    } catch (error) {
      aiError = error.message;
      selection = await runResearchSelection({ requireAi: false });
    }
    let brief;
    let briefError = "";
    try {
      const generated = await generateAiResearchBrief({ triggerType: "auto-datayes-finish", windowDays: body.windowDays || 7 });
      brief = generated.brief;
    } catch (error) {
      briefError = error.message;
      brief = error.brief || await buildResearchBrief();
    }
    sendCorsJson(response, 200, { status: "analyzed", imported, selection, brief, aiError, briefError });
    return;
  }

  if (url.pathname.startsWith("/api/backtest/")) {
    sendJson(response, 410, { error: "Backtest is temporarily disabled." });
    return;
  }

  if (!existsSync(dbPath)) {
    sendJson(response, 404, { error: "Database not found. Run npm run scan:futu first." });
    return;
  }

  if (url.pathname === "/api/reports") {
    const rows = await all(
      `SELECT report_date, generated_at, source, scanned_symbols, qualified_symbols, errors_count
       FROM scan_reports
       ORDER BY generated_at DESC
       LIMIT 120`
    );
    sendJson(response, 200, { reports: rows });
    return;
  }

  if (url.pathname === "/api/report") {
    const date = url.searchParams.get("date");
    const generatedAt = url.searchParams.get("generatedAt");
    const market = String(url.searchParams.get("market") || "US").toUpperCase();
    const source = market === "HK" ? "futu_hk" : "futu";
    const row = generatedAt
      ? await get(`SELECT raw_json FROM scan_reports WHERE generated_at = ?`, [generatedAt])
      : date
        ? await get(`SELECT raw_json FROM scan_reports WHERE report_date = ? AND source = ? ORDER BY generated_at DESC LIMIT 1`, [date, source])
        : await get(`SELECT raw_json FROM scan_reports WHERE source = ? ORDER BY generated_at DESC LIMIT 1`, [source]);
    if (!row) {
      sendJson(response, 404, { error: "Report not found" });
      return;
    }
    sendJson(response, 200, JSON.parse(row.raw_json));
    return;
  }

  if (url.pathname === "/api/history") {
    const ticker = String(url.searchParams.get("ticker") || "").toUpperCase();
    if (!ticker) {
      sendJson(response, 400, { error: "ticker is required" });
      return;
    }
    const rows = await all(
      `SELECT report_date, generated_at, ticker, name, score, cp_ratio, leap_ratio,
              total_volume, call_volume, premium_flow, stock_dollar_volume, hot_contract, flow_type
       FROM stock_records
       WHERE ticker = ?
       ORDER BY generated_at DESC
       LIMIT 180`,
      [ticker]
    );
    sendJson(response, 200, { ticker, history: rows });
    return;
  }

  /* Backtest API is temporarily disabled.
  if (url.pathname === "/api/backtest/summary") {
    const rows = await all(
      `SELECT r.horizon_days, r.status, s.qualified_by_leap,
              CASE WHEN s.cp_ratio >= 1 THEN 'call_dominant' ELSE 'put_dominant' END AS cp_group,
              CASE WHEN s.score >= 75 THEN 'score_high'
                   WHEN s.score >= 50 THEN 'score_mid'
                   ELSE 'score_low' END AS score_group,
              r.return_pct, r.max_drawdown_pct
       FROM backtest_results r
       JOIN backtest_signals s ON s.signal_id = r.signal_id`
    );
    sendJson(response, 200, summarizeBacktest(rows));
    return;
  }

  if (url.pathname === "/api/backtest/signals") {
    const ticker = String(url.searchParams.get("ticker") || "").toUpperCase();
    const horizon = Number(url.searchParams.get("horizon") || 0);
    const params = [];
    const clauses = [];
    if (ticker) {
      clauses.push("s.ticker = ?");
      params.push(ticker);
    }
    if (horizon) {
      clauses.push("r.horizon_days = ?");
      params.push(horizon);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await all(
      `SELECT s.signal_id, s.report_date, s.generated_at, s.ticker, s.score, s.option_volume,
              s.leap_ratio, s.cp_ratio, s.premium_flow, s.qualified_by_leap, s.raw_json,
              r.horizon_days, r.entry_date, r.entry_close, r.exit_date, r.exit_close,
              r.return_pct, r.max_drawdown_pct, r.status
       FROM backtest_signals s
       LEFT JOIN backtest_results r ON r.signal_id = s.signal_id
       ${where}
       ORDER BY s.report_date DESC, s.score DESC, r.horizon_days ASC
       LIMIT 500`,
      params
    );
    sendJson(response, 200, { signals: rows.map(normalizeBacktestRow) });
    return;
  }

  if (url.pathname === "/api/backtest/ticker") {
    const ticker = String(url.searchParams.get("ticker") || "").toUpperCase();
    if (!ticker) {
      sendJson(response, 400, { error: "ticker is required" });
      return;
    }
    const rows = await all(
      `SELECT s.signal_id, s.report_date, s.generated_at, s.ticker, s.score, s.option_volume,
              s.leap_ratio, s.cp_ratio, s.premium_flow, s.qualified_by_leap, s.raw_json,
              r.horizon_days, r.entry_date, r.entry_close, r.exit_date, r.exit_close,
              r.return_pct, r.max_drawdown_pct, r.status
       FROM backtest_signals s
       LEFT JOIN backtest_results r ON r.signal_id = s.signal_id
       WHERE s.ticker = ?
       ORDER BY s.report_date DESC, r.horizon_days ASC
       LIMIT 240`,
      [ticker]
    );
    sendJson(response, 200, { ticker, signals: rows.map(normalizeBacktestRow) });
    return;
  }
  */

  sendJson(response, 404, { error: "Unknown API endpoint" });
}

function serveStatic(url, response) {
  const requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(root, requested));
  if (!filePath.startsWith(root) || !existsSync(filePath)) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  response.writeHead(200, { "content-type": mime[path.extname(filePath)] || "application/octet-stream" });
  createReadStream(filePath).pipe(response);
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function sendCorsJson(response, status, payload) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type, sentry-trace, baggage, traceparent, tracestate",
    "access-control-max-age": "86400"
  });
  response.end(JSON.stringify(payload));
}

function sendExcelHtml(response, { fileName, title, rows, meta = [] }) {
  const headers = Object.keys(rows[0] || {});
  const metaRows = meta.filter(([, value]) => value !== undefined && value !== null && value !== "");
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: "Microsoft YaHei", Arial, sans-serif; }
    table { border-collapse: collapse; }
    th, td { border: 1px solid #999; padding: 6px 8px; mso-number-format:"\\@"; vertical-align: top; }
    th { background: #dbeafe; font-weight: 700; }
    .meta th { background: #f1f5f9; }
  </style>
</head>
<body>
  <h2>${escapeHtml(title)}</h2>
  ${metaRows.length ? `<table class="meta">${metaRows.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join("")}</table><br />` : ""}
  <table>
    <thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead>
    <tbody>
      ${rows.map((row) => `<tr>${headers.map((header) => `<td>${escapeHtml(row[header])}</td>`).join("")}</tr>`).join("")}
    </tbody>
  </table>
</body>
</html>`;
  response.writeHead(200, {
    "content-type": "application/vnd.ms-excel; charset=utf-8",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    "cache-control": "no-store"
  });
  response.end(`\ufeff${html}`);
}

function normalizeScreenshotAnalysisExportRow(stock) {
  const basic = stock.basic || {};
  const trend = stock.trend || {};
  const baseChain = stock.chain || {};
  const deepseekChain = stock.deepseekChain || {};
  const chain = deepseekChain.upstream || deepseekChain.midstream || deepseekChain.downstream ? deepseekChain : baseChain;
  return {
    "股票代码": stock.tsCode || "",
    "股票名称": stock.name || "",
    "题材": stock.theme || "",
    "板块": stock.sector || "",
    "同花顺概念": Array.isArray(stock.thsConcepts) ? stock.thsConcepts.join(" / ") : "",
    "同花顺行业": Array.isArray(stock.thsIndustries) ? stock.thsIndustries.join(" / ") : "",
    "题材来源": stock.themeSource || "",
    "板块来源": stock.sectorSource || "",
    "地区": stock.area || "",
    "市场": stock.market || "",
    "产业链环节": chain.chainSegment || "",
    "上游": chain.upstream || "",
    "中游": chain.midstream || "",
    "下游": chain.downstream || "",
    "产业链依据": chain.evidence || "",
    "拆链来源": chain === deepseekChain ? "DeepSeek" : "规则/Tushare",
    "炒作逻辑": stock.speculationLogic || "",
    "走势状态": trend.state || "",
    "20日涨跌幅": numberOrBlank(trend.return20),
    "60日涨跌幅": numberOrBlank(trend.return60),
    "MA5": numberOrBlank(trend.ma5),
    "MA20": numberOrBlank(trend.ma20),
    "MA60": numberOrBlank(trend.ma60),
    "距60日高点": numberOrBlank(trend.distanceFromHigh60),
    "收盘价": numberOrBlank(basic.close),
    "涨跌幅": numberOrBlank(basic.pctChg),
    "换手率": numberOrBlank(basic.turnoverRate),
    "量比": numberOrBlank(basic.volumeRatio),
    "PE_TTM": numberOrBlank(basic.peTtm),
    "PB": numberOrBlank(basic.pb),
    "总市值万元": numberOrBlank(basic.totalMv),
    "流通市值万元": numberOrBlank(basic.circMv)
  };
}

function normalizeStockPoolExportRow(row) {
  return {
    "股票代码": row.tsCode || "",
    "股票名称": row.name || "",
    "题材": row.theme || "",
    "板块": row.sector || "",
    "标签": row.tags || "",
    "备注": row.note || "",
    "来源": row.source || "",
    "创建时间": formatExportDate(row.createdAt),
    "更新时间": formatExportDate(row.updatedAt),
    "最近分析时间": formatExportDate(row.lastAnalyzedAt)
  };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function numberOrBlank(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : "";
}

function formatExportDate(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("zh-CN", { hour12: false });
}

function dateStamp() {
  return new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
}

function normalizeBriefDate(value) {
  const text = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  if (/^\d{8}$/.test(text)) return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.RESEARCH_BRIEF_TIMEZONE || "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

async function readMultipartPdfFiles(request) {
  const form = await readMultipartForm(request);
  return form.files
    .filter((file) => file.fileName.toLowerCase().endsWith(".pdf") && file.buffer.length > 0)
    .map((file) => ({ fileName: file.fileName, buffer: file.buffer }));
}

async function readMultipartForm(request) {
  const contentType = request.headers["content-type"] || "";
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!boundaryMatch) throw new Error("multipart/form-data boundary is required.");
  const boundary = Buffer.from(`--${boundaryMatch[1] || boundaryMatch[2]}`);
  const body = await readRequestBuffer(request);
  const fields = {};
  const files = [];
  let start = body.indexOf(boundary);
  while (start >= 0) {
    const next = body.indexOf(boundary, start + boundary.length);
    if (next < 0) break;
    const part = body.subarray(start + boundary.length + 2, next - 2);
    const separator = Buffer.from("\r\n\r\n");
    const headerEnd = part.indexOf(separator);
    if (headerEnd > 0) {
      const headers = part.subarray(0, headerEnd).toString("utf8");
      const nameMatch = headers.match(/name="([^"]+)"/i);
      const fileNameMatch = headers.match(/filename="([^"]+)"/i);
      const typeMatch = headers.match(/content-type:\s*([^\r\n]+)/i);
      const content = part.subarray(headerEnd + separator.length);
      const fieldName = nameMatch?.[1] || "";
      const fileName = fileNameMatch?.[1] || "";
      if (fileName && content.length > 0) {
        files.push({ fieldName, fileName, contentType: typeMatch?.[1] || "", buffer: content });
      } else if (fieldName) {
        fields[fieldName] = content.toString("utf8");
      }
    }
    start = next;
  }
  return { fields, files };
}

function extractStockEntries(text) {
  const rows = [];
  const seen = new Set();
  const lines = String(text || "").split(/\r?\n/);
  for (const line of lines) {
    const matches = Array.from(line.matchAll(/(\d{6})\s*[.．]?\s*(SH|SZ|BJ)/gi));
    for (const match of matches) {
      const tsCode = `${match[1]}.${match[2].toUpperCase()}`;
      if (seen.has(tsCode)) continue;
      const after = line.slice(match.index + match[0].length).trim();
      const before = line.slice(0, match.index).trim();
      const name = extractNearbyStockName(after) || extractNearbyStockName(before.split(/\s+/).pop() || "");
      rows.push({ tsCode, name, sourceLine: line.trim() });
      seen.add(tsCode);
    }
  }
  const compactMatches = String(text || "").match(/\d{6}\s*[.．]?\s*(?:SH|SZ|BJ)/gi) || [];
  for (const value of compactMatches) {
    const match = value.match(/(\d{6})\s*[.．]?\s*(SH|SZ|BJ)/i);
    const tsCode = `${match[1]}.${match[2].toUpperCase()}`;
    if (!seen.has(tsCode)) {
      rows.push({ tsCode, name: "", sourceLine: value });
      seen.add(tsCode);
    }
  }
  return rows;
}

function extractNearbyStockName(text) {
  const match = String(text || "").match(/[\u4e00-\u9fa5A-Za-z]{2,12}/);
  if (!match) return "";
  const name = match[0].replace(/^(SH|SZ|BJ)$/i, "");
  return /^(突破触发|趋势达标候选|二阶段强势|首次突破|可执行|不可追|等待结构)$/.test(name) ? "" : name;
}

function readRequestBuffer(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

async function readJsonBody(request) {
  const buffer = await readRequestBuffer(request);
  if (!buffer.length) return {};
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    return {};
  }
}

function openDb() {
  return new sqlite3.Database(dbPath);
}

function all(sql, params = []) {
  const db = openDb();
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      db.close();
      if (error) reject(error);
      else resolve(rows);
    });
  });
}

function get(sql, params = []) {
  const db = openDb();
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      db.close();
      if (error) reject(error);
      else resolve(row);
    });
  });
}

function runSql(sql, params = []) {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = openDb();
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      db.close();
      if (error) reject(error);
      else resolve({ changes: this.changes, lastID: this.lastID });
    });
  });
}

let mysqlPoolPromise = null;

async function getMysqlPool() {
  if (!mysqlUrl) return null;
  if (!mysqlPoolPromise) {
    mysqlPoolPromise = createMysqlPool();
  }
  return mysqlPoolPromise;
}

async function createMysqlPool() {
  const parsed = new URL(mysqlUrl);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (database) {
    const serverUrl = new URL(mysqlUrl);
    serverUrl.pathname = "/";
    const setup = await mysql.createConnection(serverUrl.toString());
    await setup.query(`CREATE DATABASE IF NOT EXISTS \`${escapeMysqlIdentifier(database)}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await setup.end();
  }
  return mysql.createPool({
    uri: mysqlUrl,
    waitForConnections: true,
    connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT || 5),
    namedPlaceholders: false
  });
}

function escapeMysqlIdentifier(value) {
  return String(value || "").replace(/`/g, "``");
}

async function mysqlAll(sql, params = []) {
  const pool = await getMysqlPool();
  const [rows] = await pool.query(sql, params);
  return rows;
}

async function mysqlGet(sql, params = []) {
  const rows = await mysqlAll(sql, params);
  return rows[0] || null;
}

async function mysqlRun(sql, params = []) {
  const pool = await getMysqlPool();
  const [result] = await pool.execute(sql, params);
  return { changes: result.affectedRows || 0, lastID: result.insertId || 0 };
}

let infoRadarReadyPromise = null;

async function ensureInfoRadarColumn(name, definition) {
  const row = await mysqlGet("SHOW COLUMNS FROM info_items LIKE ?", [name]);
  if (!row) await mysqlRun(`ALTER TABLE info_items ADD COLUMN \`${name}\` ${definition}`);
}

async function ensureInfoRadarSchema() {
  if (!mysqlUrl) throw new Error("MYSQL_URL is required for the information radar.");
  if (!infoRadarReadyPromise) {
    infoRadarReadyPromise = (async () => {
      await mysqlRun(`CREATE TABLE IF NOT EXISTS info_sources (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        source_key VARCHAR(96) NOT NULL UNIQUE,
        name VARCHAR(255) NOT NULL,
        tier CHAR(1) NOT NULL DEFAULT 'C',
        category VARCHAR(64) NOT NULL DEFAULT 'news',
        region VARCHAR(64) NOT NULL DEFAULT 'overseas',
        language VARCHAR(32) NOT NULL DEFAULT '',
        feed_url TEXT NULL,
        homepage_url TEXT NULL,
        enabled TINYINT NOT NULL DEFAULT 1,
        last_success_at DATETIME(3) NULL,
        last_error TEXT NULL,
        created_at DATETIME(3) NOT NULL,
        updated_at DATETIME(3) NOT NULL,
        INDEX idx_info_sources_tier (tier),
        INDEX idx_info_sources_category (category)
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await mysqlRun(`CREATE TABLE IF NOT EXISTS info_collection_runs (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        started_at DATETIME(3) NOT NULL,
        finished_at DATETIME(3) NULL,
        status VARCHAR(32) NOT NULL,
        source_count INT NOT NULL DEFAULT 0,
        fetched_count INT NOT NULL DEFAULT 0,
        inserted_count INT NOT NULL DEFAULT 0,
        updated_count INT NOT NULL DEFAULT 0,
        error_count INT NOT NULL DEFAULT 0,
        errors_json LONGTEXT NULL,
        INDEX idx_info_runs_started (started_at),
        INDEX idx_info_runs_status (status)
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await mysqlRun(`CREATE TABLE IF NOT EXISTS info_items (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        item_hash CHAR(64) NOT NULL UNIQUE,
        source_id BIGINT NOT NULL,
        title VARCHAR(1024) NOT NULL,
        title_zh VARCHAR(1024) NULL,
        url TEXT NOT NULL,
        summary LONGTEXT NULL,
        summary_zh LONGTEXT NULL,
        published_at DATETIME(3) NULL,
        collected_at DATETIME(3) NOT NULL,
        language VARCHAR(32) DEFAULT '',
        themes_json TEXT NULL,
        entities_json LONGTEXT NULL,
        reliability_score DECIMAL(6,2) NOT NULL DEFAULT 0,
        relevance_score DECIMAL(6,2) NOT NULL DEFAULT 0,
        impact_score DECIMAL(6,2) NOT NULL DEFAULT 0,
        total_score DECIMAL(6,2) NOT NULL DEFAULT 0,
        verification_status VARCHAR(32) NOT NULL DEFAULT 'single_source',
        translation_status VARCHAR(32) NOT NULL DEFAULT 'pending',
        translation_model VARCHAR(128) NULL,
        translation_error TEXT NULL,
        raw_json LONGTEXT NULL,
        created_at DATETIME(3) NOT NULL,
        updated_at DATETIME(3) NOT NULL,
        INDEX idx_info_items_published (published_at),
        INDEX idx_info_items_score (total_score),
        INDEX idx_info_items_source (source_id),
        CONSTRAINT fk_info_items_source FOREIGN KEY (source_id) REFERENCES info_sources(id)
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await ensureInfoRadarColumn("title_zh", "VARCHAR(1024) NULL AFTER title");
      await ensureInfoRadarColumn("summary_zh", "LONGTEXT NULL AFTER summary");
      await ensureInfoRadarColumn("translation_status", "VARCHAR(32) NOT NULL DEFAULT 'pending' AFTER verification_status");
      await ensureInfoRadarColumn("translation_model", "VARCHAR(128) NULL AFTER translation_status");
      await ensureInfoRadarColumn("translation_error", "TEXT NULL AFTER translation_model");
    })().catch((error) => {
      infoRadarReadyPromise = null;
      throw error;
    });
  }
  return infoRadarReadyPromise;
}

async function runInfoRadarCollection({ limit = 12 } = {}) {
  await ensureInfoRadarSchema();
  const startedAt = new Date();
  const run = await mysqlRun(
    "INSERT INTO info_collection_runs (started_at, status) VALUES (?, 'running')",
    [mysqlDateTime(startedAt)]
  );
  try {
    const output = await runProcess("python", ["scripts/info_radar_collector.py", "--limit", String(Math.max(1, Math.min(30, limit)))], {
      envOverrides: { PYTHONUTF8: "1" }
    });
    const payload = JSON.parse(extractJsonLine(output));
    const now = mysqlDateTime(new Date());
    const sourceIds = new Map();
    for (const source of payload.sources || []) {
      await mysqlRun(`INSERT INTO info_sources
        (source_key, name, tier, category, region, language, feed_url, homepage_url, enabled, last_success_at, last_error, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, NULL, ?, ?)
        ON DUPLICATE KEY UPDATE name=VALUES(name), tier=VALUES(tier), category=VALUES(category), region=VALUES(region),
          language=VALUES(language), feed_url=VALUES(feed_url), homepage_url=VALUES(homepage_url),
          last_success_at=VALUES(last_success_at), last_error=NULL, updated_at=VALUES(updated_at)`,
      [source.key, source.name, source.tier, source.category, source.region, source.language, source.url, source.homepage, now, now, now]);
      const row = await mysqlGet("SELECT id FROM info_sources WHERE source_key = ?", [source.key]);
      sourceIds.set(source.key, row.id);
    }
    for (const failure of payload.errors || []) {
      await mysqlRun("UPDATE info_sources SET last_error = ?, updated_at = ? WHERE source_key = ?", [failure.error, now, failure.source_key]);
    }
    let inserted = 0;
    let updated = 0;
    for (const item of payload.items || []) {
      const result = await mysqlRun(`INSERT INTO info_items
        (item_hash, source_id, title, url, summary, published_at, collected_at, language, themes_json, entities_json,
         reliability_score, relevance_score, impact_score, total_score, verification_status, raw_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, 'single_source', ?, ?, ?)
        ON DUPLICATE KEY UPDATE title=VALUES(title), summary=VALUES(summary), published_at=VALUES(published_at),
          themes_json=VALUES(themes_json), reliability_score=VALUES(reliability_score), relevance_score=VALUES(relevance_score),
          impact_score=VALUES(impact_score), total_score=VALUES(total_score), raw_json=VALUES(raw_json), updated_at=VALUES(updated_at)`,
      [item.item_hash, sourceIds.get(item.source_key), item.title, item.url, item.summary,
        item.published_at ? mysqlDateTime(item.published_at) : null, now, item.language,
        JSON.stringify(item.themes || []), item.reliability_score, item.relevance_score, item.impact_score,
        item.total_score, JSON.stringify(item), now, now]);
      if (result.changes === 1) inserted += 1;
      else updated += 1;
    }
    const status = (payload.errors || []).length ? "partial" : "success";
    await mysqlRun(`UPDATE info_collection_runs SET finished_at=?, status=?, source_count=?, fetched_count=?, inserted_count=?,
      updated_count=?, error_count=?, errors_json=? WHERE id=?`,
    [now, status, (payload.sources || []).length, (payload.items || []).length, inserted, updated,
      (payload.errors || []).length, JSON.stringify(payload.errors || []), run.lastID]);
    let translation = { translated: 0, failed: 0, pending: 0 };
    try {
      translation = await translatePendingInfoRadarItems({ limit: Math.max(20, (payload.items || []).length + 5) });
    } catch (error) {
      translation = { translated: 0, failed: 0, pending: (payload.items || []).length, error: error.message };
    }
    return { runId: run.lastID, status, fetched: (payload.items || []).length, inserted, updated, translation, errors: payload.errors || [] };
  } catch (error) {
    await mysqlRun("UPDATE info_collection_runs SET finished_at=?, status='failed', error_count=1, errors_json=? WHERE id=?",
      [mysqlDateTime(new Date()), JSON.stringify([{ error: error.message }]), run.lastID]);
    throw error;
  }
}

async function translatePendingInfoRadarItems({ limit = 40 } = {}) {
  await ensureInfoRadarSchema();
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not configured for DeepSeek translation.");
  }
  const rows = await mysqlAll(`SELECT id, title, summary FROM info_items
    WHERE (title_zh IS NULL OR title_zh = '') AND language <> 'zh'
    ORDER BY COALESCE(published_at, collected_at) DESC LIMIT ?`, [Math.max(1, Math.min(100, limit))]);
  if (!rows.length) return { translated: 0, failed: 0, pending: 0, model: infoRadarTranslationModel() };
  let translated = 0;
  let failed = 0;
  for (let index = 0; index < rows.length; index += 10) {
    const batch = rows.slice(index, index + 10);
    try {
      const translations = await callInfoRadarTranslationModel(batch);
      const byId = new Map(translations.map((item) => [Number(item.id), item]));
      for (const row of batch) {
        const item = byId.get(Number(row.id));
        if (!item?.titleZh) {
          failed += 1;
          await mysqlRun("UPDATE info_items SET translation_status='failed', translation_error=?, updated_at=? WHERE id=?",
            ["Model response did not contain a Chinese title.", mysqlDateTime(new Date()), row.id]);
          continue;
        }
        await mysqlRun(`UPDATE info_items SET title_zh=?, summary_zh=?, translation_status='success', translation_model=?,
          translation_error=NULL, updated_at=? WHERE id=?`,
        [String(item.titleZh).slice(0, 1024), String(item.summaryZh || "").slice(0, 12000), infoRadarTranslationModel(), mysqlDateTime(new Date()), row.id]);
        translated += 1;
      }
    } catch (error) {
      failed += batch.length;
      for (const row of batch) {
        await mysqlRun("UPDATE info_items SET translation_status='failed', translation_error=?, updated_at=? WHERE id=?",
          [String(error.message).slice(0, 1000), mysqlDateTime(new Date()), row.id]);
      }
    }
  }
  const pending = await mysqlGet("SELECT COUNT(*) AS total FROM info_items WHERE (title_zh IS NULL OR title_zh='') AND language <> 'zh'");
  return { translated, failed, pending: Number(pending?.total || 0), model: infoRadarTranslationModel() };
}

function infoRadarTranslationModel() {
  return process.env.INFO_RADAR_TRANSLATION_MODEL
    || process.env.DEEPSEEK_V4_FLASH_MODEL
    || process.env.SCREENSHOT_STOCK_MODEL
    || "deepseek-v4-flash";
}

async function callInfoRadarTranslationModel(rows) {
  const baseUrl = (process.env.DEEPSEEK_BASE_URL || process.env.OPENAI_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: infoRadarTranslationModel(),
      temperature: 0.05,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "你是科技产业情报翻译员。只做忠实中文翻译，不增加事实、不做投资判断、不改变公司名、产品名、数字、日期和技术缩写。返回严格JSON。"
        },
        {
          role: "user",
          content: `把以下科技资讯翻译成简体中文。标题准确自然；摘要保持原意并控制在180个汉字内。返回 {"translations":[{"id":1,"titleZh":"","summaryZh":""}]}。输入：${JSON.stringify(rows)}`
        }
      ]
    })
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`DeepSeek translation ${response.status}: ${text.slice(0, 400)}`);
  const payload = JSON.parse(text);
  const content = String(payload.choices?.[0]?.message?.content || "{}").replace(/^```(?:json)?\s*|\s*```$/g, "");
  const parsed = JSON.parse(content);
  return Array.isArray(parsed.translations) ? parsed.translations : [];
}

async function listInfoRadarItems(params) {
  await ensureInfoRadarSchema();
  const page = Math.max(1, Number(params.get("page") || 1));
  const pageSize = Math.max(10, Math.min(100, Number(params.get("pageSize") || 25)));
  const where = [];
  const values = [];
  const search = String(params.get("search") || "").trim();
  const tier = String(params.get("tier") || "").trim().toUpperCase();
  const category = String(params.get("category") || "").trim();
  const region = String(params.get("region") || "").trim();
  const date = String(params.get("date") || "").trim();
  if (search) {
    where.push("(i.title LIKE ? OR i.title_zh LIKE ? OR i.summary LIKE ? OR i.summary_zh LIKE ? OR i.themes_json LIKE ? OR s.name LIKE ?)");
    values.push(...Array(6).fill(`%${search}%`));
  }
  if (/^[A-D]$/.test(tier)) { where.push("s.tier = ?"); values.push(tier); }
  if (category) { where.push("s.category = ?"); values.push(category); }
  if (region) { where.push("s.region = ?"); values.push(region); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) { where.push("DATE(COALESCE(i.published_at, i.collected_at)) = ?"); values.push(date); }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const count = await mysqlGet(`SELECT COUNT(*) AS total FROM info_items i JOIN info_sources s ON s.id=i.source_id ${clause}`, values);
  const rows = await mysqlAll(`SELECT i.id, i.title, i.title_zh AS titleZh, i.url, i.summary, i.summary_zh AS summaryZh,
    i.translation_status AS translationStatus, i.translation_model AS translationModel,
    i.published_at AS publishedAt, i.collected_at AS collectedAt,
    i.themes_json AS themesJson, i.reliability_score AS reliabilityScore, i.relevance_score AS relevanceScore,
    i.impact_score AS impactScore, i.total_score AS totalScore, i.verification_status AS verificationStatus,
    s.source_key AS sourceKey, s.name AS sourceName, s.tier, s.category, s.region
    FROM info_items i JOIN info_sources s ON s.id=i.source_id ${clause}
    ORDER BY COALESCE(i.published_at, i.collected_at) DESC, i.total_score DESC LIMIT ? OFFSET ?`,
  [...values, pageSize, (page - 1) * pageSize]);
  return { page, pageSize, total: Number(count?.total || 0), items: rows.map(normalizeInfoRadarRow) };
}

async function getInfoRadarItem(id) {
  await ensureInfoRadarSchema();
  const row = await mysqlGet(`SELECT i.*, s.source_key, s.name AS source_name, s.tier, s.category, s.region,
    s.homepage_url FROM info_items i JOIN info_sources s ON s.id=i.source_id WHERE i.id=?`, [id]);
  if (!row) return null;
  return normalizeInfoRadarRow({
    id: row.id, title: row.title, titleZh: row.title_zh, url: row.url, summary: row.summary, summaryZh: row.summary_zh,
    translationStatus: row.translation_status, translationModel: row.translation_model, translationError: row.translation_error,
    publishedAt: row.published_at,
    collectedAt: row.collected_at, themesJson: row.themes_json, reliabilityScore: row.reliability_score,
    relevanceScore: row.relevance_score, impactScore: row.impact_score, totalScore: row.total_score,
    verificationStatus: row.verification_status, sourceKey: row.source_key, sourceName: row.source_name,
    tier: row.tier, category: row.category, region: row.region, homepageUrl: row.homepage_url
  });
}

async function getInfoRadarMetrics() {
  await ensureInfoRadarSchema();
  const totals = await mysqlGet(`SELECT COUNT(*) AS total,
    SUM(DATE(COALESCE(published_at, collected_at)) = CURRENT_DATE()) AS today,
    SUM(total_score >= 75) AS highSignal,
    SUM(translation_status='success') AS translated,
    SUM(language <> 'zh' AND (title_zh IS NULL OR title_zh='')) AS pendingTranslation,
    ROUND(AVG(total_score), 1) AS averageScore FROM info_items`);
  const sources = await mysqlGet(`SELECT COUNT(*) AS totalSources, SUM(enabled=1 AND last_error IS NULL) AS healthySources,
    SUM(tier IN ('S','A')) AS primarySources FROM info_sources`);
  const run = await mysqlGet(`SELECT id, started_at AS startedAt, finished_at AS finishedAt, status, fetched_count AS fetched,
    inserted_count AS inserted, error_count AS errors FROM info_collection_runs ORDER BY id DESC LIMIT 1`);
  return { ...totals, ...sources, latestRun: run || null };
}

function normalizeInfoRadarRow(row) {
  let themes = [];
  try { themes = JSON.parse(row.themesJson || "[]"); } catch { themes = []; }
  return { ...row, themes, themesJson: undefined };
}

let stockPoolReadyPromise = null;

async function ensureScreenshotStockPoolTable() {
  if (!stockPoolReadyPromise) {
    stockPoolReadyPromise = getMysqlPool().then((pool) => {
      if (pool) {
        return mysqlRun(`
          CREATE TABLE IF NOT EXISTS screenshot_stock_pool (
            ts_code VARCHAR(16) PRIMARY KEY,
            name VARCHAR(128) DEFAULT '',
            theme VARCHAR(128) DEFAULT '',
            sector VARCHAR(128) DEFAULT '',
            tags VARCHAR(512) DEFAULT '',
            note TEXT NULL,
            source VARCHAR(64) DEFAULT '',
            raw_json LONGTEXT NULL,
            created_at DATETIME(3) NOT NULL,
            updated_at DATETIME(3) NOT NULL,
            last_analyzed_at DATETIME(3) NULL,
            INDEX idx_screenshot_stock_pool_updated (updated_at),
            INDEX idx_screenshot_stock_pool_name (name),
            INDEX idx_screenshot_stock_pool_theme (theme)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }
      return runSql(`
        CREATE TABLE IF NOT EXISTS screenshot_stock_pool (
          ts_code TEXT PRIMARY KEY,
          name TEXT DEFAULT '',
          theme TEXT DEFAULT '',
          sector TEXT DEFAULT '',
          tags TEXT DEFAULT '',
          note TEXT DEFAULT '',
          source TEXT DEFAULT '',
          raw_json TEXT DEFAULT '{}',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          last_analyzed_at TEXT DEFAULT ''
        )
      `);
    });
  }
  await stockPoolReadyPromise;
}

async function saveScreenshotStockPool(stocks, options = {}) {
  await ensureScreenshotStockPoolTable();
  const saved = [];
  for (const stock of stocks) {
    if (!stock?.tsCode) continue;
    saved.push(await upsertScreenshotStockPool({
      tsCode: stock.tsCode,
      name: stock.name,
      theme: stock.theme,
      sector: stock.sector,
      source: options.source || "screenshot-analysis",
      rawJson: JSON.stringify(stock),
      lastAnalyzedAt: new Date().toISOString()
    }));
  }
  return saved;
}

async function upsertScreenshotStockPool(input) {
  await ensureScreenshotStockPoolTable();
  const tsCode = String(input.tsCode || "").trim().toUpperCase();
  if (!/^\d{6}\.(SH|SZ|BJ)$/.test(tsCode)) throw new Error("tsCode must look like 603124.SH.");
  const pool = await getMysqlPool();
  const now = pool ? mysqlDateTime(new Date()) : new Date().toISOString();
  const existing = pool
    ? await mysqlGet(`SELECT * FROM screenshot_stock_pool WHERE ts_code = ?`, [tsCode])
    : await get(`SELECT * FROM screenshot_stock_pool WHERE ts_code = ?`, [tsCode]);
  const row = {
    tsCode,
    name: String(input.name ?? existing?.name ?? "").trim(),
    theme: String(input.theme ?? existing?.theme ?? "").trim(),
    sector: String(input.sector ?? existing?.sector ?? "").trim(),
    tags: String(input.tags ?? existing?.tags ?? "").trim(),
    note: String(input.note ?? existing?.note ?? "").trim(),
    source: String(input.source ?? existing?.source ?? "").trim(),
    rawJson: String(input.rawJson ?? existing?.raw_json ?? "{}"),
    createdAt: existing?.created_at || now,
    updatedAt: now,
    lastAnalyzedAt: normalizeDbDate(input.lastAnalyzedAt ?? existing?.last_analyzed_at ?? "", Boolean(pool))
  };
  if (pool) {
    await mysqlRun(
      `INSERT INTO screenshot_stock_pool
         (ts_code, name, theme, sector, tags, note, source, raw_json, created_at, updated_at, last_analyzed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         theme = VALUES(theme),
         sector = VALUES(sector),
         tags = VALUES(tags),
         note = VALUES(note),
         source = VALUES(source),
         raw_json = VALUES(raw_json),
         updated_at = VALUES(updated_at),
         last_analyzed_at = VALUES(last_analyzed_at)`,
      [row.tsCode, row.name, row.theme, row.sector, row.tags, row.note, row.source, row.rawJson, row.createdAt, row.updatedAt, row.lastAnalyzedAt]
    );
  } else {
    await runSql(
      `INSERT INTO screenshot_stock_pool
         (ts_code, name, theme, sector, tags, note, source, raw_json, created_at, updated_at, last_analyzed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(ts_code) DO UPDATE SET
         name = excluded.name,
         theme = excluded.theme,
         sector = excluded.sector,
         tags = excluded.tags,
         note = excluded.note,
         source = excluded.source,
         raw_json = excluded.raw_json,
         updated_at = excluded.updated_at,
         last_analyzed_at = excluded.last_analyzed_at`,
      [row.tsCode, row.name, row.theme, row.sector, row.tags, row.note, row.source, row.rawJson, row.createdAt, row.updatedAt, row.lastAnalyzedAt]
    );
  }
  return row;
}

async function listScreenshotStockPool(query = "", limit = 500) {
  await ensureScreenshotStockPoolTable();
  const keyword = `%${query}%`;
  const pool = await getMysqlPool();
  const rows = query
    ? pool
      ? await mysqlAll(
        `SELECT * FROM screenshot_stock_pool
         WHERE ts_code LIKE ? OR name LIKE ? OR theme LIKE ? OR sector LIKE ? OR tags LIKE ? OR note LIKE ?
         ORDER BY updated_at DESC
         LIMIT ?`,
        [keyword, keyword, keyword, keyword, keyword, keyword, limit]
      )
      : await all(
        `SELECT * FROM screenshot_stock_pool
         WHERE ts_code LIKE ? OR name LIKE ? OR theme LIKE ? OR sector LIKE ? OR tags LIKE ? OR note LIKE ?
         ORDER BY updated_at DESC
         LIMIT ?`,
        [keyword, keyword, keyword, keyword, keyword, keyword, limit]
      )
    : pool
      ? await mysqlAll(`SELECT * FROM screenshot_stock_pool ORDER BY updated_at DESC LIMIT ?`, [limit])
      : await all(`SELECT * FROM screenshot_stock_pool ORDER BY updated_at DESC LIMIT ?`, [limit]);
  return rows.map(normalizeScreenshotStockPoolRow);
}

async function deleteScreenshotStockPool(tsCode) {
  await ensureScreenshotStockPoolTable();
  const pool = await getMysqlPool();
  return pool
    ? mysqlRun(`DELETE FROM screenshot_stock_pool WHERE ts_code = ?`, [tsCode])
    : runSql(`DELETE FROM screenshot_stock_pool WHERE ts_code = ?`, [tsCode]);
}

function normalizeScreenshotStockPoolRow(row) {
  return {
    tsCode: row.ts_code,
    name: row.name || "",
    theme: row.theme || "",
    sector: row.sector || "",
    tags: row.tags || "",
    note: row.note || "",
    source: row.source || "",
    createdAt: row.created_at || "",
    updatedAt: row.updated_at || "",
    lastAnalyzedAt: row.last_analyzed_at || ""
  };
}

async function buildDbStatus() {
  const status = {
    appDb: mysqlUrl ? "mysql" : "sqlite",
    mysqlConfigured: Boolean(mysqlUrl),
    mysqlConnected: false,
    sqlitePath: dbPath,
    mysqlDatabase: ""
  };
  if (!mysqlUrl) return status;
  try {
    const parsed = new URL(mysqlUrl);
    status.mysqlDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
    const pool = await getMysqlPool();
    await pool.query("SELECT 1 AS ok");
    status.mysqlConnected = true;
  } catch (error) {
    status.error = error.message;
  }
  return status;
}

function mysqlDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 23).replace("T", " ");
}

function normalizeDbDate(value, forMysql = false) {
  if (!value) return forMysql ? null : "";
  return forMysql ? mysqlDateTime(value) : String(value);
}

function summarizeBacktest(rows) {
  const groups = new Map();
  for (const row of rows) {
    addSummaryGroup(groups, row.horizon_days, "all", row);
    addSummaryGroup(groups, row.horizon_days, row.qualified_by_leap ? "leap_qualified" : "leap_unqualified", row);
    addSummaryGroup(groups, row.horizon_days, row.cp_group, row);
    addSummaryGroup(groups, row.horizon_days, row.score_group, row);
  }
  return { summary: Array.from(groups.values()).map(finalizeSummaryGroup) };
}

function addSummaryGroup(groups, horizon, group, row) {
  const key = `${horizon}:${group}`;
  if (!groups.has(key)) {
    groups.set(key, {
      horizonDays: horizon,
      group,
      totalSamples: 0,
      completedSamples: 0,
      pendingSamples: 0,
      wins: 0,
      returns: [],
      drawdowns: []
    });
  }
  const item = groups.get(key);
  item.totalSamples += 1;
  if (row.status === "complete" && Number.isFinite(Number(row.return_pct))) {
    const returnPct = Number(row.return_pct);
    item.completedSamples += 1;
    item.wins += returnPct > 0 ? 1 : 0;
    item.returns.push(returnPct);
    if (Number.isFinite(Number(row.max_drawdown_pct))) item.drawdowns.push(Number(row.max_drawdown_pct));
  } else {
    item.pendingSamples += 1;
  }
}

function finalizeSummaryGroup(item) {
  const returns = item.returns.slice().sort((a, b) => a - b);
  const completed = item.completedSamples || 0;
  return {
    horizonDays: item.horizonDays,
    group: item.group,
    totalSamples: item.totalSamples,
    completedSamples: completed,
    pendingSamples: item.pendingSamples,
    winRate: completed ? item.wins / completed : null,
    averageReturnPct: completed ? average(returns) : null,
    medianReturnPct: completed ? median(returns) : null,
    maxDrawdownPct: item.drawdowns.length ? Math.min(...item.drawdowns) : null
  };
}

function normalizeBacktestRow(row) {
  let raw = {};
  try {
    raw = JSON.parse(row.raw_json || "{}");
  } catch {
    raw = {};
  }
  return {
    signal_id: row.signal_id,
    report_date: row.report_date,
    generated_at: row.generated_at,
    ticker: row.ticker,
    score: row.score,
    option_volume: row.option_volume,
    leap_ratio: row.leap_ratio,
    cp_ratio: row.cp_ratio,
    premium_flow: row.premium_flow,
    qualified_by_leap: Boolean(row.qualified_by_leap),
    horizon_days: row.horizon_days,
    entry_date: row.entry_date,
    entry_close: row.entry_close,
    exit_date: row.exit_date,
    exit_close: row.exit_close,
    return_pct: row.return_pct,
    max_drawdown_pct: row.max_drawdown_pct,
    status: row.status,
    sourceTopOptionContracts: raw.sourceTopOptionContracts || []
  };
}

function average(items) {
  return items.reduce((sum, item) => sum + item, 0) / Math.max(items.length, 1);
}

function median(items) {
  const mid = Math.floor(items.length / 2);
  return items.length % 2 ? items[mid] : (items[mid - 1] + items[mid]) / 2;
}

function startScheduler() {
  mkdirSync(path.join(root, "data"), { recursive: true });
  updateNextRun();
  persistJobState();
  refreshDeepSeekBalance().catch(() => {});
  setInterval(() => refreshDeepSeekBalance().catch(() => {}), deepSeekBalanceCacheMs);
  if (!autoScanEnabled && !autoPremarketEnabled && !autoHkScanEnabled) return;
  setTimeout(refreshOpenDStatus, 1000);
  setInterval(refreshOpenDStatus, 5 * 60_000);
  setTimeout(checkScheduler, 2500);
  setInterval(checkScheduler, 60_000);
}

async function refreshOpenDStatus() {
  if (jobState.running) return;
  try {
    const et = getEtParts();
    const health = await checkOpenDHealth("US", et.date);
    jobState.openD = health;
    jobState.healthCheckedAt = new Date().toISOString();
    if (jobState.lastStatus === "idle" || jobState.lastStatus === "error" || jobState.lastStatus === "disconnected") {
      jobState.lastStatus = health.connected ? "ready" : "disconnected";
      jobState.error = health.connected ? "" : health.error || "Futu OpenD disconnected";
    }
    persistJobState();
  } catch (error) {
    jobState.openD = { connected: false, isTradingDay: false, error: error.message };
    jobState.healthCheckedAt = new Date().toISOString();
    if (jobState.lastStatus === "idle" || jobState.lastStatus === "ready") {
      jobState.lastStatus = "disconnected";
      jobState.error = error.message;
    }
    persistJobState();
  }
}

async function checkScheduler() {
  if (jobState.running) return;
  if (jobState.lastStatus === "error" && isWithinRetryCooldown(jobState.lastAttemptAt)) return;
  const et = getEtParts();
  const nowMinutes = Number(et.hour) * 60 + Number(et.minute);
  const premarketMinutes = parseTimeToMinutes(autoPremarketTimeEt);
  const closeMinutes = parseTimeToMinutes(autoScanTimeEt);
  const hkt = getMarketParts("Asia/Hong_Kong");
  const hktMinutes = Number(hkt.hour) * 60 + Number(hkt.minute);
  const hkCloseMinutes = parseTimeToMinutes(autoHkScanTimeHkt);
  const premarketPending = autoPremarketEnabled && jobState.lastPremarketRunDateEt !== et.date;
  const premarketProtected = premarketPending && nowMinutes >= premarketMinutes - autoPremarketProtectMinutes;
  if (autoPremarketEnabled && nowMinutes >= premarketMinutes && jobState.lastPremarketRunDateEt !== et.date) {
    await runScheduledPipeline({
      dateEt: et.date,
      kind: "premarket",
      market: "US",
      script: ["node", ["scripts/premarket-futu-pipeline.mjs"]]
    });
    return;
  }
  if (!premarketProtected && autoHkScanEnabled && hktMinutes >= hkCloseMinutes && jobState.lastHkRunDateHkt !== hkt.date) {
    await runScheduledPipeline({
      dateEt: hkt.date,
      kind: "hk_after_close",
      market: "HK",
      script: ["node", ["scripts/daily-hk-futu-pipeline.mjs"]]
    });
    return;
  }
  if (!autoScanEnabled || nowMinutes < closeMinutes || jobState.lastRunDateEt === et.date) return;

  await runScheduledPipeline({
    dateEt: et.date,
    kind: "after_close",
    market: "US",
    script: ["node", ["scripts/daily-futu-pipeline.mjs"]]
  });
}

function isWithinRetryCooldown(timestamp) {
  const attemptedAt = Date.parse(timestamp || "");
  if (!Number.isFinite(attemptedAt)) return false;
  return Date.now() - attemptedAt < autoJobRetryMinutes * 60_000;
}

async function runScheduledPipeline({ dateEt, kind, market, script }) {
  jobState.running = true;
  jobState.runningKind = kind;
  jobState.lastAttemptAt = new Date().toISOString();
  jobState.lastAttemptDateEt = dateEt;
  jobState.lastStatus = "checking";
  jobState.error = "";
  persistJobState();

  try {
    const health = await checkOpenDHealth(market || "US", dateEt);
    jobState.openD = health;
    if (!health.connected) {
      jobState.lastStatus = "disconnected";
      jobState.error = health.error || "Futu OpenD disconnected";
      return;
    }
    if (!health.isTradingDay) {
      jobState.lastStatus = "skipped_non_trading_day";
      if (kind === "premarket") jobState.lastPremarketRunDateEt = dateEt;
      else if (kind === "hk_after_close") jobState.lastHkRunDateHkt = dateEt;
      else jobState.lastRunDateEt = dateEt;
      return;
    }
    jobState.lastStatus = "running";
    persistJobState();
    await runProcess(script[0], script[1]);
    jobState.lastStatus = "success";
    if (kind === "premarket") {
      jobState.lastPremarketRunAt = new Date().toISOString();
      jobState.lastPremarketRunDateEt = dateEt;
    } else if (kind === "hk_after_close") {
      jobState.lastHkRunAt = new Date().toISOString();
      jobState.lastHkRunDateHkt = dateEt;
    } else {
      jobState.lastRunAt = new Date().toISOString();
      jobState.lastRunDateEt = dateEt;
    }
  } catch (error) {
    jobState.lastStatus = "error";
    jobState.error = error.message;
  } finally {
    jobState.running = false;
    jobState.runningKind = "";
    updateNextRun();
    persistJobState();
  }
}

async function checkOpenDHealth(market, tradingDay) {
  while (openDHealthPromise) {
    await openDHealthPromise.catch(() => {});
  }
  openDHealthPromise = runJson("python", ["scripts/futu_healthcheck.py", "--market", market, "--trading-day", tradingDay]);
  try {
    return await openDHealthPromise;
  } finally {
    openDHealthPromise = null;
  }
}

function buildPublicJobState() {
  updateNextRun();
  return {
    enabled: autoScanEnabled,
    scheduleTimeEt: autoScanTimeEt,
    premarketEnabled: autoPremarketEnabled,
    premarketScheduleTimeEt: autoPremarketTimeEt,
    hkEnabled: autoHkScanEnabled,
    hkScheduleTimeHkt: autoHkScanTimeHkt,
    retryMinutes: autoJobRetryMinutes,
    premarketProtectMinutes: autoPremarketProtectMinutes,
    deepSeekBalance: publicDeepSeekBalanceState(),
    ...jobState
  };
}

async function refreshDeepSeekBalance({ force = false } = {}) {
  deepSeekBalanceState.enabled = deepSeekBalanceEnabled;
  deepSeekBalanceState.configured = isDeepSeekConfigured();
  if (!deepSeekBalanceEnabled) {
    deepSeekBalanceState = {
      ...deepSeekBalanceState,
      available: false,
      balanceInfos: [],
      error: "DeepSeek balance monitor is disabled."
    };
    return publicDeepSeekBalanceState();
  }
  if (!deepSeekBalanceState.configured) {
    deepSeekBalanceState = {
      ...deepSeekBalanceState,
      available: false,
      balanceInfos: [],
      error: "DeepSeek API key/base URL is not configured."
    };
    return publicDeepSeekBalanceState();
  }
  const checkedAt = Date.parse(deepSeekBalanceState.lastCheckedAt || "");
  if (!force && Number.isFinite(checkedAt) && Date.now() - checkedAt < deepSeekBalanceCacheMs) {
    return publicDeepSeekBalanceState();
  }
  if (deepSeekBalancePromise) return deepSeekBalancePromise;
  deepSeekBalancePromise = fetchDeepSeekBalance()
    .then((payload) => {
      deepSeekBalanceState = {
        enabled: deepSeekBalanceEnabled,
        provider: "deepseek",
        configured: true,
        lastCheckedAt: new Date().toISOString(),
        available: Boolean(payload.is_available),
        balanceInfos: normalizeDeepSeekBalanceInfos(payload.balance_infos),
        error: ""
      };
      return publicDeepSeekBalanceState();
    })
    .catch((error) => {
      deepSeekBalanceState = {
        ...deepSeekBalanceState,
        enabled: deepSeekBalanceEnabled,
        configured: true,
        lastCheckedAt: new Date().toISOString(),
        available: false,
        balanceInfos: [],
        error: error.message
      };
      return publicDeepSeekBalanceState();
    })
    .finally(() => {
      deepSeekBalancePromise = null;
    });
  return deepSeekBalancePromise;
}

async function fetchDeepSeekBalance() {
  const response = await fetch(`${deepSeekApiRoot()}/user/balance`, {
    headers: {
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      accept: "application/json"
    }
  });
  const text = await response.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!response.ok) {
    const message = payload.error?.message || payload.message || text || `DeepSeek balance API ${response.status}`;
    throw new Error(message);
  }
  return payload;
}

function normalizeDeepSeekBalanceInfos(rows) {
  return Array.isArray(rows)
    ? rows.map((row) => ({
        currency: String(row.currency || ""),
        totalBalance: String(row.total_balance ?? ""),
        grantedBalance: String(row.granted_balance ?? ""),
        toppedUpBalance: String(row.topped_up_balance ?? "")
      }))
    : [];
}

function publicDeepSeekBalanceState() {
  return {
    ...deepSeekBalanceState,
    balanceInfos: deepSeekBalanceState.balanceInfos.map((row) => ({ ...row }))
  };
}

function isDeepSeekConfigured() {
  return Boolean(process.env.OPENAI_API_KEY) && deepSeekApiRoot().includes("api.deepseek.com");
}

function deepSeekApiRoot() {
  const base = (process.env.DEEPSEEK_BASE_URL || process.env.OPENAI_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
  return base.replace(/\/v1$/, "");
}

function updateNextRun() {
  const et = getEtParts();
  const targetMinutes = parseTimeToMinutes(autoScanTimeEt);
  const premarketMinutes = parseTimeToMinutes(autoPremarketTimeEt);
  const nowMinutes = Number(et.hour) * 60 + Number(et.minute);
  let nextDate = et.date;
  if (nowMinutes >= targetMinutes || jobState.lastRunDateEt === et.date) {
    nextDate = addDaysIso(et.date, 1);
  }
  jobState.nextRunEt = `${nextDate} ${autoScanTimeEt}`;
  let nextPremarketDate = et.date;
  if (nowMinutes >= premarketMinutes || jobState.lastPremarketRunDateEt === et.date) {
    nextPremarketDate = addDaysIso(et.date, 1);
  }
  jobState.nextPremarketRunEt = `${nextPremarketDate} ${autoPremarketTimeEt}`;
  const hkt = getMarketParts("Asia/Hong_Kong");
  const hkTargetMinutes = parseTimeToMinutes(autoHkScanTimeHkt);
  const hktMinutes = Number(hkt.hour) * 60 + Number(hkt.minute);
  let nextHkDate = hkt.date;
  if (hktMinutes >= hkTargetMinutes || jobState.lastHkRunDateHkt === hkt.date) {
    nextHkDate = addDaysIso(hkt.date, 1);
  }
  jobState.nextHkRunHkt = `${nextHkDate} ${autoHkScanTimeHkt}`;
}

function runJson(command, args) {
  return runProcess(command, args).then((text) => {
    return JSON.parse(extractJsonLine(text));
  });
}

function extractJsonLine(text) {
  const lines = String(text || "").trim().split(/\r?\n/).reverse();
  const line = lines.find((item) => {
    const trimmed = item.trim();
    return trimmed.startsWith("{") && trimmed.endsWith("}");
  });
  if (!line) throw new Error(`No JSON object found in command output: ${String(text).slice(-500)}`);
  return line.trim();
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const env = { ...buildChildEnv(), ...(options.envOverrides || {}) };
    const child = spawn(command, args, { cwd: root, env, shell: process.platform === "win32" });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
      process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += chunk;
      process.stderr.write(chunk);
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve(output);
      else reject(new Error(`${command} ${args.join(" ")} exited with ${code}: ${output.slice(-1000)}`));
    });
  });
}

function normalizeCnReviewDate(value) {
  const text = String(value || "").trim();
  if (/^\d{8}$/.test(text)) return text;
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  return `${match[1]}${match[2]}${match[3]}`;
}

function buildChildEnv() {
  const userPath = process.env.Path || process.env.PATH || "";
  const dotEnv = readDotenv(path.join(root, ".env"));
  const env = {
    ...process.env,
    ...dotEnv,
    AUTO_SCAN_ENABLED: process.env.AUTO_SCAN_ENABLED || "1",
    FUTU_USE_OPTION_VOLUME_UNIVERSE: process.env.FUTU_USE_OPTION_VOLUME_UNIVERSE || "1",
    FUTU_OPTION_SCREEN_CONTRACTS: process.env.FUTU_OPTION_SCREEN_CONTRACTS || "500",
    FUTU_MAX_SYMBOLS: process.env.FUTU_MAX_SYMBOLS || "5",
    APPDATA: process.env.APPDATA || path.join(root, ".futu-appdata"),
    Path: userPath
  };
  if (env.PATH && env.Path) delete env.PATH;
  return env;
}

function loadJobState() {
  try {
    if (existsSync(jobStatusPath)) return JSON.parse(readFileSync(jobStatusPath, "utf8"));
  } catch {
    // Ignore corrupt status; it will be rewritten on next scheduler tick.
  }
  return {
    running: false,
    lastStatus: "idle",
    lastRunAt: "",
    lastRunDateEt: "",
    lastPremarketRunAt: "",
    lastPremarketRunDateEt: "",
    lastHkRunAt: "",
    lastHkRunDateHkt: "",
    lastAttemptAt: "",
    lastAttemptDateEt: "",
    nextRunEt: "",
    nextPremarketRunEt: "",
    nextHkRunHkt: "",
    error: "",
    runningKind: "",
    openD: { connected: false, isTradingDay: false }
  };
}

function persistJobState() {
  mkdirSync(path.dirname(jobStatusPath), { recursive: true });
  writeFileSync(jobStatusPath, JSON.stringify(jobState, null, 2), "utf8");
}

function getEtParts() {
  return getMarketParts("America/New_York");
}

function getMarketParts(timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    hour: values.hour,
    minute: values.minute
  };
}

function parseTimeToMinutes(value) {
  const [hour, minute] = String(value).split(":").map((item) => Number(item));
  return hour * 60 + minute;
}

function addDaysIso(isoDate, days) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function loadDotenv(filePath) {
  Object.assign(process.env, readDotenv(filePath));
}

function readDotenv(filePath) {
  if (!existsSync(filePath)) return {};
  const env = {};
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...rest] = trimmed.split("=");
    env[key.trim()] = rest.join("=").trim().replace(/^['"]|['"]$/g, "");
  }
  return env;
}

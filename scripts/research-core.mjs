import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import iconv from "iconv-lite";
import mysql from "mysql2/promise";
import { PDFParse } from "pdf-parse";
import { getSerenityBottleneckPrompt } from "./serenity-skill.mjs";

const root = fileURLToPath(new URL("../", import.meta.url)).replace(/[\\/]$/, "");
const DATA_DIR = path.join(root, "data");
const DEFAULT_IMPORT_DIR = path.join(DATA_DIR, "research-inbox");
const DEFAULT_STORAGE_DIR = path.join(DATA_DIR, "research-files");
const DEFAULT_TEXT_DIR = path.join(DATA_DIR, "research-text");

const PRICE_KEYWORDS = ["涨价", "提价", "价格上涨", "价格上行", "报价上调", "供需缺口", "库存低位", "补库", "景气上行", "订单增长", "资本开支", "政策支持"];
const BARRIER_KEYWORDS = ["壁垒", "龙头", "稀缺", "认证", "份额", "专利", "产能", "成本优势", "客户粘性", "技术领先", "高端", "国产替代"];
const SUPPLY_KEYWORDS = ["供给", "需求", "库存", "产能", "开工率", "订单", "交付", "扩产", "紧缺", "缺口"];
const THEME_KEYWORDS = {
  "AI/算力": ["AI", "算力", "光模块", "服务器", "数据中心", "GPU", "HBM", "液冷", "CPO"],
  "半导体": ["半导体", "晶圆", "芯片", "封测", "设备", "材料", "EDA", "先进封装"],
  "新能源": ["锂", "电池", "储能", "光伏", "风电", "逆变器", "充电桩", "固态电池"],
  "机器人/高端制造": ["机器人", "人形机器人", "减速器", "丝杠", "伺服", "机床", "自动化", "工业母机"],
  "资源周期": ["铜", "铝", "煤炭", "钢铁", "黄金", "稀土", "化工", "涨价", "资源"],
  "医药": ["创新药", "医药", "器械", "CXO", "医疗", "生物", "药品"],
  "消费": ["消费", "食品", "饮料", "白酒", "旅游", "零售", "家电"],
  "军工": ["军工", "航空", "航天", "卫星", "船舶", "低空"]
};

const ACTIVE_PRICE_KEYWORDS = ["涨价", "提价", "价格上涨", "价格上行", "报价上调", "供需缺口", "库存低位", "补库", "景气上行", "订单增长", "资本开支", "政策支持", "反弹", "止跌", "回暖", "上行", "紧缺"];
const ACTIVE_BARRIER_KEYWORDS = ["壁垒", "龙头", "稀缺", "认证", "份额", "专利", "产能", "成本优势", "客户粘性", "技术领先", "高端", "国产替代", "核心", "寡头", "良率"];
const ACTIVE_SUPPLY_KEYWORDS = ["供给", "需求", "库存", "产能", "开工率", "订单", "交付", "扩产", "紧缺", "缺口", "供需", "进口", "出口"];
const ACTIVE_THEME_KEYWORDS = {
  "AI/算力": ["AI", "算力", "光模块", "服务器", "数据中心", "GPU", "HBM", "液冷", "CPO"],
  "半导体": ["半导体", "晶圆", "芯片", "封测", "设备", "材料", "EDA", "先进封装", "SiC", "碳化硅", "衬底", "功率器件"],
  "新能源": ["锂", "电池", "储能", "光伏", "风电", "逆变器", "充电桩", "固态电池", "新能源车"],
  "电网设备": ["电网", "特高压", "变压器", "组合电器", "换流阀", "国网", "输电", "配电"],
  "机器人/高端制造": ["机器人", "人形机器人", "减速器", "丝杠", "伺服", "机床", "自动化", "工业母机"],
  "资源周期": ["铜", "铝", "煤炭", "钢铁", "黄金", "稀土", "化工", "涨价", "资源"],
  "医药": ["创新药", "医药", "器械", "CXO", "医疗", "生物", "药品"],
  "消费": ["消费", "食品", "饮料", "白酒", "旅游", "零售", "家电"],
  "军工": ["军工", "航空", "航天", "卫星", "船舶", "低空"]
};

export function loadDotenv(filePath = path.join(root, ".env")) {
  if (!existsSync(filePath)) return;
  const content = String(awaitSafeRead(filePath) || "");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index <= 0) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

function awaitSafeRead(filePath) {
  try {
    return readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
}

export async function getResearchPool() {
  loadDotenv();
  if (!process.env.MYSQL_URL) {
    throw new Error("MYSQL_URL is not configured. Add it to .env before using the research report database.");
  }
  return mysql.createPool(process.env.MYSQL_URL);
}

export async function ensureResearchSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS research_reports (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      file_hash CHAR(64) NOT NULL UNIQUE,
      file_name VARCHAR(255) NOT NULL,
      title VARCHAR(512) DEFAULT '',
      broker VARCHAR(255) DEFAULT '',
      author VARCHAR(255) DEFAULT '',
      report_date DATE NULL,
      uploaded_at DATETIME NOT NULL,
      status VARCHAR(48) NOT NULL,
      error_message TEXT NULL,
      file_path TEXT NOT NULL,
      text_path TEXT NULL,
      text_chars INT NOT NULL DEFAULT 0,
      metadata_json LONGTEXT NULL
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS research_report_mentions (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      report_id BIGINT NOT NULL,
      entity_name VARCHAR(255) NOT NULL,
      ts_code VARCHAR(32) DEFAULT '',
      industry VARCHAR(255) DEFAULT '',
      product VARCHAR(255) DEFAULT '',
      chain_segment VARCHAR(255) DEFAULT '',
      mention_count INT NOT NULL DEFAULT 0,
      evidence_excerpt TEXT NULL,
      INDEX idx_report_mentions_report (report_id),
      INDEX idx_report_mentions_code (ts_code),
      CONSTRAINT fk_mentions_report FOREIGN KEY (report_id) REFERENCES research_reports(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS research_logic_items (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      report_id BIGINT NOT NULL,
      theme VARCHAR(255) NOT NULL,
      industry VARCHAR(255) DEFAULT '',
      price_logic TEXT NULL,
      supply_demand TEXT NULL,
      barrier_reason TEXT NULL,
      evidence_excerpt TEXT NULL,
      confidence DECIMAL(5,2) NOT NULL DEFAULT 0,
      INDEX idx_logic_theme (theme),
      CONSTRAINT fk_logic_report FOREIGN KEY (report_id) REFERENCES research_reports(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS research_daily_runs (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      run_date DATE NOT NULL,
      generated_at DATETIME NOT NULL,
      status VARCHAR(48) NOT NULL,
      model VARCHAR(128) DEFAULT '',
      report_count INT NOT NULL DEFAULT 0,
      candidate_count INT NOT NULL DEFAULT 0,
      error_message TEXT NULL,
      output_json LONGTEXT NULL,
      INDEX idx_runs_date (run_date, generated_at)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS research_candidates (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      run_id BIGINT NOT NULL,
      entity_name VARCHAR(255) NOT NULL,
      ts_code VARCHAR(32) DEFAULT '',
      tradable TINYINT NOT NULL DEFAULT 0,
      theme VARCHAR(255) NOT NULL,
      industry VARCHAR(255) DEFAULT '',
      chain_segment VARCHAR(255) DEFAULT '',
      price_logic TEXT NULL,
      barrier_reason TEXT NULL,
      evidence_count INT NOT NULL DEFAULT 0,
      source_report_ids TEXT NULL,
      mainline_score DECIMAL(6,2) NOT NULL DEFAULT 0,
      price_logic_score DECIMAL(6,2) NOT NULL DEFAULT 0,
      barrier_score DECIMAL(6,2) NOT NULL DEFAULT 0,
      company_evidence_score DECIMAL(6,2) NOT NULL DEFAULT 0,
      technical_score DECIMAL(6,2) NOT NULL DEFAULT 0,
      total_score DECIMAL(6,2) NOT NULL DEFAULT 0,
      explanation LONGTEXT NULL,
      evidence_json LONGTEXT NULL,
      INDEX idx_candidates_run_score (run_id, total_score),
      INDEX idx_candidates_code (ts_code),
      CONSTRAINT fk_candidates_run FOREIGN KEY (run_id) REFERENCES research_daily_runs(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS research_candidate_technicals (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      candidate_id BIGINT NOT NULL,
      ts_code VARCHAR(32) NOT NULL,
      technical_json LONGTEXT NULL,
      trend_state VARCHAR(128) DEFAULT '',
      risk_state VARCHAR(128) DEFAULT '',
      CONSTRAINT fk_technicals_candidate FOREIGN KEY (candidate_id) REFERENCES research_candidates(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS research_briefs (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      brief_date DATE NOT NULL,
      generated_at DATETIME NOT NULL,
      trigger_type VARCHAR(64) DEFAULT '',
      model VARCHAR(128) DEFAULT '',
      status VARCHAR(48) NOT NULL,
      title VARCHAR(512) DEFAULT '',
      core_summary TEXT NULL,
      report_count INT NOT NULL DEFAULT 0,
      theme_count INT NOT NULL DEFAULT 0,
      stock_count INT NOT NULL DEFAULT 0,
      time_window VARCHAR(128) DEFAULT '',
      brief_json LONGTEXT NULL,
      source_report_ids LONGTEXT NULL,
      error_message TEXT NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      INDEX idx_research_briefs_date (brief_date),
      INDEX idx_research_briefs_generated (generated_at),
      INDEX idx_research_briefs_status (status),
      INDEX idx_research_briefs_trigger (trigger_type)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
}

export async function importResearchReportsFromDirectory({ directory = process.env.RESEARCH_REPORT_IMPORT_DIR || DEFAULT_IMPORT_DIR } = {}) {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    await mkdir(directory, { recursive: true });
    const names = await readdir(directory);
    const files = names.filter((name) => name.toLowerCase().endsWith(".pdf")).map((name) => path.join(directory, name));
    return await importResearchReportFiles(files, { pool });
  } finally {
    await pool.end();
  }
}

export async function importResearchReportFiles(files, { pool = null } = {}) {
  const ownPool = !pool;
  const activePool = pool || await getResearchPool();
  try {
    await ensureResearchSchema(activePool);
    await mkdir(storageDir(), { recursive: true });
    await mkdir(textDir(), { recursive: true });
    const results = [];
    for (const file of files) {
      results.push(await importOnePdf(activePool, file));
    }
    return { imported: results.length, reports: results };
  } finally {
    if (ownPool) await activePool.end();
  }
}

export async function importResearchReportBuffers(files) {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    await mkdir(storageDir(), { recursive: true });
    await mkdir(textDir(), { recursive: true });
    const tempFiles = [];
    for (const file of files) {
      const hash = sha256(file.buffer);
      const safeName = sanitizeFileName(file.fileName || `${hash}.pdf`);
      const tempPath = path.join(storageDir(), `${hash}-${safeName}`);
      await writeFile(tempPath, file.buffer);
      tempFiles.push(tempPath);
    }
    return await importResearchReportFiles(tempFiles, { pool });
  } finally {
    await pool.end();
  }
}

async function importOnePdf(pool, sourcePath) {
  const buffer = await readFile(sourcePath);
  const hash = sha256(buffer);
  const safeName = sanitizeFileName(path.basename(sourcePath));
  const storedPath = path.join(storageDir(), `${hash}-${safeName}`);
  const textPath = path.join(textDir(), `${hash}.txt`);
  const [existing] = await pool.query("SELECT id, status, file_name FROM research_reports WHERE file_hash = ?", [hash]);
  if (existing.length) {
    return { id: existing[0].id, fileName: existing[0].file_name, status: existing[0].status, duplicate: true };
  }

  await copyFile(sourcePath, storedPath).catch(async () => {
    if (sourcePath !== storedPath) await writeFile(storedPath, buffer);
  });

  let status = "parsed";
  let errorMessage = "";
  let text = "";
  let metadata = {};
  try {
    const parsed = await extractPdfText(buffer);
    text = normalizeExtractedText(parsed.text).trim();
    metadata = parsed.metadata;
    if (text.length < 200) {
      status = "text_extract_failed";
      errorMessage = "PDF text extraction returned too little text. Scanned PDFs are not supported in v1.";
    } else {
      await writeFile(textPath, text, "utf8");
    }
  } catch (error) {
    status = "text_extract_failed";
    errorMessage = error.message;
  }

  const reportMeta = inferReportMeta(safeName, text, metadata);
  const [result] = await pool.query(
    `INSERT INTO research_reports
      (file_hash, file_name, title, broker, author, report_date, uploaded_at, status, error_message, file_path, text_path, text_chars, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?, ?)`,
    [
      hash,
      safeName,
      reportMeta.title,
      reportMeta.broker,
      reportMeta.author,
      reportMeta.reportDate,
      status,
      errorMessage,
      storedPath,
      status === "parsed" ? textPath : "",
      text.length,
      JSON.stringify(metadata)
    ]
  );
  const reportId = result.insertId;
  if (status === "parsed") {
    await persistReportSignals(pool, reportId, text);
  }
  return { id: reportId, fileName: safeName, status, textChars: text.length, errorMessage };
}

async function extractPdfText(buffer) {
  const parser = new PDFParse({ data: buffer });
  try {
    const textResult = await parser.getText();
    const infoResult = await parser.getInfo().catch(() => ({}));
    return {
      text: textResult.text || "",
      metadata: {
        totalPages: textResult.total || infoResult.total || 0,
        info: infoResult.info || {}
      }
    };
  } finally {
    await parser.destroy();
  }
}

function normalizeExtractedText(text) {
  const raw = String(text || "");
  const repaired = repairGbkMojibake(raw);
  return textQualityScore(repaired) > textQualityScore(raw) ? repaired : raw;
}

function repairGbkMojibake(text) {
  try {
    return iconv.encode(String(text || ""), "gb18030").toString("utf8");
  } catch {
    return String(text || "");
  }
}

function textQualityScore(text) {
  const value = String(text || "");
  const keywordHits = countAny(value, [...ACTIVE_PRICE_KEYWORDS, ...ACTIVE_BARRIER_KEYWORDS, ...ACTIVE_SUPPLY_KEYWORDS, ...Object.values(ACTIVE_THEME_KEYWORDS).flat()]);
  const usefulChineseHits = countAny(value, ["公司", "行业", "证券", "研究", "价格", "需求", "供给", "产能", "建议关注", "投资"]);
  const badChars = (value.match(/[�锛绌炲寲]/g) || []).length;
  return keywordHits * 8 + usefulChineseHits * 4 - badChars * 0.2;
}

async function persistReportSignals(pool, reportId, text) {
  const stockMap = loadStockMap();
  const mentions = extractMentions(text, stockMap);
  const logicItems = extractLogicItems(text);
  for (const mention of mentions) {
    await pool.query(
      `INSERT INTO research_report_mentions
        (report_id, entity_name, ts_code, industry, product, chain_segment, mention_count, evidence_excerpt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [reportId, mention.name, mention.tsCode, mention.industry, mention.product, mention.chainSegment, mention.count, mention.evidence]
    );
  }
  for (const item of logicItems) {
    await pool.query(
      `INSERT INTO research_logic_items
        (report_id, theme, industry, price_logic, supply_demand, barrier_reason, evidence_excerpt, confidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [reportId, item.theme, item.industry, item.priceLogic, item.supplyDemand, item.barrierReason, item.evidence, item.confidence]
    );
  }
}

export async function runResearchSelection({ runDate = todayIso(), requireAi = false } = {}) {
  const started = Date.now();
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    const [reports] = await pool.query(
      `SELECT id, file_name, title, broker, report_date AS reportDate, uploaded_at AS uploadedAt, text_path, text_chars
       FROM research_reports
       WHERE status = 'parsed'
       ORDER BY uploaded_at DESC
       LIMIT 200`
    );
    const contexts = [];
    for (const report of reports) {
      const rawText = report.text_path ? await readFile(report.text_path, "utf8").catch(() => "") : "";
      const text = normalizeExtractedText(rawText);
      contexts.push({ ...report, text, snippets: buildEvidenceSnippets(text) });
    }
    const stockMap = loadStockMap();
    const local = buildLocalSelection(contexts, { stockMap });
    const ai = await discoverCandidatesWithAi(local, contexts, stockMap).catch((error) => {
      if (requireAi) throw error;
      return {
        aiStatus: { status: "failed", error: error.message },
        candidates: local.candidates
      };
    });
    const candidates = mergeAiCandidates(local.candidates, ai.candidates || []);
    const technicalMap = loadLatestCnTechnicals();
    const finalCandidates = candidates.map((candidate) => scoreCandidate(candidate, local, technicalMap));
    finalCandidates.sort((a, b) => b.totalScore - a.totalScore);

    const output = {
      generatedAt: new Date().toISOString(),
      runDate,
      status: "success",
      model: process.env.RESEARCH_ANALYSIS_MODEL || process.env.OPENAI_MODEL || "local",
      aiStatus: ai.aiStatus || { status: process.env.OPENAI_API_KEY ? "completed" : "skipped", reason: "OPENAI_API_KEY is not configured." },
      summary: {
        reportCount: reports.length,
        candidateCount: finalCandidates.length,
        elapsedMs: Date.now() - started,
        topThemes: local.themes.slice(0, 8)
      },
      candidates: finalCandidates.slice(0, 50)
    };

    const [runResult] = await pool.query(
      `INSERT INTO research_daily_runs
        (run_date, generated_at, status, model, report_count, candidate_count, error_message, output_json)
       VALUES (?, NOW(), 'success', ?, ?, ?, '', ?)`,
      [runDate, output.model, reports.length, output.candidates.length, JSON.stringify(output)]
    );
    await persistCandidates(pool, runResult.insertId, output.candidates);
    return output;
  } catch (error) {
    await pool.query(
      `INSERT INTO research_daily_runs
        (run_date, generated_at, status, model, report_count, candidate_count, error_message, output_json)
       VALUES (?, NOW(), 'failed', ?, 0, 0, ?, NULL)`,
      [runDate, process.env.RESEARCH_ANALYSIS_MODEL || process.env.OPENAI_MODEL || "local", error.message]
    ).catch(() => {});
    throw error;
  } finally {
    await pool.end();
  }
}

async function persistCandidates(pool, runId, candidates) {
  for (const candidate of candidates) {
    const [result] = await pool.query(
      `INSERT INTO research_candidates
        (run_id, entity_name, ts_code, tradable, theme, industry, chain_segment, price_logic, barrier_reason,
         evidence_count, source_report_ids, mainline_score, price_logic_score, barrier_score, company_evidence_score,
         technical_score, total_score, explanation, evidence_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        runId,
        candidate.name,
        candidate.tsCode || "",
        candidate.tradable ? 1 : 0,
        candidate.theme,
        candidate.industry,
        candidate.chainSegment,
        candidate.priceLogic,
        candidate.barrierReason,
        candidate.evidenceCount,
        JSON.stringify(candidate.sourceReportIds || []),
        candidate.scores.mainline,
        candidate.scores.priceLogic,
        candidate.scores.barrier,
        candidate.scores.companyEvidence,
        candidate.scores.technical,
        candidate.totalScore,
        candidate.explanation,
        JSON.stringify(candidate.evidence || [])
      ]
    );
    if (candidate.technical) {
      await pool.query(
        `INSERT INTO research_candidate_technicals (candidate_id, ts_code, technical_json, trend_state, risk_state)
         VALUES (?, ?, ?, ?, ?)`,
        [result.insertId, candidate.tsCode || "", JSON.stringify(candidate.technical), candidate.technical.trendState || "", candidate.technical.riskState || ""]
      );
    }
  }
}

export async function getLatestResearchSelection() {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    const [rows] = await pool.query("SELECT output_json FROM research_daily_runs WHERE status = 'success' ORDER BY generated_at DESC LIMIT 1");
    if (!rows.length) return null;
    return JSON.parse(rows[0].output_json);
  } finally {
    await pool.end();
  }
}

export async function listResearchReports({ limit = 100 } = {}) {
  const pool = await getResearchPool();
  try {
    await ensureResearchSchema(pool);
    const [rows] = await pool.query(
      `SELECT id, file_name AS fileName, title, broker, author, report_date AS reportDate,
              uploaded_at AS uploadedAt, status, error_message AS errorMessage, text_chars AS textChars
       FROM research_reports
       ORDER BY uploaded_at DESC
       LIMIT ?`,
      [limit]
    );
    return { reports: rows };
  } finally {
    await pool.end();
  }
}

function buildLocalSelection(contexts, { stockMap = loadStockMap() } = {}) {
  const byName = new Map();
  const themeCounts = new Map();
  for (const context of contexts) {
    const mentions = extractMentions(context.text, stockMap);
    const logicItems = extractLogicItems(context.text);
    for (const logic of logicItems) {
      themeCounts.set(logic.theme, (themeCounts.get(logic.theme) || 0) + 1);
    }
    for (const mention of mentions) {
      const key = mention.tsCode || mention.name;
      const current = byName.get(key) || {
        name: mention.name,
        tsCode: mention.tsCode,
        tradable: Boolean(mention.tsCode),
        industry: mention.industry,
        chainSegment: mention.chainSegment,
        theme: inferTheme(`${mention.industry} ${mention.evidence} ${context.text.slice(0, 2000)}`),
        evidence: [],
        sourceReportIds: new Set(),
        priceHits: 0,
        barrierHits: 0,
        supplyHits: 0
      };
      const reportText = context.text;
      current.sourceReportIds.add(context.id);
      current.priceHits += countAny(reportText, ACTIVE_PRICE_KEYWORDS);
      current.barrierHits += countAny(reportText, ACTIVE_BARRIER_KEYWORDS);
      current.supplyHits += countAny(reportText, ACTIVE_SUPPLY_KEYWORDS);
      current.evidence.push({
        reportId: context.id,
        reportTitle: context.title || context.file_name,
        reportDate: formatResearchReportDate(context.reportDate || context.uploadedAt),
        broker: context.broker || "",
        fileName: context.file_name || "",
        excerpt: mention.evidence
      });
      byName.set(key, current);
    }
  }
  const themes = Array.from(themeCounts.entries()).map(([theme, count]) => ({ theme, count })).sort((a, b) => b.count - a.count);
  const candidates = Array.from(byName.values()).map((item) => ({
    ...item,
    sourceReportIds: Array.from(item.sourceReportIds),
    evidenceCount: item.evidence.length,
    priceLogic: summarizeLogic(item, "price"),
    barrierReason: summarizeLogic(item, "barrier")
  }));
  return { themes, candidates };
}

async function discoverCandidatesWithAi(local, contexts, stockMap) {
  loadDotenv();
  if (!process.env.OPENAI_API_KEY) {
    return { aiStatus: { status: "skipped", reason: "OPENAI_API_KEY is not configured." }, candidates: local.candidates };
  }
  const baseUrl = (process.env.OPENAI_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
  const model = process.env.RESEARCH_ANALYSIS_MODEL || process.env.OPENAI_MODEL || "deepseek-chat";
  const snippets = buildAiReportSnippets(contexts);
  const payload = {
    themes: local.themes.slice(0, 12),
    knownCandidates: local.candidates.slice(0, 50).map((item) => ({
      name: item.name,
      tsCode: item.tsCode,
      industry: item.industry,
      theme: item.theme,
      evidence: item.evidence.slice(0, 3)
    })),
    snippets
  };
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You extract A-share stock candidates from Chinese sell-side research report snippets. Return strict JSON only. Do not treat brokers, research institutes, analysts, source citations, disclaimers, rating explanations, or generic nouns as candidates. Each candidate must be grounded in evidence and include name, optional tsCode, theme, industry, chainSegment, priceLogic, barrierReason, evidence[{reportId, excerpt}], and confidence." },
        { role: "system", content: `你是A股产业链投研助手。只基于输入研报片段，提炼涨价逻辑、主线叠加、高壁垒环节和公司候选，返回JSON。\n${getSerenityBottleneckPrompt()}` },
        { role: "user", content: JSON.stringify(payload).slice(0, 80000) }
      ]
    })
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`AI API ${response.status}: ${text.slice(0, 300)}`);
  const json = JSON.parse(text);
  const content = json.choices?.[0]?.message?.content || "{}";
  const parsed = parseAiJson(content);
  const aiCandidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
  const normalizedAiCandidates = aiCandidates
    .map((candidate) => normalizeAiCandidate(candidate, stockMap, contexts))
    .filter(Boolean);
  return {
    aiStatus: { status: "completed", model },
    candidates: mergeDiscoveredCandidates(local.candidates, normalizedAiCandidates)
  };
}

function buildAiReportSnippets(contexts) {
  const trigger = /投资建议|建议关注|相关标的|相关公司|重点标的|产业链|价格|涨价|反弹|止跌|回暖|供需|订单|产能|客户|认证|壁垒|龙头|份额|AI|SiC|碳化硅|特高压|煤炭/;
  const bad = /免责声明|评级说明|分析师声明|资料来源|证券研究所|请务必|邮箱|电话|地址|SAC/;
  const rows = [];
  for (const context of contexts) {
    const sentences = String(context.text || "").replace(/\s+/g, " ").split(/[。！？；\n]/).map((item) => item.trim()).filter(Boolean);
    for (const sentence of sentences) {
      if (sentence.length < 20 || sentence.length > 520) continue;
      if (bad.test(sentence)) continue;
      if (!trigger.test(sentence)) continue;
      rows.push({
        reportId: context.id,
        title: context.title || context.file_name,
        reportDate: formatResearchReportDate(context.reportDate || context.uploadedAt),
        broker: context.broker || "",
        snippet: sentence
      });
      if (rows.length >= 120) return rows;
    }
  }
  return rows;
}

function parseAiJson(content) {
  try {
    return JSON.parse(content);
  } catch {
    const match = String(content || "").match(/\{[\s\S]*\}/);
    return match ? JSON.parse(match[0]) : {};
  }
}

function normalizeAiCandidate(candidate, stockMap, contexts) {
  const name = String(candidate.name || candidate.entityName || candidate.company || "").trim();
  const tsCode = String(candidate.tsCode || candidate.code || "").trim().toUpperCase();
  const mapped = tsCode ? stockMap.byCode.get(tsCode) : findStockByEntityName(name, stockMap);
  if (!mapped?.ts_code) return null;
  const evidence = normalizeAiEvidence(candidate.evidence, contexts);
  if (!evidence.length) return null;
  if (evidence.every((item) => isBadIssuerContext(item.excerpt, mapped.name))) return null;
  return {
    name: mapped.name || name,
    tsCode: mapped.ts_code,
    tradable: true,
    industry: mapped.industry || candidate.industry || "",
    chainSegment: candidate.chainSegment || candidate.segment || "",
    theme: candidate.theme || inferTheme(evidence.map((item) => item.excerpt).join(" ")),
    evidence,
    sourceReportIds: Array.from(new Set(evidence.map((item) => item.reportId).filter(Boolean))),
    evidenceCount: evidence.length,
    priceHits: countAny(`${candidate.priceLogic || ""} ${evidence.map((item) => item.excerpt).join(" ")}`, ACTIVE_PRICE_KEYWORDS),
    barrierHits: countAny(`${candidate.barrierReason || ""} ${evidence.map((item) => item.excerpt).join(" ")}`, ACTIVE_BARRIER_KEYWORDS),
    supplyHits: countAny(`${candidate.supplyDemand || ""} ${evidence.map((item) => item.excerpt).join(" ")}`, ACTIVE_SUPPLY_KEYWORDS),
    priceLogic: candidate.priceLogic || "",
    barrierReason: candidate.barrierReason || candidate.barrier || "",
    aiExplanation: candidate.explanation || candidate.reason || ""
  };
}

function normalizeAiEvidence(evidence, contexts) {
  const rows = Array.isArray(evidence) ? evidence : [];
  return rows.map((item) => {
    if (typeof item === "string") return { reportId: 0, reportTitle: "", reportDate: "", broker: "", fileName: "", excerpt: item.slice(0, 360) };
    const reportId = Number(item.reportId || item.report_id || 0);
    const context = contexts.find((row) => Number(row.id) === reportId);
    return {
      reportId,
      reportTitle: item.reportTitle || context?.title || context?.file_name || "",
      reportDate: formatResearchReportDate(item.reportDate || context?.reportDate || context?.uploadedAt),
      broker: item.broker || context?.broker || "",
      fileName: context?.file_name || "",
      excerpt: String(item.excerpt || item.text || "").slice(0, 420)
    };
  }).filter((item) => item.excerpt.length >= 12);
}

function formatResearchReportDate(value) {
  if (!value) return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = String(value).trim();
  if (/^\d{8}$/.test(text)) return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? text.slice(0, 20) : parsed.toISOString().slice(0, 10);
}

function mergeDiscoveredCandidates(localCandidates, aiCandidates) {
  const byKey = new Map(localCandidates.map((item) => [item.tsCode || item.name, item]));
  for (const candidate of aiCandidates) {
    const key = candidate.tsCode || candidate.name;
    const current = byKey.get(key);
    if (!current) {
      byKey.set(key, candidate);
      continue;
    }
    current.theme = candidate.theme || current.theme;
    current.industry = candidate.industry || current.industry;
    current.chainSegment = candidate.chainSegment || current.chainSegment;
    current.priceLogic = candidate.priceLogic || current.priceLogic;
    current.barrierReason = candidate.barrierReason || current.barrierReason;
    current.aiExplanation = candidate.aiExplanation || current.aiExplanation;
    current.evidence.push(...candidate.evidence);
    current.evidence = dedupeEvidence(current.evidence).slice(0, 8);
    current.sourceReportIds = Array.from(new Set([...(current.sourceReportIds || []), ...(candidate.sourceReportIds || [])]));
    current.evidenceCount = current.evidence.length;
    current.priceHits += candidate.priceHits || 0;
    current.barrierHits += candidate.barrierHits || 0;
    current.supplyHits += candidate.supplyHits || 0;
  }
  return Array.from(byKey.values());
}

function dedupeEvidence(evidence) {
  const seen = new Set();
  return evidence.filter((item) => {
    const key = `${item.reportId}:${item.excerpt}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function mergeAiCandidates(localCandidates, aiCandidates) {
  const byKey = new Map(localCandidates.map((item) => [item.tsCode || item.name, item]));
  for (const ai of aiCandidates) {
    const key = ai.tsCode || ai.name || ai.entityName;
    if (!key) continue;
    const current = byKey.get(key);
    if (!current) {
      byKey.set(key, ai);
      continue;
    }
    current.theme = ai.theme || current.theme;
    current.chainSegment = ai.chainSegment || ai.segment || current.chainSegment;
    current.priceLogic = ai.priceLogic || current.priceLogic;
    current.barrierReason = ai.barrierReason || ai.barrier || current.barrierReason;
    current.aiExplanation = ai.explanation || ai.reason || "";
  }
  return Array.from(byKey.values());
}

function scoreCandidate(candidate, local, technicalMap) {
  const tech = candidate.tsCode ? technicalMap.get(candidate.tsCode) : null;
  const topThemeCount = Math.max(...local.themes.map((item) => item.count), 1);
  const themeCount = local.themes.find((item) => item.theme === candidate.theme)?.count || 1;
  const mainlineResult = scoreMainlineEvidence(candidate, themeCount, topThemeCount);
  const priceResult = scorePriceEvidence(candidate);
  const barrierResult = scoreBarrierEvidence(candidate);
  const companyEvidenceResult = scoreCompanyEvidence(candidate);
  const technical = tech ? technicalScore(tech) : 0;
  const total = clamp(mainlineResult.score * 0.2 + priceResult.score * 0.25 + barrierResult.score * 0.25 + companyEvidenceResult.score * 0.15 + technical * 0.15, 0, 100);
  return {
    name: candidate.name,
    tsCode: candidate.tsCode || "",
    tradable: Boolean(candidate.tsCode),
    theme: candidate.theme,
    industry: candidate.industry || "",
    chainSegment: candidate.chainSegment || "",
    priceLogic: candidate.priceLogic || "研报中出现涨价、供需或景气相关描述，需人工复核具体触发因素。",
    barrierReason: candidate.barrierReason || "研报中出现壁垒、份额、认证、产能或技术领先相关描述，需人工复核。",
    evidenceCount: candidate.evidenceCount,
    sourceReportIds: candidate.sourceReportIds,
    evidence: candidate.evidence.slice(0, 6),
    scores: {
      mainline: round(mainlineResult.score),
      priceLogic: round(priceResult.score),
      barrier: round(barrierResult.score),
      companyEvidence: round(companyEvidenceResult.score),
      technical: round(technical)
    },
    scoreDetails: {
      version: "evidence-gated-v2",
      mainline: mainlineResult.signals,
      priceLogic: priceResult.signals,
      barrier: barrierResult.signals,
      companyEvidence: companyEvidenceResult.signals,
      note: "若缺少量化价格/供需证据，或壁垒维度不足，相关分数会被封顶。"
    },
    totalScore: round(total),
    technical: tech,
    explanation: candidate.aiExplanation || `${candidate.theme} 主线下，${candidate.name} 被研报提及 ${candidate.evidenceCount} 次；涨价逻辑和壁垒评分来自关键词与证据密度，技术面来自最新A股复盘数据。`
  };
}

function technicalScore(tech) {
  const factors = tech.factorScores || {};
  if (typeof factors.technical === "number") return factors.technical;
  const technical = tech.technical || {};
  const trend = tech.stockState?.includes("多头") ? 80 : tech.stockState?.includes("MA20") ? 65 : 45;
  const pivot = typeof tech.distanceToPivotPct === "number" ? clamp(100 - Math.abs(tech.distanceToPivotPct) * 4, 0, 100) : 50;
  const rsi = technical.rsi14 || 50;
  const rsiScore = clamp(100 - Math.abs(rsi - 55) * 2, 0, 100);
  return trend * 0.45 + pivot * 0.35 + rsiScore * 0.2;
}

function scoreMainlineEvidence(candidate, themeCount, topThemeCount) {
  const reportCount = new Set(candidate.sourceReportIds || []).size;
  const themeDensity = clamp((themeCount / Math.max(topThemeCount, 1)) * 40, 0, 40);
  const reportBreadth = Math.min(reportCount, 4) * 8;
  const evidenceText = candidateEvidenceText(candidate);
  const hasMacroDriver = /AI|算力|数据中心|国产替代|出口管制|供需|涨价|CPO|半导体|光模块|PCB|MLCC|六氟化钨|碳化硅|SiC/.test(evidenceText);
  const hasIndustryDirection = Boolean(candidate.theme && candidate.theme !== "未分类主线") || /行业|产业链|上游|下游|材料|设备|光通信|电子/.test(evidenceText);
  const driverScore = (hasMacroDriver ? 16 : 0) + (hasIndustryDirection ? 12 : 0);
  return {
    score: clamp(themeDensity + reportBreadth + driverScore, 0, 88),
    signals: [
      `主题共识密度 ${round(themeDensity)}/40`,
      `交叉研报 ${reportCount} 份`,
      hasMacroDriver ? "存在宏观/产业驱动词" : "缺少明确宏观驱动词",
      hasIndustryDirection ? "能归入行业方向" : "行业方向不清晰"
    ]
  };
}

function scorePriceEvidence(candidate) {
  const text = candidateEvidenceText(candidate);
  const quantified = priceQuantSignals(text);
  const priceTerms = uniqueHits(text, ["涨价", "提价", "价格上涨", "价格上行", "报价上调", "涨幅", "量价齐升", "景气度预计向上"]);
  const supplyTerms = uniqueHits(text, ["供需缺口", "供应趋紧", "供应短缺", "紧缺", "库存低位", "出口管制", "进口受限", "缺口", "补库"]);
  const demandTerms = uniqueHits(text, ["AI", "算力", "数据中心", "订单增长", "需求利好", "需求向上", "量产", "资本开支"]);
  let score = 0;
  score += Math.min(quantified.length, 2) * 18;
  score += Math.min(priceTerms.length, 3) * 10;
  score += Math.min(supplyTerms.length, 3) * 9;
  score += Math.min(demandTerms.length, 2) * 5;
  score += Math.min(candidate.evidence?.length || 0, 3) * 4;
  let cap = 82;
  if (!quantified.length) cap = 62;
  if (!supplyTerms.length && !priceTerms.length) cap = 48;
  if (quantified.length && supplyTerms.length && priceTerms.length) cap = 92;
  return {
    score: clamp(score, 0, cap),
    signals: [
      quantified.length ? `量化价格/涨幅证据 ${quantified.slice(0, 2).join("；")}` : "缺少量化价格/涨幅证据，涨价分封顶",
      priceTerms.length ? `价格词：${priceTerms.join("、")}` : "未见明确价格词",
      supplyTerms.length ? `供需词：${supplyTerms.join("、")}` : "未见明确供需缺口词",
      demandTerms.length ? `需求驱动：${demandTerms.join("、")}` : "需求驱动需复核"
    ]
  };
}

function scoreBarrierEvidence(candidate) {
  const text = candidateEvidenceText(candidate);
  const dimensions = [
    ["技术/工艺", /技术|工艺|良率|专利|know-how|高端|研发|制程|配方|抛光|光刻胶/i],
    ["客户认证", /客户认证|认证|导入|供应链|英伟达|华为|车规|AIDC|头部云厂商|核心客户/i],
    ["产能稀缺", /产能稀缺|供应商|供应趋紧|扩产周期|紧俏|稀缺|进口受限|出口管制/i],
    ["份额集中", /份额|龙头|领先|寡头|集中度|全球.*前|国内.*前|主导/i],
    ["成本/资源", /成本优势|一体化|规模化|原料|自供|资源|钨粉|上游/i]
  ];
  const hitDimensions = dimensions.filter(([, regex]) => regex.test(text)).map(([name]) => name);
  const genericHits = uniqueHits(text, ["国产替代", "高端", "核心", "龙头", "壁垒"]);
  let score = hitDimensions.length * 16 + Math.min(genericHits.length, 2) * 8 + Math.min(candidate.evidence?.length || 0, 3) * 5;
  let cap = 50;
  if (hitDimensions.length >= 2) cap = 76;
  if (hitDimensions.length >= 3) cap = 88;
  if (hitDimensions.length >= 4) cap = 94;
  if (hitDimensions.length <= 1 && genericHits.includes("国产替代")) cap = Math.min(cap, 62);
  return {
    score: clamp(score, 0, cap),
    signals: [
      hitDimensions.length ? `壁垒维度：${hitDimensions.join("、")}` : "缺少可拆分的壁垒维度",
      genericHits.length ? `泛壁垒词：${genericHits.join("、")}` : "泛壁垒词较少",
      hitDimensions.length < 2 ? "少于2个壁垒维度，壁垒分封顶" : "壁垒证据维度达到门槛"
    ]
  };
}

function scoreCompanyEvidence(candidate) {
  const reportCount = new Set(candidate.sourceReportIds || []).size;
  const evidenceCount = candidate.evidence?.length || 0;
  const text = candidateEvidenceText(candidate);
  const directBenefit = new RegExp(`${escapeRegExp(candidate.name)}.{0,80}(受益|弹性|核心|龙头|供应商|建议关注|标的|份额|国产替代)`).test(text);
  const onlyWatchlist = /建议关注|相关标的|重点标的/.test(text) && !directBenefit;
  let score = Math.min(reportCount, 4) * 14 + Math.min(evidenceCount, 6) * 6 + (directBenefit ? 18 : 0);
  let cap = reportCount >= 3 ? 88 : reportCount === 2 ? 76 : 58;
  if (onlyWatchlist) cap = Math.min(cap, 62);
  return {
    score: clamp(score, 0, cap),
    signals: [
      `研报来源 ${reportCount} 份，证据摘录 ${evidenceCount} 条`,
      directBenefit ? "公司与受益逻辑直接同句/近邻出现" : "公司受益关系不够直接",
      onlyWatchlist ? "仅像标的清单提及，证据分封顶" : "非单纯清单提及"
    ]
  };
}

function candidateEvidenceText(candidate) {
  return [
    candidate.name,
    candidate.theme,
    candidate.industry,
    candidate.chainSegment,
    candidate.priceLogic,
    candidate.barrierReason,
    candidate.aiExplanation,
    ...(candidate.evidence || []).map((item) => `${item.reportTitle || ""} ${item.excerpt || ""}`)
  ].join(" ");
}

function uniqueHits(text, keywords) {
  return keywords.filter((keyword) => String(text || "").includes(keyword));
}

function priceQuantSignals(text) {
  const value = String(text || "");
  const regexes = [
    /(涨幅|上涨|提升|上调|增幅|增长|较[^，。；]{0,18}涨)[^，。；]{0,24}\d+(?:\.\d+)?%/g,
    /(报价|价格|均价)[^，。；]{0,28}\d+(?:\.\d+)?\s*(?:万\/吨|万元\/吨|元\/公斤|美元\/公斤|元|美元|万)/g,
    /\d+(?:\.\d+)?\s*(?:万\/吨|万元\/吨|元\/公斤|美元\/公斤)[^，。；]{0,24}(?:涨|上行|上调|紧俏)/g
  ];
  return Array.from(new Set(regexes.flatMap((regex) => Array.from(value.matchAll(regex), (match) => match[0].slice(0, 80))))).slice(0, 4);
}

function loadLatestCnTechnicals() {
  const result = new Map();
  const file = path.join(DATA_DIR, "latest-cn-review.json");
  if (!existsSync(file)) return result;
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    for (const row of data.strategyCandidates || []) result.set(row.code, row);
    for (const row of data.leaders || []) if (!result.has(row.code)) result.set(row.code, row);
    for (const row of data.activeTurnover || []) if (!result.has(row.code)) result.set(row.code, row);
  } catch {
    return result;
  }
  return result;
}

function loadStockMap() {
  const rows = [];
  for (const file of [path.join(DATA_DIR, "tushare-stock-basic.json"), path.join(DATA_DIR, "public-cn-stock-basic.json")]) {
    if (!existsSync(file)) continue;
    try {
      const data = readLooseJson(file);
      rows.push(...(data.rows || []));
    } catch {}
  }
  const byName = new Map();
  const byNormalizedName = new Map();
  const byCode = new Map();
  for (const row of rows) {
    if (row.name) {
      byName.set(row.name, row);
      byNormalizedName.set(normalizeStockName(row.name), row);
    }
    if (row.ts_code) byCode.set(row.ts_code, row);
  }
  return { byName, byNormalizedName, byCode, rows };
}

function readLooseJson(file) {
  const content = readFileSync(file, "utf8").replace(/\bNaN\b/g, "null");
  return JSON.parse(content);
}

function normalizeStockName(value) {
  return String(value || "")
    .replace(/\s+/g, "")
    .replace(/[（）()]/g, "")
    .replace(/A股|H股|Ａ股|Ｈ股/gi, "")
    .replace(/股份有限公司$|有限责任公司$|有限公司$/g, "")
    .trim();
}

function findStockByEntityName(entity, stockMap) {
  const normalized = normalizeStockName(entity);
  if (!normalized) return null;
  if (stockMap.byNormalizedName.has(normalized)) return stockMap.byNormalizedName.get(normalized);
  if (normalized.length < 3 || isGenericEntityToken(normalized)) return null;
  for (const row of stockMap.rows) {
    const stockName = normalizeStockName(row.name);
    if (stockName.length < 3) continue;
    if (normalized === stockName || normalized.includes(stockName) || stockName.includes(normalized)) return row;
  }
  return null;
}

function extractMentions(text, stockMap) {
  const mentions = [];
  const seen = new Set();
  for (const row of stockMap.rows) {
    const name = row.name || "";
    if (!name || name.length < 2 || seen.has(name)) continue;
    const evidence = bestStockMentionExcerpt(text, name, stockMap);
    if (!evidence) continue;
    const count = countValidStockMentions(text, name);
    if (count <= 0) continue;
    seen.add(name);
    mentions.push({
      name,
      tsCode: row.ts_code || "",
      industry: row.industry || "",
      product: "",
      chainSegment: inferChainSegment(`${row.industry || ""} ${evidence}`),
      count,
      evidence
    });
  }
  for (const entity of extractEntityNames(text)) {
    if (seen.has(entity)) continue;
    const mapped = findStockByEntityName(entity, stockMap);
    if (!mapped?.ts_code) continue;
    const name = mapped.name || entity;
    if (seen.has(name)) continue;
    const entityEvidence = excerptAround(text, entity);
    if (isBadIssuerContext(entityEvidence, name)) continue;
    if (isSubNameOfLongerStock(name, entityEvidence, stockMap)) continue;
    const count = countOccurrences(text, entity) || countOccurrences(text, name);
    if (count <= 0) continue;
    seen.add(entity);
    seen.add(name);
    mentions.push({
      name,
      tsCode: mapped.ts_code || "",
      industry: mapped.industry || "",
      product: "",
      chainSegment: inferChainSegment(`${mapped.industry || ""} ${entityEvidence}`),
      count,
      evidence: entityEvidence
    });
  }
  return mentions.sort((a, b) => b.count - a.count).slice(0, 60);
}

function isSubNameOfLongerStock(name, excerpt, stockMap) {
  const normalized = normalizeStockName(name);
  for (const row of stockMap.rows) {
    const other = normalizeStockName(row.name);
    if (other.length <= normalized.length || other === normalized) continue;
    if (other.includes(normalized) && excerpt.includes(row.name)) return true;
  }
  return false;
}

function bestStockMentionExcerpt(text, name, stockMap) {
  let fallback = "";
  for (const index of allIndexesOf(text, name)) {
    if (!hasCleanMentionBoundary(text, index, name, stockMap)) continue;
    const excerpt = excerptAt(text, index, name.length);
    if (isBadIssuerContext(excerpt, name)) continue;
    if (isInvestmentCandidateContext(excerpt)) return excerpt;
    fallback ||= excerpt;
  }
  return fallback && !isBadIssuerContext(fallback, name) ? fallback : "";
}

function countValidStockMentions(text, name) {
  let count = 0;
  for (const index of allIndexesOf(text, name)) {
    if (!hasCleanMentionBoundary(text, index, name)) continue;
    const excerpt = excerptAt(text, index, name.length);
    if (!isBadIssuerContext(excerpt, name) && isInvestmentCandidateContext(excerpt)) count += 1;
  }
  return count;
}

function allIndexesOf(text, needle) {
  const result = [];
  let index = String(text || "").indexOf(needle);
  while (index >= 0) {
    result.push(index);
    index = String(text || "").indexOf(needle, index + needle.length);
  }
  return result;
}

function hasCleanMentionBoundary(text, index, name, stockMap = null) {
  const before = text[index - 1] || "";
  const after = text[index + name.length] || "";
  const beforeIsNameChar = /[\u4e00-\u9fa5A-Za-z0-9]/.test(before);
  const afterIsNameChar = /[\u4e00-\u9fa5A-Za-z0-9]/.test(after);
  if (beforeIsNameChar && stockMap) {
    const prefix = text.slice(Math.max(0, index - 6), index);
    for (let i = 0; i < prefix.length; i += 1) {
      const combined = normalizeStockName(prefix.slice(i) + name);
      const mapped = stockMap.byNormalizedName.get(combined);
      if (mapped && normalizeStockName(mapped.name) !== normalizeStockName(name)) return false;
      for (const row of stockMap.rows) {
        const otherName = normalizeStockName(row.name);
        if (otherName.length >= 3 && otherName !== normalizeStockName(name) && combined.includes(otherName)) return false;
      }
    }
  }
  if (beforeIsNameChar && afterIsNameChar) return false;
  if (after && /有限|公司|集团|研究|证券/.test(text.slice(index + name.length, index + name.length + 4))) return false;
  return true;
}

function isInvestmentCandidateContext(excerpt) {
  return /建议关注|相关公司|相关标的|投资分析意见|重点受益|标的|产业链|订单|客户|合作|产线|量产|布局|推出|公告|表示|透露|中标|招标|产能|份额|龙头|核心/.test(excerpt);
}

function isBadIssuerContext(excerpt, name = "") {
  if (/资料来源|证券研究所|研究所|分析师|评级说明|免责声明|本报告|报告所载|发布机构|邮箱|电话|地址|SAC|执业资格|请务必/.test(excerpt)) return true;
  if (/证券$/.test(name) && /研究所|资料来源|报告|分析师|证券/.test(excerpt)) return true;
  if (name && new RegExp(`[\\u4e00-\\u9fa5]{1,6}${escapeRegExp(name)}(?:有限公司|有限责任公司)`).test(excerpt)) return true;
  return false;
}

function escapeRegExp(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractEntityNames(text) {
  const result = new Set();
  const patterns = [
    /(?:建议关注|关注|包括|龙头|标的[：:：]?)([\u4e00-\u9fa5A-Za-z0-9、，,（）() ]{2,120})/g,
    /([\u4e00-\u9fa5A-Za-z0-9]{2,18}(?:股份|科技|电气|能源|半导体|材料|先进|机电|集团|电子|光电|矿业|煤业|焦煤|环境|西电|南瑞))/g
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const chunk = match[1] || "";
      for (const name of chunk.split(/[、，,；;及和\s]+/)) {
        const cleaned = cleanEntityName(name);
        if (!isGenericEntityToken(cleaned) && isUsefulEntityName(cleaned)) result.add(cleaned);
      }
    }
  }
  return Array.from(result).slice(0, 120);
}

function cleanEntityName(value) {
  return String(value || "")
    .replace(/[（）()A股H股]+$/g, "")
    .replace(/^(建议|关注|标的|方向|公司|厂商)/, "")
    .trim();
}

function isGenericEntityToken(name) {
  return /^(材料|生产|重点|市场|表现|市场表现|重要|核心|先进|能源|电源|设备|客户|公司|企业|行业|投资|建议|关注|标的|技术|产品|需求|供给|价格|产能|订单|产业链)$/.test(normalizeStockName(name));
}

function isUsefulEntityName(name) {
  if (!name || name.length < 2 || name.length > 18) return false;
  if (!/[\u4e00-\u9fa5]/.test(name)) return false;
  if (/^(行业|市场|全球|中国|我国|公司|厂商|客户|产品|风险|证券|研究|报告|投资|分析|评级|数据|需求|价格|产能|供给)$/.test(name)) return false;
  if (/证券|研究所|分析师|评级|报告|正文|目录|邮箱|电话|地址/.test(name)) return false;
  return true;
}

function extractLogicItems(text) {
  const snippets = buildEvidenceSnippets(text);
  return snippets.map((snippet) => ({
    theme: inferTheme(snippet),
    industry: "",
    priceLogic: snippetWithKeywords(snippet, ACTIVE_PRICE_KEYWORDS),
    supplyDemand: snippetWithKeywords(snippet, ACTIVE_SUPPLY_KEYWORDS),
    barrierReason: snippetWithKeywords(snippet, ACTIVE_BARRIER_KEYWORDS),
    evidence: snippet,
    confidence: confidenceForSnippet(snippet)
  })).filter((item) => item.confidence > 20).slice(0, 50);
}

function buildEvidenceSnippets(text) {
  const sentences = text.replace(/\s+/g, " ").split(/[。！？；\n]/).map((item) => item.trim()).filter(Boolean);
  return sentences
    .filter((sentence) => sentence.length >= 20 && sentence.length <= 360)
    .filter((sentence) => countAny(sentence, [...ACTIVE_PRICE_KEYWORDS, ...ACTIVE_BARRIER_KEYWORDS, ...ACTIVE_SUPPLY_KEYWORDS]) > 0)
    .slice(0, 120);
}

function inferReportMeta(fileName, text, metadata) {
  const title = metadata?.info?.Title || text.split(/\r?\n/).find((line) => line.trim().length > 8)?.trim()?.slice(0, 180) || fileName.replace(/\.pdf$/i, "");
  const reportDateMatch = text.match(/20\d{2}[-/.年]\d{1,2}[-/.月]\d{1,2}/);
  return {
    title,
    broker: "",
    author: "",
    reportDate: reportDateMatch ? normalizeDate(reportDateMatch[0]) : null
  };
}

function normalizeDate(value) {
  const match = String(value).match(/(20\d{2})\D?(\d{1,2})\D?(\d{1,2})/);
  if (!match) return null;
  return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
}

function inferTheme(text) {
  let best = "未分类主线";
  let score = 0;
  for (const [theme, keywords] of Object.entries(ACTIVE_THEME_KEYWORDS)) {
    const hits = countAny(text, keywords);
    if (hits > score) {
      best = theme;
      score = hits;
    }
  }
  return best;
}

function inferChainSegment(text) {
  if (/材料|原料|上游|矿|锂|铜|硅|稀土/.test(text)) return "上游材料/资源";
  if (/设备|制造|封装|模组|零部件|丝杠|减速器/.test(text)) return "中游制造/核心部件";
  if (/应用|客户|下游|终端|运营|数据中心/.test(text)) return "下游应用/客户";
  return "产业链核心环节";
}

function summarizeLogic(item, type) {
  const evidenceText = item.evidence.map((row) => row.excerpt).join(" ");
  const keywords = type === "price" ? ACTIVE_PRICE_KEYWORDS : ACTIVE_BARRIER_KEYWORDS;
  const hit = keywords.find((keyword) => evidenceText.includes(keyword));
  if (type === "price") return hit ? `研报证据集中出现“${hit}”相关涨价/景气逻辑。` : "研报提及供需、景气或价格相关线索。";
  return hit ? `研报证据集中出现“${hit}”相关壁垒线索。` : "研报提及份额、技术、产能或客户壁垒线索。";
}

function confidenceForSnippet(snippet) {
  return clamp(countAny(snippet, ACTIVE_PRICE_KEYWORDS) * 20 + countAny(snippet, ACTIVE_BARRIER_KEYWORDS) * 18 + countAny(snippet, ACTIVE_SUPPLY_KEYWORDS) * 12, 0, 100);
}

function evidenceKeywordScore(evidence, keywords) {
  return evidence.reduce((sum, item) => sum + countAny(item.excerpt || "", keywords) * 12, 0);
}

function snippetWithKeywords(snippet, keywords) {
  return keywords.some((keyword) => snippet.includes(keyword)) ? snippet : "";
}

function countAny(text, keywords) {
  return keywords.reduce((sum, keyword) => sum + countOccurrences(text, keyword), 0);
}

function countOccurrences(text, needle) {
  if (!needle) return 0;
  return String(text).split(needle).length - 1;
}

function excerptAround(text, needle, size = 90) {
  const index = text.indexOf(needle);
  if (index < 0) return "";
  return excerptAt(text, index, needle.length, size);
}

function excerptAt(text, index, length, size = 90) {
  return String(text || "").slice(Math.max(0, index - size), Math.min(String(text || "").length, index + length + size)).replace(/\s+/g, " ").trim();
}

function storageDir() {
  return process.env.RESEARCH_REPORT_STORAGE_DIR || DEFAULT_STORAGE_DIR;
}

function textDir() {
  return process.env.RESEARCH_REPORT_TEXT_DIR || DEFAULT_TEXT_DIR;
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function sanitizeFileName(name) {
  return String(name || "report.pdf").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 180);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function round(value) {
  return Math.round(value * 10) / 10;
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, Number(value) || 0));
}

import { BadRequestException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, join, basename } from "node:path";
import { spawn } from "node:child_process";
import { StockPoolService } from "../stock-pool/stock-pool.service.js";

type Upload = { originalname: string; buffer: Buffer; mimetype?: string };

@Injectable()
export class ScreenshotStocksService {
  constructor(
    private readonly config: ConfigService,
    private readonly stockPool: StockPoolService
  ) {}

  async analyze(body: Record<string, unknown>, files: Upload[]) {
    const uploadDir = this.uploadDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const imageFiles = this.saveImages(files, uploadDir, stamp);
    const ocr = imageFiles.length ? await this.runOcr(imageFiles) : { text: "", engine: "none", error: "" };
    const rawText = [body.ocrText, body.text, ocr.text].filter(Boolean).join("\n");
    const entries = extractStockEntries(rawText);
    if (!entries.length && !rawText.trim()) {
      throw new BadRequestException({ message: "未能从图片或文本中识别到股票信息，请上传清晰截图或输入股票代码/名称。", ocr });
    }
    const inputPath = join(uploadDir, `${stamp}-analysis-input.json`);
    writeFileSync(inputPath, JSON.stringify({ entries, rawText, imageCount: imageFiles.length }, null, 2), "utf8");
    const result = await this.runPythonJson(["scripts/screenshot-stock-analysis.py", inputPath]);
    for (const stock of Array.isArray(result.stocks) ? result.stocks : []) {
      if (stock.tsCode) {
        await this.stockPool.save({
          tsCode: stock.tsCode,
          name: stock.name || "",
          theme: stock.theme || "",
          sector: stock.sector || "",
          tags: Array.isArray(stock.thsConcepts) ? stock.thsConcepts.slice(0, 8).join(",") : "",
          note: stock.speculationLogic || stock.summary || "",
          source: "screenshot-analysis"
        });
      }
    }
    return envelope({ ...result, ocr });
  }

  async agent(body: Record<string, any>) {
    const uploadDir = this.uploadDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const inputPath = join(uploadDir, `${stamp}-agent-input.json`);
    writeFileSync(
      inputPath,
      JSON.stringify(
        {
          question: body.question || "请总结当前股票池。",
          analysis: body.analysis || {}
        },
        null,
        2
      ),
      "utf8"
    );
    return envelope(await this.runPythonJson(["scripts/screenshot-stock-agent.py", inputPath]));
  }

  async exportExcel(body: Record<string, any>) {
    const stocks = Array.isArray(body.stocks) ? body.stocks : [];
    if (!stocks.length) throw new BadRequestException("没有可导出的股票。");
    return {
      fileName: `screenshot-stocks-${new Date().toISOString().slice(0, 10)}.xls`,
      content: `\ufeff${buildExcelHtml("截图选股个股数据", stocks.map(normalizeExportRow), [
        ["导出时间", new Date().toLocaleString("zh-CN", { hour12: false })],
        ["交易日", body.summary?.tradeDate || ""],
        ["搜索过滤", body.query || ""],
        ["股票数量", stocks.length]
      ])}`
    };
  }

  private saveImages(files: Upload[], uploadDir: string, stamp: string) {
    mkdirSync(uploadDir, { recursive: true });
    const imageFiles: string[] = [];
    files.forEach((file, index) => {
      if (!isImage(file)) return;
      const safeName = `${stamp}-${index}-${basename(file.originalname || "upload.png").replace(/[^\w.-]+/g, "_")}`;
      const filePath = join(uploadDir, safeName);
      writeFileSync(filePath, file.buffer);
      imageFiles.push(filePath);
    });
    return imageFiles;
  }

  private async runOcr(imageFiles: string[]) {
    try {
      return await this.runPythonJson(["scripts/screenshot-ocr.py", ...imageFiles]);
    } catch (error) {
      return { text: "", engine: "unavailable", error: (error as Error).message };
    }
  }

  private runPythonJson(args: string[]) {
    return new Promise<Record<string, any>>((resolvePromise, reject) => {
      const child = spawn("python", args, {
        cwd: this.legacyRoot(),
        env: {
          ...process.env,
          TUSHARE_TOKEN: this.config.get<string>("TUSHARE_TOKEN") || process.env.TUSHARE_TOKEN || "",
          TS_TOKEN: this.config.get<string>("TS_TOKEN") || process.env.TS_TOKEN || "",
          OPENAI_API_KEY: this.config.get<string>("OPENAI_API_KEY") || process.env.OPENAI_API_KEY || "",
          DEEPSEEK_BASE_URL: this.config.get<string>("DEEPSEEK_BASE_URL") || process.env.DEEPSEEK_BASE_URL || "",
          PYTHONUTF8: "1"
        },
        shell: process.platform === "win32"
      });
      let output = "";
      child.stdout.on("data", (chunk) => {
        output += String(chunk);
      });
      child.stderr.on("data", (chunk) => {
        output += String(chunk);
      });
      child.on("error", reject);
      child.on("exit", (code) => {
        if (code !== 0) {
          reject(new Error(`截图选股脚本执行失败：${output.slice(-1200)}`));
          return;
        }
        try {
          resolvePromise(JSON.parse(extractJsonLine(output)));
        } catch (error) {
          reject(new Error(`截图选股输出解析失败：${(error as Error).message}；${output.slice(-800)}`));
        }
      });
    });
  }

  private uploadDir() {
    return join(this.legacyRoot(), "data", "screenshot-stock-uploads");
  }

  private legacyRoot() {
    const configured = this.config.get<string>("LEGACY_PROJECT_ROOT");
    if (configured) return resolve(configured);
    const candidates = [resolve(process.cwd(), ".."), resolve(process.cwd(), "../.."), resolve(process.cwd(), "../../..")];
    return candidates.find((item) => existsSync(resolve(item, "scripts/screenshot-stock-analysis.py"))) || resolve(process.cwd(), "..");
  }
}

function envelope<T>(data: T) {
  return { data, requestId: crypto.randomUUID() };
}

function isImage(file: Upload) {
  return /^image\//i.test(file.mimetype || "") || /\.(png|jpe?g|webp|bmp)$/i.test(file.originalname || "");
}

function extractStockEntries(text: string) {
  const rows: Array<{ tsCode: string; name: string; sourceLine: string }> = [];
  const seen = new Set<string>();
  const pattern = /(\d{6})\s*[.\-_\s]*(SH|SZ|BJ)/gi;
  for (const line of String(text || "").split(/\r?\n/)) {
    for (const match of line.matchAll(pattern)) {
      const tsCode = `${match[1]}.${match[2].toUpperCase()}`;
      if (seen.has(tsCode)) continue;
      const index = match.index || 0;
      const after = line.slice(index + match[0].length).trim();
      const before = line.slice(0, index).trim();
      rows.push({ tsCode, name: nearbyName(after) || nearbyName(before.split(/\s+/).pop() || ""), sourceLine: line.trim() });
      seen.add(tsCode);
    }
  }
  return rows;
}

function nearbyName(text: string) {
  const match = String(text || "").match(/[\u4e00-\u9fa5A-Za-z]{2,12}/);
  return match ? match[0].replace(/^(SH|SZ|BJ)$/i, "") : "";
}

function extractJsonLine(output: string) {
  const lines = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const jsonLine = [...lines].reverse().find((line) => line.startsWith("{") && line.endsWith("}"));
  if (!jsonLine) throw new Error("没有找到 JSON 输出");
  return jsonLine;
}

function normalizeExportRow(stock: Record<string, any>) {
  const basic = stock.basic || {};
  const trend = stock.trend || {};
  const chain = stock.deepseekChain || stock.chain || {};
  return {
    股票代码: stock.tsCode || "",
    股票名称: stock.name || "",
    题材: stock.theme || "",
    板块: stock.sector || "",
    同花顺概念: Array.isArray(stock.thsConcepts) ? stock.thsConcepts.join(" / ") : "",
    同花顺行业: Array.isArray(stock.thsIndustries) ? stock.thsIndustries.join(" / ") : "",
    题材来源: stock.themeSource || "",
    板块来源: stock.sectorSource || "",
    地区: stock.area || "",
    市场: stock.market || "",
    产业链环节: chain.chainSegment || "",
    上游: chain.upstream || "",
    中游: chain.midstream || "",
    下游: chain.downstream || "",
    炒作逻辑: stock.speculationLogic || "",
    走势状态: trend.state || "",
    "20日涨跌幅": numberOrBlank(trend.return20),
    "60日涨跌幅": numberOrBlank(trend.return60),
    收盘价: numberOrBlank(basic.close),
    涨跌幅: numberOrBlank(basic.pctChg),
    换手率: numberOrBlank(basic.turnoverRate),
    量比: numberOrBlank(basic.volumeRatio),
    PE_TTM: numberOrBlank(basic.peTtm),
    PB: numberOrBlank(basic.pb),
    总市值万元: numberOrBlank(basic.totalMv)
  };
}

function numberOrBlank(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : "";
}

function buildExcelHtml(title: string, rows: Record<string, unknown>[], meta: Array<[string, unknown]>) {
  const headers = rows[0] ? Object.keys(rows[0]) : ["股票代码", "股票名称", "题材", "板块"];
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:"Microsoft YaHei",Arial,sans-serif}table{border-collapse:collapse}td,th{border:1px solid #999;padding:6px 8px;mso-number-format:"\\@";vertical-align:top}th{background:#dbeafe;font-weight:700}.meta th{background:#f1f5f9}</style></head><body><h2>${escapeHtml(title)}</h2><table class="meta">${meta.map(([key, value]) => `<tr><th>${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`).join("")}</table><br><table><thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${headers.map((key) => `<td>${escapeHtml(row[key])}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`;
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

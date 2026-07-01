import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

type UploadedPdf = { originalname: string; buffer: Buffer; mimetype?: string };

@Injectable()
export class ResearchSelectionService {
  constructor(private readonly config: ConfigService) {}

  async reports(limit?: string) {
    const core = await this.core();
    return envelope(await core.listResearchReports({ limit: clampNumber(limit, 1, 500, 100) }));
  }

  async importDirectory(directory?: string) {
    const core = await this.core();
    const options = String(directory || "").trim() ? { directory: String(directory).trim() } : {};
    return envelope(await core.importResearchReportsFromDirectory(options));
  }

  async upload(files: UploadedPdf[]) {
    const pdfs = files
      .filter((file) => isPdf(file))
      .map((file) => ({ fileName: file.originalname, buffer: file.buffer }));
    if (!pdfs.length) throw new BadRequestException("没有找到可导入的 PDF 文件。");
    const core = await this.core();
    return envelope(await core.importResearchReportBuffers(pdfs));
  }

  async latest() {
    const core = await this.core();
    const latest = await core.getLatestResearchSelection();
    if (!latest) throw new NotFoundException("还没有研报选股结果，请先运行分析。");
    return envelope(normalizeSelection(latest));
  }

  async run(requireAi: boolean) {
    const core = await this.core();
    return envelope(normalizeSelection(await core.runResearchSelection({ requireAi })));
  }

  async kline(tsCodeInput: string, daysInput?: string) {
    const tsCode = String(tsCodeInput || "").trim().toUpperCase();
    if (!/^\d{6}\.(SH|SZ|BJ)$/.test(tsCode)) throw new BadRequestException("ts_code 必须类似 688146.SH。");
    const days = clampNumber(daysInput, 40, 180, 120);
    return envelope(await this.runPythonJson(["scripts/tushare-kline.py", tsCode, String(days)]));
  }

  private core() {
    return import(pathToFileURL(resolve(this.legacyRoot(), "scripts/research-core.mjs")).href);
  }

  private runPythonJson(args: string[]) {
    return new Promise<Record<string, unknown>>((resolvePromise, reject) => {
      const child = spawn("python", args, {
        cwd: this.legacyRoot(),
        env: {
          ...process.env,
          TUSHARE_TOKEN: this.config.get<string>("TUSHARE_TOKEN") || process.env.TUSHARE_TOKEN || "",
          TS_TOKEN: this.config.get<string>("TS_TOKEN") || process.env.TS_TOKEN || "",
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
          reject(new Error(`K 线脚本执行失败：${output.slice(-1200)}`));
          return;
        }
        try {
          resolvePromise(JSON.parse(extractJsonLine(output)));
        } catch (error) {
          reject(new Error(`K 线输出解析失败：${(error as Error).message}；${output.slice(-800)}`));
        }
      });
    });
  }

  private legacyRoot() {
    const configured = this.config.get<string>("LEGACY_PROJECT_ROOT");
    if (configured) return resolve(configured);
    const candidates = [resolve(process.cwd(), ".."), resolve(process.cwd(), "../.."), resolve(process.cwd(), "../../..")];
    return candidates.find((item) => existsSync(resolve(item, "scripts/research-core.mjs"))) || resolve(process.cwd(), "..");
  }
}

function envelope<T>(data: T) {
  return { data, requestId: crypto.randomUUID() };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function isPdf(file: UploadedPdf) {
  return file.originalname.toLowerCase().endsWith(".pdf") || file.mimetype === "application/pdf";
}

function extractJsonLine(output: string) {
  const lines = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const jsonLine = [...lines].reverse().find((line) => line.startsWith("{") && line.endsWith("}"));
  if (!jsonLine) throw new Error("没有找到 JSON 输出");
  return jsonLine;
}

function normalizeSelection(result: Record<string, any>) {
  return {
    ...result,
    summary: result.summary || {},
    candidates: Array.isArray(result.candidates) ? result.candidates : []
  };
}

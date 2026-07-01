import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JobsService, type JobProgressPatch } from "../jobs/jobs.service.js";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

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

@Injectable()
export class AtrToolService {
  constructor(
    private readonly config: ConfigService,
    private readonly jobs: JobsService
  ) {}

  async run(input: AtrToolRequest) {
    return envelope(await this.runScript(input));
  }

  runJob(input: AtrToolRequest) {
    const job = this.jobs.create("atr-tool.run", (update) => this.runScript(input, update));
    return envelope({ jobId: job.id });
  }

  private runScript(input: AtrToolRequest, update?: (patch: JobProgressPatch) => void) {
    return new Promise<Record<string, unknown>>((resolvePromise, reject) => {
      update?.({ progress: 5, stage: "准备 ATR 参数", log: `准备计算 ${input.query || "-"} 的 ATR 止盈止损` });
      const dir = join(tmpdir(), "leap-watch-atr");
      mkdirSync(dir, { recursive: true });
      const inputPath = join(dir, `${Date.now()}-${crypto.randomUUID()}.json`);
      writeFileSync(inputPath, JSON.stringify(input, null, 2), "utf8");
      const env = {
        ...process.env,
        TUSHARE_TOKEN: this.config.get<string>("TUSHARE_TOKEN") || process.env.TUSHARE_TOKEN || "",
        TS_TOKEN: this.config.get<string>("TS_TOKEN") || process.env.TS_TOKEN || "",
        PYTHONUTF8: "1",
        ATR_PROGRESS: "1"
      };
      const child = spawn("python", ["scripts/atr-trailing-stop.py", inputPath], {
        cwd: this.legacyRoot(),
        env,
        shell: process.platform === "win32"
      });
      let output = "";
      child.stdout.on("data", (chunk) => {
        const text = String(chunk);
        output += text;
        parseProgress(text, update);
      });
      child.stderr.on("data", (chunk) => {
        const text = String(chunk);
        output += text;
        parseProgress(text, update);
      });
      child.on("error", reject);
      child.on("exit", (code) => {
        if (code !== 0) {
          reject(new Error(`ATR 脚本执行失败：${output.slice(-1200)}`));
          return;
        }
        try {
          const result = JSON.parse(extractJsonLine(output));
          if (result?.error) reject(new Error(String(result.error)));
          else resolvePromise(result);
        } catch (error) {
          reject(new Error(`ATR 输出解析失败：${(error as Error).message}；${output.slice(-800)}`));
        }
      });
    });
  }

  private legacyRoot() {
    const configured = this.config.get<string>("LEGACY_PROJECT_ROOT");
    if (configured) return resolve(configured);
    const candidates = [resolve(process.cwd(), ".."), resolve(process.cwd(), "../.."), resolve(process.cwd(), "../../..")];
    return candidates.find((item) => existsSync(resolve(item, "scripts/atr-trailing-stop.py"))) || resolve(process.cwd(), "..");
  }
}

function envelope<T>(data: T) {
  return { data, requestId: crypto.randomUUID() };
}

function extractJsonLine(output: string) {
  const lines = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const jsonLine = [...lines].reverse().find((line) => line.startsWith("{") && line.endsWith("}"));
  if (!jsonLine) throw new Error("没有找到 JSON 输出");
  return jsonLine;
}

function parseProgress(text: string, update?: (patch: JobProgressPatch) => void) {
  if (!update) return;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("__ATR_PROGRESS__")) continue;
    try {
      const payload = JSON.parse(trimmed.replace("__ATR_PROGRESS__", ""));
      update({
        progress: Number(payload.progress),
        stage: String(payload.stage || ""),
        log: String(payload.message || payload.stage || "")
      });
    } catch {
      update({ log: trimmed });
    }
  }
}

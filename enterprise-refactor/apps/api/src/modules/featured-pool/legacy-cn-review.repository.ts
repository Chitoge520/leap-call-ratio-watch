import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { CnReviewReport } from "@leap-watch/market-core";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import type { JobProgressPatch } from "../jobs/jobs.service.js";

@Injectable()
export class LegacyCnReviewRepository {
  constructor(private readonly config: ConfigService) {}

  async readLatest(): Promise<CnReviewReport> {
    const file = resolve(this.legacyDataDir(), "latest-cn-review.json");
    if (!existsSync(file)) {
      throw new Error(`找不到 A股复盘数据：${file}。请先调用 /api/featured-pool/run 或运行旧项目 npm run review:cn。`);
    }
    return JSON.parse(readFileSync(file, "utf8")) as CnReviewReport;
  }

  async runAndRead(date?: string, update?: (patch: JobProgressPatch) => void): Promise<CnReviewReport> {
    await this.runLegacyReview(date, update);
    return this.readLatest();
  }

  private runLegacyReview(date?: string, update?: (patch: JobProgressPatch) => void) {
    return new Promise<void>((resolvePromise, reject) => {
      const env = {
        ...process.env,
        TUSHARE_TOKEN: this.config.get<string>("TUSHARE_TOKEN") || process.env.TUSHARE_TOKEN || "",
        TS_TOKEN: this.config.get<string>("TS_TOKEN") || process.env.TS_TOKEN || "",
        PYTHONUTF8: "1",
        CN_REVIEW_PROGRESS: "1",
        ...(date ? { CN_REVIEW_TRADE_DATE: date.replaceAll("-", "") } : {})
      };
      const child = spawn("python", ["scripts/cn_review.py"], {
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
        if (code === 0) resolvePromise();
        else reject(new Error(`旧 Tushare 复盘脚本执行失败：${output.slice(-1200)}`));
      });
    });
  }

  private legacyRoot() {
    const configured = this.config.get<string>("LEGACY_PROJECT_ROOT");
    if (configured) return resolve(configured);
    const candidates = [
      resolve(process.cwd(), ".."),
      resolve(process.cwd(), "../.."),
      resolve(process.cwd(), "../../..")
    ];
    const found = candidates.find((item) => existsSync(resolve(item, "scripts/cn_review.py")));
    return found || resolve(process.cwd(), "..");
  }

  private legacyDataDir() {
    return resolve(this.config.get<string>("LEGACY_DATA_DIR") || resolve(this.legacyRoot(), "data"));
  }
}

function parseProgress(text: string, update?: (patch: JobProgressPatch) => void) {
  if (!update) return;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("__CN_REVIEW_PROGRESS__")) continue;
    try {
      const payload = JSON.parse(trimmed.replace("__CN_REVIEW_PROGRESS__", ""));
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

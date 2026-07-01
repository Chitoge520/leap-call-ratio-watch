import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

@Injectable()
export class HistoryService {
  constructor(private readonly config: ConfigService) {}

  async ticker(tickerInput: string) {
    const ticker = String(tickerInput || "").trim().toUpperCase();
    if (!ticker) throw new Error("ticker is required");
    const rows = await this.readLegacyHistory(ticker).catch(() => []);
    const history = rows.length ? rows : this.readLatestSnapshot(ticker);
    return envelope({ ticker, history });
  }

  private async readLegacyHistory(ticker: string) {
    const base = (this.config.get<string>("LEGACY_API_BASE") || "http://localhost:4173").replace(/\/$/, "");
    const response = await fetch(`${base}/api/history?ticker=${encodeURIComponent(ticker)}`, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return [];
    const payload = await response.json().catch(() => null);
    return Array.isArray(payload?.history) ? payload.history : [];
  }

  private readLatestSnapshot(ticker: string) {
    const reports = ["latest-report.json", "latest-hk-report.json"].flatMap((fileName) => {
      const file = resolve(this.legacyRoot(), "data", fileName);
      if (!existsSync(file)) return [];
      const report = JSON.parse(readFileSync(file, "utf8"));
      return (Array.isArray(report.records) ? report.records : [])
        .filter((record: Record<string, unknown>) => String(record.ticker || record.code || "").toUpperCase() === ticker)
        .map((record: Record<string, any>) => ({
          reportDate: record.date || String(report.generatedAt || "").slice(0, 10),
          generatedAt: report.generatedAt,
          ticker: record.ticker || record.code,
          name: record.name,
          score: scoreRecord(record),
          cpRatio: record.cpRatio,
          leapRatio: record.leapRatio,
          totalVolume: record.totalVolume,
          callVolume: record.callVolume,
          premiumFlow: record.premiumFlow,
          stockDollarVolume: record.stockDollarVolume,
          hotContract: record.hotContract,
          flowType: "latest_snapshot"
        }));
    });
    return reports;
  }

  private legacyRoot() {
    const configured = this.config.get<string>("LEGACY_PROJECT_ROOT");
    if (configured) return resolve(configured);
    const candidates = [resolve(process.cwd(), ".."), resolve(process.cwd(), "../.."), resolve(process.cwd(), "../../..")];
    return candidates.find((item) => existsSync(resolve(item, "data"))) || resolve(process.cwd(), "..");
  }
}

function envelope<T>(data: T) {
  return { data, requestId: crypto.randomUUID() };
}

function scoreRecord(record: Record<string, any>) {
  const callShare = Number(record.callVolume || 0) / Math.max(Number(record.totalVolume || 0), 1);
  return Math.round(
    Math.min(35, Number(record.leapRatio || 0) * 180)
      + Math.min(25, Number(record.cpRatio || 0) * 10)
      + Math.min(25, Math.log10(Math.max(Number(record.premiumFlow || 0), 1)) * 3)
      + Math.min(15, callShare * 20)
  );
}

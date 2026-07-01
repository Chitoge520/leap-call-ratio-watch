import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

@Injectable()
export class OptionsReportService {
  constructor(private readonly config: ConfigService) {}

  async report(query: { market?: string; date?: string; generatedAt?: string }) {
    const market = String(query.market || "US").toUpperCase();
    const report = this.readLatestFile(market);
    return envelope(normalizeReport(report));
  }

  async reports() {
    const reports = ["US", "HK"]
      .map((market) => {
        try {
          const report = this.readLatestFile(market);
          return {
            reportDate: report.records?.[0]?.date || String(report.generatedAt || "").slice(0, 10),
            generatedAt: report.generatedAt,
            source: report.source,
            scannedSymbols: report.summary?.scannedSymbols || report.records?.length || 0,
            qualifiedSymbols: report.summary?.qualifiedSymbols || report.records?.length || 0,
            errorsCount: report.summary?.errors || 0,
            market
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    return envelope({ reports });
  }

  private readLatestFile(market: string) {
    const fileName = market === "HK" ? "latest-hk-report.json" : "latest-report.json";
    const file = resolve(this.config.get<string>("LEGACY_DATA_DIR") || resolve(this.legacyRoot(), "data"), fileName);
    if (!existsSync(file)) throw new Error(`Report not found: ${file}`);
    return JSON.parse(readFileSync(file, "utf8"));
  }

  private legacyRoot() {
    const configured = this.config.get<string>("LEGACY_PROJECT_ROOT");
    if (configured) return resolve(configured);
    const candidates = [resolve(process.cwd(), ".."), resolve(process.cwd(), "../.."), resolve(process.cwd(), "../../..")];
    return candidates.find((item) => existsSync(resolve(item, "data/latest-report.json"))) || resolve(process.cwd(), "..");
  }
}

function envelope<T>(data: T) {
  return { data, requestId: crypto.randomUUID() };
}

function normalizeReport(report: Record<string, any>) {
  const records = Array.isArray(report.records) ? report.records : [];
  return {
    ...report,
    records,
    topOptionAlerts: Array.isArray(report.topOptionAlerts) ? report.topOptionAlerts : [],
    metrics: {
      total: records.length,
      avgLeapRatio: average(records.map((item) => Number(item.leapRatio || 0))),
      avgCpRatio: average(records.map((item) => Number(item.cpRatio || 0))),
      strongSignals: records.filter((item) => scoreRecord(item) >= 75).length,
      totalOptionVolume: records.reduce((sum, item) => sum + Number(item.totalVolume || 0), 0)
    }
  };
}

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function scoreRecord(record: Record<string, any>) {
  const callShare = Number(record.callVolume || 0) / Math.max(Number(record.totalVolume || 0), 1);
  const leapScore = Math.min(35, Number(record.leapRatio || 0) * 180);
  const cpScore = Math.min(25, Number(record.cpRatio || 0) * 10);
  const flowScore = Math.min(25, Math.log10(Math.max(Number(record.premiumFlow || 0), 1)) * 3);
  const callScore = Math.min(15, callShare * 20);
  return Math.round(leapScore + cpScore + flowScore + callScore);
}

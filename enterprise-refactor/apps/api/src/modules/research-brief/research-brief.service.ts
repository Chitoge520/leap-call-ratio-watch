import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

@Injectable()
export class ResearchBriefService {
  constructor(private readonly config: ConfigService) {}

  async latest() {
    const mod = await this.core();
    const stored = await mod.getLatestStoredResearchBrief().catch(() => null);
    const brief = stored?.brief ? { ...stored.brief, historyId: stored.id, historyRecord: stored } : await mod.buildResearchBrief();
    return envelope(normalizeBrief(brief));
  }

  async history(date?: string) {
    const mod = await this.core();
    return envelope(await mod.listResearchBriefHistory({ date: normalizeDate(date) }));
  }

  async detail(id: string) {
    const mod = await this.core();
    return envelope({ record: await mod.getResearchBriefHistoryRecord(Number(id)) });
  }

  async remove(id: string) {
    const mod = await this.core();
    return envelope(await mod.deleteResearchBriefHistoryRecord(Number(id)));
  }

  private async core() {
    return import(pathToFileURL(resolve(this.legacyRoot(), "scripts/research-brief-core.mjs")).href);
  }

  private legacyRoot() {
    const configured = this.config.get<string>("LEGACY_PROJECT_ROOT");
    if (configured) return resolve(configured);
    const candidates = [resolve(process.cwd(), ".."), resolve(process.cwd(), "../.."), resolve(process.cwd(), "../../..")];
    return candidates.find((item) => existsSync(resolve(item, "scripts/research-brief-core.mjs"))) || resolve(process.cwd(), "..");
  }
}

function envelope<T>(data: T) {
  return { data, requestId: crypto.randomUUID() };
}

function normalizeDate(value?: string) {
  const text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined;
}

function normalizeBrief(brief: Record<string, any>) {
  return {
    ...brief,
    metrics: Array.isArray(brief.metrics) ? brief.metrics : [],
    mainThemes: Array.isArray(brief.mainThemes) ? brief.mainThemes : [],
    trackingDirections: Array.isArray(brief.trackingDirections) ? brief.trackingDirections : [],
    quickScans: Array.isArray(brief.quickScans) ? brief.quickScans : [],
    resonance: Array.isArray(brief.resonance) ? brief.resonance : [],
    sources: Array.isArray(brief.sources) ? brief.sources : [],
    themes: Array.isArray(brief.themes) ? brief.themes : [],
    hotReports: Array.isArray(brief.hotReports) ? brief.hotReports : [],
    topCandidates: Array.isArray(brief.topCandidates) ? brief.topCandidates : []
  };
}
